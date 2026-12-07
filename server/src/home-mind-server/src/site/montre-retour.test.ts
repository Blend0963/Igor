import { describe, expect, it } from "vitest";
import { lireSeance } from "./montre-contrat.js";
import { messageRetour, retourMaison, RETOUR_POINTS_MAX, traceRetour } from "./montre-retour.js";
import { seance, seanceSalle, trace } from "./montre-test-kit.js";

// Tout est inventé : la maison, la sortie, les mesures.
const H = 3_600_000;
const DEBUT = 1_796_000_000_000;
// Une sortie de 30 min vers le nord (3 m/s : 5,4 km) depuis (45,1 ; 5,7) : elle finit vers (45,1485 ; 5,7).
const s = lireSeance(seance({ debut: DEBUT, dureeS: 1800 }))!;
const FIN = DEBUT + 1800 * 1000;
const ARRIVEE = { lat: 45.1 + 5400 / 111_320, lon: 5.7 };

describe("retourMaison : la règle du retour à la maison", () => {
  it("vrai : des positions, finie il y a moins de 2 h, le dernier point à moins de 300 m de la maison", () => {
    expect(retourMaison(s, ARRIVEE, FIN + 60_000)).toBe(true);
    expect(retourMaison(s, { lat: ARRIVEE.lat + 250 / 111_320, lon: ARRIVEE.lon }, FIN + H)).toBe(true);
    expect(retourMaison(s, ARRIVEE, FIN + 2 * H - 1)).toBe(true);
  });
  it("faux : finie depuis 2 h ou plus", () => {
    expect(retourMaison(s, ARRIVEE, FIN + 2 * H)).toBe(false);
    expect(retourMaison(s, ARRIVEE, FIN + 30 * H)).toBe(false);
  });
  it("faux : le dernier point à 300 m ou plus de la maison (le départ près de la maison ne compte pas)", () => {
    expect(retourMaison(s, { lat: ARRIVEE.lat + 320 / 111_320, lon: ARRIVEE.lon }, FIN + 60_000)).toBe(false);
    expect(retourMaison(s, { lat: 45.1, lon: 5.7 }, FIN + 60_000)).toBe(false);
  });
  it("faux : sans positions, sans maison, ou une séance qui finirait dans le futur", () => {
    expect(retourMaison(lireSeance(seanceSalle())!, ARRIVEE, FIN)).toBe(false);
    expect(retourMaison(s, undefined, FIN + 60_000)).toBe(false);
    expect(retourMaison(s, ARRIVEE, FIN - H)).toBe(false);
  });
  it("le dernier point AVEC une position compte (les dernières secondes sans GPS sont sautées)", () => {
    const f = trace({ secondes: 1800 });
    const lat = f.lat.map((v, i) => (i > 1700 ? null : v)), lon = f.lon.map((v, i) => (i > 1700 ? null : v));
    const x = lireSeance(seance({ debut: DEBUT, dureeS: 1800 }, { ...f, lat, lon }))!;
    const fin1700 = { lat: 45.1 + 1700 * 3 / 111_320, lon: 5.7 };
    expect(retourMaison(x, fin1700, FIN + 60_000)).toBe(true);
  });
});

describe("le tracé envoyé au mur", () => {
  it("300 points au plus, le premier et le dernier gardés, arrondis à 5 décimales", () => {
    const p = traceRetour(s);
    expect(p.length).toBeLessThanOrEqual(RETOUR_POINTS_MAX);
    expect(p.length).toBeGreaterThan(100);
    expect(p[0]).toEqual([45.1, 5.7]);
    expect(p[p.length - 1]).toEqual([Math.round(ARRIVEE.lat * 1e5) / 1e5, 5.7]);
    for (const [a, o] of p) {
      expect(Math.round(a * 1e5) / 1e5).toBe(a);
      expect(Math.round(o * 1e5) / 1e5).toBe(o);
    }
  });
  it("un tracé court est gardé entier, sans les points sans position", () => {
    const f = trace({ secondes: 9 });
    const lat = f.lat.map((v, i) => (i === 3 ? null : v));
    const x = lireSeance(seance({ debut: DEBUT, dureeS: 9 }, { ...f, lat }))!;
    expect(traceRetour(x)).toHaveLength(9);
  });
  it("le message : `kind` et `points`, AUCUN autre champ (ni pouls, ni durée, ni distance, ni sport, ni nom)", () => {
    const m = messageRetour(s);
    expect(Object.keys(m).sort()).toEqual(["kind", "points"]);
    expect(m.kind).toBe("retour");
    expect(m.points).toEqual(traceRetour(s));
    const texte = JSON.stringify(m);
    for (const mot of ["bpm", "pouls", "duree", "distance", "sport", "course", "calories", "nom", "debut", "t\""]) expect(texte).not.toContain(mot);
  });
});
