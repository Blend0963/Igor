/** Le temps qu'il fait en quelques mots, d'après le code WMO d'Open-Meteo (phrases toutes faites). */
export function conditionMeteo(code: number | null | undefined): string | undefined {
  if (code === null || code === undefined || !Number.isFinite(code)) return undefined;
  if (code === 0) return "ciel clair";
  if (code === 1) return "plutôt dégagé";
  if (code === 2) return "nuageux";
  if (code === 3) return "couvert";
  if (code === 45 || code === 48) return "brouillard";
  if (code >= 51 && code <= 57) return "bruine";
  if (code >= 61 && code <= 67) return "pluie";
  if (code >= 71 && code <= 77) return "neige";
  if (code >= 80 && code <= 82) return "averses";
  if (code === 85 || code === 86) return "averses de neige";
  if (code >= 95) return "orages";
  return undefined;
}
