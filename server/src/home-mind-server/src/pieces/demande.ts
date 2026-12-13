/**
 * Ce qu'un tour d'Igor avec écran reçoit pour composer (`ChatRequest.pieces`), et l'accès du site aux données
 * des pièces (la météo d'Igor, les états, les pièces de la maison), posé une fois au démarrage par le cœur.
 */
import type { Ecran, PieceIgor, TypePiece } from "./schema.js";
import type { Acteur } from "./actions.js";
import { JETONS } from "./actions.js";
import { jetonFiche } from "../site/mur/jetons-mur.js";
import { actionPermise, type DroitsAction } from "./agir.js";
import type { SceneCard } from "../site/scene.js";
import type { ContexteResolution, EtatHa, MeteoPieces } from "./resolveurs.js";
import type { Reseau } from "../site/mur/reseau.js";
import type { RegistreHa } from "../site/mur/maison.js";
import type { GeoItineraire } from "./itineraire.js";

export interface DemandePieces {
  ecran: Ecran;
  /** Les types que l'écran sait dessiner (en-tête X-Igor-Pieces), déjà relus. */
  types: TypePiece[];
  /** Qui reçoit les boutons : la porte, l'appareil ou la personne, le rôle. */
  acteur: Acteur;
  /** Les droits de l'écran (les mêmes que ceux revérifiés par POST /pieces/agir). */
  droits: DroitsAction;
  /** Ce que l'écran lit ; absent : ce que l'appareil lit (`fromDevice`), sinon tout. */
  lisible?: (entityId: string) => boolean;
  /** Le catalogue des cartes du rôle (vignettes). */
  cartes?: readonly SceneCard[];
  /** Le niveau `geo` du rôle de l'écran : sans lui (ou `none`), aucun appel à igor-geo (itinéraires, lieux). */
  geo?: "none" | "carte" | "tout";
  /** Le réseau par VLAN (`reseau.json`) : fourni par le mur ; absent, tout est « Non classé ». */
  reseau?: () => Reseau;
  /** Le registre de Home Assistant, pour ranger les machines par appareil. */
  registre?: () => RegistreHa | undefined;
  /** Le schéma complet du réseau (`nives.net_map`), lu par le cœur : fourni seulement à un mur, clé en place. */
  reseauComplet?: () => Promise<unknown>;
  /** Le résumé de ce que l'écran montre (1 200 caractères au plus), avec les ids des pièces. */
  resumeEcran?: string;
  /** Appelé après chaque pièce gardée du tour (un remplacement compris) : le plan en cours du mur. Une exception est avalée. */
  surPiece?: (p: PieceIgor) => void;
  /** Un tour dit dont la réponse ne partira pas au mur (échec, réponse vide) : vide son plan en cours. */
  fin?: () => void;
}

export interface AccesPieces {
  /** igor-geo au niveau « site » : l'itinéraire de la pièce `explorer`. */
  geo?: GeoItineraire;
  etats?: () => Promise<EtatHa[]>;
  meteo?: () => MeteoPieces | undefined;
  entitesDeLaPiece?: (areaId: string) => Promise<string[] | undefined>;
  /** Les changements d'état d'une entité entre deux instants (ms) ; la pièce `chronologie` en a besoin. */
  historique?: (entityId: string, de: number, a: number) => Promise<{ a: number; etat: string }[]>;
}

let acces: AccesPieces = {};

/** Posé par le cœur (coeur.brancherSite) : la passerelle de Home Assistant du site et la météo d'Igor. */
export function setPiecesAcces(a: AccesPieces): void {
  acces = a;
}

export function piecesAcces(): AccesPieces {
  return acces;
}

/** Le contexte de résolution d'un tour avec écran. `etatsDeSecours` : le client de Home Assistant du moteur. */
export function contexteDuTour(d: DemandePieces, o: { lisible?: (id: string) => boolean; etatsDeSecours?: () => Promise<EtatHa[]>; now?: () => number }): ContexteResolution {
  const etats = acces.etats ?? o.etatsDeSecours ?? (async () => []);
  const lisible = d.lisible ?? o.lisible ?? (() => true);
  const appareilMur = d.acteur.porte === "mur" ? d.acteur.appareil : undefined;
  return {
    ecran: d.ecran,
    lisible,
    // Un mur seulement : la tuile porte un jeton de fiche (opaque, lié à ce mur, 10 min) pour une entité qu'il lit.
    ...(appareilMur ? { jetonFiche: (id: string) => (lisible(id) ? jetonFiche(appareilMur, id) : undefined) } : {}),
    etats,
    ...(acces.entitesDeLaPiece ? { entitesDeLaPiece: acces.entitesDeLaPiece } : {}),
    ...(acces.meteo ? { meteo: acces.meteo } : {}),
    ...(acces.geo ? { geo: acces.geo } : {}),
    ...(d.geo ? { geoNiveau: d.geo } : {}),
    ...(d.cartes ? { cartes: d.cartes } : {}),
    ...(d.reseau ? { reseau: d.reseau } : {}),
    ...(d.registre ? { registre: d.registre } : {}),
    ...(d.reseauComplet ? { reseauComplet: d.reseauComplet } : {}),
    ...(acces.historique ? { historique: acces.historique } : {}),
    personne: d.acteur.personne,
    ...(appareilMur ? { appareil: appareilMur } : {}),
    jeton: (j) => (actionPermise(j.outil, j.arguments, d.droits) ? JETONS.creer({ acteur: d.acteur, ...j }) : undefined),
    now: o.now ?? Date.now,
  };
}
