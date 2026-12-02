/**
 * Paired devices: a phone, a car's head unit.
 *
 * An app cannot show a security key at every request, so a device is paired
 * once and then signs each request with a key that never leaves it (ECDSA
 * P-256 in the Android Keystore). The site keeps the PUBLIC key only: this
 * file and what it stores hold nothing that can sign.
 *
 *  - Pairing: the owner, signed in through the portal, asks for a code (one
 *    use, five minutes). The app claims it with its public key and waits; the
 *    owner confirms after comparing the key's short fingerprint on both
 *    screens. Wrong codes close pairing, per address and then for everyone.
 *  - A request: signed over the method, host, full address, time, nonce and
 *    body hash. Refused when the clock is off (the answer carries the
 *    server's time), when its nonce was seen, when it predates this start
 *    (the nonces of before are forgotten), or when the signature fails.
 *  - A device acts with a role marked `device`, never with a person's; the
 *    alarm and the locks are refused to it whatever that role lists. The
 *    alarm's numeric code has its own counted way (three wrong codes lock it
 *    until the owner unlocks it).
 *
 * Nothing here listens on the network: site/app-router.ts does, and checks
 * with this before anything else.
 */

import { createHash, createPublicKey, createVerify, randomBytes, randomInt, timingSafeEqual, type KeyObject } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { canCall, type Role } from "./roles.js";

/** No 0, O, 1, I or L: a code is read on one screen and typed on another. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 9;
const CODE_TTL = 5 * 60_000;
const CLOCK_WINDOW = 120_000;
const MAX_CODES = 3;
const WRONG_PER_ADDRESS = 5;
const WRONG_FOR_ALL = 20;
const WRONG_WINDOW = 10 * 60_000;
const WRONG_DISARM = 3;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export interface Device {
  id: string;
  name: string;
  role: string;
  /** The public key, SPKI DER in base64. */
  publicKey: string;
  fingerprint: string;
  state: "pending" | "active" | "revoked";
  createdAt: number;
  lastSeenAt?: number;
  lastSeenIp?: string;
  wrongDisarm?: number;
}

export interface SignedRequest {
  deviceId: string;
  method: string;
  host: string;
  /** The address as received, with its query string. */
  url: string;
  time: number;
  nonce: string;
  /** SHA-256 of the body's bytes as received, in hex. */
  bodyHash: string;
  signature: string;
}

export type Verified = { ok: true; device: Device } | { ok: false; error: "unknown device" | "clock" | "replayed" | "signature" | "malformed"; serverTime?: number };
export type Claimed = { ok: true; deviceId: string; fingerprint: string } | { ok: false; error: "wrong code" | "too many attempts" | "bad key" };

/** What a device signs: every part of the request an attacker could want to change. */
export function signingString(r: Pick<SignedRequest, "deviceId" | "method" | "host" | "url" | "time" | "nonce" | "bodyHash">): string {
  return ["igor-app-v1", r.deviceId, r.method.toUpperCase(), r.host.toLowerCase(), r.url, String(r.time), r.nonce, r.bodyHash.toLowerCase()].join("\n");
}

function fingerprintOf(spki: Buffer): string {
  const hash = createHash("sha256").update(spki).digest();
  let bits = 0, value = 0, out = "";
  for (const byte of hash.subarray(0, 5)) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return `${out.slice(0, 4)}-${out.slice(4, 8)}`;
}

function publicKeyOf(base64: string): { key: KeyObject; spki: Buffer } | undefined {
  try {
    if (typeof base64 !== "string" || base64.length > 400 || !/^[A-Za-z0-9+/]+=*$/.test(base64)) return undefined;
    const spki = Buffer.from(base64, "base64");
    const key = createPublicKey({ key: spki, format: "der", type: "spki" });
    if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") return undefined;
    return { key, spki };
  } catch {
    return undefined;
  }
}

/** The alarm, the locks: never by the ordinary way from a device, whatever its role lists. */
const DEVICE_NEVER = /^(alarm_control_panel|lock)\./;

export function deviceMayCall(role: Role, service: string, entityIds: readonly string[]): boolean {
  if (!role.device || DEVICE_NEVER.test(service)) return false;
  if (entityIds.some((e) => DEVICE_NEVER.test(e))) return false;
  return canCall(role, service, entityIds);
}

export interface RegistryOptions {
  /** Where the devices are kept (mode 600). Without it, in memory only (tests). */
  file?: string;
  now?: () => number;
  /** When this site started: requests timed before it are refused. */
  startedAt?: number;
}

export class DeviceRegistry {
  private devices: Device[] = [];
  private keys = new Map<string, KeyObject>();
  private codes = new Map<string, { role: string; name: string; expires: number }>();
  private nonces = new Map<string, number>();
  private wrong: { at: number; ip: string }[] = [];
  private readonly now: () => number;
  private readonly startedAt: number;
  private readonly file?: string;

  constructor(options: RegistryOptions = {}) {
    this.now = options.now ?? Date.now;
    this.startedAt = options.startedAt ?? this.now();
    this.file = options.file;
    if (this.file && existsSync(this.file)) {
      const stored = JSON.parse(readFileSync(this.file, "utf8")) as { devices?: Device[] };
      for (const d of stored.devices ?? []) {
        const pk = publicKeyOf(d.publicKey);
        if (!pk) continue;
        this.devices.push(d);
        this.keys.set(d.id, pk.key);
      }
    }
  }

