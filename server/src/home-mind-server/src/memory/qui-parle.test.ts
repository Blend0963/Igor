import { describe, expect, it } from "vitest";
import { REGLAGES_LOCUTEUR_DEFAUT, quiParle } from "./qui-parle.js";

const OREILLE = { oreille: true };
const MARCHE = { ...REGLAGES_LOCUTEUR_DEFAUT, actif: true };

describe("qui parle (le cœur tranche, l'oreille mesure)", () => {
  it("seuils de départ : 0,45 reconnu, 0,35 inconnu, 0,50 pour les ordres sans le nom ; arrêté par défaut", () => {
    expect(REGLAGES_LOCUTEUR_DEFAUT).toEqual({ actif: false, seuilHaut: 0.45, seuilBas: 0.35, seuilOrdres: 0.5 });
  });

  it("téléphone et autoradio : toujours le propriétaire, même avec un score nul", () => {
    expect(quiParle({ phone: "tout" }, { score: 0, modele: "resnet34" }, MARCHE).qui).toBe("proprietaire");
    expect(quiParle({ vehicle: true }, undefined, MARCHE).qui).toBe("proprietaire");
  });

  it("réglage arrêté : l'oreille reste comme avant (l'appareil), la note est seulement mesurée", () => {
    const v = quiParle(OREILLE, { score: 0.9, modele: "resnet34" }, REGLAGES_LOCUTEUR_DEFAUT);
    expect(v).toEqual({ qui: "appareil", etat: "reconnu", score: 0.9 });
  });

  it("oreille, réglage en marche : reconnu au-dessus du seuil haut", () => {
    expect(quiParle(OREILLE, { score: 0.57, modele: "resnet34", duree_ms: 1800 }, MARCHE)).toEqual({ qui: "proprietaire", etat: "reconnu", score: 0.57, ordresSansNom: true });
  });

  it("incertain, inconnu, absent, mal formé, autre modèle, parole trop courte : invité", () => {
    expect(quiParle(OREILLE, { score: 0.4, modele: "resnet34" }, MARCHE)).toEqual({ qui: "invite", etat: "incertain", score: 0.4 });
    expect(quiParle(OREILLE, { score: 0.1, modele: "resnet34" }, MARCHE)).toEqual({ qui: "invite", etat: "inconnu", score: 0.1 });
    expect(quiParle(OREILLE, undefined, MARCHE)).toEqual({ qui: "invite", etat: "inconnu" });
    expect(quiParle(OREILLE, { score: "1", modele: "resnet34" }, MARCHE).qui).toBe("invite");
    expect(quiParle(OREILLE, { score: 0.9, modele: "autre" }, MARCHE).qui).toBe("invite");
    expect(quiParle(OREILLE, { score: 0.9, modele: "resnet34", duree_ms: 400 }, MARCHE).qui).toBe("invite");
    expect(quiParle(OREILLE, { score: 2, modele: "resnet34" }, MARCHE).qui).toBe("invite");
  });

  it("ordres sans le nom : seulement au-dessus du seuil des ordres", () => {
    expect(quiParle(OREILLE, { score: 0.48, modele: "resnet34" }, MARCHE).ordresSansNom).toBeUndefined();
    expect(quiParle(OREILLE, { score: 0.52, modele: "resnet34" }, MARCHE).ordresSansNom).toBe(true);
  });
});
