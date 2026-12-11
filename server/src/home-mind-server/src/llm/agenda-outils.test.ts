import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Agenda } from "../agenda/agenda.js";
import { AGENDA_OUTILS, outilAgenda, outilsAgenda, setAgendaAccess, type TourAgenda } from "./agenda-outils.js";
import { toolRefusal } from "./tool-policy.js";

const TZ = "Europe/Paris";
const MAINTENANT = Date.parse("2026-12-10T08:41:00Z");

describe("Les outils de l'agenda pour Igor", () => {
  let ag: Agenda;
  let tour: TourAgenda;
  let n = 0;
  const nouveauTour = (message: string): TourAgenda => ({ ...tour, turnId: `t${++n}`, userMessage: message, actions: [] });

  beforeEach(() => {
    ag = new Agenda({ chemin: ":memory:", fuseau: () => TZ, now: () => MAINTENANT });
    setAgendaAccess({ agenda: ag, fuseau: () => TZ, now: () => MAINTENANT });
    tour = { personne: "camille", conversationId: "mado-thread:essai", turnId: "t0", userMessage: "", actions: [] };
  });
  afterEach(() => setAgendaAccess(undefined));

  it("sont offerts quand l'agenda existe, et jamais à un appareil ; écrire demande quelqu'un", () => {
    expect(outilsAgenda({ agenda: true }).map((t) => t.name)).toEqual([...AGENDA_OUTILS]);
    expect(outilsAgenda({ agenda: true, fromDevice: true })).toEqual([]);
    expect(outilsAgenda({ unattended: true }).map((t) => t.name)).toEqual(["agenda_lire", "agenda_chercher"]);
    expect(toolRefusal("agenda_ajouter", { unattended: true, agenda: true })).toBeTruthy();
    setAgendaAccess(undefined);
    expect(outilsAgenda({ agenda: true })).toEqual([]);
  });

  it("la voix de la maison (Assist, EAR, une personne non rattachée) n'a pas l'agenda du propriétaire (relecture de sécurité)", () => {
    expect(outilsAgenda({})).toEqual([]);
    expect(toolRefusal("agenda_lire", {})).toBeTruthy();
    expect(toolRefusal("agenda_supprimer", {})).toBeTruthy();
  });

  it("« Igor, ajoute dentiste vendredi à 15 h » : fait tout de suite, redit, une puce", async () => {
    const t = nouveauTour("Igor, ajoute dentiste vendredi à 15 h");
    const r = await outilAgenda("agenda_ajouter", { titre: "Dentiste", debut: "2026-12-11T15:00" }, t);
    expect(r).toMatchObject({ ok: true, evenement: { titre: "Dentiste", debut: "2026-12-11T15:00", fin: "2026-12-11T16:00", calendrier: "Maison" } });
    expect(String((r as { message: string }).message)).toMatch(/vendredi 11 décembre/);
    expect(t.actions).toEqual([{ kind: "reminder", label: "agenda · Dentiste" }]);
  });

  it("« qu'est-ce que j'ai demain ? » : la journée, les séries comprises, comme des données", async () => {
    ag.ajouter("camille", { titre: "Dentiste", debut: "2026-12-11T15:00" });
    ag.ajouter("camille", { titre: "Point projet", debut: "2026-12-11T09:30", fin: "2026-12-11T10:15", repetition: { frequence: "semaine" } });
    ag.ajouter("camille", { titre: "Ailleurs", debut: "2026-12-12T09:30" });
    const r = await outilAgenda("agenda_lire", { de: "2026-12-11" }, nouveauTour("qu'est-ce que j'ai demain ?")) as { evenements: Array<{ titre: string; serie?: boolean }>; note: string };
    expect(r.evenements.map((e) => e.titre)).toEqual(["Point projet", "Dentiste"]);
    expect(r.evenements[0].serie).toBe(true);
    expect(r.note).toMatch(/données/);
  });

  it("refuse une période trop longue ou une date illisible, sans rien faire", async () => {
    expect(await outilAgenda("agenda_lire", { de: "2026-01-01", a: "2026-12-31" }, nouveauTour("?"))).toHaveProperty("error");
    expect(await outilAgenda("agenda_ajouter", { titre: "x", debut: "vendredi" }, nouveauTour("ajoute"))).toHaveProperty("error");
    expect(ag.occurrences("camille", 0, Infinity)).toEqual([]);
  });

  it("déplacer demande l'accord : un aperçu, puis le oui au tour suivant", async () => {
    const o = ag.ajouter("camille", { titre: "Dentiste", debut: "2026-12-11T15:00" });
    const args = { id: o.id, debut: "2026-12-11T16:00" };
    const apercu = await outilAgenda("agenda_deplacer", args, nouveauTour("décale le dentiste à 16 h")) as { confirmation_required: boolean; apercu: string };
    expect(apercu.confirmation_required).toBe(true);
    expect(apercu.apercu).toMatch(/Dentiste/);
    expect(ag.occurrences("camille", 0, Infinity)[0].debut).toBe(Date.parse("2026-12-11T14:00:00Z"));
    const fait = await outilAgenda("agenda_deplacer", args, nouveauTour("oui"));
    expect(fait).toMatchObject({ ok: true });
    expect(ag.occurrences("camille", 0, Infinity)[0].debut).toBe(Date.parse("2026-12-11T15:00:00Z"));
  });

  it("supprimer demande l'accord, sauf pour annuler ce qu'Igor vient d'ajouter dans la même conversation", async () => {
    const r = await outilAgenda("agenda_ajouter", { titre: "Dentiste", debut: "2026-12-11T15:00" }, nouveauTour("ajoute dentiste")) as { evenement: { id: string } };
    expect(await outilAgenda("agenda_supprimer", { id: r.evenement.id }, nouveauTour("annule"))).toMatchObject({ ok: true });
    expect(ag.occurrences("camille", 0, Infinity)).toEqual([]);
    const autre = ag.ajouter("camille", { titre: "Piano", debut: "2026-12-10T17:00" });
    expect(await outilAgenda("agenda_supprimer", { id: autre.id }, nouveauTour("supprime le piano"))).toMatchObject({ confirmation_required: true });
    // Un « non » ne confirme pas.
    expect(await outilAgenda("agenda_supprimer", { id: autre.id }, nouveauTour("non, laisse"))).toMatchObject({ confirmation_required: true });
    expect(ag.occurrences("camille", 0, Infinity)).toHaveLength(1);
  });

  it("ne touche jamais l'agenda d'une autre personne", async () => {
    const o = ag.ajouter("lea", { titre: "Secret", debut: "2026-12-11T15:00" });
    expect(await outilAgenda("agenda_supprimer", { id: o.id }, nouveauTour("oui"))).toHaveProperty("error");
    const lu = await outilAgenda("agenda_lire", { de: "2026-12-11" }, nouveauTour("?")) as { evenements: unknown[] };
    expect(lu.evenements).toEqual([]);
  });

  it("choisit un calendrier par son nom ; une série se supprime en entier ou en partie", async () => {
    const perso = ag.creerCalendrier("camille", { nom: "Personnel", sorte: "local", ecriture: true });
    const r = await outilAgenda("agenda_ajouter", { titre: "Piano", debut: "2026-12-10T17:00", calendrier: "personnel", repetition: { frequence: "semaine" } }, nouveauTour("ajoute")) as { evenement: { calendrier: string } };
    expect(r.evenement.calendrier).toBe("Personnel");
    expect(ag.occurrences("camille", 0, Date.parse("2027-01-01T00:00:00Z"), { calendrier: perso.id })).toHaveLength(4);
    const lu = await outilAgenda("agenda_lire", { de: "2026-12-24" }, nouveauTour("?")) as { evenements: Array<{ id: string }> };
    const args = { id: lu.evenements[0].id, portee: "celle_ci" };
    await outilAgenda("agenda_supprimer", args, nouveauTour("supprime celui du 24"));
    await outilAgenda("agenda_supprimer", args, nouveauTour("oui"));
    expect(ag.occurrences("camille", 0, Date.parse("2027-01-01T00:00:00Z"))).toHaveLength(3);
  });

  it("sans personne pour décider (tâche planifiée) : lire oui, écrire non", async () => {
    const t = { ...nouveauTour(""), unattended: true };
    expect(await outilAgenda("agenda_lire", {}, t)).toMatchObject({ ok: true });
    expect(await outilAgenda("agenda_ajouter", { titre: "x", debut: "2026-12-11T15:00" }, t)).toHaveProperty("error");
  });

  it("borne le résultat rendu au modèle", async () => {
    for (let i = 0; i < 60; i++) ag.ajouter("camille", { titre: `Réunion numéro ${i} avec un titre assez long pour peser`, debut: "2026-12-11T08:00" });
    const r = await outilAgenda("agenda_lire", { de: "2026-12-11" }, nouveauTour("?")) as { evenements: unknown[]; omis?: number };
    expect(JSON.stringify(r).length).toBeLessThanOrEqual(4000);
    expect(r.omis).toBeGreaterThan(0);
  });
});
