import { Platform } from 'react-native';

import type { CalendarEvent, ClassActivityProps, WidgetClass, WidgetTimelineEntry } from '@/src/types';
import { getCourseAccents, getPrimaryAccents } from '@/src/theme';
import { buildCurve } from '@/src/utils/curve';
import { DAY_MS, MINUTE_MS, formatClock, formatShortDay } from '@/src/utils/date';
import { formatAverage, formatTrend } from '@/src/utils/grades';
import { storage } from '@/src/utils/storage';
import { AverageWidgetInstance } from '@/src/widgets/AverageWidget';
import { ClassActivity } from '@/src/widgets/ClassActivity';
import { NextClassWidgetInstance } from '@/src/widgets/NextClassWidget';

export const LIVE_ACTIVITIES_SUPPORTED = Platform.OS === 'ios';
const WIDGETS_SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

// la timeline des widgets couvre les 3 prochains jours
const TIMELINE_SPAN_MS = 3 * DAY_MS;
// la Live Activity apparaît 15 min avant le cours
const ACTIVITY_LEAD_MS = 15 * MINUTE_MS;
// et disparaît 5 min après le dernier cours de la journée
const ACTIVITY_DISMISS_MS = 5 * MINUTE_MS;
// délai maximal accepté par iOS entre la fin d'une Live Activity et son retrait
const MAX_DISMISS_DELAY_MS = 4 * 60 * MINUTE_MS;

const startOf = (event: CalendarEvent) => new Date(event.start.dateTime);
const endOf = (event: CalendarEvent) => new Date(event.end.dateTime);

function upcoming(events: CalendarEvent[], now: Date): CalendarEvent[] {
  return events.filter((e) => endOf(e) > now).sort((a, b) => startOf(a).getTime() - startOf(b).getTime());
}

function toWidgetClass(event: CalendarEvent, themeId: string, now: Date): WidgetClass {
  const day = formatShortDay(startOf(event), now);
  return {
    title: event.title,
    room: event.room,
    ...(day ? { day } : {}),
    startTime: formatClock(startOf(event)),
    endTime: formatClock(endOf(event)),
    ...getCourseAccents(themeId, event.title),
    endsAt: endOf(event).getTime(),
  };
}

// une entrée maintenant, à chaque fin de cours et au matin des jours de cours ; null : edt non configuré, undefined : pas encore téléchargé
function buildWidgetTimeline(
  events: CalendarEvent[] | null | undefined,
  themeId: string,
  now = new Date(),
): WidgetTimelineEntry[] {
  if (!events) return [{ date: now, props: { courses: [], configured: events === null ? false : undefined } }];

  const future = upcoming(events, now);
  const coursesAt = (date: Date) =>
    future
      .filter((e) => endOf(e) > date)
      .slice(0, 3)
      .map((e) => toWidgetClass(e, themeId, date));

  const cutoff = now.getTime() + TIMELINE_SPAN_MS;
  const ends = [...new Set(future.map((e) => endOf(e).getTime()))].sort((a, b) => a - b);
  // après les 3 jours, les 2 cours suivants sont déjà connus
  const kept = ends.filter((ms) => ms <= cutoff).length + 2;

  const last = ends[kept] ?? Infinity;
  // à minuit, le jour disparaît devant les cours devenus ceux d'aujourd'hui
  const mornings = future.map((e) => startOf(e).setHours(0, 0, 0, 0)).filter((ms) => ms > now.getTime() && ms < last);

  const entries: WidgetTimelineEntry[] = [...new Set([now.getTime(), ...ends.slice(0, kept), ...mornings])]
    .sort((a, b) => a - b)
    .map((ms) => {
      const date = new Date(ms);
      return { date, props: { courses: coursesAt(date), configured: true } };
    });
  // app jamais rouverte : le widget demande de l'ouvrir au lieu de garder un cours terminé
  if (ends.length > kept) entries.push({ date: new Date(last), props: { courses: [], configured: undefined } });
  return entries;
}

// cours en cours ou qui commence bientôt, null sinon
function buildClassActivity(events: CalendarEvent[], themeId: string, now = new Date()): ClassActivityProps | null {
  const [current, next] = upcoming(events, now);
  if (!current || startOf(current).getTime() - now.getTime() > ACTIVITY_LEAD_MS) return null;

  const end = endOf(current);
  const nextStart = next ? startOf(next) : null;
  return {
    title: current.title,
    room: current.room,
    start: startOf(current).getTime(),
    end: end.getTime(),
    ...getCourseAccents(themeId, current.title),
    next:
      next && nextStart && nextStart.toDateString() === end.toDateString()
        ? { title: next.title, room: next.room, startTime: formatClock(nextStart) }
        : undefined,
  };
}

// themeId : les couleurs des cours suivent le thème de l'app
export function updateWidgets(events: CalendarEvent[] | null | undefined, themeId: string): void {
  if (!WIDGETS_SUPPORTED) return;
  try {
    NextClassWidgetInstance.updateTimeline(buildWidgetTimeline(events, themeId));
  } catch {
    // widget non installé ou extension indisponible
  }
}

// period null : aucune note chargée depuis la connexion
export function updateAverageWidget(
  { period, points }: { period: string | null; points: { t: number; value: number }[] },
  themeId: string,
): void {
  if (!WIDGETS_SUPPORTED) return;
  const last = points[points.length - 1];
  try {
    AverageWidgetInstance.updateSnapshot({
      configured: period !== null,
      ...(last ? { average: formatAverage(last.value) } : {}),
      period: period ?? '',
      trend: formatTrend(points) ?? '',
      curve: buildCurve(points),
      ...getPrimaryAccents(themeId),
    });
  } catch {
    // widget non installé ou extension indisponible
  }
}

// dernier cours dont la Live Activity est déjà terminée : getInstances ne la voit plus, elle ne doit pas être relancée
let endedKey: string | null | undefined;

async function getEndedKey(): Promise<string | null> {
  if (endedKey === undefined) endedKey = await storage.get('liveActivityEnded').catch(() => null);
  return endedKey;
}

// démarre, met à jour ou arrête la Live Activity (events null : l'arrête)
export async function updateClassActivity(events: CalendarEvent[] | null, themeId: string): Promise<void> {
  if (!LIVE_ACTIVITIES_SUPPORTED) return;
  try {
    const props = events ? buildClassActivity(events, themeId) : null;
    const [running, ...extra] = ClassActivity.getInstances();
    await Promise.all(extra.map((activity) => activity.end('immediate')));

    if (!props) {
      await running?.end('immediate');
      return;
    }

    // dernier cours de la journée : terminée d'avance, iOS la retire seul 5 min après (elle quitte la Dynamic Island)
    const key = `${props.start}-${props.end}:${props.title}:${props.room}`;
    const dismissAt = props.end + ACTIVITY_DISMISS_MS;
    const endEarly = !props.next && dismissAt - Date.now() <= MAX_DISMISS_DELAY_MS;
    if (endEarly && !running && (await getEndedKey()) === key) return;

    // à la fin du cours, la Live Activity passe en « Cours terminé »
    const staleDate = new Date(props.end);
    if (running) await running.update(props, staleDate);
    const activity = running ?? ClassActivity.start(props, 'unicenotes://edt', staleDate);
    if (!endEarly || !activity) return;

    await activity.end({ after: new Date(dismissAt) });
    endedKey = key;
    storage.set('liveActivityEnded', key);
  } catch {
    // Live Activities désactivées dans les réglages iOS
  }
}
