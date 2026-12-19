/**
 * Le plein saisi sur l'autoradio ou le téléphone (croquis 147, D ; conception du 19 décembre 2026 dans l'atelier).
 *
 * `data` est exactement `{litres: 0,1..100, prix_litre?: 0..4, km: entier 0..999 999}` (les bornes du script de
 * la maison). Le site lance le script que `voiture.json` donne dans `plein_script` (un `script.*`, vérifié au
 * chargement et encore ici) par `script.turn_on` avec `{variables: {km, litres, prix_litre?}}`, et rien d'autre.
 * Refus durables (400 « non réglé ») : pas de voiture.json, pas de `plein_script`. Seule la maison injoignable
 * (502) est passagère. Le journal ne dit jamais une valeur ni le nom du script.
 */
import { z } from "zod";
import type { HaGate } from "./router.js";
import type { VoitureReglages } from "./app-voiture.js";

export const SCRIPT_PLEIN = /^script\.[a-z0-9_]{1,80}$/;
export const PLEIN_PAR_MINUTE: Array<[number, number]> = [[3, 60_000]];
export const PLEIN_PAR_JOUR: Array<[number, number]> = [[20, 86_400_000]];

export const pleinSchema = z.object({
  litres: z.number().min(0.1).max(100),
  prix_litre: z.number().min(0).max(4).optional(),
  km: z.number().int().min(0).max(999_999),
}).strict();
export type Plein = z.infer<typeof pleinSchema>;

export type ResultatPlein =
  | { ok: true }
  | { ok: false; status: 400 | 502; error: "non réglé" | "maison injoignable"; cause: string };

/** Lance le script du plein. Ne lève jamais. */
export async function faitPlein(ha: Pick<HaGate, "call">, reglages: VoitureReglages | undefined, p: Plein): Promise<ResultatPlein> {
  if (!reglages) return { ok: false, status: 400, error: "non réglé", cause: "voiture.json absent ou illisible" };
  const script = reglages.plein_script;
  if (!script || !SCRIPT_PLEIN.test(script)) return { ok: false, status: 400, error: "non réglé", cause: "voiture.json n'a pas « plein_script »" };
  const variables: Record<string, number> = { km: p.km, litres: Math.round(p.litres * 100) / 100 };
  if (p.prix_litre !== undefined) variables.prix_litre = Math.round(p.prix_litre * 1000) / 1000;
  try {
    await ha.call("script", "turn_on", [script], { variables });
  } catch {
    return { ok: false, status: 502, error: "maison injoignable", cause: "Home Assistant n'a pas lancé le script du plein" };
  }
  return { ok: true };
}
