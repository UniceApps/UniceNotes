import { useEffect, useRef } from 'react';
import { RefreshControl, View } from 'react-native';

import { useRouter } from 'expo-router';
import { Button, Text } from 'react-native-paper';

import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { SignSheet, type SignHandle } from '@/src/components/sowesign/SignSheet';
import { showAlert } from '@/src/components/ui/AlertSheet';
import { Banner } from '@/src/components/ui/Banner';
import { Card } from '@/src/components/ui/Card';
import { EmptyState } from '@/src/components/ui/EmptyState';
import { ListGroup, ListItem } from '@/src/components/ui/ListGroup';
import { Screen } from '@/src/components/ui/Screen';
import { SectionTitle } from '@/src/components/ui/SectionTitle';
import { getEntApp } from '@/src/constants/ent';
import { useNow } from '@/src/hooks/useNow';
import { logoutSoWeSign, openCourse, syncSoWeSign, syncSoWeSignIfStale, useSoWeSign } from '@/src/hooks/useSoWeSign';
import type { SoWeSignCourse } from '@/src/services/sowesign';
import { useAppTheme } from '@/src/theme';
import { openNativeApp, openURL } from '@/src/utils/browser';
import { formatClock, formatDay } from '@/src/utils/date';
import { haptics } from '@/src/utils/haptics';

const APP = getEntApp('sowesign');
const MAX_UPCOMING = 3;
const MAX_SIGNED = 20;

// l'app sowesign si elle est installée, sinon son site
async function openSoWeSignApp() {
  haptics('light');
  if (await openNativeApp('sowesign')) return;
  if (APP) openURL(APP.url);
}

function courseSubtitle(course: SoWeSignCourse, now: Date): string {
  const start = new Date(course.start);
  return [`${formatDay(start, now)} · ${formatClock(start)}–${formatClock(new Date(course.end))}`, course.room]
    .filter(Boolean)
    .join(' · ');
}