  private save(): void {
    if (!this.file) return;
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ devices: this.devices }, null, 2), { mode: 0o600 });
    renameSync(tmp, this.file);
    chmodSync(this.file, 0o600);
  }

  /** The owner's side, behind the portal. */
  list(): Device[] {
    return this.devices.map((d) => ({ ...d }));
  }

  createCode(role: string, name: string): { code: string; expiresAt: number } {
    const now = this.now();
    for (const [code, c] of this.codes) if (c.expires <= now) this.codes.delete(code);
    while (this.codes.size >= MAX_CODES) this.codes.delete(this.codes.keys().next().value as string);
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    const expiresAt = now + CODE_TTL;
    this.codes.set(code, { role, name: name.slice(0, 60), expires: expiresAt });
    return { code, expiresAt };
  }

  confirm(deviceId: string): boolean {
    const d = this.devices.find((x) => x.id === deviceId && x.state === "pending");
    if (!d) return false;
    d.state = "active";
    this.save();
    return true;
  }

  revoke(deviceId: string): boolean {
    const d = this.devices.find((x) => x.id === deviceId && x.state !== "revoked");
    if (!d) return false;
    d.state = "revoked";
    this.keys.delete(d.id);
    this.save();
    return true;
  }

  unlockDisarm(deviceId: string): void {
    const d = this.devices.find((x) => x.id === deviceId);
    if (d) { d.wrongDisarm = 0; this.save(); }
  }

  /** The device's side. */
  claim(code: string, publicKey: string, ip: string): Claimed {
    const now = this.now();
    this.wrong = this.wrong.filter((w) => now - w.at < WRONG_WINDOW);
    if (this.wrong.length >= WRONG_FOR_ALL || this.wrong.filter((w) => w.ip === ip).length >= WRONG_PER_ADDRESS) return { ok: false, error: "too many attempts" };
    const given = String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    let found: string | undefined;
    for (const [known, c] of this.codes) {
      const a = Buffer.from(known), b = Buffer.from(given.padEnd(known.length, "\0").slice(0, known.length));
      if (given.length === known.length && timingSafeEqual(a, b) && c.expires > now) found = known;
    }
    if (!found) {
      this.wrong.push({ at: now, ip });
      return { ok: false, error: "wrong code" };
    }
    const pk = publicKeyOf(publicKey);
    if (!pk) return { ok: false, error: "bad key" };
    const { role, name } = this.codes.get(found)!;
    this.codes.delete(found);
    const device: Device = { id: randomBytes(12).toString("hex"), name, role, publicKey: pk.spki.toString("base64"), fingerprint: fingerprintOf(pk.spki), state: "pending", createdAt: now };
    this.devices.push(device);
    this.keys.set(device.id, pk.key);
    this.save();
    return { ok: true, deviceId: device.id, fingerprint: device.fingerprint };
  }

  verify(r: SignedRequest, ip?: string): Verified {
    const now = this.now();
    if (!r || typeof r.deviceId !== "string" || typeof r.signature !== "string" || typeof r.nonce !== "string" || typeof r.method !== "string" || typeof r.host !== "string" || typeof r.url !== "string" || typeof r.bodyHash !== "string")
      return { ok: false, error: "malformed" };
    const device = this.devices.find((d) => d.id === r.deviceId && d.state === "active");
    const key = device && this.keys.get(device.id);
    if (!device || !key) return { ok: false, error: "unknown device" };
    if (!Number.isFinite(r.time) || !/^[A-Za-z0-9_-]{8,64}$/.test(r.nonce) || !/^[0-9a-fA-F]{64}$/.test(r.bodyHash)) return { ok: false, error: "malformed" };
    if (Math.abs(now - r.time) > CLOCK_WINDOW || r.time < this.startedAt) return { ok: false, error: "clock", serverTime: now };
    let good = false;
    try {
      good = createVerify("sha256").update(signingString(r)).verify(key, Buffer.from(r.signature, "base64"));
    } catch {
      good = false;
    }
    if (!good) return { ok: false, error: "signature" };
    // Only a well signed request spends a nonce: a stranger cannot fill the memory.
    for (const [n, until] of this.nonces) if (until <= now) this.nonces.delete(n);
    const seen = `${device.id}:${r.nonce}`;
    if (this.nonces.has(seen)) return { ok: false, error: "replayed" };
    this.nonces.set(seen, r.time + CLOCK_WINDOW + 1000);
    device.lastSeenAt = now;
    if (ip) device.lastSeenIp = ip;
    return { ok: true, device: { ...device } };
  }

  mayTryDisarm(deviceId: string): boolean {
    const d = this.devices.find((x) => x.id === deviceId && x.state === "active");
    return !!d && (d.wrongDisarm ?? 0) < WRONG_DISARM;
  }

  disarmResult(deviceId: string, right: boolean): void {
    const d = this.devices.find((x) => x.id === deviceId);
    if (!d) return;
    const wrong = d.wrongDisarm ?? 0;
    if (wrong >= WRONG_DISARM) return; // locked: only the owner unlocks
    d.wrongDisarm = right ? 0 : wrong + 1;
    this.save();
  }
}
