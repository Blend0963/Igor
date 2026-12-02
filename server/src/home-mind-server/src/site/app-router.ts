/**
 * The applications' own door (/site/app): the only part of the site reached
 * from outside WITHOUT the portal. A paired device (site/devices.ts) signs
 * every request with a key that never leaves it; the signature is all that
 * stands here, so it is checked before anything is done.
 *
 *   POST /pair               { code, publicKey } → { deviceId, fingerprint } (not signed: the code is the proof)
 *   GET  /me                 the device, its role (refused until the owner confirmed it: that is how it waits)
 *   GET  /states             what the role reads
 *   POST /service            { service, entity_id, data }: a closed list of kinds (deviceMayCall)
 *   POST /alarme/desarmer    { code }: Home Assistant checks the code; three wrong ones lock the device
 *
 * This router never reads the portal's headers (Remote-User…): whoever writes
 * them here is nobody. It is not part of the people's router and shares no
 * route with it.
 */

import { createHash } from "node:crypto";
import { raw, Router, type NextFunction, type Request, type Response } from "express";
import { deviceMayCall, type Device, type DeviceRegistry } from "./devices.js";
import { canRead, type Role } from "./roles.js";
import { ID, NEVER, SECRET_ATTRIBUTES, TARGET_KEYS, type HaGate } from "./router.js";

export interface AppOptions {
  roles: readonly Role[];
  /** The reverse proxy's addresses: nobody else is answered. */
  trustedProxies: readonly string[];
  devices: DeviceRegistry;
  ha: HaGate;
  /** The site's public name, as devices sign it. Never taken from the request. */
  host: string;
  now?: () => number;
  log?: (line: string) => void;
}

const BODY_LIMIT = 16 * 1024;
/** Refused requests from one address before the door closes to it, and for how long. */
const REFUSED_MAX = 30;
const REFUSED_WINDOW = 60_000;
const CLOSED_FOR = 2 * 60_000;
const ADDRESSES_KEPT = 5000;
const IP = /^[0-9a-fA-F.:]{3,45}$/;
const DISARM_TRIES = 3;

type Signed = Request & { device?: Device; role?: Role; ip_?: string };

function single(req: Request, name: string): string {
  const value = req.headers[name];
  return typeof value === "string" ? value : "";
}

