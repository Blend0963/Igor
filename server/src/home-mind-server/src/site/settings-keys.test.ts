import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import http, { type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseRoles } from "./roles.js";
import { createSiteRouter } from "./router.js";
import { GeoRelay } from "./geo-relay.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";

const SECRET = "s".repeat(20) + "-secret-du-banc-0123456789";
const VALUE = "VALEUR-TRES-SECRETE-0123456789";
const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"], pages: ["commandes", "appareils"] },
  { name: "invite", groups: ["invites"], pages: ["commandes"] },
  { name: "telephone", device: true, admin: true, phone: "tout", geo: "tout", read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
  { name: "autoradio", device: true, geo: "carte", read: ["sensor.*"] },
  { name: "mur", device: true, geo: "tout", read: ["*"] },
] });

interface Seen { method: string; url: string; headers: IncomingMessage["headers"]; body: string }

/** igor-geo for the keys: the closed list, set or not, and its refusals; it notes what it was asked. */
async function fakeGeo(): Promise<{ origin: string; seen: Seen[]; close(): void }> {
  const seen: Seen[] = [];
  const set: Record<string, boolean> = { traffic_key: true };
  const names = ["mapbox_public_token", "mapbox_token", "traffic_key", "here_key", "foursquare_key", "tavily_key", "prim_key", "sncf_key", "nextcloud_url", "nextcloud_user", "nextcloud_password", "nextcloud_photos"];
  const server: Server = http.createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => {
      const body = Buffer.concat(parts).toString("utf8");
      seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      const answer = (status: number, o: unknown) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      if (req.headers["x-igor-geo-key"] !== SECRET || req.headers["x-igor-geo-level"] !== "site" || req.url !== "/geo/internal/keys") return answer(403, {});
      if (req.method === "GET") return answer(200, { ok: true, keys: names.map((n) => ({ name: n, label: `Libellé ${n}`, group: "Carte", set: !!set[n], extra: "jamais rendu" })) });
      const b = JSON.parse(body) as { name: string; value: string | null };
      if (b.name === "mapbox_public_token" && b.value && !b.value.startsWith("pk.")) return answer(400, { ok: false, error: "le jeton public Mapbox commence par « pk. »" });
      set[b.name] = !!b.value;
      return answer(200, { ok: true, name: b.name, set: !!b.value });
    });
  });
  server.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close: () => server.close() };
}

type Told = { domain: string; service: string; data: Record<string, unknown> };

