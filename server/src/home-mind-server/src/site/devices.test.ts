import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DeviceRegistry, deviceMayCall, NONCE_FLUSH_MS, signingString } from "./devices.js";
import { parseRoles } from "./roles.js";

function phone() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const spki = publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const sign = (text: string) => createSign("sha256").update(text).sign(privateKey).toString("base64");
  return { spki, sign };
}
const bodyHash = (body = "") => createHash("sha256").update(body).digest("hex");

function setup() {
  let now = 1_000_000_000_000;
  const reg = new DeviceRegistry({ now: () => now, startedAt: now - 600_000, isDeviceRole: (r) => r === "telephone" || r === "autoradio" });
  const tick = (ms: number) => { now += ms; };
  const pair = (role = "telephone", name = "Téléphone") => {
    const p = phone();
    const { code } = reg.createCode(role, name);
    const claimed = reg.claim(code, p.spki, "192.0.2.4");
    if (!claimed.ok) throw new Error(claimed.error);
    reg.confirm(claimed.deviceId);
    return { ...p, id: claimed.deviceId, fingerprint: claimed.fingerprint };
  };
  const request = (d: { id: string; sign: (t: string) => string }, over: Partial<{ method: string; host: string; url: string; time: number; nonce: string; body: string; signedBody: string }> = {}) => {
    const r = { method: "POST", host: "igor.example", url: "/site/app/service?x=1", time: now, nonce: randomBytes(12).toString("hex"), body: "{}", ...over };
    const signature = d.sign(signingString({ deviceId: d.id, method: r.method, host: r.host, url: r.url, time: r.time, nonce: r.nonce, bodyHash: bodyHash(over.signedBody ?? r.body) }));
    return { deviceId: d.id, method: r.method, host: r.host, url: r.url, time: r.time, nonce: r.nonce, bodyHash: bodyHash(r.body), signature };
  };
  return { reg, tick, pair, request, now: () => now };
}

describe("pairing", () => {
  it("a code is long enough not to be guessed, without look-alike characters", () => {
    const { reg } = setup();
    const { code } = reg.createCode("telephone", "Téléphone");
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{9}$/); // 31^9: more than 44 bits
  });
  it("a claimed device waits for the owner: it cannot sign anything before being confirmed", () => {
    const { reg, request } = setup();
    const p = phone();
    const claimed = reg.claim(reg.createCode("telephone", "T").code, p.spki, "192.0.2.4");
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.fingerprint).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/); // 60 bits
    expect(reg.verify(request({ id: claimed.deviceId, sign: p.sign }))).toMatchObject({ ok: false, error: "refused" });
    reg.confirm(claimed.deviceId);
    expect(reg.verify(request({ id: claimed.deviceId, sign: p.sign })).ok).toBe(true);
  });
  it("a code serves once, and not after five minutes", () => {
    const { reg, tick } = setup();
    const { code } = reg.createCode("telephone", "T");
    expect(reg.claim(code, phone().spki, "192.0.2.4").ok).toBe(true);
    expect(reg.claim(code, phone().spki, "192.0.2.4")).toMatchObject({ ok: false });
    const late = reg.createCode("telephone", "T").code;
    tick(5 * 60_000 + 1);
    expect(reg.claim(late, phone().spki, "192.0.2.4")).toMatchObject({ ok: false });
  });
  it("wrong codes close pairing for that address only: strangers cannot lock the owner out", () => {
    const { reg } = setup();
    const good = reg.createCode("telephone", "T").code;
    for (let i = 0; i < 5; i++) expect(reg.claim("AAAAAAAAA", phone().spki, "192.0.2.9")).toMatchObject({ ok: false, error: "wrong code" });
    expect(reg.claim(good, phone().spki, "192.0.2.9")).toMatchObject({ ok: false, error: "too many attempts" });
    for (let i = 0; i < 200; i++) reg.claim("AAAAAAAAA", phone().spki, `8.8.${i % 250}.${i}`);
    expect(reg.claim(good, phone().spki, "192.0.2.7").ok).toBe(true);
  });
  it("gives a code only for a role meant for devices", () => {
    const { reg } = setup();
    expect(() => reg.createCode("proprietaire", "T")).toThrow(/device/);
  });
  it("a device left unconfirmed is forgotten after ten minutes", () => {
    const { reg, tick } = setup();
    const c = reg.claim(reg.createCode("telephone", "T").code, phone().spki, "192.0.2.4");
    expect(reg.list().length).toBe(1);
    tick(10 * 60_000 + 1);
    expect(reg.list().length).toBe(0);
    if (c.ok) expect(reg.confirm(c.deviceId)).toBe(false);
  });
  it("refuses a key that is not an elliptic P-256 public key", () => {
    const { reg } = setup();
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ format: "der", type: "spki" }).toString("base64");
    expect(reg.claim(reg.createCode("telephone", "T").code, rsa, "192.0.2.4")).toMatchObject({ ok: false, error: "bad key" });
    expect(reg.claim(reg.createCode("telephone", "T").code, "n'importe quoi", "192.0.2.4")).toMatchObject({ ok: false, error: "bad key" });
  });
  it("keeps no secret: what is stored cannot sign", () => {
    const { reg, pair } = setup();
    pair();
    const stored = JSON.stringify(reg.list());
    expect(stored).not.toMatch(/PRIVATE|"d":|privateKey/);
  });
});

