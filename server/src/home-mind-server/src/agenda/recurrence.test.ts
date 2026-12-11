import { describe, expect, it } from "vitest";
import { lireRegle, occurrences, regleSimple } from "./recurrence.js";

const TZ = "Europe/Paris";
const iso = (ms: number) => new Date(ms).toISOString();
const jeudi10 = Date.parse("2026-12-10T16:00:00Z"); // jeudi 10 décembre 2026, 17:00 à Paris

describe("Agenda : les occurrences d'une série", () => {
  it("chaque semaine, à la même heure murale de part et d'autre du changement d'heure", () => {
    const o = occurrences({ debut: Date.parse("2026-03-19T16:00:00Z"), rrule: "FREQ=WEEKLY", exdates: [], tz: TZ }, Date.parse("2026-03-01T00:00:00Z"), Date.parse("2026-04-10T00:00:00Z"));
    expect(o.map(iso)).toEqual(["2026-03-19T16:00:00.000Z", "2026-03-26T16:00:00.000Z", "2026-04-02T15:00:00.000Z", "2026-04-09T15:00:00.000Z"]);
  });

  it("plusieurs jours de la semaine, un intervalle, un nombre de fois et une date exclue", () => {
    const o = occurrences({ debut: Date.parse("2026-12-07T08:30:00Z"), rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=5", exdates: [Date.parse("2026-12-09T08:30:00Z")], tz: TZ }, 0, Date.parse("2027-12-31T00:00:00Z"));
    // Le COUNT compte les dates exclues (RFC 5545) : 5 dates, la 2e retirée.
    expect(o.map(iso)).toEqual(["2026-12-07T08:30:00.000Z", "2026-12-21T08:30:00.000Z", "2026-12-23T08:30:00.000Z", "2027-01-04T08:30:00.000Z"]);
  });

  it("chaque jour jusqu'à une date, chaque mois (le 31 saute les mois courts), chaque année", () => {
    expect(occurrences({ debut: jeudi10, rrule: "FREQ=DAILY;UNTIL=20261213T230000Z", exdates: [], tz: TZ }, 0, Infinity)).toHaveLength(4);
    const mois = occurrences({ debut: Date.parse("2026-01-31T09:00:00Z"), rrule: "FREQ=MONTHLY", exdates: [], tz: TZ }, 0, Date.parse("2026-06-01T00:00:00Z"));
    expect(mois.map((m) => iso(m).slice(0, 10))).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"]);
    const an = occurrences({ debut: Date.parse("2026-03-13T23:00:00Z"), rrule: "FREQ=YEARLY", exdates: [], tz: TZ, journee: true }, 0, Date.parse("2029-01-01T00:00:00Z"));
    expect(an).toHaveLength(3);
  });

  it("le 2e mardi, le dernier vendredi du mois", () => {
    const deuxieme = occurrences({ debut: Date.parse("2026-12-08T18:00:00Z"), rrule: "FREQ=MONTHLY;BYDAY=2TU", exdates: [], tz: TZ }, 0, Date.parse("2027-03-01T00:00:00Z"));
    expect(deuxieme.map((m) => iso(m).slice(0, 10))).toEqual(["2026-12-08", "2027-01-12", "2027-02-09"]);
    const dernier = occurrences({ debut: Date.parse("2026-12-25T18:00:00Z"), rrule: "FREQ=MONTHLY;BYDAY=-1FR", exdates: [], tz: TZ }, 0, Date.parse("2027-03-01T00:00:00Z"));
    expect(dernier.map((m) => iso(m).slice(0, 10))).toEqual(["2026-12-25", "2027-01-29", "2027-02-26"]);
  });

  it("ne donne que la fenêtre demandée, et un événement simple une fois", () => {
    const o = occurrences({ debut: jeudi10, rrule: "FREQ=WEEKLY", exdates: [], tz: TZ }, Date.parse("2027-01-01T00:00:00Z"), Date.parse("2027-01-15T00:00:00Z"));
    expect(o.map((m) => iso(m).slice(0, 10))).toEqual(["2027-01-07", "2027-01-14"]);
    expect(occurrences({ debut: jeudi10, exdates: [], tz: TZ }, 0, Infinity)).toEqual([jeudi10]);
    expect(occurrences({ debut: jeudi10, exdates: [], tz: TZ }, jeudi10 + 1, Infinity)).toEqual([]);
  });

  it("une occurrence qui a commencé avant la fenêtre et finit dedans compte (avec sa durée)", () => {
    const o = occurrences({ debut: Date.parse("2026-12-10T23:00:00Z"), rrule: "FREQ=DAILY;COUNT=3", exdates: [], tz: TZ, duree: 7_200_000 }, Date.parse("2026-12-11T00:00:00Z"), Date.parse("2026-12-11T01:00:00Z"));
    expect(o).toEqual([Date.parse("2026-12-10T23:00:00Z")]);
  });

  it("refuse une règle qu'il ne comprend pas plutôt que d'inventer des dates", () => {
    expect(lireRegle("FREQ=HOURLY")).toBeUndefined();
    expect(lireRegle("FREQ=WEEKLY;BYSETPOS=1")).toBeUndefined();
    expect(lireRegle("FREQ=WEEKLY;BYDAY=XX")).toBeUndefined();
    expect(lireRegle("FREQ=WEEKLY;INTERVAL=0")).toBeUndefined();
    // Une règle illisible : seule la première date est montrée.
    expect(occurrences({ debut: jeudi10, rrule: "FREQ=SECONDLY", exdates: [], tz: TZ }, 0, Infinity)).toEqual([jeudi10]);
  });

  it("fabrique la règle simple que proposent Igor et l'écran", () => {
    expect(regleSimple({ frequence: "semaine", jours: [1, 4] }, jeudi10, TZ)).toBe("FREQ=WEEKLY;BYDAY=MO,TH");
    expect(regleSimple({ frequence: "semaine" }, jeudi10, TZ)).toBe("FREQ=WEEKLY;BYDAY=TH");
    expect(regleSimple({ frequence: "jour", fois: 3 }, jeudi10, TZ)).toBe("FREQ=DAILY;COUNT=3");
    expect(regleSimple({ frequence: "mois", jusqua: "2027-06-30" }, jeudi10, TZ)).toBe("FREQ=MONTHLY;UNTIL=20270630T215959Z");
    expect(regleSimple({ frequence: "annee" }, jeudi10, TZ)).toBe("FREQ=YEARLY");
  });
});

describe("Agenda : une règle hostile ne bloque pas le cœur (relecture de sécurité)", () => {
  const fenetre = [Date.UTC(2026, 11, 1), Date.UTC(2027, 2, 1)] as const;

  it("des jours répétés à l'infini sont dédoublonnés, une série mensuelle de 1900 avance vite", () => {
    const rrule = "FREQ=MONTHLY;BYDAY=" + Array(120).fill("MO").join(",");
    const t0 = Date.now();
    const r = occurrences({ debut: Date.UTC(1900, 0, 1, 9), rrule, exdates: [], tz: "Europe/Paris", duree: 3_600_000 }, ...fenetre);
    expect(Date.now() - t0).toBeLessThan(300);
    expect(new Set(r).size).toBe(r.length);
    expect(r.length).toBeGreaterThan(10);
  });

  it("une règle démesurée est refusée", () => {
    expect(lireRegle("FREQ=WEEKLY;BYDAY=" + Array(3000).fill("MO").join(","))).toBeUndefined();
  });

  it("une série hebdomadaire aux jours répétés ne rend pas de doublons", () => {
    const r = occurrences({ debut: Date.UTC(2020, 0, 6, 9), rrule: "FREQ=WEEKLY;BYDAY=MO,MO,MO,TU", exdates: [], tz: "Europe/Paris" }, ...fenetre);
    expect(new Set(r).size).toBe(r.length);
  });

  it("une série annuelle de l'an 1000 reste juste et rapide", () => {
    const t0 = Date.now();
    const r = occurrences({ debut: Date.UTC(1000, 4, 10, 9), rrule: "FREQ=YEARLY", exdates: [], tz: "UTC" }, Date.UTC(2027, 0, 1), Date.UTC(2028, 0, 1));
    expect(Date.now() - t0).toBeLessThan(300);
    expect(r).toEqual([Date.UTC(2027, 4, 10, 9)]);
  });
});
