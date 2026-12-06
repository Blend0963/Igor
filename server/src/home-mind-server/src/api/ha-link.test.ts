import { describe, it, expect, beforeEach, afterEach } from "vitest";
import express from "express";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import { HaLink, haScopeAllows, mountHaLink, mountHaPair, CODE_ALPHABET, HA_SCOPE } from "./ha-link.js";
import { createAuthMiddleware } from "./auth.js";

const FULL = "f".repeat(64);

describe("haScopeAllows (liste fermée K1)", () => {
  it.each([
    ["GET", "/api/health"],
    ["GET", "/api/auth/check"],
    ["POST", "/api/chat"],
    ["POST", "/api/chat/stream"],
    ["POST", "/api/stt"],
    ["POST", "/api/tts"],
    ["POST", "/api/phrase"],
    ["POST", "/api/musique"],
    ["GET", "/api/journal"],
    ["POST", "/api/security"],
  ])("permet %s %s", (method, path) => {
    expect(haScopeAllows(method, path)).toBe(true);
    expect(haScopeAllows(method.toLowerCase(), path + "?limit=5")).toBe(true);
  });

  it.each([
    ["GET", "/api/memory/default"],
    ["POST", "/api/memory/default/merge"],
    ["POST", "/api/memory/default/facts"],
    ["DELETE", "/api/memory/default"],
    ["POST", "/api/devices/notify"],
    ["POST", "/api/devices/order"],
    ["GET", "/api/devices/positions"],
    ["GET", "/api/conversations/default"],
    ["DELETE", "/api/conversations/default/x"],
    ["DELETE", "/api/chat"],
    ["DELETE", "/api/journal"],
    ["GET", "/api/journal/default"],
    ["GET", "/api/chat"],
    ["GET", "/api/app-token"],
    ["GET", "/api/admin/conversations"],
    ["POST", "/api/diagnostics"],
    ["GET", "/api/models"],
    ["GET", "/api/media/x"],
    ["POST", "/api/chat/../memory/x"],
    ["POST", "/api/ch%61t"],
    ["HEAD", "/api/health"],
  ])("refuse %s %s", (method, path) => {
    expect(haScopeAllows(method, path)).toBe(false);
  });

  it("la liste compte exactement dix routes", () => {
    expect(HA_SCOPE.size).toBe(10);
  });
});