export function createAppRouter(options: AppOptions): Router {
  const log = options.log ?? ((line: string) => console.log(line));
  const now = options.now ?? (() => Date.now());
  const router = Router();
  const refused = new Map<string, { count: number; since: number; closedUntil: number }>();

  const strike = (ip: string) => {
    const t = now();
    let r = refused.get(ip);
    if (!r || t - r.since > REFUSED_WINDOW) {
      if (!r && refused.size >= ADDRESSES_KEPT) refused.delete(refused.keys().next().value as string);
      r = { count: 0, since: t, closedUntil: 0 };
      refused.set(ip, r);
    }
    if (++r.count >= REFUSED_MAX) r.closedUntil = t + CLOSED_FOR;
  };

  router.use((req: Signed, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    const address = req.socket?.remoteAddress;
    const peer = address?.startsWith("::ffff:") ? address.slice(7) : address;
    if (!peer || !options.trustedProxies.includes(peer)) {
      res.status(404).end();
      return;
    }
    // The proxy writes the client's address last; what a client wrote before it is not believed.
    const forwarded = single(req, "x-forwarded-for").split(",").pop()!.trim();
    req.ip_ = IP.test(forwarded) ? forwarded : peer;
    const r = refused.get(req.ip_);
    if (r && r.closedUntil > now()) {
      res.status(429).json({ error: "too many attempts" });
      return;
    }
    next();
  });

  // The bytes as received: the signature covers their hash.
  router.use(raw({ type: () => true, limit: BODY_LIMIT }));
  const bytes = (req: Request): Buffer => (Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
  const object = (req: Request): Record<string, unknown> | undefined => {
    try {
      const parsed: unknown = JSON.parse(bytes(req).toString("utf8"));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  };

  router.post("/pair", (req: Signed, res: Response) => {
    const body = object(req);
    if (!body || typeof body.code !== "string" || typeof body.publicKey !== "string" || body.code.length > 32) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const claimed = options.devices.claim(body.code, body.publicKey, req.ip_!);
    if (claimed.ok) {
      log(`[app] ${req.ip_}: device ${claimed.deviceId} claimed a code, waits for the owner`);
      res.json({ deviceId: claimed.deviceId, fingerprint: claimed.fingerprint });
      return;
    }
    log(`[app] ${req.ip_}: pairing refused (${claimed.error})`);
    if (claimed.error === "too many attempts") res.status(429).json({ error: claimed.error });
    else if (claimed.error === "bad key") res.status(400).json({ error: "bad request" });
    else res.status(403).json({ error: "refused" });
  });

  // From here on, nothing is done for who did not sign.
  router.use((req: Signed, res: Response, next: NextFunction) => {
    const verified = options.devices.verify(
      {
        deviceId: single(req, "x-igor-device"),
        method: req.method,
        host: options.host,
        url: req.originalUrl,
        time: Number(single(req, "x-igor-time") || NaN),
        nonce: single(req, "x-igor-nonce"),
        bodyHash: createHash("sha256").update(bytes(req)).digest("hex"),
        signature: single(req, "x-igor-signature"),
      },
      req.ip_,
    );
    if (!verified.ok) {
      if (verified.error === "clock") {
        res.status(401).json({ error: "clock", serverTime: verified.serverTime });
        return;
      }
      if (verified.error === "replayed") log(`[app] ${req.ip_}: a request played twice (${single(req, "x-igor-device").slice(0, 24).replace(/[^0-9a-f]/g, "")})`);
      strike(req.ip_!);
      res.status(401).json({ error: verified.error === "replayed" ? "replayed" : "refused" });
      return;
    }
    const role = options.roles.find((r) => r.device && r.name === verified.device.role);
    if (!role) {
      res.status(403).json({ error: "no role" });
      return;
    }
    req.device = verified.device;
    req.role = role;
    next();
  });

  router.get("/me", (req: Signed, res: Response) => {
    const d = req.device!;
    res.json({ id: d.id, name: d.name, role: d.role, disarm: req.role!.disarm, locked: (d.wrongDisarm ?? 0) >= DISARM_TRIES, serverTime: now() });
  });

  router.get("/states", async (req: Signed, res: Response) => {
    try {
      const all = await options.ha.states();
      res.json(
        all
          .filter((s) => canRead(req.role!, s.entity_id))
          .map((s) => ({ ...s, attributes: Object.fromEntries(Object.entries(s.attributes ?? {}).filter(([k]) => !SECRET_ATTRIBUTES.includes(k))) })),
      );
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  router.post("/service", async (req: Signed, res: Response) => {
    const body = object(req) ?? {};
    const service = typeof body.service === "string" ? body.service : "";
    const asked = body.entity_id === undefined || body.entity_id === null ? [] : Array.isArray(body.entity_id) ? body.entity_id : [body.entity_id];
    const entities = asked.filter((e): e is string => typeof e === "string");
    const data = body.data === undefined ? {} : body.data;
    const wellFormed =
      ID.test(service) && entities.length <= 50 && entities.length === asked.length && entities.every((e) => ID.test(e)) &&
      typeof data === "object" && data !== null && !Array.isArray(data) && !TARGET_KEYS.some((k) => k in (data as object));
    if (!wellFormed) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const who = `${req.device!.id} (${req.role!.name})`;
    if (NEVER.test(service) || !deviceMayCall(req.role!, service, entities)) {
      log(`[app] ${who}: REFUSED ${service} on ${entities.join(",") || "(no entity)"}`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const [domain, name] = service.split(".");
    try {
      await options.ha.call(domain, name, entities, data as Record<string, unknown>);
      log(`[app] ${who}: ${service} on ${entities.join(",")}`);
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  // The one way a device takes the alarm off. The code is typed each time,
  // travels in a signed request, and is checked by Home Assistant alone
  // (nives.disarm): it is never kept nor written here.
  router.post("/alarme/desarmer", async (req: Signed, res: Response) => {
    const d = req.device!;
    if (!req.role!.disarm) {
      log(`[app] ${d.id} (${req.role!.name}): REFUSED disarm (role without the right)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const code = object(req)?.code;
    if (typeof code !== "string" || !/^\d{4,12}$/.test(code)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    // Counted before Home Assistant is asked: many tries at once are still three.
    if (!options.devices.beginDisarm(d.id)) {
      log(`[app] ${d.id} (${req.role!.name}): disarm LOCKED, the owner must give it back`);
      res.status(423).json({ error: "locked" });
      return;
    }
    let answer: unknown;
    try {
      answer = await options.ha.call("nives", "disarm", [], { code }, true);
    } catch {
      // The try stays counted: whether Home Assistant checked the code is unknown.
      log(`[app] ${d.id} (${req.role!.name}): disarm not answered by Home Assistant (try counted)`);
      res.status(502).json({ error: "home assistant unavailable" });
      return;
    }
    const right = !!answer && typeof answer === "object" && (answer as { ok?: unknown }).ok === true;
    options.devices.endDisarm(d.id, right);
    if (right) {
      log(`[app] ${d.id} (${req.role!.name}): disarm DONE from ${req.ip_}`);
      res.json({ ok: true });
      return;
    }
    const used = options.devices.list().find((x) => x.id === d.id)?.wrongDisarm ?? DISARM_TRIES;
    log(`[app] ${d.id} (${req.role!.name}): disarm WRONG code from ${req.ip_}`);
    res.status(403).json({ error: "wrong code", left: Math.max(0, DISARM_TRIES - used) });
  });

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not found" });
  });
  // A body too large, or anything unexpected: never a stack, never the body.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "too large" : "bad request" });
  });
  return router;
}
