import { describe, expect, it } from "vitest";
import { ajouterJours, jourSemaine, lireLocale, versLocal, versUtc, ecrireLocale } from "./temps.js";

const TZ = "Europe/Paris";

describe("Agenda : l'heure de la maison", () => {
  it("convertit une heure locale en instant, été comme hiver", () => {
    expect(new Date(versUtc({ a: 2026, m: 12, j: 11, h: 15, mi: 0 }, TZ)).toISOString()).toBe("2026-12-11T14:00:00.000Z");
    expect(new Date(versUtc({ a: 2026, m: 7, j: 14, h: 15, mi: 0 }, TZ)).toISOString()).toBe("2026-07-14T13:00:00.000Z");
  });

  it("passe les changements d'heure sans décaler l'heure murale", () => {
    // 29 mars 2026 : 02:00 → 03:00 ; 25 octobre 2026 : 03:00 → 02:00.
    expect(new Date(versUtc({ a: 2026, m: 3, j: 29, h: 9, mi: 30 }, TZ)).toISOString()).toBe("2026-03-29T07:30:00.000Z");
    expect(new Date(versUtc({ a: 2026, m: 10, j: 25, h: 9, mi: 30 }, TZ)).toISOString()).toBe("2026-10-25T08:30:00.000Z");
    // Une heure qui n'existe pas (02:30 le 29 mars) tombe sur l'heure d'après, jamais sur la veille.
    const trou = versLocal(versUtc({ a: 2026, m: 3, j: 29, h: 2, mi: 30 }, TZ), TZ);
    expect(trou.j).toBe(29);
    expect(trou.h).toBe(3);
  });

  it("relit un instant en heure locale, avec le jour de la semaine (1 = lundi)", () => {
    const l = versLocal(Date.parse("2026-12-10T08:41:00Z"), TZ);
    expect(l).toMatchObject({ a: 2026, m: 12, j: 10, h: 9, mi: 41 });
    expect(jourSemaine(l)).toBe(4);
  });

  it("lit et écrit « YYYY-MM-DDTHH:MM » et « YYYY-MM-DD »", () => {
    expect(lireLocale("2026-12-11T15:00")).toEqual({ a: 2026, m: 12, j: 11, h: 15, mi: 0 });
    expect(lireLocale("2026-12-11")).toEqual({ a: 2026, m: 12, j: 11, h: 0, mi: 0 });
    expect(lireLocale("2026-02-30T10:00")).toBeUndefined();
    expect(lireLocale("demain")).toBeUndefined();
    expect(ecrireLocale({ a: 2026, m: 1, j: 5, h: 7, mi: 3 })).toBe("2026-01-05T07:03");
  });

  it("ajoute des jours au calendrier, fin de mois et d'année comprises", () => {
    expect(ajouterJours({ a: 2026, m: 12, j: 31, h: 9, mi: 0 }, 1)).toEqual({ a: 2027, m: 1, j: 1, h: 9, mi: 0 });
    expect(ajouterJours({ a: 2026, m: 3, j: 1, h: 0, mi: 0 }, -1)).toEqual({ a: 2026, m: 2, j: 28, h: 0, mi: 0 });
  });
});
