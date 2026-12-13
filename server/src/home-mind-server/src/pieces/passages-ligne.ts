/**
 * La règle de niveau 1 (sans modèle, pure) des passages d'une ligne : « les prochains arrêts de la ligne J »,
 * « mets-moi la ligne J », « les passages du 91 ». Elle ne rend que la ligne demandée ; le réglage lui-même est
 * celui de l'outil `regler_passages_mur` (site/mur/passages.ts, `reglerPassagesMur`). Elle sert la voix et la
 * demande écrite du mur (site/toile-routes.ts), quand un modèle local est réglé et que la voix n'a donc pas d'outil.
 *
 * Resserrée sur le modèle de `reconnaitreTrajet` : une tournure de demande en tête (liste blanche : mets-moi, affiche,
 * montre-moi, je veux, quels sont…), ni négation ni retrait (ne, plus, arrête, enlève…), la ligne doit
 * ressembler à une ligne (une lettre, un numéro, une lettre et un numéro : « de » n'en est pas une), et la phrase
 * s'arrête là (une constatation comme « les trains de la ligne J sont en retard » n'est pas une demande).
 */

export interface DemandePassages {
  ligne: string;
}

/** Minuscules sans accents, longueur conservée. */
function plier(s: string): string {
  let o = "";
  for (const c of s) {
    const x = c.normalize("NFD")[0] ?? c;
    o += x === "’" || x === "`" ? "'" : x.toLowerCase();
  }
  return o;
}

const COMMANDE = /\b(?:allume|allumer|eteins|eteindre|ouvre|ouvrir|ferme|fermer|lumieres?|lampes?|baisse|monte|active|desactive|lance|joue|coupe|volets?|chauffage|prises?|musique|alarme)\b/;
const APPEL = /^(?:(?:bonjour|bonsoir|salut|coucou|hey|dis|ok)[\s,]+)?igor\s*,?\s+|^(?:bonjour|bonsoir|salut|coucou|hey)\s*,\s*/;
/** Une ligne : « J », « 91 », « 12b », « t3a » ; jamais un mot. */
const ID = "([a-z]|\\d{1,3}[a-z]?|[a-z]{1,2}\\d{1,3}[a-z]?)";
/** Le retrait ou la négation, n'importe où dans la phrase : ce n'est pas une demande d'affichage. */
const NEGATION = /(?:^|[\s'-])(?:ne|n|pas|plus|jamais|arrete\w*|enleve\w*|retire\w*|supprime\w*|efface\w*|cache\w*|remets?|remettez)(?=[\s']|$)/;
/** Les tournures de demande admises en tête (liste blanche) : « mets-moi », « je veux », « quels sont »… */
const VERBE = "(?:mets|met|mettez|affiche|affichez|montre|montrez|donne|donnez|regle|reglez)(?:-moi|-nous| moi)? ";
const POLI = "(?:(?:peux|pouvez)-(?:tu|vous) |tu peux |vous pouvez )(?:me |nous )?(?:mettre|afficher|montrer|donner|regler) ";
const VOULOIR = "(?:je veux|je voudrais|j'aimerais|je souhaite)(?: que (?:tu|vous) (?:me |nous )?(?:mettes|mettiez|affiches|affichiez|montres|montriez|donnes|donniez|regles|regliez))? ";
const QUELS = "(?:quels|quelles) sont ";
const TOURNURE = `(?:${VERBE}|${POLI}|${VOULOIR}|${QUELS})`;
const DET = "(?:(?:tous |toutes )?(?:les|des) |le |la |l')?";
const NOM = "(?:prochain(?:e)?s? )?(?:passages?|arrets?|trains?|bus|departs?|horaires?|metros?|trams?|tramways?|cars?)";
const FIN = "(?: (?:s'il (?:te|vous) plait|stp|svp|merci|sur le mur|sur l'ecran|a l'ecran|ici|maintenant))*";
const A = new RegExp(`^${TOURNURE}?${DET}${NOM} (?:(?:de|du|des|sur|pour) )?(?:(?:la|l') ?)?ligne ${ID}${FIN}$`);
const B = new RegExp(`^${TOURNURE}(?:la )?ligne ${ID}${FIN}$`);
const C = new RegExp(`^${TOURNURE}?(?:tous )?les ${NOM} (?:du|de la|des|de l') ?(\\d{1,3}[a-z]?|[a-z]{1,2}\\d{1,3}[a-z]?)${FIN}$`);

export function reconnaitrePassages(question: string): DemandePassages | undefined {
  if (typeof question !== "string") return undefined;
  const brut = question.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!brut || brut.length > 160) return undefined;
  let p = plier(brut);
  const appel = APPEL.exec(p);
  if (appel) p = p.slice(appel[0].length);
  p = p.replace(/[\s.!?]+$/, "");
  if (COMMANDE.test(p) || NEGATION.test(p)) return undefined;
  const m = A.exec(p) ?? B.exec(p) ?? C.exec(p);
  const id = m?.[1];
  return id ? { ligne: id.toUpperCase() } : undefined;
}
