/**
 * Les jetons ⚡ des écrans du mur (Maison, Accueil, Nuit, Récents) : les mêmes que ceux des pièces d'Igor
 * (pieces/actions.ts), fabriqués pour CE mur et seulement quand l'action est permise à son rôle effectif
 * (clé présente) au moment de la lecture. Au toucher, `POST /pieces/agir` revérifie tout (acteur, clé, droit
 * recalculé) et pose la question des actions lourdes (site/mur/lourdes.ts). Aucun bouton du mur ne porte
 * une commande : seulement un jeton opaque, qui vit 2 minutes.
 */
import { randomBytes } from "node:crypto";
import { JETONS, type Acteur, type JetonsAction } from "../../pieces/actions.js";
import { actionPermise, type DroitsAction } from "../../pieces/agir.js";
import { lireAppelValeur, OUTIL_VALEUR, valeurExemple, type Borne } from "../../pieces/agir-valeur.js";
import { questionLourde } from "./lourdes.js";

export interface FabriqueJetons {
  /** Un jeton `call_service` pour ces entités, ou undefined (refusé au rôle, mal formé). */
  service: (libelle: string, service: string, entites: readonly string[], o?: { data?: Record<string, unknown>; repetable?: boolean; toucher?: boolean }) => string | undefined;
  /**
   * Un jeton « avec valeur » (pieces/agir-valeur.ts) pour UNE entité : la page envoie la valeur au toucher, bornée par
   * `borne` et la liste fermée des clés. Répétable (un curseur), 2 minutes. Jamais pour une action lourde (portail,
   * garage…) : la question de confirmation ne porterait pas la valeur. undefined si refusé ou mal formé.
   */
  valeur: (libelle: string, service: string, entite: string, cle: string, borne: Borne) => string | undefined;
}

export function fabriqueJetons(acteur: Acteur, droits: DroitsAction, jetons: JetonsAction = JETONS): FabriqueJetons {
  return {
    service: (libelle, service, entites, o) => {
      const i = service.indexOf(".");
      if (i < 1 || !entites.length) return undefined;
      const args: Record<string, unknown> = { domain: service.slice(0, i), service: service.slice(i + 1), entity_id: [...entites].slice(0, 20), ...(o?.data ? { data: o.data } : {}) };
      if (!actionPermise("call_service", args, droits)) return undefined;
      return jetons.creer({ acteur, libelle: libelle.slice(0, 60), outil: "call_service", arguments: args, usage: o?.repetable ? "repetable" : "unique", ...(o?.toucher ? { toucher: true } : {}) });
    },
    valeur: (libelle, service, entite, cle, borne) => {
      const i = service.indexOf(".");
      if (i < 1) return undefined;
      const args: Record<string, unknown> = { domain: service.slice(0, i), service: service.slice(i + 1), entity_id: [entite], cle, borne };
      if (!lireAppelValeur(args) || questionLourde({ service, entites: [entite] }) !== undefined) return undefined;
      if (!actionPermise(OUTIL_VALEUR, { ...args, valeur: valeurExemple(borne) }, droits)) return undefined;
      return jetons.creer({ acteur, libelle: libelle.slice(0, 60), outil: OUTIL_VALEUR, arguments: args, usage: "repetable" });
    },
  };
}

/** Un jeton de fiche vit 10 minutes ; au plus tant de jetons de fiche vivants à la fois. */
export const DUREE_FICHE_MS = 10 * 60_000;
export const FICHES_MAX = 2_000;
/** Au plus tant de jetons de fiche vivants par mur : au-delà, les plus anciens de CE mur partent, avant le plafond global. */
export const FICHES_PAR_APPAREIL = 200;

/**
 * Les jetons de fiche : une tuile du mur porte un jeton opaque (128 bits), pas un identifiant d'entité. Il est
 * lié à l'appareil du mur qui l'a reçu et vit 10 minutes ; `GET /toile/fiche` le rend à l'entité, revérifiée.
 * En mémoire seulement : un redémarrage les rend tous caducs.
 */
export class JetonsFiche {
  private readonly fiches = new Map<string, { appareil: string; entite: string; expire: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  creer(appareil: string, entite: string): string {
    const t = this.now();
    for (const [k, f] of this.fiches) if (f.expire <= t) this.fiches.delete(k);
    // Le plafond de ce mur d'abord : il ne fait partir que ses propres jetons, les plus anciens.
    let siens = 0;
    for (const f of this.fiches.values()) if (f.appareil === appareil) siens++;
    for (const [k, f] of this.fiches) {
      if (siens < FICHES_PAR_APPAREIL) break;
      if (f.appareil !== appareil) continue;
      this.fiches.delete(k);
      siens--;
    }
    while (this.fiches.size >= FICHES_MAX) {
      const premier = this.fiches.keys().next().value;
      if (premier === undefined) break;
      this.fiches.delete(premier);
    }
    const jeton = randomBytes(16).toString("base64url");
    this.fiches.set(jeton, { appareil, entite, expire: t + DUREE_FICHE_MS });
    return jeton;
  }

  /** L'entité d'un jeton vivant, reçu par CET appareil ; undefined sinon (inconnu, expiré, ou d'un autre mur). */
  lire(jeton: unknown, appareil: string): { entite: string } | undefined {
    if (typeof jeton !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(jeton)) return undefined;
    const f = this.fiches.get(jeton);
    if (!f) return undefined;
    if (f.expire <= this.now()) {
      this.fiches.delete(jeton);
      return undefined;
    }
    return f.appareil === appareil ? { entite: f.entite } : undefined;
  }

  get taille(): number {
    return this.fiches.size;
  }
}

export const FICHES = new JetonsFiche();

/** Le jeton de fiche d'une entité pour ce mur (10 minutes). */
export function jetonFiche(appareil: string, entityId: string, fiches: JetonsFiche = FICHES): string {
  return fiches.creer(appareil, entityId);
}
