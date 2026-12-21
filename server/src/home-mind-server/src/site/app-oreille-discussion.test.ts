import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { EtatDiscussion } from "./mur/discussion.js";

// Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "oreille", device: true, talk: true, oreille: true, read: ["light.*"] },
  { name: "telephone", device: true, admin: true, talk: true, phone: "tout", read: ["*"] },
] });

let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); });

const options = (discussion?: EtatDiscussion) =>
  ({ log: () => {}, askFromDevice: async () => ({ answer: "ok" }), ...(discussion ? { discussion } : {}) }) as never;

describe("le mode discussion : /igor/discussion (l'oreille rapporte, le cœur rend l'ordre)", () => {
  it("l'oreille rapporte son état et reçoit l'ordre du mur ; le mur voit l'état rapporté", async () => {
    const d = new EtatDiscussion();
    ouvert = await bench(ROLES, options(d));
    const o = await ouvert.device("oreille");
    let r = await o("POST", "/igor/discussion", { actif: false, reste_s: 0 });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ordre: null });
    const id = d.demander(true, "mur");
    r = await o("POST", "/igor/discussion", { actif: false, reste_s: 0 });
    expect(await r.json()).toEqual({ ordre: { id, actif: true, source: "mur" } });
    r = await o("POST", "/igor/discussion", { actif: true, reste_s: 120, vu: id });
    expect(await r.json()).toEqual({ ordre: null });
    expect(d.lire()).toMatchObject({ presente: true, actif: true });
    await o("POST", "/igor/discussion", { actif: false, reste_s: 0, fin: "silence" });
    expect(d.lire()).toMatchObject({ actif: false, fin: { raison: "silence" } });
  });

  it("corps faux : 400 ; autre rôle : 403 ; sans branchement : 503", async () => {
    const d = new EtatDiscussion();
    ouvert = await bench(ROLES, options(d));
    const o = await ouvert.device("oreille");
    expect((await o("POST", "/igor/discussion", { actif: "oui", reste_s: 0 })).status).toBe(400);
    expect((await o("POST", "/igor/discussion", { actif: true, reste_s: 9999 })).status).toBe(400);
    expect((await o("POST", "/igor/discussion", { actif: true, reste_s: 10, autre: 1 })).status).toBe(400);
    expect((await o("POST", "/igor/discussion", { actif: true, reste_s: 10, fin: "autre" })).status).toBe(400);
    expect((await (await ouvert.device("telephone"))("POST", "/igor/discussion", { actif: false, reste_s: 0 })).status).toBe(403);
    expect(d.presente()).toBe(false);
    ouvert.close();
    ouvert = await bench(ROLES, options());
    expect((await (await ouvert.device("oreille"))("POST", "/igor/discussion", { actif: false, reste_s: 0 })).status).toBe(503);
  });

  it("au plus 60 rapports par minute et par appareil", async () => {
    ouvert = await bench(ROLES, options(new EtatDiscussion()));
    const o = await ouvert.device("oreille");
    for (let i = 0; i < 60; i++) expect((await o("POST", "/igor/discussion", { actif: false, reste_s: 0 })).status).toBe(200);
    expect((await o("POST", "/igor/discussion", { actif: false, reste_s: 0 })).status).toBe(429);
  });
});
