/** For the tests of the applications' door: a paired, confirmed device that signs its requests. */
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { DeviceRegistry, signingString } from "./devices.js";
import { createAppRouter, type AppOptions } from "./app-router.js";
import type { Role } from "./roles.js";
import { DeviceMessages } from "./device-messages.js";
import { PhoneBridge, type PhoneBridgeOptions } from "./phone-bridge.js";
import { Bureau, type BureauOptions } from "./app-bureau.js";

export const HOST = "igor.example";

export type Send = ((method: string, path: string, body?: unknown, type?: string, signal?: AbortSignal, entetes?: Record<string, string>) => Promise<Response>) & { id: string };

export interface Bench {
  origin: string;
  registry: DeviceRegistry;
  /** The devices' messages, orders, positions and states (site/device-messages.ts). */
  messages: DeviceMessages;
  /** Igor and the phone (site/phone-bridge.ts). */
  phone: PhoneBridge;
  /** Le PC, appareil d'Igor (site/app-bureau.ts). */
  bureau: Bureau;
  /** Ce que le routeur et le bureau ont écrit au journal. */
  journal: string[];
  /** Moves the bench's clock on. */
  advance(ms: number): void;
  close(): void;
  /** Pairs and confirms a device with this role; returns a function that sends its signed requests (its id on it). `owner: null`: confirmed with nobody answering for it. */
  device(role: string, name?: string, owner?: string | null): Promise<Send>;
}

export async function bench(roles: readonly Role[], options: Partial<AppOptions>, phoneOptions: Partial<PhoneBridgeOptions> = {}, bureauOptions: Partial<BureauOptions> = {}): Promise<Bench> {
  let t = 2_000_000_000_000;
  const now = () => t;
  const registry = new DeviceRegistry({ now, startedAt: now() - 3_600_000, isDeviceRole: (r) => roles.some((x) => x.name === r && x.device) });
  const messages = new DeviceMessages({ roles, devices: registry, now, log: () => {} });
  const phone = new PhoneBridge({ roles, devices: registry, messages, now, log: () => {}, ...phoneOptions });
  const journal: string[] = [];
  const bureau = new Bureau({ roles, devices: registry, messages, phone, now, log: (l) => journal.push(l), ...bureauOptions });
  const app = express();
  app.use("/site/app", createAppRouter({ roles, trustedProxies: ["127.0.0.1"], devices: registry, host: HOST, now, log: (l) => journal.push(l), messages, phone, bureau, ha: { states: async () => [], call: async () => undefined } as never, ...options }));
  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    origin, registry, messages, phone, bureau, journal,
    advance: (ms) => { t += ms; },
    close: () => server.close(),
    async device(role, name = "Banc", owner = "proprietaire") {
      const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
      const claimed = registry.claim(registry.createCode(role, name).code, publicKey.export({ format: "der", type: "spki" }).toString("base64"), "192.0.2.1");
      if (!claimed.ok) throw new Error("claim");
      registry.confirm(claimed.deviceId, owner ?? undefined);
      // A Buffer is sent as is (a recording), with its type; anything else as JSON.
      const send = (method: string, path: string, body?: unknown, type?: string, signal?: AbortSignal, entetes: Record<string, string> = {}) => {
        const raw = Buffer.isBuffer(body);
        const text: string | Buffer = body === undefined ? "" : raw ? (body as Buffer) : JSON.stringify(body);
        const time = now(), nonce = randomBytes(12).toString("hex");
        const url = `/site/app${path}`;
        const signature = createSign("sha256").update(signingString({ deviceId: claimed.deviceId, method, host: HOST, url, time, nonce, bodyHash: createHash("sha256").update(text).digest("hex") })).sign(privateKey).toString("base64");
        return fetch(origin + url, {
          method,
          signal,
          headers: { "x-igor-device": claimed.deviceId, "x-igor-time": String(time), "x-igor-nonce": nonce, "x-igor-signature": signature, ...(body === undefined ? {} : { "content-type": type ?? "application/json" }), ...entetes },
          body: body === undefined ? undefined : (text as unknown as string),
        });
      };
      return Object.assign(send, { id: claimed.deviceId });
    },
  };
}
