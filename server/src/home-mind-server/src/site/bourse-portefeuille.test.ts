import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { calculerPortefeuille, portefeuilleValide, PortefeuilleFichier } from "./bourse-portefeuille.js";

const cours = (c: Record<string, [number, number | null, string?]>) =>
  new Map(Object.entries(c).map(([k, [v, var_, d]]) => [k, { cours: v, devise: d ?? "EUR", variation: var_ }]));

describe("portefeuille", () => {
  it("calcule investi, valeur et plus-value", () => {
    const p = calculerPortefeuille([{ valeur: "CW8", parts: 42.5, prixUnitaire: 112.64 }], cours({ CW8: [136.76, 0.5] }));
    const l = p.lignes[0];
    expect(l.investi).toBeCloseTo(4787.2, 2);
    expect(l.valeurActuelle).toBeCloseTo(5812.3, 2);
    expect(l.plusValue).toBeCloseTo(1025.1, 2);
    expect(l.plusValuePct).toBeCloseTo(21.41, 2);
    expect(p.total!.valeur).toBeCloseTo(5812.3, 2);
    expect(p.total!.jourPct).toBeCloseTo(0.5, 6);
    expect(p.manquantes).toBe(0);
    expect(p.devise).toBe("EUR");
  });

  it("une valeur sans cours reste hors du total", () => {
    const p = calculerPortefeuille([
      { valeur: "A", parts: 10, prixUnitaire: 10 },
      { valeur: "B", parts: 5, prixUnitaire: 20 },
    ], cours({ A: [12, null] }));
    expect(p.manquantes).toBe(1);
    expect(p.lignes[1].valeurActuelle).toBeNull();
    expect(p.lignes[1].plusValue).toBeNull();
    expect(p.total!.investi).toBe(100);
    expect(p.total!.valeur).toBe(120);
    expect(p.total!.jourPct).toBeNull();
  });

  it("une valeur dans une autre devise reste hors du total", () => {
    const p = calculerPortefeuille([
      { valeur: "A", parts: 1, prixUnitaire: 10 },
      { valeur: "B", parts: 1, prixUnitaire: 10 },
    ], cours({ A: [11, 1], B: [12, 1, "USD"] }));
    expect(p.manquantes).toBe(1);
    expect(p.lignes[1].plusValue).toBe(2);
    expect(p.total!.valeur).toBe(11);
  });

  it("aucun cours : pas de total", () => {
    const p = calculerPortefeuille([{ valeur: "A", parts: 1, prixUnitaire: 1 }], new Map());
    expect(p.total).toBeNull();
    expect(p.manquantes).toBe(1);
  });

  it("refuse parts ou prix nuls, négatifs ou non numériques", () => {
    const fav = ["A"];
    expect(portefeuilleValide([{ valeur: "A", parts: 0, prixUnitaire: 1 }], fav)).toBeNull();
    expect(portefeuilleValide([{ valeur: "A", parts: -1, prixUnitaire: 1 }], fav)).toBeNull();
    expect(portefeuilleValide([{ valeur: "A", parts: "3", prixUnitaire: 1 }], fav)).toBeNull();
    expect(portefeuilleValide([{ valeur: "A", parts: 1, prixUnitaire: 0 }], fav)).toBeNull();
    expect(portefeuilleValide([{ valeur: "A", parts: 1, prixUnitaire: Number.NaN }], fav)).toBeNull();
    expect(portefeuilleValide([{ valeur: "A", parts: 2e9, prixUnitaire: 1 }], fav)).toBeNull();
    expect(portefeuilleValide([{ valeur: "A", parts: 1, prixUnitaire: 2e7 }], fav)).toBeNull();
    expect(portefeuilleValide("x", fav)).toBeNull();
    expect(portefeuilleValide([{ valeur: "A", parts: 1.5, prixUnitaire: 3 }], fav)).toEqual([{ valeur: "A", parts: 1.5, prixUnitaire: 3 }]);
    expect(portefeuilleValide([], fav)).toEqual([]);
  });

  it("refuse une valeur hors des favoris, un doublon ou plus de 8 lignes", () => {
    expect(portefeuilleValide([{ valeur: "Z", parts: 1, prixUnitaire: 1 }], ["A"])).toBeNull();
    expect(portefeuilleValide([{ valeur: "A", parts: 1, prixUnitaire: 1 }, { valeur: "A", parts: 1, prixUnitaire: 1 }], ["A"])).toBeNull();
    const fav = Array.from({ length: 9 }, (_, i) => `V${i}`);
    expect(portefeuilleValide(fav.map((valeur) => ({ valeur, parts: 1, prixUnitaire: 1 })), fav)).toBeNull();
  });

  it("le fichier est gardé en mode 600 et relu", () => {
    const f = join(mkdtempSync(join(tmpdir(), "pf-")), "bourse-portefeuille.json");
    new PortefeuilleFichier(f).ecrire([{ valeur: "A", parts: 2, prixUnitaire: 3 }]);
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(new PortefeuilleFichier(f).lire()).toEqual([{ valeur: "A", parts: 2, prixUnitaire: 3 }]);
    expect(JSON.parse(readFileSync(f, "utf8")).v).toBe(1);
    expect(new PortefeuilleFichier(join(f, "..", "absent.json")).lire()).toEqual([]);
  });
});
