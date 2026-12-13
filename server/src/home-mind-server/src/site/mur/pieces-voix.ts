/**
 * Les pièces d'une demande dite (api/routes.ts, `extras.piecesVoix`) : la décision, pure, sortie de
 * mur-branchement.ts pour être essayée. Le mur ne reçoit rien clé retirée, sans rôle mur ni appareil actif.
 */
import type { DemandePieces } from "../../pieces/demande.js";
import type { BranchementMur } from "../mur-branchement.js";
import { reconnaitrePassages } from "../../pieces/passages-ligne.js";
import { reconnaitreCommandeMur } from "../../pieces/mur-commande-ligne.js";
import { commanderMur, murDistantOffert } from "./commande-distante.js";

/** Le premier appareil actif du rôle du mur. */
export function appareilDuMur(appareils: ReadonlyArray<{ id: string; state: string; role?: string }>, role: string): string | undefined {
  return appareils.find((x) => x.state === "active" && x.role === role)?.id;
}

/**
 * Avec un modèle local réglé, la voix garde son chemin d'avant (texte, niveau 1, `oneShot`) : poser des pièces
 * contournerait le modèle local (llm/openai-client.ts coupe le local dès qu'il y a des pièces).
 */
export const voixComposee = (config: { localLlmUrl?: string }): boolean => !config.localLlmUrl;

/**
 * Ce que la voix de la maison reçoit du mur (api/routes.ts, `extras`) : les pièces de la demande dite (coupées avec un
 * modèle local, qui garde son chemin d'avant), et le réglage des passages (gardé avec un modèle local : pas d'outil).
 * `mur` est lu à chaque appel : le mur est branché après le routeur.
 */
export function extrasVoix(config: { localLlmUrl?: string }, mur: () => Pick<BranchementMur, "piecesVoix" | "passagesVoix"> | undefined): {
  piecesVoix?: () => Promise<DemandePieces | undefined> | undefined;
  passagesVoix: (question: string, personne?: string) => Promise<string | undefined>;
} {
  return {
    ...(voixComposee(config) ? { piecesVoix: () => mur()?.piecesVoix() } : {}),
    // L7 : « ouvre la calculatrice sur le mur », « éteins l'écran du mur »… d'abord (niveau 1), puis les passages.
    passagesVoix: async (question, personne) => (await commandeMurDite(question, personne)) ?? (await (mur()?.passagesVoix(question) ?? Promise.resolve(undefined))),
  };
}

/**
 * L7 : une commande simple du mur dite à la voix de la maison (pieces/mur-commande-ligne.ts), faite sans modèle ; rend
 * la phrase à DIRE (fait, ou pourquoi pas). Rien (le tour du modèle comme avant) si la phrase n'est pas reconnue ou si
 * la personne n'est pas le propriétaire. Avec ou sans modèle local : la phrase est la même, et c'est le seul chemin
 * pour la voix quand un modèle local est réglé (pas d'outils de pièces).
 */
export async function commandeMurDite(question: string, personne: string | undefined): Promise<string | undefined> {
  const commande = reconnaitreCommandeMur(question);
  if (!commande || !personne || !murDistantOffert({ userId: personne })) return undefined;
  const r = await commanderMur(commande, personne).catch(() => undefined);
  if (!r) return undefined;
  return r.ok ? r.phrase : r.raison;
}

export async function piecesVoix(o: {
  roleMur?: string;
  cle: string;
  appareils: ReadonlyArray<{ id: string; state: string; role?: string }>;
  construire: (appareil: string) => Promise<DemandePieces> | DemandePieces;
}): Promise<DemandePieces | undefined> {
  if (!o.roleMur || o.cle !== "on") return undefined;
  const appareil = appareilDuMur(o.appareils, o.roleMur);
  return appareil ? o.construire(appareil) : undefined;
}

/**
 * « les prochains arrêts de la ligne J » dit à la voix (niveau 1, avant le modèle) : règle les passages de CE mur et
 * rend la phrase du réglage, qui sera DITE. Rien (la voix retombe sur le modèle) sans clé, sans rôle mur, sans appareil
 * actif, sans phrase reconnue, ou si le réglage échoue.
 */
export async function reglagePassagesVoix(o: {
  roleMur?: string;
  cle: string;
  appareils: ReadonlyArray<{ id: string; state: string; role?: string }>;
  question: string;
  regler: (appareil: string, a: { ligne: string }) => Promise<{ phrase: string; regle: boolean }>;
}): Promise<{ phrase: string; regle: boolean } | undefined> {
  if (!o.roleMur || o.cle !== "on") return undefined;
  const appareil = appareilDuMur(o.appareils, o.roleMur);
  if (!appareil) return undefined;
  const demande = reconnaitrePassages(o.question);
  if (!demande) return undefined;
  return o.regler(appareil, demande).catch(() => undefined);
}
