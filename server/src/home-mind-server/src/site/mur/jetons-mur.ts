/**
 * Les jetons ⚡ des écrans du mur (Maison, Accueil, Nuit, Récents) : les mêmes que ceux des pièces d'Igor
 * (pieces/actions.ts), fabriqués pour CE mur et seulement quand l'action est permise à son rôle effectif
 * (clé présente) au moment de la lecture. Au toucher, `POST /pieces/agir` revérifie tout (acteur, clé, droit
 * recalculé) et pose la question des actions lourdes (site/mur/lourdes.ts). Aucun bouton du mur ne porte
 * une commande : seulement un jeton opaque, qui vit 2 minutes.
 */
import { JETONS, type Acteur, type JetonsAction } from "../../pieces/actions.js";
import { actionPermise, type DroitsAction } from "../../pieces/agir.js";

export interface FabriqueJetons {
  /** Un jeton `call_service` pour ces entités, ou undefined (refusé au rôle, mal formé). */
  service: (libelle: string, service: string, entites: readonly string[], o?: { data?: Record<string, unknown>; repetable?: boolean }) => string | undefined;
}

export function fabriqueJetons(acteur: Acteur, droits: DroitsAction, jetons: JetonsAction = JETONS): FabriqueJetons {
  return {
    service: (libelle, service, entites, o) => {
      const i = service.indexOf(".");
      if (i < 1 || !entites.length) return undefined;
      const args: Record<string, unknown> = { domain: service.slice(0, i), service: service.slice(i + 1), entity_id: [...entites].slice(0, 20), ...(o?.data ? { data: o.data } : {}) };
      if (!actionPermise("call_service", args, droits)) return undefined;
      return jetons.creer({ acteur, libelle: libelle.slice(0, 60), outil: "call_service", arguments: args, usage: o?.repetable ? "repetable" : "unique" });
    },
  };
}
