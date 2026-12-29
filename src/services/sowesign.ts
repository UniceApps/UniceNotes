import { aesCbcEncrypt, md5, randomBytes, toBase64, toHex, utf8Encode } from '@/src/utils/crypto';

// api de l'app étudiant sowesign (émargement), reconstituée depuis le bundle web officiel (app.sowesign.com/student)

// base des appels étudiant : {host}/api/student-portal (et non /api/student)
const SWS_BASE = 'https://app.sowesign.com/api/student-portal';
// base d'authentification (renouvellement du jeton)
const AUTH_BASE = 'https://app.sowesign.com/api';
// app web officielle : la connexion (établissement puis sso ou mot de passe) s'y fait
export const SOWESIGN_LOGIN_URL = 'https://app.sowesign.com/login';

// champs du profil étudiant demandés à l'api
const PROFILE_INCLUDE = 'id,firstName,lastName,chosenFirstName,reference,email,requiredSignature';

const BASE_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'fr-FR,fr;q=0.9',
  Origin: 'capacitor://student.sowesign.com',
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  'x-version': '1.0.16',
};

export interface SoWeSignSession {
  token: string;
  refreshToken: string;
  // identifiant étudiant, lu dans le jeton (entity.id) ; indispensable à l'émargement
  studentId: number | null;
  name: string | null;
  // ms, expiration du jeton d'accès (jwt)
  expiresAt: number | null;
}

export interface SoWeSignCourse {
  id: number;
  title: string;
  // ms
  start: number;
  end: number;
  room: string | null;
  teacher: string | null;
  // identifiant du lieu, renvoyé tel quel dans la signature
  placeId: number | null;
  signed: boolean;
  // fenêtre d'émargement, en ms
  opensAt: number;
  closesAt: number;
}

export class SoWeSignError extends Error {
  // le jeton est refusé : il faut renouveler la session
  readonly expired: boolean;

  constructor(message: string, expired = false) {
    super(message);
    this.name = 'SoWeSignError';
    this.expired = expired;
  }
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

const string = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : typeof value === 'number' ? String(value) : null;

const integer = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : typeof value === 'string' && value.trim() && Number.isFinite(Number(value))
      ? Math.trunc(Number(value))
      : null;

function pick(source: Record<string, unknown>, ...names: string[]): unknown {
  for (const name of names) {
    const value = source[name];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function toMs(value: unknown): number | null {
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  if (typeof value !== 'string' || !value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

// charge utile d'un jwt
function jwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    return object(JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))));
  } catch {
    return null;
  }
}

// exp du jwt, en ms
function jwtExpiry(token: string): number | null {
  return toMs(jwtPayload(token)?.exp);
}

// identifiant étudiant porté par le jeton d'accès (claim entity.id)
function jwtStudentId(token: string): number | null {
  const payload = jwtPayload(token);
  return integer(pick(object(payload?.entity), 'id')) ?? integer(pick(payload ?? {}, 'id', 'sub'));
}

