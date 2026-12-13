/**
 * B2 (musique, conception du 12 décembre 2026) : Igor demande à l'autoradio de la personne du tour de
 * piloter Deezer, par l'ordre `{kind: "deezer", value, texte?}` (site/device-messages.ts,
 * `DeviceMessages.deezer`) : seulement aux autoradios (rôle `vehicle`) dont `owner` est la personne.
 *
 *   autoradio_deezer({geste: "lecture"|"pause"|"suivant"|"precedent"|"chercher", texte?})
 *
 * Les règles : le même public que « rentrer » (`TurnPolicy.rentrer` : ses fils du site, son téléphone ;
 * jamais Assist, EAR, une tâche ni un appareil limité), jamais au modèle local ; le journal ne dit que
 * le nom de l'outil (jamais ce qui est cherché).
 */
import type { ToolDefinition } from "./tool-definitions.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import { DEEZER_TEXTE_MAX, GESTES_DEEZER, type GesteDeezer } from "../site/device-messages.js";

export const AUTORADIO_DEEZER = "autoradio_deezer";
export const isAutoradioDeezer = (name: string): boolean => name === AUTORADIO_DEEZER;

export const AUTORADIO_DEEZER_DEF: ToolDefinition = {
  name: AUTORADIO_DEEZER,
  description:
    "Controls Deezer on the person's own car head unit (not the house's speakers): play, pause, next, previous, " +
    "or search and play (`chercher` with `texte`, e.g. an artist or a song). Use it only when the person speaks " +
    "about the music in their car.",
  parameters: {
    type: "object",
    properties: {
      geste: { type: "string", enum: [...GESTES_DEEZER], description: "lecture, pause, suivant, precedent or chercher." },
      texte: { type: "string", description: `What to search for, with « chercher » only (${DEEZER_TEXTE_MAX} characters at most).` },
    },
    required: ["geste"],
  },
};

export function outilsAutoradioDeezer(turn: TurnPolicy): ToolDefinition[] {
  return toolRefusal(AUTORADIO_DEEZER, turn) ? [] : [AUTORADIO_DEEZER_DEF];
}

export interface AutoradioDeezerAcces {
  envoyer(personne: string, geste: GesteDeezer, texte?: string): number;
}
let acces: AutoradioDeezerAcces | undefined;

export function setAutoradioDeezerAccess(a: AutoradioDeezerAcces | undefined): void {
  acces = a;
}

type Resultat = { success: true; autoradios: number; message: string } | { error: string };

export function executerAutoradioDeezer(input: Record<string, unknown>, personne: string | undefined): Resultat {
  if (!personne) return { error: "The car's music is only for the person asking, from their own phone or their own thread on the site." };
  const geste = input.geste;
  if (typeof geste !== "string" || !(GESTES_DEEZER as readonly string[]).includes(geste)) return { error: "geste must be lecture, pause, suivant, precedent or chercher. Nothing was sent." };
  const texte = typeof input.texte === "string" && input.texte.trim() ? input.texte.trim() : undefined;
  if ((geste === "chercher") !== !!texte) return { error: "texte is needed with « chercher », and only with it. Nothing was sent." };
  if (texte && Array.from(texte).length > DEEZER_TEXTE_MAX) return { error: `texte is too long (${DEEZER_TEXTE_MAX} characters at most). Nothing was sent.` };
  if (!acces) return { error: "Igor's site has no paired car yet. Nothing was sent." };
  const n = acces.envoyer(personne, geste as GesteDeezer, texte);
  return { success: true, autoradios: n, message: n > 0 ? "Envoyé à l'autoradio" : "Aucun autoradio joignable" };
}
