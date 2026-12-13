import { describe, expect, it } from "vitest";
import { TableauToile, choisir } from "./regisseur.js";
import type { Plan } from "./toile.js";

const PLAN: Plan = { phrase: "Voici la météo.", pieces: [{ type: "meteo" }], niveau: 1, raison: "reconnu sans le modèle" };
const PLAN2: Plan = { phrase: "Le minuteur.", pieces: [{ type: "minuteur", secondes: 60 }], niveau: 1, raison: "reconnu sans le modèle" };
const S = 1000;
const MIN = 60 * S;

describe("choisir (ordre fixe)", () => {
  it("alarme et clé off → alarme", () => {
    expect(choisir({ cle: "off", alarme: true, maintenant: 0 }).mode).toBe("alarme");
  });

  it("clé inconnu → verrou, même avec un plan récent", () => {
    expect(choisir({ cle: "inconnu", alarme: false, dernier: { plan: PLAN, a: 0 }, maintenant: 1000 }).mode).toBe("verrou");
  });

  it("plan publié il y a 30 s → toile, puis veille à 2 min 01", () => {
    const r = choisir({ cle: "on", alarme: false, dernier: { plan: PLAN, a: 0 }, maintenant: 30 * S });
    expect(r.mode).toBe("toile");
    expect(r.plan).toEqual(PLAN);
    expect(r.jusqua).toBe(2 * MIN);
    expect(choisir({ cle: "on", alarme: false, dernier: { plan: PLAN, a: 0 }, maintenant: 2 * MIN + S }).mode).toBe("veille");
  });

  it("touché à 1 min 50 → encore toile à 6 min 49, puis veille", () => {
    const dernier = { plan: PLAN, a: 0, touche: MIN + 50 * S };
    expect(choisir({ cle: "on", alarme: false, dernier, maintenant: 6 * MIN + 49 * S }).mode).toBe("toile");
    expect(choisir({ cle: "on", alarme: false, dernier, maintenant: 6 * MIN + 51 * S }).mode).toBe("veille");
  });

  it("rien de demandé → veille", () => {
    expect(choisir({ cle: "on", alarme: false, maintenant: 0 }).mode).toBe("veille");
  });
});

describe("TableauToile (version, 20 s entre deux modes)", () => {
  it("une publication appelle surPublication (le plan en cours est vidé)", () => {
    let n = 0;
    const tab = new TableauToile(() => 0, () => { n++; });
    tab.publier(PLAN, "mur");
    expect(n).toBe(1);
  });

  it("un plan publié passe en toile, la version augmente", () => {
    let t = 100 * S;
    const tab = new TableauToile(() => t);
    const v0 = tab.etat("on", false);
    expect(v0.mode).toBe("veille");
    tab.publier(PLAN, "mur");
    t += S;
    const v1 = tab.etat("on", false);
    expect(v1.mode).toBe("toile");
    expect(v1.plan).toEqual(PLAN);
    expect(v1.version).toBeGreaterThan(v0.version);
    // Rien n'a changé : même version.
    t += S;
    expect(tab.etat("on", false).version).toBe(v1.version);
  });

  it("un nouveau plan 5 s après le précédent le remplace, on reste en toile", () => {
    let t = 0;
    const tab = new TableauToile(() => t);
    tab.publier(PLAN, "mur");
    const a = tab.etat("on", false);
    t = 5 * S;
    tab.publier(PLAN2, "voix");
    const b = tab.etat("on", false);
    expect(b.mode).toBe("toile");
    expect(b.plan).toEqual(PLAN2);
    expect(b.version).toBeGreaterThan(a.version);
  });

  it("chaque scène dure au moins 20 s, sauf le passage à verrou ou à alarme", () => {
    let t = 0;
    const tab = new TableauToile(() => t);
    expect(tab.etat("off", false).mode).toBe("verrou");
    t = 5 * S;
    // La clé revient : le verrou est tenu jusqu'à 20 s.
    expect(tab.etat("on", false).mode).toBe("verrou");
    t = 21 * S;
    expect(tab.etat("on", false).mode).toBe("veille");
    // Le passage à verrou est immédiat.
    t = 22 * S;
    expect(tab.etat("off", false).mode).toBe("verrou");
    // Le passage à alarme aussi.
    t = 23 * S;
    expect(tab.etat("off", true).mode).toBe("alarme");
  });

  it("toucher garde la toile 5 min, mais ne ranime pas un plan éteint", () => {
    let t = 0;
    const tab = new TableauToile(() => t);
    tab.publier(PLAN, "mur");
    // La page lit l'état sans cesse : la scène « toile » commence ici.
    expect(tab.etat("on", false).mode).toBe("toile");
    t = MIN + 50 * S;
    expect(tab.toucher()).toBe(true);
    t = 6 * MIN + 49 * S;
    expect(tab.etat("on", false).mode).toBe("toile");
    t = 6 * MIN + 51 * S;
    expect(tab.etat("on", false).mode).toBe("veille");
    t = 8 * MIN;
    expect(tab.toucher()).toBe(false);
    t = 8 * MIN + 30 * S;
    expect(tab.etat("on", false).mode).toBe("veille");
  });
});
