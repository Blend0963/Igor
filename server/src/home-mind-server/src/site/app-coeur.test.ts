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
      askFromDevice: async (_o, _d, _r, text, images) => { asks.push({ text, ...(images ? { images } : {}) }); return { answer: "Voilà." }; },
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
});
