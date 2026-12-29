import { fetch as expoFetch } from 'expo/fetch';

import { fromBase64, hmac, readP256PrivateKey, sha1, signP256, toBase64, toHex, utf8Encode } from '@/src/utils/crypto';

// api de l'app izly (crous), d'après ezly (literateink) et l'intégration de papillon

export interface IzlySession {
  // identifiant interne (uid), envoyé dans l'en-tête userId
  identifier: string;
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  nsse: string;
  seed: string;
  // compteur des codes à usage unique, à enregistrer après chaque code
  counter: number;
  userPublicId: string;
  qrCodePrivateKey: string;
  // code secret à 6 chiffres, renvoyé à chaque reconnexion
  password: string;
  login: string;
  firstName: string;
  lastName: string;
}

export interface IzlyBalance {
  // euros
  value: number;
  cash: number;
  // ms, date de mise à jour côté izly
  updatedAt: number | null;
}

export type IzlyOperationKind = 'payment' | 'topup' | 'transfer';

export interface IzlyOperation {
  id: string;
  kind: IzlyOperationKind;
  // euros, négatif pour une dépense
  amount: number;
  date: number;
  message: string;
}

export class IzlyError extends Error {
  // la session n'est plus valable : il faut se reconnecter
  readonly expired: boolean;
  // panne passagère (réseau, serveur) : on pourra réessayer sans risque
  readonly transient: boolean;
  // code d'erreur renvoyé par izly
  readonly code: number | null;

  constructor(message: string, expired = false, transient = false, code: number | null = null) {
    super(message);
    this.name = 'IzlyError';
    this.expired = expired;
    this.transient = transient;
    this.code = code;
  }
}

const VERSION = '7.0';
const CLIENT_TYPE = 'PART';
const SOAP_URL = 'https://soap.izly.fr/Service.asmx';
const REST_URL = 'https://rest.izly.fr/Service/PublicService.svc/rest/';
const SOAP_AGENT = 'ksoap2-android/2.6.0+';

const SOAP_HEADERS = {
  clientVersion: VERSION,
  'Content-Type': 'text/xml;charset=utf-8',
  smoneyClientType: CLIENT_TYPE,
  SOAPAction: 'Service/Logon',
  'User-Agent': SOAP_AGENT,
};

function restHeaders(session: IzlySession, version = '2.0', withSession = true): Record<string, string> {
  return {
    Authorization: `Bearer ${session.accessToken}`,
    channel: 'AIZ',
    clientVersion: VERSION,
    format: 'T',
    language: 'fr',
    model: 'A',
    ...(withSession ? { sessionId: session.sessionId } : {}),
    smoneyClientType: CLIENT_TYPE,
    userId: session.identifier,
    version,
  };
}

// xml

type XmlNode = { [name: string]: XmlNode | string };

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

// éléments seuls (izly n'utilise pas d'attributs), premier élément gardé si un nom se répète
function parseXml(xml: string): XmlNode {
  const root: XmlNode = {};
  const stack: { name: string; node: XmlNode; text: string }[] = [{ name: '', node: root, text: '' }];
  const tokens = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)[^>]*?(\/?)>|([^<]+)/g;
  for (let match = tokens.exec(xml); match; match = tokens.exec(xml)) {
    const [, closing, name, selfClosing, text] = match;
    const top = stack[stack.length - 1];
    if (text !== undefined) top.text += text;
    else if (!name) continue;
    else if (selfClosing) {
      if (!(name in top.node)) top.node[name] = '';
    } else if (!closing) stack.push({ name, node: {}, text: '' });
    else if (stack.length > 1) {
      stack.pop();
      const parent = stack[stack.length - 1];
      if (!(top.name in parent.node)) {
        parent.node[top.name] = Object.keys(top.node).length ? top.node : decodeEntities(top.text.trim());
      }
    }
  }
  return root;
}

const child = (node: XmlNode | string | undefined, name: string): XmlNode | string | undefined =>
  typeof node === 'object' ? node[name] : undefined;
const text = (node: XmlNode | string | undefined, name: string): string => {
  const value = child(node, name);
  return typeof value === 'string' ? value : '';
};

function soapProperty(name: string, value: string): string {
  const escaped = value
    .replace(/[^.<>a-z0-9\s]/gi, (char) => `&#${char.charCodeAt(0)};`)
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<${name} i:type="d:string">${escaped}</${name}>`;
}

async function soapLogon(properties: string): Promise<XmlNode> {
  const body =
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<v:Envelope xmlns:i="http://www.w3.org/2001/XMLSchema-instance" xmlns:d="http://www.w3.org/2001/XMLSchema" xmlns:c="http://schemas.xmlsoap.org/soap/encoding/" xmlns:v="http://schemas.xmlsoap.org/soap/envelope/">' +
    `<v:Header/><v:Body><Logon xmlns="Service" id="o0" c:root="1">${properties}</Logon></v:Body></v:Envelope>`;
  let response: Response;
  try {
    response = await fetch(SOAP_URL, { method: 'POST', headers: SOAP_HEADERS, body });
  } catch {
    throw new IzlyError('Izly ne répond pas, vérifie ta connexion.', false, true);
  }
  const content = await response.text();
  const result = /<LogonResult>([\s\S]*?)<\/LogonResult>/.exec(content)?.[1];
  if (!result) throw new IzlyError(`Réponse inattendue d'Izly (${response.status}).`);
  // le résultat est un document xml échappé dans la réponse soap
  const parsed = parseXml(decodeEntities(result));
  const error = child(parsed, 'E');
  if (error !== undefined) {
    throw new IzlyError(text(error, 'Msg') || `Connexion refusée par Izly (${text(error, 'Code') || '?'}).`);
  }
  return parsed;
}

