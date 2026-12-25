import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import http, { type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseRoles } from "./roles.js";
import { createGeoSiteRouter, encodeOwner, GeoRelay, geoConfigFromEnv, geoPath } from "./geo-relay.js";
import { bench, type Bench } from "./app-test-kit.js";

const SECRET = "s".repeat(20) + "-secret-du-banc-0123456789";
const ROLES = parseRoles({ roles: [
  { name: "invite", groups: ["invites"] },
  { name: "carte", groups: ["carte"], geo: "carte" },
  { name: "famille", groups: ["famille"], geo: "tout" },
  { name: "voiture", device: true, sendPosition: true, geo: "carte" },
  { name: "tablette", device: true },
  { name: "mur", device: true, geo: "tout" },
  { name: "telephone", device: true, admin: true, phone: "tout", geo: "tout", read: ["*"] },
] });
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Seen { method: string; url: string; headers: IncomingMessage["headers"]; body: string }

/** A stand-in for igor-geo: it notes what it was asked and answers by path. */
async function fakeGeo(): Promise<{ origin: string; seen: Seen[]; close(): void }> {
  const seen: Seen[] = [];
  const server: Server = http.createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", async () => {
      const body = Buffer.concat(parts).toString("utf8");
      seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      const path = req.url!.split("?")[0];
      if (path.endsWith("/slow")) await wait(250);
      if (path.startsWith("/geo/tiles/")) {
        res.writeHead(req.headers.range ? 206 : 200, {
          "Content-Type": "application/x-protobuf", "Content-Range": "bytes 0-3/10", "Accept-Ranges": "bytes", ETag: '"t1"',
          "Cache-Control": "public, max-age=60", "Content-Length": "4", "Set-Cookie": "geo=1", "X-Secret-Interne": "non",
        });
        res.end("TILE");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "geo=1" });
      res.end(JSON.stringify({ ok: true, path, body: body ? JSON.parse(body) : null }));
    });
  });
  server.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close: () => server.close() };
}

/** A raw request (fetch would tidy « .. » away before sending it). */
function raw(origin: string, method: string, path: string, headers: Record<string, string>, body?: string | Buffer): Promise<{ status: number; headers: IncomingMessage["headers"]; body: string }> {
  const u = new URL(origin);
  return new Promise((resolve, reject) => {
    const r = http.request({ host: u.hostname, port: u.port, method, path, headers: { ...headers, ...(body !== undefined ? { "content-length": String(Buffer.byteLength(body)) } : {}) } }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts).toString("utf8") }));
    });
    r.on("error", reject);
    if (body !== undefined) r.write(body);
    r.end();
  });
}

describe("a role's map", () => {
  it("is « none » unless written, « carte » or « tout », never « site »", () => {
    expect(ROLES.find((r) => r.name === "invite")!.geo).toBe("none");
    expect(ROLES.find((r) => r.name === "tablette")!.geo).toBe("none");
    expect(ROLES.find((r) => r.name === "famille")!.geo).toBe("tout");
    expect(() => parseRoles({ roles: [{ name: "x", groups: ["g"], geo: "site" }] })).toThrow();
    expect(() => parseRoles({ roles: [{ name: "x", groups: ["g"], geo: true }] })).toThrow();
  });
});

describe("igor-geo's configuration", () => {
  it("needs an address and a secret of 32 characters at least", () => {
    expect(geoConfigFromEnv({}).config).toBeUndefined();
    expect(geoConfigFromEnv({ IGOR_GEO_URL: "http://igor-geo:8770", IGOR_GEO_SECRET: "court" }).config).toBeUndefined();
    expect(geoConfigFromEnv({ IGOR_GEO_URL: "ftp://igor-geo", IGOR_GEO_SECRET: SECRET }).config).toBeUndefined();
    expect(geoConfigFromEnv({ IGOR_GEO_URL: "http://igor-geo:8770/", IGOR_GEO_SECRET: SECRET }).config).toEqual({ url: "http://igor-geo:8770", secret: SECRET });
    // The reason given never shows the secret.
    expect(geoConfigFromEnv({ IGOR_GEO_URL: "http://igor-geo:8770", IGOR_GEO_SECRET: "court-mais-secret" }).problem).not.toContain("court-mais-secret");
  });
});

