import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MemoireMur, SILENCE_MS } from "./memoire-mur.js";

const T = Date.UTC(2026, 11, 13, 10, 0, 0);
let dossier: string;
beforeEach(() => { dossier = fs.mkdtempSync(path.join(os.tmpdir(), "mur-mem-")); });
afterEach(() => fs.rmSync(dossier, { recursive: true, force: true }));

describe("la mémoire du mur", () => {
  it("« Plus tard » masque un moment jusqu'à l'heure dite", () => {
    const m = new MemoireMur();
    m.plusTard("alerte-1", T + 3_600_000);
    expect(m.masque("alerte-1", T + 3_599_000)).toBe(true);
    expect(m.masque("alerte-1", T + 3_600_000)).toBe(false);
    expect(m.masque("autre", T)).toBe(false);
  });

  it("deux « Non » en 7 jours coupent le sujet 7 jours ; un seul non", () => {
    const m = new MemoireMur();
    m.non("homelab", T);
    expect(m.coupe("homelab", T + 1)).toBe(false);
    m.non("homelab", T + 86_400_000);
    expect(m.coupe("homelab", T + 86_400_001)).toBe(true);
    expect(m.coupe("homelab", T + 86_400_000 + SILENCE_MS - 1)).toBe(true);
    expect(m.coupe("homelab", T + 86_400_000 + SILENCE_MS)).toBe(false);
    expect(m.coupe("muette", T + 86_400_001)).toBe(false);
  });

  it("le sujet securite ne se coupe pas par deux « Non », même rapprochés (M-6)", () => {
    const m = new MemoireMur();
    m.non("securite", T);
    m.non("securite", T + 1000);
    m.non("securite", T + 2000);
    expect(m.coupe("securite", T + 3000)).toBe(false);
    expect(m.silences(T + 3000)).toEqual({});
    // Dans « Réglages d'Igor », il se coupe toujours.
    m.coupeSujet("securite", true);
    expect(m.coupe("securite", T + 3000)).toBe(true);
  });

  it("un ancien silence de securite, resté dans le fichier, n'est plus lu (M-6)", () => {
    const f = path.join(dossier, "p.json");
    fs.writeFileSync(f, JSON.stringify({ coupesJusqua: { securite: T + SILENCE_MS, homelab: T + SILENCE_MS } }));
    const m = new MemoireMur(f);
    expect(m.coupe("securite", T)).toBe(false);
    expect(m.coupe("homelab", T)).toBe(true);
  });

  it("deux « Non » espacés de plus de 7 jours ne coupent pas", () => {
    const m = new MemoireMur();
    m.non("securite", T);
    m.non("securite", T + SILENCE_MS + 1);
    expect(m.coupe("securite", T + SILENCE_MS + 2)).toBe(false);
  });

  it("les sujets coupés par les réglages et le compteur se règlent", () => {
    const m = new MemoireMur();
    expect(m.compteurVisible).toBe(true);
    m.coupeSujet("chauffage", true);
    m.compteurVisible = false;
    expect(m.sujetsCoupes.has("chauffage")).toBe(true);
    expect(m.coupe("chauffage", T)).toBe(true);
    m.coupeSujet("chauffage", false);
    expect(m.coupe("chauffage", T)).toBe(false);
  });

  it("écrit de façon atomique et se relit", () => {
    const f = path.join(dossier, "mur-propositions.json");
    const m = new MemoireMur(f);
    m.plusTard("x", T + 10_000);
    m.coupeSujet("depart", true);
    expect(fs.existsSync(`${f}.tmp`)).toBe(false);
    expect((fs.statSync(f).mode & 0o777).toString(8)).toBe("600");
    const r = new MemoireMur(f);
    expect(r.masque("x", T)).toBe(true);
    expect(r.sujetsCoupes.has("depart")).toBe(true);
  });

  it("un JSON cassé donne une mémoire vide, sans planter", () => {
    const f = path.join(dossier, "mur-propositions.json");
    fs.writeFileSync(f, "{ pas du json");
    const m = new MemoireMur(f);
    expect(m.masque("x", T)).toBe(false);
    expect(m.sujetsCoupes.size).toBe(0);
    m.plusTard("x", T + 1000);
    expect(new MemoireMur(f).masque("x", T)).toBe(true);
  });

  it("ignore les valeurs mal formées d'un fichier lisible", () => {
    const f = path.join(dossier, "mur-propositions.json");
    fs.writeFileSync(f, JSON.stringify({ plusTard: { a: "demain", b: T + 5 }, coupes: ["depart", 3, "inconnu"], non: { homelab: "x" }, compteurVisible: "oui" }));
    const m = new MemoireMur(f);
    expect(m.masque("a", T)).toBe(false);
    expect(m.masque("b", T)).toBe(true);
    expect([...m.sujetsCoupes]).toEqual(["depart"]);
    expect(m.compteurVisible).toBe(true);
  });

  it("garde ce qu'il ne connaît pas à la réécriture", () => {
    const f = path.join(dossier, "mur-propositions.json");
    fs.writeFileSync(f, JSON.stringify({ autre: { mur1: { x: "A" } } }));
    const m = new MemoireMur(f);
    m.plusTard("x", T + 1000);
    expect(JSON.parse(fs.readFileSync(f, "utf8")).autre).toEqual({ mur1: { x: "A" } });
  });
});

