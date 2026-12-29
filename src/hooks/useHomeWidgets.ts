import { useSyncExternalStore } from 'react';

import { storage } from '@/src/utils/storage';

export type HomeWidgetId = 'edt' | 'izly' | 'average';

const DEFAULT_ORDER: HomeWidgetId[] = ['edt', 'izly', 'average'];

// partagé hors de React : lu avant le premier rendu de l'accueil
let order: HomeWidgetId[] = DEFAULT_ORDER;
const listeners = new Set<() => void>();

function emit(next: HomeWidgetId[]): void {
  order = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ignore les widgets inconnus et ajoute à la fin ceux d'une version plus récente
function parse(raw: string | null): HomeWidgetId[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]');
    const saved = Array.isArray(value) ? DEFAULT_ORDER.filter((id) => value.includes(id)) : [];
    saved.sort((a, b) => (value as string[]).indexOf(a) - (value as string[]).indexOf(b));
    return [...saved, ...DEFAULT_ORDER.filter((id) => !saved.includes(id))];
  } catch {
    return DEFAULT_ORDER;
  }
}

// lu une seule fois, avant le premier rendu (voir app/_layout.tsx)
export async function loadHomeWidgets(): Promise<void> {
  emit(parse(await storage.get('homeWidgets')));
}

export function resetHomeWidgets(): void {
  emit(DEFAULT_ORDER);
}

// échange deux widgets : ceux qui sont masqués gardent leur place
export function swapHomeWidgets(a: HomeWidgetId, b: HomeWidgetId): void {
  const next = order.map((id) => (id === a ? b : id === b ? a : id));
  emit(next);
  storage.set('homeWidgets', JSON.stringify(next));
}

export function useHomeWidgets(): HomeWidgetId[] {
  return useSyncExternalStore(subscribe, () => order);
}