describe("igor-geo's paths", () => {
  it("lets plain paths through, with digits, dots and their query", () => {
    expect(geoPath("/site/geo/tiles/12/2048/1365.pbf?t=1&b=2", "/site/geo/")).toEqual({ path: "/geo/tiles/12/2048/1365.pbf", query: "t=1&b=2" });
    expect(geoPath("/site/geo/spare/fonts/Noto%20Sans%20Regular/0-255.pbf", "/site/geo/")?.path).toBe("/geo/spare/fonts/Noto%20Sans%20Regular/0-255.pbf");
    expect(geoPath("/site/geo/call/car_map_status", "/site/geo/")?.path).toBe("/geo/call/car_map_status");
  });
  it("refuses what aims elsewhere", () => {
    for (const p of [
      "/site/geo/", "/site/geo/../api/x", "/site/geo/a/../b", "/site/geo/a//b", "/site/geo/a/", "/site/geo/a%2fb", "/site/geo/a%2Fb", "/site/geo/a%5cb",
      "/site/geo/%2e%2e/x", "/site/geo/{z}/1", "/site/geo/%7Bz%7D/1", "/site/geo/a%00b", "/site/geo/a%zz", "/site/geo/a b", "/site/geo/a?x=1 2",
      "/site/geo/internal/position", "/site/geo/%69nternal/position", "/site/geo/INTERNAL/position", "/site/geo/a%2Eb", "/site/geox/a", "/site/api/geo/a",
    ]) expect(geoPath(p, "/site/geo/"), p).toBeUndefined();
  });
});