describe("Réglages d'Igor, the keys, from the browser", () => {
  let server: Server, base = "", geo: Awaited<ReturnType<typeof fakeGeo>>;
  let offServer: Server, offBase = "";
  const lines: string[] = [];
  const told: Told[] = [];
  const owner = { "remote-user": "corentin", "remote-groups": "admins" };
  const guest = { "remote-user": "zoe", "remote-groups": "invites" };
  const ask = (b: string, method: string, path: string, headers: Record<string, string>, body?: unknown, site = true) =>
    fetch(b + path, { method, headers: { ...headers, ...(site ? { "x-igor-site": "1" } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  const call = (method: string, path: string, headers: Record<string, string>, body?: unknown, site = true) => ask(base, method, path, headers, body, site);

  beforeAll(async () => {
    geo = await fakeGeo();
    const ha = { states: async () => [], call: async (domain: string, service: string, _e: string[], data: Record<string, unknown>) => { told.push({ domain, service, data }); return {}; } };
    const app = express();
    app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], log: (l) => lines.push(l), ha: ha as never, geo: new GeoRelay({ url: geo.origin, secret: SECRET }, { log: () => {} }) }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/site/api`;
    const off = express();
    off.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], log: () => {}, ha: ha as never, geo: new GeoRelay(undefined) }));
    offServer = off.listen(0, "127.0.0.1");
    await new Promise((r) => offServer.once("listening", r));
    offBase = `http://127.0.0.1:${(offServer.address() as AddressInfo).port}/site/api`;
  });
  afterAll(() => { server.close(); offServer.close(); geo.close(); });

  it("is closed to the unsigned and to a role without the devices' page", async () => {
    expect((await call("GET", "/reglages/cles", {})).status).toBe(401);
    const r = await call("GET", "/reglages/cles", guest);
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ ok: false, error: "not allowed" });
    expect((await call("PUT", "/reglages/cles/traffic_key", guest, { value: VALUE })).status).toBe(403);
    expect((await call("DELETE", "/reglages/cles/traffic_key", guest)).status).toBe(403);
    expect(geo.seen).toHaveLength(0);
  });

  it("lists the keys, set or not, field by field, at the level « site »", async () => {
    const r = await call("GET", "/reglages/cles", owner, undefined, false);
    expect(r.status).toBe(200);
    const b = (await r.json()) as { ok: boolean; keys: Array<Record<string, unknown>> };
    expect(b.ok).toBe(true);
    expect(b.keys).toHaveLength(11);
    expect(b.keys.find((k) => k.name === "traffic_key")).toEqual({ name: "traffic_key", label: "Libellé traffic_key", group: "Carte", set: true });
    expect(JSON.stringify(b)).not.toContain("jamais rendu");
    const seen = geo.seen.at(-1)!;
    expect(seen.headers["x-igor-geo-level"]).toBe("site");
    expect(seen.headers["x-igor-geo-who"]).toBe("user:corentin|proprietaire");
  });

  it("writes only from a page of the site (X-Igor-Site)", async () => {
    expect((await call("PUT", "/reglages/cles/here_key", owner, { value: VALUE }, false)).status).toBe(400);
    expect((await call("DELETE", "/reglages/cles/here_key", owner, undefined, false)).status).toBe(400);
  });

  it("replaces and clears; notes who and from where, never the value; tells Home Assistant", async () => {
    lines.length = 0; told.length = 0;
    let r = await call("PUT", "/reglages/cles/traffic_key", owner, { value: VALUE });
    expect(r.status).toBe(200);
    let text = await r.text();
    expect(JSON.parse(text)).toEqual({ ok: true, name: "traffic_key", set: true });
    expect(JSON.parse(geo.seen.at(-1)!.body)).toEqual({ name: "traffic_key", value: VALUE });
    r = await call("DELETE", "/reglages/cles/traffic_key", owner);
    text += await r.text();
    expect(JSON.parse(text.slice(text.lastIndexOf("{")))).toEqual({ ok: true, name: "traffic_key", set: false });
    expect(JSON.parse(geo.seen.at(-1)!.body)).toEqual({ name: "traffic_key", value: null });
    expect(lines).toContain("[site] clé TomTom remplacée par corentin depuis le site");
    expect(lines).toContain("[site] clé TomTom effacée par corentin depuis le site");
    await new Promise((res) => setTimeout(res, 20));
    expect(told).toHaveLength(2);
    expect(told[0]).toMatchObject({ domain: "persistent_notification", service: "create", data: { title: "Igor · réglages", message: "La clé TomTom a été remplacée par corentin depuis le site." } });
    for (const s of [text, ...lines, JSON.stringify(told)]) {
      expect(s).not.toContain(VALUE);
      expect(s).not.toContain(String(VALUE.length));
    }
  });

  it("checks the request: closed list, a value, small bodies; igor-geo's refusals said as they are", async () => {
    expect((await call("PUT", "/reglages/cles/shared_secret", owner, { value: VALUE })).status).toBe(404);
    expect((await call("PUT", "/reglages/cles/__proto__", owner, { value: VALUE })).status).toBe(404);
    expect((await call("PUT", "/reglages/cles/here_key", owner, { value: "  " })).status).toBe(400);
    expect((await call("PUT", "/reglages/cles/here_key", owner, { value: 12 })).status).toBe(400);
    expect((await call("PUT", "/reglages/cles/here_key", owner, { value: "x".repeat(513) })).status).toBe(400);
    const big = await call("PUT", "/reglages/cles/here_key", owner, JSON.stringify({ value: "x".repeat(3000) }));
    expect(big.status).toBe(413);
    expect(await big.text()).not.toContain("xxxx");
    const bad = await call("PUT", "/reglages/cles/mapbox_public_token", owner, { value: "sk.not-public-0123" });
    expect(bad.status).toBe(400);
    const said = (await bad.json()) as { ok: boolean; error: string };
    expect(said.ok).toBe(false);
    expect(said.error).toContain("pk.");
    expect(lines.join("\n")).not.toContain("sk.not-public");
  });

  it("no longer lists nor writes the Tavily key (retired)", async () => {
    const r = await call("GET", "/reglages/cles", owner, undefined, false);
    const b = (await r.json()) as { keys: Array<{ name: string }> };
    expect(b.keys.map((k) => k.name)).not.toContain("tavily_key");
    const before = geo.seen.length;
    expect((await call("PUT", "/reglages/cles/tavily_key", owner, { value: VALUE })).status).toBe(404);
    expect(geo.seen).toHaveLength(before);
  });

  it("answers « carte indisponible » without igor-geo", async () => {
    const r = await ask(offBase, "GET", "/reglages/cles", owner);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, error: "carte indisponible" });
  });
});

