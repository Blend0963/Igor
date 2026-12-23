import { describe, expect, it } from "vitest";
import { EtatDiscussion } from "../mur/discussion.js";
import { OrdresOreille, ARRET_MS, ECOUTER_MS } from "./ordres-oreille.js";

describe("les ordres du cœur à l'oreille (arrêt, sourdine, invité)", () => {
  it("un ordre posé est rendu avec un id croissant, partagé avec la discussion ; `vu` l'acquitte", () => {
    let t = 1_000_000;
    const d = new EtatDiscussion(() => t);
    const o = new OrdresOreille(d, () => t);
    const a = o.poser({ type: "arreter" });
    const s = o.poser({ type: "sourdine", active: true });
    const id = d.demander(true, "mur");
    expect(s).toBeGreaterThan(a);
    expect(id).toBeGreaterThan(s);
    expect(o.enAttente(0)).toEqual([{ id: a, type: "arreter" }, { id: s, type: "sourdine", active: true }]);
    expect(o.enAttente(a)).toEqual([{ id: s, type: "sourdine", active: true }]);
    expect(o.enAttente(id)).toEqual([]);
  });

  it("l'arrêt périme vite ; la sourdine et l'invité restent (le dernier de chaque sorte)", () => {
    let t = 1_000_000;
    const o = new OrdresOreille(new EtatDiscussion(() => t), () => t);
    o.poser({ type: "arreter" });
    o.poser({ type: "invite", actif: true });
    const s1 = o.poser({ type: "sourdine", active: true });
    const s2 = o.poser({ type: "sourdine", active: false });
    t += ARRET_MS + 1;
    const l = o.enAttente(0);
    expect(l.map((x) => x.type)).toEqual(["invite", "sourdine"]);
    expect(l.find((x) => x.type === "sourdine")).toEqual({ id: s2, type: "sourdine", active: false });
    expect(s2).toBeGreaterThan(s1);
  });

  it("« écouter » : le dernier seul, et il périme en quelques secondes", () => {
    let t = 1_000_000;
    const o = new OrdresOreille(new EtatDiscussion(() => t), () => t);
    o.poser({ type: "ecouter", actif: true });
    const id = o.poser({ type: "ecouter", actif: false });
    expect(o.enAttente(0)).toEqual([{ id, type: "ecouter", actif: false }]);
    t += ECOUTER_MS + 1;
    expect(o.enAttente(0)).toEqual([]);
  });

  it("l'attente longue rend tout de suite s'il y a un ordre, sinon au premier ordre posé, sinon au bout du délai", async () => {
    const o = new OrdresOreille(new EtatDiscussion());
    o.poser({ type: "arreter" });
    expect((await o.attendre(0, 1000)).length).toBe(1);
    // Donné une fois : l'oreille ne renvoie pas les ids de ces ordres dans `vu`, elle les dédoublonne.
    expect(o.enAttente(0)).toEqual([]);
    const vu = 0;
    const attente = o.attendre(vu, 5000);
    setTimeout(() => o.poser({ type: "invite", actif: true }), 20);
    const r = await attente;
    expect(r).toEqual([expect.objectContaining({ type: "invite", actif: true })]);
    const debut = Date.now();
    expect(await o.attendre(r[0].id, 60)).toEqual([]);
    expect(Date.now() - debut).toBeGreaterThanOrEqual(50);
  });

  it("un ordre de discussion réveille aussi l'attente ; une attente abandonnée ne laisse rien derrière", async () => {
    const d = new EtatDiscussion();
    const o = new OrdresOreille(d);
    const attente = o.attendre(0, 5000);
    setTimeout(() => d.demander(true, "mur"), 20);
    expect(await attente).toEqual([]);
    const ctrl = new AbortController();
    const p = o.attendre(0, 5000, ctrl.signal);
    ctrl.abort();
    expect(await p).toEqual([]);
    expect(o.enAttenteCount()).toBe(0);
  });
});

describe("la remise des ordres (contrat de l'oreille)", () => {
  it("chaque ordre est donné une seule fois, même sans acquittement par `vu`", () => {
    const o = new OrdresOreille(new EtatDiscussion());
    o.poser({ type: "sourdine", active: true });
    expect(o.prendre(0).length).toBe(1);
    expect(o.prendre(0)).toEqual([]);
  });

  it("au retour de l'oreille, le rappel repose l'état gardé", () => {
    const o = new OrdresOreille(new EtatDiscussion());
    let appels = 0;
    o.surRetour(() => { appels++; o.poser({ type: "sourdine", active: true }); });
    o.retour();
    expect(appels).toBe(1);
    expect(o.prendre(0)).toEqual([expect.objectContaining({ type: "sourdine", active: true })]);
  });
});