describe("the browser's door to igor-geo (/site/geo)", () => {
  let geo: Awaited<ReturnType<typeof fakeGeo>>;
  let site: Server;
  let origin = "";
  const logs: string[] = [];
  const who = (groups: string) => ({ "remote-user": "zoe", "remote-groups": groups });
  beforeAll(async () => {
    geo = await fakeGeo();
    const relay = new GeoRelay({ url: geo.origin, secret: SECRET }, { timeoutMs: 120, callTimeoutMs: 600, log: (l) => logs.push(l) });
    const app = express();
    app.use("/site/geo", createGeoSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], relay, log: (l) => logs.push(l) }));
    const off = new GeoRelay(undefined, { log: (l) => logs.push(l) });
    app.use("/site/geo-off", createGeoSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], relay: off, prefix: "/site/geo-off/", log: (l) => logs.push(l) }));
    site = app.listen(0, "127.0.0.1");
    await new Promise((r) => site.once("listening", r));
    origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    geo.close();
    site.close();
    // Whatever happened, the secret was never written in the journal.
    expect(logs.join("\n")).not.toContain(SECRET);
  });

  it("refuses who is not signed in, and a role without the map", async () => {
    const before = geo.seen.length;
    expect((await raw(origin, "GET", "/site/geo/health", {})).status).toBe(401);
    const r = await raw(origin, "GET", "/site/geo/health", who("invites"));
    expect(r.status).toBe(403);
    expect(JSON.parse(r.body).error).toMatch(/carte/);
    expect(geo.seen.length).toBe(before);
  });

  it("passes the request with the role's level, the useful headers only, and Range", async () => {
    const r = await raw(origin, "GET", "/site/geo/tiles/12/2048/1365.pbf?t=1", {
      ...who("carte"), range: "bytes=0-3", "if-none-match": '"t0"', accept: "application/x-protobuf",
      cookie: "authelia_session=xyz", authorization: "Bearer abc", "x-forwarded-for": "203.0.113.9", "x-forwarded-host": "ailleurs",
      "x-igor-geo-level": "site", "x-igor-geo-key": "faux", "x-igor-geo-who": "user:admin|admin", "x-igor-geo-owner": "admin", "x-igor-geo-base": "/ailleurs/", "x-autre": "non",
    });
    expect(r.status).toBe(206);
    expect(r.body).toBe("TILE");
    expect(r.headers["content-range"]).toBe("bytes 0-3/10");
    expect(r.headers["accept-ranges"]).toBe("bytes");
    expect(r.headers.etag).toBe('"t1"');
    expect(r.headers["cache-control"]).toBe("public, max-age=60");
    expect(r.headers["content-type"]).toBe("application/x-protobuf");
    expect(r.headers["set-cookie"]).toBeUndefined();
    expect(r.headers["x-secret-interne"]).toBeUndefined();
    const s = geo.seen.at(-1)!;
    expect(s.method).toBe("GET");
    expect(s.url).toBe("/geo/tiles/12/2048/1365.pbf?t=1");
    expect(s.headers["x-igor-geo-key"]).toBe(SECRET);
    expect(s.headers["x-igor-geo-level"]).toBe("carte");
    expect(s.headers["x-igor-geo-who"]).toBe("user:zoe|carte");
    expect(s.headers["x-igor-geo-owner"]).toBe(b64("zoe"));
    expect(s.headers["x-igor-geo-base"]).toBe("/site/geo/");
    expect(s.headers.range).toBe("bytes=0-3");
    expect(s.headers["if-none-match"]).toBe('"t0"');
    expect(s.headers.accept).toBe("application/x-protobuf");
    for (const h of ["cookie", "authorization", "x-forwarded-for", "x-forwarded-host", "x-autre", "remote-user", "remote-groups"]) expect(s.headers[h], h).toBeUndefined();
  });

  it("gives igor-geo the site's full address when its public name is known (styles need it)", async () => {
    const relay = new GeoRelay({ url: geo.origin, secret: SECRET }, { publicHost: "carte.exemple.org", log: () => {} });
    const app = express();
    app.use("/site/geo", createGeoSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], relay, log: () => {} }));
    const pub = app.listen(0, "127.0.0.1");
    await new Promise((r) => pub.once("listening", r));
    try {
      const r = await raw(`http://127.0.0.1:${(pub.address() as AddressInfo).port}`, "GET", "/site/geo/health", who("carte"));
      expect(r.status).toBe(200);
      expect(geo.seen.at(-1)!.headers["x-igor-geo-base"]).toBe("https://carte.exemple.org/site/geo/");
    } finally {
      pub.close();
    }
  });

  it("gives the « tout » level to a role that has it", async () => {
    expect((await raw(origin, "GET", "/site/geo/trips", who("famille"))).status).toBe(200);
    expect(geo.seen.at(-1)!.headers["x-igor-geo-level"]).toBe("tout");
  });

  it("refuses a trapped path without asking igor-geo", async () => {
    const before = geo.seen.length;
    for (const p of ["/site/geo/../api/states", "/site/geo/a%2fb", "/site/geo/a//b", "/site/geo/%7Bz%7D/1", "/site/geo/internal/position"]) {
      expect((await raw(origin, "GET", p, who("famille"))).status, p).toBe(404);
    }
    expect(geo.seen.length).toBe(before);
  });

  it("passes a service's body, only with the site's own header", async () => {
    const body = JSON.stringify({ q: "boulangerie" });
    const json = { ...who("carte"), "content-type": "application/json" };
    expect((await raw(origin, "POST", "/site/geo/call/places_search", json, body)).status).toBe(400);
    const r = await raw(origin, "POST", "/site/geo/call/places_search", { ...json, "x-igor-site": "1" }, body);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toMatchObject({ path: "/geo/call/places_search", body: { q: "boulangerie" } });
    expect(geo.seen.at(-1)!.headers["content-type"]).toBe("application/json");
  });

  it("relays the deletion of one's own map theme, only with the site's own header, under one's own name", async () => {
    // igor-geo keeps each person's themes apart (the owner) and refuses Igor's own (« depart:… », 403):
    // the site only checks who asks, as for every other route of the map.
    const before = geo.seen.length;
    expect((await raw(origin, "DELETE", "/site/geo/themes/0123456789ab", {})).status).toBe(401);
    expect((await raw(origin, "DELETE", "/site/geo/themes/0123456789ab", who("invites"))).status).toBe(403);
    expect((await raw(origin, "DELETE", "/site/geo/themes/0123456789ab", who("famille"))).status).toBe(400);
    expect(geo.seen.length).toBe(before);
    const r = await raw(origin, "DELETE", "/site/geo/themes/0123456789ab", { ...who("famille"), "x-igor-site": "1" });
    expect(r.status).toBe(200);
    const s = geo.seen.at(-1)!;
    expect(s.method).toBe("DELETE");
    expect(s.url).toBe("/geo/themes/0123456789ab");
    expect(s.headers["x-igor-geo-level"]).toBe("tout");
    expect(s.headers["x-igor-geo-owner"]).toBe(b64("zoe"));
  });

  it("refuses a body over 2 MB", async () => {
    const r = await raw(origin, "POST", "/site/geo/call/x", { ...who("carte"), "x-igor-site": "1", "content-type": "application/json" }, Buffer.alloc(2 * 1024 * 1024 + 10, 32));
    expect(r.status).toBe(413);
  });

  it("answers 502 in French when igor-geo is too slow; a service has longer", async () => {
    const r = await raw(origin, "GET", "/site/geo/slow", who("carte"));
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body).error).toMatch(/carte/);
    expect((await raw(origin, "POST", "/site/geo/call/slow", { ...who("carte"), "x-igor-site": "1" }, "{}")).status).toBe(200);
    // Les Sorties lisent Overpass (relations avec leur géométrie) : plus de 20 s n'est pas rare (retour du 20 décembre).
    expect((await raw(origin, "GET", "/site/geo/sorties/slow", who("carte"))).status).toBe(200);
    expect((await raw(origin, "GET", "/site/geo/sortie/osm-r1/slow", who("carte"))).status).toBe(200);
    expect((await raw(origin, "GET", "/site/geo/boucles/slow", who("carte"))).status).toBe(200); // BRouter dessine
  });

  it("answers 503 « carte indisponible » without its secret", async () => {
    const r = await raw(origin, "GET", "/site/geo-off/health", who("carte"));
    expect(r.status).toBe(503);
    expect(JSON.parse(r.body).error).toBe("carte indisponible");
  });

  it("answers 502 when igor-geo is not there", async () => {
    const app = express();
    const relay = new GeoRelay({ url: "http://127.0.0.1:1", secret: SECRET }, { log: (l) => logs.push(l) });
    app.use("/site/geo", createGeoSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], relay, log: () => {} }));
    const s = app.listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    const r = await raw(`http://127.0.0.1:${(s.address() as AddressInfo).port}`, "GET", "/site/geo/health", who("carte"));
    s.close();
    expect(r.status).toBe(502);
    expect(JSON.parse(r.body).error).toMatch(/carte/);
  });
});

