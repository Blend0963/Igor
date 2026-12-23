/** Les corps des routes de la maison qui écoute (zod strict), partagés par le mur et le téléphone. */
import { z } from "zod";
import { DUREES_SOURDINE } from "./sourdine.js";

export const corpsSourdine = z.object({ active: z.boolean(), duree: z.enum(DUREES_SOURDINE as unknown as ["toujours", "1h", "demain7h"]).optional() }).strict();
export const corpsEcouter = z.object({ actif: z.boolean() }).strict();
export const corpsInvite = z.object({ actif: z.boolean() }).strict();
