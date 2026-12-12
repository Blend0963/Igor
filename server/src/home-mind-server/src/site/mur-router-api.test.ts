import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import path from "node:path";
import { parseRoles } from "./roles.js";
import { DeviceRegistry } from "./devices.js";
import { SessionsMur } from "./mur-session.js";
import { createMurRouter } from "./mur-router.js";
import { siteApiRoutes } from "./router.js";

const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], read: ["*"], call: [{ services: ["*"], entities: ["*"] }], pages: ["appareils"] },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", read: ["light.*", "camera.*"], call: [{ services: ["light.turn_on"], entities: ["light.*"] }] },
    { name: "mur-verrouille", device: true },
  ],
});
const STATES = [
  { entity_id: "light.salon", state: "on", attributes: {}, last_changed: "", last_updated: "u" },
  { entity_id: "lock.porte", state: "locked", attributes: {}, last_changed: "", last_updated: "" },
  { entity_id: "camera.entree", state: "idle", attributes: { access_token: "TOKEN", entity_picture: "/api/camera_proxy/camera.entree?token=TOKEN" }, last_changed: "", last_updated: "u" },
];

describe("l'API du site servie au mur (/site/app/mur/api)", () => {
  let server: Server, origin = "";
  let cle: string | undefined = "on";
  const calls: string[] = [];
  const registry = new DeviceRegistry({ isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const sessions = new SessionsMur();
  let cookie = "";

  beforeAll(async () => {
    const claimed = registry.claim(registry.createCode("mur", "Mur").code, (await import("node:crypto")).generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "der", type: "spki" }).toString("base64"), "192.0.2.1");
    if (!claimed.ok) throw new Error("claim");
    registry.confirm(claimed.deviceId, "proprietaire");
    cookie = sessions.ouvrir(sessions.lien(claimed.deviceId))!.cookie;
    const ha = {
      states: async () => STATES,
      call: async (domain: string, service: string, entities: string[]) => { calls.push(`${domain}.${service} ${entities.join(",")}`); return undefined; },
    };
    const app = express();
    app.use("/site/app/mur", createMurRouter({
      registry, sessions, roles: ROLES, host: "igor.example", log: () => {},
      readState: (id) => (id === "binary_sensor.igor_cle" && cle !== undefined ? { state: cle } : undefined),
      siteApi: siteApiRoutes({ roles: ROLES, trustedProxies: [], ha, devices: registry, log: () => {} }, "/site/app/mur/api"),
      page: path.join("nulle-part", "mur-toile.html"), cartes: path.join("nulle-part", "igor-wall.js"),
    }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  beforeEach(() => { cle = "on"; calls.length = 0; });

  const get = (p: string) => fetch(origin + p, { headers: { cookie: `igor_mur=${cookie}` } });
  const service = (body: unknown) =>
    fetch(origin + "/site/app/mur/api/service", { method: "POST", headers: { cookie: `igor_mur=${cookie}`, "content-type": "application/json", "x-igor-site": "1" }, body: JSON.stringify(body) });

  it("GET /states avec le rôle mur : ce que mur lit, sans clé d'accès, images par la porte du mur", async () => {
    const r = await get("/site/app/mur/api/states");
    expect(r.status).toBe(200);
    const list = (await r.json()) as Array<{ entity_id: string; attributes: Record<string, unknown> }>;
    expect(list.map((s) => s.entity_id)).toEqual(["light.salon", "camera.entree"]);
    const cam = list.find((s) => s.entity_id === "camera.entree")!;
    expect(cam.attributes.access_token).toBeUndefined();
    expect(cam.attributes.entity_picture).toBe("/site/app/mur/api/picture/camera.entree?v=u");
  });

  it("GET /states avec mur-verrouille : 403", async () => {
    cle = "off";
    expect((await get("/site/app/mur/api/states")).status).toBe(403);
  });

  it("POST /service : permis au mur ouvert, 403 verrouillé (rien n'est appelé)", async () => {
    expect((await service({ service: "light.turn_on", entity_id: "light.salon" })).status).toBe(200);
    expect(calls).toEqual(["light.turn_on light.salon"]);
    calls.length = 0;
    cle = "unknown";
    expect((await service({ service: "light.turn_on", entity_id: "light.salon" })).status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("les pages d'administration restent fermées à un rôle d'appareil", async () => {
    expect((await get("/site/app/mur/api/devices")).status).toBe(403);
    expect((await get("/site/app/mur/api/reglages/cles")).status).toBe(403);
  });

  it("/me dit le rôle et un utilisateur qui n'est personne", async () => {
    const me = (await (await get("/site/app/mur/api/me")).json()) as { user: string; role: string; talk: boolean };
    expect(me.role).toBe("mur");
    expect(me.user).toMatch(/^mur:[0-9a-f]{24}$/);
    expect(me.talk).toBe(false);
  });
});