describe("le réglage des passages de chaque mur", () => {
  const f = () => path.join(dossier, "mur-propositions.json");

  it("un fichier d'avant, sans le champ, veut dire aucun réglage ; les autres champs restent", () => {
    fs.writeFileSync(f(), JSON.stringify({ plusTard: { a: T + 5 }, compteurVisible: false }));
    const m = new MemoireMur(f());
    expect(m.passages("mur1")).toBeUndefined();
    expect(m.passagesAnnulable("mur1")).toBe(false);
    expect(m.masque("a", T)).toBe(true);
    expect(m.compteurVisible).toBe(false);
  });

  it("garde le réglage par mur, et le relit", () => {
    const m = new MemoireMur(f());
    m.reglerPassages("mur1", { arret: "Gare", ligne: "J", sens: "Paris" });
    m.reglerPassages("mur2", { arret: "Mairie" });
    const relu = new MemoireMur(f());
    expect(relu.passages("mur1")).toEqual({ arret: "Gare", ligne: "J", sens: "Paris" });
    expect(relu.passages("mur2")).toEqual({ arret: "Mairie" });
    expect(relu.passages("mur3")).toBeUndefined();
    expect(JSON.parse(fs.readFileSync(f(), "utf8")).passages.mur2).toEqual({ arret: "Mairie", avant: null });
  });

  it("annuler remet le réglage d'avant, puis plus rien à annuler", () => {
    const m = new MemoireMur(f());
    m.reglerPassages("mur1", { arret: "Gare", ligne: "J" });
    m.reglerPassages("mur1", { arret: "Mairie", ligne: "91" });
    expect(m.passages("mur1")).toEqual({ arret: "Mairie", ligne: "91" });
    expect(m.passagesAnnulable("mur1")).toBe(true);
    expect(m.annulerPassages("mur1")).toBe(true);
    expect(m.passages("mur1")).toEqual({ arret: "Gare", ligne: "J" });
    expect(m.annulerPassages("mur1")).toBe(false);
    expect(new MemoireMur(f()).passages("mur1")).toEqual({ arret: "Gare", ligne: "J" });
  });

  it("annuler un premier réglage rend l'arrêt le plus proche (aucun réglage)", () => {
    const m = new MemoireMur(f());
    m.reglerPassages("mur1", { arret: "Gare", ligne: "J" });
    expect(m.annulerPassages("mur1")).toBe(true);
    expect(m.passages("mur1")).toBeUndefined();
  });

  it("retirer le réglage se défait aussi", () => {
    const m = new MemoireMur(f());
    m.reglerPassages("mur1", { arret: "Gare", ligne: "J" });
    m.reglerPassages("mur1", undefined);
    expect(m.passages("mur1")).toBeUndefined();
    expect(m.passagesAnnulable("mur1")).toBe(true);
    expect(new MemoireMur(f()).annulerPassages("mur1")).toBe(true);
  });

  it("redire le même réglage ne perd pas le « avant »", () => {
    const m = new MemoireMur(f());
    m.reglerPassages("mur1", { arret: "Gare", ligne: "J" });
    m.reglerPassages("mur1", { arret: "Mairie", ligne: "91" });
    m.reglerPassages("mur1", { arret: "Mairie", ligne: "91" });
    m.annulerPassages("mur1");
    expect(m.passages("mur1")).toEqual({ arret: "Gare", ligne: "J" });
  });

  it("borne les textes, le nombre de murs, et ignore les valeurs mal formées", () => {
    const m = new MemoireMur(f());
    m.reglerPassages("mur1", { arret: "x".repeat(500), ligne: "L".repeat(50), sens: "s".repeat(500) });
    const p = m.passages("mur1")!;
    expect(p.arret).toHaveLength(80);
    expect(p.ligne).toHaveLength(20);
    expect(p.sens).toHaveLength(80);
    m.reglerPassages("", { arret: "A" });
    m.reglerPassages("i".repeat(101), { arret: "A" });
    m.reglerPassages("mur2", { arret: "" });
    expect(m.passages("")).toBeUndefined();
    expect(m.passages("mur2")).toBeUndefined();
    for (let i = 0; i < 40; i++) m.reglerPassages(`m${i}`, { arret: "A" });
    expect(Object.keys(JSON.parse(fs.readFileSync(f(), "utf8")).passages).length).toBeLessThanOrEqual(20);
    fs.writeFileSync(f(), JSON.stringify({ passages: { a: "x", b: { arret: 3 }, c: { arret: "Ok", ligne: 5, avant: "non" }, d: [] } }));
    const r = new MemoireMur(f());
    expect(r.passages("a")).toBeUndefined();
    expect(r.passages("b")).toBeUndefined();
    expect(r.passages("c")).toEqual({ arret: "Ok" });
    expect(r.passages("d")).toBeUndefined();
  });
});