describe("the devices' door to igor-geo (/site/app/geo)", () => {
  let geo: Awaited<ReturnType<typeof fakeGeo>>;
  let b: Bench;
  let down: Bench;
  beforeAll(async () => {
    geo = await fakeGeo();
    b = await bench(ROLES, { geo: new GeoRelay({ url: geo.origin, secret: SECRET }, { log: () => {} }) });
    down = await bench(ROLES, { geo: new GeoRelay({ url: "http://127.0.0.1:1", secret: SECRET }, { log: () => {} }) });
  });
  afterAll(() => {
    geo.close();
    b.close();
    down.close();
  });

  it("passes a signed request with the device's role level", async () => {
    const car = await b.device("voiture");
    const r = await car("GET", "/geo/tiles/12/2048/1365.pbf?t=2");
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("TILE");
    const s = geo.seen.at(-1)!;
    expect(s.url).toBe("/geo/tiles/12/2048/1365.pbf?t=2");
    expect(s.headers["x-igor-geo-level"]).toBe("carte");
    expect(s.headers["x-igor-geo-who"]).toBe(`device:${car.id}|voiture`);
    // A head unit is not its owner: no owner sent, igor-geo keeps the device's own places.
    expect(s.headers["x-igor-geo-owner"]).toBeUndefined();
    expect(s.headers["x-igor-geo-base"]).toBe("/site/app/geo/");
    for (const h of ["x-igor-device", "x-igor-signature", "x-igor-nonce", "x-igor-time"]) expect(s.headers[h], h).toBeUndefined();
    const call = await car("POST", "/geo/call/car_map_status", { a: 1 });
    expect(call.status).toBe(200);
    expect(await call.json()).toMatchObject({ path: "/geo/call/car_map_status", body: { a: 1 } });
  });

  it("lets a head unit at « carte » ask its road services, at « carte » and never more", async () => {
    // Chercher, Stations, radars, l'itinéraire de secours, la limite et la rue de la plaque (p8).
    // igor-geo les sert au niveau « carte » ; car_fix (la voiture gardée) reste au niveau « tout ».
    const car = await b.device("voiture");
    for (const name of ["car_search", "car_nearby", "car_fuel", "car_cameras", "route", "car_limit"]) {
      const r = await car("POST", `/geo/call/${name}`, { latitude: 10.5, longitude: 20.25 });
      expect(r.status, name).toBe(200);
      const s = geo.seen.at(-1)!;
      expect(s.url, name).toBe(`/geo/call/${name}`);
      expect(s.headers["x-igor-geo-level"], name).toBe("carte");
      expect(s.headers["x-igor-geo-owner"], name).toBeUndefined();
    }
  });

  it("sends the owner only for a personal device (the phone), encoded; a wall at « tout » stays itself", async () => {
    const phone = await b.device("telephone");
    expect((await phone("GET", "/geo/saved")).status).toBe(200);
    expect(geo.seen.at(-1)!.headers["x-igor-geo-owner"]).toBe(b64("proprietaire"));
    const wall = await b.device("mur");
    expect((await wall("GET", "/geo/saved")).status).toBe(200);
    expect(geo.seen.at(-1)!.headers["x-igor-geo-level"]).toBe("tout");
    expect(geo.seen.at(-1)!.headers["x-igor-geo-owner"]).toBeUndefined();
    expect(geo.seen.at(-1)!.headers["x-igor-geo-who"]).toBe(`device:${wall.id}|mur`);
  });

  it("refuses a role without the map, an unsigned request and a trapped path", async () => {
    const before = geo.seen.length;
    const tablet = await b.device("tablette");
    expect((await tablet("GET", "/geo/health")).status).toBe(403);
    expect((await fetch(b.origin + "/site/app/geo/health")).status).toBe(401);
    const car = await b.device("voiture");
    expect((await car("GET", "/geo/a%2fb")).status).toBe(404);
    expect((await car("GET", "/geo/%7Bz%7D/1")).status).toBe(404);
    expect((await car("GET", "/geo/internal/position")).status).toBe(404);
    expect(geo.seen.length).toBe(before);
  });

  it("keeps the rest of the door as narrow as it was", async () => {
    const car = await b.device("voiture");
    expect((await car("GET", "/me")).status).toBe(200);
    expect((await car("GET", "/Me")).status).toBe(404);
    expect((await car("GET", "/me2")).status).toBe(404);
    expect((await car("GET", "/me.json")).status).toBe(404);
  });

  it("relays a device's position at the « site » level, without making the device wait", async () => {
    const car = await b.device("voiture");
    const r = await car("POST", "/position", { lat: 48.85, lon: 2.35, accuracy: 12, speed: 8.5, at: 2_000_000_000_000 });
    expect(r.status).toBe(200);
    let s: Seen | undefined;
    for (let i = 0; i < 50 && !s; i++) {
      s = geo.seen.find((x) => x.url === "/geo/internal/position");
      if (!s) await wait(10);
    }
    expect(s).toBeDefined();
    expect(s!.method).toBe("POST");
    expect(s!.headers["x-igor-geo-level"]).toBe("site");
    expect(s!.headers["x-igor-geo-key"]).toBe(SECRET);
    expect(JSON.parse(s!.body)).toEqual({ device: car.id, role: "voiture", lat: 48.85, lon: 2.35, at: 2_000_000_000_000, speed: 8.5 });
  });

  it("the device's position is taken even when igor-geo is down", async () => {
    const car = await down.device("voiture");
    expect((await car("POST", "/position", { lat: 48.85, lon: 2.35, accuracy: 12, at: 2_000_000_000_000 })).status).toBe(200);
  });
});

describe("the owner's name, encoded for igor-geo", () => {
  it("keeps every name apart, accents included, and refuses what is not a name", () => {
    expect(encodeOwner("Zoé")).toBe(b64("Zoé"));
    expect(encodeOwner("Zoë")).toBe(b64("Zoë"));
    expect(encodeOwner("Zoé")).not.toBe(encodeOwner("Zoë"));
    expect(encodeOwner("Zoé")).not.toBe(encodeOwner("Zoe\u0301"));
    expect(encodeOwner("jean dupont")).toBe(b64("jean dupont"));
    expect(encodeOwner("a".repeat(64))).toBeTruthy();
    for (const bad of [undefined, "", " zoe", "zoe ", "a".repeat(65), "zo\ne", "zo\u200be", "zo\u0000e"]) expect(encodeOwner(bad), JSON.stringify(bad)).toBeUndefined();
    expect(encodeOwner("Zoé")).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});
