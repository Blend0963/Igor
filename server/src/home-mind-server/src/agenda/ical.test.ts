import { describe, expect, it } from "vitest";
import { ecrireIcs, lireIcs, modifierIcs } from "./ical.js";

const TZ = "Europe/Paris";

const NEXTCLOUD = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Sabre//Sabre VObject 4.5//EN",
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Paris",
  "END:VTIMEZONE",
  "BEGIN:VEVENT",
  "UID:abc-123",
  "DTSTAMP:20261201T100000Z",
  "DTSTART;TZID=Europe/Paris:20261210T170000",
  "DTEND;TZID=Europe/Paris:20261210T180000",
  "SUMMARY:Cours de piano de Léa",
  "LOCATION:Conservatoire\\, salle 2",
  "DESCRIPTION:Apporter le cahier\\nde solfège",
  "RRULE:FREQ=WEEKLY;BYDAY=TH",
  "EXDATE;TZID=Europe/Paris:20261224T170000",
  "ATTENDEE;CN=Paul:mailto:paul@example.org",
  "X-NEXTCLOUD-CHAMP-INCONNU:gardé tel quel, même très long, au-delà de soixante-quinze octets pour être plié",
  "BEGIN:VALARM",
  "ACTION:DISPLAY",
  "TRIGGER:-PT30M",
  "END:VALARM",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:abc-123",
  "RECURRENCE-ID;TZID=Europe/Paris:20261217T170000",
  "DTSTART;TZID=Europe/Paris:20261217T180000",
  "DTEND;TZID=Europe/Paris:20261217T190000",
  "SUMMARY:Cours de piano de Léa (décalé)",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("Agenda : lire et écrire iCalendar", () => {
  it("lit l'événement maître, ses exceptions et sa récurrence", () => {
    const lu = lireIcs(NEXTCLOUD, TZ)!;
    expect(lu.uid).toBe("abc-123");
    expect(lu.titre).toBe("Cours de piano de Léa");
    expect(lu.lieu).toBe("Conservatoire, salle 2");
    expect(lu.notes).toBe("Apporter le cahier\nde solfège");
    expect(new Date(lu.debut).toISOString()).toBe("2026-12-10T16:00:00.000Z");
    expect(lu.fin - lu.debut).toBe(3_600_000);
    expect(lu.tz).toBe(TZ);
    expect(lu.journee).toBe(false);
    expect(lu.rrule).toBe("FREQ=WEEKLY;BYDAY=TH");
    expect(lu.exdates.map((d) => new Date(d).toISOString())).toEqual(["2026-12-24T16:00:00.000Z"]);
    expect(lu.alerteMin).toBe(30);
    expect(lu.exceptions).toHaveLength(1);
    expect(new Date(lu.exceptions[0].recurrenceId).toISOString()).toBe("2026-12-17T16:00:00.000Z");
    expect(lu.exceptions[0].titre).toBe("Cours de piano de Léa (décalé)");
  });

  it("lit une journée entière, une heure UTC et une durée", () => {
    const jour = lireIcs("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:j\nDTSTART;VALUE=DATE:20261212\nDTEND;VALUE=DATE:20261214\nSUMMARY:Marché de Noël\nEND:VEVENT\nEND:VCALENDAR", TZ)!;
    expect(jour.journee).toBe(true);
    expect(new Date(jour.debut).toISOString()).toBe("2026-12-11T23:00:00.000Z");
    expect(jour.fin - jour.debut).toBe(2 * 86_400_000);
    const utc = lireIcs("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:u\nDTSTART:20261211T140000Z\nDURATION:PT1H30M\nSUMMARY:Dentiste\nEND:VEVENT\nEND:VCALENDAR", TZ)!;
    expect(new Date(utc.debut).toISOString()).toBe("2026-12-11T14:00:00.000Z");
    expect(utc.fin - utc.debut).toBe(90 * 60_000);
    const sansFin = lireIcs("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:s\nDTSTART;VALUE=DATE:20261225\nSUMMARY:Noël\nEND:VEVENT\nEND:VCALENDAR", TZ)!;
    expect(sansFin.fin - sansFin.debut).toBe(86_400_000);
  });

  it("refuse ce qui n'est pas un événement lisible", () => {
    expect(lireIcs("pas du tout", TZ)).toBeUndefined();
    expect(lireIcs("BEGIN:VCALENDAR\nBEGIN:VTODO\nUID:t\nEND:VTODO\nEND:VCALENDAR", TZ)).toBeUndefined();
    expect(lireIcs("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:x\nSUMMARY:sans date\nEND:VEVENT\nEND:VCALENDAR", TZ)).toBeUndefined();
  });

  it("écrit un événement neuf, que la lecture relit à l'identique", () => {
    const ics = ecrireIcs({
      uid: "igor-1", titre: "Dentiste; contrôle, annuel", debut: Date.parse("2026-12-11T14:00:00Z"), fin: Date.parse("2026-12-11T15:00:00Z"),
      journee: false, tz: TZ, lieu: "12 rue des Lilas", notes: "ligne 1\nligne 2", rrule: "FREQ=MONTHLY;COUNT=3", exdates: [], alerteMin: 15,
    }, Date.parse("2026-12-10T08:00:00Z"));
    expect(ics).toContain("DTSTART;TZID=Europe/Paris:20261211T150000");
    expect(ics).toContain("SUMMARY:Dentiste\\; contrôle\\, annuel");
    expect(ics).toContain("BEGIN:VTIMEZONE");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    const relu = lireIcs(ics, TZ)!;
    expect(relu).toMatchObject({ uid: "igor-1", titre: "Dentiste; contrôle, annuel", lieu: "12 rue des Lilas", notes: "ligne 1\nligne 2", rrule: "FREQ=MONTHLY;COUNT=3", alerteMin: 15 });
    expect(relu.debut).toBe(Date.parse("2026-12-11T14:00:00Z"));
    const jour = lireIcs(ecrireIcs({ uid: "j", titre: "Congé", debut: Date.parse("2026-12-23T23:00:00Z"), fin: Date.parse("2026-12-24T23:00:00Z"), journee: true, tz: TZ, exdates: [] }, 0), TZ)!;
    expect(jour.journee).toBe(true);
    expect(jour.debut).toBe(Date.parse("2026-12-23T23:00:00Z"));
  });

  it("modifie un événement venu de Nextcloud sans perdre ce qu'Igor ne comprend pas", () => {
    const apres = modifierIcs(NEXTCLOUD, { titre: "Piano", debut: Date.parse("2026-12-10T17:00:00Z"), fin: Date.parse("2026-12-10T18:00:00Z") }, TZ, 0);
    expect(apres).toContain("ATTENDEE;CN=Paul:mailto:paul@example.org");
    expect(apres).toContain("X-NEXTCLOUD-CHAMP-INCONNU");
    expect(apres).toContain("RECURRENCE-ID");
    const relu = lireIcs(apres, TZ)!;
    expect(relu.titre).toBe("Piano");
    expect(relu.debut).toBe(Date.parse("2026-12-10T17:00:00Z"));
    expect(relu.rrule).toBe("FREQ=WEEKLY;BYDAY=TH");
    expect(relu.exceptions).toHaveLength(1);
    // Une date d'exception ajoutée, la règle changée.
    const ex = lireIcs(modifierIcs(NEXTCLOUD, { exdates: [Date.parse("2026-12-24T16:00:00Z"), Date.parse("2026-12-31T16:00:00Z")], rrule: "FREQ=WEEKLY;BYDAY=TH;UNTIL=20270101T000000Z" }, TZ, 0), TZ)!;
    expect(ex.exdates).toHaveLength(2);
    expect(ex.rrule).toContain("UNTIL=");
  });

  it("ne laisse passer aucun retour à la ligne ni caractère de contrôle dans une valeur", () => {
    const ics = ecrireIcs({ uid: "x", titre: "a\r\nBEGIN:VEVENT\u0007", debut: 0, fin: 3_600_000, journee: false, tz: TZ, exdates: [] }, 0);
    expect(ics.split("\r\n").filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(lireIcs(ics, TZ)!.titre).toBe("a\nBEGIN:VEVENT");
    expect(ics).not.toContain("\u0007");
  });
});
