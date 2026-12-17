import { useSyncExternalStore } from 'react';

import {
  izlyActivate,
  izlyBalance,
  IzlyError,
  izlyLogin,
  izlyOperations,
  izlyQrCode,
  izlyRefresh,
  type IzlyBalance,
  type IzlyOperation,
  type IzlySession,
} from '@/src/services/izly';
import { MINUTE_MS } from '@/src/utils/date';
import { secureStorage } from '@/src/utils/storage';

export interface IzlyState {
  // false tant que le trousseau n'a pas été lu
  loaded: boolean;
  session: IzlySession | null;
  // dernier solde connu, gardé hors ligne
  balance: IzlyBalance | null;
  operations: IzlyOperation[] | null;
  syncing: boolean;
  syncedAt: number | null;
  error: string | null;
  // izly a refusé la session (souvent après une connexion dans l'app officielle) : reconnexion nécessaire
  // gardé d'un lancement à l'autre, plus aucune requête jusqu'à la reconnexion
  expired: boolean;
  // ms : izly a refusé le renouvellement, ce qui envoie un lien de connexion par sms
  linkSentAt: number | null;
}

// au-delà, la carte de l'accueil met le solde à jour
const STALE_MS = 5 * MINUTE_MS;

const INITIAL: IzlyState = {
  loaded: false,
  session: null,
  balance: null,
  operations: null,
  syncing: false,
  syncedAt: null,
  error: null,
  expired: false,
  linkSentAt: null,
};

// partagé hors de React : l'accueil, l'écran izly et la feuille de paiement le lisent
let state: IzlyState = INITIAL;
const listeners = new Set<() => void>();
// session renouvelée (LogonLight) depuis le lancement de l'app
let refreshed = false;
let loading: Promise<void> | null = null;
let writing: Promise<unknown> = Promise.resolve();

function emit(patch: Partial<IzlyState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

// écritures enchaînées : le compteur enregistré est toujours le dernier
function persist(): void {
  const { session, balance, expired, linkSentAt } = state;
  const write = () =>
    session
      ? secureStorage.set('izly', JSON.stringify({ session, balance, expired, linkSentAt }))
      : secureStorage.remove('izly');
  writing = writing.then(write).catch(console.warn);
}

function commit(patch: Partial<IzlyState>): void {
  emit(patch);
  persist();
}

type Saved = Pick<IzlyState, 'balance' | 'expired' | 'linkSentAt'> & { session: IzlySession };

function parse(raw: string | null): Saved | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!value?.session?.identifier || typeof value.session.counter !== 'number') return null;
    return {
      session: value.session,
      balance: value.balance ?? null,
      expired: value.expired === true,
      linkSentAt: typeof value.linkSentAt === 'number' ? value.linkSentAt : null,
    };
  } catch {
    return null;
  }
}

function load(): Promise<void> {
  loading ??= secureStorage
    .get('izly')
    .then((raw) => {
      const saved = parse(raw);
      emit({
        loaded: true,
        session: saved?.session ?? null,
        balance: saved?.balance ?? null,
        expired: saved?.expired ?? false,
        linkSentAt: saved?.linkSentAt ?? null,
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

export function useIzly(): IzlyState {
  return useSyncExternalStore(subscribe, () => state);
}

// réserve un code à usage unique : le compteur avance avant la requête, même si elle échoue
function reserve(): IzlySession {
  const session = state.session;
  if (!session) throw new IzlyError('Aucun compte Izly connecté.');
  commit({ session: { ...session, counter: session.counter + 1 } });
  return session;
}

async function renew(): Promise<void> {
  const next = await izlyRefresh(reserve()).catch((error) => {
    if (error instanceof IzlyError && error.expired) emit({ linkSentAt: Date.now() });
    throw error;
  });
  // seuls les jetons changent : un qr code a pu avancer le compteur entre-temps
  if (!state.session) return;
  commit({
    session: {
      ...state.session,
      sessionId: next.sessionId,
      nsse: next.nsse,
      accessToken: next.accessToken,
      refreshToken: next.refreshToken,
    },
  });
  refreshed = true;
}

// opérations (3 requêtes) seulement pour l'écran izly : l'accueil n'affiche que le solde
async function fetchAccount(withOperations: boolean): Promise<void> {
  const session = state.session;
  if (!session) return;
  const [balance, operations] = await Promise.all([
    izlyBalance(session),
    withOperations ? izlyOperations(session) : Promise.resolve(state.operations),
  ]);
  if (state.session?.identifier !== session.identifier) return;
  commit({ balance, operations, syncedAt: Date.now(), error: null, expired: false });
}

const message = (error: unknown) =>
  error instanceof IzlyError ? error.message : 'Izly ne répond pas, vérifie ta connexion.';

// 571 : l'app officielle a repris le compte, renouveler ne ferait qu'envoyer un sms
const takenOver = (error: unknown) => error instanceof IzlyError && error.expired && error.code === 571;

// solde et opérations ; la session est renouvelée au premier appel puis si izly la refuse
export async function syncIzly(withOperations = false): Promise<void> {
  await load();
  // déconnecté : rien avant une reconnexion volontaire, sinon izly renvoie des sms en boucle
  if (!state.session || state.syncing || state.expired) return;
  emit({ syncing: true });
  try {
    const renewed = !refreshed;
    if (renewed) await renew();
    try {
      await fetchAccount(withOperations);
    } catch (error) {
      if (renewed || takenOver(error) || !(error instanceof IzlyError && error.expired)) throw error;
      await renew();
      await fetchAccount(withOperations);
    }
  } catch (error) {
    if (error instanceof IzlyError && error.expired) {
      refreshed = false;
      commit({ error: message(error), expired: true });
    } else emit({ error: message(error) });
  } finally {
    emit({ syncing: false });
  }
}

export function syncIzlyIfStale(withOperations = false): void {
  const fresh = state.syncedAt !== null && Date.now() - state.syncedAt < STALE_MS;
  if (state.syncing || (fresh && !(withOperations && state.operations === null))) return;
  syncIzly(withOperations);
}

// première étape de la connexion : izly envoie un lien d'activation
export function requestIzlyLink(login: string, password: string): Promise<void> {
  return izlyLogin(login, password);
}

export async function activateIzly(link: string, login: string, password: string): Promise<void> {
  const { session, balance } = await izlyActivate(link, login, password);
  refreshed = true;
  commit({ session, balance, operations: null, syncedAt: null, error: null, expired: false, linkSentAt: null });
  syncIzly(true);
}

// qr code de paiement, null sans compte connecté
export function createIzlyQr(): string | null {
  if (!state.session) return null;
  return izlyQrCode(reserve());
}

// efface la session de l'appareil (izly n'a pas de déconnexion côté serveur)
export async function logoutIzly(): Promise<void> {
  refreshed = false;
  commit({ ...INITIAL, loaded: true });
  await writing;
}
