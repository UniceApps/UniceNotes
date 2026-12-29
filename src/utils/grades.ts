import { formatDayMonth } from '@/src/utils/date';

export function formatAverage(value: number | null): string {
  return value === null ? '—' : value.toFixed(2).replace('.', ',');
}

// « +0,42 depuis le 12 oct. », null sans deuxième relevé
export function formatTrend(points: { t: number; value: number }[]): string | null {
  if (points.length < 2) return null;
  const first = points[0];
  const delta = Math.round((points[points.length - 1].value - first.value) * 100) / 100;
  const since = `depuis le ${formatDayMonth(new Date(first.t))}`;
  if (delta === 0) return `Stable ${since}`;
  return `${delta > 0 ? '+' : '−'}${formatAverage(Math.abs(delta))} ${since}`;
}
