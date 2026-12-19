/** Le résumé d'un trajet envoyé au téléphone quand la voiture reste arrêtée (chantier du 17 décembre 2026). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESUME_DELAI_MS, ResumeTrajet, texteResume } from "./trajet-resume.js";

const trajet = (o: Record<string, number | boolean | null> = {}) =>
  ({ id: 1, active: false, distance_km: 12.4, duration_min: 18.2, driving_min: 16, fuel_l: 0.92, l100: 7.4, ...o });

function monter(marche = false) {
  const envois: Array<{ to: string; title: string; text: string }> = [];
  const etat = { marche };
  const r = new ResumeTrajet({
    telephones: (owner) => (owner === "camille" ? ["tel-1", "tel-2"] : []),
    notify: (to, title, text) => { envois.push({ to, title, text }); return 1; },
    enMarche: () => etat.marche,
    log: () => {},
  });
  return { r, envois, etat };
}

describe("le texte du résumé", () => {
  it("distance, durée et carburant en français", () => {
    expect(texteResume([trajet()])).toBe("12,4 km en 18 min · environ 0,9 L de gazole (7,4 L/100)");
  });
  it("au-delà d'une heure, en heures et minutes ; sans carburant connu, sans la phrase", () => {
    expect(texteResume([trajet({ duration_min: 75, fuel_l: null, l100: null })])).toBe("12,4 km en 1 h 15");
  });
  it("deux morceaux (le trajet repris) s'additionnent", () => {
    expect(texteResume([trajet(), trajet({ id: 2, distance_km: 5, duration_min: 7, fuel_l: 0.4, l100: 8 })])).toBe("17,4 km en 25 min · environ 1,3 L de gazole (7,6 L/100)");
  });
  it("un trajet nul (moins de 100 m) ne dit rien", () => {
    expect(texteResume([trajet({ distance_km: 0.05 })])).toBe("");
  });
});

describe("l'envoi après le délai", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("rien avant le délai, puis une notification à chaque téléphone du propriétaire", () => {
    const { r, envois } = monter();
    r.trajet("camille", trajet());
    vi.advanceTimersByTime(RESUME_DELAI_MS - 1000);
    expect(envois).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(envois.map((e) => e.to)).toEqual(["tel-1", "tel-2"]);
    expect(envois[0].title).toBe("Trajet terminé");
  });

  it("le moteur repart pendant le délai (« reprendre le trajet ») : attendu, puis un seul résumé des deux", () => {
    const { r, envois, etat } = monter();
    r.trajet("camille", trajet());
    vi.advanceTimersByTime(60_000);
    etat.marche = true;
    vi.advanceTimersByTime(RESUME_DELAI_MS);
    expect(envois).toEqual([]);
    etat.marche = false;
    r.trajet("camille", trajet({ id: 2, distance_km: 5, duration_min: 7, fuel_l: 0.4, l100: 8 }));
    vi.advanceTimersByTime(RESUME_DELAI_MS);
    expect(envois).toHaveLength(2);
    expect(envois[0].text).toContain("17,4 km");
  });

  it("le même trajet reçu deux fois n'est compté qu'une fois", () => {
    const { r, envois } = monter();
    r.trajet("camille", trajet());
    r.trajet("camille", trajet());
    vi.advanceTimersByTime(RESUME_DELAI_MS);
    expect(envois[0].text.startsWith("12,4 km")).toBe(true);
  });

  it("sans propriétaire ou sans téléphone : rien", () => {
    const { r, envois } = monter();
    r.trajet(undefined, trajet());
    r.trajet("dominique", trajet());
    vi.advanceTimersByTime(RESUME_DELAI_MS * 2);
    expect(envois).toEqual([]);
  });

  it("le téléphone a déjà dit ce trajet (croquis 147) : rien n'est envoyé ; sinon le résumé part", () => {
    const vus: Array<[number, number]> = [];
    const envois: string[] = [];
    const r = new ResumeTrajet({
      telephones: () => ["tel-1"], notify: (to) => { envois.push(to); return 1; }, enMarche: () => false,
      dejaDit: (_o, debut, fin) => { vus.push([debut, fin]); return debut === 1000; },
    });
    r.trajet("camille", trajet({ id: 1, start: 1000, end: 9000 }));
    r.trajet("camille", trajet({ id: 2, start: 9500, end: 12000 }));
    vi.advanceTimersByTime(RESUME_DELAI_MS);
    expect(vus).toEqual([[1000, 12000]]);
    expect(envois).toEqual([]);
    r.trajet("bob", trajet({ id: 3, start: 50_000, end: 90_000 }));
    vi.advanceTimersByTime(RESUME_DELAI_MS);
    expect(envois).toEqual(["tel-1"]);
  });
});
