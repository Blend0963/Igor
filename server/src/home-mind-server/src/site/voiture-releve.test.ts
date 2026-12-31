import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { gz, J, releve, T0 } from "./voiture-releve-kit.js";
import { lireReleve, resumeReleve, tendance } from "./voiture-releve.js";

describe("le relevé", () => {
  it("se lit, et se résume", () => {
    const r = lireReleve(T0, gz(releve()))!;
    expect(r.col["0D"][299]).toBe(50);
    expect(r.col["100"].slice(0, 2)).toEqual([14.1, null]);
    expect(resumeReleve(r)).toEqual({ montee: 6, eauMax: 88, charge: 14.1, turboMax: 1.32, turboRegime: 2000, airMax: 118.4, fap: 14 });
  });
  it("rien de lu, rien d'inventé", () => {
    const r = lireReleve(T0, gz(releve({ n: 5, col: { "0D": [0, 1, 2, 3, 4] } })))!;
    expect(resumeReleve(r)).toEqual({ montee: null, eauMax: null, charge: null, turboMax: null, turboRegime: null, airMax: null, fap: null });
  });
  it("moteur déjà chaud au départ : pas de temps de montée", () => {
    expect(resumeReleve(lireReleve(T0, gz(releve({ n: 3, col: { "05": [84, 85, 86] } })))!).montee).toBeNull();
  });
  it("refuse ce qui n'a pas la forme, un autre identifiant, une bombe", () => {
    const r = releve();
    expect(lireReleve(T0 + 1, gz(r))).toBeUndefined();
    for (const x of [{ ...r, n: 3 }, { ...r, n: 1e9 }, { ...r, pas: 1 }, { ...r, col: { "__proto__x": { k: 1, d: [] } } }, { ...r, autre: 1 }, { ...r, codes: [{ a: T0, code: "=CMD", description: "", attente: false }] }, { ...r, serie: "court" }]) expect(lireReleve(T0, gz(x))).toBeUndefined();
    expect(lireReleve(T0, "pas du base64")).toBeUndefined();
    expect(lireReleve(T0, gzipSync(Buffer.alloc(20 * 1024 * 1024)).toString("base64"))).toBeUndefined();
  });
});

describe("les tendances", () => {
  const suite = (f: (i: number) => number, n = 20, pas = 5 * J) => Array.from({ length: n }, (_, i) => ({ a: T0 + i * pas, v: f(i) }));
  it("moins de dix trajets, ou tous récents : rien n'est affirmé", () => {
    expect(tendance("demarrage", suite(() => 9, 9)).etat).toBe("peu");
    expect(tendance("demarrage", suite(() => 9, 20, 3_600_000)).etat).toBe("peu");
  });
  it("une batterie qui faiblit se voit, avec son écart et sa date", () => {
    const t = tendance("demarrage", suite((i) => (i < 15 ? 10.4 : 9.7)));
    expect(t).toMatchObject({ cle: "demarrage", etat: "surveiller", ecart: -0.7 });
    expect(t.reference).toBeLessThan(T0 + 60 * J);
  });
  it("une mesure isolée n'alerte pas", () => {
    expect(tendance("demarrage", suite((i) => (i === 19 ? 9 : 10.4))).etat).toBe("stable");
    expect(tendance("turbo", suite((i) => (i % 3 ? 0.6 : 1.3))).etat).toBe("stable");
  });
  it("chaque mesure a son sens", () => {
    expect(tendance("charge", suite((i) => (i < 15 ? 14.2 : 13.1))).etat).toBe("surveiller");
    expect(tendance("montee", suite((i) => (i < 15 ? 9 : 16))).etat).toBe("surveiller");
    expect(tendance("montee", suite((i) => (i < 15 ? 9 : 5))).etat).toBe("stable");
    expect(tendance("turbo", suite((i) => (i < 12 ? 1.3 : 0.9))).etat).toBe("surveiller");
    expect(tendance("air", suite((i) => (i < 12 ? 118 : 90))).etat).toBe("surveiller");
  });
});
