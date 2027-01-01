/**
 * The site's one door to igor-geo (the map « Igor Explorer », outside Home
 * Assistant). igor-geo answers nobody but the site: every request carries the
 * shared secret, the level of the asker's role, who asks, and the prefix the
 * browser uses (its styles hold addresses).
 *
 *   /site/geo/*      the browser, behind the portal: same identification as site/router.ts
 *   /site/app/geo/*  a paired device, signed (site/app-router.ts mounts it)
 *
 * The level is the role's `geo` ("carte" | "tout"); "none" is refused here, and
 * the level « site » is never a role's: only the site itself sends it (the
 * devices' positions, below). Nothing else of the request goes through: no
 * cookie, no authorization, no X-Forwarded-*, no Set-Cookie back. The paths
 * are plain (geoPath): no « .. », no doubled slash, no encoded slash, no braces.
 *
 * Configuration: IGOR_GEO_URL (http://igor-geo:8770) and IGOR_GEO_SECRET (32
 * characters at least, never written in a journal). Without them, the doors
 * answer 503 « carte indisponible ».
 */
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { raw, Router, type NextFunction, type Request, type Response } from "express";
import { identityOf } from "./identity.js";
import { roleOf, type Role } from "./roles.js";

export type GeoLevel = "carte" | "tout" | "site";
export interface GeoConfig { url: string; secret: string }

export const GEO_MIN_SECRET = 32;
export const GEO_MAX_BODY = 2 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const CALL_TIMEOUT_MS = 60_000;
/** What may take longer than 20 s: the services, the Sorties (Overpass reads routes with their geometry) and the loops drawn by BRouter. */
const LONG_PATHS = ["/geo/call/", "/geo/sorties", "/geo/sortie/", "/geo/boucles"];
/** The most a question of the site's own (internal) may answer. */
export const INTERNAL_MAX_ANSWER = 64 * 1024;
/** What of the asker's request igor-geo is given. */
const REQUEST_HEADERS = ["range", "if-none-match", "content-type", "accept"];
/** What of igor-geo's answer the asker is given. */
const RESPONSE_HEADERS = ["content-type", "content-range", "accept-ranges", "etag", "cache-control", "content-length", "content-encoding", "last-modified"];
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "DELETE"]);
const SEGMENT = /^[A-Za-z0-9._~,%+-]+$/;
const QUERY = /^[\x21-\x22\x24-\x7e]*$/;
const UNAVAILABLE = "carte indisponible";
const NO_ANSWER = "la carte ne répond pas (igor-geo injoignable)";

