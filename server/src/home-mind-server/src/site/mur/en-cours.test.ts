import { describe, it, expect } from "vitest";
import { EnCoursMur, EN_COURS_MS } from "./en-cours.js";
import type { PieceIgor } from "../../pieces/schema.js";

const piece = (id: string): PieceIgor => ({ id, type: "meteo", sorte: "native", ref: { lieu: "maison" }, donnees: {} }) as PieceIgor;

describe("EnCoursMur : le plan en cours de chaque mur", () => {
  it("les pièces s'ajoutent au fil de la demande ; un remplacement garde la place", () => {
    const e = new EnCoursMur(() => 0);
    e.commencer("a", "d1");
    e.ajouter("a", "d1", piece("pAAAAAAAAAA"));
    e.ajouter("a", "d1", piece("pBBBBBBBBBB"));
    e.ajouter("a", "d1", { ...piece("pAAAAAAAAAA"), titre: "neuf" });
    expect(e.lire("a")?.demande).toBe("d1");
    expect(e.lire("a")?.pieces.map((p) => p.id)).toEqual(["pAAAAAAAAAA", "pBBBBBBBBBB"]);
    expect(e.lire("a")?.pieces[0].titre).toBe("neuf");
  });

  it("deux demandes qui se chevauchent : la première n'ajoute plus rien (la dernière seule est servie)", () => {
    const e = new EnCoursMur(() => 0);
    e.commencer("a", "d1");
    e.commencer("a", "d2");
    e.ajouter("a", "d1", piece("pAAAAAAAAAA"));
    expect(e.lire("a")?.demande).toBe("d2");
    expect(e.lire("a")?.pieces).toEqual([]);
  });

  it("un mur n'est pas servi des pièces d'un autre", () => {
    const e = new EnCoursMur(() => 0);
    e.commencer("a", "d1");
    e.ajouter("a", "d1", piece("pAAAAAAAAAA"));
    expect(e.lire("b")).toBeUndefined();
  });

  it("finir vide, et une demande finie n'ajoute plus rien", () => {
    const e = new EnCoursMur(() => 0);
    e.commencer("a", "d1");
    e.finir("a");
    e.ajouter("a", "d1", piece("pAAAAAAAAAA"));
    expect(e.lire("a")).toBeUndefined();
  });

  it("finirSi : ne vide que la demande donnée", () => {
    const e = new EnCoursMur(() => 0);
    e.commencer("a", "d1");
    e.commencer("a", "d2");
    e.finirSi("a", "d1");
    expect(e.lire("a")?.demande).toBe("d2");
    e.finirSi("a", "d2");
    expect(e.lire("a")).toBeUndefined();
  });

  it("vidé au bout de 3 min", () => {
    let t = 0;
    const e = new EnCoursMur(() => t);
    e.commencer("a", "d1");
    expect(EN_COURS_MS).toBe(180_000);
    t = 180_000;
    expect(e.lire("a")).toBeDefined();
    t = 180_001;
    expect(e.lire("a")).toBeUndefined();
    e.ajouter("a", "d1", piece("pAAAAAAAAAA"));
    expect(e.lire("a")).toBeUndefined();
  });
});
