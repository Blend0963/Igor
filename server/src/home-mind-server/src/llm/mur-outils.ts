/**
 * L'outil d'Igor `regler_passages_mur` (mur autonome, § 5.6) : régler en le demandant les passages que le mur affiche.
 *
 *   regler_passages_mur({ligne?: ≤ 20, arret?: ≤ 80, sens?: ≤ 80, retirer?: bool})
 *
 * Offert seulement à une demande du mur (`request.pieces.ecran === "mur"`, acteur `mur` avec son appareil), jamais à
 * un tour sans personne. Il passe par `reglerPassagesMur` (site/mur/passages.ts), le même code que la règle de niveau 1
 * (pieces/passages-ligne.ts) : il cherche, parmi les arrêts proches déjà lus, celui qui dessert la ligne ; sinon il
 * ne garde rien et le dit. Rien de la maison n'est touché ; aucune coordonnée n'est rendue ni journalisée.
 */
import { z } from "zod";
import type { ToolDefinition } from "./tool-definitions.js";
import type { ChatRequest } from "./interface.js";
import type { Compositeur } from "../pieces/compositeur.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import { ARRET_MAX, LIGNE_MAX, SENS_MAX } from "../site/mur/memoire-mur.js";
import { reglerPassagesMur } from "../site/mur/passages.js";

export const REGLER_PASSAGES_MUR = "regler_passages_mur";
export const isReglerPassagesMur = (name: string): boolean => name === REGLER_PASSAGES_MUR;

export const REGLER_PASSAGES_MUR_DEF: ToolDefinition = {
  name: REGLER_PASSAGES_MUR,
  description:
    "Set which public-transport departures the wall's home screen shows (« mets-moi la ligne J », « les prochains arrêts de la ligne 91 vers Bastille », « remets l'arrêt habituel »). " +
    "Give `ligne` (the line, as said), and optionally `arret` (a stop name) and `sens` (a direction). The server looks among the stops near the house for one that serves the line; " +
    "if none does, nothing is kept and the answer says so. `retirer: true` goes back to the nearest stop. Reply with the short sentence it returns.",
  parameters: {
    type: "object",
    properties: {
      ligne: { type: "string", maxLength: LIGNE_MAX, description: "The line, e.g. J, 91, T3a." },
      arret: { type: "string", maxLength: ARRET_MAX, description: "A stop name, if the person gave one." },
      sens: { type: "string", maxLength: SENS_MAX, description: "A direction, if the person gave one." },
      retirer: { type: "boolean", description: "Go back to the nearest stop." },
    },
    required: [],
  },
};

/** L'outil, pour ce tour, ou rien : seulement une demande du mur, avec son appareil. */
export function outilsMur(request: ChatRequest, turn: TurnPolicy): ToolDefinition[] {
  const p = request.pieces;
  if (!p || p.ecran !== "mur" || p.acteur.porte !== "mur" || !p.acteur.appareil || request.unattended || turn.unattended) return [];
  return toolRefusal(REGLER_PASSAGES_MUR, turn) ? [] : [REGLER_PASSAGES_MUR_DEF];
}

const argsSchema = z.object({
  ligne: z.string().max(LIGNE_MAX).optional(),
  arret: z.string().max(ARRET_MAX).optional(),
  sens: z.string().max(SENS_MAX).optional(),
  retirer: z.boolean().optional(),
}).strict();

/** Règle les passages du mur de ce tour ; montre l'écran passages si le réglage est gardé. */
export async function executerReglerPassagesMur(input: Record<string, unknown>, appareil: string | undefined, compositeur: Compositeur | undefined): Promise<{ success: true; message: string } | { error: string }> {
  if (!appareil) return { error: "This request does not come from the wall: its passages cannot be set here." };
  const a = argsSchema.safeParse(input);
  if (!a.success) return { error: `Invalid arguments: ligne ${LIGNE_MAX}, arret ${ARRET_MAX} and sens ${SENS_MAX} characters at most, retirer true or false.` };
  const r = await reglerPassagesMur(appareil, a.data).catch(() => undefined);
  if (!r) return { error: "The passages could not be set." };
  if (r.regle && compositeur) await compositeur.montrer({ type: "passages", ref: { arret: "habituel" } }).catch(() => undefined);
  return { success: true, message: r.phrase };
}
