import { useSyncExternalStore } from 'react';

import { clearWebData } from '@/modules/web-data';
import {
  SoWeSignError,
  sowesignCourses,
  sowesignProfile,
  sowesignRefresh,
  sowesignSign,
  sowesignVerifyCode,
  type SoWeSignCourse,
  type SoWeSignSession,
} from '@/src/services/sowesign';
import { MINUTE_MS } from '@/src/utils/date';
import { secureStorage } from '@/src/utils/storage';

export interface SoWeSignState {
  // false tant que le trousseau n'a pas été lu
  loaded: boolean;
  session: SoWeSignSession | null;
  // cours récents et à venir, gardés hors ligne
  courses: SoWeSignCourse[] | null;
  syncing: boolean;
  syncedAt: number | null;
  error: string | null;
  expired: boolean;
}

const STALE_MS = 5 * MINUTE_MS;

const INITIAL: SoWeSignState = {
  loaded: false,
  session: null,
  courses: null,
  syncing: false,
  syncedAt: null,
  error: null,
  expired: false,
};

// partagé hors de React : l'accueil, l'écran sowesign et la feuille d'émargement le lisent
let state: SoWeSignState = INITIAL;
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;
let writing: Promise<unknown> = Promise.resolve();

function emit(patch: Partial<SoWeSignState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function persist(): void {
  const { session, courses } = state;
  const write = () =>
    session ? secureStorage.set('sowesign', JSON.stringify({ session, courses })) : secureStorage.remove('sowesign');
  writing = writing.then(write).catch(console.warn);
}

function commit(patch: Partial<SoWeSignState>): void {
  emit(patch);
  persist();
}

function load(): Promise<void> {
  loading ??= secureStorage
    .get('sowesign')
    .then((raw) => {
      const saved = JSON.parse(raw ?? 'null');
      const session = typeof saved?.session?.token === 'string' ? (saved.session as SoWeSignSession) : null;
      emit({
        loaded: true,
        session,
        courses: session && Array.isArray(saved.courses) ? saved.courses : null,
      });
    })
    .catch(() => emit({ loaded: true }));
  return loading;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
}

export function useSoWeSign(): SoWeSignState {
  return useSyncExternalStore(subscribe, () => state);
}

// cours à émarger maintenant : dans sa fenêtre d'émargement et pas encore signé
export function openCourse(courses: SoWeSignCourse[] | null, now: Date): SoWeSignCourse | null {
  const time = now.getTime();
  return courses?.find((course) => !course.signed && course.opensAt <= time && time < course.closesAt) ?? null;
}

const message = (error: unknown) =>
  error instanceof SoWeSignError ? error.message : 'SoWeSign ne répond pas, vérifie ta connexion.';

// un seul refresh à la fois : sowesign remplace le refresh token à chaque appel
let refreshing: Promise<SoWeSignSession> | null = null;
function refreshSession(session: SoWeSignSession): Promise<SoWeSignSession> {
  refreshing ??= sowesignRefresh(session)
    .then((next) => {
      // déconnecté pendant l'appel : la session ne revient pas
      if (state.session) commit({ session: next });
      return next;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// relance une fois avec un jeton renouvelé si sowesign refuse le jeton ou qu'il va expirer
async function withSession<T>(run: (session: SoWeSignSession) => Promise<T>): Promise<T> {
  await load();
  const session = state.session;
  if (!session) throw new SoWeSignError('Aucun compte SoWeSign connecté.');
  const soon = session.expiresAt !== null && session.expiresAt - Date.now() < MINUTE_MS;
  try {
    if (soon) throw new SoWeSignError('Session SoWeSign expirée.', true);
    return await run(session);
  } catch (error) {
    const current = state.session;
    if (!(error instanceof SoWeSignError && error.expired) || !current) throw error;
    // déjà renouvelée par un autre appel : l'ancien refresh token serait refusé
    return run(current.token === session.token ? await refreshSession(session) : current);
  }
}

// une seule requête (cours à venir et en cours) pour l'accueil comme pour l'écran
export async function syncSoWeSign(): Promise<void> {
  await load();
  if (!state.session || state.syncing) return;
  emit({ syncing: true });
  try {
    const wasSigned = (id: number) => !!state.courses?.some((course) => course.id === id && course.signed);
    const courses = await withSession((session) => sowesignCourses(session, wasSigned));
    // déconnecté pendant l'appel : rien n'est gardé
    if (!state.session) return;
    commit({ courses, syncedAt: Date.now(), error: null, expired: false });
  } catch (error) {
    if (state.session) emit({ error: message(error), expired: error instanceof SoWeSignError && error.expired });
  } finally {
    emit({ syncing: false });
  }
}

export function syncSoWeSignIfStale(): void {
  const fresh = state.syncedAt !== null && Date.now() - state.syncedAt < STALE_MS;
  if (state.syncing || fresh) return;
  syncSoWeSign();
}

export async function connectSoWeSign(partial: Pick<SoWeSignSession, 'token' | 'refreshToken' | 'expiresAt'>) {
  const session: SoWeSignSession = { ...partial, studentId: null, name: null };
  emit({ session, courses: null, syncedAt: null, error: null, expired: false });
  // le profil donne le nom et l'identifiant étudiant, requis pour l'émargement
  const profile = await sowesignProfile(session).catch(() => null);
  // déconnecté pendant l'appel : la session ne revient pas
  if (!state.session) return;
  commit({ session: { ...session, ...profile } });
  syncSoWeSign();
}

// l'app officielle revérifie le code toutes les 270 s : au-delà, la vérification est refaite avant l'envoi
const CHECK_TTL_MS = 270_000;
let verified: { courseId: number; code: string; at: number } | null = null;

// vérifie le qr dès le scan, comme l'app officielle (le code affiché peut tourner pendant la signature)
export async function verifyCourseCode(course: SoWeSignCourse, code: string): Promise<void> {
  verified = null;
  await withSession((session) => sowesignVerifyCode(session, course, code));
  verified = { courseId: course.id, code, at: Date.now() };
}

// aucune signature sans qr vérifié par sowesign pour ce cours, et récemment
export async function signCourse(course: SoWeSignCourse, pngDataUrl: string, code: string): Promise<void> {
  const fresh = verified?.courseId === course.id && verified.code === code && Date.now() - verified.at < CHECK_TTL_MS;
  if (!fresh) await verifyCourseCode(course, code);
  await withSession((session) => sowesignSign(session, course, pngDataUrl));
  verified = null;
  commit({
    courses: state.courses?.map((item) => (item.id === course.id ? { ...item, signed: true } : item)),
  });
}

export async function logoutSoWeSign(): Promise<void> {
  commit({ ...INITIAL, loaded: true });
  // sinon la page de sowesign reconnecte le même compte sans mot de passe
  await Promise.all([writing, clearWebData()]);
}

export { message as sowesignErrorMessage };
