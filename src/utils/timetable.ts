// ramène l'onglet EDT à aujourd'hui : onglet touché à nouveau, widget, Siri
const listeners = new Set<() => void>();

export function showTimetableToday(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeTimetableToday(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// cours à ouvrir dans l'onglet EDT : lien unicenotes://edt/course/{hash}, rappel de DS
let pendingCourse: string | null = null;
const courseListeners = new Set<() => void>();

function notifyCourse(): void {
  courseListeners.forEach((fn) => fn());
}

export function showTimetableCourse(hash: string): void {
  pendingCourse = hash;
  notifyCourse();
}

export function subscribeTimetableCourse(fn: () => void): () => void {
  courseListeners.add(fn);
  return () => {
    courseListeners.delete(fn);
  };
}

export function peekTimetableCourse(): string | null {
  return pendingCourse;
}

export function clearTimetableCourse(): void {
  pendingCourse = null;
  notifyCourse();
}
