/**
 * Les routes du son de la maison sur les deux portes (contrat du 12 décembre 2026, § 2) : droits (rôle `son`,
 * propriétaire au navigateur, mur), X-Igor-Site, corps zod stricts, quota de 60 par minute, 503 / 502.
 * Le service de la machine du son est un faux client ; tout est inventé.
 */
import { afterEach, describe, expect, it } from "vitest";
import express, { raw, Router, type NextFunction, type Request, type Response } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseRoles } from "../site/roles.js";
import type { Device } from "../site/devices.js";
import { mountSon, SON_PAR_MINUTE } from "./routes.js";
import { ErreurSon, type EtatSon } from "./client.js";

const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], talk: true },
    { name: "famille", groups: ["famille"], son: true },
    { name: "invite", groups: ["invites"] },
    { name: "telephone", device: true, admin: true, phone: "tout", son: true },
    { name: "autoradio", device: true, phone: "telecommande" },
    { name: "tablette", device: true, read: ["light.*"], son: true },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", son: true },
    { name: "mur-verrouille", device: true },
  ],
});
const appareil = (id: string, role: string, owner?: string): Device => ({ id, name: `Appareil ${id.slice(0, 4)}`, role, publicKey: "x", fingerprint: "x", state: "active", createdAt: 0, ...(owner ? { owner } : {}) });
const TEL = "a".repeat(24), AUTORADIO = "c".repeat(24), TABLETTE = "d".repeat(24);
const APPAREILS = [appareil(TEL, "telephone", "camille"), appareil(AUTORADIO, "autoradio", "camille"), appareil(TABLETTE, "tablette")];

const ETAT: EtatSon = { v: 1, general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: 25 }, bluetooth: { actif: false, appareil: null } };

interface FauxClient { appels: string[]; panne?: boolean }
function fauxClient(f: FauxClient) {
  const rendre = async (appel: string): Promise<EtatSon> => {
    f.appels.push(appel);
    if (f.panne) throw new ErreurSon();
    return ETAT;
  };
  return {
    etat: () => rendre("etat"),
    volume: (c: string, v: number) => rendre(`volume ${c} ${v}`),
    muet: (m: boolean) => rendre(`muet ${m}`),
    bluetooth: (a: string, m?: string) => rendre(`bluetooth ${a}${m ? ` ${m}` : ""}`),
  };
}

type Json = Record<string, any>;

