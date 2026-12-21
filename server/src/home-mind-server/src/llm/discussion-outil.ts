/**
 * L'outil d'Igor `mode_discussion` (conception du 21 décembre 2026 dans l'atelier, croquis 160) : ouvrir ou fermer
 * le mode discussion de l'oreille sans mots-clés. C'est le modèle qui comprend, dans le tour qu'il fait déjà :
 * la personne veut bavarder (« j'ai envie de papoter », « raconte-moi quelque chose, on a le temps ») ou elle
 * conclut (« bon, je vais me coucher », « je te laisse »).
 *
 *   mode_discussion({actif: boolean})
 *
 * Règles :
 *  - offert seulement aux tours de la voix de la maison (`ChatRequest.discussion` : l'appareil de rôle `oreille`,
 *    Assist dit), jamais à un tour `unattended`, et seulement quand une oreille parle au cœur (site/mur/discussion.ts) ;
 *    refusé aussi par le gestionnaire (llm/tool-policy.ts) ;
 *  - ouvrir (`actif: true`) seulement comme premier outil du tour (relecture de sécurité, comme `ecouter_musique`) :
 *    un texte lu par un autre outil (le web, un message) ne fait jamais écouter la pièce sans le nom ; fermer est
 *    toujours permis ;
 *  - il ne fait que poser l'ordre ; l'oreille le prend à son prochain rapport (2 s au plus) ;
 *  - le modèle local ne le connaît pas encore (exemples à ajouter au prochain entraînement).
 */
import { z } from "zod";
import type { ToolDefinition } from "./tool-definitions.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import type { EtatDiscussion } from "../site/mur/discussion.js";

export const MODE_DISCUSSION = "mode_discussion";
export const isModeDiscussion = (name: string): boolean => name === MODE_DISCUSSION;

export const MODE_DISCUSSION_DEF: ToolDefinition = {
  name: MODE_DISCUSSION,
  description:
    "Discussion mode of the house's microphone: while it is on, Igor hears every sentence in the room without being named, " +
    "until the person concludes or two minutes of silence. Call it with actif=true when the person clearly wants to chat, " +
    "however they say it (\"j'ai envie de papoter\", \"raconte-moi quelque chose, on a le temps\", \"on peut discuter un peu ?\"). " +
    "Call it with actif=false when they conclude or take leave (\"bon, je vais me coucher\", \"je te laisse\", \"merci, ce sera tout\"). " +
    "Never for a plain question or order. Then answer normally, in one short sentence.",
  parameters: {
    type: "object",
    properties: { actif: { type: "boolean", description: "true: start chatting; false: the chat is over." } },
    required: ["actif"],
  },
};

let etat: EtatDiscussion | undefined;

/** Branché une fois par index.ts (l'état tenu par site/mur-branchement.ts) ; undefined : rien. */
export function brancherDiscussion(e: EtatDiscussion | undefined): void {
  etat = e;
}

/** L'outil, pour ce tour, ou rien. */
export function outilsDiscussion(turn: TurnPolicy): ToolDefinition[] {
  return etat?.presente() && !toolRefusal(MODE_DISCUSSION, turn) && !turn.unattended ? [MODE_DISCUSSION_DEF] : [];
}

/** Refus : ouvrir après un autre outil du tour (voir l'en-tête). */
export const DISCUSSION_PAS_PREMIER =
  "mode_discussion with actif=true must be the first tool of the turn and was refused. Do not retry; answer normally.";

const argsSchema = z.object({ actif: z.boolean() }).strict();

/** Le gestionnaire ; la politique du tour a déjà été vérifiée. */
export function executerModeDiscussion(input: Record<string, unknown>): { success: true; message: string } | { error: string } {
  const lu = argsSchema.safeParse(input ?? {});
  if (!lu.success) return { error: "Bad arguments: actif true|false. Nothing was changed." };
  if (!etat?.presente()) return { error: "The house's microphone is not connected: discussion mode is unavailable. Answer normally." };
  etat.demander(lu.data.actif, "igor");
  return {
    success: true,
    message: lu.data.actif
      ? "Discussion mode is on: the person may now talk without saying your name. Answer briefly and invite them to go on."
      : "Discussion mode is off. Take leave in one short sentence.",
  };
}
