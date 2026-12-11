/**
 * La météo du moment `journee` : « maintenant » (température, ciel) séparé de « ce qui arrive »
 * (pluie probable, avec son heure, à l'heure de la maison). Pur ; données inventées.
 */
import { describe, expect, it } from "vitest";
import { lireMeteo, type Meteo } from "../meteo/contrat.js";
import { reponseComplete } from "../meteo/banc-meteo.js";
import { meteoJournee, SEUIL_PLUIE } from "./meteo-journee.js";

const H = 3_600_000;
const PARIS = "Europe/Paris";
// 18 mai 2033, 21:00 UTC = 23:00 à Paris.
const SOIR = Date.UTC(2033, 4, 18, 21, 0, 0);
// 18 mai 2033, 08:00 UTC = 10:00 à Paris.
const MATIN = Date.UTC(2033, 4, 18, 8, 0, 0);

function meteo(now: number, probas: number[], o: { code?: number; jours?: Array<{ date: string; pluieProba: number }> } = {}): Meteo {
  const debut = now - (now % H); // l'heure en cours
  return lireMeteo(200, reponseComplete({
    t: now,
    maintenant: { temp: 5.2, code: o.code ?? 0, jour: false },
    heures: probas.map((p, i) => ({ t: debut + i * H, temp: 5, code: 0, jour: false, pluieProba: p, pluieMm: 0 })),
    jours: (o.jours ?? [{ date: "2033-05-18", pluieProba: 85 }, { date: "2033-05-19", pluieProba: 10 }]).map((j) => ({
      date: j.date, min: 2, max: 9, code: 61, pluieProba: j.pluieProba, pluieMm: 3, uvMax: 1, rafalesMax: 20, lever: null, coucher: null,
    })),
  }))!;
}

describe("la météo de la journée : maintenant, puis ce qui arrive", () => {
  it("ciel clair maintenant, pluie probable vers 3 h (heure de la maison) : deux parties séparées", () => {
    // 23 h, 0 h, 1 h, 2 h à 10 % ; 3 h à 85 %.
    const j = meteoJournee(meteo(SOIR, [10, 10, 10, 10, 85, 90]), SOIR, PARIS);
    expect(j.maintenant).toBe("5°, ciel clair");
    expect(j.temp).toBe("5°");
    expect(j.aVenir).toBe("pluie probable vers 3 h");
    expect(j.donnees).toContain("Maintenant : 5 °C, ciel clair");
    expect(j.donnees).toContain("À venir : pluie probable vers 3 h (85 %)");
    // Aucune ligne ne mêle le ciel de maintenant et la pluie à venir, et le pourcentage du jour ne sort plus.
    for (const l of j.donnees) expect(/ciel clair/.test(l) && /pluie/.test(l)).toBe(false);
    expect(j.donnees.join("\n")).not.toMatch(/pluie 85 %/);
  });

  it("l'heure est celle de la maison, pas celle de la machine (UTC)", () => {
    const j = meteoJournee(meteo(SOIR, [10, 10, 10, 10, 85]), SOIR, "UTC");
    expect(j.aVenir).toBe("pluie probable vers 1 h");
  });

  it(`seuil : ${SEUIL_PLUIE} % ou plus ; en dessous, rien n'est annoncé`, () => {
    expect(meteoJournee(meteo(MATIN, [10, 49, 49]), MATIN, PARIS).aVenir).toBeUndefined();
    expect(meteoJournee(meteo(MATIN, [10, 50]), MATIN, PARIS).aVenir).toBe("pluie probable vers 11 h");
  });

  it("au-delà des 12 prochaines heures, rien (le jour : la journée de demain n'est pas dite)", () => {
    const probas = Array.from({ length: 24 }, (_, i) => (i >= 13 ? 90 : 10));
    const j = meteoJournee(meteo(MATIN, probas, { jours: [{ date: "2033-05-18", pluieProba: 90 }, { date: "2033-05-19", pluieProba: 90 }] }), MATIN, PARIS);
    expect(j.aVenir).toBeUndefined();
    expect(j.donnees).toContain("À venir : pas de pluie probable dans les 12 prochaines heures");
  });

  it("le soir, sans pluie dans les 12 h : la journée de demain si elle est pluvieuse", () => {
    const j = meteoJournee(meteo(SOIR, Array(24).fill(10), { jours: [{ date: "2033-05-18", pluieProba: 10 }, { date: "2033-05-19", pluieProba: 80 }] }), SOIR, PARIS);
    expect(j.aVenir).toBe("pluie probable demain");
    expect(j.donnees).toContain("À venir : pluie probable demain (80 %)");
  });

  it("dans l'heure en cours : « dans l'heure » ; s'il pleut déjà, rien de plus", () => {
    expect(meteoJournee(meteo(MATIN, [70]), MATIN, PARIS).aVenir).toBe("pluie probable dans l'heure");
    const pluie = meteoJournee(meteo(MATIN, [70, 70], { code: 61 }), MATIN, PARIS);
    expect(pluie.maintenant).toBe("5°, pluie");
    expect(pluie.aVenir).toBeUndefined();
  });

  it("une heure passée ne compte pas", () => {
    const m = meteo(MATIN, [10]);
    const passee = { ...m, heures: [{ t: MATIN - 2 * H, temp: 5, code: 0, jour: true, pluieProba: 90, pluieMm: 1 }, ...m.heures] };
    expect(meteoJournee(passee, MATIN, PARIS).aVenir).toBeUndefined();
  });

  it("sans météo : rien", () => {
    expect(meteoJournee(null, MATIN, PARIS)).toEqual({ donnees: [], cle: "" });
  });
});
