import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express, { Router } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { parseRoles, type Role } from "./roles.js";
import { DeviceRegistry, signingString } from "./devices.js";
import { createAppRouter } from "./app-router.js";
import { SessionsMur } from "./mur-session.js";
import { createMurRouter } from "./mur-router.js";

const HOST = "igor.example";
const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], read: ["*"], call: [{ services: ["*"], entities: ["*"] }], pages: ["appareils"] },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", read: ["light.*"], call: [{ services: ["light.turn_on"], entities: ["light.*"] }] },
    { name: "mur-verrouille", device: true },
    { name: "tablette", device: true, read: ["light.*"] },
  ],
});

/** Une API du site de remplacement : elle dit le rôle qu'elle voit. */
function fausseApi(): Router {
  const r = Router();
  r.get("/states", (req, res) => res.json({ role: (req as unknown as { role: Role }).role.name, who: (req as unknown as { who: { user: string } }).who.user }));
  return r;
}

function toile(): Router {
  const r = Router();
  r.get("/toile/etat", (req, res) => res.json({ role: (req as unknown as { role: Role }).role.name, appareil: res.locals.murDevice }));
  return r;
}

describe("la porte du mur (/site/app/mur)", () => {
  let server: Server, origin = "";
  let t = 2_000_000_000_000;
  let cle: string | undefined = "on";
  let pageFermee: ((id: string) => void) | undefined;
  const lines: string[] = [];
  const registry = new DeviceRegistry({ now: () => t, startedAt: t - 3_600_000, isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const sessions = new SessionsMur({ now: () => t });
  const dir = mkdtempSync(path.join(tmpdir(), "mur-"));
  writeFileSync(path.join(dir, "mur-toile.html"), "<!doctype html><title>toile</title>");
  writeFileSync(path.join(dir, "site-hass.js"), "/* site-hass */");
  writeFileSync(path.join(dir, "igor-wall.js"), "/* cartes */");
  mkdirSync(path.join(dir, "fonts"));
  writeFileSync(path.join(dir, "fonts", "barlow-latin-400-normal.woff2"), "wOF2");

  const appareil = (role: string) => {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const claimed = registry.claim(registry.createCode(role, "Banc").code, publicKey.export({ format: "der", type: "spki" }).toString("base64"), "192.0.2.1");
    if (!claimed.ok) throw new Error("claim");
    registry.confirm(claimed.deviceId, "proprietaire");
    const entetes = (method: string, url: string, body = "") => {
      const time = t, nonce = randomBytes(12).toString("hex");
      const signature = createSign("sha256").update(signingString({ deviceId: claimed.deviceId, method, host: HOST, url, time, nonce, bodyHash: createHash("sha256").update(body).digest("hex") })).sign(privateKey).toString("base64");
      return { "x-igor-device": claimed.deviceId, "x-igor-time": String(time), "x-igor-nonce": nonce, "x-igor-signature": signature };
    };
    const signe = (method: string, url: string, body = "") =>
      fetch(origin + url, { method, headers: entetes(method, url, body), body: body || undefined, redirect: "manual" });
    return { id: claimed.deviceId, signe, entetes };
  };

  const get = (p: string, cookie?: string, headers: Record<string, string> = {}) =>
    fetch(origin + p, { redirect: "manual", headers: { ...(cookie ? { cookie: `igor_mur=${cookie}` } : {}), ...headers } });
  const post = (p: string, cookie?: string, body?: unknown) =>
    fetch(origin + p, { method: "POST", redirect: "manual", headers: { ...(cookie ? { cookie: `igor_mur=${cookie}` } : {}), "content-type": "application/json", "x-igor-site": "1" }, body: body === undefined ? undefined : JSON.stringify(body) });

  /** Un lien demandé par l'agent, puis ouvert par le kiosque : le cookie. */
  const session = async (a: ReturnType<typeof appareil>) => {
    const { url } = (await (await a.signe("POST", "/site/app/mur/jeton")).json()) as { url: string };
    const r = await get(url);
    expect(r.status).toBe(302);
    return /igor_mur=([^;]+)/.exec(r.headers.get("set-cookie") ?? "")![1];
  };

  beforeAll(async () => {
    const app = express();
    const mur = createMurRouter({
      registry, sessions, roles: ROLES, host: HOST, trustedProxies: ["127.0.0.1"], log: (l) => lines.push(l),
      readState: (id) => (id === "binary_sensor.igor_cle" && cle !== undefined ? { state: cle } : undefined),
      siteApi: fausseApi(), api: [toile()], pageFermee: (id) => pageFermee?.(id),
      page: path.join(dir, "mur-toile.html"), cartes: path.join(dir, "igor-wall.js"),
    });
    app.use("/site/app/mur", mur);
    app.use("/site/app", createAppRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], devices: registry, host: HOST, now: () => t, log: () => {}, ha: { states: async () => [], call: async () => undefined } }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  beforeEach(() => { cle = "on"; });

  describe("POST /jeton", () => {
    it("non signé : 401", async () => {
      expect((await post("/site/app/mur/jeton")).status).toBe(401);
    });
    it("signé par un rôle sans wall : 403", async () => {
      const tab = appareil("tablette");
      expect((await tab.signe("POST", "/site/app/mur/jeton")).status).toBe(403);
    });
    it("signé par le mur : un lien vers /ouvrir, même clé fermée", async () => {
      cle = "off";
      const m = appareil("mur");
      const r = await m.signe("POST", "/site/app/mur/jeton");
      expect(r.status).toBe(200);
      expect(((await r.json()) as { url: string }).url).toMatch(/^\/site\/app\/mur\/ouvrir\?j=[A-Za-z0-9_-]{43}$/);
    });
    it("une signature rejouée : 401", async () => {
      const m = appareil("mur");
      const h = m.entetes("POST", "/site/app/mur/jeton");
      expect((await fetch(origin + "/site/app/mur/jeton", { method: "POST", headers: h })).status).toBe(200);
      expect((await fetch(origin + "/site/app/mur/jeton", { method: "POST", headers: h })).status).toBe(401);
    });
  });

  describe("POST /api/vivant (le chien de garde de l'agent)", () => {
    it("non signé : 401 ; un cookie seul ne suffit pas", async () => {
      const m = appareil("mur");
      const c = await session(m);
      expect((await post("/site/app/mur/api/vivant", c)).status).toBe(401);
    });
    it("signé par un rôle sans wall : 403", async () => {
      expect((await appareil("tablette").signe("POST", "/site/app/mur/api/vivant")).status).toBe(403);
    });
    it("null avant toute page ; puis le temps depuis la dernière demande de la page, rien d'autre", async () => {
      const m = appareil("mur");
      const lire = async () => (await (await m.signe("POST", "/site/app/mur/api/vivant")).json()) as Record<string, unknown>;
      expect(await lire()).toEqual({ muette_ms: null, session: false });
      const c = await session(m);
      expect((await get("/site/app/mur/api/toile/etat", c)).status).toBe(200);
      t += 70_000;
      expect(await lire()).toEqual({ muette_ms: 70_000, session: true });
      expect((await get("/site/app/mur/api/toile/etat", c)).status).toBe(200);
      expect(await lire()).toEqual({ muette_ms: 0, session: true });
      // Une demande sans cookie valable (la page « Le mur se reconnecte ») ne compte pas.
      t += 5_000;
      await get("/site/app/mur/", "x".repeat(43));
      expect(await lire()).toEqual({ muette_ms: 5_000, session: true });
    });
  });

  describe("les refus sont journalisés avec leur raison, sans jeton", () => {
    it("lien : inconnu (faux, déjà servi) ou expiré", async () => {
      lines.length = 0;
      const m = appareil("mur");
      const { url } = (await (await m.signe("POST", "/site/app/mur/jeton")).json()) as { url: string };
      const j = url.split("j=")[1];
      expect((await get(url)).status).toBe(302);
      await get(url);
      await get("/site/app/mur/ouvrir?j=" + "A".repeat(43));
      const autre = (await (await m.signe("POST", "/site/app/mur/jeton")).json()) as { url: string };
      t += 61_000;
      await get(autre.url);
      const refus = lines.filter((l) => l.includes("a link refused"));
      expect(refus.map((l) => /\((.+)\)$/.exec(l)![1])).toEqual(["inconnu", "inconnu", "expiré"]);
      expect(lines.join("\n")).not.toContain(j);
    });
    it("cookie : inconnu ou expiré ; sans cookie, rien", async () => {
      lines.length = 0;
      const c = await session(appareil("mur"));
      await get("/site/app/mur/api/states", "x".repeat(43));
      t += 15 * 60_000;
      await get("/site/app/mur/api/states", c);
      await get("/site/app/mur/api/states");
      const refus = lines.filter((l) => l.includes("cookie refused"));
      expect(refus.map((l) => /\((.+)\)$/.exec(l)![1])).toEqual(["inconnu", "expiré"]);
      expect(lines.join("\n")).not.toContain(c);
    });
  });

  describe("POST /api/page (la fenêtre web s'est fermée)", () => {
    it("signé, {ouverte:false} : le site oublie la page ; autre chose : 400 ; non signé : 401 ; sans wall : 403", async () => {
      const m = appareil("mur");
      const vus: string[] = [];
      pageFermee = (id) => vus.push(id);
      expect((await post("/site/app/mur/api/page", undefined, { ouverte: false })).status).toBe(401);
      expect((await appareil("tablette").signe("POST", "/site/app/mur/api/page", '{"ouverte":false}')).status).toBe(403);
      expect((await m.signe("POST", "/site/app/mur/api/page", '{"ouverte":true}')).status).toBe(400);
      expect((await m.signe("POST", "/site/app/mur/api/page", '{"ouverte":false,"x":1}')).status).toBe(400);
      expect((await m.signe("POST", "/site/app/mur/api/page", "pas du json")).status).toBe(400);
      expect(vus).toEqual([]);
      const r = await m.signe("POST", "/site/app/mur/api/page", '{"ouverte":false}');
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ ok: true });
      expect(vus).toEqual([m.id]);
    });
  });

  describe("GET /ouvrir", () => {
    it("pose un cookie HttpOnly, Secure, SameSite=Strict, Path=/site/app/mur, 15 min, puis 302", async () => {
      const m = appareil("mur");
      const { url } = (await (await m.signe("POST", "/site/app/mur/jeton")).json()) as { url: string };
      const r = await get(url);
      expect(r.status).toBe(302);
      expect(r.headers.get("location")).toBe("/site/app/mur/");
      const c = r.headers.get("set-cookie")!;
      expect(c).toMatch(/^igor_mur=[A-Za-z0-9_-]{43};/);
      for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/site/app/mur", "Max-Age=900"]) expect(c.split("; ")).toContain(attr);
    });

    it("le jeton sert une fois : rejoué, 403 et la page « Reconnexion… » sans script", async () => {
      const m = appareil("mur");
      const { url } = (await (await m.signe("POST", "/site/app/mur/jeton")).json()) as { url: string };
      expect((await get(url)).status).toBe(302);
      const r = await get(url);
      expect(r.status).toBe(403);
      expect(r.headers.get("set-cookie")).toBeNull();
      expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
      const html = await r.text();
      expect(html).toContain("Le mur se reconnecte");
      // Pas de gestionnaire en ligne ; le style et le script ne passent que par leur empreinte.
      expect(html).not.toMatch(/\son[a-z]+=/i);
      const csp = r.headers.get("content-security-policy")!;
      expect(csp).not.toContain("unsafe-inline");
      for (const [balise, directive] of [["style", "style-src"], ["script", "script-src"]] as const) {
        const corps = new RegExp(`<${balise}>([\\s\\S]*?)</${balise}>`).exec(html)![1];
        const sha = createHash("sha256").update(corps, "utf8").digest("base64");
        expect(csp).toContain(`${directive} 'sha256-${sha}'`);
      }
      expect(html).not.toMatch(/https?:\/\//);
    });

    it("le jeton expire à 60 s ; un jeton faux ou absent : la même page", async () => {
      const m = appareil("mur");
      const { url } = (await (await m.signe("POST", "/site/app/mur/jeton")).json()) as { url: string };
      t += 60_000;
      const r = await get(url);
      const faux = await get("/site/app/mur/ouvrir?j=" + "A".repeat(43));
      const absent = await get("/site/app/mur/ouvrir");
      expect([r.status, faux.status, absent.status]).toEqual([403, 403, 403]);
      expect(new Set([await r.text(), await faux.text(), await absent.text()]).size).toBe(1);
    });

    it("un lien d'un appareil retiré entre-temps n'ouvre rien", async () => {
      const m = appareil("mur");
      const { url } = (await (await m.signe("POST", "/site/app/mur/jeton")).json()) as { url: string };
      registry.revoke(m.id);
      expect((await get(url)).status).toBe(403);
    });
  });

  describe("avec le cookie", () => {
    it("/api : le rôle selon la clé à chaque demande, jamais une personne", async () => {
      const c = await session(appareil("mur"));
      expect(await (await get("/site/app/mur/api/states", c)).json()).toMatchObject({ role: "mur" });
      expect(((await (await get("/site/app/mur/api/states", c)).json()) as { who: string }).who).toMatch(/^mur:[0-9a-f]{24}$/);
      cle = "off";
      expect((await get("/site/app/mur/api/states", c)).status).toBe(403);
      cle = "on";
      expect((await get("/site/app/mur/api/states", c)).status).toBe(200);
    });

    it("la toile est atteinte même verrouillée, avec le rôle verrouillé et l'appareil", async () => {
      const m = appareil("mur");
      const c = await session(m);
      cle = "unavailable";
      expect(await (await get("/site/app/mur/api/toile/etat", c)).json()).toEqual({ role: "mur-verrouille", appareil: m.id });
      cle = undefined;
      expect(((await (await get("/site/app/mur/api/toile/etat", c)).json()) as { role: string }).role).toBe("mur-verrouille");
    });

    it("Remote-User ne change rien au rôle ni à l'accès", async () => {
      const c = await session(appareil("mur"));
      cle = "off";
      const r = await get("/site/app/mur/api/states", c, { "remote-user": "proprietaire", "remote-groups": "admins" });
      expect(r.status).toBe(403);
      expect((await get("/site/app/mur/api/states", undefined, { "remote-user": "proprietaire", "remote-groups": "admins" })).status).toBe(401);
    });

    it("sans cookie, ou avec un cookie faux : 401 sur /api, la page de reconnexion sur la page", async () => {
      expect((await get("/site/app/mur/api/states")).status).toBe(401);
      expect((await get("/site/app/mur/api/states", "x".repeat(43))).status).toBe(401);
      const page = await get("/site/app/mur/");
      expect(page.status).toBe(403);
      expect(await page.text()).toContain("Le mur se reconnecte");
      expect((await get("/site/app/mur/cartes.js")).status).toBe(403);
    });

    it("le cookie expire à 15 min", async () => {
      const c = await session(appareil("mur"));
      t += 15 * 60_000 - 1;
      expect((await get("/site/app/mur/api/states", c)).status).toBe(200);
      t += 1;
      expect((await get("/site/app/mur/api/states", c)).status).toBe(401);
    });

    it("POST /renouveler : un nouveau cookie ; l'ancien vaut encore la minute de grâce, sans se renouveler", async () => {
      const c = await session(appareil("mur"));
      const r = await post("/site/app/mur/renouveler", c);
      expect(r.status).toBe(200);
      const set = r.headers.get("set-cookie")!;
      for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/site/app/mur", "Max-Age=900"]) expect(set.split("; ")).toContain(attr);
      const neuf = /igor_mur=([^;]+)/.exec(set)![1];
      expect(neuf).not.toBe(c);
      expect((await get("/site/app/mur/api/states", c)).status).toBe(200);
      expect((await get("/site/app/mur/api/states", neuf)).status).toBe(200);
      expect((await post("/site/app/mur/renouveler", c)).status).toBe(401);
    });

    it("après le retrait de l'appareil, un cookie valide est refusé (401)", async () => {
      const m = appareil("mur");
      const c = await session(m);
      expect((await get("/site/app/mur/api/states", c)).status).toBe(200);
      registry.revoke(m.id);
      expect((await get("/site/app/mur/api/states", c)).status).toBe(401);
      expect(sessions.qui(c)).toBeUndefined();
    });

    it("le retrait (page Appareils ou téléphone) oublie aussitôt les sessions du mur, sans attendre une demande", async () => {
      const { actOnDevice } = await import("./devices-admin.js");
      const m = appareil("mur");
      const c = await session(m);
      expect(actOnDevice(registry, undefined, "revoke", m.id)).toBe(true);
      expect(sessions.qui(c)).toBeUndefined();
    });

    it("la page, les cartes et site-hass.js ; la page sous la politique du site", async () => {
      const c = await session(appareil("mur"));
      const page = await get("/site/app/mur/", c);
      expect(page.status).toBe(200);
      expect(page.headers.get("content-type")).toContain("text/html");
      expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
      expect(page.headers.get("cache-control")).toBe("no-store");
      expect(await page.text()).toContain("toile");
      const cartes = await get("/site/app/mur/cartes.js", c);
      expect(cartes.headers.get("content-type")).toContain("javascript");
      expect(await cartes.text()).toBe("/* cartes */");
      expect(await (await get("/site/app/mur/site-hass.js", c)).text()).toBe("/* site-hass */");
      expect((await get("/site/app/mur/../mur-toile.html", c)).status).not.toBe(200);
      const police = await get("/site/app/mur/fonts/barlow-latin-400-normal.woff2", c);
      expect(police.status).toBe(200);
      expect(police.headers.get("content-type")).toContain("font/woff2");
      expect((await get("/site/app/mur/fonts/..%2Figor-wall.js", c)).status).toBe(404);
      expect((await get("/site/app/mur/fonts/OFL-Barlow.txt", c)).status).toBe(404);
      expect((await get("/site/app/mur/fonts/barlow-latin-400-normal.woff2")).status).not.toBe(200);
    });

    it("le cookie n'ouvre rien ailleurs sous /site/app", async () => {
      const c = await session(appareil("mur"));
      expect((await get("/site/app/me", c)).status).toBe(401);
      expect((await get("/site/app/states", c)).status).toBe(401);
    });
  });

  it("une adresse qui n'est pas le mandataire : 404", async () => {
    const app = express();
    app.use("/site/app/mur", createMurRouter({ registry, sessions, roles: ROLES, host: HOST, trustedProxies: ["192.0.2.9"], readState: () => undefined, siteApi: fausseApi(), page: path.join(dir, "mur-toile.html"), cartes: path.join(dir, "igor-wall.js"), log: () => {} }));
    const s = app.listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    try {
      const o = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
      expect((await fetch(o + "/site/app/mur/ouvrir?j=x")).status).toBe(404);
    } finally {
      s.close();
    }
  });

  it("le journal ne contient jamais un jeton ni un cookie", async () => {
    const m = appareil("mur");
    const { url } = (await (await m.signe("POST", "/site/app/mur/jeton")).json()) as { url: string };
    await get(url);
    await get(url);
    const j = url.split("j=")[1];
    expect(lines.join("\n")).not.toContain(j);
  });
});
