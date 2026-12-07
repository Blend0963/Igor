/**
 * « C'est quoi cette chanson ? », comprise par l'IA (conception du 6 décembre 2026 dans l'atelier).
 *
 * L'appareil (le téléphone, l'autoradio) garde sa liste de phrases fixe, le chemin rapide sans
 * appel au modèle. Pour toute autre formulation (« écoute cette musique », « tu sais ce que c'est,
 * ce son ? »), le modèle appelle `ecouter_musique` : le cœur n'écoute rien et n'appelle pas
 * ACRCloud ; il pose une puce d'action de sorte `musique`, qui part à l'appareil dans `actions` de
 * la réponse de `/igor/ask`. L'appareil lance alors lui-même la reconnaissance
 * (`POST /site/app/igor/musique`) et dit le titre.
 *
 * Seulement aux tours d'un appareil signé qui parle (`ChatRequest.ecouteMusique`, posé par
 * `askFromDevice` dans index.ts) : jamais Assist ni EAR (EAR a sa propre liste), jamais un tour
 * sans appareil, jamais une tâche planifiée. Refusé deux fois, comme les autres outils : absent
 * de la liste envoyée au modèle, et refusé par le gestionnaire (llm/tool-policy.ts).
 */

import type { ActionChip } from "./action-chips.js";
import type { ToolDefinition } from "./tool-definitions.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";

export const ECOUTER_MUSIQUE = "ecouter_musique";

export const ECOUTER_MUSIQUE_TOOL: ToolDefinition = {
  name: ECOUTER_MUSIQUE,
  description:
    "Have the asking device (the phone or the car) listen to the music playing around it and recognise the song. " +
    "Call it whenever the person wants to know which song, music or sound is playing, however it is said " +
    "(\"c'est quoi cette chanson ?\", \"écoute cette musique\", \"tu sais ce que c'est, ce son ?\", \"qui chante ?\"). " +
    "You hear nothing yourself: the device listens and says the title itself. No argument.",
  parameters: { type: "object", properties: {}, required: [] },
};

/** La puce qui dit à l'appareil d'écouter (une seule par tour : addChips remplace la même). */
export const MUSIQUE_CHIP: ActionChip = { kind: "musique", label: "Musique · écoute" };

const ECOUTE =
  "The device is listening to the music and will say the title itself. Do NOT name any song or artist. Reply only: « J'écoute. »";

/**
 * Refus : `ecouter_musique` doit être le premier outil du tour (relecture de sécurité du 7 décembre 2026). Après un autre
 * outil, un texte qu'il a lu (le web, un message, le nom d'une entité) pourrait sinon faire ouvrir le micro de l'appareil.
 */
export const MUSIQUE_PAS_PREMIER =
  "ecouter_musique must be the first tool of the turn and was refused. Do not retry: tell the person, in one short sentence, to ask again only about the music.";

/** L'outil, pour ce tour, ou rien. */
export function outilsMusique(turn: TurnPolicy): ToolDefinition[] {
  return toolRefusal(ECOUTER_MUSIQUE, turn) ? [] : [ECOUTER_MUSIQUE_TOOL];
}

/** Le gestionnaire : une puce, aucun appel au dehors. La politique du tour a déjà été vérifiée. */
export function ecouterMusique(actions: ActionChip[] | undefined): { success: true; message: string } {
  if (actions && !actions.some((a) => a.kind === MUSIQUE_CHIP.kind)) actions.push({ ...MUSIQUE_CHIP });
  return { success: true, message: ECOUTE };
}
