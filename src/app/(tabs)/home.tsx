import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, RefreshControl } from 'react-native';

import { useNavigation, useRouter } from 'expo-router';
import { Button, Text } from 'react-native-paper';

import { openUnicaLogin } from '@/src/components/unica/UnicaConsent';
import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { EmptyHome } from '@/src/components/home/EmptyHome';
import { AnnouncementSheet } from '@/src/components/home/AnnouncementSheet';
import { AverageCard } from '@/src/components/home/AverageCard';
import { HomeHeader } from '@/src/components/home/HomeHeader';
import { IzlyCard } from '@/src/components/home/IzlyCard';
import { NextClassCard } from '@/src/components/home/NextClassCard';
import { QuickAccess } from '@/src/components/home/QuickAccess';
import { SetupCarousel, useDismissedSetups, type SetupInvite } from '@/src/components/home/SetupCarousel';
import { WidgetSlot } from '@/src/components/home/WidgetSlot';
import { useIzlyInvite } from '@/src/components/izly/IzlyInvite';
import { openIzlyReconnect } from '@/src/components/izly/IzlyLinkPrompt';
import { IzlyPaySheet, type IzlyPayHandle } from '@/src/components/izly/IzlyPaySheet';
import { SignSheet, type SignHandle } from '@/src/components/sowesign/SignSheet';
import { isLunchTime } from '@/src/components/izly/IzlyPayTile';
import { Banner } from '@/src/components/ui/Banner';
import { IconBadge } from '@/src/components/ui/IconBadge';
import { Screen } from '@/src/components/ui/Screen';
import { getEntApp } from '@/src/constants/ent';
import { useSettings } from '@/src/context/SettingsContext';
import { useAgenda } from '@/src/hooks/useAgenda';
import { swapHomeWidgets, useHomeWidgets, type HomeWidgetId } from '@/src/hooks/useHomeWidgets';
import { syncIzly, useIzly } from '@/src/hooks/useIzly';
import { syncSoWeSign, useSoWeSign } from '@/src/hooks/useSoWeSign';
import { useServiceStatus } from '@/src/hooks/useServiceStatus';
import { loadGrades, refreshGradesOnNewDay, useUnica } from '@/src/hooks/useUnica';
import { useAppTheme } from '@/src/theme';
import { formatExamReminder } from '@/src/utils/agenda';
import { formatSyncTime } from '@/src/utils/date';
import { haptics } from '@/src/utils/haptics';
import { formatHolidayReminder } from '@/src/utils/holidays';

