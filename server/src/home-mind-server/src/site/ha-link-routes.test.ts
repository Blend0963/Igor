import { describe, it, expect, beforeEach, afterEach } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { Server } from "node:http";
import { HaLink } from "../api/ha-link.js";
import { mountHaLinkSiteRoutes } from "./ha-link-routes.js";

type Who = { user?: string; role?: Record<string, unknown>; device?: Record<string, unknown> };

/** Un routeur minimal : l'identité (portail ou signature) est posée par l'en-tête de l'essai. */
function build(porte: "site" | "app", link: HaLink, owner: () => string | undefined, logs: string[]) {
  const app = express();
  const router = express.Router();
  router.use((req: Request, _res: Response, next: NextFunction) => {
    const w = JSON.parse(String(req.headers["x-essai"] ?? "{}")) as Who;
    const r = req as Request & { who?: unknown; role?: unknown; device?: unknown };
    if (w.user) r.who = { user: w.user, groups: [] };
    r.role = w.role;
    r.device = w.device;
    next();
  });
  mountHaLinkSiteRoutes(router, { link, porte, getSetting: (cle) => (cle === "proprietaire" ? owner() : undefined), log: (l) => logs.push(l) });
  app.use(porte === "site" ? "/site/api" : "/site/app", router);
  return app;
}

const OWNER_SITE: Who = { user: "alice", role: { name: "proprietaire", pages: ["appareils"], device: false } };
const OTHER_SITE: Who = { user: "bob", role: { name: "famille", pages: ["appareils"], device: false } };
const NO_PAGE: Who = { user: "alice", role: { name: "proprietaire", pages: [], device: false } };
const ADMIN_PHONE: Who = { role: { name: "telephone", admin: true }, device: { id: "d1", name: "Téléphone", owner: "alice" } };
const TABLET: Who = { role: { name: "tablette", admin: false }, device: { id: "d2", name: "Tablette", owner: "alice" } };
const OTHER_PHONE: Who = { role: { name: "telephone", admin: true }, device: { id: "d3", name: "Autre", owner: "bob" } };

describe("routes du propriétaire pour l'appairage de Home Assistant (K1)", () => {
  let server: Server;
  let base: string;
  let link: HaLink;
  let owner: string | undefined;
  let logs: string[];
  const start = (porte: "site" | "app") => {
    server = build(porte, link, () => owner, logs).listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/site/${porte === "site" ? "api" : "app"}`;
  };
  const call = (method: string, path: string, who: Who, site = true) =>
    fetch(`${base}${path}`, { method, headers: { "x-essai": JSON.stringify(who), ...(site ? { "x-igor-site": "1" } : {}) } });

  beforeEach(() => {
    link = new HaLink({ log: () => undefined });
    owner = "alice";
    logs = [];
  });
  afterEach(() => server?.close());

  describe("le site (portier)", () => {
    beforeEach(() => start("site"));

    it("le propriétaire fabrique un code, voit l'état, délie", async () => {
      expect(await (await call("GET", "/reglages/ha", OWNER_SITE)).json()).toEqual({ lie: false });
      const r = await call("POST", "/reglages/ha/code", OWNER_SITE);
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toContain("no-store");
      const { code, expire } = (await r.json()) as { code: string; expire: number };
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(expire).toBeGreaterThan(Date.now());
      expect(link.pair(code).status).toBe(200);
      const st = (await (await call("GET", "/reglages/ha", OWNER_SITE)).json()) as { lie: boolean; lieA: number };
      expect(st.lie).toBe(true);
      expect(typeof st.lieA).toBe("number");
      expect((await call("DELETE", "/reglages/ha", OWNER_SITE)).status).toBe(200);
      expect(await (await call("GET", "/reglages/ha", OWNER_SITE)).json()).toEqual({ lie: false });
      for (const l of logs) expect(l).not.toContain(code);
    });

    it("une autre personne → 403", async () => {
      expect((await call("POST", "/reglages/ha/code", OTHER_SITE)).status).toBe(403);
      expect((await call("GET", "/reglages/ha", OTHER_SITE)).status).toBe(403);
      expect((await call("DELETE", "/reglages/ha", OTHER_SITE)).status).toBe(403);
    });

    it("sans la page « appareils » ou depuis un rôle d'appareil → 403", async () => {
      expect((await call("POST", "/reglages/ha/code", NO_PAGE)).status).toBe(403);
      const deviceRole: Who = { user: "alice", role: { name: "mur", pages: ["appareils"], device: true } };
      expect((await call("POST", "/reglages/ha/code", deviceRole)).status).toBe(403);
    });

    it("sans X-Igor-Site → 400 (une écriture vient d'une page du site)", async () => {
      expect((await call("POST", "/reglages/ha/code", OWNER_SITE, false)).status).toBe(400);
      expect((await call("DELETE", "/reglages/ha", OWNER_SITE, false)).status).toBe(400);
    });

    it("propriétaire non réglé : le droit de la page « appareils » suffit (premier réglage)", async () => {
      owner = undefined;
      expect((await call("POST", "/reglages/ha/code", OTHER_SITE)).status).toBe(200);
    });
  });

  describe("l'application (appareil signé)", () => {
    beforeEach(() => start("app"));

    it("un appareil administrateur du propriétaire fabrique un code", async () => {
      const r = await call("POST", "/reglages/ha/code", ADMIN_PHONE, false);
      expect(r.status).toBe(200);
      expect(((await r.json()) as { code: string }).code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect((await call("GET", "/reglages/ha", ADMIN_PHONE, false)).status).toBe(200);
      expect((await call("DELETE", "/reglages/ha", ADMIN_PHONE, false)).status).toBe(200);
    });

    it("un appareil non administrateur, ou d'une autre personne → 403", async () => {
      expect((await call("POST", "/reglages/ha/code", TABLET, false)).status).toBe(403);
      expect((await call("POST", "/reglages/ha/code", OTHER_PHONE, false)).status).toBe(403);
      expect((await call("GET", "/reglages/ha", TABLET, false)).status).toBe(403);
    });
  });
});
