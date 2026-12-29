import { View } from 'react-native';

import { Text } from 'react-native-paper';

import { Watermark } from '@/src/components/ui/Watermark';
import type { PronoteGrades } from '@/src/services/pronote';
import { useAverageHistory } from '@/src/hooks/useAverageHistory';
import { useAppTheme } from '@/src/theme';
import { formatDayMonth } from '@/src/utils/date';
import { formatAverage, formatTrend } from '@/src/utils/grades';

import { AverageCurve } from './AverageCurve';

// moyenne générale de la période et son évolution sur 90 jours, celle de la promo à côté
export function GradesSummary({ grades }: { grades: PronoteGrades }) {
  const theme = useAppTheme();
  const c = theme.colors;
  const history = useAverageHistory();
  const points = history.period === (grades.period?.label ?? '') ? history.points : [];
  const trend = formatTrend(points);
  const count = grades.subjects.reduce((total, subject) => total + subject.grades.length, 0);

  return (
    <View style={{ borderRadius: 28, padding: 20, overflow: 'hidden', backgroundColor: c.primaryContainer }}>
      <Watermark color={c.onPrimaryContainer} />
      {trend && (
        // collée au bord gauche de la carte
        <View style={{ marginLeft: -20, marginBottom: 16, gap: 4 }}>
          <AverageCurve points={points} height={120} color={c.primary} background={c.primaryContainer} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginLeft: 20 }}>
            {[formatDayMonth(new Date(points[0].t)), formatDayMonth(new Date(points[points.length - 1].t))].map(
              (label, index) => (
                <Text key={index} variant="labelSmall" style={{ color: c.onPrimaryContainer, opacity: 0.7 }}>
                  {label}
                </Text>
              ),
            )}
          </View>
        </View>
      )}
      <Text variant="labelLarge" style={{ color: c.onPrimaryContainer, opacity: 0.85 }}>
        Moyenne générale{grades.period ? ` · ${grades.period.label}` : ''}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 4 }}>
        <Text variant="displayMedium" style={{ color: c.onPrimaryContainer }}>
          {formatAverage(grades.average)}
        </Text>
        <Text variant="titleLarge" style={{ color: c.onPrimaryContainer, opacity: 0.7 }}>
          /20
        </Text>
      </View>
      {points.length > 0 && (
        <Text variant="bodySmall" style={{ color: c.onPrimaryContainer, opacity: 0.85 }}>
          {trend ?? "Ta courbe se dessine au fil des jours, à chaque ouverture de l'app."}
        </Text>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 }}>
        {grades.classAverage !== null && (
          <View style={{ borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: c.primary }}>
            <Text variant="labelLarge" style={{ color: c.onPrimary }}>
              Promo {formatAverage(grades.classAverage)}
            </Text>
          </View>
        )}
        <Text variant="labelLarge" style={{ flex: 1, color: c.onPrimaryContainer }}>
          {count} note{count > 1 ? 's' : ''} · {grades.subjects.length} matière{grades.subjects.length > 1 ? 's' : ''}
        </Text>
      </View>
    </View>
  );
}
