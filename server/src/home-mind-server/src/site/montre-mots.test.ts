import { describe, it, expect } from "vitest";
import { contexteMatin, contexteSeance, contexteSemaine, CONSIGNE_MOT, MotsIgor, type ResumeMatin } from "./montre-mots.js";
import { CarnetMontre } from "./montre-carnet.js";
import type { SeanceLue } from "./montre-carnet.js";
import type { ResumeNuit } from "./montre-calculs.js";

const jour = (o: Partial<ResumeMatin> = {}): ResumeMatin => ({
  date: "2026-12-19", repos: 48, pas: 6240, calories: null, bpmMin: null, bpmMax: null, bpmMoy: null, stressMoy: 25,
  energieMin: 20, energieMax: 78, energieFin: 40, spo2Min: null, spo2Moy: 96, respirationMoy: null,
  forme: { vo2max: 51, vo2maxVelo: null, ageForme: null, chargeAigue: null, chargeChronique: null, recuperationH: 12 },
  vfc: { moyenneNuitMs: 62, max5MinMs: null, baseBasseMs: null, baseHauteMs: null, statut: "equilibre" },
  ...o,
});
const nuit: ResumeNuit = { id: "n1", debut: 0, fin: 6 * 3600_000, score: 74, dureeMin: 360, profondMin: 112, legerMin: 200, paradoxalMin: 40, eveilMin: 8, phases: [] };
const seance = (o: Partial<SeanceLue> = {}): SeanceLue => ({
  id: "s1", sport: "course", debut: Date.UTC(2026, 11, 18, 7), dureeS: 3000, distanceM: 10_000, dPlus: 120, dMoins: 118, calories: 600,
  poulsMoy: 152, poulsMax: 181, cadenceMoy: 170, fitId: null, gps: true, allureMoyS: 300,
  apercu: [[48.85, 2.35], [48.86, 2.36]], meilleurs: { 1000: 280, 5000: 1450, 10000: 2990 } as unknown as SeanceLue["meilleurs"], zonesS: [0, 600, 1200, 900, 300], zonesMax: 190,
  teAerobie: 3.4, teAnaerobie: 1.2, recuperationH: 24, vo2max: 51,
  meteo: { temp: 6, condition: "pluie", lieu: "Montreuil" } as unknown as SeanceLue["meteo"], nom: "Avec Camille au bois", categorie: "course" as SeanceLue["categorie"],
  ...o,
});

describe("le contexte du mot d'Igor", () => {
  it("le contexte du matin ne contient ni position ni prénom", () => {
    const t = contexteMatin(jour(), nuit);
    expect(t).not.toMatch(/48[.,]8|2[.,]35|Camille|Montreuil/);
  });
  it("cite Body Battery, VFC et pouls au repos quand la montre les donne", () => {
    const t = contexteMatin(jour(), nuit);
    expect(t).toContain("Body Battery");
    expect(t).toContain("40");
    expect(t).toContain("VFC");
    expect(t).toContain("62 ms");
    expect(t).toContain("Pouls au repos : 48");
    expect(t).toContain("6 h 00");
  });
  it("et rien quand ils manquent", () => {
    const t = contexteMatin(jour({ energieFin: null, energieMax: null, energieMin: null, vfc: null, repos: null, forme: null }), null);
    expect(t).not.toMatch(/Body Battery|VFC|Pouls au repos|Sommeil|Récupération/);
  });
  it("le contexte d'une séance : mesures, sans tracé, lieu ni nom donné", () => {
    const t = contexteSeance(seance(), [seance(), seance({ id: "s2", distanceM: 5000 })]);
    expect(t).toContain("10,0 km");
    expect(t).toContain("Training Effect aérobie : 3.4");
    expect(t).toContain("Récupération");
    expect(t).not.toMatch(/48[.,]8|Camille|Montreuil|bois/);
    expect(t).toContain("2 séances");
  });
  it("le contexte de la semaine compte séances et nuits", () => {
    const t = contexteSemaine([jour()], [nuit], [seance()]);
    expect(t).toContain("1 séance");
    expect(t).toContain("Sommeil moyen");
  });
  it("la consigne : vouvoiement, deux phrases, pas de diagnostic, pas de nombre inventé", () => {
    expect(CONSIGNE_MOT).toMatch(/vouvoy/i);
    expect(CONSIGNE_MOT).toMatch(/deux phrases/);
    expect(CONSIGNE_MOT).toMatch(/diagnostic/);
    expect(CONSIGNE_MOT).toMatch(/invente/);
  });
});

describe("MotsIgor", () => {
  const avecJour = () => {
    const c = new CarnetMontre(":memory:", { now: () => Date.UTC(2026, 11, 19, 8), fuseau: () => "Europe/Paris" });
    c.ecrireJour({ v: 1, type: "jour", date: "2026-12-19", points: [], repos: 48, pas: 1000, calories: null, detections: [], distanceM: null, montee: null, descente: null, minutesModerees: null, minutesSoutenues: null, tempMin: null, tempMax: null, solaire: [], batterie: [], forme: null, vfc: null } as never);
    return c;
  };
  it("un deuxième appel le même jour ne rappelle pas le modèle", async () => {
    let appels = 0;
    const m = new MotsIgor({ oneShot: async () => { appels++; return "Bonne nuit, reposez-vous."; }, now: () => Date.UTC(2026, 11, 19, 8), fuseau: () => "Europe/Paris" });
    const c = avecJour();
    const a = (await m.mot(c, "matin"))!;
    const b = (await m.mot(c, "matin"))!;
    expect(a.texte).toBe("Bonne nuit, reposez-vous.");
    expect(b.texte).toBe(a.texte);
    expect(appels).toBe(1);
    expect(a.sources).toContain("montre");
  });
  it("sans modèle, texte null", async () => {
    const m = new MotsIgor({ now: () => Date.UTC(2026, 11, 19, 8), fuseau: () => "Europe/Paris" });
    expect((await m.mot(avecJour(), "matin"))!.texte).toBeNull();
  });
  it("sans aucune mesure, pas d'appel et texte null", async () => {
    let appels = 0;
    const m = new MotsIgor({ oneShot: async () => { appels++; return "x"; }, now: () => Date.UTC(2026, 11, 19, 8), fuseau: () => "Europe/Paris" });
    const c = new CarnetMontre(":memory:", { now: () => Date.UTC(2026, 11, 19, 8) });
    expect((await m.mot(c, "matin"))!.texte).toBeNull();
    expect(appels).toBe(0);
  });
  it("une séance inconnue : undefined (404 côté route)", async () => {
    const m = new MotsIgor({ oneShot: async () => "x", now: () => Date.UTC(2026, 11, 19, 8), fuseau: () => "Europe/Paris" });
    expect(await m.mot(avecJour(), "seance", "inconnue")).toBeUndefined();
  });
  it("la réponse est nettoyée et coupée", async () => {
    const m = new MotsIgor({ oneShot: async () => "  « Belle séance.\u0007 »  " + "x".repeat(600), now: () => Date.UTC(2026, 11, 19, 8), fuseau: () => "Europe/Paris" });
    const t = (await m.mot(avecJour(), "matin"))!.texte!;
    expect(t.length).toBeLessThanOrEqual(300);
    expect(t).not.toContain("\u0007");
  });
});
