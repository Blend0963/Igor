import type { Request, Response, NextFunction } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { HA_SCOPE_REFUSAL, haScopeAllows } from "./ha-link.js";

/**
 * Creates a bearer token auth middleware.
 * When token is undefined, all requests pass through (backward compat with HA integration).
 * When token is set, requests must include "Authorization: Bearer <token>",
 * or arrive through Home Assistant ingress (see below).
 * Health endpoint is always public.
 *
 * Ingress: the thread panel is served through Home Assistant ingress, which
 * already authenticates the user with the Home Assistant login. The Supervisor
 * proxy drops the user headers from the browser request and re-adds them itself
 * (supervisor/const.py), so a request carrying X-Remote-User-Id is one that
 * Home Assistant authenticated — but only when it actually comes from that
 * proxy. Port 3100 is unexposed on the host, yet every other add-on on the
 * hassio network can still reach it and set the header itself, so the header
 * is honoured only from the Supervisor's ingress address (172.30.32.2, the one
 * address the add-on docs say ingress traffic comes from).
 */
const INGRESS_USER_HEADER = "x-remote-user-id";
export const INGRESS_PROXY_ADDRESSES = ["172.30.32.2"] as const;

/**
 * Les adresses d'ingress à croire par défaut. Le cœur sur sa propre machine (standalone.sh pose
 * `IGOR_AUTONOME=1`) n'a pas de Supervisor devant lui : l'ingress y est dormant, aucune adresse
 * n'est crue (n'importe qui sur le réseau pourrait sinon prendre 172.30.32.2 et l'en-tête).
 */
export function ingressParDefaut(env: NodeJS.ProcessEnv = process.env): readonly string[] {
  return env.IGOR_AUTONOME === "1" ? [] : INGRESS_PROXY_ADDRESSES;
}

/** The peer address with any IPv4-mapped IPv6 prefix ("::ffff:") removed. */
function peerAddress(req: Request): string | undefined {
  const address = req.socket?.remoteAddress;
  return address?.startsWith("::ffff:") ? address.slice(7) : address;
}

/** True when Home Assistant ingress authenticated this request. */
export function isIngressRequest(
  req: Request,
  ingressProxies: readonly string[] = ingressParDefaut()
): boolean {
  const peer = peerAddress(req);
  return req.headers[INGRESS_USER_HEADER] !== undefined && peer !== undefined && ingressProxies.includes(peer);
}

/**
 * Home Assistant Core's own address on the hassio network. While the
 * companion integration has not yet confirmed it holds the token (first start,
 * after an update or a rotation), requests from Core alone may go without it,
 * so Assist keeps working; everything else (other add-ons, a published port)
 * still needs the token. This replaces "no auth at all until confirmed".
 */
export const HA_CORE_ADDRESSES = ["172.30.32.1"] as const;

export interface AuthOptions {
  ingressProxies?: readonly string[];
  /** Peers allowed without a token: HA Core during the token handoff. */
  gracePeers?: readonly string[];
  /** Failed attempts per address before it is shut out, and for how long. */
  maxFailures?: number;
  failureWindowMs?: number;
  blockMs?: number;
  /**
   * The Home Assistant link (api/ha-link.ts): its own token, bounded to the closed list
   * `HA_SCOPE`. A request carrying it is marked `res.locals.porte = "ha"`; any other
   * route answers 403 « route non permise à Home Assistant » and nothing runs.
   */
  haLink?: { check(token: string): boolean };
  log?: (line: string) => void;
}

interface FailureRecord {
  count: number;
  first: number;
  blockedUntil: number;
}

