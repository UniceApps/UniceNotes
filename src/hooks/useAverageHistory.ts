import { useEffect, useSyncExternalStore } from 'react';

import type { PronoteGrades } from '@/src/services/pronote';
import { updateAverageWidget } from '@/src/services/widgets';
import { useThemeId } from '@/src/theme';
import { DAY_MS, daysBetween } from '@/src/utils/date';
import { storage } from '@/src/utils/storage';

const KEPT_DAYS = 90;

export interface AveragePoint {
  t: number;
  value: number;
}

interface Snapshot extends AveragePoint {
  // nom de la période : la moyenne repart de zéro à chaque semestre
  period: string;
}

export interface AverageHistory {
  // dernière période affichée, celle du widget ; null tant qu'aucune note n'a été chargée
  period: string | null;
  // relevés de cette période, du plus ancien au plus récent
  points: AveragePoint[];
}

const EMPTY: AverageHistory = { period: null, points: [] };

// partagé hors de React : l'accueil, les notes et le widget le lisent ; undefined avant la lecture du stockage
let snapshots: Snapshot[] = [];
let state: AverageHistory | undefined;
const listeners = new Set<() => void>();

function emit(period: string | null): void {
  state = { period, points: snapshots.filter((s) => s.period === period).map(({ t, value }) => ({ t, value })) };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function isSnapshot(value: any): value is Snapshot {
  return Number.isFinite(value?.t) && Number.isFinite(value.value) && typeof value.period === 'string';
}

const recent = (snapshot: Snapshot) => Date.now() - snapshot.t < KEPT_DAYS * DAY_MS;

// lu une seule fois, avant le premier rendu (voir app/_layout.tsx)
export async function loadAverageHistory(): Promise<void> {
  try {
    const saved = JSON.parse((await storage.get('averageHistory')) ?? 'null');
    snapshots = Array.isArray(saved?.snapshots) ? saved.snapshots.filter(isSnapshot).filter(recent) : [];
    emit(typeof saved?.period === 'string' ? saved.period : null);
  } catch {
    emit(null);
  }
}

// un relevé par jour et par période : une nouvelle ouverture le même jour remplace le précédent
export function recordAverage(grades: PronoteGrades): void {
  const period = grades.period?.label ?? '';
  const now = Date.now();
  if (grades.average !== null) {
    const sameDay = (s: Snapshot) => s.period === period && daysBetween(new Date(s.t), new Date(now)) === 0;
    snapshots = [
      ...snapshots.filter((s) => recent(s) && !sameDay(s)),
      { t: now, value: Math.round(grades.average * 100) / 100, period },
    ];
  }
  emit(period);
  storage.set('averageHistory', JSON.stringify({ period, snapshots })).catch(() => {});
}

export async function clearAverageHistory(): Promise<void> {
  snapshots = [];
  emit(null);
  await storage.remove('averageHistory').catch(() => {});
}

export function useAverageHistory(): AverageHistory {
  return useSyncExternalStore(subscribe, () => state) ?? EMPTY;
}

// le widget suit l'historique et le thème, déconnexion comprise
export function useAverageWidget(): void {
  const history = useSyncExternalStore(subscribe, () => state);
  const themeId = useThemeId();
  useEffect(() => {
    if (history) updateAverageWidget(history, themeId);
  }, [history, themeId]);
}
