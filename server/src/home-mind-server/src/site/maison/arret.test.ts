import { describe, expect, it } from "vitest";
import { ToursEnCours, estArret } from "./arret.js";

describe("l'arrêt d'Igor : annuler la génération en cours", () => {
  it("annuler tout abat le signal des tours en cours, marqué « arrêt »", () => {
    const t = new ToursEnCours();
    const mur = t.commencer("mur1");
    const oreille = t.commencer("oreille1");
    expect(t.annuler()).toBe(2);
    expect(mur.signal.aborted).toBe(true);
    expect(oreille.signal.aborted).toBe(true);
    expect(estArret(mur.signal)).toBe(true);
    expect(t.annuler()).toBe(0);
  });

  it("un tour fini n'est plus annulé ; un tour neuf du même appareil remplace l'ancien (sans le marquer arrêt)", () => {
    const t = new ToursEnCours();
    const a = t.commencer("mur1");
    const b = t.commencer("mur1");
    expect(a.signal.aborted).toBe(true);
    expect(estArret(a.signal)).toBe(false);
    b.finir();
    expect(t.annuler()).toBe(0);
    expect(b.signal.aborted).toBe(false);
  });

  it("annuler seulement certains appareils", () => {
    const t = new ToursEnCours();
    const a = t.commencer("mur1");
    const b = t.commencer("tel");
    expect(t.annuler(["mur1"])).toBe(1);
    expect(a.signal.aborted).toBe(true);
    expect(b.signal.aborted).toBe(false);
  });
});