export function createAuthMiddleware(
  token: string | undefined,
  options: AuthOptions | readonly string[] = {}
): (req: Request, res: Response, next: NextFunction) => void {
  const opts: AuthOptions = Array.isArray(options) ? { ingressProxies: options as readonly string[] } : (options as AuthOptions);
  const ingressProxies = opts.ingressProxies ?? ingressParDefaut();
  const gracePeers = opts.gracePeers ?? [];
  const maxFailures = opts.maxFailures ?? 20;
  const windowMs = opts.failureWindowMs ?? 10 * 60_000;
  const blockMs = opts.blockMs ?? 15 * 60_000;
  const haLink = opts.haLink;
  const log = opts.log ?? ((line: string) => console.warn(line));
  const porte = (res: Response, value: "ha" | "complet") => {
    if (res.locals) res.locals.porte = value;
  };
  // Guessing the token is hopeless (256 bits), but a flood of wrong ones still
  // costs work and fills logs: an address that keeps failing is shut out.
  const failures = new Map<string, FailureRecord>();
  const fail = (peer: string | undefined) => {
    if (!peer) return;
    const now = Date.now();
    if (failures.size > 10_000) failures.clear();
    const rec = failures.get(peer);
    if (!rec || now - rec.first > windowMs) {
      failures.set(peer, { count: 1, first: now, blockedUntil: 0 });
      return;
    }
    rec.count++;
    if (rec.count >= maxFailures) rec.blockedUntil = now + blockMs;
  };

  return (req: Request, res: Response, next: NextFunction) => {
    // Health endpoint is always public; so is pairing (Home Assistant has no token yet:
    // api/ha-link.ts bounds the tries itself).
    if (req.path === "/health" || (req.method === "POST" && req.path === "/ha/pair")) {
      return next();
    }

    const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : undefined;

    // Home Assistant's own token: recognised even without a full token configured, and
    // always bounded to its closed list.
    if (bearer !== undefined && haLink?.check(bearer)) {
      porte(res, "ha");
      const full = (req.originalUrl ?? `${req.baseUrl ?? ""}${req.path}`).split("?")[0];
      if (!haScopeAllows(req.method, full)) {
        log(`[ha] route refusée au jeton de Home Assistant : ${String(req.method).slice(0, 10)} ${full.slice(0, 120)}`);
        return res.status(403).json(HA_SCOPE_REFUSAL);
      }
      return next();
    }

    // No token configured = no auth enforced (standalone development only:
    // the add-on always sets one).
    if (!token) {
      porte(res, "complet");
      return next();
    }

    // Behind Home Assistant ingress, the HA login is the authentication:
    // the Supervisor stamps the user header the browser cannot set itself.
    // Anyone else on the network can set it too, hence the address check.
    if (isIngressRequest(req, ingressProxies)) {
      porte(res, "complet");
      return next();
    }

    const peer = peerAddress(req);
    // During the handoff Home Assistant Core passes whatever it sends: right
    // after a rotation it still holds the previous token until it restarts.
    if (peer !== undefined && gracePeers.includes(peer)) {
      porte(res, "complet");
      return next();
    }
    const rec = peer ? failures.get(peer) : undefined;
    if (rec && rec.blockedUntil > Date.now()) {
      return res.status(429).json({ error: "Too many failed attempts; try again later." });
    }

    if (bearer === undefined) {
      fail(peer);
      return res.status(401).json({ error: "Missing or invalid Authorization header" });
    }

    // Compared through their SHA-256 (same length whatever was sent): neither the content
    // nor the length of the token leaks through timing.
    const providedBuf = createHash("sha256").update(bearer, "utf8").digest();
    const tokenBuf = createHash("sha256").update(token, "utf8").digest();

    // 401, not 403: an old token (Home Assistant after a new pairing) must read as
    // « refaites l'appairage », while 403 means « not your route ».
    if (!timingSafeEqual(providedBuf, tokenBuf)) {
      fail(peer);
      return res.status(401).json({ error: "Invalid API token" });
    }

    porte(res, "complet");
    next();
  };
}

/**
 * GET /api/app-token : le jeton de l'API, montré une fois au panneau DANS Home Assistant (ingress)
 * pour l'application installée. En mode autonome (pas d'ingress), la route n'existe pas : 404.
 */
export function appTokenHandler(apiToken: string | undefined) {
  return (req: Request, res: Response): void => {
    if (ingressParDefaut().length === 0) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (!apiToken) {
      res.json({ token: null });
      return;
    }
    if (!isIngressRequest(req)) {
      res.status(403).json({ error: "Only from the Home Assistant panel." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ token: apiToken });
  };
}
