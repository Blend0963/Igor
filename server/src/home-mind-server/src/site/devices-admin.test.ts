import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { generateKeyPairSync } from "node:crypto";
import { parseRoles } from "./roles.js";
import { createSiteRouter } from "./router.js";
import { DeviceRegistry } from "./devices.js";
import { DeviceMessages } from "./device-messages.js";

const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], read: ["*"], pages: ["commandes", "appareils"] },
    { name: "famille", groups: ["famille"], read: ["light.*"], pages: ["commandes"] },
    { name: "telephone", device: true, disarm: true, read: ["*"] },
    { name: "autoradio", device: true, read: ["sensor.*"] },
  ],
});
const spki = () => generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "der", type: "spki" }).toString("base64");

describe("the owner's page of devices", () => {
  let server: Server, base = "";
  const lines: string[] = [];
  const codes: string[] = [];
  const registry = new DeviceRegistry({ isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const owner = { "remote-user": "corentin", "remote-groups": "admins" };
  const family = { "remote-user": "zoe", "remote-groups": "famille" };
  const call = (path: string, headers: Record<string, string>, body?: unknown, site = true) =>
    fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json", ...(site ? { "x-igor-site": "1" } : {}) }) }, body: body === undefined ? undefined : JSON.stringify(body) });

  beforeAll(async () => {
    const app = express();
    app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], devices: registry, log: (l) => lines.push(l), ha: { states: async () => [], call: async () => ({}) } as never }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/site/api`;
  });
  afterAll(() => server.close());

  it("is closed to every role without the page, and to the unsigned", async () => {
    expect((await call("/devices", family)).status).toBe(403);
    expect((await call("/devices/code", family, { role: "telephone", name: "x" })).status).toBe(403);
    expect((await call("/devices", {})).status).toBe(401);
  });
  it("lists the device roles and no key", async () => {
    const res = await call("/devices", owner);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { roles: string[]; devices: unknown[] };
    expect(body.roles).toEqual(["telephone", "autoradio"]);
    expect(body.devices).toEqual([]);
  });
  it("gives a code for a device role only, and only to a page of the site", async () => {
    expect((await call("/devices/code", owner, { role: "telephone", name: "Tél" }, false)).status).toBe(400);
    expect((await call("/devices/code", owner, { role: "proprietaire", name: "Tél" })).status).toBe(400);
    expect((await call("/devices/code", owner, { role: "telephone", name: "" })).status).toBe(400);
    const res = await call("/devices/code", owner, { role: "telephone", name: "Téléphone de Corentin" });
    const made = res.clone();
    codes.push(((await made.json()) as { code: string }).code);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { code: string }).code).toMatch(/^[A-Z2-9]{9}$/);
  });
  it("shows a claimed device with its fingerprint; the owner confirms, locks out, removes", async () => {
    const { code } = (await (await call("/devices/code", owner, { role: "telephone", name: "Téléphone" })).json()) as { code: string };
    codes.push(code);
    const claimed = registry.claim(code, spki(), "192.0.2.4");
    if (!claimed.ok) throw new Error("claim");
    const devices = async () => ((await (await call("/devices", owner)).json()) as { devices: { state: string }[] }).devices;
    let list = await devices();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: claimed.deviceId, name: "Téléphone", role: "telephone", state: "pending", fingerprint: claimed.fingerprint, locked: false });
    expect(JSON.stringify(list)).not.toContain("publicKey");
    expect((await call(`/devices/${claimed.deviceId}/confirm`, family, {})).status).toBe(403);
    expect((await call(`/devices/${claimed.deviceId}/confirm`, owner, {})).status).toBe(200);
    expect((await call(`/devices/${claimed.deviceId}/confirm`, owner, {})).status).toBe(404); // already done
    for (let i = 0; i < 3; i++) registry.beginDisarm(claimed.deviceId);
    list = await devices();
    expect(list[0]).toMatchObject({ state: "active", locked: true });
    expect((await call(`/devices/${claimed.deviceId}/unlock`, owner, {})).status).toBe(200);
    expect(registry.beginDisarm(claimed.deviceId)).toBe(true);
    expect((await call(`/devices/${claimed.deviceId}/revoke`, owner, {})).status).toBe(200);
    expect((await devices())[0].state).toBe("revoked");
    expect((await call("/devices/pas-un-id/revoke", owner, {})).status).toBe(404);
  });
  it("keeps a trace of who did what, without the code", async () => {
    const text = lines.join("\n");
    expect(text).toMatch(/corentin.*code.*telephone/);
    expect(text).toMatch(/corentin.*confirm/);
    expect(text).toMatch(/corentin.*revoke/);
    // The codes themselves, not a pattern: a device id (hex) can hold nine digits in a row.
    expect(codes.length).toBeGreaterThan(0);
    for (const c of codes) expect(text).not.toContain(c);
  });
  it("answers 404 where no registry is set", async () => {
    const app = express();
    app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], ha: { states: async () => [], call: async () => ({}) } as never }));
    const s = app.listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/site/api/devices`, { headers: owner });
    s.close();
    expect(res.status).toBe(404);
  });
});

