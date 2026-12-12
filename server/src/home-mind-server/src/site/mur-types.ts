/**
 * Types partagés du mur (plan du 12 décembre 2026, morceaux 2 et 3).
 * La clé (`binary_sensor.igor_cle`) n'ouvre le mur que si son état vaut exactement "on" :
 * "off", "unavailable", "unknown", absent ou Home Assistant injoignable donnent un mur verrouillé.
 */
export type EtatCle = "on" | "off" | "inconnu";

export const ENTITE_CLE = "binary_sensor.igor_cle";

export type LireEtat = (entityId: string) => { state: string } | undefined;

export function etatCle(lire: LireEtat, entite: string = ENTITE_CLE): EtatCle {
  let s: string | undefined;
  try {
    s = lire(entite)?.state;
  } catch {
    return "inconnu";
  }
  if (s === "on") return "on";
  if (s === "off") return "off";
  return "inconnu";
}
