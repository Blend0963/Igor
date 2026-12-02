import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DeviceRegistry, deviceMayCall, signingString } from "./devices.js";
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
  const reg = new DeviceRegistry({ now: () => now, startedAt: now - 10_000 });
  const tick = (ms: number) => { now += ms; };
  const pair = (role = "telephone", name = "Téléphone") => {
    const p = phone();
    const { code } = reg.createCode(role, name);
    const claimed = reg.claim(code, p.spki, "1.2.3.4");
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
    const claimed = reg.claim(reg.createCode("telephone", "T").code, p.spki, "1.2.3.4");
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.fingerprint).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    expect(reg.verify(request({ id: claimed.deviceId, sign: p.sign }))).toMatchObject({ ok: false, error: "unknown device" });
    reg.confirm(claimed.deviceId);
    expect(reg.verify(request({ id: claimed.deviceId, sign: p.sign })).ok).toBe(true);
  });
  it("a code serves once, and not after five minutes", () => {
    const { reg, tick } = setup();
    const { code } = reg.createCode("telephone", "T");
    expect(reg.claim(code, phone().spki, "1.2.3.4").ok).toBe(true);
    expect(reg.claim(code, phone().spki, "1.2.3.4")).toMatchObject({ ok: false });
    const late = reg.createCode("telephone", "T").code;
    tick(5 * 60_000 + 1);
    expect(reg.claim(late, phone().spki, "1.2.3.4")).toMatchObject({ ok: false });
  });
  it("wrong codes close pairing for that address, then for everyone", () => {
    const { reg } = setup();
    const good = reg.createCode("telephone", "T").code;
    for (let i = 0; i < 5; i++) expect(reg.claim("AAAAAAAAA", phone().spki, "9.9.9.9")).toMatchObject({ ok: false, error: "wrong code" });
    expect(reg.claim(good, phone().spki, "9.9.9.9")).toMatchObject({ ok: false, error: "too many attempts" });
    for (let i = 0; i < 20; i++) reg.claim("AAAAAAAAA", phone().spki, `8.8.8.${i}`);
    expect(reg.claim(good, phone().spki, "7.7.7.7")).toMatchObject({ ok: false, error: "too many attempts" });
  });
  it("refuses a key that is not an elliptic P-256 public key", () => {
    const { reg } = setup();
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ format: "der", type: "spki" }).toString("base64");
    expect(reg.claim(reg.createCode("telephone", "T").code, rsa, "1.2.3.4")).toMatchObject({ ok: false, error: "bad key" });
    expect(reg.claim(reg.createCode("telephone", "T").code, "n'importe quoi", "1.2.3.4")).toMatchObject({ ok: false, error: "bad key" });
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
  it("refuses a time from before the site started: its nonces are forgotten", () => {
    let now = 1_000_000_000_000;
    const reg = new DeviceRegistry({ now: () => now, startedAt: now });
    const p = phone();
    const c = reg.claim(reg.createCode("telephone", "T").code, p.spki, "1.2.3.4");
    if (!c.ok) throw new Error("claim");
    reg.confirm(c.deviceId);
    const time = now - 30_000, nonce = "abc123abc123", url = "/site/app/x";
    const signature = p.sign(signingString({ deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash() }));
    expect(reg.verify({ deviceId: c.deviceId, method: "GET", host: "h", url, time, nonce, bodyHash: bodyHash(), signature })).toMatchObject({ ok: false, error: "clock" });
  });
  it("refuses a changed body, path, query, host or method", () => {
    const { reg, pair, request } = setup();
    const d = pair();
    expect(reg.verify(request(d, { body: '{"a":2}', signedBody: '{"a":1}' }))).toMatchObject({ ok: false, error: "signature" });
    for (const change of [{ url: "/site/app/service?x=2" }, { url: "/site/app/autre?x=1" }, { host: "autre.example" }, { method: "GET" }]) {
      const r = request(d);
      expect(reg.verify({ ...r, ...change })).toMatchObject({ ok: false, error: "signature" });
    }
  });
  it("refuses another device's signature, and a revoked device at once", () => {
    const { reg, pair, request } = setup();
    const a = pair(), b = pair();
    expect(reg.verify(request({ id: a.id, sign: b.sign }))).toMatchObject({ ok: false, error: "signature" });
    reg.revoke(a.id);
    expect(reg.verify(request(a))).toMatchObject({ ok: false, error: "unknown device" });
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
    reg.verify(request(d), "5.6.7.8");
    expect(reg.list().find((x) => x.id === d.id)).toMatchObject({ lastSeenAt: now(), lastSeenIp: "5.6.7.8", state: "active" });
  });
});

describe("the alarm's code", () => {
  it("three wrong codes lock disarming for that device until the owner unlocks it", () => {
    const { reg, pair } = setup();
    const d = pair();
    expect(reg.mayTryDisarm(d.id)).toBe(true);
    reg.disarmResult(d.id, false); reg.disarmResult(d.id, false);
    expect(reg.mayTryDisarm(d.id)).toBe(true);
    reg.disarmResult(d.id, false);
    expect(reg.mayTryDisarm(d.id)).toBe(false);
    reg.disarmResult(d.id, true); // a right code does not unlock a locked device
    expect(reg.mayTryDisarm(d.id)).toBe(false);
    reg.unlockDisarm(d.id);
    expect(reg.mayTryDisarm(d.id)).toBe(true);
  });
  it("a right code forgets the earlier wrong ones", () => {
    const { reg, pair } = setup();
    const d = pair();
    reg.disarmResult(d.id, false); reg.disarmResult(d.id, false); reg.disarmResult(d.id, true);
    reg.disarmResult(d.id, false); reg.disarmResult(d.id, false);
    expect(reg.mayTryDisarm(d.id)).toBe(true);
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
  it("never the alarm, a lock or a garage by the ordinary way, whatever the role lists", () => {
    for (const [service, entity] of [["alarm_control_panel.alarm_disarm", "alarm_control_panel.maison"], ["alarm_control_panel.alarm_arm_away", "alarm_control_panel.maison"], ["lock.unlock", "lock.porte"], ["lock.open", "lock.porte"]])
      expect(deviceMayCall(tel, service, [entity])).toBe(false);
  });
  it("a role for devices cannot also be given by the portal", () => {
    expect(() => parseRoles({ roles: [{ name: "x", device: true, groups: ["admins"] }] })).toThrow(/device/);
    expect(() => parseRoles({ roles: [{ name: "x", disarm: true }] })).toThrow(/disarm/);
  });
});