/** IGOR_GEO_URL and IGOR_GEO_SECRET, or why the relay stays off (never the secret itself). */
export function geoConfigFromEnv(env: Record<string, string | undefined>): { config?: GeoConfig; problem?: string } {
  const address = (env.IGOR_GEO_URL ?? "").trim();
  const secret = (env.IGOR_GEO_SECRET ?? "").trim();
  if (!address) return { problem: "IGOR_GEO_URL n'est pas donnée" };
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { problem: "IGOR_GEO_URL n'est pas une adresse" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { problem: "IGOR_GEO_URL doit commencer par http:// ou https://" };
  if (url.username || url.password) return { problem: "IGOR_GEO_URL ne doit pas porter d'identifiant" };
  if (secret.length < GEO_MIN_SECRET) return { problem: `IGOR_GEO_SECRET absent ou trop court (au moins ${GEO_MIN_SECRET} caractères)` };
  return { config: { url: url.origin, secret } };
}

/**
 * The igor-geo path of an address that begins with `prefix` ("/site/geo/"), and
 * its query; undefined when it is not plain. Every segment is made of letters,
 * digits and « ._~,+- » or %XX; once decoded, none is « . » or « .. » nor holds
 * a slash, a backslash, a brace or a control character. « internal/ » is the
 * site's own: never asked from outside.
 */
export function geoPath(originalUrl: string, prefix: string): { path: string; query: string } | undefined {
  if (originalUrl.length > 4096) return undefined;
  const q = originalUrl.indexOf("?");
  const pathPart = q < 0 ? originalUrl : originalUrl.slice(0, q);
  const query = q < 0 ? "" : originalUrl.slice(q + 1);
  if (!pathPart.startsWith(prefix)) return undefined;
  const rest = pathPart.slice(prefix.length);
  if (!rest || rest.length > 512 || rest.includes("..")) return undefined;
  const segments = rest.split("/");
  for (const s of segments) {
    if (!SEGMENT.test(s)) return undefined;
    let decoded: string;
    try {
      decoded = decodeURIComponent(s);
    } catch {
      return undefined;
    }
    if (decoded === "." || decoded === ".." || /[/\\{}\x00-\x1f\x7f]/.test(decoded)) return undefined;
    // A letter, digit or « ._~- » written as %XX hides a word (« %69nternal »): never needed, refused.
    if (/%(?:[46][1-9a-f]|[57][0-9a]|3[0-9]|2[de]|5f|7e)/i.test(s)) return undefined;
  }
  if (decodeURIComponent(segments[0]).toLowerCase() === "internal") return undefined;
  if (!QUERY.test(query)) return undefined;
  return { path: `/geo/${rest}`, query };
}

/** What is asked of igor-geo. */
export interface GeoAsk {
  method: string;
  /** "/geo/…", already checked (geoPath). */
  path: string;
  query?: string;
  /** The asker's headers: only REQUEST_HEADERS are taken. */
  headers?: IncomingMessage["headers"];
  body?: Buffer;
  level: GeoLevel;
  /** "device:<id>|<role>" or "user:<name>|<role>". */
  who: string;
  /** The person behind the asker: the signed-in user, or the owner of a personal device
   *  (a role with `phone: "tout"`, the phone) — never a wall or a head unit, which keep
   *  their own places. igor-geo keeps a person's saved places under it (encodeOwner). */
  owner?: string;
  /** The prefix the asker uses ("/site/geo/"). */
  base: string;
}

export interface GeoRelayOptions {
  timeoutMs?: number;
  /** For the services (/geo/call/*): they may search, route, gather. */
  callTimeoutMs?: number;
  log?: (line: string) => void;
  /** The site's public name (SITE_PUBLIC_HOST): the base sent to igor-geo becomes
   *  « https://<name>/site/geo/ », since the map's workers cannot read a relative URL in a style. */
  publicHost?: string;
}

/** A header value safe to send: printable, short. */
const clean = (v: string) => v.replace(/[^\x20-\x7e]/g, "_").slice(0, 200);
/**
 * A person's name as igor-geo takes it: its UTF-8 in base64url (no « = »), so that
 * « Zoé » and « Zoë » stay two people (clean() would make both « Zo_ »). Undefined when
 * the name is not one (empty, too long, spaces around, control or invisible characters):
 * then nothing is sent and igor-geo keeps the device's own places.
 */
export function encodeOwner(name: string | undefined): string | undefined {
  if (typeof name !== "string") return undefined;
  const chars = Array.from(name);
  if (chars.length < 1 || chars.length > 64 || name !== name.trim()) return undefined;
  if (chars.some((ch) => ch !== " " && /[\p{C}\p{Z}]/u.test(ch))) return undefined;
  return Buffer.from(name, "utf8").toString("base64url");
}

export class GeoRelay {
  private readonly log: (line: string) => void;
  constructor(private readonly config: GeoConfig | undefined, private readonly options: GeoRelayOptions = {}) {
    this.log = options.log ?? ((line) => console.log(line));
  }

  get enabled(): boolean {
    return !!this.config;
  }

  /** Asks igor-geo; resolves once its answer's headers came, within the delay. */
  private open(ask: GeoAsk): Promise<{ response: IncomingMessage; abort: () => void }> {
    const config = this.config!;
    const target = new URL(config.url);
    const headers: Record<string, string> = {};
    for (const name of REQUEST_HEADERS) {
      const v = ask.headers?.[name];
      if (typeof v === "string" && v.length <= 512) headers[name] = clean(v);
    }
    headers["x-igor-geo-key"] = config.secret;
    headers["x-igor-geo-level"] = ask.level;
    headers["x-igor-geo-who"] = clean(ask.who);
    const owner = encodeOwner(ask.owner);
    if (owner) headers["x-igor-geo-owner"] = owner;
    const host = this.options.publicHost;
    const base = host && /^[a-z0-9.-]{3,253}$/.test(host) && ask.base.startsWith("/") ? `https://${host}${ask.base}` : ask.base;
    headers["x-igor-geo-base"] = clean(base);
    const body = ask.method === "GET" || ask.method === "HEAD" ? undefined : (ask.body ?? Buffer.alloc(0));
    if (body) headers["content-length"] = String(body.length);
    const delay = LONG_PATHS.some((p) => ask.path.startsWith(p)) ? (this.options.callTimeoutMs ?? CALL_TIMEOUT_MS) : (this.options.timeoutMs ?? TIMEOUT_MS);
    return new Promise((resolve, reject) => {
      const request = (target.protocol === "https:" ? https : http).request({
        protocol: target.protocol, hostname: target.hostname, port: target.port || undefined,
        method: ask.method, path: ask.path + (ask.query ? `?${ask.query}` : ""), headers,
        // A connection each time: the delays below are this request's alone.
        agent: false,
      });
      const timer = setTimeout(() => request.destroy(new Error("timeout")), delay);
      request.on("response", (response) => {
        clearTimeout(timer);
        // While it streams, igor-geo silent as long as the delay: cut.
        response.socket?.setTimeout(delay, () => request.destroy(new Error("timeout")));
        resolve({ response, abort: () => request.destroy() });
      });
      request.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      request.end(body);
    });
  }

  /** Passes a request through and its answer back, as a stream. */
  async forward(ask: GeoAsk, res: Response): Promise<void> {
    if (!this.config) {
      res.status(503).json({ error: UNAVAILABLE });
      return;
    }
    let opened: Awaited<ReturnType<GeoRelay["open"]>>;
    try {
      opened = await this.open(ask);
    } catch (err) {
      this.log(`[geo] ${ask.method} ${ask.path}: ${(err as Error)?.message === "timeout" ? "délai dépassé" : "igor-geo injoignable"}`);
      if (!res.headersSent) res.status(502).json({ error: NO_ANSWER });
      return;
    }
    const { response, abort } = opened;
    // The asker gone: igor-geo is let go too.
    res.on("close", () => {
      if (!res.writableFinished) abort();
    });
    if (res.destroyed) {
      abort();
      return;
    }
    res.status(response.statusCode ?? 502);
    // The door's own « no-store » stays unless igor-geo says better.
    for (const name of RESPONSE_HEADERS) {
      const v = response.headers[name];
      if (typeof v === "string") res.setHeader(name, v);
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    response.on("error", () => res.destroy());
    response.pipe(res);
  }

  /**
   * A question of the site's own to igor-geo (level « site »), answered in full and small:
   * the keys of « Réglages d'Igor » (site/settings-keys.ts), and what the site itself asks for
   * the touched place (llm/lieu-sources.ts: departures, fuel, the trip). The path is written by
   * the site's own code, never taken from a request (geoPath refuses « internal/ » from outside);
   * it may carry its query. Rejects when igor-geo is off, silent or unreachable.
   */
  async internal(method: "GET" | "POST", path: `/geo/${string}`, who: string, body?: unknown, o?: { maxAnswer?: number; owner?: string }): Promise<{ status: number; body: unknown }> {
    const plafond = Math.min(Math.max(o?.maxAnswer ?? INTERNAL_MAX_ANSWER, 1024), 4 * 1024 * 1024);
    if (!this.config) throw new Error("off");
    if (!path.startsWith("/geo/") || path.includes("..") || /[\s\\]/.test(path)) throw new Error("bad path");
    const bytes = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const { response, abort } = await this.open({
      method, path, level: "site", who, base: "/site/geo/", ...(o?.owner ? { owner: o.owner } : {}),
      ...(bytes ? { body: bytes, headers: { "content-type": "application/json" } } : {}),
    });
    const parts: Buffer[] = [];
    let size = 0;
    await new Promise<void>((resolve, reject) => {
      response.on("data", (c: Buffer) => {
        size += c.length;
        if (size > plafond) { abort(); reject(new Error("too large")); return; }
        parts.push(c);
      });
      response.on("end", () => resolve());
      response.on("error", reject);
      response.on("aborted", () => reject(new Error("aborted")));
    });
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.concat(parts).toString("utf8"));
    } catch {
      parsed = undefined;
    }
    return { status: response.statusCode ?? 502, body: parsed };
  }

  /** A device's position, for the parked car and the trips; never waited for, never failing. */
  position(p: { device: string; role: string; lat: number; lon: number; at: number; speed?: number }): void {
    if (!this.config) return;
    const body = Buffer.from(JSON.stringify(p));
    this.open({
      method: "POST", path: "/geo/internal/position", headers: { "content-type": "application/json" }, body,
      level: "site", who: `device:${p.device}|${p.role}`, base: "/site/app/geo/",
    }).then(({ response }) => {
      if ((response.statusCode ?? 0) >= 300) this.log(`[geo] position de ${p.device} refusée par igor-geo (${response.statusCode})`);
      response.resume();
    }, () => this.log(`[geo] position de ${p.device} non transmise (igor-geo injoignable)`));
  }
}