// émargement : cours ouvert, cours à venir et cours déjà signés
export default function SoWeSignScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const sowesign = useSoWeSign();
  const now = useNow();
  const signRef = useRef<SignHandle>(null);
  const connected = sowesign.session !== null;

  useEffect(() => {
    if (connected) syncSoWeSignIfStale();
  }, [connected]);

  function refresh() {
    haptics('medium');
    syncSoWeSign();
  }

  function signIn() {
    haptics('light');
    router.push('/sowesign-login');
  }

  function logout() {
    haptics('warning');
    showAlert({
      title: 'Déconnecter SoWeSign',
      message: "Ton compte SoWeSign sera retiré de l'app. Tu pourras le reconnecter à tout moment.",
      icon: 'logout',
      buttons: [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Déconnecter',
          style: 'destructive',
          onPress: async () => {
            await logoutSoWeSign();
            haptics('success');
          },
        },
      ],
    });
  }

  const courses = sowesign.courses ?? [];
  const open = openCourse(sowesign.courses, now);
  const time = now.getTime();
  const upcoming = courses.filter((course) => course.start > time && course.id !== open?.id).slice(0, MAX_UPCOMING);
  const signed = courses
    .filter((course) => course.signed)
    .sort((a, b) => b.start - a.start)
    .slice(0, MAX_SIGNED);
  // passés sans signature
  const missed = courses.filter((course) => !course.signed && course.end <= time);

  return (
    <Screen
      title="SoWeSign"
      subtitle={connected ? sowesign.session?.name || 'Émargement' : 'Émargement'}
      refreshControl={
        connected ? (
          <RefreshControl
            refreshing={sowesign.syncing}
            onRefresh={refresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.elevation.level3}
          />
        ) : undefined
      }
      overlay={<SignSheet ref={signRef} />}
    >
      {connected && sowesign.expired && (
        <Banner
          tone="error"
          icon="account-alert-outline"
          text="Session expirée"
          action={{ label: 'Reconnecter', onPress: signIn }}
        />
      )}
      {connected && !sowesign.expired && sowesign.error && (
        <Banner tone="error" icon="wifi-off" text={sowesign.error} action={{ label: 'Réessayer', onPress: refresh }} />
      )}

      {connected && (
        <Card style={{ backgroundColor: open ? theme.colors.primaryContainer : undefined, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            {APP && <EntAppIcon app={APP} size={48} />}
            <View style={{ flex: 1 }}>
              <Text
                variant="labelLarge"
                style={{ color: open ? theme.colors.onPrimaryContainer : theme.colors.onSurfaceVariant }}
              >
                {open ? 'Émargement ouvert' : 'Aucun émargement en cours'}
              </Text>
              <Text variant="titleLarge" style={{ color: open ? theme.colors.onPrimaryContainer : undefined }}>
                {open ? open.title : upcoming[0] ? `Prochain : ${upcoming[0].title}` : 'Rien de prévu'}
              </Text>
              {(open ?? upcoming[0]) && (
                <Text
                  variant="bodyMedium"
                  style={{ color: open ? theme.colors.onPrimaryContainer : theme.colors.onSurfaceVariant }}
                >
                  {courseSubtitle((open ?? upcoming[0])!, now)}
                </Text>
              )}
            </View>
          </View>
          {open && (
            <Button
              mode="contained"
              icon="qrcode-scan"
              contentStyle={{ height: 48 }}
              onPress={() => signRef.current?.open(open)}
            >
              Scanner et signer
            </Button>
          )}
        </Card>
      )}

      {connected && sowesign.courses && (
        <View>
          <SectionTitle title="Cours à venir" />
          {upcoming.length === 0 ? (
            <Card>
              <Text variant="bodyMedium" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
                Aucun cours à émarger prochainement.
              </Text>
            </Card>
          ) : (
            <ListGroup>
              {upcoming.map((course) => (
                <ListItem
                  key={course.id}
                  icon="calendar-clock"
                  tone="secondary"
                  title={course.title}
                  subtitle={courseSubtitle(course, now)}
                />
              ))}
            </ListGroup>
          )}
        </View>
      )}

      {connected && missed.length > 0 && (
        <View>
          <SectionTitle title="Non signés" />
          <ListGroup>
            {missed.map((course) => (
              <ListItem
                key={course.id}
                icon="alert-circle-outline"
                tone="error"
                title={course.title}
                subtitle={courseSubtitle(course, now)}
              />
            ))}
          </ListGroup>
        </View>
      )}

      {connected && signed.length > 0 && (
        <View>
          <SectionTitle title="Déjà signés" />
          <ListGroup>
            {signed.map((course) => (
              <ListItem
                key={course.id}
                icon="check-circle-outline"
                tone="primary"
                title={course.title}
                subtitle={courseSubtitle(course, now)}
              />
            ))}
          </ListGroup>
        </View>
      )}

      {connected && (
        <View>
          <SectionTitle title="Compte" />
          <ListGroup>
            <ListItem
              icon="open-in-app"
              title="Ouvrir l'app SoWeSign"
              subtitle="Justificatifs et documents à signer"
              external
              onPress={openSoWeSignApp}
            />
            <ListItem icon="logout" tone="error" title="Déconnecter SoWeSign" onPress={logout} />
          </ListGroup>
        </View>
      )}

      {sowesign.loaded && !connected && (
        <Card>
          <EmptyState
            icon="draw-pen"
            title="Émarge depuis UniceNotes"
            text="Scanne le QR code du cours et signe ta présence sans quitter l'app."
            action={{ label: 'Se connecter à SoWeSign', icon: 'login', onPress: signIn }}
          />
        </Card>
      )}

      <Text variant="bodySmall" style={{ textAlign: 'center', color: theme.colors.onSurfaceVariant }}>
        UniceNotes n&apos;est pas lié à SoWeSign. Ta session reste chiffrée sur cet appareil.
      </Text>
    </Screen>
  );
}
