import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import { Text } from 'react-native-paper';

import { EntAppIcon } from '@/src/components/ent/EntAppIcon';
import { formatAverage } from '@/src/components/grades/SubjectCard';
import { formatEuros } from '@/src/components/izly/format';
import { showAlert } from '@/src/components/ui/AlertSheet';
import { PressableScale } from '@/src/components/ui/PressableScale';
import { ENT_APPS, getEntApp, type EntApp } from '@/src/constants/ent';
import { useSettings } from '@/src/context/SettingsContext';
import { syncIzlyIfStale, useIzly } from '@/src/hooks/useIzly';
import { togglePinnedApp, usePinnedApps } from '@/src/hooks/usePinnedApps';
import { useUnica } from '@/src/hooks/useUnica';
import { getToneColors, useAppTheme, type Tone } from '@/src/theme';
import { openEntApp } from '@/src/utils/browser';
import { haptics } from '@/src/utils/haptics';

const BADGE = 36;

interface ShortcutProps {
  badge: ReactNode;
  title: string;
  subtitle: string;
  // conteneur coloré pour un chiffre à voir en premier
  tone?: Tone;
  accessibilityHint?: string;
  onPress: () => void;
  onLongPress?: () => void;
}

// raccourci compact, deux par ligne : l'info utile en titre
function Shortcut({ badge, title, subtitle, tone, accessibilityHint, onPress, onLongPress }: ShortcutProps) {
  const theme = useAppTheme();
  const colors = tone ? getToneColors(theme, tone) : null;
  const color = colors?.onContainer ?? theme.colors.onSurface;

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
      }}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      {badge}
      <View style={{ flex: 1 }}>
        <Text variant="titleSmall" numberOfLines={1} style={{ color }}>
          {title}
        </Text>
        <Text
          variant="bodySmall"
          numberOfLines={1}
          style={{ color: colors?.onContainer ?? theme.colors.onSurfaceVariant, opacity: colors ? 0.85 : 1 }}
        >
          {subtitle}
        </Text>
      </View>
    </PressableScale>
  );
}

interface QuickAccessProps {
  // au déjeuner, izly propose le qr code en premier
  lunch: boolean;
  onOpenGrades: () => void;
  onPay: () => void;
  onOpenEnt: () => void;
}

// moyenne, solde izly, apps épinglées puis le reste de l'ENT
export function QuickAccess({ lunch, onOpenGrades, onPay, onOpenEnt }: QuickAccessProps) {
  const theme = useAppTheme();
  const { izlyHome, roomsTab } = useSettings();
  const unica = useUnica();
  const izly = useIzly();
  const pinnedIds = usePinnedApps();
  const pronoteApp = getEntApp('pronote');
  const izlyApp = getEntApp('izly');

  // l'onglet notes masqué : pas de moyenne à ouvrir
  const withAverage = unica.pronote && !!pronoteApp && !roomsTab;
  // sans compte, l'invitation est dans le carrousel de l'accueil
  const withIzly = izlyHome && !!izlyApp && !!izly.session;
  // pronotecampus et izly ont déjà leur raccourci avec leur chiffre
  const pinned = pinnedIds
    .filter((id) => !(withAverage && id === 'pronote') && !(withIzly && id === 'izly'))
    .map((id) => getEntApp(id))
    .filter((app): app is EntApp => app !== undefined);
  const others = ENT_APPS.filter((app) => !pinnedIds.includes(app.id));

  useEffect(() => {
    if (izlyHome && izly.session) syncIzlyIfStale();
  }, [izlyHome, izly.session]);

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

  // sous-titres courts : une demi-largeur n'en affiche qu'une quinzaine de lettres
  let average = { title: '…', subtitle: 'Moyenne' };
  if (unica.grades) {
    const value = formatAverage(unica.grades.average);
    average = { title: unica.grades.average !== null ? `${value} /20` : value, subtitle: 'Moyenne' };
  } else if (unica.error) {
    average = {
      title: 'Notes',
      subtitle: unica.error.kind === 'credentials' ? 'Reconnecte-toi' : 'Indisponibles',
    };
  }

  const izlyShortcut: Omit<ShortcutProps, 'badge'> | null =
    withIzly && izly.session
      ? {
          title: izly.balance ? formatEuros(izly.balance.value) : 'Izly',
          subtitle: izly.expired ? 'Reconnecte-toi' : izly.syncing ? 'Mise à jour…' : lunch ? 'Payer' : 'Solde Izly',
          tone: lunch && !izly.expired ? 'tertiary' : undefined,
          accessibilityHint: 'Affiche le QR code de paiement Izly',
          onPress: onPay,
        }
      : null;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {withAverage && pronoteApp && (
        <Shortcut
          badge={<EntAppIcon app={pronoteApp} size={BADGE} />}
          tone="primary"
          title={average.title}
          subtitle={average.subtitle}
          accessibilityHint="Ouvre tes notes"
          onPress={onOpenGrades}
        />
      )}

      {izlyShortcut && izlyApp && <Shortcut badge={<EntAppIcon app={izlyApp} size={BADGE} />} {...izlyShortcut} />}

      {pinned.map((app) => (
        <Shortcut
          key={app.id}
          badge={<EntAppIcon app={app} size={BADGE} />}
          title={app.label}
          subtitle={app.subtitle}
          accessibilityHint="Appui long pour le retirer de l'accès rapide"
          onPress={() => openEntApp(app.id, 'home')}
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
