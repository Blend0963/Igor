/**
 * Le recalage du kilométrage depuis l'autoradio (`POST /site/app/voiture/file`, `kind: "kilometrage"`,
 * site/app-voiture.ts) : `data` est exactement `{km}`, un entier de 0 à 2 000 000.
 *
 * Le site règle l'entité que `voiture.json` donne dans `recaler_km` (un `input_number.*`, vérifié au
 * chargement et encore ici) par `input_number.set_value`, et rien d'autre. Avant l'appel, il lit l'état
 * de l'entité. Les refus durables sont des 400, pour que l'application mette l'élément de côté au lieu
 * de bloquer sa file (trajets compris) : le recalage n'est pas réglé (voiture.json absent, pas de
 * `recaler_km`, entité absente de Home Assistant : 400 « non réglé ») ou la valeur sort des bornes de
 * l'entité (`min`, `max` : 400 « hors bornes »). Seule la maison injoignable (502) est passagère.
 * Le journal ne dit jamais la valeur ni le nom de l'entité.
 */
import { z } from "zod";
import type { HaGate } from "./router.js";
import type { VoitureReglages } from "./app-voiture.js";
import { KILOMETRAGE } from "./voiture-relais.js";

export const KM_MAX = 2_000_000;
/**
 * Par appareil, en plus des quotas de la file : trois essais par minute (comptés avant l'appel, même
 * s'il échoue) et vingt recalages faits par jour (comptés après un succès seulement : des 502 répétés
 * n'épuisent pas le jour).
 */
export const KILOMETRAGE_PAR_MINUTE: Array<[number, number]> = [[3, 60_000]];
export const KILOMETRAGE_PAR_JOUR: Array<[number, number]> = [[20, 86_400_000]];

export const kilometrageSchema = z.object({ km: z.number().int().min(0).max(KM_MAX) }).strict();

export type Recalage =
  | { ok: true }
  | { ok: false; status: 400 | 502; error: "hors bornes" | "maison injoignable" | "non réglé"; cause: string };

/** Les bornes que l'entité annonce (attributs `min` et `max`), quand ce sont des nombres. */
function borne(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Règle le kilométrage de la maison à `km`. Ne lève jamais. */
export async function recaleKilometrage(ha: Pick<HaGate, "states" | "call">, reglages: VoitureReglages | undefined, km: number): Promise<Recalage> {
  if (!reglages) return { ok: false, status: 400, error: "non réglé", cause: "voiture.json absent ou illisible" };
  const entite = reglages.recaler_km;
  // Deuxième verrou (le premier est au chargement de voiture.json) : rien d'autre qu'un input_number.
  if (!entite || !KILOMETRAGE.test(entite)) return { ok: false, status: 400, error: "non réglé", cause: "voiture.json n'a pas « recaler_km »" };
  let etat: Awaited<ReturnType<typeof ha.states>>[number] | undefined;
  try {
    etat = (await ha.states()).find((s) => s.entity_id === entite);
  } catch {
    return { ok: false, status: 502, error: "maison injoignable", cause: "les états de Home Assistant n'ont pas été lus" };
  }
  if (!etat) return { ok: false, status: 400, error: "non réglé", cause: "l'entité à régler n'existe pas dans Home Assistant" };
  const min = borne(etat.attributes?.min);
  const max = borne(etat.attributes?.max);
  if ((min !== undefined && km < min) || (max !== undefined && km > max)) {
    return { ok: false, status: 400, error: "hors bornes", cause: "la valeur sort des bornes de l'entité de Home Assistant" };
  }
  try {
    await ha.call("input_number", "set_value", [entite], { value: km });
  } catch {
    return { ok: false, status: 502, error: "maison injoignable", cause: "Home Assistant n'a pas réglé le kilométrage" };
  }
  return { ok: true };
}
