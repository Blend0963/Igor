import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import http, { type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseRoles } from "./roles.js";
import { createSiteRouter } from "./router.js";
import { GeoRelay } from "./geo-relay.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { lireEtatOverpass } from "./overpass-etat.js";

const SECRET = "s".repeat(20) + "-secret-du-banc-0123456789";
const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"], pages: ["commandes", "appareils"] },
  { name: "invite", groups: ["invites"], pages: ["commandes"] },
  { name: "telephone", device: true, admin: true, phone: "tout", geo: "tout", read: ["*"] },
  { name: "autoradio", device: true, geo: "carte", read: ["sensor.*"] },
] });

const ETAT = {
  ok: true, repond: true, ms: 412, donnees_du: "2026-12-21T07:45:00Z",
  part_maison: { maison: 97, miroir: 2, tomtom: 1 },
  pays: ["france", "<b>x</b>"], disque: { utilise_go: 61.5, libre_go: 80, total_go: 147, extra: 3 },
  construction: null, adresse: "http://10.0.0.1/api/interpreter",
};

async function fakeGeo(): Promise<{ origin: string; seen: { url: string; headers: IncomingMessage["headers"] }[]; close(): void }> {
  const seen: { url: string; headers: IncomingMessage["headers"] }[] = [];
  const server: Server = http.createServer((req, res) => {
    seen.push({ url: req.url!, headers: req.headers });
    const ok = req.headers["x-igor-geo-key"] === SECRET && req.headers["x-igor-geo-level"] === "site" && req.url === "/geo/overpass/etat" && req.method === "GET";
    res.writeHead(ok ? 200 : 403, { "Content-Type": "application/json" });
    res.end(JSON.stringify(ok ? ETAT : {}));
  });
  server.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close: () => server.close() };
}

describe("lireEtatOverpass", () => {
  it("keeps only the known fields, cleaned", () => {
    const e = lireEtatOverpass(ETAT)!;
    expect(e).toEqual({
      ok: true, repond: true, ms: 412, donnees_du: "2026-12-21T07:45:00Z",
      part_maison: { maison: 97, miroir: 2, tomtom: 1 },
      pays: ["france", "bxb"], disque: { utilise_go: 61.5, libre_go: 80, total_go: 147 }, construction: null,
    });
    expect(JSON.stringify(e)).not.toContain("10.0.0.1");
  });

  it("turns anything odd into null, and refuses an answer without ok", () => {
    expect(lireEtatOverpass({ ok: false })).toBeNull();
    expect(lireEtatOverpass("x")).toBeNull();
    const e = lireEtatOverpass({ ok: true, repond: "oui", ms: -1, donnees_du: "<script>", part_maison: { maison: 1 }, pays: "france", disque: { utilise_go: Infinity }, construction: { depuis: "demain" } })!;
    expect(e).toEqual({ ok: true, repond: null, ms: null, donnees_du: null, part_maison: null, pays: null, disque: null, construction: null });
    expect(lireEtatOverpass({ ok: true, construction: { depuis: "2026-12-21T07:45" } })!.construction).toEqual({ depuis: "2026-12-21T07:45" });
  });
});

describe("« Overpass de la maison », from the browser", () => {
  let server: Server, base = "", geo: Awaited<ReturnType<typeof fakeGeo>>;
  beforeAll(async () => {
    geo = await fakeGeo();
    const app = express();
    app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], log: () => {}, ha: { states: async () => [], call: async () => ({}) } as never, geo: new GeoRelay({ url: geo.origin, secret: SECRET }, { log: () => {} }) }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/site/api`;
  });
  afterAll(() => { server.close(); geo.close(); });

  it("answers the owner (devices' page), refuses a guest", async () => {
    let r = await fetch(`${base}/reglages/overpass`, { headers: { "remote-user": "zoe", "remote-groups": "invites" } });
    expect(r.status).toBe(403);
    expect(geo.seen).toHaveLength(0);
    r = await fetch(`${base}/reglages/overpass`, { headers: { "remote-user": "camille", "remote-groups": "admins" } });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { pays: string[] }).pays).toEqual(["france", "bxb"]);
    expect(geo.seen.at(-1)!.headers["x-igor-geo-who"]).toBe("user:camille|proprietaire");
  });
});

describe("« Overpass de la maison », from the application", () => {
  let b: Bench, geo: Awaited<ReturnType<typeof fakeGeo>>, off: Bench;
  let phone: Send, car: Send, phoneOff: Send;
  beforeAll(async () => {
    geo = await fakeGeo();
    b = await bench(ROLES, { geo: new GeoRelay({ url: geo.origin, secret: SECRET }, { log: () => {} }), log: () => {} });
    phone = await b.device("telephone", "Téléphone");
    car = await b.device("autoradio", "Autoradio");
    off = await bench(ROLES, { geo: new GeoRelay(undefined), log: () => {} });
    phoneOff = await off.device("telephone", "Téléphone");
  });
  afterAll(() => { b.close(); off.close(); geo.close(); });

  it("answers an admin phone only, at the level « site »", async () => {
    expect((await car("GET", "/reglages/overpass")).status).toBe(403);
    const r = await phone("GET", "/reglages/overpass");
    expect(r.status).toBe(200);
    const e = (await r.json()) as { repond: boolean; part_maison: unknown };
    expect(e.repond).toBe(true);
    expect(e.part_maison).toEqual({ maison: 97, miroir: 2, tomtom: 1 });
    expect(geo.seen.at(-1)!.headers["x-igor-geo-who"]).toBe(`device:${phone.id}|telephone`);
  });

  it("says « carte indisponible » without igor-geo", async () => {
    const r = await phoneOff("GET", "/reglages/overpass");
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, error: "carte indisponible" });
  });
});
