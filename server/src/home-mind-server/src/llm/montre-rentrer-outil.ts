/**
 * « Rentrer » demandé à Igor (conception « finir la montre » du 11 décembre 2026, § 2) : un outil qui envoie
 * l'ordre `rentrer` (site/device-messages.ts, `DeviceMessages.rentrer`) aux téléphones `phone: "tout"` de la
 * personne du tour. Le téléphone lit alors sa position, demande l'itinéraire à igor-geo et l'envoie à la
 * montre : le site ne garde aucune position (celle de l'appareil ne fait que passer, comme pour la carte).
 *
 *   montre_rentrer({mode?: "pied" | "velo"})   à pied par défaut ; rend le nombre de téléphones atteints
 *
 * Les règles :
 *  - offert seulement quand le tour porte `ChatRequest.notesPour` égal à `userId` (le même public que les
 *    notes : ses fils du site, son téléphone `phone: "tout"`) ; jamais Assist, EAR, une tâche planifiée ni
 *    un appareil limité (llm/tool-policy.ts, `TurnPolicy.rentrer`, dans la liste ET dans le gestionnaire) ;
 *  - jamais dans les outils du modèle local ;
 *  - un tour qui l'appelle n'apprend aucun souvenir (les deux moteurs) ;
 *  - le journal ne dit que le nom de l'outil.
 */
import type { ToolDefinition } from "./tool-definitions.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import { MODES_RENTRER, type ModeRentrer } from "../site/device-messages.js";

export const MONTRE_RENTRER = "montre_rentrer";
export const isMontreRentrer = (name: string): boolean => name === MONTRE_RENTRER;

export const MONTRE_RENTRER_DEF: ToolDefinition = {
  name: MONTRE_RENTRER,
  description:
    "Pour rentrer à la maison avec la montre, appelle montre_rentrer : the person's own phone computes the way home " +
    "from where it is and sends it to their watch as a course, with a notification (distance and heading). " +
    "Use it when the person asks to go home / « rentrer » with the watch. You never see nor need a position.",
  parameters: {
    type: "object",
    properties: { mode: { type: "string", enum: [...MODES_RENTRER], description: "« pied » (on foot, the default) or « velo » (by bike)." } },
    required: [],
  },
};

/** L'outil, pour ce tour, ou rien. */
export function outilsMontreRentrer(turn: TurnPolicy): ToolDefinition[] {
  return toolRefusal(MONTRE_RENTRER, turn) ? [] : [MONTRE_RENTRER_DEF];
}

export interface MontreRentrerAcces {
  /** L'ordre aux téléphones de la personne (`DeviceMessages.rentrer`) : le nombre de téléphones. */
  envoyer(personne: string, mode: ModeRentrer): number;
}
let acces: MontreRentrerAcces | undefined;

/** Branché par le cœur quand le site a ses appareils (coeur.ts `brancherSite`). */
export function setMontreRentrerAccess(a: MontreRentrerAcces | undefined): void {
  acces = a;
}

type Resultat = { success: true; telephones: number; message: string } | { error: string };

/** Le gestionnaire : `personne` est `ToolContext.notesPour`, déjà vérifié par la politique du tour. */
export function executerMontreRentrer(input: Record<string, unknown>, personne: string | undefined): Resultat {
  if (!personne) return { error: "Going home with the watch is only for the person asking, from their own phone or their own thread on the site." };
  const mode = input.mode === undefined ? "pied" : input.mode;
  if (typeof mode !== "string" || !(MODES_RENTRER as readonly string[]).includes(mode)) return { error: "mode must be « pied » or « velo ». Nothing was sent." };
  if (!acces) return { error: "Igor's site has no paired phone yet. Nothing was sent." };
  const n = acces.envoyer(personne, mode as ModeRentrer);
  return { success: true, telephones: n, message: n > 0 ? "Envoyé à votre téléphone" : "Aucun téléphone joignable" };
}