describe("signed requests", () => {
  it("accepts a well signed request, with the device's role", () => {
    const { reg, pair, request } = setup();
    const d = pair("autoradio", "Autoradio");
    const res = reg.verify(request(d));
    expect(res).toMatchObject({ ok: true });
    if (res.ok) expect(res.device.role).toBe("autoradio");
  });
  it("refuses the same request twice (replay)", () => {
    const { reg, pair, request } = setup();
    const d = pair();
    const r = request(d);
    expect(reg.verify(r).ok).toBe(true);
    expect(reg.verify(r)).toMatchObject({ ok: false, error: "replayed" });
  });
  it("refuses a clock too far off, and says the server's time so the device can adjust", () => {
    const { reg, pair, request, now } = setup();
    const d = pair();
    const res = reg.verify(request(d, { time: now() - 121_000 }));
    expect(res).toMatchObject({ ok: false, error: "clock", serverTime: now() });
    expect(reg.verify(request(d, { time: now() + 121_000 }))).toMatchObject({ ok: false, error: "clock" });
  });
  it("after a restart, refuses every time a request of before could carry: their nonces are forgotten", () => {
    let now = 1_000_000_000_000;
    const reg = new DeviceRegistry({ now: () => now, startedAt: now - 60_000, isDeviceRole: () => true });
    const p = phone();
    const c = reg.claim(reg.createCode("telephone", "T").code, p.spki, "192.0.2.4");
    if (!c.ok) throw new Error("claim");
    reg.confirm(c.deviceId);
    // Started a minute ago. A request accepted just before the restart could be timed up to two minutes
    // after it, so anything timed up to "start + 2 min" is refused, even from a device ahead of its time.
    const url = "/site/app/x";
    const at = (time: number, nonce: string) => ({ deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash(),
      signature: p.sign(signingString({ deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash() })) });
    expect(reg.verify(at(now, "abc123abc123"))).toMatchObject({ ok: false, error: "clock" });
    expect(reg.verify(at(now + 59_000, "abc123abc124"))).toMatchObject({ ok: false, error: "clock" });
    now += 61_000; // two minutes after the start
    expect(reg.verify(at(now, "abc123abc125")).ok).toBe(true);
  });
  it("with its nonces kept on disk, a restart neither opens a replay nor closes the door", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "igor-dev-")), file = join(dir, "devices.json");
    try {
      let now = 1_000_000_000_000;
      const first = new DeviceRegistry({ now: () => now, file, isDeviceRole: () => true, startedAt: now - 600_000 });
      const p = phone();
      const c = first.claim(first.createCode("telephone", "T").code, p.spki, "192.0.2.4");
      if (!c.ok) throw new Error("claim");
      first.confirm(c.deviceId);
      const url = "/site/app/x", time = now + 100_000, nonce = "abc123abc123";
      const r = { deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash(), signature: p.sign(signingString({ deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash() })) };
      expect(first.verify(r).ok).toBe(true);
      await first.flushNonces(); // within a second, or at the shutdown
      now += 10_000;
      const second = new DeviceRegistry({ now: () => now, file, isDeviceRole: () => true }); // restarted now
      expect(second.verify(r)).toMatchObject({ ok: false, error: "replayed" });
      const fresh = { ...r, time: now, nonce: "abc123abc999", signature: p.sign(signingString({ deviceId: c.deviceId, method: "GET", host: "h", url, time: now, nonce: "abc123abc999", bodyHash: bodyHash() })) };
      expect(second.verify(fresh).ok).toBe(true);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("writes the nonces in batches: checked in memory at once, on disk within a second or at the shutdown", async () => {
    const { mkdtempSync, rmSync, readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "igor-dev-")), file = join(dir, "devices.json");
    try {
      let now = 1_000_000_000_000;
      const first = new DeviceRegistry({ now: () => now, file, isDeviceRole: () => true, startedAt: now - 600_000 });
      const p = phone();
      const c = first.claim(first.createCode("telephone", "T").code, p.spki, "192.0.2.4");
      if (!c.ok) throw new Error("claim");
      first.confirm(c.deviceId);
      const url = "/site/app/tuile";
      const at = (nonce: string, time = now) => ({ deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash(),
        signature: p.sign(signingString({ deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash() })) });
      expect(first.verify(at("warmup0000")).ok).toBe(true); // the first sweep rewrites the file
      await first.flushNonces();
      const before = readFileSync(`${file}.nonces`, "utf8");
      const many = Array.from({ length: 300 }, (_, i) => `tuile${String(i).padStart(5, "0")}`);
      for (const n of many) expect(first.verify(at(n)).ok).toBe(true);
      // Nothing written yet, and still: a replay is refused at once, from memory.
      expect(readFileSync(`${file}.nonces`, "utf8")).toBe(before);
      expect(first.verify(at(many[7]))).toMatchObject({ ok: false, error: "replayed" });
      await first.flushNonces();
      const written = readFileSync(`${file}.nonces`, "utf8");
      for (const n of many) expect(written).toContain(`${c.deviceId}:${n} `);
      // The timer writes them by itself within NONCE_FLUSH_MS.
      expect(first.verify(at("partseule1")).ok).toBe(true);
      await new Promise((r) => setTimeout(r, NONCE_FLUSH_MS + 200));
      await first.flushNonces();
      expect(readFileSync(`${file}.nonces`, "utf8")).toContain(`${c.deviceId}:partseule1 `);
      // At the shutdown, synchronously.
      expect(first.verify(at("arret00001")).ok).toBe(true);
      first.flushNoncesSync();
      expect(readFileSync(`${file}.nonces`, "utf8")).toContain(`${c.deviceId}:arret00001 `);
      now += 5_000;
      const second = new DeviceRegistry({ now: () => now, file, isDeviceRole: () => true });
      for (const n of [many[0], many[299], "partseule1", "arret00001"]) expect(second.verify(at(n, now - 5_000))).toMatchObject({ ok: false, error: "replayed" });
      // A crash (no shutdown) loses at most what waited: the nonces of the last second.
      expect(second.verify(at("crash00001")).ok).toBe(true);
      const third = new DeviceRegistry({ now: () => now, file, isDeviceRole: () => true });
      expect(third.verify(at("crash00001")).ok).toBe(true); // the known window, one second at most
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("devices on disk but their nonces lost: a request of before the restart is refused, not played again", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "igor-dev-")), file = join(dir, "devices.json");
    try {
      let now = 1_000_000_000_000;
      const first = new DeviceRegistry({ now: () => now, file, isDeviceRole: () => true, startedAt: now - 600_000 });
      const p = phone();
      const c = first.claim(first.createCode("telephone", "T").code, p.spki, "192.0.2.4");
      if (!c.ok) throw new Error("claim");
      first.confirm(c.deviceId);
      const url = "/site/app/x", time = now + 100_000, nonce = "abc123abc123";
      const r = { deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash(), signature: p.sign(signingString({ deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash() })) };
      expect(first.verify(r).ok).toBe(true);
      await first.flushNonces();
      rmSync(`${file}.nonces`);
      now += 10_000;
      const second = new DeviceRegistry({ now: () => now, file, isDeviceRole: () => true });
      expect(second.verify(r)).toMatchObject({ ok: false, error: "clock" });
      now += 300_000;
      const later = { ...r, time: now, nonce: "abc123abc777", signature: p.sign(signingString({ deviceId: c.deviceId, method: "GET", host: "h", url, time: now, nonce: "abc123abc777", bodyHash: bodyHash() })) };
      expect(second.verify(later).ok).toBe(true);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("gives a try at the alarm's code back only when it was counted", () => {
    const reg = new DeviceRegistry({ isDeviceRole: () => true, startedAt: 0 });
    const c = reg.claim(reg.createCode("telephone", "T").code, phone().spki, "192.0.2.4");
    if (!c.ok) throw new Error("claim");
    reg.confirm(c.deviceId);
    reg.cancelDisarm(c.deviceId);
    expect(reg.list()[0].wrongDisarm ?? 0).toBe(0);
    reg.beginDisarm(c.deviceId); reg.beginDisarm(c.deviceId); reg.cancelDisarm(c.deviceId);
    expect(reg.list()[0].wrongDisarm).toBe(1);
  });
  it("starts closed on a damaged file instead of not starting, and says so", async () => {
    const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "igor-dev-")), file = join(dir, "devices.json");
    try {
      writeFileSync(file, "{ pas du json");
      const reg = new DeviceRegistry({ file, isDeviceRole: () => true });
      expect(reg.damaged).toBe(true);
      expect(() => reg.createCode("telephone", "T")).toThrow(/damaged/);
      expect(reg.claim("AAAAAAAAA", phone().spki, "192.0.2.4").ok).toBe(false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("refuses a changed body, path, query, host or method", () => {
    const { reg, pair, request } = setup();
    const d = pair();
    expect(reg.verify(request(d, { body: '{"a":2}', signedBody: '{"a":1}' }))).toMatchObject({ ok: false, error: "refused" });
    for (const change of [{ url: "/site/app/service?x=2" }, { url: "/site/app/autre?x=1" }, { host: "autre.example" }, { method: "GET" }]) {
      const r = request(d);
      expect(reg.verify({ ...r, ...change })).toMatchObject({ ok: false, error: "refused" });
    }
  });
  it("refuses another device's signature, and a revoked device at once", () => {
    const { reg, pair, request } = setup();
    const a = pair(), b = pair();
    expect(reg.verify(request({ id: a.id, sign: b.sign }))).toMatchObject({ ok: false, error: "refused" });
    reg.revoke(a.id);
    expect(reg.verify(request(a))).toMatchObject({ ok: false, error: "refused" });
    expect(reg.verify(request({ id: "0".repeat(24), sign: a.sign }))).toMatchObject({ ok: false, error: "refused" }); // an unknown device reads the same
    expect(reg.verify(request(b)).ok).toBe(true);
  });
  it("refuses nonsense without throwing", () => {
    const { reg, pair } = setup();
    const d = pair();
    for (const bad of [{}, { deviceId: d.id }, { deviceId: d.id, time: "x", nonce: "", signature: "zz", method: "GET", host: "h", url: "/", bodyHash: "" }])
      expect(reg.verify(bad as never).ok).toBe(false);
  });
  it("remembers when and from where a device last came", () => {
    const { reg, pair, request, now } = setup();
    const d = pair();
    reg.verify(request(d), "192.0.2.8");
    expect(reg.list().find((x) => x.id === d.id)).toMatchObject({ lastSeenAt: now(), lastSeenIp: "192.0.2.8", state: "active" });
  });
});

describe("the alarm's code", () => {
  it("each try is counted before it is made: three wrong codes lock that device until the owner unlocks it", () => {
    const { reg, pair } = setup();
    const d = pair();
    expect(reg.beginDisarm(d.id)).toBe(true); reg.endDisarm(d.id, false);
    expect(reg.beginDisarm(d.id)).toBe(true); reg.endDisarm(d.id, false);
    expect(reg.beginDisarm(d.id)).toBe(true); reg.endDisarm(d.id, false);
    expect(reg.beginDisarm(d.id)).toBe(false);
    reg.unlockDisarm(d.id);
    expect(reg.beginDisarm(d.id)).toBe(true);
  });
  it("many tries at once are still three tries", () => {
    const { reg, pair } = setup();
    const d = pair();
    const begun = Array.from({ length: 50 }, () => reg.beginDisarm(d.id)).filter(Boolean).length;
    expect(begun).toBe(3);
  });
  it("a right code forgets the earlier wrong ones", () => {
    const { reg, pair } = setup();
    const d = pair();
    reg.beginDisarm(d.id); reg.endDisarm(d.id, false);
    reg.beginDisarm(d.id); reg.endDisarm(d.id, false);
    expect(reg.beginDisarm(d.id)).toBe(true); reg.endDisarm(d.id, true);
    reg.beginDisarm(d.id); reg.endDisarm(d.id, false);
    reg.beginDisarm(d.id); reg.endDisarm(d.id, false);
    expect(reg.beginDisarm(d.id)).toBe(true);
  });
});

describe("what a device may call", () => {
  const roles = parseRoles({ roles: [
    { name: "telephone", device: true, disarm: true, read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }], talk: true },
    { name: "proprietaire", groups: ["admins"], read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }] },
  ] });
  const tel = roles[0];
  it("its role's services, like a person", () => {
    expect(deviceMayCall(tel, "light.turn_on", ["light.salon"])).toBe(true);
  });
  it("never the alarm or a lock, whatever the role lists", () => {
    for (const [service, entity] of [["alarm_control_panel.alarm_disarm", "alarm_control_panel.maison"], ["alarm_control_panel.alarm_arm_away", "alarm_control_panel.maison"], ["lock.unlock", "lock.porte"], ["lock.open", "lock.porte"]])
      expect(deviceMayCall(tel, service, [entity])).toBe(false);
  });
  it("only the kinds of things a device is meant to drive: nothing that can run anything else", () => {
    for (const [service, entities] of [
      ["script.turn_on", ["script.desarmer"]], ["scene.apply", []], ["scene.turn_on", ["scene.depart"]], ["automation.trigger", ["automation.x"]],
      ["mqtt.publish", []], ["alarmo.disarm", []], ["shell_command.x", []], ["button.press", ["button.portail"]], ["input_button.press", ["input_button.x"]],
      ["homeassistant.turn_off", ["group.serrures"]], ["homeassistant.turn_off", ["light.salon"]], ["light.turn_on", ["group.tout"]], ["hassio.host_reboot", []],
    ] as [string, string[]][]) expect(deviceMayCall(tel, service, entities)).toBe(false);
  });
  it("a select's option (a vacuum's cleaning mode), and nothing else of a select", () => {
    expect(deviceMayCall(tel, "select.select_option", ["select.robot_cleaning_mode"])).toBe(true);
    expect(deviceMayCall(tel, "select.select_option", ["light.salon"])).toBe(false);
    expect(deviceMayCall(tel, "select.set_options", ["select.robot_cleaning_mode"])).toBe(false);
    // Any other select (a heater's mode, a plug's power-on behaviour): never by a device.
    expect(deviceMayCall(tel, "select.select_option", ["select.prise_power_on_behavior"])).toBe(false);
    expect(deviceMayCall(tel, "select.select_option", ["select.robot_cleaning_mode", "select.chauffage_mode"])).toBe(false);
  });
  it("never a service without the thing it acts on", () => {
    expect(deviceMayCall(tel, "light.turn_off", [])).toBe(false);
  });
  it("a role for devices cannot also be given by the portal", () => {
    expect(() => parseRoles({ roles: [{ name: "x", device: true, groups: ["admins"] }] })).toThrow(/device/);
    expect(() => parseRoles({ roles: [{ name: "x", disarm: true }] })).toThrow(/disarm/);
  });
});
