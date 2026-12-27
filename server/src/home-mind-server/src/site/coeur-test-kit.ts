/**
 * Banc des pages du cœur (Mémoire, Rappels, Coûts) : un serveur Express qui pose `who`/`role`
 * (comme site/router.ts après le portail) ou `device`/`role` et le corps en octets (comme
 * site/app-router.ts après la signature), puis monte les routes à essayer. Essais seulement.
 */
import express, { raw, Router, type NextFunction, type Request, type Response } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseRoles, type Role } from "./roles.js";
import type { Device } from "./devices.js";
import type { PorteCoeur } from "./coeur-acces.js";
import type { Fact, FactCategory } from "../memory/types.js";
import type { IMemoryStore } from "../memory/interface.js";

export const ROLES_BANC: Role[] = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], pages: ["appareils"], talk: true },
    { name: "famille", groups: ["famille"], pages: ["rappels", "agenda"], talk: true },
    { name: "invite", groups: ["invites"], pages: [] },
    { name: "telephone", device: true, admin: true, notify: true, phone: "tout" },
    { name: "autoradio", device: true, phone: "telecommande" },
    { name: "tablette", device: true, read: ["light.*"] },
    { name: "bureau", device: true, bureau: true, talk: true },
    { name: "pc", device: true, bureau: true, admin: true, talk: true, read: ["*"] },
  ],
});

const appareil = (id: string, role: string, owner?: string): Device => ({
  id, name: `Appareil ${id.slice(0, 4)}`, role, publicKey: "x", fingerprint: "x", state: "active", createdAt: 0, ...(owner ? { owner } : {}),
});
export const APPAREILS_BANC: Device[] = [
  appareil("aaaaaaaaaaaaaaaaaaaaaaaa", "telephone", "camille"),
  appareil("bbbbbbbbbbbbbbbbbbbbbbbb", "telephone", "lea"),
  appareil("cccccccccccccccccccccccc", "autoradio", "camille"),
  appareil("dddddddddddddddddddddddd", "tablette", "camille"),
  appareil("eeeeeeeeeeeeeeeeeeeeeeee", "telephone"),
  appareil("ffffffffffffffffffffffff", "bureau", "camille"),
  appareil("999999999999999999999999", "pc", "camille"),
];

export interface Banc {
  base: string;
  close(): void;
  /** Une personne du portail : user + groupes. */
  site(method: string, path: string, user: string, groups: string, body?: unknown, enTete?: boolean): Promise<globalThis.Response>;
  /** Un appareil signé (déjà vérifié). */
  app(method: string, path: string, deviceId: string, body?: unknown): Promise<globalThis.Response>;
}

export async function banc(monter: (router: Router, porte: PorteCoeur) => void): Promise<Banc> {
  const app = express();
  const site = Router();
  site.use((req: Request, _res: Response, next: NextFunction) => {
    const user = req.headers["x-test-user"];
    const groups = String(req.headers["x-test-groups"] ?? "").split(",");
    if (typeof user === "string") {
      const role = ROLES_BANC.find((r) => r.groups.some((g) => groups.includes(g)));
      Object.assign(req, { who: { user, groups }, role });
    }
    next();
  });
  monter(site, "site");
  const appli = Router();
  appli.use(raw({ type: () => true, limit: 16 * 1024 }));
  appli.use((req: Request, _res: Response, next: NextFunction) => {
    const d = APPAREILS_BANC.find((x) => x.id === req.headers["x-test-device"]);
    if (d) Object.assign(req, { device: d, role: ROLES_BANC.find((r) => r.device && r.name === d.role) });
    next();
  });
  monter(appli, "app");
  app.use("/site/api", site);
  app.use("/site/app", appli);
  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = (url: string, method: string, headers: Record<string, string>, body?: unknown) =>
    fetch(url, {
      method,
      headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
  return {
    base,
    close: () => server.close(),
    site: (method, path, user, groups, body, enTete = true) =>
      send(`${base}/site/api${path}`, method, { "x-test-user": user, "x-test-groups": groups, ...(enTete ? { "x-igor-site": "1" } : {}) }, body),
    app: (method, path, deviceId, body) => send(`${base}/site/app${path}`, method, { "x-test-device": deviceId }, body),
  };
}

/** Une mémoire en mémoire, au comportement de ShodhMemoryStore pour ce dont les pages ont besoin. */
export function fausseMemoire(): IMemoryStore & { faits: Map<string, Fact[]> } {
  const faits = new Map<string, Fact[]>();
  let n = 0;
  const de = (u: string) => faits.get(u) ?? [];
  const ajouter = (u: string, content: string, category: FactCategory, confidence = 0.8) => {
    const id = `f${++n}`;
    faits.set(u, [...de(u), { id, userId: u, content, category, confidence, createdAt: new Date(1_000 * n), lastUsed: new Date(2_000 * n), useCount: n }]);
    return id;
  };
  return {
    faits,
    getFacts: async (u, limit = 100) => de(u).slice(0, limit),
    getFactsWithinTokenLimit: async (u) => de(u),
    addFact: async (u, c, cat, conf) => ajouter(u, c, cat, conf),
    addFacts: async (u, list) => list.map((f) => ajouter(u, f.content, f.category, f.confidence)),
    factExists: async (u, c) => de(u).some((f) => f.content === c),
    addFactIfNew: async (u, c, cat, conf) => (de(u).some((f) => f.content === c) ? null : ajouter(u, c, cat, conf)),
    deleteFact: async (u, id) => {
      const avant = de(u).length;
      faits.set(u, de(u).filter((f) => f.id !== id));
      return de(u).length < avant;
    },
    clearUserFacts: async (u) => {
      const k = de(u).length;
      faits.set(u, []);
      return k;
    },
    getFactCount: async (u) => de(u).length,
    isHealthy: async () => true,
    close: () => {},
  };
}
