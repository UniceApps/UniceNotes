import { Fragment } from 'react';
import { View } from 'react-native';

import { Text } from 'react-native-paper';

import { Card } from '@/src/components/ui/Card';
import type { PronoteGrade, PronoteSubject } from '@/src/services/pronote';
import { getCourseColors, useAppTheme } from '@/src/theme';

const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export function formatAverage(value: number | null): string {
  return value === null ? '—' : value.toFixed(2).replace('.', ',');
}

function formatCoefficient(value: number): string {
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

// moyenne, min et max de la promo, ce qui est connu seulement
function formatStats(average: string | null, min: string | null, max: string | null): string {
  return [
    average !== null ? `promo ${average}` : null,
    min !== null ? `min ${min}` : null,
    max !== null ? `max ${max}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const orNull = (value: number | null) => (value === null ? null : formatAverage(value));

// matière : sa moyenne puis ses notes, de la plus récente à la plus ancienne
export function SubjectCard({ subject }: { subject: PronoteSubject }) {
  const theme = useAppTheme();
  const colors = getCourseColors(theme, subject.name);
  const stats = formatStats(orNull(subject.classAverage), orNull(subject.min), orNull(subject.max));

  return (
    <Card padded={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
        <View style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: colors.accent }} />
        <View style={{ flex: 1 }}>
          <Text variant="titleMedium">{subject.name}</Text>
          {stats !== '' && (
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {stats}
            </Text>
          )}
        </View>
        <View
          accessibilityLabel={`Moyenne : ${formatAverage(subject.average)} sur 20`}
          style={{ borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.container }}
        >
          <Text variant="titleMedium" style={{ color: colors.onContainer }}>
            {formatAverage(subject.average)}
          </Text>
        </View>
      </View>
      {subject.grades.map((grade) => (
        <Fragment key={grade.id + (grade.retake ? '-r' : '')}>
          <View style={{ height: 1, marginLeft: 34, backgroundColor: theme.colors.outlineVariant, opacity: 0.6 }} />
          <GradeRow grade={grade} />
        </Fragment>
      ))}
    </Card>
  );
}

function GradeRow({ grade }: { grade: PronoteGrade }) {
  const theme = useAppTheme();
  const muted = theme.colors.onSurfaceVariant;
  const title = grade.comment || (grade.retake ? 'Rattrapage' : grade.exam ? 'Devoir surveillé' : 'Évaluation');
  const details = [
    grade.retake && grade.comment ? 'Rattrapage' : null,
    grade.exam && grade.comment ? 'DS' : null,
    grade.coefficient !== 1 ? `coef. ${formatCoefficient(grade.coefficient)}` : null,
  ].filter(Boolean);
  const stats = formatStats(grade.classAverage, grade.min, grade.max);
  const date = grade.date ? `${grade.date.getDate()} ${SHORT_MONTHS[grade.date.getMonth()]}` : '';
  const numeric = grade.score !== null && !grade.value.includes('★');

  return (
    <View
      accessible
      accessibilityLabel={`${title}, ${grade.value}${numeric ? ` sur ${grade.scale}` : ''}${date ? `, le ${date}` : ''}${stats ? `, ${stats}` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 34, paddingRight: 16 }}
    >
      <View style={{ flex: 1 }}>
        <Text variant="bodyLarge" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="bodySmall" style={{ color: muted }}>
          {[date, ...details].filter(Boolean).join(' · ')}
        </Text>
        {stats !== '' && (
          <Text variant="bodySmall" style={{ color: muted }}>
            {stats}
          </Text>
        )}
      </View>
      <Text variant="titleMedium" style={{ color: grade.score === null ? muted : theme.colors.onSurface }}>
        {grade.value}
        {numeric && grade.scale !== 20 && (
          <Text variant="bodySmall" style={{ color: muted }}>
            /{formatCoefficient(grade.scale)}
          </Text>
        )}
      </Text>
    </View>
  );
}
