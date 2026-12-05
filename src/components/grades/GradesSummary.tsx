import { View } from 'react-native';

import { Text } from 'react-native-paper';

import { Watermark } from '@/src/components/ui/Watermark';
import type { PronoteGrades } from '@/src/services/pronote';
import { useAppTheme } from '@/src/theme';

import { formatAverage } from './SubjectCard';

// moyenne générale de la période, celle de la promo à côté
export function GradesSummary({ grades }: { grades: PronoteGrades }) {
  const theme = useAppTheme();
  const c = theme.colors;
  const count = grades.subjects.reduce((total, subject) => total + subject.grades.length, 0);

  return (
    <View style={{ borderRadius: 28, padding: 20, overflow: 'hidden', backgroundColor: c.primaryContainer }}>
      <Watermark color={c.onPrimaryContainer} />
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
