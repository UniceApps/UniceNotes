import { useEffect } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { useRouter } from 'expo-router';
import { Chip, Text } from 'react-native-paper';

import { openUnicaLogin } from '@/src/components/unica/UnicaConsent';
import { GradesSummary } from '@/src/components/grades/GradesSummary';
import { SubjectCard } from '@/src/components/grades/SubjectCard';
import { Banner } from '@/src/components/ui/Banner';
import { Card } from '@/src/components/ui/Card';
import { EmptyState } from '@/src/components/ui/EmptyState';
import { ListGroup, ListItem } from '@/src/components/ui/ListGroup';
import { Screen } from '@/src/components/ui/Screen';
import { HeaderButton } from '@/src/components/ui/ScreenHeader';
import { Bone, Skeleton } from '@/src/components/ui/Skeleton';
import { useSettings } from '@/src/context/SettingsContext';
import { loadGrades, selectGradesPeriod, useUnica } from '@/src/hooks/useUnica';
import { useAppTheme } from '@/src/theme';
import { openNativeApp } from '@/src/utils/browser';
import { haptics } from '@/src/utils/haptics';

// notes de PronoteCampus, chargées à l'ouverture et gardées en mémoire jusqu'à la fermeture de l'app ; seule la moyenne générale est historisée
export default function GradesScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const unica = useUnica();
  const { setRoomsTab } = useSettings();
  const { grades, error, loading } = unica;
  const connected = unica.pronote;
  const needsLogin = !connected || error?.kind === 'credentials';
  // compte unica refusé par pronotecampus, le serveur de polytech
  const unavailable = !connected && unica.pronoteUnavailable;

  // à l'ouverture et après une connexion ; une erreur attend le bouton Réessayer
  useEffect(() => {
    if (connected && !grades && !error && !loading) loadGrades();
  }, [connected, grades, error, loading]);

  function signIn() {
    openUnicaLogin();
  }

  function openWeb() {
    haptics('light');
    router.navigate({ pathname: '/ent/browser', params: { app: 'pronote' } });
  }

  // l'app hyperplanning si elle est installée, sinon la version web
  async function openApp() {
    haptics('light');
    if (!(await openNativeApp('pronote'))) openWeb();
  }

  function refresh() {
    haptics('medium');
    loadGrades(grades?.period?.id);
  }

  function selectPeriod(id: string) {
    if (id === grades?.period?.id || loading) return;
    haptics('selection');
    selectGradesPeriod(id);
  }

  // pas à polytech : l'onglet devient les salles libres, ouvert tout de suite
  function switchToRooms() {
    haptics('success');
    router.navigate('/rooms');
    setRoomsTab(true);
  }

  function openAccount() {
    haptics('light');
    router.push('/unica');
  }

  return (
    <Screen
      tab
      title="Notes"
      subtitle={connected && unica.name ? `PronoteCampus · ${unica.name}` : 'PronoteCampus'}
      actions={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <HeaderButton icon="web" label="Ouvrir la version web" onPress={openWeb} />
          {(connected || unica.profile) && (
            <HeaderButton icon="account-school-outline" label="Compte UniCA" onPress={openAccount} />
          )}
        </View>
      }
      refreshControl={
        connected ? (
          <RefreshControl
            refreshing={loading && !!grades}
            onRefresh={refresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.elevation.level3}
          />
        ) : undefined
      }
    >
      {unavailable && (
        <Card>
          <EmptyState
            icon="school-outline"
            title="Notes indisponibles"
            text="PronoteCampus n'est utilisé que par Polytech : il n'est pas disponible pour ton compte UniCA. Si tu es à Polytech, réessaie la connexion."
            action={{ label: 'Réessayer', icon: 'refresh', onPress: signIn }}
          />
        </Card>
      )}

      {needsLogin && !unavailable && (
        <Card>
          <EmptyState
            icon={connected ? 'account-key-outline' : 'school-outline'}
            title={connected ? 'Reconnecte-toi' : 'Tes notes, ici'}
            text={
              connected
                ? 'Ta connexion à PronoteCampus a expiré : reconnecte-toi avec ton compte UniCA.'
                : 'Connecte ton compte UniCA pour voir tes notes et tes moyennes de PronoteCampus sans quitter l’app.'
            }
            action={{ label: 'Se connecter', icon: 'login', onPress: signIn }}
          />
        </Card>
      )}
      {needsLogin && (
        <ListGroup>
          {!unavailable && (
            <ListItem
              icon="open-in-app"
              title="Ouvrir l'app PronoteCampus"
              subtitle="Ou la version web si l'app n'est pas installée"
              external
              onPress={openApp}
            />
          )}
          <ListItem
            icon="door-open"
            title="Remplacer cet onglet par les salles libres"
            subtitle="Modifiable dans Mes comptes"
            onPress={switchToRooms}
          />
        </ListGroup>
      )}

      {error && !needsLogin && (
        <Banner
          tone="error"
          icon="alert-circle-outline"
          text={error.message}
          action={loading ? undefined : { label: 'Réessayer', onPress: refresh }}
        />
      )}

      {!needsLogin && grades && grades.periods.length > 1 && (
        // déborde de la marge de la page pour défiler jusqu'au bord de l'écran
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -20 }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
        >
          {grades.periods.map((period) => (
            <Chip
              key={period.id}
              selected={period.id === grades.period?.id}
              showSelectedCheck
              onPress={() => selectPeriod(period.id)}
            >
              {period.label}
            </Chip>
          ))}
        </ScrollView>
      )}

      {!needsLogin && !grades && loading && <GradesSkeleton />}

      {!needsLogin && grades && <GradesSummary grades={grades} />}

      {!needsLogin && grades && grades.subjects.length === 0 && (
        <Card>
          <EmptyState
            icon="clipboard-text-outline"
            title="Aucune note"
            text={grades.message ?? 'Aucune note publiée pour cette période pour le moment.'}
          />
        </Card>
      )}

      {!needsLogin && grades?.subjects.map((subject) => <SubjectCard key={subject.id} subject={subject} />)}

      {!needsLogin && grades && (
        <Text variant="bodySmall" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
          Moyennes calculées par PronoteCampus, ou par l&apos;app avec les coefficients quand elles ne sont pas
          publiées.
        </Text>
      )}
    </Screen>
  );
}

function GradesSkeleton() {
  const theme = useAppTheme();
  return (
    <Skeleton label="Chargement des notes">
      <View style={{ gap: 24 }}>
        <View style={{ borderRadius: 28, padding: 20, gap: 12, backgroundColor: theme.colors.primaryContainer }}>
          <Bone width="45%" color={theme.colors.onPrimaryContainer} />
          <Bone width="30%" height={44} color={theme.colors.onPrimaryContainer} />
          <Bone width="60%" color={theme.colors.onPrimaryContainer} />
        </View>
        {[0, 1].map((index) => (
          <Card key={index} style={{ gap: 14 }}>
            <Bone width="55%" height={22} />
            <Bone width="80%" />
            <Bone width="70%" />
          </Card>
        ))}
      </View>
    </Skeleton>
  );
}
