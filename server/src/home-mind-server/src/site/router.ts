/**
 * The site's gateway: the only way from the site to Home Assistant.
 *
 *   GET  /me       who you are, your role, your pages
 *   GET  /states   the entities your role may read, nothing else
 *   POST /service  one service on named entities, if your role lists it
 *
 * Home Assistant is never reachable from outside: the site holds the one
 * connection and lets through, role by role, what is written in the roles
 * file. Everything else is refused, and every refusal and every call is
 * logged with the user's name.
 */
import { Router, json, type Request, type Response, type NextFunction } from "express";
import { identityOf } from "./identity.js";
import { canCall, canRead, roleOf, type Identity, type Role } from "./roles.js";

export interface SiteState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

/** What the gateway needs of Home Assistant. */
export interface HaGate {
  states(): Promise<SiteState[]>;
  call(domain: string, service: string, entityIds: string[], data: Record<string, unknown>): Promise<void>;
}

export interface SiteOptions {
  roles: readonly Role[];
  trustedProxies: readonly string[];
  ha: HaGate;
  log?: (line: string) => void;
}

const ID = /^[a-z_]+\.[a-z0-9_]+$/;
/** Keys that would aim a call at something the role's list cannot vouch for. */
const TARGET_KEYS = ["entity_id", "target", "area_id", "device_id", "floor_id", "label_id"];
/** Attributes that carry a key to something else (a camera's stream token). */
const SECRET_ATTRIBUTES = ["access_token", "entity_picture"];

type Asked = Request & { who?: Identity; role?: Role };

export function createSiteRouter(options: SiteOptions): Router {
  const log = options.log ?? ((line: string) => console.log(line));
  const router = Router();

  router.use((req: Asked, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    const who = identityOf(req, options.trustedProxies);
    if (!who) {
      res.status(401).json({ error: "not signed in" });
      return;
    }
    const role = roleOf(options.roles, who);
    if (!role) {
      log(`[site] ${who.user}: no role`);
      res.status(403).json({ error: "no role" });
      return;
    }
    req.who = who;
    req.role = role;
    next();
  });

  router.get("/me", (req: Asked, res: Response) => {
    res.json({ user: req.who!.user, name: req.who!.name ?? req.who!.user, role: req.role!.name, pages: req.role!.pages });
  });

  router.get("/states", async (req: Asked, res: Response) => {
    try {
      const all = await options.ha.states();
      res.json(
        all
          .filter((s) => canRead(req.role!, s.entity_id))
          .map((s) => ({ ...s, attributes: Object.fromEntries(Object.entries(s.attributes ?? {}).filter(([k]) => !SECRET_ATTRIBUTES.includes(k))) }))
      );
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  // A page of the site sets this header itself; a form or a link from another
  // site cannot, so a call cannot be made behind the user's back.
  router.post("/service", json({ limit: "16kb" }), async (req: Asked, res: Response) => {
    if (req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return;
    }
    const body = (req.body ?? {}) as { service?: unknown; entity_id?: unknown; data?: unknown };
    const service = typeof body.service === "string" ? body.service : "";
    const entities = (Array.isArray(body.entity_id) ? body.entity_id : [body.entity_id]).filter((e): e is string => typeof e === "string");
    const data = body.data === undefined ? {} : body.data;
    const wellFormed =
      ID.test(service) &&
      entities.length > 0 &&
      entities.length <= 50 &&
      entities.length === (Array.isArray(body.entity_id) ? body.entity_id.length : 1) &&
      entities.every((e) => ID.test(e)) &&
      typeof data === "object" &&
      data !== null &&
      !Array.isArray(data) &&
      !TARGET_KEYS.some((k) => k in (data as object));
    if (!wellFormed) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!canCall(req.role!, service, entities)) {
      log(`[site] ${req.who!.user} (${req.role!.name}): REFUSED ${service} on ${entities.join(",")}`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const [domain, name] = service.split(".");
    try {
      await options.ha.call(domain, name, entities, data as Record<string, unknown>);
      log(`[site] ${req.who!.user} (${req.role!.name}): ${service} on ${entities.join(",")}`);
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not found" });
  });
  return router;
}
