import type { CalendarEvent } from '@/src/types';

// liens unicenotes:// : notes, ent, app/{id}, edt, edt/{code} et edt/course/{hash}

export type DeepLink =
  | { kind: 'notes' }
  | { kind: 'ent' }
  | { kind: 'app'; id: string }
  | { kind: 'edt'; code?: string }
  | { kind: 'course'; hash: string };

const EDT_CODE_MAX_LENGTH = 32;

// code ADE
const EDT_CODE_PATTERN = new RegExp(`^[A-Za-z0-9_-]{1,${EDT_CODE_MAX_LENGTH}}$`);
// identifiant d'un service de l'ENT (src/constants/ent.ts)
const APP_ID_PATTERN = /^[a-z0-9-]{1,32}$/;

export function isValidEdtCode(code: unknown): code is string {
  return typeof code === 'string' && EDT_CODE_PATTERN.test(code);
}

const COURSE_HASH_LENGTH = 7;
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

// cyrb53 : 53 bits, assez pour distinguer les cours d'une année
function hash53(text: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

// même cours (horaires, intitulé, salle) = même code chez tous les étudiants qui le suivent
export function getCourseHash(event: CalendarEvent): string {
  let n = hash53([event.start.dateTime, event.end.dateTime, event.title.trim(), event.room.trim()].join('|'));
  let hash = '';
  for (let i = 0; i < COURSE_HASH_LENGTH; i++) {
    hash += BASE62[n % 62];
    n = Math.floor(n / 62);
  }
  return hash;
}

export function getCourseUrl(event: CalendarEvent): string {
  return `unicenotes://edt/course/${getCourseHash(event)}`;
}

// lien à partager : passe par le site, qui ouvre l'app ou le store
export function getCourseShareUrl(event: CalendarEvent): string {
  return `https://notes.metrixmedia.fr/edt/course/${getCourseHash(event)}`;
}

const COURSE_LINK_PATTERN = new RegExp(`^unicenotes://edt/course/([0-9A-Za-z]{${COURSE_HASH_LENGTH}})/?$`, 'i');

// ni query string ni fragment ni segment en trop, un "/" final est toléré
const LINK_PATTERN = /^unicenotes:\/\/(notes|ent|edt|app)(?:\/([^/?#]+))?\/?$/i;
const RESERVED_HOST_PATTERN = /^unicenotes:\/\/(notes|ent|edt|app)(?:[/?#]|$)/i;

// liens du site (https://notes.metrixmedia.fr/edt/…) : mêmes chemins que unicenotes://edt/…
const WEB_LINK_PATTERN = /^https:\/\/notes\.metrixmedia\.fr\/(edt(?:[/?#]|$).*)$/i;

function toAppUrl(url: string): string {
  const web = WEB_LINK_PATTERN.exec(url);
  return web ? `unicenotes://${web[1]}` : url;
}

export function parseDeepLink(input: unknown): DeepLink | null {
  if (typeof input !== 'string') return null;
  const url = toAppUrl(input);
  const course = COURSE_LINK_PATTERN.exec(url);
  if (course) return { kind: 'course', hash: course[1] };
  const match = LINK_PATTERN.exec(url);
  if (!match) return null;

  const host = match[1].toLowerCase();
  const segment = match[2];

  if (host === 'edt') {
    if (segment === undefined) return { kind: 'edt' };
    return isValidEdtCode(segment) ? { kind: 'edt', code: segment } : null;
  }
  if (host === 'app') {
    return segment !== undefined && APP_ID_PATTERN.test(segment) ? { kind: 'app', id: segment } : null;
  }
  if (segment !== undefined) return null;
  return host === 'notes' ? { kind: 'notes' } : { kind: 'ent' };
}

// l'URL vise l'un de nos liens, valide ou non : le routeur ne doit jamais la traiter lui-même
export function isDeepLinkUrl(url: unknown): boolean {
  return typeof url === 'string' && RESERVED_HOST_PATTERN.test(toAppUrl(url));
}

let pending: DeepLink | null = null;
const subscribers = new Set<() => void>();

function notify(): void {
  subscribers.forEach((fn) => fn());
}

// le lien reste en attente tant que le handler ne l'a pas repris
export function emitDeepLink(link: DeepLink): void {
  pending = link;
  notify();
}

export function subscribeDeepLink(fn: () => void): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

export function peekDeepLink(): DeepLink | null {
  return pending;
}

export function takeDeepLink(): DeepLink | null {
  const link = pending;
  if (link) {
    pending = null;
    notify();
  }
  return link;
}
