/**
 * Les résolveurs des pièces : « Mistral choisit, le serveur remplit » (conception de la toile, § 1). Pour un
 * type et un `ref` déjà relu (pieces/schema.ts), le résolveur va chercher les valeurs (Home Assistant, la météo
 * d'Igor, le catalogue de cartes du rôle…) et rend `donnees`, un titre et un résumé court pour le modèle.
 *
 * Ajouter un type (autres équipes) : écrire `async (ref, ctx) => Resolution` et l'enregistrer au démarrage par
 * `enregistrerResolveur("musique", resoudreMusique)`. Le dernier enregistré gagne. Tant qu'un type n'a pas de
 * résolveur, `resoudre` rend « pas encore disponible ».
 */
import type { Ecran, TypePiece } from "./schema.js";
import type { SceneCard } from "../site/scene.js";
import type { Meteo } from "../site/meteo/contrat.js";
import type { Position } from "../site/meteo/service.js";
import type { Reseau } from "../site/mur/reseau.js";
import type { RegistreHa } from "../site/mur/maison.js";
import type { GeoItineraire } from "./itineraire.js";

export interface EtatHa {
  entity_id: string;
  state: string;
  attributes?: Record<string, unknown>;
  /** Depuis quand l'état est celui-ci (ISO), quand Home Assistant le donne : lu par site/mur/transitions.ts. */
  last_changed?: string;
}

/** Ce que la météo d'Igor offre aux pièces (site/meteo/service.ts `ServiceMeteo`). */
export interface MeteoPieces {
  readonly pret: boolean;
  deLaMaison(): Promise<{ position?: Position; meteo: Meteo | null }>;
  pour(p: Position): Promise<Meteo | null>;
}

/** Une commande du tour, notée par le gestionnaire de `call_service` (pièce `commandes`). */
export interface LigneCommande {
  entite: string;
  service: string;
  avant?: string;
  apres?: string;
  ok: boolean;
}

export interface DemandeJeton {
  libelle: string;
  outil: string;
  arguments: Record<string, unknown>;
  usage?: "unique" | "repetable";
  duree?: number;
}

export interface ContexteResolution {
  ecran: Ecran;
  /** Ce que l'écran (son rôle) lit. */
  lisible: (entityId: string) => boolean;
  /** Les états de Home Assistant (toute la maison : filtrer par `lisible`). */
  etats: () => Promise<EtatHa[]>;
  /** Les entités d'une pièce de Home Assistant (area_id), ou undefined si on ne sait pas. */
  entitesDeLaPiece?: (areaId: string) => Promise<string[] | undefined>;
  meteo?: () => MeteoPieces | undefined;
  /** Le catalogue des cartes du rôle (pièce `vignette`). */
  cartes?: readonly SceneCard[];
  /** Fabrique un jeton d'action, seulement si l'écran a le droit de faire cette action ; sinon undefined. */
  jeton?: (d: DemandeJeton) => string | undefined;
  /** Les commandes de ce tour (pièce `commandes`). */
  commandes?: () => readonly LigneCommande[];
  /** Le réseau par VLAN (`reseau.json`, site/mur/reseau.ts) ; absent ou en panne : `{vlans: []}`, tout est « Non classé ». */
  reseau?: () => Reseau;
  /** Le registre de Home Assistant (appareils, entités cachées), pour ranger les machines. */
  registre?: () => RegistreHa | undefined;
  /** Le schéma complet du réseau (`nives.net_map` : nœuds, liaisons, VLAN), pour la pièce `schema` ; absent : on devine par les machines. */
  reseauComplet?: () => Promise<unknown>;
  /** Un jeton de fiche pour cette entité (10 min, lié à l'appareil du mur), seulement pour un mur ; sinon absent. */
  jetonFiche?: (entityId: string) => string | undefined;
  /** Les changements d'état d'une entité entre deux instants (ms), du plus ancien au plus récent (pièce `chronologie`). */
  historique?: (entityId: string, de: number, a: number) => Promise<{ a: number; etat: string }[]>;
  /** igor-geo, côté serveur (le relais « site »), pour l'itinéraire de la pièce `explorer` ; absent : pas d'itinéraire. */
  geo?: GeoItineraire;
  /**
   * Le niveau `geo` du rôle de l'écran (`none`, `carte`, `tout`). Absent vaut `none` : l'itinéraire et la recherche de
   * lieux ne sont ouverts qu'à un rôle qui a le droit à la carte (comme /site/geo).
   */
  geoNiveau?: "none" | "carte" | "tout";
  /** La personne du tour (B2 : agenda, listes, suivi) ; absente ou « maison » : le propriétaire d'Igor. */
  personne?: string;
  /** Le mur de la demande (son réglage des passages) ; absent hors d'un mur. */
  appareil?: string;
  now: () => number;
}

export interface BoutonResolu {
  libelle: string;
  genre: "action" | "demande" | "local" | "ouvrir";
  jeton?: string;
  texte?: string;
  cible?: Record<string, string | number | boolean>;
}

export type Resolution =
  | { ok: true; donnees: Record<string, unknown>; resume: string; titre?: string; boutons?: BoutonResolu[] }
  | { ok: false; erreur: string };

export type Resolveur = (ref: Record<string, unknown>, ctx: ContexteResolution) => Promise<Resolution>;

const RESOLVEURS = new Map<TypePiece, Resolveur>();

export const PAS_ENCORE = "Cette pièce n'est pas encore disponible.";

export function enregistrerResolveur(type: TypePiece, r: Resolveur): void {
  RESOLVEURS.set(type, r);
}

export function aUnResolveur(type: TypePiece): boolean {
  return RESOLVEURS.has(type);
}

/** Remplit une pièce ; ne lève jamais (une panne devient `{ok: false}`). */
export async function resoudre(type: TypePiece, ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const r = RESOLVEURS.get(type);
  if (!r) return { ok: false, erreur: PAS_ENCORE };
  try {
    return await r(ref, ctx);
  } catch {
    return { ok: false, erreur: "Les données de cette pièce n'ont pas pu être lues." };
  }
}
