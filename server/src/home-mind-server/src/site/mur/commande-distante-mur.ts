/**
 * Le côté du mur des commandes à distance (L7, site/mur/commande-distante.ts), construit par site/mur-branchement.ts
 * avec ce qu'il a déjà : le rôle du mur, la toile (`deps.tableau`), les Récents, les quotas (`Admission`), l'ordre
 * `ecran` et les pièces du mur clé présente (`demandeDuMur`). Une pièce passe par le même compositeur qu'un tour du
 * mur (« Rouvrir » fait pareil) : `ref` relu, données remplies côté serveur, droits du rôle de base du mur (la clé est revérifiée juste avant, par commanderMur).
 */
import type { DeviceReach } from "../../llm/device-turn.js";
import type { DemandePieces } from "../../pieces/demande.js";
import { contexteDuTour } from "../../pieces/demande.js";
import { Compositeur } from "../../pieces/compositeur.js";
import { TYPES_PIECES } from "../../pieces/schema.js";
import type { DeviceMessages } from "../device-messages.js";
import type { DeviceRegistry } from "../devices.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import type { Role } from "../roles.js";
import { noterPlan, type Admission, type ToileDeps } from "../toile-routes.js";
import { depuisComposition } from "../toile-pieces.js";
import type { CoteMur } from "./commande-distante.js";
import { appareilDuMur } from "./pieces-voix.js";

export const RAISON_DISTANTE = "demandé à Igor d'ailleurs (téléphone, fil ou voix)";
const PAS_DE_MUR = "Aucun mur appairé n'est joignable en ce moment.";

export function coteMurDuBranchement(o: {
  roleMur?: Role;
  devices: Pick<DeviceRegistry, "list">;
  messages?: Pick<DeviceMessages, "order">;
  /** L'ordre `ecran` à la tablette (jobs/ecran-nuit.ts : se rééteint seule la nuit). */
  tablette?: (valeur: "on" | "off") => boolean;
  readState: LireEtat;
  reachOf: (role: Role) => Promise<DeviceReach>;
  deps: ToileDeps;
  demandeDuMur: (role: Role, appareil: string, reach: DeviceReach, types: DemandePieces["types"]) => DemandePieces;
  admission: Admission;
  log?: (ligne: string) => void;
}): CoteMur | undefined {
  const roleMur = o.roleMur;
  if (!roleMur) return undefined;
  const mur = (): string | undefined => appareilDuMur(o.devices.list(), roleMur.name);
  return {
    cle: () => etatCle(o.readState),
    lire: o.readState,
    publier: async (piece, phrase, question) => {
      const appareil = mur();
      if (!appareil) return { ok: false, erreur: PAS_DE_MUR };
      const reach = await o.reachOf(roleMur);
      const c = new Compositeur({ ecran: "mur", types: [...TYPES_PIECES], contexte: contexteDuTour(o.demandeDuMur(roleMur, appareil, reach, [...TYPES_PIECES]), {}) });
      const r = await c.montrer({ type: piece.type, ref: piece.ref });
      if ("error" in r) return { ok: false, erreur: r.error };
      const composition = await c.finir(phrase);
      if (!composition?.pieces.length) return { ok: false, erreur: "rien à montrer" };
      const plan = depuisComposition(composition, phrase, RAISON_DISTANTE);
      o.deps.tableau.publier(plan, "site");
      o.deps.enCours?.finir(appareil);
      noterPlan(o.deps, appareil, question, plan);
      return { ok: true, resume: r.message };
    },
    vider: () => {
      const appareil = mur();
      if (!appareil) return false;
      o.deps.tableau.vider();
      o.deps.enCours?.finir(appareil);
      o.deps.derniersRecents?.delete(appareil);
      return true;
    },
    ecran: (valeur) => {
      const appareil = mur();
      if (!appareil || !o.messages) return false;
      return (o.messages.order(appareil, { kind: "ecran", value: valeur }) ?? 0) > 0;
    },
    ...(o.tablette ? { tablette: o.tablette } : {}),
    admettre: () => {
      const refus = o.admission.prendre(roleMur);
      if (!refus) return undefined;
      if (refus.status === 403) return "Le rôle du mur ne parle pas à Igor : il ne reçoit rien à distance.";
      return refus.corps.error === "plafond" ? "Le plafond du jour du mur est atteint." : "Trop de demandes au mur en ce moment : réessayez dans une minute.";
    },
    rendre: () => o.admission.rendre(),
    ...(o.log ? { log: o.log } : {}),
  };
}
