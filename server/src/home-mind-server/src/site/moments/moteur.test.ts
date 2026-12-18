/**
 * Le moteur des moments, v2 (widget vivant v2) : repérage autonome sans réglage, apprentissage du
 * normal, veille, vigilance, agenda, journée ; tri, tenue de 2 min, phrase du modèle pour la tête
 * (plafond, dépense, renouvellement de jour), paquet v2 au contrat exact (météo de l'heure, cases),
 * résumé du téléphone. Home Assistant, igor-geo, l'agenda et le modèle sont simulés ; tout est inventé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRoles } from "../roles.js";
import type { Device } from "../devices.js";
import type { Outgoing } from "../device-messages.js";
import type { EntityState } from "../../ha/client.js";
import type { Occurrence } from "../../agenda/agenda.js";
import type { Depense } from "../../llm/depenses.js";
import { lireMeteo, type Meteo } from "../meteo/contrat.js";
import { reponseComplete } from "../meteo/banc-meteo.js";
import type { Position } from "../meteo/service.js";
import { Moments, NORMAL_FICHIER_MAX, TENUE_MS, PHRASES_PAR_JOUR, RENOUVELLEMENT_MS, type Paquet } from "./moteur.js";
import { TONS, TYPES_CASE } from "./cases.js";
import { RESUME_GARDE_MS, resumeSchema } from "./resume.js";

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
const CPU = (v: number, nom = "Processeur du serveur") => etat("sensor.homelab_cpu", String(v), { friendly_name: nom, unit_of_measurement: "°C", device_class: "temperature" });
const TELE = (titre: string, state = "playing", plus: Record<string, unknown> = {}) => etat("media_player.salon", state, { friendly_name: "Salon", media_title: titre, ...plus });
const RESUME = { v: 1, batterie: 15, enCharge: false, casque: false, agendaPose: false, messages: [{ app: "Messagerie secrète", de: "Léa", n: 3 }] };

interface Monde {
  now: number;
  etats: Map<string, EntityState>;
  exposees: Set<string> | null;
  meteo: Meteo | null;
  ici: Array<Position>;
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
    now: T0, etats: new Map(), exposees: null, meteo: lireMeteo(200, reponseComplete()), ici: [],
    agenda: {}, reponses: [], demandes: [], depenses: [], pousses: [], lignes: [], appareils: [TEL, TEL2, TEL_LEA, AUTORADIO, ORPHELIN],
  };
}

function moteur(m: Monde, o: { oneShot?: boolean; fichierNormal?: string } = {}) {
  return new Moments({
    roles: ROLES,
    devices: { list: () => m.appareils },
    messages: { push: (id, out) => { m.pousses.push([id, out]); return true; }, onOpening: (f) => { m.ouverture = f; } },
    ha: { getEntities: async () => [...m.etats.values()].filter((e) => !m.exposees || m.exposees.has(e.entity_id)) },
    meteoMaison: async () => m.meteo,
    meteoIci: async (p) => { m.ici.push(p); return lireMeteo(200, reponseComplete({ maintenant: { temp: 3, code: 71, ventKmh: 50 } })); },
    agenda: { occurrences: (p, de, a) => (m.agenda[p] ?? []).filter((x) => x.debut < a && x.fin > de) },
    fuseau: () => "Europe/Paris",
    ...(o.oneShot === false ? {} : {
      oneShot: async (system: string, user: string) => { m.demandes.push({ system, user }); return m.reponses.length ? m.reponses.shift() : "Phrase d'Igor."; },
    }),
    noter: (d) => m.depenses.push(d),
    ...(o.fichierNormal ? { fichierNormal: o.fichierNormal } : {}),
    now: () => m.now,
    log: (l) => m.lignes.push(l),
  });
}

const paquetDe = (m: Monde, id: string): Paquet | undefined => {
  const l = m.pousses.filter(([d, o]) => d === id && o.event === "moment");
  return l.length ? (l[l.length - 1][1].data as unknown as Paquet) : undefined;
};
const poser = (m: Monde, ...e: EntityState[]) => { for (const x of e) m.etats.set(x.entity_id, x); };

describe("le paquet v2 : le contrat exact", () => {
  let m: Monde;
  beforeEach(() => { m = monde(); });

  it("{v: 2, a, liste, meteo, cases} ; la liste v1 inchangée ; toujours un moment `journee`", async () => {
    m.agenda.camille = [occ("r1", "Dentiste", T0 + 5 * 3_600_000), occ("r0", "Hier", T0 - 86_400_000)];
    await moteur(m, { oneShot: false }).tourner();
    const p = paquetDe(m, TEL.id)!;
    expect(Object.keys(p).sort()).toEqual(["a", "cases", "liste", "meteo", "v"]);
    expect([p.v, p.a]).toEqual([2, T0]);
    expect(p.liste).toHaveLength(1);
    const j = p.liste[0];
    expect(Object.keys(j).sort()).toEqual(["actions", "depuis", "id", "mot", "niveau", "phrase", "source", "sujet"]);
    expect(j.niveau).toBe("journee");
    expect(j.phrase).toBe("12°, couvert · prochain rendez-vous à 15:00");
    expect(j.mot).toBe("12°");
    expect(j.actions).toEqual([{ label: "Météo", ouvre: "meteo" }, { label: "Agenda", ouvre: "agenda" }]);
  });

  it("Meteo2 : t, condition ≤ 30, lieu, heures ≤ 12 (h 0..23, t, pluie ≥ 0, code, jour), vent, vigilance ; sans météo : null", async () => {
    m.meteo = { ...m.meteo!, vigilance: { couleur: "orange", risques: [{ nom: "Vent violent", couleur: "orange" }, { nom: "Pluie", couleur: "verte" }], fin: null, source: "ha" } };
    await moteur(m, { oneShot: false }).tourner();
    const me = paquetDe(m, TEL.id)!.meteo!;
    expect(Object.keys(me).sort()).toEqual(["condition", "heures", "lieu", "t", "vent", "vigilance"]);
    expect([me.t, me.condition, me.lieu, me.vent]).toEqual([12.4, "couvert", "maison", 14]);
    expect(me.vigilance).toEqual({ couleur: "orange", texte: "Vent violent" });
    expect(me.heures.length).toBe(12);
    for (const h of me.heures) {
      expect(Object.keys(h).sort()).toEqual(["code", "h", "jour", "pluie", "t"]);
      // Le ciel de l'heure (code WMO ou null, jour ou nuit) : la frise du widget dessine son icône.
      expect(h.code === null || (Number.isInteger(h.code) && h.code >= 0 && h.code <= 99)).toBe(true);
      expect(typeof h.jour).toBe("boolean");
      expect(Number.isInteger(h.h) && h.h >= 0 && h.h <= 23).toBe(true);
      expect(h.pluie).toBeGreaterThanOrEqual(0);
    }
    expect(me.heures[0].h).toBe(9); // l'heure de la maison (l'heure en cours, commencée à 9 h 33)
    const m2 = monde();
    m2.meteo = null;
    await moteur(m2, { oneShot: false }).tourner();
    expect(paquetDe(m2, TEL.id)!.meteo).toBeNull();
  });

  it("les cases : 4 au plus, clés exactes, types et tons fermés, une seule large (la jauge en écart avant le média)", async () => {
    poser(m, CPU(91), TELE("Un film", "playing", { media_position: 30, media_duration: 120, media_position_updated_at: iso(T0) }),
      etat("sensor.pile", "5", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Pile" }),
      etat("binary_sensor.fenetre", "off", { device_class: "window" }));
    m.agenda.camille = [occ("r1", "Kiné", T0 + 30 * 60_000)];
    await moteur(m, { oneShot: false }).tourner();
    const cases = paquetDe(m, TEL.id)!.cases;
    expect(cases.length).toBeLessThanOrEqual(4);
    expect(cases.filter((c) => c.large)).toHaveLength(1);
    expect(cases[0]).toMatchObject({ type: "jauge", large: true, ton: "alerte", ouvre: "conversation" });
    expect(cases[0].jauge).toEqual({ valeur: 91, normal: 85, unite: "°C", min: 85, max: 91, courbe: [91] });
    // Une case large tient deux places : trois cases au plus avec elle.
    expect(cases).toHaveLength(3);
    for (const c of cases) {
      const cles = Object.keys(c).sort();
      expect(cles.filter((k) => !["jauge", "avancement"].includes(k))).toEqual(["apparu", "id", "large", "ouvre", "texte", "titre", "ton", "type"]);
      expect(TYPES_CASE).toContain(c.type);
      expect(TONS).toContain(c.ton);
      expect(c.id.length).toBeLessThanOrEqual(40);
      expect(Array.from(c.titre).length).toBeLessThanOrEqual(24);
      expect(Array.from(c.texte).length).toBeLessThanOrEqual(40);
      expect(c.apparu).toBe(T0);
      if (c.type !== "jauge") expect(c.jauge).toBeUndefined();
      if (c.type !== "media") expect(c.avancement).toBeUndefined();
    }
    expect(JSON.stringify(paquetDe(m, TEL.id))).not.toContain("Kiné");
  });

  it("sans écart, le média qui joue est la case large, avec son avancement", async () => {
    poser(m, TELE("Un film", "playing", { media_position: 30, media_duration: 120, media_position_updated_at: iso(T0), app_name: "Appli" }));
    await moteur(m, { oneShot: false }).tourner();
    const c = paquetDe(m, TEL.id)!.cases[0];
    expect(c).toMatchObject({ type: "media", large: true, ton: "loisirs", titre: "Appli", texte: "Un film", avancement: 0.25 });
  });

  it("la case rendez-vous : l'heure seulement, jamais le titre ; `apparu` gardé d'un tour à l'autre", async () => {
    m.agenda.camille = [occ("r1", "Avocat de Camille", T0 + 5 * 3_600_000)];
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    const c = paquetDe(m, TEL.id)!.cases.find((x) => x.type === "rdv")!;
    expect(c).toMatchObject({ titre: "Rendez-vous", texte: "à 15:00", ouvre: "agenda", ton: "calme", apparu: T0 });
    m.now += 4 * 3_600_000 + 60_000;
    await mo.tourner();
    const c2 = paquetDe(m, TEL.id)!.cases.find((x) => x.type === "rdv")!;
    expect(c2).toMatchObject({ texte: "dans 59 min · 15:00", ton: "savoir", apparu: T0 });
    expect(JSON.stringify(m.pousses)).not.toMatch(/Avocat|Camille/);
  });

  it("aux seuls téléphones `phone: \"tout\"` actifs du propriétaire ; rien n'est repoussé sans changement ; à l'ouverture, le dernier paquet", async () => {
    m.agenda.lea = [occ("r2", "Piscine", T0 + 2 * 3_600_000)];
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    expect([...new Set(m.pousses.map(([d]) => d))].sort()).toEqual([TEL.id, TEL2.id, TEL_LEA.id].sort());
    expect(JSON.stringify(paquetDe(m, TEL.id))).not.toContain("Piscine");
    const n = m.pousses.length;
    m.now += 60_000;
    await mo.tourner();
    expect(m.pousses.length).toBe(n);
    expect(m.ouverture!(TEL)).toEqual([{ event: "moment", data: paquetDe(m, TEL.id) }]);
    expect(m.ouverture!(AUTORADIO)).toEqual([]);
    expect(m.ouverture!(ORPHELIN)).toEqual([]);
  });
});

describe("le repérage autonome, sans réglage", () => {
  let m: Monde;
  beforeEach(() => { m = monde(); });

  it("Igor regarde de lui-même : une machine trop chaude → alerte homelab ; un lecteur qui joue → loisirs", async () => {
    poser(m, CPU(91), TELE("Une émission"));
    await moteur(m, { oneShot: false }).tourner();
    const l = paquetDe(m, TEL.id)!.liste;
    expect(l.map((x) => [x.niveau, x.sujet])).toEqual([["alerte", "homelab"], ["loisirs", "loisirs"], ["journee", "journee"]]);
    expect(l[0].phrase).toBe("Processeur du serveur : 91 °C (au-delà de 85 °C)");
    expect(l[0].mot).toBe("91 °C");
    expect(l[1].phrase).toBe("Salon : Une émission");
    expect(l[0].id).not.toContain("homelab_cpu");
  });

  it("une entité restaurée (orpheline) et une console en veille sont ignorées", async () => {
    poser(m, etat("media_player.console", "standby", { friendly_name: "Console", media_title: "Un jeu" }),
      etat("media_player.vieux", "playing", { restored: true, media_title: "Fantôme" }),
      etat("binary_sensor.vieille_fuite", "on", { device_class: "moisture", restored: true }),
      etat("sensor.vieux_cpu", "99", { restored: true, unit_of_measurement: "°C" }));
    await moteur(m, { oneShot: false }).tourner();
    const p = paquetDe(m, TEL.id)!;
    expect(p.liste.map((x) => x.niveau)).toEqual(["journee"]);
    expect(p.cases.some((c) => c.type === "media" || c.type === "jauge")).toBe(false);
  });

  it("une entité non exposée à Assist n'existe pas pour le widget", async () => {
    poser(m, TELE("Secret"));
    m.exposees = new Set();
    await moteur(m, { oneShot: false }).tourner();
    expect(paquetDe(m, TEL.id)!.liste.map((x) => x.niveau)).toEqual(["journee"]);
  });

  it("la veille gagne pour une même entité : la fuite est une sécurité (veille), pas aussi une alerte du repérage", async () => {
    poser(m, etat("binary_sensor.fuite", "on", { device_class: "moisture", friendly_name: "Fuite" }),
      etat("binary_sensor.probleme", "on", { device_class: "problem", friendly_name: "Chaudière" }),
      etat("binary_sensor.porte", "on", { device_class: "door", friendly_name: "Porte d'entrée" }, T0 - 30 * 60_000),
      etat("sensor.cave", "2", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Cave" }),
      etat("sensor.pile", "5", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Pile" }));
    await moteur(m, { oneShot: false }).tourner();
    const l = paquetDe(m, TEL.id)!.liste;
    expect(l.map((x) => [x.niveau, x.source])).toEqual([
      ["securite", "Veille de la maison"], ["securite", "Veille de la maison"], ["alerte", "Chaudière"], ["savoir", "Piles"], ["savoir", "Veille de la maison"],
    ]);
  });

  it("au plus 5 moments ; à égalité de niveau, le plus récent d'abord", async () => {
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    for (let i = 0; i < 7; i++) {
      m.now += 1000;
      poser(m, etat(`media_player.s${i}`, "playing", { friendly_name: `S${i}`, media_title: "x" }));
      await mo.tourner();
    }
    const l = paquetDe(m, TEL.id)!.liste;
    expect(l).toHaveLength(5);
    expect(l.map((x) => x.source)).toEqual(["S6", "S5", "S4", "S3", "S2"]);
  });

  it("la vigilance de la maison : orange → alerte, une case vigilance", async () => {
    m.meteo = { ...m.meteo!, vigilance: { couleur: "orange", risques: [{ nom: "Vent violent", couleur: "orange" }], fin: null, source: "ha" } };
    await moteur(m, { oneShot: false }).tourner();
    const p = paquetDe(m, TEL.id)!;
    expect([p.liste[0].niveau, p.liste[0].sujet, p.liste[0].phrase]).toEqual(["alerte", "meteo", "Vigilance orange : Vent violent"]);
    expect(p.cases[0]).toMatchObject({ type: "vigilance", ton: "alerte", titre: "Vigilance orange", texte: "Vent violent", ouvre: "meteo" });
  });

  it("le prochain rendez-vous dans les 3 h, de la personne seulement ; jamais son titre, ni au modèle", async () => {
    m.agenda.camille = [occ("r1", "Kiné de Camille", T0 + 45 * 60_000), occ("r2", "Avocat", T0 + 6 * 3_600_000)];
    m.appareils = [TEL, TEL_LEA];
    await moteur(m).tourner();
    expect(paquetDe(m, TEL.id)!.liste[0]).toMatchObject({ niveau: "savoir", sujet: "agenda", source: "Agenda" });
    expect(paquetDe(m, TEL_LEA.id)!.liste.map((x) => x.sujet)).toEqual(["journee"]);
    expect(JSON.stringify(m.pousses)).not.toMatch(/Kiné|Avocat/);
    expect(m.demandes.map((d) => d.user).join("\n")).not.toMatch(/Kiné|Avocat/);
  });
});

describe("l'apprentissage, sur disque", () => {
  let dir = "";
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ""; });

  it("après 24 h, un capteur qui s'écarte de son normal → savoir et une jauge ; le fichier est en mode 600 et relu", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "moments-"));
    const fichier = path.join(dir, "moments-normal.json");
    const m = monde();
    m.appareils = [TEL];
    const mo = moteur(m, { oneShot: false, fichierNormal: fichier });
    for (let i = 0; i < 26 * 12; i++) {
      poser(m, etat("sensor.congelateur", String(-18 + (i % 2 ? 0.5 : -0.5)), { friendly_name: "Congélateur", unit_of_measurement: "°C" }));
      await mo.tourner();
      m.now += 5 * 60_000;
    }
    expect(paquetDe(m, TEL.id)!.liste.map((x) => x.niveau)).toEqual(["journee"]);
    poser(m, etat("sensor.congelateur", "-9", { friendly_name: "Congélateur", unit_of_measurement: "°C" }));
    await mo.tourner();
    const p = paquetDe(m, TEL.id)!;
    expect(p.liste[0]).toMatchObject({ niveau: "alerte", sujet: "maison", source: "Congélateur", mot: "-9 °C" });
    expect(p.liste[0].phrase).toMatch(/^Congélateur : -9 °C \(d'habitude -18 °C\)$/);
    expect(p.cases[0]).toMatchObject({ type: "jauge", large: true });
    expect(p.cases[0].jauge!.courbe.length).toBeLessThanOrEqual(12);
    mo.arreter();
    expect(statSync(fichier).mode & 0o777).toBe(0o600);
    const lu = JSON.parse(readFileSync(fichier, "utf8"));
    expect(lu.capteurs["sensor.congelateur"].debut).toBe(T0);
    // Relu par un nouveau moteur : l'historique n'est pas perdu.
    const m2 = monde();
    m2.now = m.now;
    m2.appareils = [TEL];
    poser(m2, etat("sensor.congelateur", "-9", { friendly_name: "Congélateur", unit_of_measurement: "°C" }));
    await moteur(m2, { oneShot: false, fichierNormal: fichier }).tourner();
    expect(paquetDe(m2, TEL.id)!.liste[0].source).toBe("Congélateur");
    expect(m.lignes.join("\n")).not.toMatch(/congelateur|Congélateur|-9|-18/);
  });

  it("un fichier corrompu ou énorme est ignoré sans planter : l'apprentissage repart de zéro", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "moments-"));
    const fichier = path.join(dir, "moments-normal.json");
    writeFileSync(fichier, "{pas du json");
    const m = monde();
    m.appareils = [TEL];
    await moteur(m, { oneShot: false, fichierNormal: fichier }).tourner();
    expect(m.lignes.join("\n")).toContain("illisible");
    writeFileSync(fichier, `{"v":1,"capteurs":{},"x":"${"a".repeat(NORMAL_FICHIER_MAX)}"}`);
    const m2 = monde();
    m2.appareils = [TEL];
    await moteur(m2, { oneShot: false, fichierNormal: fichier }).tourner();
    expect(m2.lignes.join("\n")).toContain("trop gros");
    expect(paquetDe(m2, TEL.id)!.liste[0].niveau).toBe("journee");
  });
});

describe("la tenue de 2 minutes", () => {
  it("une situation qui disparaît reste au moins 2 min après son apparition", async () => {
    const m = monde();
    poser(m, TELE("Jeu"));
    const mo = moteur(m, { oneShot: false });
    await mo.tourner();
    poser(m, TELE("Jeu", "idle"));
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
    poser(m, CPU(91, "Processeur"));
    m.reponses = ["« Le serveur chauffe, 91 °C au processeur. »", "Bonne journée, 12° dehors."];
    const mo = moteur(m);
    await mo.tourner();
    expect(m.demandes).toHaveLength(2);
    const p = paquetDe(m, TEL.id)!;
    expect(p.liste[0].phrase).toBe("Le serveur chauffe, 91 °C au processeur.");
    expect(p.liste[0].mot).toBe("91 °C");
    expect(p.liste[1].phrase).toBe("12°, couvert");
    expect(m.depenses.map((d) => [d.sorte, d.personne])).toEqual([["titres", "camille"], ["titres", "lea"]]);
    m.now += 60_000;
    poser(m, CPU(92, "Processeur"));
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

  it("la météo : « maintenant » et « à venir » séparés, dans les données et dans la phrase toute faite", async () => {
    // Ciel clair maintenant ; pluie probable à 11:00 UTC, 13 h à la maison ; la journée annoncée à 85 %.
    m.meteo = lireMeteo(200, reponseComplete({
      t: T0,
      maintenant: { temp: 5, code: 0, jour: true },
      heures: Array.from({ length: 24 }, (_, i) => ({ t: T0 + i * 3_600_000, temp: 5, code: 0, jour: true, pluieProba: i === 3 ? 85 : 10, pluieMm: 0 })),
    }));
    m.meteo = { ...m.meteo!, jours: m.meteo!.jours.map((j) => ({ ...j, pluieProba: 85 })) };
    m.appareils = [TEL];
    m.reponses = [""];
    await moteur(m).tourner();
    const u = m.demandes[0].user;
    expect(u).toContain("Maintenant : 5 °C, ciel clair");
    expect(u).toContain("À venir : pluie probable vers 13 h (85 %)");
    expect(u).not.toMatch(/ciel clair[^\n]*pluie/);
    expect(paquetDe(m, TEL.id)!.liste[0].phrase).toBe("5°, ciel clair ; pluie probable vers 13 h");
  });

  it("une réponse vide : la phrase toute faite, `mot` gardé ; un mot absent → null", async () => {
    m.appareils = [TEL];
    m.reponses = [""];
    await moteur(m).tourner();
    expect(paquetDe(m, TEL.id)!.liste[0]).toMatchObject({ phrase: "12°, couvert", mot: "12°" });
    const m2 = monde();
    m2.appareils = [TEL];
    m2.reponses = ["Une belle journée s'annonce."];
    await moteur(m2).tourner();
    expect(paquetDe(m2, TEL.id)!.liste[0]).toMatchObject({ phrase: "Une belle journée s'annonce.", mot: null });
  });

  it(`${PHRASES_PAR_JOUR} phrases par personne et par 24 h, puis la phrase toute faite`, async () => {
    m.appareils = [TEL];
    const mo = moteur(m);
    for (let i = 0; i < PHRASES_PAR_JOUR + 3; i++) {
      poser(m, etat(`media_player.salon_${i}`, "playing", { friendly_name: "Salon", media_title: `Titre ${i}` }));
      m.now += 1000;
      await mo.tourner();
    }
    expect(m.demandes).toHaveLength(PHRASES_PAR_JOUR);
    expect(paquetDe(m, TEL.id)!.liste[0].phrase).toBe(`Salon : Titre ${PHRASES_PAR_JOUR + 2}`);
  });

  it("sans changement, une nouvelle phrase de tête toutes les 20 min le jour (la précédente donnée à redire autrement)", async () => {
    m.appareils = [TEL];
    m.reponses = ["Première phrase.", "Deuxième phrase."];
    const mo = moteur(m);
    await mo.tourner();
    m.now += RENOUVELLEMENT_MS - 60_000;
    await mo.tourner();
    expect(m.demandes).toHaveLength(1);
    m.now += 60_000;
    await mo.tourner();
    expect(m.demandes).toHaveLength(2);
    expect(m.demandes[1].user).toContain("Phrase précédente, à dire autrement : Première phrase.");
    expect(paquetDe(m, TEL.id)!.liste[0].phrase).toBe("Deuxième phrase.");
  });

  it("la nuit (23 h – 7 h, heure de la maison), pas de renouvellement ; un échec garde la phrase d'avant", async () => {
    m.appareils = [TEL];
    m.now = Date.UTC(2033, 4, 18, 23, 0, 0); // 1:00 à Paris
    m.reponses = ["Phrase du soir."];
    const mo = moteur(m);
    await mo.tourner();
    for (let i = 0; i < 6; i++) { m.now += 10 * 60_000; await mo.tourner(); }
    expect(m.demandes).toHaveLength(1);
    expect(paquetDe(m, TEL.id)!.liste[0].phrase).toBe("Phrase du soir.");
    // Le jour : un renouvellement raté (réponse vide) garde la phrase d'avant.
    const m2 = monde();
    m2.appareils = [TEL];
    m2.reponses = ["Phrase du matin.", ""];
    const mo2 = moteur(m2);
    await mo2.tourner();
    m2.now += RENOUVELLEMENT_MS;
    await mo2.tourner();
    expect(m2.demandes).toHaveLength(2);
    expect(paquetDe(m2, TEL.id)!.liste[0].phrase).toBe("Phrase du matin.");
  });
});

describe("la phrase du modèle : coûts et fraîcheur", () => {
  let m: Monde;
  beforeEach(() => { m = monde(); m.appareils = [TEL]; });

  it("un titre de média qui change souvent ne relance pas le modèle avant 20 min (la phrase toute faite entre-temps)", async () => {
    m.reponses = ["Vous écoutez Titre 0."];
    const mo = moteur(m);
    poser(m, TELE("Titre 0"));
    await mo.tourner();
    expect(m.demandes).toHaveLength(1);
    for (let i = 1; i <= 6; i++) {
      m.now += 3 * 60_000;
      poser(m, TELE(`Titre ${i}`));
      await mo.tourner();
    }
    expect(m.demandes).toHaveLength(1);
    expect(paquetDe(m, TEL.id)!.liste[0].phrase).toBe("Salon : Titre 6");
    m.now += 3 * 60_000;
    poser(m, TELE("Titre 7"));
    await mo.tourner();
    m.now += 60_000;
    await mo.tourner();
    expect(m.demandes).toHaveLength(2);
    expect(m.demandes[1].user).toContain("Titre 7");
  });

  it("une phrase qui dit les messages du téléphone n'est pas gardée quand le résumé change ou s'oublie (même la nuit)", async () => {
    m.now = Date.UTC(2033, 4, 18, 19, 30, 0); // 21:30 à Paris
    m.reponses = ["Trois messages de Léa vous attendent."];
    const mo = moteur(m);
    mo.recevoirResume(TEL, resumeSchema.parse(RESUME));
    await mo.tourner();
    expect(paquetDe(m, TEL.id)!.liste[0].phrase).toBe("Trois messages de Léa vous attendent.");
    m.now += RESUME_GARDE_MS; // 23:30 : la nuit, pas de renouvellement
    await mo.tourner();
    expect(paquetDe(m, TEL.id)!.liste[0].phrase).not.toMatch(/Léa/);
    expect(m.demandes).toHaveLength(1);
    // Un nouveau résumé sans messages : la phrase d'avant ne survit pas non plus.
    const m2 = monde();
    m2.appareils = [TEL];
    m2.now = m.now - RESUME_GARDE_MS;
    m2.reponses = ["Trois messages de Léa vous attendent."];
    const mo2 = moteur(m2);
    mo2.recevoirResume(TEL, resumeSchema.parse(RESUME));
    await mo2.tourner();
    m2.now += 60_000;
    mo2.recevoirResume(TEL, resumeSchema.parse({ ...RESUME, messages: [] }));
    await mo2.tourner();
    expect(paquetDe(m2, TEL.id)!.liste[0].phrase).not.toMatch(/Léa/);
  });
});

describe("le résumé du téléphone", () => {
  let m: Monde;
  beforeEach(() => { m = monde(); });

  it("seulement pour l'appareil qui l'envoie : sa météo « ici », ses cases batterie et messages ; jamais à un autre téléphone", async () => {
    const mo = moteur(m, { oneShot: false });
    mo.recevoirResume(TEL, resumeSchema.parse({ ...RESUME, position: { lat: 45.123, lon: 5.987 } }));
    await mo.tourner();
    const p = paquetDe(m, TEL.id)!;
    expect(p.meteo).toMatchObject({ lieu: "ici", t: 3, vent: 50 });
    expect(m.ici).toEqual([{ lat: 45.12, lon: 5.99 }]);
    expect(p.cases.find((c) => c.type === "batterie")).toMatchObject({ ton: "savoir", texte: "15 %", titre: "Batterie" });
    expect(p.cases.find((c) => c.type === "messages")).toMatchObject({ texte: "3 messages de Léa", ton: "calme" });
    const autre = JSON.stringify([paquetDe(m, TEL2.id), paquetDe(m, TEL_LEA.id)]);
    expect(autre).not.toMatch(/Léa|messages|Batterie|"ici"/);
    expect(JSON.stringify(m.pousses)).not.toContain("Messagerie");
  });

  it("au modèle, seulement « N messages de Prénom » (prénom nettoyé), et seulement si c'est le seul téléphone de la personne", async () => {
    m.appareils = [TEL];
    const mo = moteur(m);
    mo.recevoirResume(TEL, resumeSchema.parse({ ...RESUME, messages: [{ app: "Messagerie secrète", de: "Léa", n: 3 }, { app: "Sms", de: "+33 6 12", n: 1 }] }));
    await mo.tourner();
    const u = m.demandes[0].user;
    expect(u).toContain("3 messages de Léa, 1 message d'un proche");
    expect(u).not.toMatch(/Messagerie|Sms|\+33|batterie/i);
    // Deux téléphones : rien des messages au modèle (la phrase part aux deux).
    const m2 = monde();
    const mo2 = moteur(m2);
    mo2.recevoirResume(TEL, resumeSchema.parse(RESUME));
    await mo2.tourner();
    expect(m2.demandes.map((d) => d.user).join("\n")).not.toContain("Léa");
  });

  it("pas de case rendez-vous quand le téléphone dit qu'un widget Agenda est posé", async () => {
    m.agenda.camille = [occ("r1", "Rdv", T0 + 5 * 3_600_000)];
    const mo = moteur(m, { oneShot: false });
    mo.recevoirResume(TEL, resumeSchema.parse({ ...RESUME, agendaPose: true }));
    await mo.tourner();
    expect(paquetDe(m, TEL.id)!.cases.some((c) => c.type === "rdv")).toBe(false);
    expect(paquetDe(m, TEL2.id)!.cases.some((c) => c.type === "rdv")).toBe(true);
  });

  it("oublié après 2 h ; le journal dit « résumé reçu », jamais une valeur ni un prénom", async () => {
    const mo = moteur(m, { oneShot: false });
    mo.recevoirResume(TEL, resumeSchema.parse(RESUME));
    await mo.tourner();
    expect(paquetDe(m, TEL.id)!.cases.some((c) => c.type === "messages")).toBe(true);
    m.now += RESUME_GARDE_MS;
    await mo.tourner();
    const p = paquetDe(m, TEL.id)!;
    expect(p.cases.some((c) => c.type === "messages" || c.type === "batterie")).toBe(false);
    expect(mo.resumes.taille()).toBe(0);
    const j = m.lignes.join("\n");
    expect(j).toContain("[moments] résumé reçu");
    expect(j).not.toMatch(/Léa|Messagerie|15|camille/);
  });

  it("un appareil qui n'est pas un téléphone d'Igor : ignoré", async () => {
    const mo = moteur(m, { oneShot: false });
    mo.recevoirResume(AUTORADIO, resumeSchema.parse(RESUME));
    mo.recevoirResume(ORPHELIN, resumeSchema.parse(RESUME));
    expect(mo.resumes.taille()).toBe(0);
  });
});

describe("le journal et le flux", () => {
  it("« moment changé (niveau, sujet) », jamais la phrase ni l'entité ni la personne", async () => {
    const m = monde();
    poser(m, CPU(91, "Processeur"));
    await moteur(m, { oneShot: false }).tourner();
    const j = m.lignes.join("\n");
    expect(j).toContain("moment changé (alerte, homelab)");
    expect(j).not.toMatch(/Processeur|homelab_cpu|camille|lea|91/);
  });

  it("`pour(personne, appareil)` calcule à la demande (la route `GET /site/app/moment`)", async () => {
    const m = monde();
    const mo = moteur(m);
    const p = await mo.pour("quelqu-un");
    expect(p.v).toBe(2);
    expect(p.liste.map((x) => x.niveau)).toEqual(["journee"]);
    expect(m.demandes).toEqual([]);
    expect((mo as unknown as { personnes: Map<string, unknown> }).personnes.has("quelqu-un")).toBe(false);
    mo.recevoirResume(TEL, resumeSchema.parse(RESUME));
    const pc = await mo.pour("camille", TEL.id);
    expect(m.demandes).toHaveLength(1);
    expect(pc.cases.some((c) => c.type === "messages")).toBe(true);
    expect((await mo.pour("camille", TEL2.id)).cases.some((c) => c.type === "messages")).toBe(false);
  });

  it("un changement d'une entité regardée relance le calcul 5 s après", async () => {
    vi.useFakeTimers();
    try {
      const m = monde();
      poser(m, TELE("x", "idle"));
      let ecoute: ((s: EntityState) => void) | undefined;
      const mo = new Moments({
        roles: ROLES, devices: { list: () => m.appareils },
        messages: { push: (id, out) => { m.pousses.push([id, out]); return true; }, onOpening: () => {} },
        ha: { getEntities: async () => [...m.etats.values()] },
        events: { subscribe: (l) => { ecoute = l; return () => { ecoute = undefined; }; } },
        meteoMaison: async () => null, now: () => m.now, log: () => {},
      });
      await mo.tourner();
      expect(ecoute).toBeDefined();
      const tourner = vi.spyOn(mo, "tourner");
      ecoute!(etat("light.autre", "on"));
      await vi.advanceTimersByTimeAsync(6000);
      expect(tourner).not.toHaveBeenCalled();
      ecoute!(etat("media_player.salon", "playing"));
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

describe("la phrase du moment pour le mur (phraseMur)", () => {
  let m: Monde;
  beforeEach(() => { m = monde(); });

  it("rend la phrase de tête déjà calculée pour le téléphone, sans appeler le modèle une fois de plus", async () => {
    m.reponses.push("Une phrase pour la maison.");
    const mo = moteur(m);
    await mo.tourner();
    const appels = m.demandes.length;
    const p = await mo.phraseMur("camille");
    expect(p?.phrase).toBe("Une phrase pour la maison.");
    // Dix demandes de plus du mur : aucun appel de plus (la phrase est gardée côté cœur).
    for (let i = 0; i < 10; i++) await mo.phraseMur("camille");
    expect(m.demandes.length).toBe(appels);
  });

  it("sans téléphone d'Igor pour cette personne : la phrase toute faite, sans modèle ni quota", async () => {
    const mo = moteur(m);
    const p = await mo.phraseMur("personne-sans-telephone");
    expect(p?.phrase).toBeTruthy();
    expect(m.demandes.length).toBe(0);
  });

  it("sans propriétaire connu : rien (le mur se tait)", async () => {
    expect(await moteur(m).phraseMur(undefined)).toBeUndefined();
  });
});
