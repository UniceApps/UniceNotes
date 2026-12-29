import { View } from 'react-native';

import { Icon, Text } from 'react-native-paper';

import { AverageCurve } from '@/src/components/grades/AverageCurve';
import { MorePill } from '@/src/components/ui/MorePill';
import { PressableScale } from '@/src/components/ui/PressableScale';
import { Bone, Skeleton } from '@/src/components/ui/Skeleton';
import { useAverageHistory } from '@/src/hooks/useAverageHistory';
import { useOnline } from '@/src/hooks/useOnline';
import { useUnica } from '@/src/hooks/useUnica';
import { useAppTheme } from '@/src/theme';
import { formatAverage, formatTrend } from '@/src/utils/grades';

// moyenne générale et son évolution ; hors ligne, le dernier relevé
export function AverageCard({ onOpen }: { onOpen: () => void }) {
  const theme = useAppTheme();
  const c = theme.colors;
  const { grades, error } = useUnica();
  const { period, points } = useAverageHistory();
  const online = useOnline();

  const value = grades ? grades.average : (points[points.length - 1]?.value ?? null);
  const loading = !grades && !error && online && value === null;
  const problem = !online
    ? 'Hors ligne'
    : error
      ? error.kind === 'credentials'
        ? 'Reconnecte-toi'
        : 'Notes indisponibles'
      : null;
  const trend =
    formatTrend(points) ??
    (points.length ? 'Ta courbe se dessine au fil des jours' : grades ? 'Aucune note pour le moment' : null);
  const subtitle = [period, problem].filter(Boolean).join(' · ');

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={['Moyenne générale', loading ? 'chargement' : `${formatAverage(value)} sur 20`, trend, subtitle]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint="Ouvre tes notes"
      style={{ borderRadius: 28, padding: 20, gap: 14, overflow: 'hidden', backgroundColor: c.elevation.level1 }}
      onPress={onOpen}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon source="chart-line" size={22} color={c.primary} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text variant="titleMedium">Moyenne générale</Text>
          {subtitle !== '' && (
            <Text variant="bodySmall" numberOfLines={1} style={{ color: problem ? c.error : c.onSurfaceVariant }}>
              {subtitle}
            </Text>
          )}
        </View>
        <MorePill label="Notes" />
      </View>

      {loading ? (
        <Skeleton label="Chargement de la moyenne">
          <Bone width="40%" height={40} />
          <Bone width="60%" marginTop={8} />
        </Skeleton>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
              <Text variant="headlineLarge" style={{ color: c.primary }}>
                {formatAverage(value)}
              </Text>
              <Text variant="titleMedium" style={{ color: c.primary, opacity: 0.7 }}>
                /20
              </Text>
            </View>
            {trend && (
              <Text variant="bodySmall" style={{ color: c.onSurfaceVariant }}>
                {trend}
              </Text>
            )}
          </View>
          {points.length > 1 && (
            <View style={{ flex: 1 }}>
              <AverageCurve points={points} height={64} color={c.primary} background={c.elevation.level1} />
            </View>
          )}
        </View>
      )}
    </PressableScale>
  );
}
