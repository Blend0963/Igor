import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { parseRoles, type Role } from "./roles.js";
import { MemoireMur } from "./mur/memoire-mur.js";
import { reglagesMurRouter } from "./reglages-mur-routes.js";
import { createSiteRouter } from "./router.js";

const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"], pages: ["commandes", "appareils"] },
  { name: "invite", groups: ["invites"], pages: ["commandes"] },
  { name: "mur-ferme", device: true },
  { name: "mur", device: true, wall: true, key_locked: "mur-ferme", read: ["*"], pages: ["appareils"] },
] });
const role = (n: string): Role => ROLES.find((r) => r.name === n)!;

let memoire: MemoireMur | undefined;
let proprio: string | undefined;
let duJour: { aujourdhui: number; plafond: number; estimation_centimes: number } | undefined;
let server: Server, base = "";
beforeEach(() => { memoire = new MemoireMur(); proprio = undefined; duJour = undefined; });
beforeAll(async () => {
  const app = express();
  app.use("/site/api", (req: Request & { who?: unknown; role?: Role }, _res: Response, next: NextFunction) => {
    const user = req.headers["remote-user"];
    if (typeof user === "string") { req.who = { user }; req.role = role(user === "zoe" ? "invite" : user === "mur" ? "mur" : "proprietaire"); }
    next();
  });
  app.use("/site/api/reglages/mur", (req, res, next) => reglagesMurRouter({ memoire: () => memoire, proprietaire: () => proprio, compteur: () => duJour, log: () => {} })(req, res, next));
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/site/api/reglages/mur`;
});
afterAll(() => server.close());

const owner = { "remote-user": "camille" };
const call = (method: string, headers: Record<string, string>, body?: unknown, site = true) =>
  fetch(base, { method, headers: { ...headers, ...(site ? { "x-igor-site": "1" } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });

describe("Réglages d'Igor : le mur", () => {
  it("rend les valeurs par défaut", async () => {
    const r = await call("GET", owner);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ sujets_coupes: [], compteur: true, silences: {} });
  });

  it("rend les chiffres du jour (demandes, plafond, coût estimé) quand le mur est branché, au seul propriétaire", async () => {
    duJour = { aujourdhui: 7, plafond: 200, estimation_centimes: 1.4 };
    expect(((await (await call("GET", owner)).json()) as { du_jour: unknown }).du_jour).toEqual({ aujourdhui: 7, plafond: 200, estimation_centimes: 1.4 });
    expect((await call("GET", { "remote-user": "zoe" })).status).toBe(403);
    expect((await call("GET", { "remote-user": "mur" })).status).toBe(403);
    // Le PUT ne sait pas les écrire : un champ en trop est refusé.
    expect((await call("PUT", owner, { sujets_coupes: [], compteur: true, du_jour: { aujourdhui: 0 } })).status).toBe(400);
  });

  it("PUT valide puis GET rend la même valeur, et la mémoire du mur la voit", async () => {
    const put = await call("PUT", owner, { sujets_coupes: ["muette", "depart"], compteur: false });
    expect(put.status).toBe(200);
    expect(await put.json()).toEqual({ sujets_coupes: ["depart", "muette"], compteur: false, silences: {} });
    expect(await (await call("GET", owner)).json()).toEqual({ sujets_coupes: ["depart", "muette"], compteur: false, silences: {} });
    expect(memoire!.coupe("depart")).toBe(true);
    expect(memoire!.compteurVisible).toBe(false);
    await call("PUT", owner, { sujets_coupes: [], compteur: true });
    expect(memoire!.coupe("depart")).toBe(false);
  });

  it("un sujet inconnu, répété ou mal typé, un champ en trop ou manquant : 400, rien n'est changé", async () => {
    for (const corps of [
      { sujets_coupes: ["inconnu"], compteur: true }, { sujets_coupes: ["depart", "depart"], compteur: true },
      { sujets_coupes: [1], compteur: true }, { sujets_coupes: "depart", compteur: true }, { sujets_coupes: [], compteur: "oui" },
      { sujets_coupes: [], compteur: true, autre: 1 }, { sujets_coupes: [] }, { compteur: true }, [], "n'importe quoi",
    ]) {
      expect((await call("PUT", owner, corps)).status, JSON.stringify(corps)).toBe(400);
    }
    expect((await call("PUT", owner, "{pas du json")).status).toBe(400);
    expect(await (await call("GET", owner)).json()).toEqual({ sujets_coupes: [], compteur: true, silences: {} });
  });

  it("refuse le rôle du mur, un rôle sans la page, un inconnu et un autre que le propriétaire réglé", async () => {
    expect((await call("GET", { "remote-user": "mur" })).status).toBe(403);
    expect((await call("PUT", { "remote-user": "mur" }, { sujets_coupes: [], compteur: true })).status).toBe(403);
    expect((await call("GET", { "remote-user": "zoe" })).status).toBe(403);
    expect((await call("GET", {})).status).toBe(403);
    proprio = "alex";
    expect((await call("GET", owner)).status).toBe(403);
    proprio = "camille";
    expect((await call("GET", owner)).status).toBe(200);
  });

  it("une écriture demande X-Igor-Site ; un corps trop gros est refusé", async () => {
    expect((await call("PUT", owner, { sujets_coupes: [], compteur: true }, false)).status).toBe(400);
    expect((await call("PUT", owner, { sujets_coupes: [], compteur: true, x: "a".repeat(5000) })).status).toBe(413);
  });

  it("garde le silence des « Non » d'un sujet que la sauvegarde ne touche pas", async () => {
    const t = Date.now();
    memoire!.non("homelab", t); memoire!.non("homelab", t + 1);
    await call("PUT", owner, { sujets_coupes: ["depart"], compteur: true });
    expect(memoire!.coupe("homelab")).toBe(true);
  });

  it("GET rend les silences des deux « Non » non expirés, et « reactiver » les efface", async () => {
    const t = Date.now();
    memoire!.non("homelab", t - 1000); memoire!.non("homelab", t);
    memoire!.non("depart", t - 8 * 86_400_000); memoire!.non("depart", t - 8 * 86_400_000 + 1); // expiré
    const g = await (await call("GET", owner)).json() as { silences: Record<string, number> };
    expect(Object.keys(g.silences)).toEqual(["homelab"]);
    expect(g.silences.homelab).toBeGreaterThan(t);
    const put = await call("PUT", owner, { sujets_coupes: [], compteur: true, reactiver: ["homelab"] });
    expect(put.status).toBe(200);
    expect((await put.json() as { silences: object }).silences).toEqual({});
    expect(memoire!.coupe("homelab")).toBe(false);
  });

  it("« reactiver » ne touche pas un sujet coupé à la main, et refuse un sujet inconnu", async () => {
    await call("PUT", owner, { sujets_coupes: ["muette"], compteur: true, reactiver: ["muette"] });
    expect(memoire!.coupe("muette")).toBe(true);
    expect((await call("PUT", owner, { sujets_coupes: [], compteur: true, reactiver: ["inconnu"] })).status).toBe(400);
    expect((await call("PUT", owner, { sujets_coupes: [], compteur: true, reactiver: "homelab" })).status).toBe(400);
  });

  it("503 quand le mur n'est pas branché", async () => {
    memoire = undefined;
    expect((await call("GET", owner)).status).toBe(503);
    expect((await call("PUT", owner, { sujets_coupes: [], compteur: true })).status).toBe(503);
  });
});

describe("Réglages d'Igor : le mur, monté dans createSiteRouter", () => {
  const roles = parseRoles({ roles: [{ name: "proprietaire", groups: ["admins"], read: ["*"], pages: ["appareils"] }] });
  let server: Server, base = "";
  const mem = new MemoireMur();
  beforeAll(async () => {
    const app = express();
    app.use("/site/api", createSiteRouter({ roles, trustedProxies: ["127.0.0.1"], ha: { states: async () => [], call: async () => undefined }, dashboards: async () => new Map(), icon: (async () => undefined) as never, reglagesMur: { memoire: () => mem } } as never));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/site/api/reglages/mur`;
  });
  afterAll(() => server.close());
  it("la route répond (elle n'est pas masquée par /reglages)", async () => {
    const h = { "remote-user": "camille", "remote-groups": "admins", "x-igor-site": "1", "content-type": "application/json" };
    const g = await fetch(base, { headers: h });
    expect([g.status, await g.json()]).toEqual([200, { sujets_coupes: [], compteur: true, silences: {} }]);
    const p = await fetch(base, { method: "PUT", headers: h, body: JSON.stringify({ sujets_coupes: ["homelab"], compteur: false }) });
    expect(p.status).toBe(200);
    expect(mem.coupe("homelab")).toBe(true);
  });
});
