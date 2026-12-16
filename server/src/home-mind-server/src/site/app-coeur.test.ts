/**
 * L'assemblage du cœur sur la porte des applications (/site/app) : la garde d'adresse
 * (chiffres et soulignés pour les identifiants), `X-HTTP-Method-Override` remis AVANT la
 * signature (POST → PATCH ou DELETE seulement), les routes du cœur montées par `coeur`, et
 * les images de /igor/ask passées à Igor.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { parseRoles } from "./roles.js";
import { DeviceRegistry, signingString } from "./devices.js";
import { createAppRouter } from "./app-router.js";

const HOST = "igor.example";
const ROLES = parseRoles({
  roles: [{ name: "telephone", device: true, admin: true, talk: true, read: ["light.*"] }],
});

function pair() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    spki: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    sign: (text: string) => createSign("sha256").update(text).sign(privateKey).toString("base64"),
  };
}

describe("le cœur sur la porte des applications", () => {
  let server: Server, origin = "";
  const now = 2_000_000_000_000;
  const registry = new DeviceRegistry({ now: () => now, startedAt: now - 3_600_000, isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const vus: Array<{ methode: string; id: string; corps: unknown }> = [];
  const asks: Array<{ text: string; images?: string[] }> = [];
  let dev: { id: string; key: ReturnType<typeof pair> };

  /** `signe` : la méthode signée ; `envoie` : celle de la requête ; `en` : des en-têtes en plus. */
  const requete = (signe: string, envoie: string, path: string, body?: unknown, en: Record<string, string> = {}) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    const nonce = randomBytes(12).toString("hex");
    const bodyHash = createHash("sha256").update(text).digest("hex");
    const signature = dev.key.sign(signingString({ deviceId: dev.id, method: signe, host: HOST, url: `/site/app${path}`, time: now, nonce, bodyHash }));
    return fetch(origin + "/site/app" + path, {
      method: envoie,
      headers: { "x-igor-device": dev.id, "x-igor-time": String(now), "x-igor-nonce": nonce, "x-igor-signature": signature, ...(body === undefined ? {} : { "content-type": "application/json" }), ...en },
      body: body === undefined ? undefined : text,
    });
  };

  beforeAll(async () => {
    const app = express();
    app.use("/site/app", createAppRouter({
      roles: ROLES, trustedProxies: ["127.0.0.1"], devices: registry, ha: { states: async () => [], call: async () => undefined }, host: HOST, now: () => now, log: () => undefined,
      askFromDevice: async (_o, _d, _r, text, images, _dit, _sante, _son, _pieces, auFil) => { asks.push({ text, ...(images ? { images } : {}) }); auFil?.("Voi"); auFil?.("là."); return { answer: "Voilà." }; },
      coeur: (router, bodyOf) => {
        router.patch("/fils/:id", (req, res) => { vus.push({ methode: "PATCH", id: String(req.params.id), corps: bodyOf(req) }); res.json({ ok: true }); });
        router.delete("/rappels/:id", (req, res) => { vus.push({ methode: "DELETE", id: String(req.params.id), corps: undefined }); res.status(204).end(); });
        router.post("/fils/:id", (req, res) => { vus.push({ methode: "POST", id: String(req.params.id), corps: bodyOf(req) }); res.json({ ok: true }); });
      },
    }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const key = pair();
    const { code } = registry.createCode("telephone", "Téléphone");
    const made = (await (await fetch(origin + "/site/app/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, publicKey: key.spki }) })).json()) as { deviceId: string };
    dev = { id: made.deviceId, key };
    registry.confirm(dev.id, "proprietaire");
  });
  afterAll(() => server.close());

  it("la garde accepte les identifiants (chiffres, soulignés) et refuse toujours le reste", async () => {
    const id = "0f8fa0d2-6c6e-4a43-9a43-1234567890ab";
    expect((await requete("PATCH", "PATCH", `/fils/${id}`, { titre: "x" })).status).toBe(200);
    expect(vus.at(-1)).toEqual({ methode: "PATCH", id, corps: { titre: "x" } });
    expect((await requete("DELETE", "DELETE", "/rappels/ab_12")).status).toBe(204);
    expect((await fetch(origin + "/site/app/fils/ABC")).status).toBe(404);
    expect((await fetch(origin + "/site/app/fils/a%2e%2e")).status).toBe(404);
  });

  it("POST + X-HTTP-Method-Override: PATCH, signé PATCH, arrive sur la route PATCH", async () => {
    const n = vus.length;
    const res = await requete("PATCH", "POST", "/fils/abc123", { titre: "y" }, { "x-http-method-override": "PATCH" });
    expect(res.status).toBe(200);
    expect(vus.slice(n)).toEqual([{ methode: "PATCH", id: "abc123", corps: { titre: "y" } }]);
  });

  it("la signature porte sur la méthode remise : signé POST avec l'en-tête PATCH, refusé", async () => {
    const n = vus.length;
    expect((await requete("POST", "POST", "/fils/abc123", { titre: "z" }, { "x-http-method-override": "PATCH" })).status).toBe(401);
    expect(vus.length).toBe(n);
  });

  it("jamais l'inverse : vers GET, ou depuis autre chose que POST → 400, rien n'est fait", async () => {
    const n = vus.length;
    expect((await requete("GET", "POST", "/fils/abc123", {}, { "x-http-method-override": "GET" })).status).toBe(400);
    expect((await requete("POST", "PATCH", "/fils/abc123", {}, { "x-http-method-override": "POST" })).status).toBe(400);
    expect((await requete("PATCH", "POST", "/fils/abc123", {}, { "x-http-method-override": "patch" })).status).toBe(400);
    expect(vus.length).toBe(n);
  });

  it("/igor/ask passe les images à Igor, et refuse un type d'image inconnu", async () => {
    const donnees = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString("base64");
    const ok = await requete("POST", "POST", "/igor/ask", { text: "Qu'est-ce ?", images: [{ type: "image/png", donnees }] });
    expect(ok.status).toBe(200);
    expect(asks.at(-1)).toEqual({ text: "Qu'est-ce ?", images: [`data:image/png;base64,${donnees}`] });
    const non = await requete("POST", "POST", "/igor/ask", { text: "Et ça ?", images: [{ type: "image/gif", donnees }] });
    expect(non.status).toBe(415);
    const sans = await requete("POST", "POST", "/igor/ask", { text: "Sans image" });
    expect(sans.status).toBe(200);
    expect(asks.at(-1)).toEqual({ text: "Sans image" });
  });

  it("/igor/ask avec flux: true rend le texte au fil de l'écriture, puis la réponse entière (0.96.0)", async () => {
    const r = await requete("POST", "POST", "/igor/ask", { text: "Bonjour", voix: true, flux: true });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^application\/x-ndjson/);
    const lignes = (await r.text()).trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(lignes.slice(0, 2)).toEqual([{ texte: "Voi" }, { texte: "là." }]);
    expect((lignes[2]?.fin as { answer?: string })?.answer).toBe("Voilà.");
    expect(lignes).toHaveLength(3);
  });

  it("/igor/ask sans flux ne change pas : une seule réponse JSON", async () => {
    const r = await requete("POST", "POST", "/igor/ask", { text: "Bonjour" });
    expect(r.headers.get("content-type")).toMatch(/^application\/json/);
    expect(((await r.json()) as { answer: string }).answer).toBe("Voilà.");
  });
});

describe("le cœur sur /site/app avec les vraies routes (réglages, lien HA, coûts)", () => {
  let server: Server, origin = "";
  const now = 2_000_000_000_000;
  const R = parseRoles({ roles: [{ name: "telephone", device: true, admin: true, talk: true }, { name: "tablette", device: true, talk: true }] });
  const registry = new DeviceRegistry({ now: () => now, startedAt: now - 3_600_000, isDeviceRole: (r) => R.some((x) => x.name === r && x.device) });
  let admin: { id: string; key: ReturnType<typeof pair> }, simple: { id: string; key: ReturnType<typeof pair> };
  let store: import("../settings/store.js").ReglagesStore;

  const req = (d: typeof admin, method: string, p: string, body?: unknown) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    const nonce = randomBytes(12).toString("hex");
    const bodyHash = createHash("sha256").update(text).digest("hex");
    const signature = d.key.sign(signingString({ deviceId: d.id, method, host: HOST, url: `/site/app${p}`, time: now, nonce, bodyHash }));
    // Comme l'application : PATCH part en POST avec l'en-tête, signé PATCH.
    const sent = method === "PATCH" ? "POST" : method;
    return fetch(origin + "/site/app" + p, {
      method: sent,
      headers: { "x-igor-device": d.id, "x-igor-time": String(now), "x-igor-nonce": nonce, "x-igor-signature": signature, ...(body === undefined ? {} : { "content-type": "application/json" }), ...(method === "PATCH" ? { "x-http-method-override": "PATCH" } : {}) },
      body: body === undefined ? undefined : text,
    });
  };

  beforeAll(async () => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const { ReglagesStore } = await import("../settings/store.js");
    const { appReglagesCoeurRoutes } = await import("./reglages-coeur-routes.js");
    const { mountHaLinkSiteRoutes } = await import("./ha-link-routes.js");
    const { HaLink } = await import("../api/ha-link.js");
    const { Compteur } = await import("./couts.js");
    const { mountCouts } = await import("./couts-routes.js");
    store = new ReglagesStore({ dir: mkdtempSync(path.join(tmpdir(), "coeur-app-")), log: () => undefined, env: {} });
    expect(store.modifier({ proprietaire: "camille" }, "essai").ok).toBe(true);
    const link = new HaLink({ log: () => undefined });
    const lire = (cle: string) => store.valeur(cle);
    const reglagesCouts = {
      lire,
      ecrire: async (v: Record<string, unknown>, par: string) => {
        const c = { ...v };
        if (c.tarifs && typeof c.tarifs === "object") c.tarifs = Object.keys(c.tarifs).length ? JSON.stringify(c.tarifs) : null;
        const r = store.modifier(c, par);
        if (!r.ok) throw new Error("refusé");
      },
    };
    const compteur = new Compteur({ reglages: reglagesCouts, log: () => undefined });
    const app = express();
    app.use("/site/app", createAppRouter({
      roles: R, trustedProxies: ["127.0.0.1"], devices: registry, ha: { states: async () => [], call: async () => undefined }, host: HOST, now: () => now, log: () => undefined,
      coeur: (router, bodyOf) => {
        appReglagesCoeurRoutes(router, { store, log: () => undefined, bodyOf });
        mountHaLinkSiteRoutes(router, { link, getSetting: lire, porte: "app", log: () => undefined });
        mountCouts(router, { compteur, reglages: reglagesCouts, proprietaire: () => "camille", log: () => undefined }, "app");
      },
    }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const make = async (role: string) => {
      const key = pair();
      const { code } = registry.createCode(role, role);
      const made = (await (await fetch(origin + "/site/app/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, publicKey: key.spki }) })).json()) as { deviceId: string };
      registry.confirm(made.deviceId, "camille");
      return { id: made.deviceId, key };
    };
    admin = await make("telephone");
    simple = await make("tablette");
  });
  afterAll(() => server.close());

  it("les secrets s'écrivent par « cle-modele » (l'application) comme par « cle_modele »", async () => {
    expect((await req(admin, "PUT", "/reglages/coeur/secrets/cle-modele", { valeur: "sk-essai-1" })).status).toBe(200);
    expect(store.lireSecret("cle_modele")).toBe("sk-essai-1");
    expect((await req(admin, "PUT", "/reglages/coeur/secrets/cle_modele", { valeur: "sk-essai-2" })).status).toBe(200);
    expect(store.lireSecret("cle_modele")).toBe("sk-essai-2");
    const lu = await (await req(admin, "GET", "/reglages/coeur")).text();
    expect(lu).not.toContain("sk-essai");
    expect((await req(admin, "DELETE", "/reglages/coeur/secrets/cle-modele")).status).toBe(200);
    expect(store.lireSecret("cle_modele")).toBeUndefined();
    expect((await req(simple, "PUT", "/reglages/coeur/secrets/cle-modele", { valeur: "x" })).status).toBe(403);
  });

  it("le lien de Home Assistant existe sur /site/app : état, code, délier ; administrateur seulement", async () => {
    expect(await (await req(admin, "GET", "/reglages/ha")).json()).toEqual({ lie: false });
    const c = (await (await req(admin, "POST", "/reglages/ha/code")).json()) as { code: string; expire: number };
    expect(c.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect((await req(admin, "DELETE", "/reglages/ha")).status).toBe(200);
    for (const [m, p] of [["GET", "/reglages/ha"], ["POST", "/reglages/ha/code"], ["DELETE", "/reglages/ha"]]) {
      expect((await req(simple, m, p)).status).toBe(403);
    }
  });

  it("les tarifs : la forme liste au GET et au PUT (celle de l'application), en euros", async () => {
    expect((await req(admin, "PUT", "/couts/tarifs", { tarifs: [{ modele: "mistral-small", entree: 0.09, sortie: 0.28 }] })).status).toBe(200);
    const t = (await (await req(admin, "GET", "/couts/tarifs")).json()) as { tarifs: Array<{ modele: string; entree: number; sortie: number }> };
    expect(Array.isArray(t.tarifs)).toBe(true);
    expect(t.tarifs.find((x) => x.modele === "mistral-small")).toMatchObject({ entree: 0.09, sortie: 0.28 });
    expect(store.valeur("tarifs")).toBe('{"mistral-small":[0.09,0.28]}');
  });
});
