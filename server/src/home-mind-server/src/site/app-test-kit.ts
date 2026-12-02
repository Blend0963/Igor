/** For the tests of the applications' door: a paired, confirmed device that signs its requests. */
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { DeviceRegistry, signingString } from "./devices.js";
import { createAppRouter, type AppOptions } from "./app-router.js";
import type { Role } from "./roles.js";

export const HOST = "igor.example";

export interface Bench {
  origin: string;
  registry: DeviceRegistry;
  close(): void;
  /** Pairs and confirms a device with this role; returns a function that sends its signed requests. */
  device(role: string): Promise<(method: string, path: string, body?: unknown, type?: string, signal?: AbortSignal) => Promise<Response>>;
}

export async function bench(roles: readonly Role[], options: Partial<AppOptions>): Promise<Bench> {
  const now = () => 2_000_000_000_000;
  const registry = new DeviceRegistry({ now, startedAt: now() - 3_600_000, isDeviceRole: (r) => roles.some((x) => x.name === r && x.device) });
  const app = express();
  app.use("/site/app", createAppRouter({ roles, trustedProxies: ["127.0.0.1"], devices: registry, host: HOST, now, log: () => {}, ha: { states: async () => [], call: async () => undefined } as never, ...options }));
  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    origin, registry,
    close: () => server.close(),
    async device(role) {
      const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
      const claimed = registry.claim(registry.createCode(role, "Banc").code, publicKey.export({ format: "der", type: "spki" }).toString("base64"), "192.0.2.1");
      if (!claimed.ok) throw new Error("claim");
      registry.confirm(claimed.deviceId, "proprietaire");
      // A Buffer is sent as is (a recording), with its type; anything else as JSON.
      return (method, path, body, type, signal) => {
        const raw = Buffer.isBuffer(body);
        const text: string | Buffer = body === undefined ? "" : raw ? (body as Buffer) : JSON.stringify(body);
        const time = now(), nonce = randomBytes(12).toString("hex");
        const url = `/site/app${path}`;
        const signature = createSign("sha256").update(signingString({ deviceId: claimed.deviceId, method, host: HOST, url, time, nonce, bodyHash: createHash("sha256").update(text).digest("hex") })).sign(privateKey).toString("base64");
        return fetch(origin + url, {
          method,
          signal,
          headers: { "x-igor-device": claimed.deviceId, "x-igor-time": String(time), "x-igor-nonce": nonce, "x-igor-signature": signature, ...(body === undefined ? {} : { "content-type": type ?? "application/json" }) },
          body: body === undefined ? undefined : (text as unknown as string),
        });
      };
    },
  };
}
