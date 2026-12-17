import { View } from 'react-native';

import { Image } from 'expo-image';

import { IconBadge } from '@/src/components/ui/IconBadge';
import type { EntApp } from '@/src/constants/ent';
import { useServiceStatus, type ServiceStatus } from '@/src/hooks/useServiceStatus';
import { getStatusColors, useAppTheme } from '@/src/theme';

// logo du service sur fond blanc, comme une icône d'app (lisible en thème sombre), sinon pictogramme tonal
// statusBackground : fond sous l'icône, active la pastille verte, rouge ou grise des services intégrés (pronotecampus, izly)
export function EntAppIcon({
  app,
  size = 44,
  statusBackground,
}: {
  app: EntApp;
  size?: number;
  statusBackground?: string;
}) {
  const icon = !app.image ? (
    <IconBadge icon={app.icon} tone={app.tone} size={size} />
  ) : (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: '#FFFFFF',
      }}
    >
      <Image source={app.image} contentFit="contain" style={{ width: size * 0.8, height: size * 0.8 }} />
    </View>
  );
  if (!statusBackground) return icon;

  // taille fixe : dans une tuile en colonne, la vue s'étirerait et la pastille partirait dans le coin
  return (
    <View style={{ width: size, height: size }}>
      {icon}
      <StatusDot appId={app.id} size={size} background={statusBackground} />
    </View>
  );
}

const LABELS: Record<ServiceStatus, string> = {
  ok: 'Connecté',
  error: 'Erreur',
  reconnect: 'Reconnexion nécessaire',
  offline: 'Hors ligne',
};

function StatusDot({ appId, size, background }: { appId: string; size: number; background: string }) {
  const theme = useAppTheme();
  const status = useServiceStatus(appId);
  if (!status) return null;
  const colors = getStatusColors(theme);
  const dot = Math.max(10, Math.round(size * 0.28));

  return (
    <View
      accessible
      accessibilityLabel={LABELS[status]}
      style={{
        position: 'absolute',
        top: -dot * 0.3,
        right: -dot * 0.3,
        width: dot,
        height: dot,
        borderRadius: dot / 2,
        borderWidth: 2,
        // détache la pastille de l'icône, comme sur un écran d'accueil
        borderColor: background,
        // gris hors ligne : ni bon ni mauvais, juste pas vérifiable
        backgroundColor: status === 'offline' ? theme.colors.outline : status === 'ok' ? colors.free : colors.busy,
      }}
    />
  );
}
