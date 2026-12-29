import { Share, View } from 'react-native';

import { useRouter } from 'expo-router';
import { Icon, Switch, Text } from 'react-native-paper';

import { openUnicaLogin } from '@/src/components/unica/UnicaConsent';
import { ModalAlertHost, showAlert } from '@/src/components/ui/AlertSheet';
import { Card } from '@/src/components/ui/Card';
import { EmptyState } from '@/src/components/ui/EmptyState';
import { IconBadge } from '@/src/components/ui/IconBadge';
import { ListGroup, ListItem } from '@/src/components/ui/ListGroup';
import { Screen } from '@/src/components/ui/Screen';
import { SectionTitle } from '@/src/components/ui/SectionTitle';
import { IS_BETA } from '@/src/constants/config';
import { useSettings } from '@/src/context/SettingsContext';
import { logoutIzly, useIzly } from '@/src/hooks/useIzly';
import { logoutSoWeSign, useSoWeSign } from '@/src/hooks/useSoWeSign';
import { signOutUnica, useUnica } from '@/src/hooks/useUnica';
import { PROGRAM_SUFFIX } from '@/src/services/edt';
import { pronoteJournal } from '@/src/services/pronote';
import type { UnicaProfile } from '@/src/services/unica';
import { useAppTheme } from '@/src/theme';
import { formatMonth } from '@/src/utils/date';
import { haptics } from '@/src/utils/haptics';

// "2028-06-19" : "19 juin 2028"
function formatDate(iso: string): string {
  const date = new Date(`${iso}T12:00:00`);
  return `${date.getDate()} ${formatMonth(date).toLowerCase()}`;
}

// année d'inscription "2025" : "2025-2026"
function formatYear(year: string): string {
  return /^\d{4}$/.test(year) ? `${year}-${Number(year) + 1}` : year;
}

// compte unica : infos lues sur le cas et services qui en dépendent
export default function UnicaScreen() {
  const unica = useUnica();
  const connected = unica.profile !== null || unica.pronote;

  function signIn() {
    openUnicaLogin();
  }

  function signOut() {
    haptics('warning');
    showAlert({
      title: 'Compte UniCA',
      message:
        "Déconnecter ton compte UniCA de l'app ? Tes notes ne seront plus affichées, ton emploi du temps reste configuré.",
      icon: 'logout',
      buttons: [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Déconnecter',
          style: 'destructive',
          onPress: async () => {
            await signOutUnica();
            haptics('success');
          },
        },
      ],
    });
  }

  // un bloc par section, sans fragment : screen espace ses enfants directs de façon égale
  return (
    <Screen modal title="Mes comptes" subtitle="UniCA, SoWeSign et Izly" overlay={<ModalAlertHost />}>
      {connected && (
        <AccountCard name={unica.profile?.name ?? unica.name ?? 'Compte UniCA'} login={unica.profile?.login} />
      )}
      {connected && <AccountDetails profile={unica.profile} onSignIn={signIn} onSignOut={signOut} />}
      {connected && !unica.profile && (
        <Card>
          <EmptyState
            icon="account-sync-outline"
            title="Infos du compte"
            text="Reconnecte-toi pour afficher ton numéro étudiant et ta formation."
            action={{ label: 'Se reconnecter', icon: 'login', onPress: signIn }}
          />
        </Card>
      )}
      {!connected && (
        <Card>
          <EmptyState
            icon="account-school-outline"
            title="Connecte ton compte UniCA"
            text="Une seule connexion avec tes identifiants de l'université : l'app configure ton emploi du temps et affiche tes notes de PronoteCampus."
            action={{ label: 'Se connecter', icon: 'login', onPress: signIn }}
          />
        </Card>
      )}
      {connected && unica.profile && <EdtChoice profile={unica.profile} />}
      <SoWeSignSection />
      <IzlySection />
      {IS_BETA && <Journal />}
      {/* réglage secondaire, tout en bas */}
      <TabChoice />
    </Screen>
  );
}

