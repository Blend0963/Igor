/**
 * Les pièces d'une demande dite (api/routes.ts, `extras.piecesVoix`) : la décision, pure, sortie de
 * mur-branchement.ts pour être essayée. Le mur ne reçoit rien clé retirée, sans rôle mur ni appareil actif.
 */
import type { DemandePieces } from "../../pieces/demande.js";
import { reconnaitrePassages } from "../../pieces/passages-ligne.js";

/** Le premier appareil actif du rôle du mur. */
export function appareilDuMur(appareils: ReadonlyArray<{ id: string; state: string; role?: string }>, role: string): string | undefined {
  return appareils.find((x) => x.state === "active" && x.role === role)?.id;
}

/**
 * Avec un modèle local réglé, la voix garde son chemin d'avant (texte, niveau 1, `oneShot`) : poser des pièces
 * contournerait le modèle local (llm/openai-client.ts coupe le local dès qu'il y a des pièces).
 */
export const voixComposee = (config: { localLlmUrl?: string }): boolean => !config.localLlmUrl;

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
