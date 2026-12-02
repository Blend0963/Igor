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
 *   POST /igor/ask           { text } → { answer, actions }: Igor, in a turn marked « device » (llm/device-turn.ts)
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
  /**
   * Igor asked by a device, with the memories of who confirmed it. Whoever
   * gives this MUST run the turn as a device's (llm/device-turn.ts) with the
   * role handed here: Igor then reaches no more than the device itself may.
   */
  askFromDevice?: (owner: string, deviceId: string, role: Role, text: string) => Promise<{ answer: string; actions?: Array<{ kind: string; label: string }> }>;
  now?: () => number;
  log?: (line: string) => void;
}

const BODY_LIMIT = 16 * 1024;
const IP = /^[0-9a-fA-F.:]{3,45}$/;
const DISARM_TRIES = 3;
/** Questions to Igor per device and per minute: each one costs a model's answer. */
const ASKS_PER_MINUTE = 12;
const ASKS_PER_DAY = 300;

type Signed = Request & { device?: Device; role?: Role; ip_?: string };

function single(req: Request, name: string): string {
  const value = req.headers[name];
  return typeof value === "string" ? value : "";
}

export function createAppRouter(options: AppOptions): Router {
  const log = options.log ?? ((line: string) => console.log(line));
  const now = options.now ?? (() => Date.now());
  // The owner is told on Home Assistant's own board; a failure to tell changes nothing to the answer.
  const tell = (message: string) => {
    void options.ha.call("persistent_notification", "create", [], { title: "Igor · appareils", message }).catch(() => log("[app] the owner could not be notified"));
  };
  const router = Router();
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
    // Only plain addresses exist here. Anything else (« .. », « % », a doubled slash) is a path
    // meant for another part of the server: the proxy refuses it too, this is the second lock.
    if (!/^\/site\/app\/[a-z/]+(\?.*)?$/.test(req.originalUrl)) {
      res.status(404).end();
      return;
    }
    next();
  });

  // The body's bytes (inflated when sent compressed, still within the limit): the signature covers their hash.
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
    res.json({ id: d.id, name: d.name, role: d.role, disarm: req.role!.disarm, talk: req.role!.talk && !!options.askFromDevice && !!d.owner, locked: (d.wrongDisarm ?? 0) >= DISARM_TRIES, serverTime: now() });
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
    const said = answer && typeof answer === "object" ? (answer as { ok?: unknown; locked?: unknown; unconfigured?: unknown }) : {};
    if (said.ok !== true && (said.locked === true || said.unconfigured === true)) {
      // Home Assistant did not look at the code: this was not a try at it.
      options.devices.cancelDisarm(d.id);
      log(`[app] ${d.id} (${req.role!.name}): disarm not checked by Home Assistant (${said.locked === true ? "closed by its own guard" : "nothing configured"})`);
      if (said.locked === true) res.status(429).json({ error: "busy" });
      else res.status(503).json({ error: "not configured" });
      return;
    }
    const right = said.ok === true;
    options.devices.endDisarm(d.id, right);
    if (right) {
      log(`[app] ${d.id} (${req.role!.name}): disarm DONE from ${req.ip_}`);
      tell(`L'alarme a été désarmée depuis « ${d.name} ».`);
      res.json({ ok: true });
      return;
    }
    const used = options.devices.list().find((x) => x.id === d.id)?.wrongDisarm ?? DISARM_TRIES;
    log(`[app] ${d.id} (${req.role!.name}): disarm WRONG code from ${req.ip_}`);
    if (used >= DISARM_TRIES) tell(`Trois codes faux depuis « ${d.name} » : le désarmement y est bloqué. Vous le rétablissez sur la page « Appareils » du site.`);
    res.status(403).json({ error: "wrong code", left: Math.max(0, DISARM_TRIES - used) });
  });

  const asked = new Map<string, number[]>();
  router.post("/igor/ask", async (req: Signed, res: Response) => {
    const d = req.device!;
    if (!req.role!.talk || !options.askFromDevice || !d.owner) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const text = object(req)?.text;
    if (typeof text !== "string" || !text.trim() || text.length > 2000) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const t = now();
    const all = (asked.get(d.id) ?? []).filter((at) => t - at < 86_400_000);
    if (all.length >= ASKS_PER_DAY || all.filter((at) => t - at < 60_000).length >= ASKS_PER_MINUTE) {
      res.status(429).json({ error: "too many questions" });
      return;
    }
    asked.set(d.id, [...all, t]);
    try {
      const said = await options.askFromDevice(d.owner, d.id, req.role!, text.trim());
      // This line keeps only that something was asked (the engine's own journal, on the server, has the words).
      log(`[app] ${d.id} (${req.role!.name}): asked Igor${said.actions?.length ? `, ${said.actions.length} action(s)` : ""}`);
      res.json({ answer: said.answer, actions: said.actions ?? [] });
    } catch {
      res.status(502).json({ error: "igor unavailable" });
    }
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
