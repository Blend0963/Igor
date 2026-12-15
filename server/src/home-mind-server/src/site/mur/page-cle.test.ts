import { describe, expect, it } from "vitest";
import { surveillerCle } from "./page-cle.js";

describe("la clé retirée ferme les pages web du mur", () => {
  function monter() {
    let etat: string | undefined = "on";
    const fermes: string[] = [], oublies: string[] = [], lignes: string[] = [];
    const s = surveillerCle({
      readState: () => (etat === undefined ? undefined : { state: etat }),
      murs: () => ["m1", "m2"], fermer: (id) => { fermes.push(id); return 1; }, oublier: (id) => oublies.push(id),
      log: (l) => lignes.push(l), minuteur: false,
    });
    return { s, fermes, oublies, lignes, mettre: (e: string | undefined) => { etat = e; } };
  }

  it("clé « on » : rien ; retirée deux passages de suite : fermer_page à chaque mur, une seule fois", () => {
    const t = monter();
    t.s.tic();
    expect(t.fermes).toEqual([]);
    t.mettre("off");
    t.s.tic();
    expect(t.fermes).toEqual([]);
    t.s.tic();
    expect(t.fermes).toEqual(["m1", "m2"]);
    expect(t.oublies).toEqual(["m1", "m2"]);
    t.s.tic(); t.s.tic();
    expect(t.fermes).toHaveLength(2);
    expect(t.lignes.join()).toContain("2");
  });

  it("un trou passager (un seul passage) ne ferme rien ; un nouveau retrait compte après le retour de la clé", () => {
    const t = monter();
    t.mettre("unavailable"); t.s.tic();
    t.mettre("on"); t.s.tic();
    t.mettre("unavailable"); t.s.tic();
    expect(t.fermes).toEqual([]);
    t.mettre(undefined); t.s.tic();
    expect(t.fermes).toHaveLength(2);
    t.mettre("on"); t.s.tic();
    t.mettre("off"); t.s.tic(); t.s.tic();
    expect(t.fermes).toHaveLength(4);
  });
});
