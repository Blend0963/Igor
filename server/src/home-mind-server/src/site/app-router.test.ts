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
  roles: [
    { name: "proprietaire", groups: ["admins"], read: ["*"], call: [{ services: ["*"], entities: ["*"] }], pages: ["commandes", "appareils"] },
    {
      name: "telephone", device: true, disarm: true, read: ["light.*", "sensor.*", "alarm_control_panel.*", "camera.*"],
      call: [{ services: ["light.*"], entities: ["light.*"] }, { services: ["alarm_control_panel.*"], entities: ["alarm_control_panel.*"] }, { services: ["script.*"], entities: ["script.*"] }],
    },
    { name: "autoradio", device: true, read: ["sensor.*"] },
  ],
});
const STATES = [
  { entity_id: "light.salon", state: "on", attributes: {}, last_changed: "", last_updated: "" },
  { entity_id: "lock.porte", state: "locked", attributes: {}, last_changed: "", last_updated: "" },
  { entity_id: "camera.entree", state: "idle", attributes: { access_token: "TOKEN", entity_picture: "/api/camera_proxy/camera.entree?token=TOKEN" }, last_changed: "", last_updated: "" },
];

function pair() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    spki: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    sign: (text: string) => createSign("sha256").update(text).sign(privateKey).toString("base64"),
  };
}
type Key = ReturnType<typeof pair>;
type Dev = { id: string; key: Key };

