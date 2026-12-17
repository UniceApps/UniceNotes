import { useEffect, useRef, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';

import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { formatEuros, formatIzlyStatus } from '@/src/components/izly/format';
import { IzlyPaySheet, type IzlyPayHandle } from '@/src/components/izly/IzlyPaySheet';
import { showAlert } from '@/src/components/ui/AlertSheet';
import { Banner } from '@/src/components/ui/Banner';
import { Card } from '@/src/components/ui/Card';
import { ListGroup, ListItem } from '@/src/components/ui/ListGroup';
import { Screen } from '@/src/components/ui/Screen';
import { SectionTitle } from '@/src/components/ui/SectionTitle';
import { getEntApp } from '@/src/constants/ent';
import {
  activateIzly,
  logoutIzly,
  requestIzlyLink,
  syncIzly,
  syncIzlyIfStale,
  useIzly,
  type IzlyState,
} from '@/src/hooks/useIzly';
import { useNow } from '@/src/hooks/useNow';
import { findIzlyLink, IzlyError, type IzlyOperation, type IzlyOperationKind } from '@/src/services/izly';
import { useAppTheme, type Tone } from '@/src/theme';
import { openNativeApp, openURL } from '@/src/utils/browser';
import { formatClock, formatDay } from '@/src/utils/date';
import { haptics } from '@/src/utils/haptics';

const IZLY_APP = getEntApp('izly');

const OPERATIONS: Record<IzlyOperationKind, { label: string; icon: string; tone: Tone }> = {
  payment: { label: 'Paiement', icon: 'silverware-fork-knife', tone: 'secondary' },
  topup: { label: 'Rechargement', icon: 'plus-circle-outline', tone: 'primary' },
  transfer: { label: 'Virement', icon: 'bank-transfer', tone: 'tertiary' },
};

const MAX_OPERATIONS = 20;

// l'app izly si elle est installée, sinon son site : rechargement, carte, réglages du compte
async function openIzlyApp() {
  haptics('light');
  if (await openNativeApp('izly')) return;
  if (IZLY_APP) openURL(IZLY_APP.url);
}

export default function IzlyScreen() {
  const theme = useAppTheme();
  const izly = useIzly();
  const now = useNow();
  const payRef = useRef<IzlyPayHandle>(null);
  // ?reconnect=… : ouvert depuis une alerte (carrousel, sms reçu), nouvelle valeur à chaque fois
  // link : lien déjà lu dans le presse-papiers par la feuille du sms
  const { reconnect, link } = useLocalSearchParams<{ reconnect?: string; link?: string }>();
  // session expirée : formulaire de connexion par-dessus le compte
  const [reconnecting, setReconnecting] = useState(!!reconnect);
  const hasSession = izly.session !== null;
  const connected = hasSession && !reconnecting;

  // nouvelle alerte alors que l'écran est déjà ouvert : le formulaire revient
  const [lastReconnect, setLastReconnect] = useState(reconnect);
  if (reconnect !== lastReconnect) {
    setLastReconnect(reconnect);
    if (reconnect) setReconnecting(true);
  }

  // à l'ouverture, puis en tirant vers le bas
  useEffect(() => {
    if (hasSession) syncIzlyIfStale(true);
  }, [hasSession]);

  function refresh() {
    haptics('medium');
    syncIzly(true);
  }

  function logout() {
    haptics('warning');
    showAlert({
      title: 'Déconnecter Izly',
      message: "Ton compte Izly sera retiré de l'app. Tu pourras le reconnecter à tout moment.",
      icon: 'logout',
      buttons: [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Déconnecter',
          style: 'destructive',
          onPress: async () => {
            await logoutIzly();
            haptics('success');
          },
        },
      ],
    });
  }

  const name = izly.session ? `${izly.session.firstName} ${izly.session.lastName}`.trim() : '';

  return (
    <Screen
      title="Izly"
      subtitle={connected ? name || 'Paiement CROUS' : 'Paiement CROUS'}
      refreshControl={
        connected ? (
          <RefreshControl
            refreshing={izly.syncing}
            onRefresh={refresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.elevation.level3}
          />
        ) : undefined
      }
      overlay={<IzlyPaySheet ref={payRef} />}
    >
      {/* blocs enfants directs de Screen, qui les espace */}
      {connected && izly.expired && (
        <Banner
          tone="error"
          icon="account-alert-outline"
          text={
            izly.linkSentAt !== null ? "Izly t'a envoyé un lien par SMS" : (izly.error ?? 'Izly a fermé la session')
          }
          action={{
            label: izly.linkSentAt !== null ? 'Coller le lien' : 'Reconnecter',
            onPress: () => {
              haptics('light');
              setReconnecting(true);
            },
          }}
        />
      )}
      {connected && !izly.expired && izly.error && (
        <Banner tone="error" icon="wifi-off" text={izly.error} action={{ label: 'Réessayer', onPress: refresh }} />
      )}
      {connected && <BalanceCard izly={izly} now={now} onPay={() => payRef.current?.open()} />}
      {connected && <Operations operations={izly.operations} now={now} />}
      {connected && (
        <View>
          <SectionTitle title="Compte" />
          <ListGroup>
            <ListItem
              icon="cash-plus"
              title="Recharger"
              subtitle="Dans l'app ou sur le site Izly"
              external
              onPress={openIzlyApp}
            />
            <ListItem icon="logout" tone="error" title="Déconnecter Izly" onPress={logout} />
          </ListGroup>
        </View>
      )}

      {izly.loaded && !connected && (
        <ConnectForm
          // remonté à chaque alerte : étape et lien repartent de zéro
          key={reconnect}
          initialLink={link}
          initialLogin={izly.session?.login ?? ''}
          // izly vient d'envoyer un lien : identifiants gardés, on passe directement au lien
          resumePassword={izly.expired && izly.linkSentAt !== null ? izly.session?.password : undefined}
          onCancel={reconnecting ? () => setReconnecting(false) : undefined}
          onConnected={() => setReconnecting(false)}
        />
      )}
      {izly.loaded && !connected && (
        <ListGroup>
          <ListItem
            icon="open-in-app"
            title="Ouvrir l'app Izly"
            subtitle="Rechargement, carte et réglages du compte"
            external
            onPress={openIzlyApp}
          />
        </ListGroup>
      )}

      <Text variant="bodySmall" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
        UniceNotes n&apos;est pas lié à Izly ni au CROUS. Ta session Izly reste chiffrée sur cet appareil.
      </Text>
    </Screen>
  );
}