describe("HaLink (empreinte, codes)", () => {
  let dir: string;
  let file: string;
  let t: number;
  let lines: string[];
  const make = () => new HaLink({ file, now: () => t, log: (l) => lines.push(l) });
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ha-link-"));
    file = join(dir, "ha-link.json");
    t = 1_800_000_000_000;
    lines = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("fabrique un code XXXX-XXXX de l'alphabet, valable 10 min", () => {
    const link = make();
    const { code, expire } = link.newCode("alice");
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    for (const c of code.replace("-", "")) expect(CODE_ALPHABET).toContain(c);
    expect(expire).toBe(t + 10 * 60_000);
  });

  it("code juste → un jeton de 64 hex ; seule l'empreinte est sur disque (600)", () => {
    const link = make();
    const { code } = link.newCode("alice");
    const r = link.pair(code);
    expect(r.status).toBe(200);
    const token = (r as { token: string }).token;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const text = readFileSync(file, "utf8");
    expect(text).not.toContain(token);
    expect(text).not.toContain(code);
    const saved = JSON.parse(text);
    expect(Object.keys(saved).sort()).toEqual(["empreinte", "lieA", "par"]);
    expect(saved.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.par).toBe("alice");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(link.check(token)).toBe(true);
    expect(link.check(FULL)).toBe(false);
    // Rien du code ni du jeton dans le journal.
    for (const l of lines) {
      expect(l).not.toContain(token);
      expect(l).not.toContain(code);
      expect(l).not.toContain(code.replace("-", ""));
    }
  });

  it("le code se tape sans tiret, en minuscules, avec des espaces", () => {
    const link = make();
    const { code } = link.newCode("alice");
    expect(link.pair(` ${code.replace("-", " ").toLowerCase()} `).status).toBe(200);
  });

  it("le jeton survit à un redémarrage (lu dans le fichier)", () => {
    const link = make();
    const token = (link.pair(link.newCode("alice").code) as { token: string }).token;
    const again = make();
    expect(again.check(token)).toBe(true);
    expect(again.status()).toMatchObject({ lie: true, lieA: t });
  });

  it("code faux → 403", () => {
    const link = make();
    link.newCode("alice");
    expect(link.pair("AAAA-AAAA").status).toBe(403);
    expect(link.pair(12345).status).toBe(403);
    expect(link.pair(undefined).status).toBe(403);
  });

  it("code expiré → 403", () => {
    const link = make();
    const { code } = link.newCode("alice");
    t += 10 * 60_000 + 1;
    expect(link.pair(code).status).toBe(403);
  });

  it("code réutilisé → 403 (usage unique)", () => {
    const link = make();
    const { code } = link.newCode("alice");
    expect(link.pair(code).status).toBe(200);
    expect(link.pair(code).status).toBe(403);
  });

  it("un seul code vivant : un nouveau code remplace l'ancien", () => {
    const link = make();
    const first = link.newCode("alice").code;
    const second = link.newCode("alice").code;
    if (first !== second) expect(link.pair(first).status).toBe(403);
    expect(link.pair(second).status).toBe(200);
  });

  it("5 erreurs invalident le code (même venues de plusieurs adresses)", () => {
    const link = make();
    const { code } = link.newCode("alice");
    for (let i = 0; i < 5; i++) expect(link.pair("ZZZZ-ZZZZ", `10.0.0.${i}`).status).toBe(403);
    expect(link.pair(code, "10.0.0.99").status).toBe(403);
  });

  it("5 essais d'une même adresse en 10 min → 429 pour elle seule ; les autres appairent", () => {
    const link = make();
    for (let i = 0; i < 4; i++) {
      link.newCode("alice");
      expect(link.pair("ZZZZ-ZZZZ", "10.0.0.66").status).toBe(403);
    }
    let { code } = link.newCode("alice");
    expect(link.pair("ZZZZ-ZZZZ", "10.0.0.66").status).toBe(403);
    // Le sixième, même avec le bon code : 429, le code reste valable pour les autres.
    expect(link.pair(code, "10.0.0.66").status).toBe(429);
    expect(link.pair(code, "10.0.0.7").status).toBe(200);
    // Dix minutes plus tard, l'adresse peut de nouveau essayer.
    t += 10 * 60_000 + 1;
    code = link.newCode("alice").code;
    expect(link.pair(code, "10.0.0.66").status).toBe(200);
  });

  it("100 essais en 10 min, toutes adresses → la porte se ferme 15 min, même avec le bon code", () => {
    const link = make();
    for (let i = 0; i < 100; i++) {
      if (i % 4 === 0) link.newCode("alice");
      expect(link.pair("ZZZZ-ZZZZ", `10.1.${Math.floor(i / 4)}.1`).status).toBe(403);
    }
    const { code } = link.newCode("alice");
    expect(link.pair(code, "10.9.9.9").status).toBe(429);
    t += 14 * 60_000;
    expect(link.pair(code, "10.9.9.9").status).toBe(429);
    t += 60_000 + 1;
    const fresh = link.newCode("alice").code;
    expect(link.pair(fresh, "10.9.9.9").status).toBe(200);
  });

  it("un second appairage invalide le premier jeton", () => {
    const link = make();
    const first = (link.pair(link.newCode("alice").code) as { token: string }).token;
    const second = (link.pair(link.newCode("alice").code) as { token: string }).token;
    expect(link.check(first)).toBe(false);
    expect(link.check(second)).toBe(true);
  });

  it("délier efface l'empreinte", () => {
    const link = make();
    const token = (link.pair(link.newCode("alice").code) as { token: string }).token;
    expect(link.unlink("alice")).toBe(true);
    expect(link.check(token)).toBe(false);
    expect(link.status()).toEqual({ lie: false });
    expect(existsSync(file)).toBe(false);
  });

  it("vuA : la dernière fois que Home Assistant s'est présenté", () => {
    const link = make();
    const token = (link.pair(link.newCode("alice").code) as { token: string }).token;
    t += 5000;
    link.check(token);
    expect(link.status()).toEqual({ lie: true, lieA: t - 5000, vuA: t });
  });

  it("un fichier illisible : Home Assistant n'est pas lié (rien n'est ouvert)", () => {
    writeFileSync(file, "{ pas du json");
    const link = make();
    expect(link.status()).toEqual({ lie: false });
    expect(link.check("0".repeat(64))).toBe(false);
    writeFileSync(file, JSON.stringify({ empreinte: "court", lieA: 1, par: "x" }));
    expect(make().status()).toEqual({ lie: false });
  });
});

