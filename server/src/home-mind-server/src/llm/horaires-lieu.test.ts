import { describe, expect, it } from "vitest";
import { etatHoraires, faitHoraires, heureFr, jourEtMinute, lireHoraires } from "./horaires-lieu.js";

/** Un vendredi (4 décembre 2026) à l'heure de Paris. */
const paris = (h: number, m = 0, day = 4) => new Date(Date.UTC(2026, 11, day, h - 1, m));
const fait = (oh: string, h: number, m = 0, day = 4) => faitHoraires(oh, paris(h, m, day), "Europe/Paris");

describe("les horaires d'un lieu, côté serveur", () => {
  it("lit les jours, les plages, 24/7 et off", () => {
    expect(lireHoraires("24/7")).toEqual(Array.from({ length: 7 }, () => [[0, 1440]]));
    const s = lireHoraires("Mo-Fr 08:00-12:00,14:00-19:00; Sa 09:00-12:00; Su off")!;
    expect(s[0]).toEqual([[480, 720], [840, 1140]]);
    expect(s[5]).toEqual([[540, 720]]);
    expect(s[6]).toEqual([]);
    // Une règle plus loin l'emporte ; un jour que personne ne nomme est fermé ; la semaine qui tourne.
    expect(lireHoraires("Mo-Su 10:00-18:00; Tu off")![1]).toEqual([]);
    expect(lireHoraires("Tu-Sa 12:00-14:00")![0]).toEqual([]);
    expect(lireHoraires("Sa-Mo 10:00-12:00")!.map((d) => d.length)).toEqual([1, 0, 0, 0, 0, 1, 1]);
    expect(lireHoraires("Fr,Sa 18:00-02:00")![4]).toEqual([[1080, 1560]]);
  });

  it("en cas de doute, rien", () => {
    for (const oh of ["", "sunrise-sunset", "Mo-Fr 08:00-19:00; PH off", "PH 10:00-12:00", "Jan-Mar Mo-Fr 09:00-17:00", "week 1-10 Mo 09:00-17:00",
      'Mo-Fr 09:00-17:00 "sur rendez-vous"', "Mo-Fr 09:00-17:00 open", "Mo 25:00-26:00", "Mo 10:70-12:00", "Mo-Fr 09:00+", "Mo 10:00-12:00, Tu 14:00-16:00",
      "Mo[1] 10:00-12:00", "x".repeat(301), "Lu-Ve 09:00-17:00", "09h-17h"]) {
      expect(lireHoraires(oh), oh).toBeUndefined();
      expect(fait(oh, 10), oh).toBeUndefined();
    }
    expect(lireHoraires(42)).toBeUndefined();
    expect(faitHoraires("24/7", paris(10), "Nulle/Part")).toBeUndefined();
  });

  it("dit ouvert, ferme bientôt, fermé, ouvre à", () => {
    const oh = "Mo-Fr 08:00-12:00,14:00-19:00; Sa 09:00-12:00";
    expect(fait(oh, 10)).toBe("Ouvert en ce moment, jusqu'à 12 h.");
    expect(fait(oh, 18, 20)).toBe("Ferme bientôt : dans 40 min (à 19 h).");
    expect(fait(oh, 18, 15)).toBe("Ouvert en ce moment, jusqu'à 19 h.");
    expect(fait(oh, 12, 30)).toBe("Fermé en ce moment ; ouvre à 14 h.");
    expect(fait(oh, 19)).toBe("Fermé en ce moment ; ouvre demain à 9 h.");
    expect(fait(oh, 13, 0, 5)).toBe("Fermé en ce moment ; ouvre lundi à 8 h.");
    expect(fait("24/7", 3)).toBe("Ouvert en continu, jour et nuit.");
    expect(fait("Mo-Su off", 3)).toBe("Fermé en ce moment.");
    expect(fait("Mo-Su 09:30-19:30", 8)).toBe("Fermé en ce moment ; ouvre à 9 h 30.");
  });

  it("passe minuit : ouvert le samedi à 1 h par la plage du vendredi", () => {
    expect(fait("Fr 18:00-02:00", 1, 30, 5)).toBe("Ferme bientôt : dans 30 min (à 2 h).");
    expect(fait("Fr 18:00-02:00", 23)).toBe("Ouvert en ce moment, jusqu'à 2 h.");
    // Deux plages qui se touchent à minuit n'en font qu'une.
    expect(etatHoraires(lireHoraires("Fr 20:00-24:00; Sa 00:00-03:00")!, 4, 23 * 60 + 30)).toEqual({ ouvert: true, fermeDans: 210 });
  });

  it("l'heure et le jour sont ceux du fuseau de la maison", () => {
    expect(jourEtMinute(new Date(Date.UTC(2026, 11, 4, 23, 30)), "Europe/Paris")).toEqual({ jour: 5, minute: 30 });
    expect(heureFr(1170)).toBe("19 h 30");
    expect(heureFr(1440 + 540)).toBe("9 h");
  });
});
