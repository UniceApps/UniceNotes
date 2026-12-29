import { useSyncExternalStore } from 'react';

import { clearWebData } from '@/modules/web-data';
import {
  fetchGrades,
  loginWithCas,
  loginWithToken,
  PronoteError,
  pronoteJournal,
  type PronoteAccount,
  type PronoteErrorKind,
  type PronoteGrades,
  type PronotePeriod,
  type PronoteSession,
} from '@/src/services/pronote';
import { IS_BETA } from '@/src/constants/config';
import { clearAverageHistory, recordAverage } from '@/src/hooks/useAverageHistory';
import type { UnicaProfile } from '@/src/services/unica';
import { daysBetween } from '@/src/utils/date';
import { secureStorage, storage } from '@/src/utils/storage';

interface UnicaState {
  // infos du compte lues sur le cas, absentes si la page n'a pas pu être lue
  profile: UnicaProfile | null;
  // jeton pronotecampus enregistré : les notes sont disponibles
  pronote: boolean;
  // pronotecampus a refusé le compte à la connexion (étudiant hors polytech) : plus d'invitation
  pronoteUnavailable: boolean;
  // nom donné par pronotecampus
  name: string | null;
  grades: PronoteGrades | null;
  loading: boolean;
  error: { kind: PronoteErrorKind; message: string } | null;
}

const EMPTY: UnicaState = {
  profile: null,
  pronote: false,
  pronoteUnavailable: false,
  name: null,
  grades: null,
  loading: false,
  error: null,
};

// partagé hors de React : les notes, la connexion, le compte et la configuration initiale le lisent
let state = EMPTY;
let account: PronoteAccount | null = null;
let session: PronoteSession | null = null;
// une seule connexion à la fois : le jeton ne sert qu'une fois
let connecting: Promise<PronoteSession> | null = null;
// change à chaque déconnexion : une réponse arrivée après n'est pas gardée
let epoch = 0;
// dernier chargement réussi des notes
let gradesLoadedAt: number | null = null;
const listeners = new Set<() => void>();

function emit(patch: Partial<UnicaState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function read<T>(raw: string | null, valid: (value: any) => boolean): T | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    return valid(value) ? value : null;
  } catch {
    return null;
  }
}

// mode bêta : le journal survit à la relance, pour voir la connexion qui l'a précédée
function saveJournal(): void {
  if (IS_BETA) storage.set('pronoteJournal', JSON.stringify(pronoteJournal)).catch(() => {});
}

async function restoreJournal(): Promise<void> {
  if (!IS_BETA) return;
  const previous = read<string[]>(await storage.get('pronoteJournal').catch(() => null), Array.isArray);
  if (previous?.length) pronoteJournal.unshift(...previous.slice(-30), '— relance —');
}

// lu une seule fois, avant le premier rendu (voir app/_layout.tsx)
export async function loadUnicaAccount(): Promise<void> {
  const [rawAccount, rawProfile, unavailable] = await Promise.all([
    secureStorage.get('pronote').catch(() => null),
    secureStorage.get('unica').catch(() => null),
    storage.get('pronoteUnavailable').catch(() => null),
    restoreJournal(),
  ]);
  account = read<PronoteAccount>(rawAccount, (value) => !!(value?.login && value.token && value.device));
  const profile = read<UnicaProfile>(rawProfile, (value) => !!value?.login);
  emit({
    ...EMPTY,
    profile,
    pronote: account !== null,
    pronoteUnavailable: account === null && unavailable === '1',
    name: account?.name ?? null,
  });
}

async function save(next: PronoteAccount): Promise<void> {
  account = next;
  await secureStorage.set('pronote', JSON.stringify(account));
}

function toError(error: unknown): UnicaState['error'] {
  if (error instanceof PronoteError) return { kind: error.kind, message: error.message };
  console.warn('[pronote]', error);
  return { kind: 'server', message: 'Réponse inattendue de PronoteCampus.' };
}

function connect(): Promise<PronoteSession> {
  const current = account;
  if (!current?.token) return Promise.reject(new PronoteError('credentials', 'Reconnecte-toi avec ton compte UniCA.'));
  if (connecting) return connecting;
  const started = epoch;
  const keep = async (next: PronoteAccount) => {
    if (started === epoch) await save(next);
  };
  const attempt = loginWithToken(current, keep)
    .then((fresh) => {
      if (started === epoch) session = fresh;
      return fresh;
    })
    .catch(async (error) => {
      // jeton refusé : plus d'essai jusqu'à la prochaine connexion, chaque refus rapproche du blocage du compte
      if (error instanceof PronoteError && error.kind === 'credentials') await keep({ ...current, token: '' });
      throw error;
    })
    .finally(() => {
      if (connecting === attempt) connecting = null;
      saveJournal();
    });
  connecting = attempt;
  return attempt;
}

export interface UnicaSignIn {
  profile: UnicaProfile | null;
  // pronotecampus a refusé la connexion, le compte unica et l'edt sont quand même enregistrés
  pronoteError: UnicaState['error'];
  // appareil enregistré par le qr code : pas besoin de repasser par le cas au prochain lancement
  silent: boolean;
}

