/**
 * Le lieu touché : quelques mots d'Igor sur un lieu de la carte, SEULEMENT s'il a
 * un fait notable à dire (il ferme bientôt, un départ, le prix du carburant, la pluie…).
 *
 * Comme la phrase d'Igor (llm/phrase.ts) : un appel au modèle sans outil, sans
 * conversation, rien de gardé. En plus, c'est le site qui calcule les faits notables
 * (en parallèle, 1,5 s au plus par source) : aucun fait, pas d'appel au modèle et
 * `{ok: true, text: ""}` ; le modèle peut aussi répondre RIEN (texte vide). Les faits
 * sûrs et le texte du web (non fiable) vont dans deux blocs délimités.
 * Vie privée : distance arrondie, pas de coordonnées, pas de nom de personne ; un
 * appareil partagé n'a ni mémoire ni agenda ; l'autoradio a 120 caractères.
 *
 * SOCLE (lot S0) : les signatures seules. Le corps de ce fichier appartient au lot S3
 * (avec site/app-lieu.ts et leurs essais). index.ts appelle déjà
 * `createPhraseLieu(lieuDeps(contexte))` et donne le résultat aux deux portes.
 */
import type { OneShot } from "./one-shot.js";
import type { PhraseQuota } from "./phrase.js";
import type { SiteContexte } from "../site/contexte.js";

/** Le corps de la requête : des faits structurés, jamais une consigne. Forme provisoire : le lot S3 la précise. */
export interface LieuFaits {
  id: string;
  nom: string;
  sous_classe?: string;
  lat: number;
  lon: number;
  distance_m?: number;
  mode?: string;
  /** Les étiquettes du lieu (OSM), textes courts. */
  tags?: Record<string, string>;
  fsq?: { note?: number; prix?: number; ouvert?: boolean };
  /** Un extrait du web : non fiable, dans son propre bloc délimité. */
  web?: string;
}

/** Qui demande : la porte le dit, jamais le corps de la requête. */
export interface LieuDemandeur {
  /** La clé du quota et du cache : `device:<id>` ou `user:<nom>`. */
  cle: string;
  /** La personne dont la mémoire et l'agenda peuvent servir ; absente pour un appareil partagé. */
  personne?: string;
  /** Un appareil partagé (tablette, mur) : ni mémoire ni agenda. */
  partage: boolean;
  /** L'autoradio : 120 caractères au plus. */
  court: boolean;
}

export type LieuResult = { ok: true; text: string } | { ok: false; error: string };

/** Les sources de faits notables (liste fermée). */
export const LIEU_SOURCES = ["horaires", "departs", "carburant", "pluie", "trajet", "gouts", "courses", "agenda"] as const;
export type LieuSource = (typeof LIEU_SOURCES)[number];
/** Une source : un fait en une ligne, ou rien. Elle ne lève pas ; le lot borne son délai. */
export type LieuSourceFn = (faits: LieuFaits, qui: LieuDemandeur) => Promise<string | undefined>;

export interface PhraseLieuDeps {
  /** L'appel au modèle sans outil ; sans lui, pas de phrase du lieu. */
  oneShot?: OneShot;
  /** Le même quota que /igor/phrase. */
  quota: PhraseQuota;
  sources?: Partial<Record<LieuSource, LieuSourceFn>>;
  now?: () => number;
}

/** Le corps lu, le quota compté, les faits calculés, le modèle appelé au plus une fois. */
export type PhraseLieu = (corps: unknown, qui: LieuDemandeur) => Promise<{ status: number; body: LieuResult }>;

/** Les dépendances du lieu touché, tirées du site tel qu'il s'assemble (index.ts). Lot S3. */
export function lieuDeps(site: SiteContexte): PhraseLieuDeps {
  return { quota: site.phraseQuota };
}

/** La phrase du lieu ; undefined tant qu'elle n'est pas écrite ou sans modèle. Lot S3. */
export function createPhraseLieu(_deps: PhraseLieuDeps): PhraseLieu | undefined {
  return undefined;
}