describe("la porte de Home Assistant (montée avec l'authentification)", () => {
  let dir: string;
  let server: Server;
  let base: string;
  let link: HaLink;
  let owner: string | undefined;
  let seen: { path: string; body: unknown }[];
  let logs: string[];

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "ha-door-"));
    link = new HaLink({ file: join(dir, "ha-link.json"), log: (l) => logs.push(l) });
    owner = "alice";
    seen = [];
    logs = [];
    const app = express();
    app.use("/api", createAuthMiddleware(FULL, { haLink: link }));
    app.use("/api", express.json({ limit: "1mb" }));
    mountHaLink(app, {
      link,
      getSetting: (cle) => (cle === "proprietaire" ? owner : cle === "ha_personnes" ? { "ha-bob": "bob" } : undefined),
      log: (l) => logs.push(l),
    });
    // Les routes réelles sont dans routes.ts ; ici, des échos qui disent ce qui les a atteintes.
    const echo = (req: express.Request, res: express.Response) => {
      seen.push({ path: req.originalUrl, body: req.body });
      res.json({ ok: true, body: req.body });
    };
    app.get("/api/health", echo);
    app.post(["/api/chat", "/api/chat/stream", "/api/stt", "/api/tts", "/api/phrase", "/api/musique", "/api/security"], echo);
    app.get("/api/journal", echo);
    app.get("/api/memory/:u", echo);
    app.post("/api/memory/:u/merge", echo);
    app.delete("/api/memory/:u", echo);
    app.post("/api/devices/notify", echo);
    app.get("/api/devices/positions", echo);
    app.get("/api/conversations/:u", echo);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterEach(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const pairNow = async (): Promise<string> => {
    const { code } = link.newCode("alice");
    const r = await fetch(`${base}/api/ha/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    return ((await r.json()) as { token: string }).token;
  };
  const call = (method: string, path: string, token: string | undefined, body?: unknown) =>
    fetch(`${base}${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  it("POST /api/ha/pair sans jeton : code juste → 200, faux → 403", async () => {
    const r = await fetch(`${base}/api/ha/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "AAAA-AAAA" }) });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "code d'appairage refusé" });
    await pairNow();
  });

  it("GET /api/auth/check : « ha », « complet », 401 sans jeton valable", async () => {
    const token = await pairNow();
    expect(await (await call("GET", "/api/auth/check", token)).json()).toEqual({ porte: "ha" });
    expect(await (await call("GET", "/api/auth/check", FULL)).json()).toEqual({ porte: "complet" });
    expect((await call("GET", "/api/auth/check", undefined)).status).toBe(401);
    expect((await call("GET", "/api/auth/check", "0".repeat(64))).status).toBe(401);
  });

  it("un ancien jeton (après un nouvel appairage) → 401", async () => {
    const old = await pairNow();
    await pairNow();
    expect((await call("POST", "/api/chat", old, { message: "x" })).status).toBe(401);
  });

  it.each([
    ["GET", "/api/memory/default"],
    ["POST", "/api/memory/default/merge"],
    ["DELETE", "/api/memory/default"],
    ["POST", "/api/devices/notify"],
    ["GET", "/api/devices/positions"],
    ["GET", "/api/conversations/default"],
    ["DELETE", "/api/chat"],
  ])("jeton de HA sur %s %s → 403, rien d'exécuté", async (method, path) => {
    const token = await pairNow();
    const r = await call(method, path, token, method === "GET" ? undefined : { x: 1 });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "route non permise à Home Assistant" });
    expect(seen).toEqual([]);
    // Le jeton complet, lui, y passe.
    expect((await call(method, path, FULL, method === "GET" ? undefined : { x: 1 })).status).not.toBe(403);
  });

  it.each([
    ["GET", "/api/health"],
    ["POST", "/api/stt"],
    ["POST", "/api/tts"],
    ["POST", "/api/phrase"],
    ["POST", "/api/musique"],
    ["GET", "/api/journal?limit=5"],
    ["POST", "/api/security"],
  ])("jeton de HA sur %s %s → permis", async (method, path) => {
    const token = await pairNow();
    expect((await call(method, path, token, method === "GET" ? undefined : { a: 1 })).status).toBe(200);
  });

  it("mémoire unique : « default » et un inconnu → le propriétaire ; un utilisateur réglé → sa personne", async () => {
    const token = await pairNow();
    const body = async (userId: unknown) =>
      ((await (await call("POST", "/api/chat", token, { message: "bonjour", userId })).json()) as { body: { userId: string } }).body.userId;
    expect(await body("default")).toBe("alice");
    expect(await body(null)).toBe("alice");
    expect(await body("ha-inconnu")).toBe("alice");
    expect(await body("ha-bob")).toBe("bob");
    const stream = (await (await call("POST", "/api/chat/stream", token, { message: "x", userId: "ha-bob" })).json()) as { body: { userId: string } };
    expect(stream.body.userId).toBe("bob");
  });

  it("le jeton de HA n'atteint pas un fil, ni le modèle ni le mode Code", async () => {
    const token = await pairNow();
    const r = (await (await call("POST", "/api/chat", token, {
      message: "x", userId: "default", conversationId: "mado-thread:abc", codeMode: true, model: "big", reasoning: "high",
    })).json()) as { body: Record<string, unknown> };
    expect(r.body.conversationId).toBeNull();
    expect(r.body).not.toHaveProperty("codeMode");
    expect(r.body).not.toHaveProperty("model");
    expect(r.body).not.toHaveProperty("reasoning");
    // Une conversation d'Assist ordinaire passe, rangée sous la porte de HA et sa personne.
    const ok = (await (await call("POST", "/api/chat", token, { message: "x", conversationId: "01HXYZ" })).json()) as { body: Record<string, unknown> };
    expect(ok.body.conversationId).toBe("ha:alice:01HXYZ");
  });

  it("l'identifiant de conversation de HA ne désigne jamais celle d'une autre personne", async () => {
    const token = await pairNow();
    const conv = async (conversationId: unknown, userId = "ha-bob") =>
      ((await (await call("POST", "/api/chat", token, { message: "x", userId, conversationId })).json()) as { body: { conversationId: unknown } }).body.conversationId;
    // Ni l'Assist du propriétaire, ni la page d'Igor du propriétaire.
    expect(await conv("mado-user:alice")).toBe("ha:bob:mado-user_alice");
    expect(await conv("site-alice")).toBe("ha:bob:site-alice");
    // Déjà préfixé pour une autre personne : préfixé de nouveau, pour la bonne.
    expect(await conv("ha:alice:01HXYZ")).toBe("ha:bob:ha_alice_01HXYZ");
    // Borné et nettoyé.
    const long = (await conv("a/b c\n".repeat(40))) as string;
    expect(long).toMatch(/^ha:bob:[A-Za-z0-9_.-]{1,64}$/);
    // Sans identifiant : rien (une demande sans conversation reste « sans personne pour confirmer »).
    expect(await conv(null)).toBeNull();
    expect(await conv("")).toBeNull();
    // Autre chose qu'un texte : laissé tel quel, la validation de /api/chat le refusera.
    expect(await conv(42)).toBe(42);
  });

  it("le jeton complet garde son identifiant de conversation tel quel", async () => {
    const r = (await (await call("POST", "/api/chat", FULL, { message: "x", conversationId: "mado-user:alice" })).json()) as { body: { conversationId: string } };
    expect(r.body.conversationId).toBe("mado-user:alice");
  });

  it("le jeton complet garde son userId tel quel", async () => {
    const r = (await (await call("POST", "/api/chat", FULL, { message: "x", userId: "default" })).json()) as { body: { userId: string } };
    expect(r.body.userId).toBe("default");
  });

  it("propriétaire non réglé → 503 pour les demandes de HA", async () => {
    const token = await pairNow();
    owner = undefined;
    const r = await call("POST", "/api/chat", token, { message: "x", userId: "default" });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "propriétaire d'Igor non réglé" });
    expect(seen).toEqual([]);
  });

  it("aucun jeton ni code dans le journal", async () => {
    const { code } = link.newCode("alice");
    await fetch(`${base}/api/ha/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "ZZZZ-ZZZZ" }) });
    const r = await fetch(`${base}/api/ha/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const { token } = (await r.json()) as { token: string };
    await call("GET", "/api/memory/x", token);
    expect(logs.length).toBeGreaterThan(0);
    for (const l of logs) {
      expect(l).not.toContain(token);
      expect(l).not.toContain(code.replace("-", ""));
      expect(l).not.toContain(code);
    }
  });

  it("5 essais d'appairage depuis une adresse → 429", async () => {
    for (let i = 0; i < 5; i++) {
      await fetch(`${base}/api/ha/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "ZZZZ-ZZZZ" }) });
    }
    const { code } = link.newCode("alice");
    const r = await fetch(`${base}/api/ha/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    expect(r.status).toBe(429);
    // L'adresse vue est celle de la connexion, pas un X-Forwarded-For écrit par le client.
    const r2 = await fetch(`${base}/api/ha/pair`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.1" }, body: JSON.stringify({ code }) });
    expect(r2.status).toBe(429);
  });
});

describe("l'appairage avant les parseurs de /api (son corps borné à 1 ko)", () => {
  let server: Server;
  let port: number;
  let dir: string;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "ha-pair-"));
    const link = new HaLink({ file: join(dir, "ha-link.json"), log: () => {} });
    // L'ordre d'index.ts : l'authentification, l'appairage, puis les parseurs de /api, puis le reste de la porte.
    const app = express();
    app.use("/api", createAuthMiddleware(FULL, { haLink: link }));
    mountHaPair(app, link);
    app.use("/api/chat", express.json({ limit: "80mb" }));
    app.use("/api", express.json({ limit: "1mb" }));
    mountHaLink(app, { link, getSetting: () => "alice", sansAppairage: true });
    server = app.listen(0);
    port = (server.address() as { port: number }).port;
  });
  afterEach(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("un corps annoncé de 900 Ko → 413 sans attendre qu'il soit envoyé", async () => {
    const { request } = await import("node:http");
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, method: "POST", path: "/api/ha/pair", headers: { "content-type": "application/json", "content-length": String(900 * 1024) } }, (res) => {
        resolve(res.statusCode ?? 0);
        res.resume();
        req.destroy();
      });
      req.on("error", (e) => (String(e).includes("ECONNRESET") || String(e).includes("socket hang up") ? undefined : reject(e)));
      // Seulement 1 ko est envoyé : si le serveur attendait les 900 Ko, il ne répondrait jamais.
      req.write("{" + " ".repeat(1023));
      setTimeout(() => reject(new Error("le serveur attend le corps entier")), 3000).unref();
    });
    expect(status).toBe(413);
  });

  it("index.ts monte l'appairage avant les parseurs de /api", () => {
    const index = readFileSync(new URL("../index.ts", import.meta.url), "utf8");
    const pair = index.indexOf("mountHaPair(app");
    expect(pair).toBeGreaterThan(0);
    expect(pair).toBeLessThan(index.indexOf('app.use("/api/chat", express.json('));
    expect(pair).toBeLessThan(index.indexOf('app.use("/api", express.json('));
    expect(index).toMatch(/mountHaLink\(app, \{[^}]*sansAppairage: true/);
  });
});