/** The asker's headers and body, the rest decided by the door. */
export function forwardTo(relay: GeoRelay, req: Request, res: Response, prefix: string, level: GeoLevel, who: string, owner?: string): void {
  const at = geoPath(req.originalUrl, prefix);
  if (!at) {
    res.status(404).json({ error: "not found" });
    return;
  }
  if (!METHODS.has(req.method)) {
    res.status(405).json({ error: "méthode refusée" });
    return;
  }
  void relay.forward({
    method: req.method, path: at.path, query: at.query, headers: req.headers,
    body: Buffer.isBuffer(req.body) ? req.body : undefined, level, who, base: prefix, ...(owner ? { owner } : {}),
  }, res);
}

export interface GeoSiteOptions {
  roles: readonly Role[];
  trustedProxies: readonly string[];
  relay: GeoRelay;
  /** Where the router is mounted, as the browser writes it ("/site/geo/"). */
  prefix?: string;
  log?: (line: string) => void;
}

/** The browser's door: mounted at /site/geo, behind the portal. */
export function createGeoSiteRouter(options: GeoSiteOptions): Router {
  const log = options.log ?? ((line: string) => console.log(line));
  const prefix = options.prefix ?? "/site/geo/";
  const router = Router();
  type Asked = Request & { role?: Role; user?: string };
  router.use((req: Asked, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    const who = identityOf(req, options.trustedProxies);
    if (!who) {
      res.status(401).json({ error: "not signed in" });
      return;
    }
    const role = roleOf(options.roles, who);
    if (!role || role.geo === "none") {
      log(`[geo] ${who.user}: REFUSED the map (${role ? `role ${role.name}` : "no role"})`);
      res.status(403).json({ error: "accès à la carte refusé pour ce rôle" });
      return;
    }
    // A page of the site sets this header itself; a form of another site cannot.
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return;
    }
    req.role = role;
    req.user = who.user;
    next();
  });
  router.use(raw({ type: () => true, limit: GEO_MAX_BODY }));
  router.use((req: Asked, res: Response) => {
    const level = req.role!.geo === "tout" ? "tout" : "carte"; // « none » was refused above
    forwardTo(options.relay, req, res, prefix, level, `user:${req.user}|${req.role!.name}`, req.user);
  });
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "trop gros" : "bad request" });
  });
  return router;
}