const COMMON_PROPERTIES = [
  soapProperty('version', VERSION),
  soapProperty('channel', 'AIZ'),
  soapProperty('format', 'T'),
  soapProperty('model', 'A'),
  soapProperty('language', 'fr'),
].join('');

// première étape : izly envoie un lien d'activation par sms ou e-mail
export async function izlyLogin(login: string, password: string): Promise<void> {
  const result = await soapLogon(
    COMMON_PROPERTIES +
      soapProperty('user', login) +
      soapProperty('password', password) +
      soapProperty('smoneyClientType', CLIENT_TYPE) +
      soapProperty('rooted', '0'),
  );
  if (!text(child(result, 'UserData'), 'UID')) throw new IzlyError("Izly n'a pas envoyé de lien d'activation.");
}

// premier lien d'un texte collé (sms entier ou lien seul)
export function findIzlyLink(input: string): string | null {
  return /(?:izly:\/\/|https?:\/\/)[^\s"'<>]+/i.exec(input)?.[0] ?? null;
}

// le lien du sms redirige vers izly://…/{utilisateur}/{code d'activation}
async function resolveActivationUrl(input: string): Promise<string> {
  let url = findIzlyLink(input);
  if (!url) throw new IzlyError("Aucun lien trouvé : colle le lien reçu d'Izly.");
  for (let hop = 0; hop < 5 && /^https?:/i.test(url); hop++) {
    try {
      const response = await expoFetch(url, { redirect: 'manual' });
      const location = response.headers.get('location');
      if (!location) break;
      url = /^[a-z][a-z0-9+.-]*:/i.test(location) ? location : new URL(location, url).href;
    } catch {
      break;
    }
  }
  return url;
}

function parseBalance(up: XmlNode | Record<string, unknown> | string | undefined): IzlyBalance {
  const field = (name: string) => {
    const value = typeof up === 'object' ? up[name] : undefined;
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  };
  // lud : jj-mm-aaaa hh:mm:ss, heure de paris
  const lud = /^(\d{2})[-/](\d{2})[-/](\d{4})\s+(\d{2}):(\d{2}):?(\d{2})?/.exec(field('LUD'));
  const updatedAt = lud ? new Date(+lud[3], +lud[2] - 1, +lud[1], +lud[4], +lud[5], +(lud[6] ?? 0)).getTime() : null;
  return {
    value: parseFloat(field('BAL').replace(',', '.')) || 0,
    cash: parseFloat(field('CASHBAL').replace(',', '.')) || 0,
    updatedAt,
  };
}

// seconde étape : le lien d'activation donne une session
export async function izlyActivate(
  input: string,
  login: string,
  password: string,
): Promise<{ session: IzlySession; balance: IzlyBalance }> {
  const url = await resolveActivationUrl(input);
  const segments = url.split(/[?#]/)[0].split('/').filter(Boolean);
  const code = segments.pop();
  const user = segments.pop();
  if (!code || !user || segments.length < 1) throw new IzlyError("Ce lien n'est pas un lien d'activation Izly.");

  const result = await soapLogon(
    COMMON_PROPERTIES +
      soapProperty('user', decodeURIComponent(user)) +
      '<password i:null="true" />' +
      soapProperty('smoneyClientType', CLIENT_TYPE) +
      soapProperty('rooted', '0') +
      soapProperty('actCode', decodeURIComponent(code)),
  );
  const logon = child(result, 'Logon');
  const oauth = child(logon, 'OAUTH');
  const session: IzlySession = {
    identifier: text(logon, 'UID'),
    accessToken: text(oauth, 'ACCESS_TOKEN'),
    refreshToken: text(oauth, 'REFRESH_TOKEN'),
    sessionId: text(logon, 'SID'),
    nsse: text(logon, 'NSSE'),
    seed: text(logon, 'SEED'),
    counter: 0,
    userPublicId: text(logon, 'USER_PUBLIC_ID'),
    qrCodePrivateKey: text(logon, 'QR_CODE_PRIVATE_KEY'),
    password,
    login,
    firstName: text(logon, 'FNAME'),
    lastName: text(logon, 'LNAME'),
  };
  if (!session.identifier || !session.accessToken || !session.seed || !session.qrCodePrivateKey) {
    throw new IzlyError('Lien expiré ou déjà utilisé : reconnecte-toi pour en recevoir un nouveau.');
  }
  return { session, balance: parseBalance(child(logon, 'UP')) };
}

// code à usage unique : hmac-sha1 du compteur sur 8 octets, clé = graine
function otp(session: IzlySession): string {
  const bytes = new Array<number>(8).fill(0);
  let counter = session.counter;
  for (let i = 7; i >= 0; i--) {
    bytes[i] = counter & 255;
    counter >>= 8;
  }
  return toBase64(hmac(sha1, fromBase64(session.seed), utf8Encode(String.fromCharCode(...bytes))), true);
}

async function rest(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(REST_URL + url, init);
  } catch {
    throw new IzlyError('Izly ne répond pas, vérifie ta connexion.', false, true);
  }
  let json: Record<string, unknown>;
  try {
    json = await response.json();
  } catch {
    throw new IzlyError(`Réponse inattendue d'Izly (${response.status}).`, false, response.status >= 500);
  }
  const code = typeof json.Code === 'number' ? json.Code : null;
  if ((code !== null && code !== 0) || 'ErrorMessage' in json) {
    // 140, 570 : session à renouveler ; 571 : une autre app s'est connectée au compte
    if (code === 571) throw new IzlyError('Ton compte Izly a été connecté sur un autre appareil.', true, false, code);
    if (code === 140 || code === 570) throw new IzlyError('Session Izly expirée.', true, false, code);
    throw new IzlyError(`${String(json.ErrorMessage ?? 'Erreur Izly')} (${code ?? '?'})`, false, false, code);
  }
  return json;
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

// nouvelle session à partir du code secret et d'un code à usage unique, qui consomme session.counter
// tout refus compte comme une déconnexion : réessayer fait envoyer un sms de validation par izly
export async function izlyRefresh(session: IzlySession): Promise<IzlySession> {
  const json = await rest('LogonLight', {
    method: 'POST',
    headers: {
      ...restHeaders(session, '2.0', false),
      'Content-Type': 'application/x-www-form-urlencoded',
      passOTP: session.password + otp(session),
      password: session.password,
    },
  }).catch((error) => {
    if (!(error instanceof IzlyError) || error.transient || error.expired) throw error;
    console.warn('[izly] LogonLight refusé', error.message);
    throw new IzlyError('Izly a fermé la session, reconnecte-toi.', true);
  });
  const result = object(object(json.LogonLightResult).Result);
  const tokens = object(result.Tokens);
  return {
    ...session,
    counter: session.counter + 1,
    sessionId: String(result.SessionId ?? session.sessionId),
    nsse: typeof result.NSSE === 'string' && result.NSSE ? result.NSSE : session.nsse,
    accessToken: typeof tokens.AccessToken === 'string' ? tokens.AccessToken : session.accessToken,
    refreshToken: typeof tokens.RefreshToken === 'string' ? tokens.RefreshToken : session.refreshToken,
  };
}

export async function izlyBalance(session: IzlySession): Promise<IzlyBalance> {
  const json = await rest('IsSessionValid', {
    method: 'POST',
    headers: { ...restHeaders(session, '1.0'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: session.sessionId }),
  });
  return parseBalance(object(object(json.IsSessionValidResult).UP));
}

const GROUPS: Record<IzlyOperationKind, number> = { topup: 0, transfer: 1, payment: 2 };

// /Date(1733312345000+0100)/
function parseDotNetDate(value: unknown): number {
  const ms = /\/Date\((-?\d+)/.exec(String(value))?.[1];
  return ms ? Number(ms) : 0;
}

async function izlyOperationsOf(session: IzlySession, kind: IzlyOperationKind, top: number): Promise<IzlyOperation[]> {
  const json = await rest(`GetHomePageOperations?transactionGroup=${GROUPS[kind]}&top=${top}`, {
    headers: restHeaders(session),
  });
  const result = object(json.GetHomePageOperationsResult).Result;
  return (Array.isArray(result) ? result : []).map((raw) => {
    const item = object(raw);
    const amount = Math.abs(Number(item.Amount) || 0);
    return {
      id: `${kind}-${String(item.Id)}`,
      kind,
      amount: item.IsCredit ? amount : -amount,
      date: parseDotNetDate(item.Date),
      message: typeof item.Message === 'string' ? item.Message.trim() : '',
    };
  });
}

// paiements, rechargements et virements, du plus récent au plus ancien
export async function izlyOperations(session: IzlySession, top = 15): Promise<IzlyOperation[]> {
  const groups = await Promise.all(
    (Object.keys(GROUPS) as IzlyOperationKind[]).map((kind) => izlyOperationsOf(session, kind, top)),
  );
  return groups.flat().sort((a, b) => b.date - a.date);
}

const pad = (n: number) => String(n).padStart(2, '0');

// qr code de paiement, signé sur l'appareil : fonctionne hors ligne, consomme session.counter
export function izlyQrCode(session: IzlySession, now = new Date()): string {
  const stamp =
    `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())} ` +
    `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
  const head = `AIZ;${session.userPublicId};${stamp};3`;
  const mac = toHex(hmac(sha1, utf8Encode(otp(session)), utf8Encode(`${head}+${session.nsse}`)));
  const body = `${head};${mac};`;
  return body + toBase64(signP256(utf8Encode(body), readP256PrivateKey(session.qrCodePrivateKey)));
}
