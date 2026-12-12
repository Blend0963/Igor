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
 *    server's time), when its nonce was seen, or when the signature fails.
 *    The nonces are kept on disk, so a restart opens no replay; without a
 *    file, every time a request of before the start could carry is refused.
 *    They are checked in memory first, always, and written in batches (at
 *    most NONCE_FLUSH_MS later, asynchronously, and at the shutdown): the
 *    signed tiles make hundreds a second. After a crash (no shutdown), the
 *    nonces of the last second at most are not on disk: a request accepted
 *    in that second could be played once more after the restart.
 *    An unknown device, a removed one and a bad signature read the same.
 *  - A device acts with a role marked `device`, never with a person's; the
 *    it drives only a closed list of kinds of things (lights, shutters…),
 *    always naming them: nothing that can run something else (a script, a
 *    scene, a button), and never the alarm or a lock. The alarm's numeric
 *    code has its own way, each try counted BEFORE it is made (three wrong
 *    codes lock it until the owner unlocks it).
 *
 * Nothing here listens on the network: site/app-router.ts does, and checks
 * with this before anything else.
 */

import { createHash, createPublicKey, createVerify, randomBytes, randomInt, timingSafeEqual, type KeyObject } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { appendFile, rename, writeFile } from "node:fs/promises";
import { canCall, type Role } from "./roles.js";

/** No 0, O, 1, I or L: a code is read on one screen and typed on another. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 9;
const CODE_TTL = 5 * 60_000;
const CLOCK_WINDOW = 120_000;
const MAX_CODES = 3;
const WRONG_PER_ADDRESS = 5;
const WRONG_WINDOW = 10 * 60_000;
const WRONG_DISARM = 3;
const PENDING_TTL = 10 * 60_000;
const SEEN_SAVE_EVERY = 5 * 60_000;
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
  /** Who confirmed it, as the portal named him: Igor answers this device with that person's memory. */
  owner?: string;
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

export type Verified = { ok: true; device: Device } | { ok: false; error: "refused" | "clock" | "replayed" | "malformed"; serverTime?: number };
export type Claimed = { ok: true; deviceId: string; fingerprint: string } | { ok: false; error: "wrong code" | "too many attempts" | "bad key" };

/** What a device signs: every part of the request an attacker could want to change. */
export function signingString(r: Pick<SignedRequest, "deviceId" | "method" | "host" | "url" | "time" | "nonce" | "bodyHash">): string {
  return ["igor-app-v1", r.deviceId, r.method.toUpperCase(), r.host.toLowerCase(), r.url, String(r.time), r.nonce, r.bodyHash.toLowerCase()].join("\n");
}

