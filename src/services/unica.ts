// compte unica : attributs du cas, affichés sur sa page « connexion réussie » quand aucun service n'est demandé

export const CAS_ORIGIN = 'https://login.univ-cotedazur.fr';
export const CAS_PROFILE_URL = `${CAS_ORIGIN}/login`;

export interface UnicaProfile {
  // identifiant de connexion au cas (supannAliasLogin)
  login: string;
  // numéro étudiant (uid), aussi l'identifiant de l'edt individuel
  studentId: string | null;
  name: string;
  email: string | null;
  // code du diplôme (EIIN4-151), celui de l'edt du cursus
  program: string | null;
  year: string | null;
  student: boolean;
  // fin de validité du compte, aaaa-mm-jj
  validUntil: string | null;
}

// lit les attributs de la page de succès du cas et signale une page qui refuse le service (compte hors polytech) ;
// sur la page du mot de passe, le script s'arrête avant de lire quoi que ce soit
export const CAS_PAGE_SCRIPT = `(function () {
  if (window.__unicenotes) return;
  window.__unicenotes = true;
  if (document.querySelector('input[type=password]')) return;
  function post(message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  var form = !!document.querySelector('input[type=text], input[type=email], input[type=number], input[type=tel]');
  var text = (document.body && document.body.innerText) || '';
  post({ type: 'cas-page', url: location.href, denied: !form && /autoris|refus|interdit|denied/i.test(text) });
  var rows = [];
  document.querySelectorAll('tr').forEach(function (row) {
    var cells = row.querySelectorAll('td');
    if (cells.length >= 2) rows.push([cells[0].innerText.trim(), cells[1].innerText.trim()]);
  });
  post({ type: 'cas-profile', url: location.href, rows: rows });
})();
true;`;

const STUDENT_ID = /^\d{5,12}$/;

// "[a, b]" : valeurs multiples d'un attribut
function values(raw: string): string[] {
  return raw
    .replace(/^\[|\]$/g, '')
    .split(', ')
    .map((value) => value.trim())
    .filter(Boolean);
}

export function parseCasProfile(rows: unknown): UnicaProfile | null {
  if (!Array.isArray(rows)) return null;
  const attributes = new Map<string, string[]>();
  for (const row of rows) {
    if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string') {
      attributes.set(row[0].toLowerCase(), values(row[1]));
    }
  }
  const first = (name: string) => attributes.get(name.toLowerCase())?.[0] ?? null;

  const login = first('supannAliasLogin') ?? first('uid');
  if (!login) return null;
  // "{COMPTE}A:SupannActif:20260731:20280619" : la dernière date est la fin de validité
  const end = /:(\d{4})(\d{2})(\d{2})$/.exec(first('supannRessourceEtatDate') ?? '');
  const affiliations = attributes.get('edupersonaffiliation') ?? [];
  const studentId = [first('uid'), first('supannEtuId')].find((id) => id !== null && STUDENT_ID.test(id)) ?? null;

  return {
    login,
    studentId,
    name: first('displayName') ?? first('cn') ?? login,
    email: first('mail'),
    program: first('diplomep'),
    year: first('supannEtuAnneeInscription'),
    student: first('eduPersonPrimaryAffiliation') === 'student' || affiliations.includes('student'),
    validUntil: end ? `${end[1]}-${end[2]}-${end[3]}` : null,
  };
}
