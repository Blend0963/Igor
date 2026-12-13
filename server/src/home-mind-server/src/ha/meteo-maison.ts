/**
 * L'entité météo de la MAISON, choisie par une règle fixe (défaut 1 de la toile : la météo prise au hasard).
 * Une maison peut avoir plusieurs `weather.*` (celle de la voiture, d'un autre lieu, d'un service en double) :
 * prendre la première venue donnait la météo d'ailleurs. Ordre :
 *   1. `weather.home`, `weather.forecast_home`, `weather.maison`, `weather.forecast_maison` ;
 *   2. celle dont le nom (friendly_name) est celui de `zone.home` ;
 *   3. la seule qui reste une fois écartées celles d'un véhicule ou d'un appareil qui bouge ;
 *   4. sinon aucune : mieux vaut ne rien dire que la météo d'ailleurs.
 */
export interface EtatMeteo {
  entity_id: string;
  state?: string;
  attributes?: Record<string, unknown>;
}

const NOMS_MAISON = ["weather.home", "weather.forecast_home", "weather.maison", "weather.forecast_maison"];
const AILLEURS = /(voiture|car|auto|vehicule|vehicle|telephone|phone|travail|work|bureau|office|vacances|holiday)/;

const plie = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function meteoDeLaMaison<T extends EtatMeteo>(etats: readonly T[]): T | undefined {
  const meteos = etats.filter((e) => e.entity_id.startsWith("weather."));
  for (const id of NOMS_MAISON) {
    const e = meteos.find((m) => m.entity_id === id);
    if (e) return e;
  }
  const zone = etats.find((e) => e.entity_id === "zone.home");
  const nomZone = typeof zone?.attributes?.friendly_name === "string" ? plie(zone.attributes.friendly_name) : "";
  if (nomZone) {
    const e = meteos.find((m) => typeof m.attributes?.friendly_name === "string" && plie(m.attributes.friendly_name) === nomZone);
    if (e) return e;
  }
  const restent = meteos.filter((m) => !AILLEURS.test(plie(`${m.entity_id} ${String(m.attributes?.friendly_name ?? "")}`)));
  return restent.length === 1 ? restent[0] : undefined;
}
