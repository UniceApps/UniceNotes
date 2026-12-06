import {
  aesCbcDecrypt,
  aesCbcEncrypt,
  fromHex,
  md5,
  randomBytes,
  sha256,
  toBase64,
  toHex,
  utf8Decode,
  utf8Encode,
} from '@/src/utils/crypto';

// client de l'espace étudiant mobile de PronoteCampus, comme l'app officielle (HYPERPLANNING)

export const PRONOTE_URL = 'https://sco.polytech.unice.fr/1';
// espace étudiant mobile
const ESPACE = 6;
// espace étudiant web : seul à donner le jeton du qr code qui enregistre l'app
const WEB_ESPACE = 1;
// évite la redirection vers le cas pour une connexion par jeton
const BYPASS_DELEGATION = 'A6ABB224-12DD-4E31-AD3E-8A39A1C2C335';
const GRADES_TAB = 'NOTATION.DERNIERESNOTES';
const TIMEOUT_MS = 20000;

// navigateur mobile, pour valider le ticket du cas
const BROWSER_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
// app officielle android : la reconnexion par jeton a marché avec ces en-têtes
const APP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 13; sdk_gphone64_arm64 Build/TE1A.240213.009; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/109.0.5414.123 Mobile Safari/537.36 HYPERPLANNING Mobile APP Version/2.1.2',
  'X-Requested-With': 'com.IndexEducation.Hyperplanning',
  Cookie: 'appliMobile=1; ielang=1036',
};
// navigateur d'ordinateur, pour l'espace web
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const WEB_HEADERS = { 'User-Agent': DESKTOP_UA, Cookie: 'ielang=1036' };
// signature sans onglet des appels de connexion
const SIGNATURE = { Onglet: '' };

// identifiant de l'appareil sur 16 caractères hexa, comme l'android id de l'app officielle
function deviceId(): string {
  return toHex(randomBytes(8));
}

// uuid de session, sans "+" une fois en base64 : le serveur le lit mal
function sessionUuid(): Uint8Array {
  for (;;) {
    const uuid = randomBytes(16);
    if (!toBase64(uuid).includes('+')) return uuid;
  }
}

// unavailable : le compte unica n'a pas accès à pronotecampus (serveur de polytech)
export type PronoteErrorKind = 'credentials' | 'expired' | 'network' | 'server' | 'unavailable';

export class PronoteError extends Error {
  constructor(
    public readonly kind: PronoteErrorKind,
    message: string,
  ) {
    super(message);
  }
}

// compte enregistré dans le trousseau : le jeton remplace le mot de passe, à usage unique
export interface PronoteAccount {
  login: string;
  token: string;
  // identifiant de l'appareil, lié au jeton
  device: string;
  // identifiant du navigateur donné à la première connexion
  navigator: string | null;
  name: string;
}

interface Resource {
  N: string;
  G?: number;
  L?: string;
}

// enveloppes { _T, V } du protocole
function unwrap<T = unknown>(value: unknown): T | undefined {
  if (value && typeof value === 'object' && 'V' in value) return (value as { V: T }).V;
  return value as T | undefined;
}

function list<T>(value: unknown): T[] {
  const inner = unwrap(value);
  return Array.isArray(inner) ? (inner as T[]) : [];
}

function str(value: unknown): string {
  const inner = unwrap(value);
  return typeof inner === 'string' ? inner : typeof inner === 'number' ? String(inner) : '';
}

function resource(value: unknown): Resource | null {
  const inner = unwrap<Partial<Resource>>(value);
  if (!inner || typeof inner !== 'object' || !inner.N) return null;
  return { N: String(inner.N), G: inner.G !== undefined ? Number(inner.G) : undefined, L: inner.L };
}

// journal des connexions, sans secret ni identifiant : affiché dans le compte unica en mode bêta
export const pronoteJournal: string[] = [];

// empreinte courte d'un jeton, pour suivre sa rotation sans le révéler
function print(token: string): string {
  return token ? `#${toHex(md5(utf8Encode(token))).slice(0, 4)}` : 'absent';
}

// forme d'un login pour le journal, sans le login
function shape(login: string): string {
  return `${login.length} car.${/^\d+$/.test(login) ? ', chiffres' : ''}${login.includes('.') ? ', avec point' : ''}`;
}

