import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { parseRoles, type Role } from "./roles.js";
import { MemoireMur } from "./mur/memoire-mur.js";
import { reglagesMurRouter } from "./reglages-mur-routes.js";

const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"], pages: ["commandes", "appareils"] },
  { name: "invite", groups: ["invites"], pages: ["commandes"] },
  { name: "mur-ferme", device: true },
  { name: "mur", device: true, wall: true, key_locked: "mur-ferme", read: ["*"], pages: ["appareils"] },
] });
const role = (n: string): Role => ROLES.find((r) => r.name === n)!;

let memoire: MemoireMur;
let proprio: string | undefined;
let server: Server, base = "";
beforeEach(() => { memoire = new MemoireMur(); proprio = undefined; });
beforeAll(async () => {
  const app = express();
  app.use("/site/api", (req: Request & { who?: unknown; role?: Role }, _res: Response, next: NextFunction) => {
    const user = req.headers["remote-user"];
    if (typeof user === "string") { req.who = { user }; req.role = role(user === "zoe" ? "invite" : user === "mur" ? "mur" : "proprietaire"); }
    next();
  });
  app.use("/site/api/reglages/mur", (req, res, next) => reglagesMurRouter({ memoire: () => memoire, proprietaire: () => proprio, log: () => {} })(req, res, next));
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
    expect(await r.json()).toEqual({ sujets_coupes: [], compteur: true });
  });

  it("PUT valide puis GET rend la même valeur, et la mémoire du mur la voit", async () => {
    const put = await call("PUT", owner, { sujets_coupes: ["muette", "depart"], compteur: false });
    expect(put.status).toBe(200);
    expect(await put.json()).toEqual({ sujets_coupes: ["depart", "muette"], compteur: false });
    expect(await (await call("GET", owner)).json()).toEqual({ sujets_coupes: ["depart", "muette"], compteur: false });
    expect(memoire.coupe("depart")).toBe(true);
    expect(memoire.compteurVisible).toBe(false);
    await call("PUT", owner, { sujets_coupes: [], compteur: true });
    expect(memoire.coupe("depart")).toBe(false);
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
    expect(await (await call("GET", owner)).json()).toEqual({ sujets_coupes: [], compteur: true });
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
    memoire.non("homelab", t); memoire.non("homelab", t + 1);
    await call("PUT", owner, { sujets_coupes: ["depart"], compteur: true });
    expect(memoire.coupe("homelab")).toBe(true);
  });
});