// pad + date locale au format sowesign (yyyy-MM-ddTHH:mm:ss±HH:mm)
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function localIso(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return (
    `${ymd(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

const md5Hex = (text: string): string => toHex(md5(utf8Encode(text)));

// réponse de connexion ou de refresh (contient token et refreshToken), captée sur la page officielle
export function parseTokenResponse(raw: unknown): Pick<SoWeSignSession, 'token' | 'refreshToken' | 'expiresAt'> | null {
  const json = object(raw);
  const token = string(pick(json, 'token', 'accessToken', 'access_token'));
  const refreshToken = string(pick(json, 'refreshToken', 'refresh_token'));
  if (!token || !refreshToken) return null;
  return { token, refreshToken, expiresAt: jwtExpiry(token) };
}

interface RequestInitLike {
  method?: string;
  // corps brut (chaîne) ou objet json
  body?: string | Record<string, unknown>;
  base?: string;
}

// l'api range ses erreurs dans message ou messages.errors.body[0] (comme le lit l'app officielle)
function errorMessage(json: unknown): string | null {
  const root = object(json);
  const errors = object(object(root?.messages)?.errors);
  const body = errors?.body;
  const first = Array.isArray(body) ? string(body[0]) : null;
  return first ?? string(pick(root, 'message', 'messages', 'error', 'detail'));
}

async function request(token: string, path: string, init: RequestInitLike = {}): Promise<unknown> {
  const headers: Record<string, string> = { ...BASE_HEADERS, Authorization: `Bearer ${token}` };
  let body: string | undefined;
  if (typeof init.body === 'string') {
    body = init.body;
    headers['Content-Type'] = 'text/plain';
  } else if (init.body !== undefined) {
    body = JSON.stringify(init.body);
    headers['Content-Type'] = 'application/json;charset=utf-8';
  }

  let response: Response;
  try {
    response = await fetch((init.base ?? SWS_BASE) + path, { method: init.method ?? 'GET', headers, body });
  } catch {
    throw new SoWeSignError('SoWeSign ne répond pas, vérifie ta connexion.');
  }

  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // réponse vide ou texte
  }
  const message = errorMessage(json);
  // l'api répond 400 « Token not found. » quand le jeton est absent ou expiré
  const tokenRefused = response.status === 401 || (response.status === 400 && /token/i.test(message ?? ''));
  if (tokenRefused) throw new SoWeSignError('Session SoWeSign expirée.', true);
  if (!response.ok) throw new SoWeSignError(message ?? `Erreur SoWeSign (${response.status}).`);
  return json;
}

// renouvelle le jeton d'accès : POST token/refresh avec le refreshToken en Authorization
export async function sowesignRefresh(session: SoWeSignSession): Promise<SoWeSignSession> {
  // hors ligne ou serveur en panne : l'erreur remonte telle quelle, la session reste valable
  const json = await request(session.refreshToken, '/portal/authentication/token/refresh', {
    method: 'POST',
    base: AUTH_BASE,
  });
  const token =
    string(pick(object(json), 'token', 'accessToken', 'access_token')) ?? (typeof json === 'string' ? json : null);
  if (!token) throw new SoWeSignError('Session SoWeSign expirée.', true);
  return {
    ...session,
    token,
    refreshToken: string(pick(object(json), 'refreshToken', 'refresh_token')) ?? session.refreshToken,
    studentId: jwtStudentId(token) ?? session.studentId,
    expiresAt: jwtExpiry(token),
  };
}

export interface SoWeSignProfile {
  studentId: number | null;
  name: string | null;
}

// profil étudiant : GET /students/{id} (l'identifiant vient du jeton)
export async function sowesignProfile(session: SoWeSignSession): Promise<SoWeSignProfile> {
  const id = session.studentId ?? jwtStudentId(session.token);
  if (id === null) return { studentId: null, name: null };
  const json = object(await request(session.token, `/students/${id}?include=${PROFILE_INCLUDE}`));
  const first = string(pick(json, 'chosenFirstName', 'firstName', 'firstname'));
  const last = string(pick(json, 'lastName', 'lastname'));
  return {
    studentId: integer(pick(json, 'id')) ?? id,
    name: [first, last].filter(Boolean).join(' ') || string(pick(json, 'email', 'reference')),
  };
}

// l'api donne date « yyyy-MM-dd » et heure « HH:mm:ss+00:00 » séparées (comme l'app officielle : date + "T" + heure)
function dayTime(date: unknown, time: unknown): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof date === 'string' ? date : '');
  const t = /^(\d{1,2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})?$/.exec(typeof time === 'string' ? time.trim() : '');
  if (!d || !t) return null;
  const [, h, m, s = '00', zone] = t;
  // sans fuseau : heure locale
  if (!zone) return new Date(+d[1], +d[2] - 1, +d[3], +h, +m, +s).getTime();
  const offset = zone === 'Z' ? 0 : (zone[0] === '-' ? -1 : 1) * (+zone.slice(1, 3) * 60 + +zone.slice(-2));
  return Date.UTC(+d[1], +d[2] - 1, +d[3], +h, +m, +s) - offset * 60 * 1000;
}

// émargé seulement si « present » (un jeton « present-token » posé par le formateur attend encore la signature)
const isSigned = (signature: unknown): boolean => string(pick(object(signature), 'status')) === 'present';

function parseCourse(raw: unknown): SoWeSignCourse | null {
  const item = object(raw);
  const id = integer(pick(item, 'id'));
  const start = dayTime(item.date, item.start) ?? toMs(pick(item, 'startDate', 'beginDate'));
  if (id === null || start === null) return null;
  const end = dayTime(item.date, item.end) ?? toMs(pick(item, 'endDate')) ?? start + 60 * 60 * 1000;
  const openingDelay = integer(pick(item, 'openingDelay', 'opening_delay')) ?? 15;
  const closingDelay = integer(pick(item, 'closingDelay', 'closing_delay')) ?? 15;
  const signed = isSigned(pick(item, 'signature'));
  const place = object(pick(item, 'place'));
  return {
    id,
    title: string(pick(item, 'name', 'label', 'title')) ?? 'Cours',
    start,
    end,
    room: string(pick(place, 'name', 'label')) ?? string(pick(item, 'room', 'classroom', 'location')),
    teacher: string(pick(item, 'trainer', 'teacher', 'trainerName')),
    placeId: integer(pick(place, 'id')),
    signed,
    // fenêtre d'émargement : [début − ouverture, début + fermeture]
    opensAt: start - openingDelay * 60 * 1000,
    closesAt: start + closingDelay * 60 * 1000,
  };
}

function parseCourses(json: unknown): SoWeSignCourse[] {
  const list = Array.isArray(json) ? json : (pick(object(json), 'data', 'items', 'courses') as unknown[]);
  const byId = new Map<number, SoWeSignCourse>();
  for (const raw of Array.isArray(list) ? list : []) {
    const course = parseCourse(raw);
    if (course) byId.set(course.id, course);
  }
  return [...byId.values()].sort((a, b) => a.start - b.start);
}

// cours à venir et en cours (une seule requête) ; l'accueil comme l'écran s'en servent
// wasSigned : dernier état connu, gardé quand sowesign ne le redonne pas
export async function sowesignCourses(
  session: SoWeSignSession,
  wasSigned: (courseId: number) => boolean,
): Promise<SoWeSignCourse[]> {
  const courses = parseCourses(await request(session.token, '/future-courses?limit=12'));
  // future-courses ne dit pas si c'est signé : comme l'app officielle, on lit l'assiduité du seul cours ouvert
  const now = Date.now();
  return Promise.all(
    courses.map(async (course) => {
      if (course.opensAt > now) return course;
      if (now >= course.closesAt) return { ...course, signed: course.signed || wasSigned(course.id) };
      const signed = await request(session.token, `/courses/${course.id}/assiduity`).then(isSigned, () =>
        wasSigned(course.id),
      );
      return { ...course, signed };
    }),
  );
}

// type envoyé par l'app officielle pour un qr (2 : code saisi à la main)
const QR_CODE_TYPE = 1;

// clé fournie au build, jamais dans le dépôt ; sans elle aucun qr n'est accepté
const CHECK_KEY = process.env.EXPO_PUBLIC_SOWESIGN_CHECK_KEY ?? '';

const concat = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((part) => [...part]));

// corps chiffré attendu par checkcode, au format openssl (« Salted__ », clé et iv dérivés en md5)
function checkcodeBody(courseId: number, studentId: number, code: { value: string; type: number }): string {
  if (!CHECK_KEY) throw new SoWeSignError("La vérification du QR code n'est pas disponible dans cette version.");
  const secret = utf8Encode(`${CHECK_KEY}${courseId}${studentId}`);
  const salt = randomBytes(8);
  const d1 = md5(concat(secret, salt));
  const d2 = md5(concat(d1, secret, salt));
  const iv = md5(concat(d2, secret, salt));
  const encrypted = aesCbcEncrypt(utf8Encode(JSON.stringify(code)), concat(d1, d2), iv);
  return toBase64(concat(utf8Encode('Salted__'), salt, encrypted));
}

// vérifie côté serveur le code lu dans le qr : échoue si le qr est invalide ou n'est pas celui du cours
export async function sowesignVerifyCode(
  session: SoWeSignSession,
  course: SoWeSignCourse,
  code: string,
): Promise<void> {
  const studentId = session.studentId ?? jwtStudentId(session.token);
  const value = code.trim();
  if (!value || studentId === null) throw new SoWeSignError('Scanne le QR code affiché en cours.');
  const payload = checkcodeBody(course.id, studentId, { value, type: QR_CODE_TYPE });
  try {
    await request(session.token, `/courses/${course.id}/checkcode`, { method: 'POST', body: payload });
  } catch (error) {
    if (error instanceof SoWeSignError && error.expired) throw error;
    // raison donnée par sowesign gardée pour comprendre un refus en cours
    const reason = error instanceof SoWeSignError ? error.message : null;
    const read = __DEV__ ? ` (lu : ${value})` : '';
    throw new SoWeSignError(`QR code refusé par SoWeSign${reason ? ` : ${reason}` : '.'}${read}`);
  }
}

// émargement : signature png envoyée en clair (le qr a déjà été vérifié par checkcode)
export async function sowesignSign(
  session: SoWeSignSession,
  course: SoWeSignCourse,
  pngDataUrl: string,
): Promise<void> {
  const studentId = session.studentId ?? jwtStudentId(session.token);
  if (studentId === null) throw new SoWeSignError('Profil SoWeSign incomplet, reconnecte-toi.');
  const now = new Date();
  const body = {
    signedOn: localIso(now),
    collectedOn: localIso(now),
    md5: md5Hex(pngDataUrl),
    status: 'present',
    collectMode: 'studentPortal',
    signer: studentId,
    course: course.id,
    place: course.placeId,
    campus: null,
    file: pngDataUrl,
  };
  await request(session.token, `/courses/${course.id}/signatures`, { method: 'POST', body });
}
