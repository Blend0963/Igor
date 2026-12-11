import { describe, expect, it } from "vitest";
import { charge, distancesCumulees, meilleursTemps, objectifs, portions, records, resumeDe, semaine, tempsParZone, zoneDe, type SeanceCalcul } from "./montre-calculs.js";
import { lireSeance, type FluxContrat } from "./montre-contrat.js";
import { seance, seanceSalle, trace } from "./montre-test-kit.js";

const TZ = "Europe/Paris";
const J = 86_400_000;
const midi = (date: string) => Date.parse(`${date}T11:00:00Z`);

describe("les zones et le temps par zone", () => {
  it("les zones du plan (comme Zones.kt) : < 60 %, 60–70, 70–80, 80–90, ≥ 90 %", () => {
    expect(zoneDe(119, 200)).toBe(1);
    expect(zoneDe(120, 200)).toBe(2);
    expect(zoneDe(140, 200)).toBe(3);
    expect(zoneDe(160, 200)).toBe(4);
    expect(zoneDe(180, 200)).toBe(5);
  });
  it("le temps par zone se lit dans le flux ; les trous de plus de 30 s ne comptent pas", () => {
    const f: FluxContrat = { t: [0, 10, 20, 100, 110], lat: [], lon: [], alt: [], bpm: [100, 150, 190, 190, 150], cadence: [], vitesse: [], temp: [], puissance: [] };
    // 0→10 en zone 1, 10→20 en zone 3 (150/200 = 75 %), 20→100 coupé à 30 s en zone 5, 100→110 en zone 5.
    expect(tempsParZone(f, 200)).toEqual([10, 0, 10, 0, 40]);
  });
});

describe("distances et meilleurs temps", () => {
  it("la distance cumulée suit les positions (3 m/s pendant 1 800 s ≈ 5,4 km)", () => {
    const d = distancesCumulees(lireSeance(seance())!.flux);
    expect(d[d.length - 1]).toBeGreaterThan(5350);
    expect(d[d.length - 1]).toBeLessThan(5450);
  });
  it("sans position, la vitesse donne la distance", () => {
    const f: FluxContrat = { t: [0, 10, 20], lat: [], lon: [], alt: [], bpm: [], cadence: [], vitesse: [2, 2, 2], temp: [], puissance: [] };
    expect(distancesCumulees(f)).toEqual([0, 20, 40]);
  });
  it("le meilleur temps sur 1 km et 5 km ; 10 km absent sur une sortie de 5,4 km", () => {
    const f = lireSeance(seance())!.flux;
    const m = meilleursTemps(f.t, distancesCumulees(f));
    expect(m["1000"]).toBeGreaterThanOrEqual(333);
    expect(m["1000"]).toBeLessThanOrEqual(335);
    expect(m["5000"]).toBeGreaterThan(1660);
    expect(m["10000"]).toBeNull();
  });
});

const calc = (over: Record<string, unknown> = {}, flux?: Record<string, unknown>, zonesMax = 190): SeanceCalcul => {
  const s = lireSeance(flux ? seance(over, flux) : seance(over))!;
  return { resume: resumeDe(s, zonesMax), flux: s.flux };
};

describe("les records", () => {
  it("par sport : la plus longue distance, la plus longue durée, le plus grand D+, les meilleurs temps", () => {
    const a = calc({ id: "s-1-1", debut: midi("2026-12-01"), distanceM: 5400, dPlus: 40 });
    const b = calc({ id: "s-1-2", debut: midi("2026-12-03"), distanceM: 10800, dureeS: 3600, dPlus: 90 }, trace({ secondes: 3600, vitesse: 3 }));
    const c = calc({ id: "s-1-3", sport: "velo", debut: midi("2026-12-04"), distanceM: 30000, dPlus: 300 }, trace({ secondes: 3600, vitesse: 8.4 }));
    const r = records([a.resume, b.resume, c.resume]);
    const course = r.find((x) => x.sport === "course")!;
    expect(course.distanceM).toEqual({ valeur: 10800, seance: "s-1-2" });
    expect(course.dureeS).toEqual({ valeur: 3600, seance: "s-1-2" });
    expect(course.dPlus).toEqual({ valeur: 90, seance: "s-1-2" });
    expect(course.temps["10000"]?.seance).toBe("s-1-2");
    expect(r.find((x) => x.sport === "velo")!.distanceM?.seance).toBe("s-1-3");
  });
});

