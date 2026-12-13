/**
 * « Annuler » (la pièce commandes) : le service qui remet un état d'avant, et si cette remise serait une action
 * lourde (site/mur/lourdes.ts). À part pour être lu par pieces/agir.ts et pieces/resolveurs-base.ts sans cycle.
 */
import { questionLourde } from "../site/mur/lourdes.js";
import type { EtatAvant } from "./actions.js";

/** Vrai quand remettre cet état serait une action lourde (site/mur/lourdes.ts) : jamais par « Annuler », d'un toucher. */
export function remiseLourde(e: EtatAvant): boolean {
  const s = serviceQuiRemet(e);
  return !s || questionLourde({ service: s, entites: [e.entite] }) !== undefined;
}

/** Le service qui remet un état d'avant (on/off, ouvert/fermé). */
export function serviceQuiRemet(e: EtatAvant): string | undefined {
  const d = e.entite.slice(0, e.entite.indexOf("."));
  if (e.etat === "on" || e.etat === "off") return ["light", "switch", "fan", "input_boolean", "media_player", "climate", "humidifier"].includes(d) ? `${d}.turn_${e.etat}` : undefined;
  if (d === "cover" && (e.etat === "open" || e.etat === "closed")) return e.etat === "open" ? "cover.open_cover" : "cover.close_cover";
  return undefined;
}

