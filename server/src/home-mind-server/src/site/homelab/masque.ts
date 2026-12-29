/**
 * Masque les secrets d'un texte avant qu'il parte vers le modèle. Un masque ne voit pas tout : c'est un second filet, le
 * PC a déjà masqué de son côté et montré le texte (bureau/igor_poste/masque.py ; mêmes cas dans cas-secrets.json).
 * Il masque trop plutôt que pas assez.
 */
export const MASQUE = "••••";

const CLE = "(?:[\\w.-]{0,80}(?:pass(?:word|wd|phrase)?|passe|mdp|secret|token|jeton|credential|psk|cookie|webhook|signature|session[_-]?id)[\\w.-]{0,80}|(?:[\\w.-]{0,80}[_.-])?(?:pwd|pw|key|cle)|[\\w.-]{0,80}(?:api|auth|private|access|client|shared|encryption|signing|license)[_-]?key[\\w.-]{0,40})";
const DEBUT = "(?<![\\w.-])";
const r = (s: string, f = "gi"): RegExp => new RegExp(s, f);
const REGLES: [RegExp, string][] = [
  [/-----BEGIN [A-Z0-9 ]*(?:PRIVATE KEY|CERTIFICATE|MESSAGE)[A-Z0-9 ]*-----[\s\S]*?(?:-----END [A-Z0-9 ]*-----|$(?![\s\S]))/g, MASQUE],
  // La fin d'une clé dont le début a été coupé.
  [/(?:^[A-Za-z0-9+/=]{40,}[ \t]*\r?\n)+[A-Za-z0-9+/=]*[ \t]*\r?\n?-----END [A-Z0-9 ]*-----/gm, MASQUE],
  [/(\b[a-z][a-z0-9+.-]{0,30}:\/\/)[^\s/@]*@/gi, `$1${MASQUE}@`],
  [/((?:proxy-)?authorization["']?\s*[:=]\s*)[^\r\n]+/gi, `$1${MASQUE}`],
  [/((?:set-)?cookie["']?\s*:\s*)[^\r\n]+/gi, `$1${MASQUE}`],
  [/(\b(?:bearer|basic)\s+)[A-Za-z0-9._~+/=-]{8,}/gi, `$1${MASQUE}`],
  [r(`(<(${CLE})[^>\\n]{0,200}>)[^<]+(?=</)`), `$1${MASQUE}`],
  // clé: valeur entre guillemets, puis jusqu'à la fin de la ligne après « : », puis un mot après « = ».
  [r(`(${DEBUT}["']?${CLE}["']?[ \\t]*(?::=|=>|[:=])[ \\t]*)("(?:[^"\\\\\\n]|\\\\.)*"|'[^'\\n]*')`), `$1${MASQUE}`],
  [r(`(${DEBUT}["']?${CLE}["']?[ \\t]*:[ \\t]+(?:[|>][-+]?[ \\t]*\\n[ \\t]+)?)(?!${MASQUE})[^\\r\\n]+`), `$1${MASQUE}`],
  [r(`(${DEBUT}["']?${CLE}["']?[ \\t]*(?::=|=>|[:=])[ \\t]*)(?!${MASQUE})[^\\s&;,]+`), `$1${MASQUE}`],
  [r(`(--?${CLE}[ \\t]+)(?!-)("[^"\\n]*"|'[^'\\n]*'|\\S+)`), `$1${MASQUE}`],
  [/((?:^|\s)(?:-u|--user)[ \t]+["']?[^\s:"']{1,80}:)[^\s"']+/g, `$1${MASQUE}`],
  [/(\bsshpass[ \t]+-p[ \t]*)("[^"\n]*"|'[^'\n]*'|\S+)/g, `$1${MASQUE}`],
  [/(\b(?:mysql|mysqldump|mariadb)\b[^\n]{0,200}?[ \t]-p)(?=\S)[^\s]+/g, `$1${MASQUE}`],
  [/(\/api\/webhook\/)[\w-]+/g, `$1${MASQUE}`],
  [/\beyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)?/g, MASQUE],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|sk-[\w-]{16,}|xox[abpr]-[A-Za-z0-9-]{10,}|AKIA[A-Z0-9]{16}|AIza[\w-]{30,}|[ps]k\.eyJ[\w.-]+)/g, MASQUE],
  [/\$(?:argon2\w*|2[aby]|5|6|y|pbkdf2[\w-]*)\$[\w./$=,+-]{10,}/g, MASQUE],
  // Une clé de WireGuard, puis une longue suite qui mêle chiffres, minuscules et majuscules, puis de l'hexadécimal.
  [/(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{43}=(?![A-Za-z0-9+/=])/g, MASQUE],
  [/(?<![\w+/=-])(?=[\w+-]{0,200}[0-9])(?=[\w+-]{0,200}[a-z])(?=[\w+-]{0,200}[A-Z])[\w+-]{32,}={0,2}(?![\w+/=-])/g, MASQUE],
  [/(?<![A-Fa-f0-9:])[A-Fa-f0-9]{32,}(?![A-Fa-f0-9])/g, MASQUE],
];

export function masquer(texte: string): string {
  return REGLES.reduce((t, [motif, par]) => t.replace(motif, par), texte);
}
