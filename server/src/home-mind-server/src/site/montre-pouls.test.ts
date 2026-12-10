import { describe, expect, it } from "vitest";
import { lireJour } from "./montre-contrat.js";

// La montre dit 255 (ou 0) quand elle n'a pas de mesure (retirée du poignet) : jamais gardé comme un pouls.
describe("un pouls de 255 n'est jamais une mesure", () => {
  it("un point du jour à 255 ou 0 garde ses autres valeurs, sans pouls ; le repos aussi", () => {
    const j = lireJour({
      v: 1, type: "jour", date: "2026-12-09", repos: 255, pas: 10, calories: null,
      points: [{ t: 1, bpm: 255, stress: 20 }, { t: 2, bpm: 0 }, { t: 3, bpm: 72 }],
    });
    expect(j).toBeDefined();
    expect(j!.points.map((p) => p.bpm)).toEqual([null, null, 72]);
    expect(j!.points[0].stress).toBe(20);
    expect(j!.repos).toBeNull();
  });
});

describe("les 255 déjà gardés dans un carnet ne comptent plus à la lecture", () => {
  it("jour : pouls des points et repos à 255 relus sans pouls ; séance : moyenne et maximum aussi", async () => {
    const { CarnetMontre } = await import("./montre-carnet.js");
    const { lireSeance } = await import("./montre-contrat.js");
    const { seance } = await import("./montre-test-kit.js");
    const T = Date.UTC(2026, 11, 7, 12);
    const c = new CarnetMontre(":memory:", { now: () => T });
    // Écrit comme le ferait un site d'avant (sans le filtre de lecture du contrat).
    const debut = Date.UTC(2026, 11, 6, 8);
    c.ecrireJour({ v: 1, type: "jour", date: "2026-12-06", repos: 255, pas: 10, calories: null,
      points: [{ t: debut, bpm: 255, stress: 20, energie: null, spo2: null, respiration: null, pas: null }] } as never);
    const { jours } = c.lireResume("2026-12-01", "2026-12-07");
    expect(jours[0].points[0].bpm).toBeNull();
    expect(jours[0].repos).toBeNull();
    const s = { ...lireSeance(seance())!, poulsMoy: 255, poulsMax: 255 };
    c.ecrireSeance(s);
    const r = c.resumes()[0];
    expect(r.poulsMoy).toBeNull();
    expect(r.poulsMax).toBeNull();
  });
});
