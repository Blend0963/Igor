import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "../roles.js";
import { bench, type Bench } from "../app-test-kit.js";
import { EtatDiscussion } from "../mur/discussion.js";
import { OrdresOreille } from "./ordres-oreille.js";

// Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "oreille", device: true, talk: true, oreille: true, read: ["light.*"] },
] });

let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); });

const monter = async () => {
  const d = new EtatDiscussion();
  const o = new OrdresOreille(d);
  ouvert = await bench(ROLES, { log: () => {}, askFromDevice: async () => ({ answer: "ok" }), discussion: d, ordresOreille: o } as never);
  return { d, o, oreille: await ouvert.device("oreille") };
};

describe("l'attente longue du canal cœur → oreille (`?attendre=`)", () => {
  it("sans ordre, rien de neuf dans la réponse (compatibilité)", async () => {
    const { oreille } = await monter();
    const r = await oreille("POST", "/igor/discussion", { actif: false, reste_s: 0 });
    expect(await r.json()).toEqual({ ordre: null });
  });

  it("un ordre en file part tout de suite dans `ordres`", async () => {
    const { o, oreille } = await monter();
    const id = o.poser({ type: "arreter" });
    const r = await oreille("POST", "/igor/discussion?attendre=25", { actif: false, reste_s: 0 });
    expect(await r.json()).toEqual({ ordre: null, ordres: [{ id, type: "arreter" }] });
    const r2 = await oreille("POST", "/igor/discussion", { actif: false, reste_s: 0, vu: id });
    expect(await r2.json()).toEqual({ ordre: null });
  });

  it("la réponse attend un ordre, puis part dès qu'il est posé (sourdine, ou discussion)", async () => {
    const { d, o, oreille } = await monter();
    const debut = Date.now();
    setTimeout(() => o.poser({ type: "sourdine", active: true }), 80);
    const r = await oreille("POST", "/igor/discussion?attendre=5", { actif: false, reste_s: 0 });
    const corps = (await r.json()) as { ordres: Array<{ id: number }> };
    expect(corps.ordres).toEqual([expect.objectContaining({ type: "sourdine", active: true })]);
    expect(Date.now() - debut).toBeLessThan(3000);
    setTimeout(() => d.demander(true, "mur"), 50);
    const r2 = await oreille("POST", "/igor/discussion?attendre=5", { actif: false, reste_s: 0, vu: corps.ordres[0].id });
    expect(((await r2.json()) as { ordre: unknown }).ordre).toMatchObject({ actif: true, source: "mur" });
    expect(d.presente()).toBe(true);
  });

  it("`attendre` hors bornes : 400", async () => {
    const { oreille } = await monter();
    expect((await oreille("POST", "/igor/discussion?attendre=26", { actif: false, reste_s: 0 })).status).toBe(400);
    expect((await oreille("POST", "/igor/discussion?attendre=abc", { actif: false, reste_s: 0 })).status).toBe(400);
  });
});

describe("le retour de l'oreille (contrat de l'oreille, point 4)", () => {
  it("au premier rapport, la sourdine en cours est renvoyée ; ensuite, elle n'est plus redonnée", async () => {
    const { MaisonEcoute } = await import("./maison.js");
    const d = new EtatDiscussion();
    const m = new MaisonEcoute({ discussion: d, readState: () => ({ state: "on" }) });
    m.reglerSourdine(true, undefined, "bouton");
    m.ordres.prendre(0);
    ouvert = await bench(ROLES, { log: () => {}, askFromDevice: async () => ({ answer: "ok" }), discussion: d, ordresOreille: m.ordres } as never);
    const oreille = await ouvert.device("oreille");
    const r = (await (await oreille("POST", "/igor/discussion", { actif: false, reste_s: 0 })).json()) as { ordres?: unknown[] };
    expect(r.ordres).toEqual([expect.objectContaining({ type: "sourdine", active: true })]);
    const r2 = (await (await oreille("POST", "/igor/discussion", { actif: false, reste_s: 0 })).json()) as { ordres?: unknown[] };
    expect(r2.ordres).toBeUndefined();
  });
});