describe("la charge sur 7 et 28 jours", () => {
  it("minutes × poids de zone (1 à 5), les séances des 7 et 28 derniers jours", () => {
    // 1 800 s à 140-159 bpm avec un maximum de 190 : 140/190 = 74 % (zone 3) à 159/190 = 84 % (zone 4).
    const a = calc({ id: "s-1-1", debut: midi("2026-12-06") });
    const b = calc({ id: "s-1-2", debut: midi("2026-11-20") });
    const c = calc({ id: "s-1-3", debut: midi("2026-10-01") });
    const ch = charge([a.resume, b.resume, c.resume], "2026-12-07", TZ);
    const une = a.resume.zonesS.reduce((s, sec, i) => s + (sec / 60) * (i + 1), 0);
    expect(ch.j7).toBe(Math.round(une));
    expect(ch.j28).toBe(Math.round(2 * une));
    expect(ch.ratio).toBeCloseTo(une / ((2 * une) / 4), 1);
    expect(charge([], "2026-12-07", TZ)).toEqual({ j7: 0, j28: 0, ratio: null });
  });
  it("une séance sans pouls compte à son pouls moyen, sinon en zone 1", () => {
    const salle = lireSeance(seanceSalle({ debut: midi("2026-12-06"), poulsMoy: null }))!;
    const r = resumeDe({ ...salle, flux: { ...salle.flux, bpm: [] } }, 190);
    expect(charge([r], "2026-12-07", TZ).j7).toBe(Math.round(salle.dureeS / 60));
  });
});

describe("les portions", () => {
  it("un tronçon commun de deux traces fabriquées est trouvé, avec le meilleur temps", () => {
    // Deux sorties vers le nord depuis le même point, à 3 et 4 m/s, puis une vers l'est (rien en commun).
    const a = calc({ id: "s-1-1" }, trace({ secondes: 600, vitesse: 3 }));
    const b = calc({ id: "s-1-2" }, trace({ secondes: 600, vitesse: 4, bpm: () => 150 }));
    const est = calc({ id: "s-1-3" }, trace({ secondes: 600, vitesse: 3, versEst: true, lat0: 45.2 }));
    const p = portions([a, b, est]);
    expect(p.length).toBeGreaterThanOrEqual(1);
    const premiere = p[0];
    expect(premiere.longueurM).toBeGreaterThanOrEqual(300);
    expect(premiere.passages.map((x) => x.seance).sort()).toEqual(["s-1-1", "s-1-2"]);
    expect(premiere.meilleur.seance).toBe("s-1-2");
    for (const x of premiere.passages) expect(x.a).toBeGreaterThan(x.de);
  });
  it("aucune portion sans positions ni sans second passage", () => {
    const a = calc({ id: "s-1-1" }, trace({ secondes: 600 }));
    expect(portions([a])).toEqual([]);
    const salle = lireSeance(seanceSalle())!;
    expect(portions([a, { resume: resumeDe(salle, 190), flux: salle.flux }])).toEqual([]);
  });
  it("une boucle (départ et arrivée au même endroit) : le passage dure toute la boucle, jamais quelques secondes", () => {
    // Un carré de 4 × 500 m parcouru à 3 m/s, deux fois (deux séances) : départ = arrivée.
    const carre = (id: string, vitesse: number) => {
      const t: number[] = [], lat: number[] = [], lon: number[] = [];
      const k = 111_320, kx = k * Math.cos((45.1 * Math.PI) / 180), cote = 500, n = Math.round((4 * cote) / vitesse);
      for (let i = 0; i <= n; i++) {
        const d = i * vitesse, c = Math.floor(d / cote) % 4, r = d - Math.floor(d / cote) * cote;
        const [x, y] = c === 0 ? [r, 0] : c === 1 ? [cote, r] : c === 2 ? [cote - r, cote] : [0, cote - r];
        t.push(i); lat.push(45.1 + y / k); lon.push(5.7 + x / kx);
      }
      return calc({ id, dureeS: n, distanceM: 4 * cote }, { t, lat, lon });
    };
    const p = portions([carre("s-1-1", 3), carre("s-1-2", 2.5)]);
    expect(p.length).toBeGreaterThanOrEqual(1);
    for (const x of p) for (const pa of x.passages) {
      // Le passage couvre (à peu près) la longueur de la portion à la vitesse de sa séance.
      const v = pa.seance === "s-1-1" ? 3 : 2.5;
      expect(pa.tempsS * v, JSON.stringify(pa)).toBeGreaterThan(0.75 * x.longueurM);
    }
  });

  it("pour une séance : seulement les portions qu'elle parcourt", () => {
    const a = calc({ id: "s-1-1" }, trace({ secondes: 600 }));
    const b = calc({ id: "s-1-2" }, trace({ secondes: 600, vitesse: 4 }));
    const c = calc({ id: "s-1-3" }, trace({ secondes: 600, versEst: true, lat0: 46 }));
    const d = calc({ id: "s-1-4" }, trace({ secondes: 600, versEst: true, lat0: 46, vitesse: 4 }));
    expect(portions([a, b, c, d], "s-1-3").every((p) => p.passages.some((x) => x.seance === "s-1-3"))).toBe(true);
    expect(portions([a, b, c, d], "s-1-3").length).toBeGreaterThanOrEqual(1);
  });
});