describe("Réglages d'Igor, the keys, from the application", () => {
  let b: Bench, geo: Awaited<ReturnType<typeof fakeGeo>>;
  const lines: string[] = [];
  const told: Told[] = [];
  let phone: Send, tablet: Send, car: Send, wall: Send;

  beforeAll(async () => {
    geo = await fakeGeo();
    const ha = { states: async () => [], call: async (domain: string, service: string, _e: string[], data: Record<string, unknown>) => { told.push({ domain, service, data }); return {}; } };
    b = await bench(ROLES, { geo: new GeoRelay({ url: geo.origin, secret: SECRET }, { log: () => {} }), ha: ha as never, log: (l) => lines.push(l) });
    phone = await b.device("telephone", "Téléphone");
    tablet = await b.device("tablette", "Tablette");
    car = await b.device("autoradio", "Autoradio");
    wall = await b.device("mur", "Mur");
  });
  afterAll(() => { b.close(); geo.close(); });

  it("is refused to every device role without admin: tablet, head unit, wall", async () => {
    for (const send of [tablet, car, wall]) {
      expect((await send("GET", "/reglages/cles")).status).toBe(403);
      expect((await send("POST", "/reglages/cles", { name: "traffic_key", value: VALUE })).status).toBe(403);
    }
    expect(geo.seen).toHaveLength(0);
  });

  it("lets the administrator's phone read and change, noted « depuis le téléphone », never the value", async () => {
    lines.length = 0; told.length = 0;
    let r = await phone("GET", "/reglages/cles");
    expect(r.status).toBe(200);
    expect(((await r.json()) as { keys: unknown[] }).keys).toHaveLength(11);
    expect(geo.seen.at(-1)!.headers["x-igor-geo-who"]).toBe(`device:${phone.id}|telephone`);
    r = await phone("POST", "/reglages/cles", { name: "here_key", value: VALUE });
    let text = await r.text();
    expect(r.status).toBe(200);
    expect(JSON.parse(text)).toEqual({ ok: true, name: "here_key", set: true });
    r = await phone("POST", "/reglages/cles", { name: "here_key", value: "" });
    const cleared = await r.text();
    text += cleared;
    expect(JSON.parse(cleared)).toEqual({ ok: true, name: "here_key", set: false });
    expect(JSON.parse(geo.seen.at(-1)!.body)).toEqual({ name: "here_key", value: null });
    expect(lines).toContain(`[app] ${phone.id}: clé HERE remplacée par « Téléphone » (proprietaire) depuis le téléphone`);
    expect(lines).toContain(`[app] ${phone.id}: clé HERE effacée par « Téléphone » (proprietaire) depuis le téléphone`);
    await new Promise((res) => setTimeout(res, 20));
    expect(told.map((t) => t.data.message)).toContain("La clé HERE a été remplacée par « Téléphone » (proprietaire) depuis le téléphone.");
    for (const s of [text, ...lines, JSON.stringify(told)]) expect(s).not.toContain(VALUE);
  });

  it("checks the request and keeps bodies small", async () => {
    expect((await phone("POST", "/reglages/cles", { name: "shared_secret", value: VALUE })).status).toBe(404);
    expect((await phone("POST", "/reglages/cles", { name: "here_key", value: 3 })).status).toBe(400);
    expect((await phone("POST", "/reglages/cles", { name: "here_key" })).status).toBe(400);
    expect((await phone("POST", "/reglages/cles", { name: "here_key", value: "x".repeat(3000) })).status).toBe(413);
    // The site's own path to igor-geo is never reached through the map's door.
    expect((await phone("GET", "/geo/internal/keys")).status).toBe(404);
  });
});
