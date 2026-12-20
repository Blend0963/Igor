import { describe, it, expect } from "vitest";
import { bilanAnnee, equipementDe, kmMateriel, type Materiel } from "./montre-bilan.js";
import type { SeanceLue } from "./montre-carnet.js";

const J = 86_400_000;
const T0 = Date.UTC(2026, 0, 10, 8);
const s = (id: string, debut: number, km: number, categorie: SeanceLue["categorie"] = "course", dPlus = 100): SeanceLue =>
  ({ id, sport: "course", debut, dureeS: 3600, distanceM: km * 1000, dPlus, categorie } as unknown as SeanceLue);

const chaussures: Materiel = { id: "m1", nom: "Chaussures A", sport: "course", depuis: T0 + 5 * J, kmMax: 800, retire: false };

describe("matériel, défis, bilan", () => {
  it("les km du matériel comptent ses séances depuis sa date", () => {
    const seances = [s("a", T0, 10), s("b", T0 + 6 * J, 12), s("c", T0 + 7 * J, 8, "velo")];
    expect(kmMateriel({ materiel: [chaussures] }, seances, new Map(), "Europe/Paris")).toEqual([{ id: "m1", km: 12, usurePct: 1.5 }]);
  });
  it("un choix explicite passe avant le matériel par défaut ; un matériel retiré n'est plus pris par défaut", () => {
    const autre: Materiel = { ...chaussures, id: "m2", depuis: T0 + 20 * J };
    const seances = [s("b", T0 + 25 * J, 12), s("d", T0 + 26 * J, 5)];
    expect(equipementDe(seances[0], { materiel: [chaussures, autre] }, new Map()).objets).toEqual(["m2"]);
    expect(equipementDe(seances[0], { materiel: [chaussures, autre] }, new Map([["b", "m1"]])).objets).toEqual(["m1"]);
    expect(equipementDe(seances[1], { materiel: [chaussures, { ...autre, retire: true }] }, new Map()).objets).toEqual(["m1"]);
  });
  it("usure 100 % à kmMax", () => {
    const seances = [s("a", T0 + 6 * J, 800)];
    expect(kmMateriel({ materiel: [chaussures] }, seances, new Map(), "Europe/Paris")[0].usurePct).toBe(100);
  });
  it("défi « tout » additionne tous les sports", () => {
    const seances = [s("a", T0, 10), s("b", T0 + J, 30, "velo")];
    const b = bilanAnnee(seances, 2026, "Europe/Paris", { materiel: [], defis: [{ sport: "tout", kmAn: 1000 }, { sport: "velo", kmAn: 500 }] }, new Map());
    expect(b.defis).toEqual([{ sport: "tout", kmAn: 1000, fait: 40 }, { sport: "velo", kmAn: 500, fait: 30 }]);
    expect(b.parSport.find((x) => x.sport === "course")).toMatchObject({ seances: 1, km: 10, montee: 100, dureeS: 3600 });
    expect(b.records).toEqual({ plusLongueKm: 30, plusGrandeMontee: 100 });
  });
  it("seules les séances de l'année comptent (heure de la maison)", () => {
    const seances = [s("a", Date.UTC(2025, 11, 31, 23, 30), 10), s("b", Date.UTC(2025, 11, 31, 22, 0), 7)];
    const b = bilanAnnee(seances, 2026, "Europe/Paris", { materiel: [], defis: [] }, new Map());
    expect(b.total.km).toBe(10);
  });
  it("bilan d'une année vide : zéros, pas d'erreur", () => {
    const b = bilanAnnee([], 2026, "Europe/Paris", { materiel: [chaussures], defis: [{ sport: "course", kmAn: 100 }] }, new Map());
    expect(b.total).toEqual({ seances: 0, km: 0, montee: 0, dureeS: 0 });
    expect(b.parSport).toEqual([]);
    expect(b.records).toEqual({ plusLongueKm: 0, plusGrandeMontee: 0 });
    expect(b.defis[0].fait).toBe(0);
    expect(b.materiel).toEqual([{ id: "m1", km: 0, usurePct: 0 }]);
  });
});
