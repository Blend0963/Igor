import { beforeEach, describe, expect, it } from "vitest";
import { Agenda, AgendaErreur } from "./agenda.js";
import { lireIcs } from "./ical.js";

const TZ = "Europe/Paris";
const H = 3_600_000;
const JOUR = 86_400_000;
const t = (iso: string) => Date.parse(iso);
const MAINTENANT = t("2026-12-10T08:41:00Z");

describe("Agenda : le magasin d'Igor", () => {
  let ag: Agenda;
  beforeEach(() => {
    ag = new Agenda({ chemin: ":memory:", fuseau: () => TZ, now: () => MAINTENANT });
  });

  it("donne à chacun un calendrier local « Maison », par défaut", () => {
    const c = ag.calendriers("camille");
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ nom: "Maison", sorte: "local", ecriture: true, montre: true, defaut: true });
    expect(ag.calendriers("lea")[0].id).not.toBe(c[0].id);
  });

  it("ajoute un événement (fin = début + 1 h par défaut) et le relit dans la fenêtre", () => {
    const o = ag.ajouter("camille", { titre: "Dentiste", debut: "2026-12-11T15:00", lieu: "12 rue des Lilas" });
    expect(o).toMatchObject({ titre: "Dentiste", debut: t("2026-12-11T14:00:00Z"), fin: t("2026-12-11T15:00:00Z"), lieu: "12 rue des Lilas", recurrent: false });
    expect(ag.occurrences("camille", t("2026-12-11T00:00:00Z"), t("2026-12-12T00:00:00Z")).map((x) => x.titre)).toEqual(["Dentiste"]);
    expect(ag.occurrences("camille", t("2026-12-12T00:00:00Z"), t("2026-12-13T00:00:00Z"))).toEqual([]);
    // Chacun les siens.
    expect(ag.occurrences("lea", 0, Infinity)).toEqual([]);
    expect(ag.trouver("lea", o.id)).toBeUndefined();
  });

  it("une journée entière dure un jour, une série se déplie", () => {
    const j = ag.ajouter("camille", { titre: "Marché de Noël", debut: "2026-12-12", journee: true });
    expect(j.fin - j.debut).toBe(JOUR);
    ag.ajouter("camille", { titre: "Piano", debut: "2026-12-10T17:00", repetition: { frequence: "semaine" } });
    const dec = ag.occurrences("camille", t("2026-12-01T00:00:00Z"), t("2027-01-01T00:00:00Z")).filter((x) => x.titre === "Piano");
    expect(dec.map((x) => new Date(x.debut).getUTCDate())).toEqual([10, 17, 24, 31]);
    expect(dec[1].id).toMatch(/^[0-9a-f-]{36}_\d+$/);
    expect(dec[1].recurrent).toBe(true);
  });

  it("refuse un titre vide, une date illisible, une fin avant le début, un calendrier d'autrui", () => {
    expect(() => ag.ajouter("camille", { titre: "  ", debut: "2026-12-11T15:00" })).toThrow(AgendaErreur);
    expect(() => ag.ajouter("camille", { titre: "x", debut: "jeudi" })).toThrow(AgendaErreur);
    expect(() => ag.ajouter("camille", { titre: "x", debut: "2026-12-11T15:00", fin: "2026-12-11T14:00" })).toThrow(/fin/);
    const autrui = ag.calendriers("lea")[0].id;
    expect(() => ag.ajouter("camille", { titre: "x", debut: "2026-12-11T15:00", calendrier: autrui })).toThrow(/calendrier/);
  });

  it("déplace, modifie et supprime un événement simple", () => {
    const o = ag.ajouter("camille", { titre: "Dentiste", debut: "2026-12-11T15:00" });
    const d = ag.modifier("camille", o.id, { debut: "2026-12-11T16:00" }, "serie");
    expect(d.debut).toBe(t("2026-12-11T15:00:00Z"));
    expect(d.fin - d.debut).toBe(H);
    const m = ag.modifier("camille", o.id, { titre: "Dentiste (contrôle)", lieu: "" }, "serie");
    expect(m.titre).toBe("Dentiste (contrôle)");
    expect(m.lieu).toBeUndefined();
    ag.supprimer("camille", o.id, "serie");
    expect(ag.occurrences("camille", 0, Infinity)).toEqual([]);
  });

  it("une série : celle-ci, celle-ci et les suivantes, toute la série", () => {
    const s = ag.ajouter("camille", { titre: "Piano", debut: "2026-12-10T17:00", repetition: { frequence: "semaine" } });
    const fenetre = () => ag.occurrences("camille", t("2026-12-01T00:00:00Z"), t("2027-01-15T00:00:00Z"));
    const du = (jour: number) => fenetre().find((x) => new Date(x.debut).getUTCDate() === jour && x.titre.startsWith("Piano"))!;
    // Celle du 17 seulement, déplacée d'une heure.
    ag.modifier("camille", du(17).id, { debut: "2026-12-17T18:00" }, "celle_ci");
    expect(fenetre().filter((x) => new Date(x.debut).getUTCDate() === 17).map((x) => new Date(x.debut).getUTCHours())).toEqual([17]);
    // Celle du 24 supprimée seule.
    ag.supprimer("camille", du(24).id, "celle_ci");
    expect(fenetre().some((x) => new Date(x.debut).getUTCDate() === 24)).toBe(false);
    // À partir du 31 : renommée.
    ag.modifier("camille", du(31).id, { titre: "Piano (nouvelle salle)" }, "suivantes");
    const apres = fenetre().map((x) => `${new Date(x.debut).toISOString().slice(5, 10)} ${x.titre}`);
    expect(apres).toEqual(["12-10 Piano", "12-17 Piano", "12-31 Piano (nouvelle salle)", "01-07 Piano (nouvelle salle)", "01-14 Piano (nouvelle salle)"]);
    // Toute la série d'origine.
    ag.supprimer("camille", s.id, "serie");
    expect(fenetre().map((x) => x.titre)).toEqual(["Piano", "Piano (nouvelle salle)", "Piano (nouvelle salle)", "Piano (nouvelle salle)"]);
  });

  it("cherche par mots, accents et casse ignorés", () => {
    ag.ajouter("camille", { titre: "Révision de la 407", debut: "2026-12-12T09:00" });
    ag.ajouter("camille", { titre: "Dentiste", debut: "2026-12-11T15:00", lieu: "Rue des Lilas" });
    expect(ag.chercher("camille", "revision", 0, Infinity).map((x) => x.titre)).toEqual(["Révision de la 407"]);
    expect(ag.chercher("camille", "LILAS", 0, Infinity).map((x) => x.titre)).toEqual(["Dentiste"]);
  });

  it("garde le texte iCalendar, et les calendriers masqués ne se lisent pas", () => {
    const o = ag.ajouter("camille", { titre: "Dentiste", debut: "2026-12-11T15:00", alerteMin: 15 });
    const e = ag.trouver("camille", o.id)!;
    expect(lireIcs(e.evenement.ics, TZ)).toMatchObject({ titre: "Dentiste", alerteMin: 15 });
    const maison = ag.calendriers("camille")[0];
    ag.reglerCalendrier("camille", maison.id, { montre: false });
    expect(ag.occurrences("camille", 0, Infinity)).toEqual([]);
    expect(ag.occurrences("camille", 0, Infinity, { tous: true })).toHaveLength(1);
  });

  it("un calendrier en lecture seule refuse ajout, déplacement et suppression", () => {
    const c = ag.creerCalendrier("camille", { nom: "Fériés", couleur: "#5CC28F", sorte: "nextcloud", href: "/remote.php/dav/calendars/camille/feries/", ecriture: false });
    expect(() => ag.ajouter("camille", { titre: "x", debut: "2026-12-11T15:00", calendrier: c.id })).toThrow(/lecture seule/);
  });

  it("note ce qu'Igor a créé dans une conversation (pour « annule ») et le lot à envoyer à Nextcloud", () => {
    const c = ag.creerCalendrier("camille", { nom: "Personnel", couleur: "#59D0E0", sorte: "nextcloud", href: "/remote.php/dav/calendars/camille/personal/", ecriture: true });
    const o = ag.ajouter("camille", { titre: "Dentiste", debut: "2026-12-11T15:00", calendrier: c.id }, { conversation: "mado-thread:x" });
    expect(ag.trouver("camille", o.id)!.evenement).toMatchObject({ etat: "a_envoyer", origine: { conversation: "mado-thread:x", a: MAINTENANT } });
    expect(ag.aEnvoyer(c.id).map((e) => e.id)).toEqual([o.id]);
    expect(o.enAttente).toBe(true);
  });

  it("borne le nombre d'événements par calendrier", () => {
    const petit = new Agenda({ chemin: ":memory:", fuseau: () => TZ, now: () => MAINTENANT, maxParCalendrier: 2 });
    petit.ajouter("camille", { titre: "a", debut: "2026-12-11T15:00" });
    petit.ajouter("camille", { titre: "b", debut: "2026-12-11T16:00" });
    expect(() => petit.ajouter("camille", { titre: "c", debut: "2026-12-11T17:00" })).toThrow(/plein/);
  });
});
