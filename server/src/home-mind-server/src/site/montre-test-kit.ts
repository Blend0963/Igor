/**
 * Des données de montre fabriquées pour les essais (lot G d'Igor Connect) : toutes inventées, aucune
 * mesure de personne. Les formes sont celles du contrat (connect-contrat, Wire.kt : `"v":1`, `"type"`).
 */

/** Une sortie en ligne droite vers le nord depuis (lat0, lon0), une mesure par seconde. */
export function trace(opts: { secondes: number; lat0?: number; lon0?: number; vitesse?: number; bpm?: (i: number) => number; versEst?: boolean }) {
  const { secondes, lat0 = 45.1, lon0 = 5.7, vitesse = 3 } = opts;
  const n = secondes + 1;
  const t: number[] = [], lat: number[] = [], lon: number[] = [], alt: number[] = [], bpm: number[] = [], cadence: number[] = [], v: number[] = [];
  const parDeg = 111_320;
  for (let i = 0; i < n; i++) {
    t.push(i);
    const d = i * vitesse;
    if (opts.versEst) {
      lat.push(lat0);
      lon.push(lon0 + d / (parDeg * Math.cos((lat0 * Math.PI) / 180)));
    } else {
      lat.push(lat0 + d / parDeg);
      lon.push(lon0);
    }
    alt.push(300 + 20 * Math.sin(i / 200));
    bpm.push(opts.bpm ? opts.bpm(i) : 140 + (i % 20));
    cadence.push(170);
    v.push(vitesse);
  }
  return { t, lat, lon, alt, bpm, cadence, vitesse: v, temp: [] as number[] };
}

/** Une séance du contrat (`Wire.encode(Seance)`), avec un flux fabriqué. */
export function seance(over: Record<string, unknown> = {}, flux: Record<string, unknown> = trace({ secondes: 1800 })) {
  return {
    v: 1, type: "seance", id: "s-3999999999-1100000000", sport: "course", debut: 1_796_000_000_000, dureeS: 1800,
    distanceM: 5400, dPlus: 40, dMoins: 38, calories: 420, poulsMoy: 150, poulsMax: 159, cadenceMoy: 170,
    tours: [{ debut: 1_796_000_000_000, dureeS: 600, distanceM: 1800 }, { debut: 1_796_000_600_000, dureeS: 600, distanceM: 1800 }],
    flux, fitId: "f-3999999999-1100000000",
    ...over,
  };
}

/** Une séance en salle : aucune position. */
export function seanceSalle(over: Record<string, unknown> = {}) {
  const n = 1201;
  return seance({ id: "s-3999999999-1100100000", sport: "salle", distanceM: null, dPlus: null, dMoins: null, ...over }, {
    t: Array.from({ length: n }, (_, i) => i), bpm: Array.from({ length: n }, (_, i) => 110 + (i % 30)),
  });
}

/** Un jour de suivi (`Wire.encode(Jour)`), un point par minute de `debut` pendant `minutes`. */
export function jour(date: string, debut: number, minutes = 120, over: Record<string, unknown> = {}) {
  const points = Array.from({ length: minutes }, (_, i) => ({
    t: debut + i * 60_000, bpm: 60 + (i % 7), stress: 20 + (i % 10), energie: 80 - Math.floor(i / 10), spo2: 96, respiration: 14.5, pas: i * 30,
  }));
  return { v: 1, type: "jour", date, points, repos: 52, pas: (minutes - 1) * 30, calories: 1900, ...over };
}

/** Une nuit (`Wire.encode(Nuit)`) de 23 h à 6 h 30 (heures en ms données). */
export function nuit(id: string, debut: number, over: Record<string, unknown> = {}) {
  const h = 3_600_000;
  return {
    v: 1, type: "nuit", id, debut, fin: debut + 7.5 * h, score: 78,
    phases: [
      { debut, fin: debut + 1.5 * h, type: "Leger" },
      { debut: debut + 1.5 * h, fin: debut + 3 * h, type: "Profond" },
      { debut: debut + 3 * h, fin: debut + 4 * h, type: "Paradoxal" },
      { debut: debut + 4 * h, fin: debut + 4.25 * h, type: "Eveil" },
      { debut: debut + 4.25 * h, fin: debut + 7.5 * h, type: "Leger" },
    ],
    ...over,
  };
}
