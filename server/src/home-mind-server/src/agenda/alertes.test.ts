import { beforeEach, describe, expect, it } from "vitest";
import { Agenda } from "./agenda.js";
import { AlertesAgenda, RATTRAPAGE_MS, titreAlerte, type AlerteAgenda } from "./alertes.js";
import { OUVRE } from "../site/device-messages.js";

const TZ = "Europe/Paris";
const MIN = 60_000;
const t = (iso: string) => Date.parse(iso);

describe("Les alertes de l'agenda envoyées par Igor", () => {
  let ag: Agenda;
  let maintenant: number;
  let envoyees: Array<{ personne: string; alerte: AlerteAgenda }>;
  let journal: string[];
  const alertes = (o: { demarre?: number } = {}) => {
    const a = new AlertesAgenda({
      agenda: ag,
      livrer: async (personne, alerte) => {
        envoyees.push({ personne, alerte });
        return true;
      },
      now: () => maintenant,
      log: (l) => journal.push(l),
    });
    if (o.demarre !== undefined) a.demarreA = o.demarre;
    return a;
  };

  beforeEach(() => {
    maintenant = t("2026-12-11T08:00:00Z");
    ag = new Agenda({ chemin: ":memory:", fuseau: () => TZ, now: () => maintenant });
    envoyees = [];
    journal = [];
  });

  it("prévient à l'heure de l'alerte, une seule fois ; le journal ne dit jamais le titre", async () => {
    // 10 h à Paris = 9 h UTC ; alerte 15 min avant : 8 h 45 UTC.
    const o = ag.ajouter("camille", { titre: "Dentiste Dupont", debut: "2026-12-11T10:00", lieu: "Cabinet du centre", alerteMin: 15 });
    const a = alertes();
    maintenant = t("2026-12-11T08:44:00Z");
    expect(await a.tourner()).toBe(0);
    maintenant = t("2026-12-11T08:45:10Z");
    expect(await a.tourner()).toBe(1);
    expect(envoyees).toHaveLength(1);
    expect(envoyees[0].personne).toBe("camille");
    expect(envoyees[0].alerte).toMatchObject({ titre: "Rendez-vous dans 15 min", texte: "Dentiste Dupont · Cabinet du centre", ouvre: `agenda/${o.id}` });
    expect(OUVRE.test(envoyees[0].alerte.ouvre!)).toBe(true);
    // Le tour suivant ne la renvoie pas, ni un nouveau veilleur (la table est dans agenda.db).
    maintenant += 30_000;
    expect(await a.tourner()).toBe(0);
    expect(await alertes({ demarre: t("2026-12-11T08:00:00Z") }).tourner()).toBe(0);
    expect(envoyees).toHaveLength(1);
    expect(journal.join("\n")).not.toMatch(/Dentiste|Dupont|Cabinet/);
    expect(journal.join("\n")).toMatch(/alerte d'agenda envoyée/);
  });

  it("un événement sans alerte ne prévient pas", async () => {
    ag.ajouter("camille", { titre: "Sans alerte", debut: "2026-12-11T10:00" });
    maintenant = t("2026-12-11T09:00:00Z");
    expect(await alertes().tourner()).toBe(0);
  });

  it("chaque occurrence d'une série, avec son identifiant d'occurrence", async () => {
    ag.ajouter("camille", { titre: "Piano", debut: "2026-12-11T17:00", repetition: { frequence: "jour" }, alerteMin: 10 });
    const a = alertes();
    maintenant = t("2026-12-11T15:50:00Z");
    expect(await a.tourner()).toBe(1);
    maintenant = t("2026-12-12T15:50:00Z");
    expect(await a.tourner()).toBe(1);
    expect(envoyees.map((e) => e.alerte.ouvre)).toEqual([
      expect.stringMatching(/^agenda\/[0-9a-f-]{36}_\d+$/),
      expect.stringMatching(/^agenda\/[0-9a-f-]{36}_\d+$/),
    ]);
    expect(envoyees[0].alerte.ouvre).not.toBe(envoyees[1].alerte.ouvre);
    expect(envoyees.every((e) => OUVRE.test(e.alerte.ouvre!))).toBe(true);
  });

  it("rattrape 10 minutes au plus ; jamais une occurrence déjà commencée au démarrage", async () => {
    ag.ajouter("camille", { titre: "Réunion", debut: "2026-12-11T10:00", alerteMin: 30 });
    // L'alerte était à 8 h 30 UTC : à 8 h 39, rattrapée.
    maintenant = t("2026-12-11T08:39:00Z");
    expect(await alertes().tourner()).toBe(1);
    // Une autre, alerte à 8 h 30 aussi, vue seulement à 8 h 41 : trop tard (pas de rafale après une panne).
    ag.ajouter("camille", { titre: "Autre", debut: "2026-12-11T11:00", alerteMin: 90 });
    maintenant = t("2026-12-11T08:30:00Z") + RATTRAPAGE_MS + MIN;
    expect(await alertes().tourner()).toBe(0);
    // Commencée avant le démarrage du cœur : jamais.
    ag.ajouter("camille", { titre: "À l'heure", debut: "2026-12-11T12:00", alerteMin: 0 });
    maintenant = t("2026-12-11T11:02:00Z");
    expect(await alertes({ demarre: t("2026-12-11T11:01:00Z") }).tourner()).toBe(0);
    expect(await alertes({ demarre: t("2026-12-11T10:00:00Z") }).tourner()).toBe(1);
  });

  it("le réglage « alertes par Igor » éteint ne prévient pas ; il est par personne, allumé par défaut", async () => {
    ag.ajouter("camille", { titre: "A", debut: "2026-12-11T10:00", alerteMin: 15 });
    ag.ajouter("lea", { titre: "B", debut: "2026-12-11T10:00", alerteMin: 15 });
    expect(ag.alertesActives("camille")).toBe(true);
    ag.reglerAlertes("camille", false);
    expect(ag.alertesActives("camille")).toBe(false);
    expect(ag.alertesActives("lea")).toBe(true);
    maintenant = t("2026-12-11T08:45:00Z");
    expect(await alertes().tourner()).toBe(1);
    expect(envoyees.map((e) => e.personne)).toEqual(["lea"]);
  });

  it("chacun ses alertes : l'événement de Léa ne va qu'à Léa", async () => {
    ag.ajouter("lea", { titre: "Chez Léa", debut: "2026-12-11T10:00", alerteMin: 15 });
    maintenant = t("2026-12-11T08:45:00Z");
    await alertes().tourner();
    expect(envoyees.map((e) => e.personne)).toEqual(["lea"]);
  });

  it("une livraison qui échoue est réessayée au tour suivant, dans la fenêtre", async () => {
    ag.ajouter("camille", { titre: "X", debut: "2026-12-11T10:00", alerteMin: 15 });
    let echoue = true;
    const a = new AlertesAgenda({
      agenda: ag, now: () => maintenant, log: (l) => journal.push(l),
      livrer: async () => {
        if (echoue) throw new Error("hors ligne");
        return true;
      },
    });
    maintenant = t("2026-12-11T08:45:00Z");
    expect(await a.tourner()).toBe(0);
    echoue = false;
    maintenant += 30_000;
    expect(await a.tourner()).toBe(1);
  });

  it("au plus 5 alertes par personne et par tour ; au-delà, une seule « Et N autres rendez-vous », sans titres", async () => {
    for (let i = 1; i <= 8; i++) ag.ajouter("camille", { titre: `Secret ${i}`, debut: "2026-12-11T10:00", alerteMin: 15 });
    ag.ajouter("lea", { titre: "Chez Léa", debut: "2026-12-11T10:00", alerteMin: 15 });
    maintenant = t("2026-12-11T08:45:00Z");
    const a = alertes();
    expect(await a.tourner()).toBe(7);
    const aCamille = envoyees.filter((e) => e.personne === "camille");
    expect(aCamille).toHaveLength(6);
    expect(aCamille.slice(0, 5).every((e) => e.alerte.texte.startsWith("Secret "))).toBe(true);
    expect(aCamille[5].alerte).toEqual({ titre: "Agenda", texte: "Et 3 autres rendez-vous" });
    expect(envoyees.filter((e) => e.personne === "lea")).toHaveLength(1);
    // Les occurrences résumées sont marquées envoyées : rien ne repart au tour suivant.
    maintenant += 30_000;
    expect(await a.tourner()).toBe(0);
    expect(envoyees).toHaveLength(7);
  });

  it("le texte venu de Nextcloud est nettoyé (contrôles, invisibles) et coupé (titre 80, texte 240)", async () => {
    const long = "Réunion​‮importante " + "x".repeat(300);
    ag.ajouter("camille", { titre: long.slice(0, 200), debut: "2026-12-11T10:00", lieu: "y".repeat(200), alerteMin: 15 });
    maintenant = t("2026-12-11T08:45:00Z");
    await alertes().tourner();
    const { texte, titre } = envoyees[0].alerte;
    expect(titre.length).toBeLessThanOrEqual(80);
    expect(Array.from(texte).length).toBeLessThanOrEqual(240);
    expect(texte).not.toMatch(/[​‮]/);
    expect(texte.startsWith("Réunionimportante")).toBe(true);
  });

  it("le titre dit quand : dans N min, maintenant, dans N h, demain, une journée entière", () => {
    const base = { id: "x", evenement: "x", calendrier: "c", titre: "T", recurrent: false, enAttente: false, lectureSeule: false };
    const now = t("2026-12-11T08:00:00Z"); // 9 h à Paris
    expect(titreAlerte({ ...base, debut: now + 15 * MIN, fin: now + 75 * MIN, journee: false }, now, TZ)).toBe("Rendez-vous dans 15 min");
    expect(titreAlerte({ ...base, debut: now, fin: now + MIN, journee: false }, now, TZ)).toBe("Rendez-vous maintenant");
    expect(titreAlerte({ ...base, debut: now + 90 * MIN, fin: now + 120 * MIN, journee: false }, now, TZ)).toBe("Rendez-vous dans 1 h 30");
    expect(titreAlerte({ ...base, debut: now + 120 * MIN, fin: now + 180 * MIN, journee: false }, now, TZ)).toBe("Rendez-vous dans 2 h");
    expect(titreAlerte({ ...base, debut: t("2026-12-12T09:00:00Z"), fin: t("2026-12-12T10:00:00Z"), journee: false }, now, TZ)).toBe("Rendez-vous demain à 10:00");
    expect(titreAlerte({ ...base, debut: t("2026-12-11T23:00:00Z"), fin: t("2026-12-12T23:00:00Z"), journee: true }, now, TZ)).toBe("Demain : toute la journée");
    expect(titreAlerte({ ...base, debut: t("2026-12-10T23:00:00Z"), fin: t("2026-12-11T23:00:00Z"), journee: true }, now, TZ)).toBe("Aujourd'hui : toute la journée");
    expect(titreAlerte({ ...base, debut: t("2026-12-14T09:00:00Z"), fin: t("2026-12-14T10:00:00Z"), journee: false }, now, TZ)).toBe("Rendez-vous lundi 14 décembre à 10:00");
  });
});
