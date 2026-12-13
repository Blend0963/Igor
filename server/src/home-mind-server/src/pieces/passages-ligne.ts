/**
 * La règle de niveau 1 (sans modèle, pure) des passages d'une ligne : « les prochains arrêts de la ligne J »,
 * « mets-moi la ligne J », « les passages du 91 ». Elle ne rend que la ligne demandée ; le réglage lui-même est
 * celui de l'outil `regler_passages_mur` (site/mur/passages.ts, `reglerPassagesMur`). Elle sert la voix et la
 * demande écrite du mur (site/toile-routes.ts), quand un modèle local est réglé et que la voix n'a donc pas d'outil.
 *
 * Resserrée sur le modèle de `reconnaitreTrajet` : aucune commande de la maison avant la tournure, la ligne doit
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
const NOM = "(?:prochain(?:e)?s? )?(?:passages?|arrets?|trains?|bus|departs?|horaires?|metros?|trams?|tramways?|cars?)";
const MOTS = "(?:[a-z0-9'-]+ ){0,10}?";
const FIN = "(?: (?:s'il (?:te|vous) plait|stp|svp|merci|sur le mur|sur l'ecran|a l'ecran|ici|maintenant))*";
const A = new RegExp(`^${MOTS}${NOM} (?:(?:de|du|des|sur|pour) )?(?:(?:la|l') ?)?ligne ${ID}${FIN}$`);
const B = new RegExp(`^${MOTS}(?:mets|met|mettes|affiche|affiches|montre|montres|donne|donnes)(?:-moi| moi|-nous)? (?:la )?ligne ${ID}${FIN}$`);
const C = new RegExp(`^${MOTS}${NOM} (?:du|de la|des|de l') ?(\\d{1,3}[a-z]?|[a-z]{1,2}\\d{1,3}[a-z]?)${FIN}$`);

export function reconnaitrePassages(question: string): DemandePassages | undefined {
  if (typeof question !== "string") return undefined;
  const brut = question.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!brut || brut.length > 160) return undefined;
  let p = plier(brut);
  const appel = APPEL.exec(p);
  if (appel) p = p.slice(appel[0].length);
  p = p.replace(/[\s.!?]+$/, "");
  if (COMMANDE.test(p)) return undefined;
  const m = A.exec(p) ?? B.exec(p) ?? C.exec(p);
  const id = m?.[1];
  return id ? { ligne: id.toUpperCase() } : undefined;
}