describe("le son sur les deux portes", () => {
  let server: Server | undefined;
  const lignes: string[] = [];
  afterEach(() => { server?.close(); server = undefined; lignes.length = 0; });

  async function monter(o: { client?: FauxClient | null; parMinute?: number } = {}) {
    const f: FauxClient = o.client ?? { appels: [] };
    const deps = {
      client: () => (o.client === null ? undefined : fauxClient(f)),
      proprietaire: () => "camille",
      log: (l: string) => lignes.push(l),
      parMinute: o.parMinute,
    };
    const app = express();
    const site = Router();
    site.use((req: Request, _res: Response, next: NextFunction) => {
      const user = req.headers["x-test-user"];
      const groups = String(req.headers["x-test-groups"] ?? "").split(",");
      if (typeof user === "string") Object.assign(req, { who: { user, groups }, role: ROLES.find((r) => r.groups.some((g) => groups.includes(g))) });
      const mur = req.headers["x-test-mur"];
      if (typeof mur === "string") Object.assign(req, { who: { user: `mur:${TABLETTE}`, groups: [] }, role: ROLES.find((r) => r.name === mur) });
      next();
    });
    mountSon(site, deps, "site");
    const appli = Router();
    appli.use(raw({ type: () => true, limit: 16 * 1024 }));
    appli.use((req: Request, _res: Response, next: NextFunction) => {
      const d = APPAREILS.find((x) => x.id === req.headers["x-test-device"]);
      if (d) Object.assign(req, { device: d, role: ROLES.find((r) => r.device && r.name === (req.headers["x-test-role"] ?? d.role)) });
      next();
    });
    mountSon(appli, deps, "app");
    app.use("/site/api", site);
    app.use("/site/app", appli);
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server!.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const envoyer = (chemin: string, method: string, headers: Record<string, string>, body?: unknown) => fetch(base + chemin, {
      method, headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    return {
      f,
      site: (method: string, chemin: string, user: string, groups: string, body?: unknown, enTete = true) =>
        envoyer(`/site/api${chemin}`, method, { "x-test-user": user, "x-test-groups": groups, ...(enTete ? { "x-igor-site": "1" } : {}) }, body),
      mur: (method: string, chemin: string, role: string, body?: unknown) => envoyer(`/site/api${chemin}`, method, { "x-test-mur": role, "x-igor-site": "1" }, body),
      app: (method: string, chemin: string, device: string, body?: unknown, role?: string) => envoyer(`/site/app${chemin}`, method, { "x-test-device": device, ...(role ? { "x-test-role": role } : {}) }, body),
    };
  }

  it("GET /son et les trois gestes rendent l'état du contrat, sans cache", async () => {
    const b = await monter();
    const r = await b.app("GET", "/son", TEL);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(ETAT);
    expect((await b.app("POST", "/son/volume", TEL, { cible: "tele", volume: 30 })).status).toBe(200);
    expect((await b.app("POST", "/son/muet", TEL, { muet: true })).status).toBe(200);
    expect((await b.app("POST", "/son/bluetooth", TEL, { action: "appairer" })).status).toBe(200);
    expect((await b.app("POST", "/son/bluetooth", TEL, { action: "connecter", appareil: "00:11:22:33:44:55" })).status).toBe(200);
    expect((await b.app("POST", "/son/bluetooth", TEL, { action: "enceintes" })).status).toBe(200);
    expect((await b.app("POST", "/son/bluetooth", TEL, { action: "oublier", appareil: "00:11:22:33:44:55" })).status).toBe(200);
    expect((await b.app("POST", "/son/bluetooth", TEL, { action: "rechercher" })).status).toBe(200);
    expect(b.f.appels).toEqual(["etat", "volume tele 30", "muet true", "bluetooth appairer", "bluetooth connecter 00:11:22:33:44:55", "bluetooth enceintes",
      "bluetooth oublier 00:11:22:33:44:55", "bluetooth rechercher"]);
    expect(lignes.some((l) => /\[son\].*volume tele 30 : ok/.test(l))).toBe(true);
  });

  it("les corps sont lus strictement (400) et rien n'est envoyé à la machine du son", async () => {
    const b = await monter();
    for (const [chemin, corps] of [
      ["/son/volume", { cible: "tele", volume: 101 }], ["/son/volume", { cible: "salon", volume: 10 }], ["/son/volume", { cible: "general", volume: 10, x: 1 }],
      ["/son/volume", { volume: 10 }], ["/son/muet", { muet: "oui" }], ["/son/muet", {}], ["/son/bluetooth", { action: "oublier" }], ["/son/bluetooth", { action: "rechercher", appareil: "00:11:22:33:44:55" }], ["/son/bluetooth", { action: "connecter" }], ["/son/bluetooth", { action: "connecter", appareil: "00:11:22:33:44" }], ["/son/bluetooth", { action: "casque", appareil: "00:11:22:33:44:55" }], ["/son/bluetooth", { action: "connecter", appareil: "00:11:22:33:44:55; x" }], ["/son/volume", "pas du json"],
      ["/son/volume", { cible: "general", volume: 10, bourrage: "x".repeat(2000) }],
    ] as const) {
      const r = await b.app("POST", chemin, TEL, corps);
      expect(r.status, `${chemin} ${JSON.stringify(corps)}`).toBe(chemin === "/son/volume" && typeof corps === "object" && "bourrage" in corps ? 413 : 400);
    }
    expect((await b.site("POST", "/son/muet", "camille", "admins", { muet: 1 })).status).toBe(400);
    expect(b.f.appels).toEqual([]);
  });

  it("porte des applications : seulement un rôle avec `son` (le rôle effectif : une tablette verrouillée est refusée)", async () => {
    const b = await monter();
    expect((await b.app("GET", "/son", AUTORADIO)).status).toBe(403);
    expect((await b.app("GET", "/son", TABLETTE)).status).toBe(200);
    expect((await b.app("GET", "/son", TABLETTE, undefined, "mur-verrouille")).status).toBe(403);
    expect((await b.app("GET", "/son", "f".repeat(24))).status).toBe(403);
    expect(lignes.some((l) => l.includes("REFUSED"))).toBe(true);
  });

  it("navigateur : le propriétaire d'Igor, ou un rôle avec `son` ; jamais sans X-Igor-Site sur un geste", async () => {
    const b = await monter();
    expect((await b.site("GET", "/son", "camille", "admins")).status).toBe(200);
    expect((await b.site("GET", "/son", "lea", "admins")).status).toBe(403);
    expect((await b.site("GET", "/son", "lea", "famille")).status).toBe(200);
    expect((await b.site("GET", "/son", "paul", "invites")).status).toBe(403);
    expect((await b.site("POST", "/son/muet", "camille", "admins", { muet: true }, false)).status).toBe(400);
    expect((await b.site("POST", "/son/muet", "camille", "admins", { muet: true })).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${(server!.address() as AddressInfo).port}/site/api/son`)).status).toBe(401);
  });

  it("le mur (sa porte, un rôle d'appareil) : seulement un rôle `wall` qui a `son` ; verrouillé, non", async () => {
    const b = await monter();
    expect((await b.mur("GET", "/son", "mur")).status).toBe(200);
    expect((await b.mur("POST", "/son/volume", "mur", { cible: "general", volume: 20 })).status).toBe(200);
    expect((await b.mur("GET", "/son", "mur-verrouille")).status).toBe(403);
    expect((await b.mur("GET", "/son", "tablette")).status).toBe(403);
  });

  it("503 `son non réglé`, 502 `son injoignable`", async () => {
    let b = await monter({ client: null });
    let r = await b.app("GET", "/son", TEL);
    expect([r.status, ((await r.json()) as Json).error]).toEqual([503, "son non réglé"]);
    server!.close();
    b = await monter({ client: { appels: [], panne: true } });
    r = await b.app("POST", "/son/muet", TEL, { muet: false });
    expect([r.status, ((await r.json()) as Json).error]).toEqual([502, "son injoignable"]);
    expect(lignes.some((l) => /muet false : injoignable/.test(l))).toBe(true);
  });

  it("60 demandes par minute par appareil ou personne (429), les autres continuent", async () => {
    expect(SON_PAR_MINUTE).toBe(60);
    const b = await monter({ parMinute: 3 });
    for (let i = 0; i < 3; i++) expect((await b.app("GET", "/son", TEL)).status).toBe(200);
    expect((await b.app("GET", "/son", TEL)).status).toBe(429);
    expect((await b.app("GET", "/son", TABLETTE)).status).toBe(200);
    expect((await b.site("GET", "/son", "camille", "admins")).status).toBe(200);
  });
});
