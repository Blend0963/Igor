import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { parseRoles } from "../site/roles.js";
import type { Device } from "../site/devices.js";
import { DeviceMessages } from "../site/device-messages.js";
import { createDevicesApiRouter } from "./devices-api.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, notify: true, sendPosition: true },
  { name: "autoradio", device: true, positions: ["telephone"] },
] });
const PHONE = "a".repeat(24), CAR = "b".repeat(24), OLD = "d".repeat(24);
const dev = (id: string, role: string, state: Device["state"] = "active"): Device => ({ id, name: `Appareil ${id.slice(0, 2)}`, role, publicKey: "", fingerprint: "", state, createdAt: 0 });
const T0 = 2_000_000_000_000;

describe("the devices through Igor's API", () => {
  let server: Server, base = "";
  const lines: string[] = [];
  const messages = new DeviceMessages({ roles: ROLES, devices: { list: () => [dev(PHONE, "telephone"), dev(CAR, "autoradio"), dev(OLD, "telephone", "revoked")] }, now: () => T0, log: () => {} });
  const post = (path: string, body: unknown) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  beforeAll(async () => {
    const app = express();
    app.use("/api", express.json({ limit: "1mb" }));
    app.use("/api/devices", createDevicesApiRouter({ messages, log: (l) => lines.push(l) }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/devices`;
  });
  afterAll(() => server.close());

  it("sends a notification to a role, a device or all", async () => {
    let res = await post("/notify", { to: "telephone", title: "Bonjour", text: "Le texte secret" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, sent: 1 });
    expect(await (await post("/notify", { to: CAR, title: "t", text: "x" })).json()).toEqual({ ok: true, sent: 1 });
    expect(await (await post("/notify", { to: "all", title: "t", text: "x" })).json()).toEqual({ ok: true, sent: 2 });
    res = await post("/notify", { to: OLD, title: "t", text: "x" });
    expect(res.status).toBe(404);
    expect((await post("/notify", { to: "inconnu", title: "t", text: "x" })).status).toBe(404);
    expect(messages.pending(PHONE)[0].data).toMatchObject({ title: "Bonjour", text: "Le texte secret" });
  });
  it("refuses a request that is not exactly the contract's", async () => {
    expect((await post("/notify", { to: "all", title: "t" })).status).toBe(400);
    expect((await post("/notify", { to: "all", title: "t", text: "" })).status).toBe(400);
    expect((await post("/notify", { to: "all", title: 1, text: "x" })).status).toBe(400);
    expect((await post("/notify", { to: "all", title: "t", text: "x", html: true })).status).toBe(400);
    expect((await post("/notify", { to: "", title: "t", text: "x" })).status).toBe(400);
    expect((await post("/order", { to: "all", kind: "executer", value: "x" })).status).toBe(400);
    // « rentrer » vise une personne : le cœur seul l'envoie, jamais l'API.
    expect((await post("/order", { to: "all", kind: "rentrer", value: "pied" })).status).toBe(400);
    expect((await post("/order", { to: PHONE, kind: "rentrer", value: "velo" })).status).toBe(400);
    expect((await post("/order", { to: "all", kind: "luminosite", value: 150 })).status).toBe(400);
    expect((await post("/order", { to: "all", kind: "ouvrir", value: "tableau/../../etc" })).status).toBe(400);
    expect((await post("/order", { to: "all", kind: "ecran", value: "on", extra: 1 })).status).toBe(400);
  });
  it("cuts a long text and cleans it", async () => {
    await post("/notify", { to: CAR, title: "T".repeat(200), text: `a\u0000b${"x".repeat(3000)}` });
    const last = messages.pending(CAR).at(-1)!.data;
    expect(Array.from(String(last.title))).toHaveLength(80);
    expect(Array.from(String(last.text))).toHaveLength(1000);
    expect(String(last.text).startsWith("ab")).toBe(true);
  });
  it("takes the kind of a notification and its author, for the head unit (Igor sur la route)", async () => {
    const vus: unknown[] = [];
    messages.onNotification((_devices, note) => { vus.push(note); });
    expect(await (await post("/notify", { to: "telephone", title: "Colis", text: "Devant la porte", sorte: "colis" })).json()).toEqual({ ok: true, sent: 1 });
    expect(await (await post("/notify", { to: "telephone", title: "Zoé", text: "À ce soir", sorte: "message", de: "Zoé" })).json()).toEqual({ ok: true, sent: 1 });
    expect(vus).toEqual([
      { title: "Colis", text: "Devant la porte", sorte: "colis" },
      { title: "Zoé", text: "À ce soir", sorte: "message", de: "Zoé" },
    ]);
    expect((await post("/notify", { to: "telephone", title: "t", text: "x", sorte: "inconnue" })).status).toBe(400);
    expect((await post("/notify", { to: "telephone", title: "t", text: "x", de: 3 })).status).toBe(400);
    expect((await post("/notify", { to: "telephone", title: "t", text: "x", de: "a".repeat(201) })).status).toBe(400);
  });
  it("sends an order", async () => {
    const res = await post("/order", { to: "autoradio", kind: "ouvrir", value: "tableau/igor-voiture" });
    expect(await res.json()).toEqual({ ok: true, sent: 1 });
    expect(messages.pending(CAR).at(-1)).toMatchObject({ event: "ordre", data: { kind: "ouvrir", value: "tableau/igor-voiture" } });
    expect(await (await post("/order", { to: PHONE, kind: "sonner" })).json()).toEqual({ ok: true, sent: 1 });
  });
  it("gives the positions of the active devices", async () => {
    messages.postPosition(PHONE, { lat: 45, lon: 5, accuracy: 10, at: T0 });
    const res = await fetch(`${base}/positions`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ positions: [expect.objectContaining({ device: PHONE, role: "telephone", lat: 45, lon: 5 })] });
  });
  it("never writes a text nor a position in the journal", () => {
    const text = lines.join("\n");
    expect(text).toContain("notification");
    expect(text).not.toContain("secret");
    expect(text).not.toContain("Bonjour");
    expect(text).not.toMatch(/\b45\b/);
  });
});