function BalanceCard({ izly, now, onPay }: { izly: IzlyState; now: Date; onPay: () => void }) {
  const theme = useAppTheme();
  const c = theme.colors;
  const status = formatIzlyStatus(izly, now, true);
  const cash = izly.balance?.cash ?? 0;

  return (
    <Card style={{ backgroundColor: c.primaryContainer, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {IZLY_APP && <EntAppIcon app={IZLY_APP} size={48} />}
        <View style={{ flex: 1 }}>
          <Text variant="labelLarge" style={{ color: c.onPrimaryContainer, opacity: 0.85 }}>
            Solde
          </Text>
          <Text variant="displaySmall" style={{ color: c.onPrimaryContainer }}>
            {izly.balance ? formatEuros(izly.balance.value) : '—'}
          </Text>
        </View>
      </View>
      {(status || cash > 0) && (
        <Text variant="bodyMedium" style={{ color: c.onPrimaryContainer, opacity: 0.85 }}>
          {[cash > 0 ? `dont ${formatEuros(cash)} en espèces` : null, status].filter(Boolean).join(' · ')}
        </Text>
      )}
      <Button mode="contained" icon="qrcode" contentStyle={{ height: 48 }} onPress={onPay}>
        Payer au CROUS
      </Button>
    </Card>
  );
}

function Operations({ operations, now }: { operations: IzlyOperation[] | null; now: Date }) {
  const theme = useAppTheme();
  if (operations === null) return null;

  return (
    <View>
      <SectionTitle title="Dernières opérations" />
      {operations.length === 0 ? (
        <Card>
          <Text variant="bodyMedium" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
            Aucune opération récente.
          </Text>
        </Card>
      ) : (
        <ListGroup>
          {operations.slice(0, MAX_OPERATIONS).map((operation) => {
            const kind = OPERATIONS[operation.kind];
            const date = new Date(operation.date);
            return (
              <ListItem
                key={operation.id}
                icon={kind.icon}
                tone={kind.tone}
                title={operation.message || kind.label}
                subtitle={`${formatDay(date, now)} · ${formatClock(date)}`}
                right={
                  <Text
                    variant="titleMedium"
                    style={{ color: operation.amount > 0 ? theme.colors.primary : theme.colors.onSurface }}
                  >
                    {formatEuros(operation.amount, true)}
                  </Text>
                }
              />
            );
          })}
        </ListGroup>
      )}
    </View>
  );
}

const errorMessage = (error: unknown) =>
  error instanceof IzlyError ? error.message : 'Izly ne répond pas, vérifie ta connexion.';

// identifiant et code secret, puis lien d'activation reçu par sms ou e-mail
function ConnectForm({
  initialLogin,
  resumePassword,
  initialLink,
  onCancel,
  onConnected,
}: {
  initialLogin: string;
  resumePassword?: string;
  // collé depuis la feuille du sms : connexion lancée à l'ouverture
  initialLink?: string;
  onCancel?: () => void;
  onConnected: () => void;
}) {
  const theme = useAppTheme();
  const [step, setStep] = useState<'credentials' | 'link'>(resumePassword ? 'link' : 'credentials');
  const [login, setLogin] = useState(initialLogin);
  const [password, setPassword] = useState(resumePassword ?? '');
  const [link, setLink] = useState(initialLink ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // numéro de téléphone : sans espaces ni points
  const identifier = login.includes('@') ? login.trim() : login.replace(/[\s.-]/g, '');
  const canSend = identifier.length > 0 && password.length > 0 && !busy;

  async function sendLink() {
    if (!canSend) return;
    setBusy(true);
    setError(null);
    try {
      await requestIzlyLink(identifier, password);
      haptics('success');
      setLink('');
      setStep('link');
    } catch (e) {
      haptics('error');
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // lien collé depuis la feuille : une seule tentative, au montage
  const autoActivated = useRef(false);
  useEffect(() => {
    if (autoActivated.current || !initialLink || !resumePassword) return;
    autoActivated.current = true;
    activate(initialLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function activate(value = link) {
    if (!value.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await activateIzly(value, identifier, password);
      haptics('success');
      onConnected();
    } catch (e) {
      haptics('error');
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  // un appui : le lien du presse-papiers est collé puis envoyé
  async function paste() {
    haptics('light');
    const text = await Clipboard.getStringAsync().catch(() => '');
    const found = findIzlyLink(text);
    if (!found) {
      haptics('error');
      setError('Aucun lien Izly copié : appuie longuement sur le lien du SMS, puis « Copier ».');
      return;
    }
    setLink(found);
    activate(found);
  }

  function back() {
    haptics('light');
    setError(null);
    setStep('credentials');
  }

  if (step === 'link') {
    return (
      <Card style={{ gap: 12 }}>
        <Text variant="titleMedium">Colle le lien reçu d&apos;Izly</Text>
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          Izly vient d&apos;envoyer un lien de connexion par SMS ou par e-mail. Appuie longuement dessus, copie-le puis
          colle-le ici. Ne l&apos;ouvre pas : il connecterait l&apos;app Izly à la place.
        </Text>
        <View>
          <TextInput
            mode="outlined"
            label="Lien de connexion"
            placeholder="https://…"
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            value={link}
            error={error !== null}
            onChangeText={setLink}
          />
          {error && (
            <HelperText type="error" visible>
              {error}
            </HelperText>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button mode="contained" icon="content-paste" disabled={busy} style={{ flex: 1 }} onPress={paste}>
            Coller
          </Button>
          <Button
            mode="contained-tonal"
            icon="link-variant"
            loading={busy}
            disabled={!link.trim() || busy}
            style={{ flex: 1 }}
            onPress={() => activate()}
          >
            Connecter
          </Button>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
          <Button compact disabled={busy} onPress={sendLink}>
            Renvoyer le lien
          </Button>
          <Button compact disabled={busy} onPress={back}>
            Modifier
          </Button>
          {onCancel && (
            <Button
              compact
              disabled={busy}
              onPress={() => {
                haptics('light');
                onCancel();
              }}
            >
              Annuler
            </Button>
          )}
        </View>
      </Card>
    );
  }

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {IZLY_APP && <EntAppIcon app={IZLY_APP} size={48} />}
        <View style={{ flex: 1 }}>
          <Text variant="titleMedium">Connecte ton compte Izly</Text>
          <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            Ton solde et ton QR code de paiement, directement dans l&apos;app.
          </Text>
        </View>
      </View>
      {/* recharge non gérée par l'app, dit avant la connexion */}
      <Banner
        tone="tertiary"
        icon="cash-remove"
        text="Le rechargement n'est pas compatible : il se fait toujours dans l'app ou sur le site Izly."
      />
      <TextInput
        mode="outlined"
        label="E-mail ou numéro de téléphone"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        keyboardType="email-address"
        value={login}
        onChangeText={setLogin}
      />
      <HelperText type="info" visible style={{ marginTop: -12 }}>
        Téléphone au format international (+33…)
      </HelperText>
      <View>
        <TextInput
          mode="outlined"
          label="Code secret"
          autoComplete="password"
          textContentType="password"
          keyboardType="number-pad"
          secureTextEntry
          maxLength={12}
          value={password}
          error={error !== null}
          onChangeText={setPassword}
          onSubmitEditing={sendLink}
        />
        <HelperText type={error ? 'error' : 'info'} visible>
          {error ?? 'Le code à 6 chiffres de ton compte Izly.'}
        </HelperText>
      </View>
      <Button mode="contained" icon="message-text-outline" loading={busy} disabled={!canSend} onPress={sendLink}>
        Recevoir le lien de connexion
      </Button>
      {onCancel && (
        <Button
          onPress={() => {
            haptics('light');
            onCancel();
          }}
        >
          Annuler
        </Button>
      )}
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        Izly n&apos;autorise qu&apos;une connexion à la fois : l&apos;app Izly de ce téléphone risque d&apos;être
        déconnectée.
      </Text>
    </Card>
  );
}
