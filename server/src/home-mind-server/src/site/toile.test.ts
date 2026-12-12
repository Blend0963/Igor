import { describe, expect, it } from "vitest";
import { PIECES, PlafondToile, TOILE_SYSTEM, parsePlan, reconnaitre, toileQuestion } from "./toile.js";
import type { SceneCard } from "./scene.js";

const CARTES: SceneCard[] = [
  { id: "c1", label: "meteo · Météo (page maison)", config: { type: "custom:igor-meteo-card" } },
  { id: "c2", label: "energie · Électricité (page maison)", config: { type: "custom:igor-energie-card", entity: "sensor.conso" } },
];
const LISIBLES = new Set(["camera.entree", "sensor.conso", "sensor.temperature"]);
const permis = { cartes: CARTES, lisible: (id: string) => LISIBLES.has(id) };

describe("reconnaitre (niveau 1, règles écrites)", () => {
  it("« Quelle est la météo ? » → meteo", () => {
    const p = reconnaitre("Quelle est la météo ?");
    expect(p?.niveau).toBe(1);
    expect(p?.pieces).toEqual([{ type: "meteo" }]);
  });

  it("« quel temps fait-il » → meteo, sans accents ni casse", () => {
    expect(reconnaitre("QUEL TEMPS fait-il demain ?")?.pieces).toEqual([{ type: "meteo" }]);
    expect(reconnaitre("La METEO")?.pieces).toEqual([{ type: "meteo" }]);
  });

  it("« mets un minuteur de 10 minutes pour le gratin » → minuteur 600 s, nom gratin", () => {
    expect(reconnaitre("mets un minuteur de 10 minutes pour le gratin")?.pieces).toEqual([{ type: "minuteur", secondes: 600, nom: "gratin" }]);
  });

  it("« minuteur gratin de 10 minutes » → nom gratin", () => {
    expect(reconnaitre("Minuteur gratin de 10 minutes")?.pieces).toEqual([{ type: "minuteur", secondes: 600, nom: "gratin" }]);
  });

  it("minuteur en secondes, en heures, sans nom", () => {
    expect(reconnaitre("un minuteur de 45 s")?.pieces).toEqual([{ type: "minuteur", secondes: 45 }]);
    expect(reconnaitre("minuteur 2 heures")?.pieces).toEqual([{ type: "minuteur", secondes: 7200 }]);
    expect(reconnaitre("minuteur de 1 h 30 min")?.pieces).toEqual([{ type: "minuteur", secondes: 5400 }]);
  });

  it("un minuteur sans durée, ou de plus d'un jour, n'est pas reconnu", () => {
    expect(reconnaitre("mets un minuteur")).toBeUndefined();
    expect(reconnaitre("minuteur de 30 heures")).toBeUndefined();
  });

  it("« combien font 1450 x 12 » → calculatrice avec l'expression", () => {
    expect(reconnaitre("combien font 1450 x 12 ?")?.pieces).toEqual([{ type: "calculatrice", expression: "1450 x 12" }]);
  });

  it("« la calculatrice » → calculatrice sans expression", () => {
    expect(reconnaitre("Ouvre la calculatrice")?.pieces).toEqual([{ type: "calculatrice" }]);
  });

  it("« combien font » sans calcul n'est pas reconnu", () => {
    expect(reconnaitre("combien font les fraises au marché")).toBeUndefined();
  });

  it("home lab, les machines, les serveurs → homelab", () => {
    expect(reconnaitre("montre le home lab")?.pieces).toEqual([{ type: "homelab" }]);
    expect(reconnaitre("Comment vont les serveurs ?")?.pieces).toEqual([{ type: "homelab" }]);
    expect(reconnaitre("les machines")?.pieces).toEqual([{ type: "homelab" }]);
  });

  it("caméra : seulement si une seule caméra est lisible", () => {
    expect(reconnaitre("montre la caméra", ["camera.entree"])?.pieces).toEqual([{ type: "camera", entite: "camera.entree" }]);
    expect(reconnaitre("montre la caméra", ["camera.entree", "camera.jardin"])).toBeUndefined();
    expect(reconnaitre("montre la caméra")).toBeUndefined();
  });

  it("« raconte une blague » → undefined", () => {
    expect(reconnaitre("raconte une blague")).toBeUndefined();
  });

  it("une demande composée (« … et … ») va au niveau 2", () => {
    expect(reconnaitre("la météo et un minuteur de 5 minutes")).toBeUndefined();
  });
});