// ticketUrl : retour du cas vers pronotecampus, null si le cas refuse ce service au compte ;
// webTicket : second ticket, pour l'espace web ; profile : infos lues sur le cas ensuite
export async function signInUnica(
  ticketUrl: string | null,
  webTicket: () => Promise<string | null>,
  profile: () => Promise<UnicaProfile | null>,
): Promise<UnicaSignIn> {
  emit({ loading: true, error: null });
  try {
    let pronoteError: unknown = new PronoteError('unavailable', "PronoteCampus n'est pas disponible pour ton compte.");
    const result = ticketUrl
      ? await loginWithCas(ticketUrl, webTicket, save).catch((error) => {
          pronoteError = error;
          return null;
        })
      : null;
    // sans pronotecampus, le compte et son numéro étudiant suffisent pour l'edt
    const next = (await profile()) ?? state.profile;
    if (!result && !next) throw pronoteError;
    if (next) await secureStorage.set('unica', JSON.stringify(next));
    if (result) session = result.session;
    // autre étudiant : l'historique de la moyenne n'est pas le sien
    if (result?.name && state.name && result.name !== state.name) await clearAverageHistory();
    // refus du compte, pas une panne : plus d'invitation à connecter pronotecampus
    const unavailable = !result && pronoteError instanceof PronoteError && pronoteError.kind === 'unavailable';
    await (unavailable ? storage.set('pronoteUnavailable', '1') : storage.remove('pronoteUnavailable')).catch(() => {});
    emit({
      profile: next,
      pronote: account !== null,
      pronoteUnavailable: unavailable,
      name: result?.name || state.name,
      grades: result ? null : state.grades,
    });
    return {
      profile: next,
      pronoteError: result ? null : toError(pronoteError),
      silent: result?.silent ?? false,
    };
  } catch (error) {
    emit({ error: toError(error) });
    throw error;
  } finally {
    saveJournal();
    emit({ loading: false });
  }
}

export async function signOutUnica(): Promise<void> {
  epoch++;
  account = null;
  session = null;
  connecting = null;
  gradesLoadedAt = null;
  emit(EMPTY);
  await Promise.all([
    secureStorage.remove('pronote'),
    secureStorage.remove('unica'),
    storage.remove('pronoteUnavailable').catch(() => {}),
    storage.remove('pronotePeriod').catch(() => {}),
    clearAverageHistory(),
    // sinon la page du cas reconnecte sans mot de passe
    clearWebData(),
  ]);
}

// semestre choisi à la main, gardé : pronote passe au suivant dès la publication du bulletin
export function selectGradesPeriod(periodId: string): Promise<void> {
  storage.set('pronotePeriod', periodId).catch(() => {});
  return loadGrades(periodId);
}

// période en cours encore vide (bulletin publié) : la précédente du même public qui a des notes
async function previousWithGrades(current: PronoteSession, grades: PronoteGrades): Promise<PronoteGrades> {
  const { periods, period } = grades;
  const index = periods.findIndex((item) => item.id === period?.id);
  for (let i = index - 1; i >= 0; i--) {
    if (periods[i].group?.N !== period?.group?.N) continue;
    const earlier = await fetchGrades(current, periods[i].id, periods);
    if (earlier.subjects.length || earlier.average !== null) return earlier;
  }
  return grades;
}

// notes de la période choisie, sinon la période en cours ; une session expirée est rouverte une fois
export async function loadGrades(requested?: string): Promise<void> {
  if (!account || state.loading) return;
  const started = epoch;
  emit({ loading: true, error: null });
  try {
    const pinned = requested ? null : await storage.get('pronotePeriod').catch(() => null);
    const periodId = requested ?? pinned ?? undefined;
    const load = async (current: PronoteSession, known?: PronotePeriod[]) => {
      const grades = await fetchGrades(current, periodId, known);
      // choix automatique seulement, jamais un semestre choisi à la main
      const auto = !requested && grades.period?.id !== pinned && grades.period?.current;
      return auto && !grades.subjects.length && grades.average === null ? previousWithGrades(current, grades) : grades;
    };
    const reused = session !== null;
    let grades: PronoteGrades;
    try {
      // session déjà ouverte : les périodes connues évitent de les redemander
      grades = await load(session ?? (await connect()), reused ? state.grades?.periods : undefined);
    } catch (error) {
      if (started !== epoch || !reused || (error instanceof PronoteError && error.kind === 'credentials')) throw error;
      session = null;
      grades = await load(await connect());
    }
    // déconnexion pendant le chargement : rien n'est gardé
    if (started !== epoch) return;
    emit({ grades });
    gradesLoadedAt = Date.now();
    recordAverage(grades);
    // période disparue (nouvelle année) : retour à la période en cours
    if (pinned && grades.period?.id !== pinned) storage.remove('pronotePeriod').catch(() => {});
  } catch (error) {
    if (started !== epoch) return;
    // jeton refusé : la session de l'app n'existe plus, il faut repasser par le cas
    if (error instanceof PronoteError && error.kind === 'credentials') session = null;
    emit({ error: toError(error) });
  } finally {
    if (started === epoch) emit({ loading: false });
  }
}

// app restée ouverte depuis la veille : le retour au premier plan compte comme un lancement
export function refreshGradesOnNewDay(): void {
  if (gradesLoadedAt !== null && daysBetween(new Date(gradesLoadedAt), new Date()) > 0) loadGrades();
}

export function useUnica(): UnicaState {
  return useSyncExternalStore(subscribe, () => state);
}

// l'edt suit le compte unica quand il donne un numéro étudiant ou une formation
export function isEdtLocked(unica: UnicaState): boolean {
  return !!(unica.profile?.studentId || unica.profile?.program);
}
