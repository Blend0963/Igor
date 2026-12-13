import { afterAll, beforeAll, describe, expect, it } from "vitest";
import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { GeoRelay, INTERNAL_MAX_ANSWER } from "./geo-relay.js";
import { transportsRealiste } from "../pieces/itineraire-fixture.js";

const SECRET = "s".repeat(20) + "-secret-du-banc-0123456789";
let server: Server, relay: GeoRelay;
const grosse = JSON.stringify(transportsRealiste());

beforeAll(async () => {
  server = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(grosse);
  });
  server.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  relay = new GeoRelay({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, secret: SECRET }, { log: () => {} });
});
afterAll(() => server.close());

describe("GeoRelay.internal : le plafond de la réponse", () => {
  it("la réponse de transports réaliste dépasse 64 Ko et la plafond par défaut la refuse", async () => {
    expect(grosse.length).toBeGreaterThan(INTERNAL_MAX_ANSWER);
    await expect(relay.internal("POST", "/geo/call/route", "test", {})).rejects.toThrow("too large");
  });
  it("un plafond par appel la laisse passer", async () => {
    const r = await relay.internal("POST", "/geo/call/route", "test", {}, { maxAnswer: 1024 * 1024 });
    expect(r.status).toBe(200);
    expect((r.body as { ok: boolean }).ok).toBe(true);
  });
});