// mode bêta : étapes des connexions à pronotecampus, sans secret, à partager
function Journal() {
  const lines = pronoteJournal.slice();

  return (
    <View>
      <SectionTitle title="Bêta" />
      <ListGroup>
        <ListItem
          icon="text-box-search-outline"
          tone="tertiary"
          title="Journal de connexion"
          subtitle={lines.length > 0 ? `${lines.length} lignes · partager` : 'Aucune connexion enregistrée'}
          onPress={lines.length > 0 ? () => Share.share({ message: lines.join('\n') }) : undefined}
        />
      </ListGroup>
    </View>
  );
}

function AccountCard({ name, login }: { name: string; login?: string }) {
  const theme = useAppTheme();

  return (
    <Card style={{ backgroundColor: theme.colors.primaryContainer }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <IconBadge icon="account-school" size={48} filled />
        <View style={{ flex: 1 }}>
          <Text variant="titleLarge" style={{ color: theme.colors.onPrimaryContainer }}>
            {name}
          </Text>
          {login && (
            <Text variant="labelLarge" style={{ color: theme.colors.onPrimaryContainer, opacity: 0.85 }}>
              {login}
            </Text>
          )}
        </View>
      </View>
    </Card>
  );
}

interface AccountDetailsProps {
  profile: UnicaProfile | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

// infos du compte puis ses actions, dans le même bloc que les autres comptes
function AccountDetails({ profile, onSignIn, onSignOut }: AccountDetailsProps) {
  const program = profile
    ? [profile.program, profile.year && formatYear(profile.year)].filter(Boolean).join(' · ')
    : '';

  return (
    <View>
      <SectionTitle title="Compte" />
      <ListGroup>
        {profile?.studentId && (
          <ListItem icon="card-account-details-outline" title="Numéro étudiant" subtitle={profile.studentId} />
        )}
        {profile?.email && <ListItem icon="email-outline" title="Adresse mail" subtitle={profile.email} />}
        {program !== '' && <ListItem icon="school-outline" title="Formation" subtitle={program} />}
        {profile?.validUntil && (
          <ListItem
            icon="calendar-clock-outline"
            tone="tertiary"
            title="Compte actif"
            subtitle={`Jusqu'au ${formatDate(profile.validUntil)}`}
          />
        )}
        <ListItem icon="login" tone="primary" title="Se reconnecter" onPress={onSignIn} />
        <ListItem icon="logout" tone="error" title="Se déconnecter du compte UniCA" onPress={onSignOut} />
      </ListGroup>
    </View>
  );
}

// hors polytech, pas de notes : les salles libres prennent leur onglet
function TabChoice() {
  const { roomsTab, setRoomsTab } = useSettings();

  function toggle(on: boolean) {
    haptics('selection');
    setRoomsTab(on);
  }

  return (
    <View>
      <SectionTitle title="Barre d'onglets" />
      <ListGroup>
        <ListItem
          icon="door-open"
          tone="primary"
          title="Salles libres à la place des notes"
          subtitle={roomsTab ? 'Onglet Salles' : 'Onglet Notes'}
          onPress={() => toggle(!roomsTab)}
          right={<Switch value={roomsTab} onValueChange={toggle} />}
        />
      </ListGroup>
    </View>
  );
}

// compte sowesign : émargement depuis l'accueil
function SoWeSignSection() {
  const router = useRouter();
  const sowesign = useSoWeSign();
  const { sowesignHome, setSowesignHome } = useSettings();
  const session = sowesign.session;

  function toggleHome(on: boolean) {
    haptics('selection');
    setSowesignHome(on);
  }

  // écran poussé ou connexion en modale : la modale des comptes se ferme d'abord
  function open() {
    haptics('light');
    router.back();
    router.push(session ? '/sowesign' : '/sowesign-login');
  }

  function remove() {
    haptics('warning');
    showAlert({
      title: 'Supprimer le compte SoWeSign',
      message: "Ton compte SoWeSign sera retiré de l'app. Tu pourras le reconnecter à tout moment.",
      icon: 'logout',
      buttons: [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            await logoutSoWeSign();
            haptics('success');
          },
        },
      ],
    });
  }

  return (
    <View>
      <SectionTitle title="SoWeSign" />
      <ListGroup>
        {session ? (
          <>
            <ListItem
              icon="draw-pen"
              tone="tertiary"
              title="Compte SoWeSign"
              subtitle={sowesign.expired ? 'Session expirée' : sowesign.session?.name || 'Connecté'}
              onPress={open}
            />
            <ListItem icon="delete-outline" tone="error" title="Supprimer le compte SoWeSign" onPress={remove} />
          </>
        ) : (
          <ListItem
            icon="plus"
            tone="tertiary"
            title="Ajouter le compte SoWeSign"
            subtitle="Scan du QR code et signature"
            onPress={open}
          />
        )}
        <ListItem
          icon="home-outline"
          tone="tertiary"
          title="SoWeSign sur l'accueil"
          subtitle={session ? "Raccourci d'émargement" : "Invitation à l'ajouter"}
          onPress={() => toggleHome(!sowesignHome)}
          right={<Switch value={sowesignHome} onValueChange={toggleHome} />}
        />
      </ListGroup>
    </View>
  );
}