function fingerprintOf(spki: Buffer): string {
  const hash = createHash("sha256").update(spki).digest();
  let bits = 0, value = 0, out = "";
  for (const byte of hash.subarray(0, 8)) {
    value = ((value << 8) | byte) & 0xfffff;
    bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`;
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

const ON_OFF = ["turn_on", "turn_off", "toggle"];
const DEVICE_SERVICES: Record<string, readonly string[]> = {
  light: ON_OFF,
  switch: ON_OFF,
  input_boolean: ON_OFF,
  fan: [...ON_OFF, "set_percentage", "set_preset_mode", "oscillate", "set_direction", "increase_speed", "decrease_speed"],
  cover: ["open_cover", "close_cover", "stop_cover", "toggle", "set_cover_position", "open_cover_tilt", "close_cover_tilt", "stop_cover_tilt", "set_cover_tilt_position"],
  climate: [...ON_OFF, "set_temperature", "set_hvac_mode", "set_preset_mode", "set_fan_mode", "set_humidity", "set_swing_mode"],
  // No play_media (any address, fetched from inside the house) and no join (aims at other players through its data).
  media_player: [...ON_OFF, "volume_up", "volume_down", "volume_set", "volume_mute", "media_play", "media_pause", "media_play_pause", "media_stop", "media_next_track", "media_previous_track", "media_seek", "select_source", "select_sound_mode", "shuffle_set", "repeat_set"],
  vacuum: ["start", "pause", "stop", "return_to_base", "locate"],
  humidifier: [...ON_OFF, "set_humidity", "set_mode"],
  input_select: ["select_option", "select_next", "select_previous", "select_first", "select_last"],
  // An option of the select's own list only, and on a vacuum's cleaning mode only (isDeviceTarget): never set_options.
  select: ["select_option"],
  input_number: ["set_value", "increment", "decrement"],
};
const domainOf = (id: string) => id.slice(0, id.indexOf("."));

/**
 * What a device may drive, by the ordinary way. A closed list of kinds AND of
 * services by name: none of them can run something else (a script, a scene,
 * an automation, a button can), fetch an address or aim at a thing its data
 * names. The alarm and the locks are not in it. A group of lights still acts
 * on its members: what a role lists is the owner's choice.
 */
/** Is this one of the services a device may use by the ordinary way (a lamp on, a cover closed…)? */
export function isDeviceService(service: string): boolean {
  const domain = domainOf(service);
  return Object.hasOwn(DEVICE_SERVICES, domain) && DEVICE_SERVICES[domain].includes(service.slice(domain.length + 1));
}

/**
 * The things a device's service may aim at, by their kind: a select is a vacuum's cleaning mode
 * (`select.<name>_cleaning_mode`) and nothing else — a select can be a heater's mode or a plug's
 * power-on behaviour, which no device should change because a view shows it.
 */
const CLEANING_MODE = /^select\.[a-z0-9_]+_cleaning_mode$/;
export function isDeviceTarget(entityIds: readonly string[]): boolean {
  return entityIds.every((e) => domainOf(e) !== "select" || CLEANING_MODE.test(e));
}

export function deviceMayCall(role: Role, service: string, entityIds: readonly string[]): boolean {
  if (!role.device || entityIds.length === 0) return false;
  const domain = domainOf(service);
  if (!Object.hasOwn(DEVICE_SERVICES, domain) || !DEVICE_SERVICES[domain].includes(service.slice(domain.length + 1))) return false;
  // The things named are of the service's own kind: no other domain behind a light's service.
  if (entityIds.some((e) => domainOf(e) !== domain) || !isDeviceTarget(entityIds)) return false;
  return canCall(role, service, entityIds);
}

export interface RegistryOptions {
  /** Where the devices are kept (mode 600). Without it, in memory only (tests). */
  file?: string;
  now?: () => number;
  /** When this site started (now, unless a test says otherwise). */
  startedAt?: number;
  /** Is this the name of a role meant for devices? Codes are given for those only. */
  isDeviceRole?: (role: string) => boolean;
}

/** How long a nonce waits in memory before it is written (one write for all of them). */
export const NONCE_FLUSH_MS = 1000;

export class DeviceRegistry {
  private devices: Device[] = [];
  private keys = new Map<string, KeyObject>();
  private codes = new Map<string, { role: string; name: string; expires: number }>();
  private nonces = new Map<string, number>();
  private wrong: { at: number; ip: string }[] = [];
  private swept = 0;
  private seenSaved = 0;
  private readonly now: () => number;
  private readonly startedAt: number;
  private readonly file?: string;
  private nonceFile?: string;
  /** Nonces accepted, not yet on disk (lines of the file). */
  private pendingNonces: string[] = [];
  private flushTimer?: ReturnType<typeof setTimeout>;
  /** The writes to the nonces file, one after the other. */
  private nonceWrites: Promise<void> = Promise.resolve();
  /** The nonces of before this start cannot be vouched for: what a request of before could carry is refused. */
  private guard = false;
  private readonly isDeviceRole: (role: string) => boolean;
  /** The file could not be read: nothing is accepted until it is repaired (never an open door). */
  readonly damaged: boolean = false;

  constructor(options: RegistryOptions = {}) {
    this.now = options.now ?? Date.now;
    this.startedAt = options.startedAt ?? this.now();
    this.file = options.file;
    this.nonceFile = this.file ? `${this.file}.nonces` : undefined;
    this.isDeviceRole = options.isDeviceRole ?? (() => false);
    if (this.file && existsSync(this.file)) {
      try {
        const stored = JSON.parse(readFileSync(this.file, "utf8")) as { devices?: Device[] };
        for (const d of stored.devices ?? []) {
          const pk = publicKeyOf(d.publicKey);
          if (!pk || typeof d.id !== "string") continue;
          this.devices.push(d);
          if (d.state !== "revoked") this.keys.set(d.id, pk.key);
        }
      } catch (error) {
        this.damaged = true;
        console.error(`[site] devices: ${this.file} cannot be read, no device is accepted —`, error instanceof Error ? error.message : error);
      }
    }
    // The nonces of before this start, so that a request cannot be played again after a restart.
    if (this.nonceFile && existsSync(this.nonceFile)) {
      const now = this.now();
      try {
        for (const line of readFileSync(this.nonceFile, "utf8").split("\n")) {
          const [seen, until] = line.split(" ");
          if (seen && Number(until) > now) this.nonces.set(seen, Number(until));
        }
      } catch {
        this.loseNonces();
      }
      this.rewriteNonces();
    } else if (this.nonceFile && this.file && existsSync(this.file)) {
      // Devices but no nonces: the file was lost, or dropped by loseNonces() in the run before.
      this.guard = true;
    }
  }

  private save(): void {
    if (!this.file || this.damaged) return;
    const tmp = `${this.file}.tmp`;
    rmSync(tmp, { force: true });
    writeFileSync(tmp, JSON.stringify({ devices: this.devices }, null, 2), { mode: 0o600, flush: true });
    renameSync(tmp, this.file);
    chmodSync(this.file, 0o600);
    this.seenSaved = this.now();
  }

  private rewriteNonces(): void {
    if (!this.nonceFile) return;
    this.pendingNonces = [];
    try {
      const tmp = `${this.nonceFile}.tmp`;
      writeFileSync(tmp, [...this.nonces].map(([seen, until]) => `${seen} ${until}\n`).join(""), { mode: 0o600 });
      renameSync(tmp, this.nonceFile);
    } catch {
      this.loseNonces();
    }
  }

  /** The whole file again from memory (the sweep), after the writes under way, off the event loop's back. */
  private rewriteNoncesLater(): void {
    if (!this.nonceFile) return;
    // Memory holds every nonce, those waiting included: the rewrite carries them.
    this.pendingNonces = [];
    const text = [...this.nonces].map(([seen, until]) => `${seen} ${until}\n`).join("");
    this.queueNonceWrite(async (file) => {
      const tmp = `${file}.tmp`;
      await writeFile(tmp, text, { mode: 0o600 });
      await rename(tmp, file);
    });
  }

  private queueNonceWrite(write: (file: string) => Promise<void>): void {
    this.nonceWrites = this.nonceWrites.then(async () => {
      if (!this.nonceFile) return;
      try {
        await write(this.nonceFile);
      } catch {
        this.loseNonces();
      }
    });
  }

  /** Writes the nonces waiting, asynchronously (one append for all of them). Resolves when written. */
  flushNonces(): Promise<void> {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (this.nonceFile && this.pendingNonces.length) {
      const text = this.pendingNonces.join("");
      this.pendingNonces = [];
      this.queueNonceWrite((file) => appendFile(file, text, { mode: 0o600 }));
    }
    return this.nonceWrites;
  }

  /** At the shutdown: the nonces waiting, written before the process ends. */
  flushNoncesSync(): void {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (!this.nonceFile || !this.pendingNonces.length) return;
    const text = this.pendingNonces.join("");
    this.pendingNonces = [];
    try {
      appendFileSync(this.nonceFile, text, { mode: 0o600 });
    } catch {
      this.loseNonces();
    }
  }

  /** The nonces can no longer be kept on disk: memory serves for this run, and the stale file must not be believed by the next. */
  private loseNonces(): void {
    if (!this.nonceFile) return;
    try {
      rmSync(this.nonceFile, { force: true });
    } catch {
      // Nothing more can be done here; the journal says it.
      console.error("[site] devices: the nonces file can be neither written nor removed");
    }
    this.nonceFile = undefined;
    this.pendingNonces = [];
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    this.guard = true;
  }

  /** Devices claimed and never confirmed are forgotten. */
  private prune(): void {
    const now = this.now();
    const stale = this.devices.filter((d) => d.state === "pending" && now - d.createdAt > PENDING_TTL);
    if (!stale.length) return;
    for (const d of stale) this.keys.delete(d.id);
    this.devices = this.devices.filter((d) => !stale.includes(d));
    this.save();
  }

  /** The owner's side, behind the portal. */
  list(): Device[] {
    this.prune();
    return this.devices.map((d) => ({ ...d }));
  }

  /**
   * Un appareil actif de ce nom ? Une vérification légère, sans clé ni signature, pour refuser
   * avant de lire le corps (site/app-router.ts) ; `verify` reste la seule vraie vérification.
   */
  isActive(deviceId: string): boolean {
    return !this.damaged && this.devices.some((d) => d.id === deviceId && d.state === "active");
  }

  createCode(role: string, name: string): { code: string; expiresAt: number } {
    if (this.damaged) throw new Error("the devices file is damaged: repair it before pairing");
    if (!this.isDeviceRole(role)) throw new Error(`"${role}" is not a device role`);
    const now = this.now();
    for (const [code, c] of this.codes) if (c.expires <= now) this.codes.delete(code);
    while (this.codes.size >= MAX_CODES) this.codes.delete(this.codes.keys().next().value as string);
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    const expiresAt = now + CODE_TTL;
    this.codes.set(code, { role, name: name.slice(0, 60), expires: expiresAt });
    return { code, expiresAt };
  }

  confirm(deviceId: string, owner?: string): boolean {
    this.prune();
    const d = this.devices.find((x) => x.id === deviceId && x.state === "pending");
    if (!d) return false;
    d.state = "active";
    if (owner) d.owner = owner;
    this.save();
    return true;
  }

  revoke(deviceId: string): boolean {
    const d = this.devices.find((x) => x.id === deviceId && x.state !== "revoked");
    if (!d) return false;
    d.state = "revoked";
    this.keys.delete(d.id);
    this.save();
    // Ce qui était ouvert pour lui ailleurs (la session du navigateur du mur) tombe aussitôt.
    for (const f of this.retraits) {
      try { f(d.id); } catch { /* un écouteur qui échoue n'empêche pas le retrait */ }
    }
    return true;
  }

  /** Appelé à chaque appareil retiré, d'où que vienne le retrait (page Appareils, téléphone). Rend de quoi se désabonner. */
  quandRetire(f: (deviceId: string) => void): () => void {
    this.retraits.add(f);
    return () => { this.retraits.delete(f); };
  }
  private readonly retraits = new Set<(deviceId: string) => void>();

  unlockDisarm(deviceId: string): void {
    const d = this.devices.find((x) => x.id === deviceId);
    if (d) { d.wrongDisarm = 0; this.save(); }
  }

  /** The device's side. */
  claim(code: string, publicKey: string, ip: string): Claimed {
    if (this.damaged) return { ok: false, error: "too many attempts" };
    const now = this.now();
    this.prune();
    // Counted per address only: a code has more than 44 bits, and a cap for
    // everyone would let strangers lock the owner out of pairing.
    this.wrong = this.wrong.filter((w) => now - w.at < WRONG_WINDOW).slice(-5000);
    if (this.wrong.filter((w) => w.ip === ip).length >= WRONG_PER_ADDRESS) return { ok: false, error: "too many attempts" };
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
    if (!Number.isFinite(r.time) || !/^[A-Za-z0-9_-]{8,64}$/.test(r.nonce) || !/^[0-9a-fA-F]{64}$/.test(r.bodyHash)) return { ok: false, error: "malformed" };
    // The clock first: it says nothing about which devices exist, and lets an honest device set its offset.
    if (Math.abs(now - r.time) > CLOCK_WINDOW) return { ok: false, error: "clock", serverTime: now };
    // Without the nonces of before on disk, a request accepted just before a restart could be played
    // again: it may be timed up to one window after the start. All of those are refused.
    if ((this.guard || !this.nonceFile) && r.time <= this.startedAt + CLOCK_WINDOW) return { ok: false, error: "clock", serverTime: now };
    const device = this.damaged ? undefined : this.devices.find((d) => d.id === r.deviceId && d.state === "active");
    const key = device && this.keys.get(device.id);
    let good = false;
    if (device && key) {
      try {
        good = createVerify("sha256").update(signingString(r)).verify(key, Buffer.from(r.signature, "base64"));
      } catch {
        good = false;
      }
    }
    // An unknown device, a removed one and a bad signature read the same.
    if (!device || !good) return { ok: false, error: "refused" };
    // Only a well signed request spends a nonce: a stranger cannot fill the memory.
    if (now - this.swept > 30_000) {
      this.swept = now;
      for (const [n, until] of this.nonces) if (until <= now) this.nonces.delete(n);
      clearTimeout(this.flushTimer);
      this.flushTimer = undefined;
      this.rewriteNoncesLater();
    }
    const seen = `${device.id}:${r.nonce}`;
    if (this.nonces.has(seen)) return { ok: false, error: "replayed" };
    const until = r.time + CLOCK_WINDOW + 1000;
    this.nonces.set(seen, until);
    if (this.nonceFile) {
      this.pendingNonces.push(`${seen} ${until}\n`);
      if (!this.flushTimer) {
        this.flushTimer = setTimeout(() => void this.flushNonces(), NONCE_FLUSH_MS);
        this.flushTimer.unref?.();
      }
    }
    device.lastSeenAt = now;
    if (ip) device.lastSeenIp = ip;
    if (now - this.seenSaved > SEEN_SAVE_EVERY) this.save();
    return { ok: true, device: { ...device } };
  }

  /**
   * A try at the alarm's code: counted BEFORE Home Assistant is asked, so that
   * many tries at once are still three tries. False: locked, do not ask.
   */
  beginDisarm(deviceId: string): boolean {
    const d = this.devices.find((x) => x.id === deviceId && x.state === "active");
    if (!d || (d.wrongDisarm ?? 0) >= WRONG_DISARM) return false;
    d.wrongDisarm = (d.wrongDisarm ?? 0) + 1;
    this.save();
    return true;
  }

  /** Home Assistant did not check the code (closed by its own guard, nothing configured): the try is given back. */
  cancelDisarm(deviceId: string): void {
    const d = this.devices.find((x) => x.id === deviceId);
    if (!d || !d.wrongDisarm) return;
    d.wrongDisarm -= 1;
    this.save();
  }

  /** How that try ended: a right code forgets the wrong ones before it. */
  endDisarm(deviceId: string, right: boolean): void {
    const d = this.devices.find((x) => x.id === deviceId);
    if (!d || !right) return;
    d.wrongDisarm = 0;
    this.save();
  }
}