describe("the applications' own door (/site/app)", () => {
  let server: Server, origin = "";
  const lines: string[] = [];
  const calls: { domain: string; service: string; entities: string[]; data: Record<string, unknown> }[] = [];
  let haDown = false;
  let now = 2_000_000_000_000;
  const registry = new DeviceRegistry({ now: () => now, startedAt: now - 3_600_000, isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const ha = {
    states: async () => STATES,
    call: async (domain: string, service: string, entities: string[], data: Record<string, unknown>) => {
      if (haDown) throw new Error("down");
      calls.push({ domain, service, entities, data });
      if (domain === "nives" && service === "disarm") return data.code === "4321" ? { ok: true, message: "Alarme désarmée." } : { ok: false, message: "Code erroné." };
      return undefined;
    },
  };

  /** A request as the application sends it; `over` breaks one part of it. */
  const signed = (d: Dev, method: string, path: string, body?: unknown, over: Partial<{ time: number; nonce: string; host: string; sentBody: string; headers: Record<string, string>; signedPath: string }> = {}) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    const time = over.time ?? now, nonce = over.nonce ?? randomBytes(12).toString("hex");
    const bodyHash = createHash("sha256").update(text).digest("hex");
    const signature = d.key.sign(signingString({ deviceId: d.id, method, host: over.host ?? HOST, url: over.signedPath ?? `/site/app${path}`, time, nonce, bodyHash }));
    return fetch(origin + "/site/app" + path, {
      method,
      headers: { "x-igor-device": d.id, "x-igor-time": String(time), "x-igor-nonce": nonce, "x-igor-signature": signature, ...(body === undefined ? {} : { "content-type": "application/json" }), ...over.headers },
      body: body === undefined ? undefined : over.sentBody ?? text,
    });
  };
  const claim = async (role: string, name: string, ip = "198.51.100.7"): Promise<Dev> => {
    const key = pair();
    const { code } = registry.createCode(role, name);
    const res = await fetch(origin + "/site/app/pair", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ code, publicKey: key.spki }) });
    expect(res.status).toBe(200);
    const made = (await res.json()) as { deviceId: string; fingerprint: string };
    expect(made.fingerprint).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    return { id: made.deviceId, key };
  };
  const active = async (role: string, name: string) => {
    const d = await claim(role, name);
    registry.confirm(d.id);
    return d;
  };

  beforeAll(async () => {
    const app = express();
    app.use("/site/app", createAppRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], devices: registry, ha: ha as never, host: HOST, now: () => now, log: (l) => lines.push(l) }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  describe("who is asking", () => {
    it("the portal's headers mean nothing here: a stranger who writes them is nobody", async () => {
      const forged = { "remote-user": "corentin", "remote-groups": "admins", "remote-name": "Corentin" };
      for (const path of ["/me", "/states"]) {
        const res = await fetch(origin + "/site/app" + path, { headers: forged });
        expect(res.status).toBe(401);
      }
      const res = await fetch(origin + "/site/app/service", { method: "POST", headers: { ...forged, "content-type": "application/json", "x-igor-site": "1" }, body: JSON.stringify({ service: "light.turn_on", entity_id: "light.salon" }) });
      expect(res.status).toBe(401);
      expect(calls).toHaveLength(0);
    });
    it("a device that signs is itself, with its role, whatever portal headers ride along", async () => {
      const d = await active("autoradio", "Autoradio");
      const res = await signed(d, "GET", "/me", undefined, { headers: { "remote-user": "corentin", "remote-groups": "admins" } });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ id: d.id, name: "Autoradio", role: "autoradio", disarm: false });
    });
    it("a claimed device is refused until the owner has confirmed it", async () => {
      const d = await claim("telephone", "En attente");
      expect((await signed(d, "GET", "/me")).status).toBe(401);
      registry.confirm(d.id);
      expect((await signed(d, "GET", "/me")).status).toBe(200);
    });
    it("a removed device is refused from its next request", async () => {
      const d = await active("telephone", "Volé");
      expect((await signed(d, "GET", "/me")).status).toBe(200);
      registry.revoke(d.id);
      expect((await signed(d, "GET", "/me")).status).toBe(401);
    });
    it("refuses another key, another host, another path, a changed body, a request played twice", async () => {
      const d = await active("telephone", "Téléphone");
      const other = pair();
      expect((await signed({ id: d.id, key: other }, "GET", "/me")).status).toBe(401);
      expect((await signed(d, "GET", "/me", undefined, { host: "autre.example" })).status).toBe(401);
      expect((await signed(d, "GET", "/states", undefined, { signedPath: "/site/app/me" })).status).toBe(401);
      const before = calls.length;
      const changed = await signed(d, "POST", "/service", { service: "light.turn_off", entity_id: "light.salon" }, { sentBody: JSON.stringify({ service: "light.turn_on", entity_id: "light.salon" }) });
      expect(changed.status).toBe(401);
      expect(calls.length).toBe(before);
      expect((await signed(d, "GET", "/me", undefined, { nonce: "playedtwice01" })).status).toBe(200);
      const again = await signed(d, "GET", "/me", undefined, { nonce: "playedtwice01" });
      expect(again.status).toBe(401);
      expect(await again.json()).toEqual({ error: "replayed" });
    });
    it("a wrong clock is told the server's time, and nothing else", async () => {
      const d = await active("autoradio", "Horloge fausse");
      const res = await signed(d, "GET", "/me", undefined, { time: now - 10 * 60_000 });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "clock", serverTime: now });
    });
    it("an unknown device and a bad signature read the same", async () => {
      const d = await active("telephone", "Pareil");
      const unknown = await signed({ id: "0".repeat(24), key: d.key }, "GET", "/me");
      const bad = await signed({ id: d.id, key: pair() }, "GET", "/me");
      expect(unknown.status).toBe(bad.status);
      expect(await unknown.json()).toEqual(await bad.json());
    });
    it("does not answer who is not the proxy", async () => {
      const app = express();
      app.use("/site/app", createAppRouter({ roles: ROLES, trustedProxies: ["10.9.9.9"], devices: registry, ha: ha as never, host: HOST, log: () => {} }));
      const s = app.listen(0, "127.0.0.1");
      await new Promise((r) => s.once("listening", r));
      const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/site/app/me`);
      expect(res.status).toBe(404);
      s.close();
    });
    it("refuses a body too large before reading it whole", async () => {
      const d = await active("telephone", "Gros");
      const res = await signed(d, "POST", "/service", { service: "light.turn_on", entity_id: "light.salon", data: { x: "a".repeat(40_000) } });
      expect(res.status).toBe(413);
    });
  });

  describe("pairing", () => {
    it("a wrong code is refused, and five from one address close pairing to that address only", async () => {
      const key = pair();
      const tryCode = (code: string, ip: string) => fetch(origin + "/site/app/pair", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ code, publicKey: key.spki }) });
      for (let i = 0; i < 5; i++) expect((await tryCode("AAAAAAAAA", "203.0.113.5")).status).toBe(403);
      const { code } = registry.createCode("telephone", "Bloqué");
      expect((await tryCode(code, "203.0.113.5")).status).toBe(429);
      expect((await tryCode(code, "203.0.113.6")).status).toBe(200);
    });
    it("a code serves once", async () => {
      const { code } = registry.createCode("telephone", "Une fois");
      const send = () => fetch(origin + "/site/app/pair", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.20" }, body: JSON.stringify({ code, publicKey: pair().spki }) });
      expect((await send()).status).toBe(200);
      expect((await send()).status).toBe(403);
    });
    it("refuses what is not a P-256 key, and what is not JSON", async () => {
      const { code } = registry.createCode("telephone", "Mauvaise clé");
      const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ format: "der", type: "spki" }).toString("base64");
      const post = (body: string) => fetch(origin + "/site/app/pair", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.21" }, body });
      expect((await post(JSON.stringify({ code, publicKey: rsa }))).status).toBe(400);
      expect((await post("{not json")).status).toBe(400);
      expect((await post(JSON.stringify({ code: 12, publicKey: [] }))).status).toBe(400);
    });
    it("never writes a code in the journal", async () => {
      const { code } = registry.createCode("telephone", "Journal");
      await fetch(origin + "/site/app/pair", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.22" }, body: JSON.stringify({ code, publicKey: pair().spki }) });
      expect(lines.join("\n")).not.toContain(code);
    });
  });

  describe("what a device may do", () => {
    it("reads what its role reads, without any key to something else", async () => {
      const d = await active("telephone", "Lecture");
      const states = (await (await signed(d, "GET", "/states")).json()) as { entity_id: string; attributes: Record<string, unknown> }[];
      expect(states.map((s) => s.entity_id).sort()).toEqual(["camera.entree", "light.salon"]);
      expect(JSON.stringify(states)).not.toContain("TOKEN");
      const car = await active("autoradio", "Lecture voiture");
      expect(await (await signed(car, "GET", "/states")).json()).toEqual([]);
    });
    it("drives a lamp its role lists", async () => {
      const d = await active("telephone", "Lampe");
      const before = calls.length;
      const res = await signed(d, "POST", "/service", { service: "light.turn_on", entity_id: "light.salon", data: { brightness_pct: 40 } });
      expect(res.status).toBe(200);
      expect(calls.slice(before)).toEqual([{ domain: "light", service: "turn_on", entities: ["light.salon"], data: { brightness_pct: 40 } }]);
    });
    it("is refused the alarm, the locks, scripts and every forbidden service, even when its role lists them", async () => {
      const d = await active("telephone", "Refus");
      const before = calls.length;
      const refused: [string, unknown][] = [
        ["alarm_control_panel.alarm_disarm", "alarm_control_panel.maison"],
        ["lock.unlock", "lock.porte"],
        ["script.turn_on", "script.tout_ouvrir"],
        ["homeassistant.turn_off", "alarm_control_panel.maison"],
        ["light.turn_on", "alarm_control_panel.maison"],
        ["nives.disarm", undefined],
        ["shell_command.x", undefined],
        ["light.turn_on", undefined],
      ];
      for (const [service, entity_id] of refused) {
        const res = await signed(d, "POST", "/service", { service, ...(entity_id ? { entity_id } : {}), data: { code: "4321" } });
        expect([service, res.status]).toEqual([service, 403]);
      }
      expect(calls.length).toBe(before);
    });
    it("cannot aim a call elsewhere through its data", async () => {
      const d = await active("telephone", "Cible");
      const before = calls.length;
      for (const data of [{ entity_id: "lock.porte" }, { target: { entity_id: "lock.porte" } }, { area_id: "entree" }, { device_id: "x" }, { label_id: "x" }, { floor_id: "x" }]) {
        expect((await signed(d, "POST", "/service", { service: "light.turn_on", entity_id: "light.salon", data })).status).toBe(400);
      }
      expect(calls.length).toBe(before);
    });
    it("a role outside its list stays outside", async () => {
      const car = await active("autoradio", "Voiture");
      expect((await signed(car, "POST", "/service", { service: "light.turn_on", entity_id: "light.salon" })).status).toBe(403);
    });
    it("has nothing of the people's side: no devices page, no unknown path", async () => {
      const d = await active("telephone", "Chemins");
      for (const path of ["/devices", "/devices/code", "/../api/devices", "/%2e%2e/api/me", "/igor/ask"]) {
        const res = await signed(d, "GET", path);
        expect([path, res.status === 404 || res.status === 401]).toEqual([path, true]);
      }
    });
  });

  describe("the alarm's code", () => {
    const disarm = (d: Dev, code: unknown) => signed(d, "POST", "/alarme/desarmer", { code });
    it("the right code disarms, through Home Assistant which checks it", async () => {
      const d = await active("telephone", "Désarme");
      const before = calls.length;
      const res = await disarm(d, "4321");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(calls.slice(before)).toEqual([{ domain: "nives", service: "disarm", entities: [], data: { code: "4321" } }]);
    });
    it("a role without the right cannot even try", async () => {
      const car = await active("autoradio", "Sans droit");
      const before = calls.length;
      expect((await disarm(car, "4321")).status).toBe(403);
      expect(calls.length).toBe(before);
    });
    it("three wrong codes lock the device, even the right code after, until the owner gives it back", async () => {
      const d = await active("telephone", "Trois essais");
      for (let i = 0; i < 3; i++) {
        const res = await disarm(d, "0000");
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ error: "wrong code", left: 2 - i });
      }
      const before = calls.length;
      const locked = await disarm(d, "4321");
      expect(locked.status).toBe(423);
      expect(calls.length).toBe(before);
      registry.unlockDisarm(d.id);
      expect((await disarm(d, "4321")).status).toBe(200);
    });
    it("many tries at once are still three tries", async () => {
      const d = await active("telephone", "Rafale");
      const before = calls.length;
      const all = await Promise.all(Array.from({ length: 12 }, (_, i) => disarm(d, String(1000 + i))));
      expect(all.filter((r) => r.status === 403).length).toBe(3);
      expect(all.filter((r) => r.status === 423).length).toBe(9);
      expect(calls.length - before).toBe(3);
    });
    it("a right code forgets the wrong ones before it", async () => {
      const d = await active("telephone", "Oubli");
      await disarm(d, "0000"); await disarm(d, "0000");
      expect((await disarm(d, "4321")).status).toBe(200);
      await disarm(d, "0000"); await disarm(d, "0000");
      expect((await disarm(d, "4321")).status).toBe(200);
    });
    it("what is not a numeric code is not sent to Home Assistant", async () => {
      const d = await active("telephone", "Forme");
      const before = calls.length;
      for (const code of ["", "abc", "12", "1".repeat(13), 4321, null, { $ne: 1 }]) expect((await disarm(d, code)).status).toBe(400);
      expect(calls.length).toBe(before);
    });
    it("Home Assistant silent: the try stays counted, the answer says so", async () => {
      const d = await active("telephone", "Panne");
      haDown = true;
      const res = await disarm(d, "4321");
      haDown = false;
      expect(res.status).toBe(502);
      expect(registry.list().find((x) => x.id === d.id)!.wrongDisarm).toBe(1);
    });
    it("every try is in the journal, never the code", async () => {
      const d = await active("telephone", "Journal alarme");
      lines.length = 0;
      await disarm(d, "9753");
      await disarm(d, "4321");
      expect(lines.filter((l) => l.includes(d.id) && /disarm/i.test(l)).length).toBe(2);
      expect(lines.join("\n")).not.toMatch(/9753|4321/);
    });
  });

  describe("strangers who insist", () => {
    it("many refused requests from one address close the door to it for a while, not to the others", async () => {
      const d = await active("telephone", "Insistant");
      const bad = { id: d.id, key: pair() };
      const from = (ip: string, who: Dev) => signed(who, "GET", "/me", undefined, { headers: { "x-forwarded-for": ip } });
      let last = 0;
      for (let i = 0; i < 40; i++) last = (await from("203.0.113.99", bad)).status;
      expect(last).toBe(429);
      expect((await from("203.0.113.99", d)).status).toBe(429);
      expect((await from("203.0.113.100", d)).status).toBe(200);
      now += 5 * 60_000;
      expect((await from("203.0.113.99", d)).status).toBe(200);
    });
  });
});
