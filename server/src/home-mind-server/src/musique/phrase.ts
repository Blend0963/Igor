/**
 * La phrase de la reconnaissance musicale : « C'est Titre, de Artiste. », prête à dire.
 *
 * Le titre et les artistes viennent d'ACRCloud (musique/acrcloud.ts), donc du dehors :
 * nettoyés comme les textes du téléphone (texteNet, site/phone-actions.ts), sans guillemets
 * ni mise en forme (c'est du style voix), bornés (titre 120 caractères, artiste 80).
 * Les mentions de version en fin de titre (remaster, edit, mix, live…) et « (feat. X) »
 * sont retirées : on dit le morceau, pas son édition.
 *
 * Le miroir côté appareils : PhraseMusique.kt (igor-android) et music.phrase() (EAR),
 * pour les métadonnées du lecteur.
 */
import { texteNet } from "../site/phone-actions.js";

/** La liste fermée des erreurs (contrat, conception du 6 décembre 2026, § 2). */
export const ERREURS_MUSIQUE = ["inconnue", "invalide", "refuse", "limite", "indisponible", "non_reglee"] as const;
export type ErreurMusique = (typeof ERREURS_MUSIQUE)[number];

/** Chaque erreur a sa phrase prête à dire. */
export const PHRASES_ERREUR: Readonly<Record<ErreurMusique, string>> = {
  inconnue: "Je ne reconnais pas cette musique.",
  invalide: "Je n'ai pas pu lire l'enregistrement.",
  refuse: "Cet appareil ne peut pas le demander.",
  limite: "J'ai assez écouté pour aujourd'hui.",
  indisponible: "Le service de reconnaissance ne répond pas.",
  non_reglee: "La reconnaissance musicale n'est pas réglée.",
};

const TITRE_MAX = 120;
const ARTISTE_MAX = 80;

/** Les mots d'une mention de version (dans une parenthèse, un crochet ou après « - »). */
const VERSION = /\b(?:\w*remaster\w*|version\w*|edit\w*|\w*mix\w*|live|mono|st[eé]r[eé]o|deluxe|bonus)\b/i;
/** « (feat. X) », « [ft. X] », « (featuring X) » : où qu'ils soient. */
const FEAT = /\s*[([]\s*(?:feat\.?|ft\.?|featuring)\s[^)\]]*[)\]]/gi;
/** Une parenthèse ou un crochet final. */
const GROUPE_FINAL = /\s*[([]([^()[\]]*)[)\]]\s*$/;
/** Un « - … » final (tiret, demi-cadratin ou cadratin entouré d'espaces). */
const TIRET_FINAL = /\s+[-–—]\s+([^-–—]*)$/;
/** Guillemets et marques de mise en forme : rien de cela ne se dit. */
const FORME = /["«»“”„‟*_`~#|<>]/g;

function net(texte: unknown): string {
  if (typeof texte !== "string") return "";
  return texteNet(texte).replace(FORME, " ").replace(/\s{2,}/g, " ").trim();
}

/** Coupe à `max` caractères (points de code, pas d'unités UTF-16). */
function borne(texte: string, max: number): string {
  const c = [...texte];
  return c.length <= max ? texte : c.slice(0, max).join("").trim();
}

/** Le titre sans ses mentions de version ; jamais vidé par le nettoyage. */
export function titreNet(brut: unknown): string {
  let t = net(brut);
  const garde = (suivant: string) => (suivant.trim() ? suivant.trim() : t);
  t = garde(t.replace(FEAT, ""));
  for (let i = 0; i < 6; i++) {
    const g = GROUPE_FINAL.exec(t);
    if (g && VERSION.test(g[1])) {
      t = garde(t.slice(0, g.index));
      continue;
    }
    const d = TIRET_FINAL.exec(t);
    if (d && VERSION.test(d[1])) {
      t = garde(t.slice(0, d.index));
      continue;
    }
    break;
  }
  return borne(t.replace(/\s{2,}/g, " ").trim(), TITRE_MAX);
}

/**
 * « C'est {titre}, de {artiste}. » ; deux artistes : « A et B » (au-delà, les deux premiers) ;
 * sans artiste : « C'est {titre}. ». Un titre vide : undefined (l'appelant répond « inconnue »).
 */
export function phraseMusique(titre: string, artistes: readonly string[]): string | undefined {
  const t = titreNet(titre);
  if (!t) return undefined;
  const a = artistesListe(artistes);
  return a.length ? `C'est ${t}, de ${a.join(" et ")}.` : `C'est ${t}.`;
}

/** Les deux premiers artistes distincts, nettoyés : « A et B » (80 caractères au plus), ou "". */
export function artistesNet(artistes: readonly string[]): string {
  return borne(artistesListe(artistes).join(" et "), ARTISTE_MAX);
}

function artistesListe(artistes: readonly string[]): string[] {
  const vus: string[] = [];
  for (const a of Array.isArray(artistes) ? artistes : []) {
    const n = borne(net(a), ARTISTE_MAX);
    if (n && !vus.includes(n)) vus.push(n);
    if (vus.length === 2) break;
  }
  return vus;
}

/** Un nom d'album nettoyé comme le titre (sans le retrait des mentions de version), 120 caractères, ou null. */
export function albumNet(brut: unknown): string | null {
  const a = borne(net(brut), TITRE_MAX);
  return a || null;
}
