/**
 * Commander le mur (L7) : la règle de niveau 1 (sans modèle, pure) des phrases simples « … sur le mur ».
 *
 *   « ouvre la calculatrice sur le mur », « affiche la météo sur le mur », « montre l'agenda au mur »
 *   « éteins l'écran du mur », « rallume le mur », « mets le mur en veille », « vide le mur »
 *
 * Elle sert la voix de la maison avant le modèle (site/mur/pieces-voix.ts `extrasVoix`) : avec un modèle local
 * réglé, la voix n'a ni pièces ni outils, et c'est le seul chemin. Elle ne rend que la commande ; l'exécution et
 * ses conditions (le propriétaire, chez lui, la clé dans son réceptacle) sont celles de l'outil `mur_afficher`
 * (site/mur/commande-distante.ts).
 *
 * Resserrée comme `reconnaitrePassages` : une tournure de demande en tête (liste blanche), une cible de la liste
 * blanche, « sur le mur » / « au mur » obligatoire, et la phrase s'arrête là ; ni négation, ni « et » (deux demandes
 * à la fois vont au modèle), ni question (« est-ce que… »).
 */
import type { OngletMur } from "./schema.js";

/** Ce que le mur peut recevoir d'ailleurs (l'outil `mur_afficher`, la règle de niveau 1). */
export type CommandeMur =
  | { quoi: "onglet"; onglet: OngletMur }
  | { quoi: "piece"; type: string; ref?: Record<string, unknown> }
  | { quoi: "vider" }
  | { quoi: "eteindre_ecran" }
  | { quoi: "rallumer_ecran" };

/** Minuscules sans accents, apostrophes droites, espaces simples. */
function plier(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
}

const APPEL = /^(?:(?:bonjour|bonsoir|salut|hey|dis|ok)[\s,]+)?igor\s*,?\s+/;
/** La négation ou le « et » d'une seconde demande, n'importe où : jamais une commande de niveau 1. */
const REFUS = /(?:^|\s)(?:ne|n'\S*|pas|plus|jamais|sans|et|est-ce|qu'est-ce)(?=\s|$)/;
const FIN = "(?: (?:s'il (?:te|vous) plait|stp|svp|merci|maintenant|tout de suite))*";
const MUR = "(?:sur (?:le|ce) mur|au mur|sur l'ecran du mur)";

const VERBE = "(?:ouvre|ouvrez|affiche|affichez|montre|montrez|mets|mettez|lance|lancez)(?:-moi|-nous| moi)?";
const POLI = "(?:(?:peux|pouvez)-(?:tu|vous)|tu peux|vous pouvez) (?:me |nous )?(?:ouvrir|afficher|montrer|mettre|lancer)";
const DET = "(?:une |un |la |le |l'|les |mes |ma |mon )?";
/** « l'onglet Santé », « la page des notes » : le cadre est retiré de la cible. */
const CADRE = /^(?:onglet|ecran|page|fenetre|application) (?:de la |du |des |de l'|de |d')?/;

/** Les cibles admises (liste blanche), dans l'ordre d'essai. */
const CIBLES: ReadonlyArray<[RegExp, CommandeMur]> = [
  [/^(?:calculatrice|calculette)$/, { quoi: "piece", type: "calculatrice" }],
  [/^(?:prochains? )?(?:passages|departs|horaires(?: des transports)?)$/, { quoi: "piece", type: "passages", ref: { arret: "habituel" } }],
  [/^(?:schema(?: du reseau)?|plan du reseau|reseau)$/, { quoi: "piece", type: "schema", ref: { source: "homelab.schema" } }],
  [/^machines$/, { quoi: "piece", type: "mosaique", ref: { source: "homelab.machines" } }],
  [/^(?:maison)$/, { quoi: "onglet", onglet: "maison" }],
  [/^(?:homelab|home lab|home-lab)$/, { quoi: "onglet", onglet: "homelab" }],
  [/^(?:explorer|carte)$/, { quoi: "onglet", onglet: "explorer" }],
  [/^musique$/, { quoi: "onglet", onglet: "musique" }],
  [/^meteo$/, { quoi: "onglet", onglet: "meteo" }],
  [/^(?:agenda|calendrier)$/, { quoi: "onglet", onglet: "agenda" }],
  [/^notes$/, { quoi: "onglet", onglet: "notes" }],
  [/^rappels$/, { quoi: "onglet", onglet: "rappels" }],
  [/^(?:fils|conversations)$/, { quoi: "onglet", onglet: "fils" }],
  [/^memoire$/, { quoi: "onglet", onglet: "memoire" }],
  [/^sante$/, { quoi: "onglet", onglet: "sante" }],
  [/^sport$/, { quoi: "onglet", onglet: "sport" }],
  [/^(?:couts|depenses)$/, { quoi: "onglet", onglet: "couts" }],
  [/^reglages$/, { quoi: "onglet", onglet: "reglages" }],
  [/^pages$/, { quoi: "onglet", onglet: "pages" }],
];

const OUVRIR = new RegExp(`^(?:${VERBE}|${POLI}) ${DET}([a-z' -]{2,40}?) ${MUR}${FIN}$`);
const ETEINDRE = new RegExp(`^(?:(?:eteins|eteignez|coupe|coupez) (?:l'ecran du mur|le mur)|(?:mets|mettez) (?:le mur|l'ecran du mur) en veille)${FIN}$`);
const RALLUMER = new RegExp(`^(?:rallume|rallumez|allume|allumez|reveille|reveillez) (?:l'ecran du mur|le mur)${FIN}$`);
const VIDER = new RegExp(`^(?:(?:vide|videz|nettoie|nettoyez) (?:le mur|l'ecran du mur)|(?:ferme|fermez) tout ${MUR})${FIN}$`);

export function reconnaitreCommandeMur(question: string): CommandeMur | undefined {
  if (typeof question !== "string") return undefined;
  const brut = question.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!brut || brut.length > 160) return undefined;
  let p = plier(brut);
  const appel = APPEL.exec(p);
  if (appel) p = p.slice(appel[0].length);
  p = p.replace(/[\s.!?]+$/, "").replace(/\s*,\s*/g, " ").trim();
  if (REFUS.test(p)) return undefined;
  if (ETEINDRE.test(p)) return { quoi: "eteindre_ecran" };
  if (RALLUMER.test(p)) return { quoi: "rallumer_ecran" };
  if (VIDER.test(p)) return { quoi: "vider" };
  const m = OUVRIR.exec(p);
  if (!m) return undefined;
  const cible = m[1].trim().replace(CADRE, "");
  for (const [re, c] of CIBLES) if (re.test(cible)) return structuredClone(c);
  return undefined;
}
