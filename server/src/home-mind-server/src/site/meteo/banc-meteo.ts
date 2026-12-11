/**
 * Les réponses d'igor-geo inventées pour les essais de la météo (contrat § 4.1 de la conception
 * « météo et widgets » du 11 décembre 2026). Essais seulement : aucun lieu ni personne de la maison.
 */
export function reponseComplete(sur: Record<string, unknown> = {}): Record<string, unknown> {
  const t = 2_000_000_000_000;
  return {
    ok: true,
    lieu: "Ici",
    t,
    departement: "75",
    maintenant: { temp: 12.4, ressentie: 10.1, code: 3, jour: true, humidite: 81, ventKmh: 14, rafalesKmh: 32, ventDir: 220, pression: 1012, uv: 1, visibiliteM: 24000 },
    pluie15: Array.from({ length: 8 }, (_, i) => ({ t: t + i * 900_000, mm: i === 3 ? 0.4 : 0 })),
    heures: Array.from({ length: 24 }, (_, i) => ({ t: t + i * 3_600_000, temp: 12 + (i % 5), code: 3, jour: i < 6, pluieProba: 20, pluieMm: 0.1 })),
    jours: Array.from({ length: 10 }, (_, i) => ({
      date: `2033-05-${String(18 + i).padStart(2, "0")}`, min: 8, max: 15, code: 61, pluieProba: 60, pluieMm: 3.2, uvMax: 4, rafalesMax: 45,
      lever: t + i * 86_400_000, coucher: t + i * 86_400_000 + 50_000_000,
    })),
    air: { indice: 2, aqi: 31, pm25: 8.2, pm10: 14, o3: 61, no2: 12, dominant: "o3" },
    pollens: [{ nom: "graminees", niveau: 2, grains: 34 }, { nom: "bouleau", niveau: 0, grains: 0 }],
    vigilance: null,
    sources: ["Open-Meteo (Météo-France)", "CAMS"],
    ...sur,
  };
}