describe("the devices' reported state and the test notification", () => {
  let server: Server, base = "";
  const registry = new DeviceRegistry({ isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const messages = new DeviceMessages({ roles: ROLES, devices: registry, log: () => {} });
  const owner = { "remote-user": "corentin", "remote-groups": "admins" };
  const family = { "remote-user": "zoe", "remote-groups": "famille" };
  const post = (path: string, headers: Record<string, string>, site = true) =>
    fetch(base + path, { method: "POST", headers: { ...headers, "content-type": "application/json", ...(site ? { "x-igor-site": "1" } : {}) }, body: "{}" });
  const pair = (role: string) => {
    const claimed = registry.claim(registry.createCode(role, "Appareil").code, spki(), "192.0.2.4");
    if (!claimed.ok) throw new Error("claim");
    return claimed.deviceId;
  };

  beforeAll(async () => {
    const app = express();
    app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], devices: registry, messages, log: () => {}, ha: { states: async () => [], call: async () => ({}) } as never }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/site/api`;
  });
  afterAll(() => server.close());

  it("shows the battery, the screen and when the position came, never the position", async () => {
    const id = pair("telephone");
    registry.confirm(id, "corentin");
    messages.postState(id, { battery: 77, charging: true, screen: "on" });
    const list = ((await (await fetch(`${base}/devices`, { headers: owner })).json()) as { devices: { id: string; reported?: unknown }[] }).devices;
    const d = list.find((x) => x.id === id)!;
    expect(d.reported).toMatchObject({ battery: 77, charging: true, screen: "on" });
    expect(JSON.stringify(list)).not.toContain("lat");
  });
  it("sends a test notification to an active device, through the page only", async () => {
    const id = pair("telephone");
    expect((await post(`/devices/${id}/essai`, owner)).status).toBe(404); // not confirmed yet
    registry.confirm(id, "corentin");
    expect((await post(`/devices/${id}/essai`, family)).status).toBe(403);
    expect((await post(`/devices/${id}/essai`, owner, false)).status).toBe(400);
    expect(messages.pending(id)).toHaveLength(0);
    const res = await post(`/devices/${id}/essai`, owner);
    expect(res.status).toBe(200);
    expect(messages.pending(id)).toEqual([expect.objectContaining({ event: "message", data: expect.objectContaining({ kind: "notification" }) })]);
    expect((await post("/devices/pas-un-id/essai", owner)).status).toBe(404);
  });
  it("removing a device forgets its queue", async () => {
    const id = pair("autoradio");
    registry.confirm(id, "corentin");
    messages.notify(id, "t", "x");
    expect((await post(`/devices/${id}/revoke`, owner)).status).toBe(200);
    expect(messages.pending(id)).toEqual([]);
  });
});
