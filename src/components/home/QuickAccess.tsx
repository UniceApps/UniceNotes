import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import { Text } from 'react-native-paper';

import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { showAlert } from '@/src/components/ui/AlertSheet';
import { PressableScale } from '@/src/components/ui/PressableScale';
import { ENT_APPS, getEntApp, type EntApp } from '@/src/constants/ent';
import { useSettings } from '@/src/context/SettingsContext';
import { useIzly } from '@/src/hooks/useIzly';
import { useOnline } from '@/src/hooks/useOnline';
import { togglePinnedApp, usePinnedApps } from '@/src/hooks/usePinnedApps';
import { useServiceStatuses } from '@/src/hooks/useServiceStatus';
import { openCourse, syncSoWeSignIfStale, useSoWeSign } from '@/src/hooks/useSoWeSign';
import { useUnica } from '@/src/hooks/useUnica';
import type { SoWeSignCourse } from '@/src/services/sowesign';
import { getToneColors, useAppTheme, type Tone } from '@/src/theme';
import { openEntApp } from '@/src/utils/browser';
import { haptics } from '@/src/utils/haptics';

const BADGE = 36;

interface ShortcutProps {
  badge: ReactNode;
  title: string;
  subtitle: string;
  // conteneur coloré pour une action à voir en premier
  tone?: Tone;
  // service intégré hors ligne : grisé, ses données en cache restent consultables
  dimmed?: boolean;
  accessibilityHint?: string;
  onPress: () => void;
  onLongPress?: () => void;
}

// raccourci compact, deux par ligne : l'info utile en titre
function Shortcut({ badge, title, subtitle, tone, dimmed, accessibilityHint, onPress, onLongPress }: ShortcutProps) {
  const theme = useAppTheme();
  const colors = tone ? getToneColors(theme, tone) : null;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${subtitle}`}
      accessibilityHint={accessibilityHint}
      style={{
        flexGrow: 1,
        width: '40%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 20,
        backgroundColor: colors?.container ?? theme.colors.elevation.level2,
        opacity: dimmed ? 0.5 : 1,
      }}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      {badge}
      <View style={{ flex: 1 }}>
        <Text variant="titleSmall" numberOfLines={1} style={{ color: colors?.onContainer ?? theme.colors.onSurface }}>
          {title}
        </Text>
        <Text
          variant="bodySmall"
          numberOfLines={1}
          style={{ color: colors?.onContainer ?? theme.colors.onSurfaceVariant }}
        >
          {subtitle}
        </Text>
      </View>
    </PressableScale>
  );
}

interface QuickAccessProps {
  now: Date;
  onOpenEnt: () => void;
  // cours ouvert à l'émargement : scan puis signature
  onSign: (course: SoWeSignCourse) => void;
  onOpenSoWeSign: () => void;
}

// émargement, apps épinglées puis le reste de l'ENT
export function QuickAccess({ now, onOpenEnt, onSign, onOpenSoWeSign }: QuickAccessProps) {
  const theme = useAppTheme();
  const tile = theme.colors.elevation.level2;
  const { izlyHome, roomsTab, sowesignHome } = useSettings();
  const unica = useUnica();
  const izly = useIzly();
  const online = useOnline();
  const statuses = useServiceStatuses();
  const pinnedIds = usePinnedApps();
  const sowesign = useSoWeSign();
  const sowesignApp = getEntApp('sowesign');

  // pronotecampus et izly ont déjà leur widget sur l'accueil
  const withAverage = unica.pronote && !roomsTab;
  const withIzly = izlyHome && !!izly.session;
  // connecté, sowesign a son raccourci d'émargement
  const withSoWeSign = sowesignHome && !!sowesignApp && !!sowesign.session;
  const pinned = pinnedIds
    .filter(
      (id) =>
        !(withAverage && id === 'pronote') && !(withIzly && id === 'izly') && !(withSoWeSign && id === 'sowesign'),
    )
    .map((id) => getEntApp(id))
    .filter((app): app is EntApp => app !== undefined);
  const others = ENT_APPS.filter((app) => !pinnedIds.includes(app.id));

  useEffect(() => {
    if (withSoWeSign) syncSoWeSignIfStale();
  }, [withSoWeSign]);

  function confirmUnpin(app: EntApp) {
    haptics('warning');
    showAlert({
      title: app.label,
      message: "Retirer ce service de l'accès rapide ?",
      icon: 'pin-off-outline',
      buttons: [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Retirer',
          style: 'destructive',
          onPress: () => {
            togglePinnedApp(app.id);
            haptics('selection');
          },
        },
      ],
    });
  }

  const open = withSoWeSign ? openCourse(sowesign.courses, now) : null;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {withSoWeSign && sowesignApp && (
        <Shortcut
          badge={<EntAppIcon app={sowesignApp} size={BADGE} statusBackground={open ? undefined : tile} />}
          title={open ? 'Signer' : 'SoWeSign'}
          subtitle={open ? open.title : sowesign.expired ? 'Reconnecte-toi' : 'Émargement'}
          tone={open ? 'tertiary' : undefined}
          dimmed={!open && statuses.sowesign === 'offline'}
          accessibilityHint={
            open ? 'Scanne le QR code du cours puis signe ta présence' : 'Ouvre tes cours à émarger et déjà signés'
          }
          onPress={() => (open ? onSign(open) : onOpenSoWeSign())}
        />
      )}

      {pinned.map((app) => (
        <Shortcut
          key={app.id}
          badge={<EntAppIcon app={app} size={BADGE} statusBackground={tile} />}
          title={app.label}
          subtitle={app.subtitle}
          accessibilityHint="Appui long pour le retirer de l'accès rapide"
          dimmed={statuses[app.id] === 'offline'}
          onPress={() => openEntApp(app.id, 'home', !online && !statuses[app.id])}
          onLongPress={() => confirmUnpin(app)}
        />
      ))}

      {/* les autres apps en miniature, comme un dossier de l'écran d'accueil */}
      <Shortcut
        badge={
          <View
            style={{
              width: BADGE,
              height: BADGE,
              padding: 3,
              gap: 3,
              borderRadius: 12,
              flexDirection: 'row',
              flexWrap: 'wrap',
              backgroundColor: theme.colors.surfaceVariant,
            }}
          >
            {others.slice(0, 4).map((app) => (
              <EntAppIcon key={app.id} app={app} size={13.5} />
            ))}
          </View>
        }
        title="ENT"
        subtitle={`${others.length} ${pinnedIds.length === 0 ? 'apps' : 'autres apps'}`}
        accessibilityHint="Ouvre l'onglet ENT"
        onPress={onOpenEnt}
      />
    </View>
  );
}
