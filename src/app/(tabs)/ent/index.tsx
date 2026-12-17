import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useNavigation, useRouter } from 'expo-router';
import { Icon, Snackbar, Text } from 'react-native-paper';

import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { Banner } from '@/src/components/ui/Banner';
import { Screen } from '@/src/components/ui/Screen';
import { HeaderButton } from '@/src/components/ui/ScreenHeader';
import { SectionTitle } from '@/src/components/ui/SectionTitle';
import { Tile, TileGrid } from '@/src/components/ui/Tile';
import { ENT_APPS, type EntApp } from '@/src/constants/ent';
import { useOnline } from '@/src/hooks/useOnline';
import { MAX_PINNED_APPS, togglePinnedApp, usePinnedApps } from '@/src/hooks/usePinnedApps';
import { useServiceStatuses } from '@/src/hooks/useServiceStatus';
import { useAppTheme } from '@/src/theme';
import { openEntApp } from '@/src/utils/browser';
import { haptics } from '@/src/utils/haptics';

export default function EntScreen() {
  const theme = useAppTheme();
  const c = theme.colors;
  const navigation = useNavigation();
  const router = useRouter();
  const pinned = usePinnedApps();
  const online = useOnline();
  const statuses = useServiceStatuses();
  // épingles modifiables seulement en mode modification, pour éviter les appuis par erreur
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => navigation.addListener('blur', () => setEditing(false)), [navigation]);

  function toggleEditing() {
    haptics(editing ? 'success' : 'light');
    setEditing(!editing);
  }

  function startEditing() {
    if (editing) return;
    haptics('medium');
    setEditing(true);
  }

  function openFreeRooms() {
    haptics('light');
    router.push('/free-rooms');
  }

  function togglePin(app: EntApp) {
    const wasPinned = pinned.includes(app.id);
    if (!togglePinnedApp(app.id)) {
      haptics('warning');
      setNotice(`Accès rapide complet : ${MAX_PINNED_APPS} apps maximum`);
      return;
    }
    haptics('selection');
    setNotice(wasPinned ? `${app.label} retiré de l'accès rapide` : `${app.label} épinglé à l'accès rapide`);
  }

  return (
    <Screen
      tab
      title="ENT"
      subtitle="Tes services universitaires"
      actions={
        <HeaderButton
          icon={editing ? 'check' : 'pencil-outline'}
          label={editing ? 'Terminer' : "Modifier l'accès rapide"}
          onPress={toggleEditing}
        />
      }
      overlay={
        <Snackbar visible={notice !== null} onDismiss={() => setNotice(null)} duration={2500}>
          {notice ?? ''}
        </Snackbar>
      }
    >
      <Tile
        icon="door-open"
        tone="secondary"
        label="Salles libres"
        subtitle="Trouver une salle libre maintenant"
        aside={<Icon source="chevron-right" size={24} color={c.onSurfaceVariant} />}
        accessibilityHint="Ouvre la recherche de salles libres"
        style={{ width: '100%' }}
        onPress={openFreeRooms}
      />

      {editing && (
        <Banner
          icon="pin-outline"
          text="Touche un service pour l'épingler à l'accès rapide ou l'en retirer"
          action={{ label: 'Terminer', onPress: toggleEditing }}
        />
      )}

      <View>
        <SectionTitle title="Services" aside={`${pinned.length}/${MAX_PINNED_APPS} épinglés`} />
        <TileGrid>
          {ENT_APPS.map((app) => {
            const isPinned = pinned.includes(app.id);
            const status = statuses[app.id] ?? null;
            return (
              <Tile
                key={app.id}
                label={app.label}
                subtitle={app.subtitle}
                badge={<EntAppIcon app={app} statusBackground={c.elevation.level2} />}
                aside={
                  editing ? (
                    <Icon
                      source={isPinned ? 'pin' : 'pin-outline'}
                      size={20}
                      color={isPinned ? c.primary : c.onSurfaceVariant}
                    />
                  ) : undefined
                }
                accessibilityHint={
                  editing
                    ? isPinned
                      ? "Retire le service de l'accès rapide"
                      : "Épingle le service à l'accès rapide"
                    : "Appui long pour modifier l'accès rapide"
                }
                // la bordure ne décale pas le contenu : 14 + 2 = le padding de 16 d'une tuile
                // grisé hors ligne : données en cache seulement, le qr izly reste utilisable
                style={{
                  padding: 14,
                  borderWidth: 2,
                  borderColor: isPinned ? c.primary : 'transparent',
                  opacity: status === 'offline' ? 0.5 : 1,
                }}
                onPress={() => (editing ? togglePin(app) : openEntApp(app.id, undefined, !online && !status))}
                onLongPress={startEditing}
              />
            );
          })}
        </TileGrid>
      </View>

      <Text variant="bodySmall" style={{ textAlign: 'center', color: c.onSurfaceVariant }}>
        Épingle jusqu&apos;à {MAX_PINNED_APPS} services pour les retrouver sur l&apos;accueil et sur l&apos;icône de
        l&apos;app.
      </Text>
    </Screen>
  );
}