describe("parsePlan (niveau 2, plan nettoyé)", () => {
  it("un JSON entouré de texte est accepté", () => {
    const p = parsePlan('Voici : {"phrase":"Il fait beau.","pieces":[{"type":"meteo"}]} Bonne journée', permis);
    expect(p).toMatchObject({ phrase: "Il fait beau.", pieces: [{ type: "meteo" }], niveau: 2 });
    expect(typeof p?.raison).toBe("string");
  });

  it("un type inconnu est retiré et les autres gardés", () => {
    const p = parsePlan('{"phrase":"x","pieces":[{"type":"html","code":"<script>"},{"type":"meteo"},{"type":"carte","id":"c2"}]}', permis);
    expect(p?.pieces).toEqual([{ type: "meteo" }, { type: "carte", id: "c2" }]);
  });

  it("5 pièces sont coupées à 3", () => {
    const p = parsePlan(JSON.stringify({ phrase: "x", pieces: [{ type: "meteo" }, { type: "homelab" }, { type: "calculatrice" }, { type: "texte", corps: "a" }, { type: "meteo" }] }), permis);
    expect(p?.pieces).toHaveLength(3);
  });

  it("400 lignes sont coupées à 50", () => {
    const lignes = Array.from({ length: 400 }, (_, i) => [`l${i}`, i]);
    const p = parsePlan(JSON.stringify({ phrase: "x", pieces: [{ type: "tableau", titre: "T", colonnes: ["a", "b"], lignes }] }), permis);
    const t = p?.pieces[0] as { type: string; lignes: unknown[] };
    expect(t.type).toBe("tableau");
    expect(t.lignes).toHaveLength(50);
  });

  it("le HTML d'une cellule ou d'un texte est retiré", () => {
    const p = parsePlan(JSON.stringify({ phrase: "<b>Bonjour</b>", pieces: [{ type: "tableau", titre: "T", colonnes: ["a"], lignes: [["<img src=x onerror=alert(1)>ok"]] }, { type: "texte", corps: "<script>x</script>fin" }] }), permis);
    expect(p?.phrase).toBe("Bonjour");
    expect((p?.pieces[0] as { lignes: unknown[][] }).lignes[0][0]).toBe("ok");
    expect((p?.pieces[1] as { corps: string }).corps).not.toContain("<");
  });

  it("une camera non lisible par le rôle est retirée", () => {
    const p = parsePlan('{"phrase":"x","pieces":[{"type":"camera","entite":"camera.chambre"},{"type":"camera","entite":"camera.entree"}]}', permis);
    expect(p?.pieces).toEqual([{ type: "camera", entite: "camera.entree" }]);
  });

  it("un graphique avec une entité non lisible est retiré", () => {
    const p = parsePlan('{"phrase":"x","pieces":[{"type":"graphique","entites":["sensor.conso","sensor.secret"],"heures":24},{"type":"graphique","entites":["sensor.conso"],"heures":24}]}', permis);
    expect(p?.pieces).toEqual([{ type: "graphique", entites: ["sensor.conso"], heures: 24 }]);
  });

  it("une carte absente du catalogue est retirée", () => {
    expect(parsePlan('{"phrase":"x","pieces":[{"type":"carte","id":"c99"}]}', permis)?.pieces).toEqual([]);
  });

  it("un minuteur hors bornes, une calculatrice avec des lettres sont retirés", () => {
    const p = parsePlan('{"phrase":"x","pieces":[{"type":"minuteur","secondes":0},{"type":"calculatrice","expression":"alert(1)"},{"type":"minuteur","secondes":60,"nom":"oeufs"}]}', permis);
    expect(p?.pieces).toEqual([{ type: "minuteur", secondes: 60, nom: "oeufs" }]);
  });

  it("un texte non JSON rend undefined", () => {
    expect(parsePlan("Je ne sais pas.", permis)).toBeUndefined();
    expect(parsePlan(undefined, permis)).toBeUndefined();
    expect(parsePlan("{pas du json}", permis)).toBeUndefined();
  });

  it("la phrase est coupée à 300 caractères", () => {
    expect(parsePlan(JSON.stringify({ phrase: "a".repeat(900), pieces: [] }), permis)?.phrase).toHaveLength(300);
  });
});

describe("TOILE_SYSTEM et toileQuestion", () => {
  it("la consigne cite chaque type et interdit d'inventer des chiffres", () => {
    for (const t of PIECES) expect(TOILE_SYSTEM).toContain(t);
    expect(TOILE_SYSTEM).toMatch(/invente/i);
    expect(TOILE_SYSTEM).toMatch(/JSON/);
  });

  it("la question porte la demande, la réponse, l'écran (≤ 1 200 car.) et les cartes", () => {
    const q = toileQuestion("ma conso ?", "Vous avez consommé…", "é".repeat(5000), CARTES);
    expect(q).toContain("ma conso ?");
    expect(q).toContain("Vous avez consommé");
    expect(q).toContain("c2 — energie");
    expect(q.length).toBeLessThan(2500);
  });
});

describe("PlafondToile", () => {
  it("la 201e prise du jour rend faux ; le lendemain, vrai", () => {
    let t = Date.UTC(2026, 11, 12, 10, 0); // 11 h à Paris
    const p = new PlafondToile(200, () => t);
    for (let i = 0; i < 200; i++) expect(p.prendre()).toBe(true);
    expect(p.prendre()).toBe(false);
    expect(p.compte()).toBe(200);
    t = Date.UTC(2026, 11, 13, 10, 0);
    expect(p.prendre()).toBe(true);
    expect(p.compte()).toBe(1);
  });

  it("la remise à zéro suit minuit à Paris, pas en temps universel", () => {
    let t = Date.UTC(2026, 11, 12, 22, 30); // 23 h 30 à Paris
    const p = new PlafondToile(1, () => t);
    expect(p.prendre()).toBe(true);
    t = Date.UTC(2026, 11, 12, 23, 10); // 0 h 10 le 13 à Paris, encore le 12 en UTC
    expect(p.prendre()).toBe(true);
  });
});