// compte izly, indépendant du cas, et son widget sur l'accueil
function IzlySection() {
  const router = useRouter();
  const izly = useIzly();
  const { izlyHome, setIzlyHome } = useSettings();
  const session = izly.session;

  // l'écran izly est poussé : la modale se ferme d'abord
  function open() {
    haptics('light');
    router.back();
    router.push('/izly');
  }

  function remove() {
    haptics('warning');
    showAlert({
      title: 'Supprimer le compte Izly',
      message: "Ton compte Izly sera retiré de l'app. Tu pourras le reconnecter à tout moment.",
      icon: 'logout',
      buttons: [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            await logoutIzly();
            haptics('success');
          },
        },
      ],
    });
  }

  function toggleHome(on: boolean) {
    haptics('selection');
    setIzlyHome(on);
  }

  return (
    <View>
      <SectionTitle title="Izly" />
      <ListGroup>
        {session ? (
          <ListItem icon="delete-outline" tone="error" title="Supprimer le compte Izly" onPress={remove} />
        ) : (
          <ListItem
            icon="plus"
            tone="secondary"
            title="Ajouter le compte Izly"
            subtitle="Solde et QR code de paiement"
            onPress={open}
          />
        )}
        <ListItem
          icon="home-outline"
          tone="tertiary"
          title="Izly sur l'accueil"
          subtitle={session ? 'Widget du solde' : "Invitation à l'ajouter"}
          onPress={() => toggleHome(!izlyHome)}
          right={<Switch value={izlyHome} onValueChange={toggleHome} />}
        />
      </ListGroup>
    </View>
  );
}

// edt individuel (numéro étudiant) ou de la formation (code du diplôme), en un appui
function EdtChoice({ profile }: { profile: UnicaProfile }) {
  const theme = useAppTheme();
  const { adeid, setAdeid } = useSettings();
  const program = profile.program ? `${profile.program}${PROGRAM_SUFFIX}` : null;
  if (!profile.studentId && !program) return null;

  function choose(code: string) {
    if (code === adeid) return;
    haptics('success');
    setAdeid(code);
  }

  const check = (code: string) =>
    code === adeid ? <Icon source="check" size={24} color={theme.colors.primary} /> : null;

  return (
    <View>
      <SectionTitle title="Emploi du temps" />
      <ListGroup>
        {profile.studentId && (
          <ListItem
            icon="account"
            title="Individuel"
            subtitle={profile.studentId}
            onPress={() => choose(profile.studentId!)}
            right={check(profile.studentId)}
          />
        )}
        {program && profile.program && (
          <ListItem
            icon="account-group"
            title="Formation"
            subtitle={profile.program}
            onPress={() => choose(program)}
            right={check(program)}
          />
        )}
      </ListGroup>
      <Text variant="bodySmall" style={{ marginTop: 12, paddingHorizontal: 4, color: theme.colors.onSurfaceVariant }}>
        L&apos;EDT individuel ne garde que tes groupes, celui de la formation montre tous les cours.
      </Text>
    </View>
  );
}