export default function HomeScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const theme = useAppTheme();
  const { holidays, izlyHome, roomsTab, sowesignHome } = useSettings();
  const agenda = useAgenda();
  const payRef = useRef<IzlyPayHandle>(null);
  const signRef = useRef<SignHandle>(null);
  const unica = useUnica();
  const izlyInvite = useIzlyInvite();
  const sowesign = useSoWeSign();
  const setups = useDismissedSetups();
  const pronoteStatus = useServiceStatus('pronote');
  const izlyStatus = useServiceStatus('izly');
  const izly = useIzly();
  // alertes de reconnexion masquées jusqu'au prochain lancement
  const [hiddenAlerts, setHiddenAlerts] = useState<string[]>([]);
  const widgetOrder = useHomeWidgets();
  // ordre des widgets modifiable seulement en mode réorganisation
  const [editing, setEditing] = useState(false);
  // à l'heure du déjeuner, izly propose le qr code
  const lunch = isLunchTime(agenda.now);

  // la moyenne générale de l'accueil : les notes se chargent sans attendre l'onglet
  useEffect(() => {
    if (unica.pronote && !unica.grades && !unica.error && !unica.loading) loadGrades();
  }, [unica.pronote, unica.grades, unica.error, unica.loading]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshGradesOnNewDay();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => navigation.addListener('blur', () => setEditing(false)), [navigation]);

  function openPay() {
    payRef.current?.open();
  }

  function editEdt() {
    haptics('light');
    router.push('/edt-config');
  }

  // l'emploi du temps et l'ENT sont des onglets : on bascule dessus sans empiler d'écran
  function openTimetable() {
    if (!agenda.configured) {
      editEdt();
      return;
    }
    haptics('medium');
    router.navigate('/timetable');
  }

  function openGrades() {
    haptics('light');
    router.navigate('/grades');
  }

  function openEnt() {
    haptics('light');
    router.navigate('/ent');
  }

  // les paramètres sont aussi un onglet : la roue dentée reste là où on a l'habitude de la trouver
  function openSettings() {
    haptics('light');
    router.navigate('/settings');
  }

  function openAccounts() {
    haptics('light');
    router.push('/unica');
  }

  // relance la configuration initiale, qui ramène à l'accueil une fois finie
  function openOobe() {
    haptics('medium');
    router.replace('/oobe');
  }

  function openSoWeSign() {
    haptics('light');
    router.push('/sowesign');
  }

  function openIzly() {
    haptics('light');
    router.push('/izly');
  }

  function refresh() {
    haptics('medium');
    if (agenda.configured) agenda.refresh();
    if (izlyHome) syncIzly();
    if (sowesignHome) syncSoWeSign();
    if (unica.pronote) loadGrades();
  }

  function retry() {
    haptics('medium');
    agenda.reload();
  }

  // un service pas encore configuré : ce qu'il apporte, jusqu'à ce qu'on ferme l'invitation
  const pronoteApp = getEntApp('pronote');
  const izlyApp = getEntApp('izly');
  const sowesignApp = getEntApp('sowesign');
  const invites: SetupInvite[] = [];
  const hideAlert = (id: string) => {
    haptics('selection');
    setHiddenAlerts((ids) => [...ids, id]);
  };
  // un service connecté qui demande une reconnexion passe avant les invitations
  if (pronoteStatus === 'reconnect' && pronoteApp && !hiddenAlerts.includes('pronote-reconnect')) {
    invites.push({
      id: 'pronote-reconnect',
      badge: <EntAppIcon app={pronoteApp} size={40} />,
      title: 'Reconnecte-toi à PronoteCampus',
      text: 'La connexion a expiré : tes notes ne sont plus mises à jour.',
      tone: 'error',
      onOpen: openUnicaLogin,
      onDismiss: () => hideAlert('pronote-reconnect'),
    });
  }
  if (izlyStatus === 'reconnect' && izlyApp && !hiddenAlerts.includes('izly-reconnect')) {
    invites.push({
      id: 'izly-reconnect',
      badge: <EntAppIcon app={izlyApp} size={40} />,
      title: 'Reconnecte-toi à Izly',
      text:
        izly.linkSentAt !== null
          ? 'Colle le lien reçu par SMS pour retrouver ton solde et ton QR code.'
          : "Izly a fermé la session, souvent après une connexion dans l'app officielle.",
      tone: 'error',
      onOpen: () => openIzlyReconnect(),
      onDismiss: () => hideAlert('izly-reconnect'),
    });
  }
  if (!agenda.configured && setups.dismissed && !setups.dismissed.includes('edt')) {
    invites.push({
      id: 'edt',
      badge: <IconBadge icon="calendar-month" size={40} />,
      title: 'Ajoute ton emploi du temps',
      text: "Ton prochain cours ici, en widget, et des rappels d'examens.",
      onOpen: editEdt,
      onDismiss: () => setups.dismiss('edt'),
    });
  }
  if (
    !unica.pronote &&
    !unica.pronoteUnavailable &&
    pronoteApp &&
    setups.dismissed &&
    !setups.dismissed.includes('pronote')
  ) {
    invites.push({
      id: 'pronote',
      badge: <EntAppIcon app={pronoteApp} size={40} />,
      title: "Tes notes en un coup d'œil",
      text: 'Ta moyenne ici et toutes tes notes, avec une seule connexion.',
      onOpen: openUnicaLogin,
      onDismiss: () => setups.dismiss('pronote'),
    });
  }
  if (izlyHome && izlyInvite.visible && izlyApp) {
    invites.push({
      id: 'izly',
      badge: <EntAppIcon app={izlyApp} size={40} />,
      title: "Paie au CROUS depuis l'app",
      text: "Ton solde et le QR code de paiement, directement sur l'accueil.",
      onOpen: openIzly,
      onDismiss: izlyInvite.dismiss,
    });
  }

  if (
    sowesignHome &&
    sowesign.loaded &&
    !sowesign.session &&
    sowesignApp &&
    setups.dismissed &&
    !setups.dismissed.includes('sowesign')
  ) {
    invites.push({
      id: 'sowesign',
      badge: <EntAppIcon app={sowesignApp} size={40} />,
      title: 'Émarge sans sortir ton app',
      text: "Scanne le QR code du cours et signe depuis l'accueil.",
      onOpen: () => router.push('/sowesign-login'),
      onDismiss: () => setups.dismiss('sowesign'),
    });
  }

  // aucun service : un seul appel à l'action, les alertes de reconnexion restent
  const empty = !agenda.configured && !unica.pronote && !unica.profile && izly.loaded && !izly.session;
  const shownInvites = empty ? invites.filter((invite) => invite.tone === 'error') : invites;

  const widgets: Record<HomeWidgetId, { title: string; content: ReactNode } | null> = {
    edt: agenda.configured
      ? {
          title: 'Prochains cours',
          content: <NextClassCard agenda={agenda} onOpen={openTimetable} onSetup={editEdt} onRetry={retry} />,
        }
      : null,
    // sans compte, l'invitation est dans le carrousel
    izly:
      izlyHome && izly.session
        ? {
            title: 'Solde Izly',
            content: <IzlyCard now={agenda.now} lunch={lunch} onOpen={openIzly} onPay={openPay} />,
          }
        : null,
    // l'onglet notes masqué : pas de moyenne à ouvrir
    average:
      unica.pronote && !roomsTab ? { title: 'Moyenne générale', content: <AverageCard onOpen={openGrades} /> } : null,
  };
  const shownWidgets = widgetOrder.filter((id) => widgets[id] !== null);
  const reordering = editing && shownWidgets.length > 1;

  function toggleEditing() {
    haptics(editing ? 'success' : 'light');
    setEditing(!editing);
  }

  function swap(id: HomeWidgetId, neighbour: HomeWidgetId | undefined) {
    if (!neighbour) return undefined;
    return () => {
      haptics('selection');
      swapHomeWidgets(id, neighbour);
    };
  }

  const showOffline = agenda.configured && agenda.offline && agenda.classes.length > 0;
  const holiday = holidays ? formatHolidayReminder(agenda.now) : null;
  // seulement l'heure de synchro : les comptes sont dans les paramètres
  const footer =
    agenda.configured && agenda.syncedAt ? `Synchronisé ${formatSyncTime(agenda.syncedAt, agenda.now)}` : null;

  return (
    <Screen
      tab
      header={<HomeHeader now={agenda.now} onAccounts={openAccounts} onSettings={openSettings} />}
      refreshControl={
        agenda.configured || unica.pronote || izly.session || sowesign.session ? (
          <RefreshControl
            refreshing={agenda.refreshing}
            onRefresh={refresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.elevation.level3}
          />
        ) : undefined
      }
      overlay={
        <>
          <AnnouncementSheet />
          <IzlyPaySheet ref={payRef} />
          <SignSheet ref={signRef} />
        </>
      }
    >
      {showOffline && (
        <Banner
          tone="error"
          icon="wifi-off"
          text={agenda.loading ? 'Nouvelle tentative…' : 'Hors ligne · EDT en cache'}
          action={agenda.loading ? undefined : { label: 'Réessayer', onPress: retry }}
          style={{ marginBottom: -8 }}
        />
      )}

      {holiday && <Banner tone="tertiary" icon="calendar-star" text={holiday} style={{ marginBottom: -8 }} />}

      {agenda.exams.length > 0 && (
        <Banner
          tone="tertiary"
          icon="file-document-edit-outline"
          text={formatExamReminder(agenda.exams, agenda.now)}
          action={{ label: 'Voir', onPress: openTimetable }}
          style={{ marginBottom: -8 }}
        />
      )}

      <QuickAccess
        now={agenda.now}
        onOpenEnt={openEnt}
        onSign={(course) => signRef.current?.open(course)}
        onOpenSoWeSign={openSoWeSign}
      />

      {/* rendu seulement s'il a du contenu : screen espace chaque enfant, même vide */}
      {shownInvites.length > 0 && <SetupCarousel invites={shownInvites} />}

      {empty && <EmptyHome onSetup={openOobe} />}

      {shownWidgets.map((id, index) => (
        <WidgetSlot
          key={id}
          title={widgets[id]?.title ?? ''}
          editing={reordering}
          onUp={swap(id, shownWidgets[index - 1])}
          onDown={swap(id, shownWidgets[index + 1])}
        >
          {widgets[id]?.content}
        </WidgetSlot>
      ))}

      {shownWidgets.length > 1 && (
        <Button
          mode={reordering ? 'contained-tonal' : 'text'}
          icon={reordering ? 'check' : 'swap-vertical'}
          style={{ alignSelf: 'center', marginVertical: -8 }}
          onPress={toggleEditing}
        >
          {reordering ? 'Terminer' : 'Réorganiser'}
        </Button>
      )}

      {footer && (
        <Text variant="bodySmall" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
          {footer}
        </Text>
      )}
    </Screen>
  );
}
