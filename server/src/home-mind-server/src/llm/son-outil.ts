/**
 * L'outil d'Igor `regler_son` (contrat « son de la maison depuis Igor » du 12 décembre 2026, § 2) : le volume
 * général de la maison (PipeWire sur la machine du son), celui de la télé, et le muet, par l'API de la machine du son (son/client.ts).
 *
 *   regler_son({cible?: "general"|"tele", volume?: 0..100, ecart?: -50..50, muet?: bool})
 *
 * Règles :
 *  - offert seulement quand le son est réglé (`SON_URL` et `SON_API_TOKEN` bien formés, relus à chaque tour),
 *    à tout tour où une personne parle (Assist, la voix, un appareil, un fil) ; jamais à un tour `unattended`
 *    (llm/tool-policy.ts, dans la liste ET dans le gestionnaire) ; pas dans les outils du modèle local ;
 *  - `volume` et `ecart` ne vont pas ensemble ; `muet` ne vaut que pour le général ; sans argument, il lit l'état ;
 *  - il rend l'état en une phrase courte (« Son de la maison à 40 %. Télé à 25 %. »).
 */
import { z } from "zod";
import type { ToolDefinition } from "./tool-definitions.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import { clientDepuisEnv, sonRegle, type ClientSon, type EtatSon } from "../son/client.js";

export const REGLER_SON = "regler_son";
export const isReglerSon = (name: string): boolean => name === REGLER_SON;

export const REGLER_SON_DEF: ToolDefinition = {
  name: REGLER_SON,
  description:
    "Le son de la maison : the house's overall volume (the speakers, or a Bluetooth headset), the TV's volume, and mute. " +
    "Use it when the person asks to turn the sound up or down, set it, mute or unmute it, or asks how loud it is. " +
    "Give `volume` (0-100) to set a level, or `ecart` (-50..50) to change it relatively; never both. " +
    "`cible`: \"general\" (default) or \"tele\" (whenever the person says télé). `muet` applies to the general sound only. No argument: just reads the state. " +
    "Turning up or down WITHOUT an amount (\"monte le son de la télé\", \"un peu moins fort\"): first call with only `cible` to read the level, " +
    "then ask how much while saying where it is, e.g. « La télé est à 40 %. Je monte de combien ? 10 % ? »; " +
    "a short yes then means 10 (ecart +10 or -10, the direction asked). With an amount or a level, act at once. " +
    "Reply with the short sentence it returns.",
  parameters: {
    type: "object",
    properties: {
      cible: { type: "string", enum: ["general", "tele"], description: "general (default) or tele." },
      volume: { type: "integer", minimum: 0, maximum: 100, description: "The level to set, 0 to 100." },
      ecart: { type: "integer", minimum: -50, maximum: 50, description: "A relative change, -50 to 50." },
      muet: { type: "boolean", description: "Mute (true) or unmute (false) the general sound." },
    },
    required: [],
  },
};

/** L'outil, pour ce tour, ou rien. */
export function outilsSon(turn: TurnPolicy, env: NodeJS.ProcessEnv = process.env): ToolDefinition[] {
  return sonRegle(env) && !toolRefusal(REGLER_SON, turn) ? [REGLER_SON_DEF] : [];
}

const argsSchema = z.object({
  cible: z.enum(["general", "tele"]).optional(),
  volume: z.number().finite().min(0).max(100).optional(),
  ecart: z.number().finite().min(-50).max(50).optional(),
  muet: z.boolean().optional(),
}).strict();

const pourcent = (n: number) => `${Math.round(n)} %`;

/** L'état en une phrase courte, en français. */
export function phraseSon(e: EtatSon): string {
  const casque = e.general.sortie === "casque" ? " (casque)" : "";
  const general = e.general.muet ? `Son de la maison coupé (${pourcent(e.general.volume)})${casque}.` : `Son de la maison à ${pourcent(e.general.volume)}${casque}.`;
  return e.tele.volume === null ? general : `${general} Télé à ${pourcent(e.tele.volume)}.`;
}

type Resultat = { success: true; message: string } | { error: string };
type Client = Pick<ClientSon, "etat" | "volume" | "muet">;

/** Le gestionnaire ; la politique du tour a déjà été vérifiée. `client` : celui des réglages du moment. */
export async function executerReglerSon(input: Record<string, unknown>, client: Client | undefined = clientDepuisEnv()): Promise<Resultat> {
  const lu = argsSchema.safeParse(input ?? {});
  if (!lu.success) return { error: "Bad arguments: cible general|tele, volume 0..100 or ecart -50..50, muet true|false. Nothing was changed." };
  const a = lu.data;
  const cible = a.cible ?? "general";
  if (a.volume !== undefined && a.ecart !== undefined) return { error: "Give volume or ecart, not both. Nothing was changed." };
  if (a.muet !== undefined && cible === "tele") return { error: "Mute applies to the general sound only. Nothing was changed." };
  if (!client) return { error: "The house's sound is not set up in Igor's settings (son_url and its token). Say so plainly." };
  try {
    let e: EtatSon | undefined;
    let changement = "";
    if (a.volume !== undefined || a.ecart !== undefined) {
      // Toujours lire d'abord : la réponse dit d'où l'on part et où l'on arrive (« Télé : de 40 % à 50 %. »).
      e = await client.etat();
      const actuel = cible === "general" ? e.general.volume : e.tele.volume;
      if (actuel === null) return { error: "The TV's volume is not available right now (the TV loop is off). Nothing was changed." };
      const voulu = Math.round(Math.min(100, Math.max(0, a.volume ?? actuel + a.ecart!)));
      e = await client.volume(cible, voulu);
      const apres = cible === "general" ? e.general.volume : e.tele.volume;
      changement = `${cible === "tele" ? "Télé" : "Son de la maison"} : de ${pourcent(actuel)} à ${pourcent(apres ?? voulu)}.`;
    }
    if (a.muet !== undefined) e = await client.muet(a.muet);
    if (!e) e = await client.etat();
    return { success: true, message: changement && a.muet === undefined ? changement : phraseSon(e) };
  } catch {
    return { error: "The house's sound machine is unreachable right now. Nothing may have changed; say so plainly." };
  }
}
