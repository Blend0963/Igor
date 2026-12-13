import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RecentsMur, EPINGLES_MAX, RECENTS_MAX, RECENTS_JOURS, piecesVivantes } from "./recents.js";

const piece = (type: string, ref: Record<string, unknown> = {}) => ({ id: "pAAAAAAAAAA", type, sorte: "native", ref, donnees: { secret: 1 }, boutons: [{ id: "b1", libelle: "x", genre: "action", jeton: "j".repeat(22) }] }) as never;
const PLAN = { phrase: "Voici la météo.", pieces: [piece("meteo", { lieu: "maison" }), piece("question", { question: "?" })] };

describe("les Récents du mur", () => {
  it("garde le plan sans données ni jetons, et le relit après un redémarrage", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recents-"));
    const fichier = path.join(dir, "mur-recents.json");
    const r = new RecentsMur({ fichier });
    const a = r.ajouter("m1", "Quel temps ?", PLAN)!;
    expect(a.pieces).toEqual([{ type: "meteo", ref: { lieu: "maison" } }]);
    expect(fs.readFileSync(fichier, "utf8")).not.toContain("jjjj");
    expect(fs.statSync(fichier).mode & 0o777).toBe(0o600);
    expect(new RecentsMur({ fichier }).liste("m1")[0]).toMatchObject({ id: a.id, question: "Quel temps ?", phrase: "Voici la météo." });
    expect(new RecentsMur({ fichier }).liste("autre")).toEqual([]);
  });

  it("n'en garde que 30 jours, sauf les épinglées ; 6 épingles au plus", () => {
    let t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    const vieux = r.ajouter("m1", "a", PLAN)!;
    const epingle = r.ajouter("m1", "b", PLAN)!;
    expect(r.epingler("m1", epingle.id, true)).toBe(true);
    t += 31 * 86_400_000;
    expect(r.liste("m1").map((x) => x.id)).toEqual([epingle.id]);
    expect(r.lire("m1", vieux.id)).toBeUndefined();
    for (let i = 0; i < EPINGLES_MAX - 1; i++) r.epingler("m1", r.ajouter("m1", `q${i}`, PLAN)!.id, true);
    expect(r.epingler("m1", r.ajouter("m1", "trop", PLAN)!.id, true)).toBe(false);
    expect(r.epingles("m1")).toHaveLength(EPINGLES_MAX);
  });

  it("remplace la même question, oublie, et respecte le plafond", () => {
    const r = new RecentsMur();
    const a = r.ajouter("m1", "Quel temps ?", PLAN)!;
    r.epingler("m1", a.id, true);
    const b = r.ajouter("m1", "quel temps ?", PLAN)!;
    expect(r.liste("m1")).toHaveLength(1);
    expect(r.liste("m1")[0]).toMatchObject({ id: b.id, epingle: true });
    expect(r.oublier("m1", b.id)).toBe(true);
    expect(r.oublier("m1", b.id)).toBe(false);
    for (let i = 0; i < RECENTS_MAX + 5; i++) r.ajouter("m1", `q${i}`, PLAN);
    expect(r.liste("m1")).toHaveLength(RECENTS_MAX);
    expect(r.ajouter("m1", "rien", { phrase: "x", pieces: [piece("question")] })).toBeUndefined();
  });

  it("garde un récent de 29 jours et oublie celui de 31 jours", () => {
    const J = 86_400_000;
    let t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    expect(RECENTS_JOURS).toBe(30);
    const a = r.ajouter("m1", "a", PLAN)!;
    t += 29 * J;
    expect(r.lire("m1", a.id)).toBeDefined();
    t += 2 * J;
    expect(r.lire("m1", a.id)).toBeUndefined();
  });

  it("un élément jeté est présent à +23 h et absent à +25 h, sans toucher aux autres", () => {
    const H = 3_600_000;
    let t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    const autre = r.ajouter("m1", "autre", PLAN)!;
    const j = r.jeter("m1", "Quel temps ?", PLAN, t)!;
    expect(j.oublier_a).toBe(t + 24 * H);
    t += 23 * H;
    expect(r.lire("m1", j.id)).toBeDefined();
    t += 2 * H;
    expect(r.lire("m1", j.id)).toBeUndefined();
    expect(r.lire("m1", autre.id)).toBeDefined();
    expect(r.liste("m2")).toEqual([]);
  });

  it("jeter la même question remplace l'ancienne ; un jeté qu'on épingle ne s'oublie plus", () => {
    const H = 3_600_000;
    let t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    r.ajouter("m1", "Quel temps ?", PLAN);
    const j = r.jeter("m1", "quel temps ?", PLAN, t)!;
    expect(r.liste("m1")).toHaveLength(1);
    expect(r.epingler("m1", j.id, true)).toBe(true);
    t += 48 * H;
    expect(r.lire("m1", j.id)).toMatchObject({ epingle: true });
    expect(r.lire("m1", j.id)?.oublier_a).toBeUndefined();
  });

  it("jeter une épinglée garde l'épingle et ne programme aucun oubli ; rien de rouvrable : rien de gardé", () => {
    const t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t + 5 * 86_400_000 });
    const a = r.ajouter("m1", "Quel temps ?", PLAN)!;
    r.epingler("m1", a.id, true);
    const j = r.jeter("m1", "Quel temps ?", PLAN, t)!;
    expect(j.epingle).toBe(true);
    expect(j.oublier_a).toBeUndefined();
    expect(r.lire("m1", j.id)).toBeDefined();
    expect(r.jeter("m1", "rien", { phrase: "x", pieces: [piece("question")] }, t)).toBeUndefined();
  });

  it("l'oubli est écrit, relu après un redémarrage, et un ancien fichier sans oublier_a se lit sans erreur", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recents-"));
    const fichier = path.join(dir, "mur-recents.json");
    const t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ fichier, now: () => t });
    const j = r.jeter("m1", "Quel temps ?", PLAN, t)!;
    expect(new RecentsMur({ fichier, now: () => t + 3_600_000 }).lire("m1", j.id)?.oublier_a).toBe(t + 86_400_000);
    expect(new RecentsMur({ fichier, now: () => t + 25 * 3_600_000 }).liste("m1")).toEqual([]);
    // Ancien format : aucun champ oublier_a.
    const id = "11111111-2222-3333-4444-555555555555";
    fs.writeFileSync(fichier, JSON.stringify({ m1: [{ id, a: t, question: "q", phrase: "p", pieces: [{ type: "meteo", ref: { lieu: "maison" } }], epingle: false }] }));
    const vieux = new RecentsMur({ fichier, now: () => t + 3_600_000 });
    expect(vieux.liste("m1")).toHaveLength(1);
    expect(vieux.lire("m1", id)?.oublier_a).toBeUndefined();
  });

  it("un oublier_a qui n'est pas un nombre est ignoré ; un JSON cassé donne une liste vide", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recents-"));
    const fichier = path.join(dir, "mur-recents.json");
    const t = Date.UTC(2026, 11, 1);
    const id = "11111111-2222-3333-4444-555555555555";
    fs.writeFileSync(fichier, JSON.stringify({ m1: [{ id, a: t, question: "q", phrase: "p", pieces: [{ type: "meteo", ref: {} }], epingle: false, oublier_a: "demain" }] }));
    expect(new RecentsMur({ fichier, now: () => t }).lire("m1", id)?.oublier_a).toBeUndefined();
    fs.writeFileSync(fichier, "{ pas du json");
    expect(new RecentsMur({ fichier, now: () => t }).liste("m1")).toEqual([]);
  });

  it("bornes exactes : un récent de 30 jours pile est gardé, à 24 h pile un jeté est oublié", () => {
    const J = 86_400_000;
    let t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    const a = r.ajouter("m1", "a", PLAN)!;
    const b = r.ajouter("m1", "b", PLAN)!;
    const t0 = t;
    r.jeterElement("m1", b.id, t0);
    t = t0 + J - 1;
    expect(r.lire("m1", b.id)).toBeDefined();
    t = t0 + J;
    expect(r.lire("m1", b.id)).toBeUndefined();
    t = t0 + 30 * J;
    expect(r.lire("m1", a.id)).toBeDefined();
    t = t0 + 30 * J + 1;
    expect(r.lire("m1", a.id)).toBeUndefined();
  });

  it("jeterElement pose l'oubli en place : même id, même date, une jetée rejouée ne change rien", () => {
    const H = 3_600_000;
    let t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    const a = r.ajouter("m1", "a", PLAN)!;
    const avant = r.lire("m1", a.id)!.a;
    t += H;
    expect(r.jeterElement("m1", a.id, t)).toBe(true);
    const oubli = t + 24 * H;
    expect(r.lire("m1", a.id)).toMatchObject({ id: a.id, a: avant, oublier_a: oubli });
    t += 2 * H;
    expect(r.jeterElement("m1", a.id, t)).toBe(true);
    expect(r.lire("m1", a.id)?.oublier_a).toBe(oubli);
    expect(r.jeterElement("m1", "inconnu", t)).toBe(false);
    expect(r.jeterElement("m2", a.id, t)).toBe(false);
  });

  it("jeterElement : une épinglée n'est pas oubliée ; un jeté redemandé (même question) revient sans oubli", () => {
    const t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t + 5 * 86_400_000 });
    const a = r.ajouter("m1", "Quel temps ?", PLAN)!;
    r.epingler("m1", a.id, true);
    expect(r.jeterElement("m1", a.id, t)).toBe(true);
    expect(r.lire("m1", a.id)?.oublier_a).toBeUndefined();
    const b = r.ajouter("m1", "autre", PLAN)!;
    r.jeterElement("m1", b.id, t + 5 * 86_400_000);
    const c = r.ajouter("m1", "AUTRE", PLAN)!;
    expect(r.lire("m1", c.id)).toBeDefined();
    expect(r.lire("m1", c.id)?.oublier_a).toBeUndefined();
    expect(r.lire("m1", b.id)).toBeUndefined();
  });

  it("jeterElement avec une pièce : elle est notée jetée, les indices restent stables, la rejouer ne fait rien", () => {
    const t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    const plan = { phrase: "x", pieces: [piece("meteo", { lieu: "maison" }), piece("vignette", { id: "c1" })] };
    const a = r.ajouter("m1", "deux pièces", plan)!;
    expect(r.jeterElement("m1", a.id, t, 0)).toBe(true);
    expect(r.jeterElement("m1", a.id, t, 0)).toBe(true);
    expect(r.lire("m1", a.id)).toMatchObject({ jetees: [0] });
    expect(r.lire("m1", a.id)?.pieces).toHaveLength(2);
    expect(r.lire("m1", a.id)?.oublier_a).toBeUndefined();
    // Une pièce au-delà de celles qui sont gardées : rien ne change.
    expect(r.jeterElement("m1", a.id, t, 2)).toBe(true);
    expect(r.lire("m1", a.id)?.jetees).toEqual([0]);
  });

  it("jeter toutes les pièces pose l'oubli, et les pièces jetées survivent à un redémarrage", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recents-"));
    const fichier = path.join(dir, "mur-recents.json");
    const t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ fichier, now: () => t });
    const plan = { phrase: "x", pieces: [piece("meteo"), piece("vignette", { id: "c1" }), piece("meteo", { lieu: "x" })] };
    const a = r.ajouter("m1", "trois", plan)!;
    r.jeterElement("m1", a.id, t, 0);
    r.jeterElement("m1", a.id, t, 2);
    expect(new RecentsMur({ fichier, now: () => t }).lire("m1", a.id)).toMatchObject({ jetees: [0, 2] });
    expect(r.lire("m1", a.id)?.oublier_a).toBeUndefined();
    r.jeterElement("m1", a.id, t, 1);
    expect(r.lire("m1", a.id)?.oublier_a).toBe(t + 86_400_000);
  });

  it("un JSON cassé est mis de côté en .casse avant la première écriture, une seule fois", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recents-"));
    const fichier = path.join(dir, "mur-recents.json");
    fs.writeFileSync(fichier, "{ pas du json");
    const r = new RecentsMur({ fichier });
    expect(fs.existsSync(`${fichier}.casse`)).toBe(false);
    r.ajouter("m1", "a", PLAN);
    expect(fs.readFileSync(`${fichier}.casse`, "utf8")).toBe("{ pas du json");
    expect(JSON.parse(fs.readFileSync(fichier, "utf8")).m1).toHaveLength(1);
    r.ajouter("m1", "b", PLAN);
    expect(fs.readFileSync(`${fichier}.casse`, "utf8")).toBe("{ pas du json");
    // Un fichier absent n'en fait pas.
    const neuf = path.join(dir, "autre.json");
    new RecentsMur({ fichier: neuf }).ajouter("m1", "a", PLAN);
    expect(fs.existsSync(`${neuf}.casse`)).toBe(false);
  });

  it("le rang de la fenêtre est celui du plan : [question, météo, caméra], piece 2 jette la caméra", () => {
    const t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    const a = r.ajouter("m1", "trois", { phrase: "x", pieces: [piece("question"), piece("meteo", { lieu: "maison" }), piece("camera", { entite: "camera.x" })] })!;
    expect(a.pieces.map((p) => p.type)).toEqual(["meteo", "camera"]);
    expect(a.rangs).toEqual([1, 2]);
    expect(r.jeterElement("m1", a.id, t, 2)).toBe(true);
    expect(piecesVivantes(r.lire("m1", a.id)!).map((p) => p.type)).toEqual(["meteo"]);
    // Le rang d'une pièce non gardée (la question) ou absent : 200, rien ne change.
    expect(r.jeterElement("m1", a.id, t, 0)).toBe(true);
    expect(r.jeterElement("m1", a.id, t, 2)).toBe(true);
    expect(piecesVivantes(r.lire("m1", a.id)!).map((p) => p.type)).toEqual(["meteo"]);
    expect(r.lire("m1", a.id)?.oublier_a).toBeUndefined();
    expect(r.jeterElement("m1", a.id, t, 1)).toBe(true);
    expect(r.lire("m1", a.id)?.oublier_a).toBe(t + 86_400_000);
  });

  it("les rangs sont écrits, relus ; un ancien fichier sans rangs se lit comme 0, 1, 2", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recents-"));
    const fichier = path.join(dir, "mur-recents.json");
    const t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ fichier, now: () => t });
    const a = r.ajouter("m1", "trois", { phrase: "x", pieces: [piece("question"), piece("meteo", { lieu: "maison" })] })!;
    expect(new RecentsMur({ fichier, now: () => t }).lire("m1", a.id)?.rangs).toEqual([1]);
    const id = "11111111-2222-3333-4444-555555555555";
    fs.writeFileSync(fichier, JSON.stringify({ m1: [{ id, a: t, question: "q", phrase: "p", pieces: [{ type: "meteo", ref: {} }, { type: "camera", ref: {} }], epingle: false }] }));
    const vieux = new RecentsMur({ fichier, now: () => t });
    expect(vieux.lire("m1", id)?.rangs).toEqual([0, 1]);
    vieux.jeterElement("m1", id, t, 1);
    expect(piecesVivantes(vieux.lire("m1", id)!).map((p) => p.type)).toEqual(["meteo"]);
  });

  it("épingler remet les pièces jetées ; un Récent entièrement jeté n'apparaît plus dans la liste", () => {
    const t = Date.UTC(2026, 11, 1);
    const r = new RecentsMur({ now: () => t });
    const deux = { phrase: "x", pieces: [piece("meteo", { lieu: "maison" }), piece("camera", { entite: "camera.x" })] };
    const a = r.ajouter("m1", "a", deux)!;
    r.jeterElement("m1", a.id, t, 0);
    expect(r.epingler("m1", a.id, true)).toBe(true);
    expect(r.lire("m1", a.id)?.jetees).toBeUndefined();
    expect(piecesVivantes(r.lire("m1", a.id)!)).toHaveLength(2);
    const b = r.ajouter("m1", "b", deux)!;
    r.jeterElement("m1", b.id, t, 0);
    r.jeterElement("m1", b.id, t, 1);
    expect(r.liste("m1").map((x) => x.id)).toEqual([a.id]);
    expect(r.lire("m1", b.id)).toBeDefined();
  });
});