describe("objectifs et semaine", () => {
  it("les pas du jour et les km de la semaine (lundi à dimanche), contre les objectifs", () => {
    const a = calc({ id: "s-1-1", debut: midi("2026-12-07"), distanceM: 5000 }).resume;
    const b = calc({ id: "s-1-2", debut: midi("2026-12-05"), distanceM: 8000 }).resume;
    const jours = [{ date: "2026-12-07", pas: 8412 }, { date: "2026-12-06", pas: 12000 }];
    expect(objectifs({ objectifPas: 10000, objectifKmSemaine: 30 }, [a, b], jours, "2026-12-07", TZ)).toEqual({
      pas: { objectif: 10000, fait: 8412, date: "2026-12-07" },
      // Le 7 décembre 2026 est un lundi : seule la séance du jour compte.
      kmSemaine: { objectif: 30, fait: 5, debut: "2026-12-07" },
    });
    expect(objectifs({}, [a], jours, "2026-12-07", TZ)).toEqual({ pas: null, kmSemaine: null });
  });
  it("la semaine : 7 jours finissant au jour dit, avec le sommeil de la nuit qui finit ce jour-là", () => {
    const nuits = [{ id: "n", debut: Date.parse("2026-12-06T22:00:00Z"), fin: Date.parse("2026-12-07T05:30:00Z"), dureeMin: 450 }];
    const w = semaine([{ date: "2026-12-07", pas: 8412, repos: 52 }], nuits, "2026-12-07", TZ);
    expect(w).toHaveLength(7);
    expect(w[0].date).toBe("2026-12-01");
    expect(w[6]).toEqual({ date: "2026-12-07", pas: 8412, repos: 52, sommeilMin: 450 });
    expect(w[5]).toEqual({ date: "2026-12-06", pas: null, repos: null, sommeilMin: null });
    void J;
  });
});

describe("les bornes des points d'un jour", () => {
  it("de minuit local de la veille à minuit local du surlendemain, dans le fuseau de la maison", async () => {
    const { jourDansSesBornes, minuitLocal } = await import("./montre-calculs.js");
    // Paris en hiver : minuit local du 6 décembre = 5 décembre 23 h UTC.
    expect(minuitLocal("2026-12-06", TZ)).toBe(Date.parse("2026-12-05T23:00:00Z"));
    // Paris en été : UTC+2.
    expect(minuitLocal("2026-07-14", TZ)).toBe(Date.parse("2026-07-13T22:00:00Z"));
    const debut = minuitLocal("2026-12-05", TZ), fin = minuitLocal("2026-12-08", TZ);
    const p = (t: number) => ({ t, bpm: 60, stress: null, energie: null, spo2: null, respiration: null, pas: null });
    expect(jourDansSesBornes("2026-12-06", [p(debut), p(fin), p(midi("2026-12-06"))], TZ)).toBe(true);
    expect(jourDansSesBornes("2026-12-06", [p(debut - 1)], TZ)).toBe(false);
    expect(jourDansSesBornes("2026-12-06", [p(fin + 1)], TZ)).toBe(false);
    expect(jourDansSesBornes("2026-12-06", [p(0)], TZ)).toBe(false);
    expect(jourDansSesBornes("2026-12-06", [], TZ)).toBe(true);
  });
});
