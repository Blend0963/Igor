import { describe, expect, it, vi } from "vitest";
import { appareilDuMur, piecesVoix, reglagePassagesVoix, voixComposee } from "./pieces-voix.js";
import type { DemandePieces } from "../../pieces/demande.js";

const DEMANDE = { ecran: "mur" } as unknown as DemandePieces;
const APPAREILS = [
  { id: "a1", state: "revoked", role: "mur" },
  { id: "a2", state: "active", role: "autre" },
  { id: "a3", state: "active", role: "mur" },
  { id: "a4", state: "active", role: "mur" },
];

describe("la voix compose-t-elle au mur ?", () => {
  it("jamais avec un modèle local réglé (il garde son chemin, texte et niveau 1)", () => {
    expect(voixComposee({ localLlmUrl: "http://exemple.invalide:8180" })).toBe(false);
    expect(voixComposee({})).toBe(true);
  });
});

describe("piecesVoix : la décision", () => {
  it("l'appareil du mur est le premier actif du rôle", () => {
    expect(appareilDuMur(APPAREILS, "mur")).toBe("a3");
    expect(appareilDuMur(APPAREILS, "absent")).toBeUndefined();
  });

  it("clé « on », rôle mur et appareil actif : la demande est construite", async () => {
    const construire = vi.fn(async () => DEMANDE);
    expect(await piecesVoix({ roleMur: "mur", cle: "on", appareils: APPAREILS, construire })).toBe(DEMANDE);
    expect(construire).toHaveBeenCalledWith("a3");
  });

  it("clé retirée ou inconnue, pas de rôle mur, pas d'appareil actif : undefined, rien construit", async () => {
    const construire = vi.fn(async () => DEMANDE);
    expect(await piecesVoix({ roleMur: "mur", cle: "off", appareils: APPAREILS, construire })).toBeUndefined();
    expect(await piecesVoix({ roleMur: "mur", cle: "inconnue" as never, appareils: APPAREILS, construire })).toBeUndefined();
    expect(await piecesVoix({ cle: "on", appareils: APPAREILS, construire })).toBeUndefined();
    expect(await piecesVoix({ roleMur: "mur", cle: "on", appareils: [APPAREILS[0], APPAREILS[1]], construire })).toBeUndefined();
    expect(construire).not.toHaveBeenCalled();
  });
});

describe("reglagePassagesVoix : « les prochains arrêts de la ligne J » dit à la voix", () => {
  const regler = () => vi.fn(async () => ({ phrase: "Voici la ligne J.", regle: true }));
  const Q = "je veux que tu me mettes tous les prochains arrêts de la ligne J";

  it("clé présente, rôle mur, appareil actif : règle ce mur et rend la phrase du réglage", async () => {
    const r = regler();
    expect(await reglagePassagesVoix({ roleMur: "mur", cle: "on", appareils: APPAREILS, question: Q, regler: r })).toEqual({ phrase: "Voici la ligne J.", regle: true });
    expect(r).toHaveBeenCalledWith("a3", { ligne: "J" });
  });

  it("clé retirée, pas de rôle mur, pas d'appareil actif, phrase non reconnue : rien, rien n'est réglé", async () => {
    const r = regler();
    expect(await reglagePassagesVoix({ roleMur: "mur", cle: "off", appareils: APPAREILS, question: Q, regler: r })).toBeUndefined();
    expect(await reglagePassagesVoix({ cle: "on", appareils: APPAREILS, question: Q, regler: r })).toBeUndefined();
    expect(await reglagePassagesVoix({ roleMur: "mur", cle: "on", appareils: [APPAREILS[0], APPAREILS[1]], question: Q, regler: r })).toBeUndefined();
    expect(await reglagePassagesVoix({ roleMur: "mur", cle: "on", appareils: APPAREILS, question: "allume la ligne de lumières", regler: r })).toBeUndefined();
    expect(r).not.toHaveBeenCalled();
  });

  it("un réglage qui jette : rien (la voix retombe sur le modèle)", async () => {
    const r = vi.fn(async () => { throw new Error("boum"); });
    expect(await reglagePassagesVoix({ roleMur: "mur", cle: "on", appareils: APPAREILS, question: Q, regler: r })).toBeUndefined();
  });
});