export function note(line: string): void {
  const time = new Date().toTimeString().slice(0, 8);
  pronoteJournal.push(`${time} ${line}`);
  if (pronoteJournal.length > 40) pronoteJournal.shift();
}

async function request(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new PronoteError('network', 'PronoteCampus ne répond pas, vérifie ta connexion.');
  } finally {
    clearTimeout(timer);
  }
}

// page d'accueil

interface StartData {
  session: number;
  keys: string[];
  // identifiant et secret à usage unique donnés après le cas
  e?: string;
  j?: string;
  // onglet de démarrage
  tab?: string;
}

function readObject(html: string, open: number): string | null {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < html.length; i++) {
    const c = html[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return html.slice(open, i + 1);
  }
  return null;
}

function parseStart(html: string): StartData | null {
  if (html.includes('adresse IP est provisoirement suspendue')) {
    throw new PronoteError('server', 'Trop de tentatives : PronoteCampus bloque ton adresse IP pour un moment.');
  }
  const match = /\bStart\s*\(\s*\{/.exec(html);
  const block = match ? readObject(html, match.index + match[0].length - 1) : null;
  if (!block) return null;
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(block);
  } catch {
    try {
      // objet littéral js : clés sans guillemets
      value = JSON.parse(block.replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/'/g, '"'));
    } catch {
      return null;
    }
  }
  const session = Number(value.i ?? value.h);
  if (!session) return null;
  return {
    session,
    keys: Object.keys(value),
    e: typeof value.e === 'string' && value.e ? value.e : undefined,
    j: typeof value.j === 'string' && value.j ? value.j : undefined,
    tab: typeof value.c === 'string' && value.c ? value.c : undefined,
  };
}

// connexion par le cas officiel de l'université, ouvert dans une webview

// page de connexion du cas pour l'espace mobile de pronotecampus
export const CAS_START_URL = `https://login.univ-cotedazur.fr/login?service=${encodeURIComponent(
  `${PRONOTE_URL}/mobile.etudiant?p=daCAS?fd=1`,
)}`;

// retour du cas vers pronotecampus, avec un ticket à usage unique
export function isCasTicketUrl(url: string): boolean {
  return url.startsWith(`${PRONOTE_URL}/`) && /[?&]ticket=/.test(url);
}

// valide le ticket comme un navigateur : la page obtenue donne l'identifiant et le secret de l'ent
async function redeemTicket(url: string, userAgent = BROWSER_UA): Promise<StartData> {
  const response = await request(url, { headers: { 'User-Agent': userAgent }, credentials: 'omit' });
  const html = await response.text();
  const start = parseStart(html);
  // page d'arrivée après les redirections : son titre aide à comprendre un refus
  const onPronote = (response.url || url).startsWith(`${PRONOTE_URL}/`);
  const title = /<title[^>]*>([^<]*)</i.exec(html)?.[1]?.trim().slice(0, 60) ?? '';
  note(
    `ticket : page ${response.status}${onPronote ? '' : ' hors pronote'}${title ? ` « ${title} »` : ''}, Start ${start ? start.keys.join(',') : 'absent'}, e de ${start?.e?.length ?? 0} car.`,
  );
  if (start?.e && start.j) return start;
  // ticket validé mais aucune session : pronotecampus ne connaît pas ce compte (étudiant hors polytech)
  if (response.ok && onPronote) {
    throw new PronoteError('unavailable', "PronoteCampus n'est pas disponible pour ton compte.");
  }
  throw new PronoteError('credentials', "Le CAS de l'université n'a pas validé la connexion, réessaie.");
}

// session chiffrée : clé et iv aes passés par md5, numéros d'ordre impairs côté client

const EMPTY_KEY = md5(new Uint8Array());

class Session {
  private order = 1;
  private key = EMPTY_KEY;
  private iv: Uint8Array = new Uint8Array(16);
  user: Resource | null = null;
  // public de la période, à défaut celui du compte
  group: Resource | null = null;

  constructor(
    readonly id: number,
    readonly espace = ESPACE,
  ) {}

  encrypt(text: string, key = this.key): string {
    return toHex(aesCbcEncrypt(utf8Encode(text), key, this.iv));
  }

  decrypt(hex: string, key = this.key): Uint8Array {
    return aesCbcDecrypt(fromHex(hex), key, this.iv);
  }

  setIv(raw: Uint8Array): void {
    this.iv = md5(raw);
  }

  setKey(raw: Uint8Array): void {
    this.key = md5(raw);
  }

  async call(name: string, data: object = {}, signature?: object, nextIv?: Uint8Array): Promise<any> {
    const no = this.encrypt(String(this.order));
    this.order += 2;
    const dataSec: Record<string, unknown> = {};
    if (Object.keys(data).length > 0) dataSec.data = data;
    if (signature) dataSec.Signature = signature;
    // FonctionParametres part encore avec l'iv vide
    if (nextIv) this.setIv(nextIv);

    const response = await request(`${PRONOTE_URL}/appelfonction/${this.espace}/${this.id}/${no}`, {
      method: 'POST',
      headers: { ...(this.espace === ESPACE ? APP_HEADERS : WEB_HEADERS), 'Content-Type': 'application/json' },
      body: JSON.stringify({ session: this.id, no, id: name, dataSec }),
      credentials: 'omit',
    });
    const text = await response.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      note(`${name} : HTTP ${response.status}, réponse illisible`);
      if (text.includes('La page a expir') || text.includes('Impossible d')) {
        throw new PronoteError('expired', 'La session PronoteCampus a expiré.');
      }
      throw new PronoteError('server', `PronoteCampus a répondu une erreur (HTTP ${response.status}).`);
    }
    if (json?.Erreur) {
      note(`${name} : erreur ${json.Erreur.G ?? ''} ${json.Erreur.Titre ?? ''} ${json.Erreur.Message ?? ''}`);
      throw new PronoteError(
        'expired',
        json.Erreur.Titre || json.Erreur.Message || 'La session PronoteCampus a expiré.',
      );
    }
    const secure = json?.dataSec ?? {};
    if (secure.Signature?.Erreur) {
      note(`${name} : refus ${secure.Signature.MessageErreur ?? ''}`);
      throw new PronoteError('server', secure.Signature.MessageErreur || 'Accès refusé par PronoteCampus.');
    }
    return secure.data ?? secure.RapportSaisie ?? null;
  }
}

async function openSession(): Promise<Session> {
  const response = await request(`${PRONOTE_URL}/mobile.etudiant?fd=1&bydlg=${BYPASS_DELEGATION}&login=true`, {
    headers: APP_HEADERS,
    credentials: 'omit',
  });
  const start = parseStart(await response.text());
  if (!start) throw new PronoteError('server', 'PronoteCampus est indisponible pour le moment.');
  return new Session(start.session);
}

// authentification : secret donné après le cas, jeton du qr code de la version web, puis jeton de l'app

// cas et qr : premières connexions, l'app y demande son jeton ; token : elle s'en sert ;
// web : connexion par le cas à l'espace web, comme un navigateur
type AuthMode = 'cas' | 'web' | 'qr' | 'token';

interface Credentials {
  login: string;
  secret: string;
  mode: AuthMode;
  device: string;
  navigator: string | null;
  // origine du login, pour le journal
  label: string;
}

interface Authenticated {
  token: string;
  // login renvoyé par le serveur, si il le donne
  login: string | null;
  name: string;
  navigator: string | null;
}

const ACCESS_ERRORS: Record<number, string> = {
  1: 'PronoteCampus a refusé la connexion.',
  6: 'Ton compte PronoteCampus est désactivé.',
  10: 'Ton compte PronoteCampus est désactivé.',
};

async function authenticate(session: Session, credentials: Credentials): Promise<Authenticated> {
  const { mode, device } = credentials;
  // identifiant et secret de l'ent : sans login dans la clé
  const cas = mode === 'cas' || mode === 'web';
  const uuid = sessionUuid();

  const params = await session.call(
    'FonctionParametres',
    { ModeJeton: cas, Uuid: toBase64(uuid), identifiantNav: credentials.navigator },
    undefined,
    uuid,
  );
  // l'identifiant du navigateur de la première connexion sert à chaque reconnexion
  const navigator = credentials.navigator ?? (str(params?.identifiantNav) || null);

  const flags = {
    enConnexionAuto: false,
    demandeConnexionAuto: false,
    enConnexionAppliMobile: mode === 'token',
    demandeConnexionAppliMobile: mode === 'cas' || mode === 'qr',
    demandeConnexionAppliMobileJeton: mode === 'qr',
    uuidAppliMobile: mode === 'web' ? '' : device,
    loginTokenSAV: '',
  };
  const identification = await session.call(
    'Identification',
    {
      genreConnexion: 0,
      genreEspace: session.espace,
      identifiant: credentials.login,
      pourENT: cas,
      ...flags,
      informationsAppareil: null,
    },
    SIGNATURE,
  );
  if (!identification?.challenge) {
    note(`identification sans challenge : ${JSON.stringify(identification ?? null).slice(0, 120)}`);
    throw new PronoteError('server', 'PronoteCampus a refusé la connexion.');
  }
  const identifier = str(identification.login) || credentials.login;
  const step = cas
    ? `${mode === 'web' ? 'connexion web' : '1re connexion'} cas`
    : `${mode === 'qr' ? 'qr code' : 'jeton'} (${credentials.label}, ${shape(identifier)})`;
  note(
    `${step} · identification : ${Object.keys(identification).join(',')} · modeCompLog ${identification.modeCompLog ?? '-'} · modeCompMdp ${identification.modeCompMdp ?? '-'}${cas ? '' : ` · jeton envoyé ${print(credentials.secret)}`}`,
  );

  // clé : login (sauf après le cas) puis sha-256 de l'aléa et du secret
  const secret = !cas && identification.modeCompMdp ? credentials.secret.toLowerCase() : credentials.secret;
  const hash = toHex(sha256(utf8Encode(str(identification.alea) + secret))).toUpperCase();
  const login = cas ? '' : identification.modeCompLog ? identifier.toLowerCase() : identifier;
  const challengeKey = md5(utf8Encode(login + hash));

  const auth = await session.call(
    'Authentification',
    {
      genreConnexion: 0,
      identifiant: identifier,
      pourENT: cas,
      ressourceInternet: {},
      nomRessource: '',
      ...flags,
      challenge: session.encrypt(str(identification.challenge), challengeKey),
    },
    SIGNATURE,
  );

  if (typeof auth?.Acces === 'number' || !auth?.cle) {
    note(
      `${step} · refusée : Acces ${auth?.Acces ?? '-'} ${auth?.AccesMessage?.message ?? ''} · réponse ${Object.keys(auth ?? {}).join(',')}`,
    );
  } else {
    note(
      `${step} · acceptée · jeton reçu ${print(str(auth.jetonConnexionAppliMobile))} · login ${auth.login ? 'renvoyé' : 'absent'}`,
    );
  }
  if (typeof auth?.Acces === 'number') {
    const message = auth.AccesMessage?.message || ACCESS_ERRORS[auth.Acces] || 'Accès refusé par PronoteCampus.';
    throw new PronoteError('credentials', message);
  }
  if (!auth?.cle) throw new PronoteError('credentials', 'PronoteCampus a refusé la connexion.');

  // nouvelle clé de session : octets "12,34,…" chiffrés avec la clé du challenge
  const bytes = utf8Decode(session.decrypt(auth.cle, challengeKey)).split(',').map(Number);
  if (bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
    throw new PronoteError('server', 'Réponse de PronoteCampus illisible.');
  }
  session.setKey(Uint8Array.from(bytes));

  const user = unwrap<Record<string, unknown>>(auth.ressource ?? auth.Utilisateur);
  session.user = resource(user);
  const groups = list<unknown>(user?.ListeRessources).map(resource);
  session.group = groups.find((group) => group?.G === 1) ?? groups[0] ?? null;

  return {
    token: str(auth.jetonConnexionAppliMobile),
    login: str(auth.login) || str(identification.login) || null,
    name: str(auth.libelleUtil),
    navigator,
  };
}

// débloque les onglets de la session, requis avant toute donnée
async function prepareSession(session: Session): Promise<void> {
  const params = await session.call('DemandeParametreUtilisateur').catch(() => null);
  session.user ??= resource(params?.ressource ?? params?.Utilisateur);
}

// connexion par jeton ; le serveur renvoie un nouveau jeton, enregistré tout de suite par onToken
export async function loginWithToken(
  account: PronoteAccount,
  onToken: (account: PronoteAccount) => Promise<void>,
  label = 'enregistré',
): Promise<Session> {
  const session = await openSession();
  const auth = await authenticate(session, {
    login: account.login,
    secret: account.token,
    mode: 'token',
    device: account.device,
    navigator: account.navigator,
    label,
  });
  await onToken({
    ...account,
    token: auth.token || account.token,
    navigator: auth.navigator,
    name: auth.name || account.name,
  });
  await prepareSession(session);
  return session;
}

// jeton de l'app comme le qr code de la version web : login du compte et jeton, chiffrés avec un code à 4 chiffres
async function requestAppToken(session: Session, tab: string): Promise<{ login: string; token: string } | null> {
  const [high, low] = randomBytes(2);
  const code = String(1000 + (((high << 8) | low) % 9000));
  const key = md5(utf8Encode(code));
  const read = (hex: unknown) =>
    str(hex) ? utf8Decode(aesCbcDecrypt(fromHex(str(hex)), key, new Uint8Array(16))) : '';
  // onglet affiché, comme le bouton du bandeau de la version web ; sans onglet à défaut
  for (const signature of [{ Onglet: tab }, undefined]) {
    const variant = signature ? 'qr code' : 'qr code sans onglet';
    try {
      const data = await session.call('JetonAppliMobile', { code }, signature);
      const login = read(data?.login);
      const token = read(data?.jeton);
      note(
        `${variant} : réponse ${Object.keys(data ?? {}).join(',') || 'vide'} · login ${shape(login)} · jeton ${print(token)}`,
      );
      if (login && token) return { login, token };
    } catch (error) {
      note(`${variant} : ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return null;
}

// ferme une session : tant qu'elle vit, le serveur peut refuser une autre connexion du compte
async function closeSession(session: Session): Promise<void> {
  await session.call('SaisieDeconnexion').catch(() => null);
}

// page du cas pour l'espace web : la session du cas déjà ouverte donne un ticket sans formulaire
export const CAS_WEB_URL = `https://login.univ-cotedazur.fr/login?service=${encodeURIComponent(
  `${PRONOTE_URL}/etudiant?p=daCAS`,
)}`;

// jeton du qr code, refusé dans l'espace mobile : connexion à l'espace web avec son propre ticket du cas
async function requestWebToken(ticketUrl: string): Promise<{ login: string; token: string } | null> {
  const start = await redeemTicket(ticketUrl, DESKTOP_UA);
  const session = new Session(start.session, WEB_ESPACE);
  await authenticate(session, {
    login: start.e!,
    secret: start.j!,
    mode: 'web',
    device: '',
    navigator: null,
    label: 'web',
  });
  await prepareSession(session);
  const app = await requestAppToken(session, start.tab ?? 'ACCUEIL');
  await closeSession(session);
  return app;
}

// première connexion : ticket du cas, puis enregistrement de l'appareil par le qr code, comme l'app officielle
export async function loginWithCas(
  ticketUrl: string,
  // ticket du cas pour l'espace web, demandé une fois la connexion mobile faite
  webTicket: () => Promise<string | null>,
  onToken: (account: PronoteAccount) => Promise<void>,
): Promise<{ session: Session; name: string; silent: boolean }> {
  const start = await redeemTicket(ticketUrl);
  const device = deviceId();
  const session = new Session(start.session);
  const auth = await authenticate(session, {
    login: start.e!,
    secret: start.j!,
    mode: 'cas',
    device,
    navigator: null,
    label: 'cas',
  });
  await prepareSession(session);

  // le jeton donné après le cas est refusé pour se reconnecter : seul celui du qr code sert
  const webUrl = await webTicket();
  if (!webUrl) note('espace web : pas de ticket du cas');
  const app = webUrl
    ? await requestWebToken(webUrl).catch((error) => {
        note(`espace web : ${error instanceof Error ? error.message : String(error)}`);
        return null;
      })
    : null;
  if (app) {
    try {
      const qrSession = await openSession();
      const qr = await authenticate(qrSession, {
        login: app.login,
        secret: app.token,
        mode: 'qr',
        device,
        navigator: auth.navigator,
        label: 'version web',
      });
      if (qr.token) {
        await onToken({
          login: qr.login || app.login,
          token: qr.token,
          device,
          navigator: qr.navigator,
          name: qr.name || auth.name,
        });
        await prepareSession(qrSession);
        await closeSession(session);
        return { session: qrSession, name: qr.name || auth.name, silent: true };
      }
    } catch (error) {
      if (!(error instanceof PronoteError)) throw error;
    }
  }

  // sans jeton : rien à essayer au lancement, chaque refus rapproche du blocage du compte ;
  // la session du cas garde les notes de ce lancement
  await onToken({ login: app?.login ?? start.e!, token: '', device, navigator: auth.navigator, name: auth.name });
  return { session, name: auth.name, silent: false };
}

// notes

export interface PronotePeriod {
  id: string;
  label: string;
  current: boolean;
  period: Resource;
  group: Resource | null;
}

export interface PronoteGrade {
  id: string;
  date: Date | null;
  // note affichée : "15,5" ou annotation ("Abs.", "Disp."…)
  value: string;
  // sur 20 pour les moyennes, null si non notée
  score: number | null;
  scale: number;
  coefficient: number;
  comment: string;
  // moyenne, plus basse et plus haute note de la promo, sur le barème du devoir
  classAverage: string | null;
  min: string | null;
  max: string | null;
  exam: boolean;
  retake: boolean;
}

export interface PronoteSubject {
  id: string;
  name: string;
  color: string | null;
  // moyennes sur 20 : la sienne, celle de la promo, la plus basse et la plus haute
  average: number | null;
  classAverage: number | null;
  min: number | null;
  max: number | null;
  grades: PronoteGrade[];
}

export interface PronoteGrades {
  periods: PronotePeriod[];
  period: PronotePeriod | null;
  average: number | null;
  classAverage: number | null;
  subjects: PronoteSubject[];
  message: string | null;
}

const ANNOTATIONS: Record<number, string> = {
  1: 'Abs.',
  2: 'Disp.',
  3: 'N.N.',
  4: 'Inapte',
  5: 'Non rendu',
  6: 'Abs. (0)',
  7: 'Non rendu (0)',
};

export function parseNumber(value: unknown): number | null {
  const text = str(value).replace(',', '.').trim();
  if (!text || text.startsWith('|')) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

// date "j/m/aaaa h:m:s" du protocole
function parseDate(value: unknown): Date | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(str(value));
  return match ? new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])) : null;
}

function parseGrade(raw: Record<string, unknown>, retake: boolean): PronoteGrade {
  const note = str(raw.note);
  const scale = parseNumber(raw.bareme) ?? 20;
  const annotation = note.startsWith('|') ? Number(note.split('|')[1]) : 0;
  let score = parseNumber(note);
  let value = score !== null ? formatNumber(score) : (ANNOTATIONS[annotation] ?? '—');
  // félicitations : "|8|20", note maximale
  if (annotation === 8) {
    score = parseNumber(note.split('|')[2]) ?? scale;
    value = `${formatNumber(score)} ★`;
  }
  if (annotation === 6 || annotation === 7) score = 0;
  const stat = (value: unknown) => {
    const number = parseNumber(value);
    return number !== null ? formatNumber(number) : null;
  };
  return {
    id: str(raw.N) || `${str(raw.date)}-${note}`,
    date: parseDate(raw.date),
    value,
    score: score !== null ? (score / scale) * 20 : null,
    scale,
    coefficient: parseNumber(raw.coefficient) ?? 1,
    comment: str(raw.commentaire).trim(),
    classAverage: stat(raw.moyenne),
    min: stat(raw.noteMin),
    max: stat(raw.noteMax),
    exam: !!unwrap(raw.estDS),
    retake,
  };
}

// moyenne pondérée par les coefficients, quand le serveur ne la donne pas
function weightedAverage(grades: PronoteGrade[]): number | null {
  let total = 0;
  let weight = 0;
  for (const grade of grades) {
    if (grade.score === null || grade.coefficient <= 0) continue;
    total += grade.score * grade.coefficient;
    weight += grade.coefficient;
  }
  return weight > 0 ? total / weight : null;
}

function parsePeriods(data: any): PronotePeriod[] {
  const current = str(resource(data?.periodeCourante)?.N);
  const raw = list<Record<string, unknown>>(data?.listePeriodes);
  const periods = raw.flatMap((item) => {
    const period = resource(item);
    if (!period) return [];
    return [
      { id: period.N, label: period.L ?? '', current: period.N === current, period, group: resource(item.publique) },
    ];
  });
  // plusieurs publics : leur nom distingue les périodes homonymes
  const groups = new Set(periods.map((period) => period.group?.N));
  if (groups.size > 1) {
    for (const period of periods) if (period.group?.L) period.label = `${period.label} · ${period.group.L}`;
  }
  return periods;
}

// known : périodes déjà lues dans cette session, pour changer de période en une seule requête
export async function fetchGrades(
  session: Session,
  periodId?: string,
  known?: PronotePeriod[],
): Promise<PronoteGrades> {
  const signature = { Onglet: GRADES_TAB, ...(session.user ? { listeRecherche: [session.user] } : {}) };
  const reuse = !!known?.length && known.some((item) => item.id === periodId);
  const periodData = reuse ? null : await session.call('PeriodeNotation', {}, signature);
  const periods = reuse && known ? known : parsePeriods(periodData);
  const period =
    periods.find((item) => item.id === periodId) ??
    periods.find((item) => item.current) ??
    periods[periods.length - 1] ??
    null;
  const empty = { periods, period, average: null, classAverage: null, subjects: [] };
  if (!period) return { ...empty, message: str(periodData?.message) || null };

  const group = period.group ?? session.group;
  const data = await session.call(
    'PageDernieresNotes',
    {
      periode: { N: period.period.N, G: 2, L: period.period.L },
      ...(group ? { ressource: group } : {}),
    },
    signature,
  );
  if (!data) return { ...empty, message: null };

  const subjects = new Map<string, PronoteSubject & { serverAverage: number | null }>();
  for (const service of list<Record<string, any>>(data.listeServices)) {
    const subject = unwrap<Record<string, unknown>>(service.matiere) ?? {};
    const id = str(service.N);
    if (!id) continue;
    const scale = parseNumber(service.baremeService) ?? 20;
    const fallbackScale = parseNumber(service.baremeMoyEleveParDefaut) ?? 20;
    // comme l'app officielle : moyenne de la matière, sinon celle du service
    const average = (key: string, fallback: string): number | null => {
      const own = parseNumber(subject[key]);
      if (own !== null) return (own / scale) * 20;
      const other = parseNumber(service[fallback]);
      return other !== null ? (other / fallbackScale) * 20 : null;
    };
    subjects.set(id, {
      id,
      name: str(subject.L) || str(service.L) || 'Matière',
      color: str(subject.couleur) || null,
      average: null,
      serverAverage: service.avecDetailDevoirsNonPublie ? null : average('moyenneEtudiant', 'moyEleve'),
      classAverage: average('moyenneClasse', 'moyClasse'),
      min: average('moyenneMin', 'moyMin'),
      max: average('moyenneMax', 'moyMax'),
      grades: [],
    });
  }

  for (const raw of list<Record<string, unknown>>(data.listeDevoirs)) {
    const subject = subjects.get(str(resource(raw.service)?.N));
    if (!subject) continue;
    subject.grades.push(parseGrade(raw, false));
    // rattrapage : hérite du barème et du coefficient du devoir initial
    const retake = unwrap<Record<string, unknown>>(raw.devoirRattrapage);
    if (retake && typeof retake === 'object') {
      subject.grades.push(
        parseGrade({ ...retake, bareme: raw.bareme, coefficient: raw.coefficient, estDS: raw.estDS }, true),
      );
    }
  }

  const sorted = [...subjects.values()]
    .filter((subject) => subject.grades.length > 0 || subject.serverAverage !== null)
    .map(({ serverAverage, ...subject }) => {
      subject.grades.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
      return { ...subject, average: serverAverage ?? weightedAverage(subject.grades) };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  return {
    periods,
    period,
    average: parseNumber(data.moyenneGeneraleEtudiant),
    classAverage: parseNumber(data.moyenneGeneralePromo),
    subjects: sorted,
    message: str(data.message) || null,
  };
}

export type PronoteSession = Session;
