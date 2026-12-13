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

  it("garde ce qu'il ne connaît pas à la réécriture (réglage des passages, tâche suivante)", () => {
    const f = path.join(dossier, "mur-propositions.json");
    fs.writeFileSync(f, JSON.stringify({ passages: { mur1: { arret: "A" } } }));
    const m = new MemoireMur(f);
    m.plusTard("x", T + 1000);
    expect(JSON.parse(fs.readFileSync(f, "utf8")).passages).toEqual({ mur1: { arret: "A" } });
  });
});
