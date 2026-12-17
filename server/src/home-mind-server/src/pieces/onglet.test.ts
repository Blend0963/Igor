import { describe, it, expect } from "vitest";
import { ONGLETS_MUR, TYPES_PIECES, lireRef, pieceIgorSchema, sorteDe } from "./schema.js";
import { resoudre } from "./resolveurs.js";
import "./resolveurs-base.js";

const piece = (over: Record<string, unknown> = {}) => ({ id: "pAAAAAAAAAA", type: "onglet", sorte: "native", ref: { onglet: "meteo" }, donnees: { onglet: "meteo" }, ...over });

describe("la pièce onglet (contrat L4 ↔ L7)", () => {
  it("est un type de la v1, native, avec la liste fixe des onglets du mur", () => {
    expect(TYPES_PIECES).toContain("onglet");
    expect(sorteDe("onglet")).toBe("native");
    expect([...ONGLETS_MUR]).toEqual(["maison", "homelab", "explorer", "musique", "meteo", "agenda", "notes", "rappels", "fils", "memoire", "sante", "sport", "couts", "journaux", "reglages", "pages", "bourse"]);
  });

  it("ref : un identifiant de la liste, rien d'autre", () => {
    expect(lireRef("onglet", { onglet: "agenda" })).toEqual({ onglet: "agenda" });
    for (const ref of [{}, { onglet: "bureau" }, { onglet: "METEO" }, { onglet: "meteo", url: "https://x" }, { onglet: 3 }]) {
      expect(lireRef("onglet", ref)).toBeUndefined();
    }
  });

  it("donnees : { onglet } strict, égal à la liste", () => {
    expect(pieceIgorSchema.safeParse(piece()).success).toBe(true);
    expect(pieceIgorSchema.safeParse(piece({ donnees: { onglet: "inconnu" } })).success).toBe(false);
    expect(pieceIgorSchema.safeParse(piece({ donnees: { onglet: "meteo", html: "<b>" } })).success).toBe(false);
    expect(pieceIgorSchema.safeParse(piece({ donnees: {} })).success).toBe(false);
  });

  it("le résolveur remplit donnees depuis ref, sans rien lire de la maison", async () => {
    const ctx = { ecran: "mur" as const, lisible: () => false, etats: async () => { throw new Error("rien à lire"); }, jeton: () => undefined, now: () => 0 };
    const r = await resoudre("onglet", { onglet: "sante" }, ctx as never);
    expect(r).toMatchObject({ ok: true, donnees: { onglet: "sante" } });
    expect((r as { resume: string }).resume).toContain("Santé");
  });
});

describe("l'onglet Bourse (croquis 137)", () => {
  it("s'ouvre sur une valeur, une période et un graphique ; ces champs sont réservés à la Bourse", async () => {
    const { reconnaitreCommandeMur } = await import("./mur-commande-ligne.js");
    expect(reconnaitreCommandeMur("ouvre la bourse sur le mur")).toEqual({ quoi: "onglet", onglet: "bourse" });
    expect(lireRef("onglet", { onglet: "bourse", valeur: "CAC 40", periode: "mois", graphique: "bougies" })).toBeDefined();
    expect(lireRef("onglet", { onglet: "bourse", periode: "siecle" })).toBeUndefined();
    expect(lireRef("onglet", { onglet: "meteo", valeur: "CAC 40" })).toBeUndefined();
    const r = await resoudre("onglet", { onglet: "bourse", valeur: "CAC 40", periode: "mois" }, {} as never);
    expect(r).toMatchObject({ ok: true, donnees: { onglet: "bourse", valeur: "CAC 40", periode: "mois" } });
  });
});
