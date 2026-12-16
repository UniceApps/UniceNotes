import { useEffect, useRef } from 'react';
import { RefreshControl } from 'react-native';

import { useRouter } from 'expo-router';
import { Text } from 'react-native-paper';

import { openUnicaLogin } from '@/src/components/unica/UnicaConsent';
import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { AnnouncementSheet } from '@/src/components/home/AnnouncementSheet';
import { HomeHeader } from '@/src/components/home/HomeHeader';
import { NextClassCard } from '@/src/components/home/NextClassCard';
import { QuickAccess } from '@/src/components/home/QuickAccess';
import { SetupCarousel, useDismissedSetups, type SetupInvite } from '@/src/components/home/SetupCarousel';
import { useIzlyInvite } from '@/src/components/izly/IzlyInvite';
import { IzlyPaySheet, type IzlyPayHandle } from '@/src/components/izly/IzlyPaySheet';
import { isLunchTime } from '@/src/components/izly/IzlyPayTile';
import { Banner } from '@/src/components/ui/Banner';
import { IconBadge } from '@/src/components/ui/IconBadge';
import { Screen } from '@/src/components/ui/Screen';
import { getEntApp } from '@/src/constants/ent';
import { useSettings } from '@/src/context/SettingsContext';
import { useAgenda } from '@/src/hooks/useAgenda';
import { syncIzly } from '@/src/hooks/useIzly';
import { loadGrades, useUnica } from '@/src/hooks/useUnica';
import { useAppTheme } from '@/src/theme';
import { formatExamReminder } from '@/src/utils/agenda';
import { formatSyncTime } from '@/src/utils/date';
import { haptics } from '@/src/utils/haptics';
import { formatHolidayReminder } from '@/src/utils/holidays';

export default function HomeScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const { holidays, izlyHome } = useSettings();
  const agenda = useAgenda();
  const payRef = useRef<IzlyPayHandle>(null);
  const unica = useUnica();
  const izlyInvite = useIzlyInvite();
  const setups = useDismissedSetups();
  // à l'heure du déjeuner, izly propose le qr code
  const lunch = isLunchTime(agenda.now);

  // la moyenne générale de l'accueil : les notes se chargent sans attendre l'onglet
  useEffect(() => {
    if (unica.pronote && !unica.grades && !unica.error && !unica.loading) loadGrades();
  }, [unica.pronote, unica.grades, unica.error, unica.loading]);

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

  function openIzly() {
    haptics('light');
    router.push('/izly');
  }

  function refresh() {
    haptics('medium');
    agenda.refresh();
    syncIzly();
    if (unica.pronote) loadGrades(unica.grades?.period?.id);
  }

  function retry() {
    haptics('medium');
    agenda.reload();
  }

  // un service pas encore configuré : ce qu'il apporte, jusqu'à ce qu'on ferme l'invitation
  const pronoteApp = getEntApp('pronote');
  const izlyApp = getEntApp('izly');
  const invites: SetupInvite[] = [];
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
        agenda.configured ? (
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

      <QuickAccess lunch={lunch} onOpenGrades={openGrades} onPay={openPay} onOpenEnt={openEnt} />

      {/* rendu seulement s'il a du contenu : screen espace chaque enfant, même vide */}
      {invites.length > 0 && <SetupCarousel invites={invites} />}

      {agenda.configured && <NextClassCard agenda={agenda} onOpen={openTimetable} onSetup={editEdt} onRetry={retry} />}

      {footer && (
        <Text variant="bodySmall" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
          {footer}
        </Text>
      )}
    </Screen>
  );
}
