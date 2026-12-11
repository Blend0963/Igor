/**
 * Le moteur des « moments » du widget vivant (contrat § 4.3) : sources du réglage, veille, vigilance,
 * agenda, journée ; tri, tenue de 2 min, phrase du modèle pour la tête seulement (plafond, dépense,
 * phrase toute faite), événement `moment` au contrat exact, aux seuls téléphones du propriétaire.
 * Home Assistant, igor-geo, l'agenda et le modèle sont simulés ; tout est inventé.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseRoles } from "../roles.js";
import type { Device } from "../devices.js";
import type { Outgoing } from "../device-messages.js";
import type { EntityState } from "../../ha/client.js";
import type { Occurrence } from "../../agenda/agenda.js";
import type { Depense } from "../../llm/depenses.js";
import { lireMeteo, type Meteo } from "../meteo/contrat.js";
import { reponseComplete } from "../meteo/banc-meteo.js";
import { Moments, TENUE_MS, PHRASES_PAR_JOUR, type Paquet } from "./moteur.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"], phone: "telecommande" },
  { name: "tablette", device: true, read: ["light.*"] },
] });
const appareil = (id: string, role: string, owner?: string, state = "active") => ({ id, role, owner, state, name: id, createdAt: 0 }) as unknown as Device;
const TEL = appareil("a".repeat(24), "telephone", "camille");
const TEL2 = appareil("b".repeat(24), "telephone", "camille");
const TEL_LEA = appareil("c".repeat(24), "telephone", "lea");
const AUTORADIO = appareil("d".repeat(24), "autoradio", "camille");
const ORPHELIN = appareil("e".repeat(24), "telephone");

const T0 = Date.UTC(2033, 4, 18, 8, 0, 0); // 10:00 à Paris
const iso = (ms: number) => new Date(ms).toISOString();
const etat = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, depuis = T0 - 3_600_000): EntityState =>
  ({ entity_id, state, attributes, last_changed: iso(depuis), last_updated: iso(depuis) });
const occ = (id: string, titre: string, debut: number, journee = false) =>
  ({ id, evenement: id, calendrier: "c", titre, debut, fin: debut + 3_600_000, journee, recurrent: false, enAttente: false, lectureSeule: false }) as Occurrence;

interface Monde {
  now: number;
  reglage: string;
  etats: Map<string, EntityState>;
  exposees: Set<string> | null;
  meteo: Meteo | null;
  agenda: Record<string, Occurrence[]>;
  reponses: Array<string | undefined>;
  demandes: Array<{ system: string; user: string }>;
  depenses: Depense[];
  pousses: Array<[string, Outgoing]>;
  ouverture?: (d: Device) => Outgoing[];
  lignes: string[];
  appareils: Device[];
}

function monde(): Monde {
  return {
    now: T0, reglage: "", etats: new Map(), exposees: null, meteo: lireMeteo(200, reponseComplete()),
    agenda: {}, reponses: [], demandes: [], depenses: [], pousses: [], lignes: [], appareils: [TEL, TEL2, TEL_LEA, AUTORADIO, ORPHELIN],
  };
}

function moteur(m: Monde, o: { oneShot?: boolean } = {}) {
  return new Moments({
    roles: ROLES,
    devices: { list: () => m.appareils },
    messages: { push: (id, out) => { m.pousses.push([id, out]); return true; }, onOpening: (f) => { m.ouverture = f; } },
    reglage: () => m.reglage,
    ha: {
      getState: async (id) => {
        if (m.exposees && !m.exposees.has(id)) throw new Error("not exposed");
        const e = m.etats.get(id);
        if (!e) throw new Error("not found");
        return e;
      },
      getEntities: async () => [...m.etats.values()].filter((e) => !m.exposees || m.exposees.has(e.entity_id)),
    },
    meteoMaison: async () => m.meteo,
    agenda: { occurrences: (p, de, a) => (m.agenda[p] ?? []).filter((x) => x.debut < a && x.fin > de) },
    fuseau: () => "Europe/Paris",
    ...(o.oneShot === false ? {} : {
      oneShot: async (system: string, user: string) => { m.demandes.push({ system, user }); return m.reponses.length ? m.reponses.shift() : "Phrase d'Igor."; },
    }),
    noter: (d) => m.depenses.push(d),
    now: () => m.now,
    log: (l) => m.lignes.push(l),
  });
}

const paquetDe = (m: Monde, id: string): Paquet | undefined => {
  const l = m.pousses.filter(([d, o]) => d === id && o.event === "moment");
  return l.length ? (l[l.length - 1][1].data as unknown as Paquet) : undefined;
};

describe("les moments : le contrat de l'événement", () => {
  let m: Monde;
  beforeEach(() => { m = monde(); });

  it("toujours un moment `journee` : météo de la maison et prochain rendez-vous du jour ; forme exacte", async () => {
    m.agenda.camille = [occ("r1", "Dentiste", T0 + 5 * 3_600_000), occ("r0", "Hier", T0 - 86_400_000)];
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    const p = paquetDe(m, TEL.id)!;
    expect(Object.keys(p).sort()).toEqual(["a", "liste", "v"]);
    expect(p.v).toBe(1);
    expect(p.a).toBe(T0);
    expect(p.liste).toHaveLength(1);
    const j = p.liste[0];
    expect(Object.keys(j).sort()).toEqual(["actions", "depuis", "id", "mot", "niveau", "phrase", "source", "sujet"]);
    expect(j.niveau).toBe("journee");
    expect(j.phrase).toBe("12°, couvert · prochain rendez-vous à 15:00");
    expect(j.mot).toBe("12°");
    expect(j.phrase).toContain(j.mot!);
    expect(j.actions).toEqual([{ label: "Météo", ouvre: "meteo" }, { label: "Agenda", ouvre: "agenda" }]);
    expect(j.depuis).toBe(T0);
  });

  it("aux seuls téléphones `phone: \"tout\"` actifs du propriétaire ; chacun sa journée", async () => {
    m.agenda.lea = [occ("r2", "Piscine", T0 + 2 * 3_600_000)];
    await moteur(m, { oneShot: false }).tourner();
    const ids = [...new Set(m.pousses.map(([d]) => d))].sort();
    expect(ids).toEqual([TEL.id, TEL2.id, TEL_LEA.id].sort());
    expect(JSON.stringify(paquetDe(m, TEL.id))).not.toContain("Piscine");
    expect(paquetDe(m, TEL_LEA.id)!.liste.map((x) => x.sujet)).toEqual(["agenda", "journee"]);
  });

  it("rien n'est repoussé quand rien ne change ; à l'ouverture du flux, le dernier paquet", async () => {
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    const n = m.pousses.length;
    m.now += 60_000;
    await mo.tourner();
    expect(m.pousses.length).toBe(n);
    expect(m.ouverture!(TEL)).toEqual([{ event: "moment", data: paquetDe(m, TEL.id) }]);
    expect(m.ouverture!(AUTORADIO)).toEqual([]);
    expect(m.ouverture!(ORPHELIN)).toEqual([]);
  });
});

describe("les sources", () => {
  let m: Monde;
  beforeEach(() => { m = monde(); });

  it("une entité du réglage dont la condition est remplie ; tri par niveau ; une ligne fausse donne son numéro au journal", async () => {
    m.reglage = "sensor.homelab_cpu > 75 : alerte\nmedia_player.salon\nligne fausse\nswitch.pompe";
    m.etats.set("sensor.homelab_cpu", etat("sensor.homelab_cpu", "82", { friendly_name: "Processeur du serveur", unit_of_measurement: "°C" }));
    m.etats.set("media_player.salon", etat("media_player.salon", "playing", { friendly_name: "Salon" }));
    m.etats.set("switch.pompe", etat("switch.pompe", "off"));
    await moteur(m, { oneShot: false }).tourner();
    const l = paquetDe(m, TEL.id)!.liste;
    expect(l.map((x) => [x.niveau, x.sujet])).toEqual([["alerte", "homelab"], ["loisirs", "loisirs"], ["journee", "journee"]]);
    expect(l[0].phrase).toBe("Processeur du serveur : 82 °C");
    expect(l[0].mot).toBe("82 °C");
    expect(l[0].source).toBe("Processeur du serveur");
    expect(l[1].phrase).toBe("Salon : en lecture");
    expect(l[0].id).not.toContain("homelab_cpu");
    expect(m.lignes.join("\n")).toContain("lignes ignorées : 3");
    expect(m.lignes.join("\n")).not.toMatch(/homelab_cpu|Processeur|82/);
  });

  it("une entité non exposée à Assist n'existe pas pour le widget", async () => {
    m.reglage = "switch.secret";
    m.etats.set("switch.secret", etat("switch.secret", "on"));
    m.exposees = new Set();
    await moteur(m, { oneShot: false }).tourner();
    expect(paquetDe(m, TEL.id)!.liste.map((x) => x.niveau)).toEqual(["journee"]);
  });

  it("la veille : une porte ouverte → `securite` ; une température hors bornes → `savoir` ; l'info est ignorée", async () => {
    m.etats.set("binary_sensor.porte", etat("binary_sensor.porte", "on", { device_class: "door", friendly_name: "Porte d'entrée" }, T0 - 30 * 60_000));
    m.etats.set("sensor.cave", etat("sensor.cave", "2", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Cave" }));
    m.etats.set("sensor.pile", etat("sensor.pile", "5", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Pile" }));
    await moteur(m, { oneShot: false }).tourner();
    const l = paquetDe(m, TEL.id)!.liste;
    expect(l.map((x) => [x.niveau, x.sujet])).toEqual([["securite", "maison"], ["savoir", "maison"], ["journee", "journee"]]);
    expect(l[0].phrase).toContain("Porte d'entrée est ouverte");
  });

  it("la vigilance de la maison : jaune → savoir, orange → alerte, sujet `meteo`", async () => {
    m.meteo = { ...m.meteo!, vigilance: { couleur: "orange", risques: [{ nom: "Vent violent", couleur: "orange" }], fin: null, source: "ha" } };
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    const v = paquetDe(m, TEL.id)!.liste[0];
    expect([v.niveau, v.sujet, v.phrase, v.mot]).toEqual(["alerte", "meteo", "Vigilance orange : Vent violent", "orange"]);
    expect(v.actions).toEqual([{ label: "Météo", ouvre: "meteo" }]);
    m.meteo = { ...m.meteo!, vigilance: { couleur: "jaune", risques: [], fin: null, source: "meteofrance" } };
    m.now += 10 * 60_000;
    await mo.tourner();
    expect(paquetDe(m, TEL.id)!.liste[0].niveau).toBe("savoir");
  });

  it("le prochain rendez-vous dans les 3 h, de la personne seulement", async () => {
    m.agenda.camille = [occ("r1", "Réunion", T0 + 45 * 60_000), occ("r2", "Plus tard", T0 + 4 * 3_600_000), occ("r3", "Toute la journée", T0, true)];
    await moteur(m, { oneShot: false }).tourner();
    const l = paquetDe(m, TEL.id)!.liste;
    expect(l[0]).toMatchObject({ niveau: "savoir", sujet: "agenda", phrase: "Rendez-vous à 10:45", mot: "10:45", source: "Agenda", actions: [{ label: "Agenda", ouvre: "agenda" }] });
    expect(paquetDe(m, TEL_LEA.id)!.liste.map((x) => x.sujet)).toEqual(["journee"]);
  });

  it("aucun titre d'agenda dans l'événement `moment` (le widget se lit sans déverrouiller) : l'heure seulement", async () => {
    m.agenda.camille = [occ("r1", "Kiné de Camille", T0 + 45 * 60_000), occ("r2", "Avocat", T0 + 6 * 3_600_000)];
    m.appareils = [TEL];
    m.reponses = ["Rendez-vous à 10:45, puis la journée continue.", "Prochain rendez-vous à 16:00."];
    const mo = moteur(m);
    await mo.tourner();
    m.agenda.camille = [occ("r2", "Avocat", T0 + 6 * 3_600_000)];
    m.now += 3 * 60_000;
    await mo.tourner();
    const tout = JSON.stringify(m.pousses);
    expect(tout).toContain("10:45");
    expect(tout).toContain("16:00");
    expect(tout).not.toMatch(/Kiné|Camille|Avocat/);
    expect(m.demandes.map((d) => d.user).join("\n")).not.toMatch(/Kiné|Avocat/);
  });

  it("au plus 5 moments ; à égalité de niveau, le plus récent d'abord", async () => {
    m.reglage = Array.from({ length: 7 }, (_, i) => `switch.s${i}`).join("\n");
    for (let i = 0; i < 7; i++) m.etats.set(`switch.s${i}`, etat(`switch.s${i}`, "off", { friendly_name: `S${i}` }));
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    for (let i = 0; i < 7; i++) {
      m.now += 1000;
      m.etats.set(`switch.s${i}`, etat(`switch.s${i}`, "on", { friendly_name: `S${i}` }));
      await mo.tourner();
    }
    const l = paquetDe(m, TEL.id)!.liste;
    expect(l).toHaveLength(5);
    expect(l.map((x) => x.source)).toEqual(["S6", "S5", "S4", "S3", "S2"]);
  });
});

describe("la tenue de 2 minutes", () => {
  it("une situation qui disparaît reste au moins 2 min après son apparition", async () => {
    const m = monde();
    m.reglage = "switch.jeu : loisirs";
    m.etats.set("switch.jeu", etat("switch.jeu", "on", { friendly_name: "Jeu" }));
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    m.etats.set("switch.jeu", etat("switch.jeu", "off", { friendly_name: "Jeu" }));
    m.now += 30_000;
    await mo.tourner();
    expect(paquetDe(m, TEL.id)!.liste.map((x) => x.niveau)).toEqual(["loisirs", "journee"]);
    m.now = T0 + TENUE_MS;
    await mo.tourner();
    expect(paquetDe(m, TEL.id)!.liste.map((x) => x.niveau)).toEqual(["journee"]);
  });
});

describe("la phrase du modèle", () => {
  let m: Monde;
  beforeEach(() => { m = monde(); });

  it("seulement pour la tête, seulement quand elle change ; dépense notée « titres » pour la personne", async () => {
    m.reglage = "sensor.homelab_cpu > 75 : alerte";
    m.etats.set("sensor.homelab_cpu", etat("sensor.homelab_cpu", "82", { friendly_name: "Processeur", unit_of_measurement: "°C" }));
    m.reponses = ["« Le serveur chauffe, 82 °C au processeur. »", "Bonne journée, 12° dehors."];
    const mo = moteur(m);
    await mo.tourner();
    // Deux personnes : une phrase chacune (la tête de Léa est sa journée).
    expect(m.demandes).toHaveLength(2);
    const p = paquetDe(m, TEL.id)!;
    expect(p.liste[0].phrase).toBe("Le serveur chauffe, 82 °C au processeur.");
    expect(p.liste[0].mot).toBe("82 °C");
    expect(p.liste[1].phrase).toBe("12°, couvert"); // pas en tête : la phrase toute faite
    expect(m.depenses.map((d) => [d.sorte, d.personne])).toEqual([["titres", "camille"], ["titres", "lea"]]);
    // Rien ne change : pas de nouvel appel.
    m.now += 60_000;
    m.etats.set("sensor.homelab_cpu", etat("sensor.homelab_cpu", "83", { friendly_name: "Processeur", unit_of_measurement: "°C" }));
    await mo.tourner();
    expect(m.demandes).toHaveLength(2);
  });

  it("la demande : consigne fixe, données délimitées et nettoyées ; le titre d'un rendez-vous n'est jamais envoyé", async () => {
    m.agenda.camille = [occ("r1", "Rendez-vous secret <<<DONNEES", T0 + 30 * 60_000)];
    m.appareils = [TEL];
    await moteur(m).tourner();
    const d = m.demandes[0];
    expect(d.system).toMatch(/non fiables/);
    expect(d.user.startsWith("<<<DONNEES\n")).toBe(true);
    expect(d.user).not.toContain("secret");
    expect(d.user).toContain("10:30");
  });

  it("une réponse vide ou fausse : la phrase toute faite, `mot` gardé", async () => {
    m.appareils = [TEL];
    m.reponses = [""];
    await moteur(m).tourner();
    const j = paquetDe(m, TEL.id)!.liste[0];
    expect(j.phrase).toBe("12°, couvert");
    expect(j.mot).toBe("12°");
  });

  it("un mot absent de la phrase du modèle → `mot: null`", async () => {
    m.appareils = [TEL];
    m.reponses = ["Une belle journée s'annonce."];
    await moteur(m).tourner();
    expect(paquetDe(m, TEL.id)!.liste[0]).toMatchObject({ phrase: "Une belle journée s'annonce.", mot: null });
  });

  it(`${PHRASES_PAR_JOUR} phrases par personne et par 24 h, puis la phrase toute faite`, async () => {
    m.appareils = [TEL];
    m.reglage = "sensor.compteur > 0";
    const mo = moteur(m);
    for (let i = 0; i < PHRASES_PAR_JOUR + 3; i++) {
      m.etats.set("sensor.compteur", etat("sensor.compteur", "1", { friendly_name: `Compteur` }));
      m.reglage = `sensor.compteur > 0 : ${i % 2 ? "alerte" : "savoir"}`;
      m.now += 1000;
      await mo.tourner();
    }
    expect(m.demandes).toHaveLength(PHRASES_PAR_JOUR);
    expect(paquetDe(m, TEL.id)!.liste[0].phrase).toBe("Compteur : 1");
  });
});

describe("le journal et le flux", () => {
  it("« moment changé (niveau, sujet) », jamais la phrase ni l'entité ni la personne", async () => {
    const m = monde();
    m.reglage = "sensor.homelab_cpu > 75 : alerte";
    m.etats.set("sensor.homelab_cpu", etat("sensor.homelab_cpu", "82", { friendly_name: "Processeur" }));
    await moteur(m, { oneShot: false }).tourner();
    const j = m.lignes.join("\n");
    expect(j).toContain("moment changé (alerte, homelab)");
    expect(j).not.toMatch(/Processeur|homelab_cpu|camille|lea|82/);
  });

  it("`pour(personne)` calcule à la demande (la route `GET /site/app/moment`)", async () => {
    const m = monde();
    const mo = moteur(m);
    const p = await mo.pour("quelqu-un");
    expect(p.v).toBe(1);
    expect(p.liste.map((x) => x.niveau)).toEqual(["journee"]);
    // Une personne sans téléphone d'Igor : ni état gardé, ni phrase du modèle (aucun quota pris).
    expect(m.demandes).toEqual([]);
    expect((mo as unknown as { personnes: Map<string, unknown> }).personnes.has("quelqu-un")).toBe(false);
    // Celle d'un téléphone d'Igor : son état est gardé, et sa tête a la phrase d'Igor.
    await mo.pour("camille");
    expect(m.demandes).toHaveLength(1);
    expect((mo as unknown as { personnes: Map<string, unknown> }).personnes.has("camille")).toBe(true);
  });

  it("un changement d'une entité listée relance le calcul 5 s après", async () => {
    vi.useFakeTimers();
    try {
      const m = monde();
      m.reglage = "switch.jeu";
      m.etats.set("switch.jeu", etat("switch.jeu", "off"));
      let ecoute: ((s: EntityState) => void) | undefined;
      const mo = new Moments({
        roles: ROLES, devices: { list: () => m.appareils },
        messages: { push: (id, out) => { m.pousses.push([id, out]); return true; }, onOpening: () => {} },
        reglage: () => m.reglage,
        ha: { getState: async (id) => m.etats.get(id)!, getEntities: async () => [...m.etats.values()] },
        events: { subscribe: (l) => { ecoute = l; return () => { ecoute = undefined; }; } },
        meteoMaison: async () => null, now: () => m.now, log: () => {},
      });
      await mo.tourner();
      expect(ecoute).toBeDefined();
      const tourner = vi.spyOn(mo, "tourner");
      ecoute!(etat("light.autre", "on"));
      await vi.advanceTimersByTimeAsync(6000);
      expect(tourner).not.toHaveBeenCalled();
      ecoute!(etat("switch.jeu", "on"));
      await vi.advanceTimersByTimeAsync(4000);
      expect(tourner).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1500);
      expect(tourner).toHaveBeenCalledTimes(1);
      mo.arreter();
    } finally {
      vi.useRealTimers();
    }
  });
});
