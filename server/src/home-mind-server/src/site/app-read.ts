/**
 * What the applications' own cards read (contract of 3 December 2026, § 7),
 * behind the signed door of app-router.ts and with the device's reach
 * (`deviceReach`: canRead for an administrator or the car, the views for the
 * tablet):
 *
 *   POST /lire           { service, data } → { resultat }: a closed list of nives' reading services, with their answer
 *   GET  /historique     ?entites=a,b&heures=24 → { series: { id: [[ms, value|state], …] } }
 *   POST /statistiques   { entites, periode, heures } → { series: { id: [[ms, mean, min, max, sum?], …] } }
 *   GET  /image          ?entity=camera.x|image.x → the JPEG or PNG itself
 *   GET  /registre       → { pieces, entites }: rooms, names, icons and devices of what the role reads
 *
 * Home Assistant is asked with the site's own token, which never leaves the
 * server. Nothing read here is written to the journal. Each device reads at
 * most 60 times a minute, all these routes together (429). A news feed is an
 * https address of a public name (publicFeed), even for an administrator.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { Dashboard, HaGate, SiteState } from "./router.js";
import type { HaAsk } from "./ha-ws.js";
import type { DeviceReach } from "../llm/device-turn.js";
import { viewsOf } from "./shown.js";

export interface AppReadOptions {
  ha: HaGate;
  /** Home Assistant's WebSocket (history, statistics, registries); without it those routes answer 503. */
  ask?: HaAsk;
  dashboards?: () => Promise<ReadonlyMap<string, Dashboard>>;
  /** What the device's role reads and drives now (app-router.ts). */
  reach: (role: Role) => Promise<DeviceReach>;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  /** Vrai : cette caméra est masquée (réglage `camera_masque`), aucune image. */
  masquee?: (id: string, etats: readonly SiteState[]) => boolean;
  log: (line: string) => void;
  now: () => number;
}

type Signed = Request & { device?: Device; role?: Role };

const ID = /^[a-z_]+\.[a-z0-9_]+$/;
const MAX_POINTS = 500;
const MAX_ENTITIES = 8;
const IMAGE_MAX = 4 * 1024 * 1024;
const REGISTRY_TTL_MS = 60_000;
/** Reads per device and per minute, all these routes together: the cards' refreshes, not a loop. */
export const READS_PER_MINUTE = 60;
const HOUR = 3_600_000;

const limit = (max: number) => z.number().int().min(1).max(max).optional();
/** Names that never are a public site: Home Assistant would fetch them from inside the house. */
const PRIVATE_NAME = /(^localhost$|\.(local|lan|home|internal|localhost|localdomain|home\.arpa)$)/;

/**
 * A news feed Home Assistant may fetch: https, and a public name (never an
 * address written in figures, v4 or v6, nor a name of the house's network,
 * nor a name without a dot). The address is read as a browser reads it, so
 * « 3232235521 » or « 0x7f.1 » are seen for the addresses they are.
 */
export function publicFeed(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host.startsWith("[") || host.includes(":")) return false;
  if (/^[\d.]+$/.test(host)) return false;
  if (!host.includes(".") || PRIVATE_NAME.test(host)) return false;
  return true;
}
const feed = z.string().max(2000).regex(/^https:\/\/[^\s]+$/).refine(publicFeed, "an https address of a public name");
/** The reading services of nives (services.yaml, __init__.py: supports_response ONLY) and the data each takes. */
export const READ_SERVICES = {
  "nives.journal": z.strictObject({ limit: limit(200) }),
  "nives.news": z.strictObject({ url: feed, limit: limit(50) }),
  "nives.notifications": z.strictObject({ limit: limit(200) }),
  "nives.dns_log": z.strictObject({ limit: limit(500), blocked_only: z.boolean().optional(), search: z.string().max(100).optional() }),
  "nives.dns_map": z.strictObject({ minutes: limit(120) }),
  "nives.net_map": z.strictObject({}),
  "nives.wifi_clients": z.strictObject({}),
  "nives.wifi_scan": z.strictObject({}),
} as const;
type ReadService = keyof typeof READ_SERVICES;

/** At most `max` items, evenly picked, the first and the last always kept. */
export function downsample<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(items[Math.round((i * (items.length - 1)) / (max - 1))]);
  return out;
}

/** The cards a role's views show: whether the journal is there, and the news feeds written there. */
function cardsShown(dashboards: ReadonlyMap<string, Dashboard>, role: Role): { journal: boolean; feeds: Set<string> } {
  const found = { journal: false, feeds: new Set<string>() };
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    const card = node as { type?: unknown; url?: unknown };
    if (card.type === "custom:igor-journal-card") found.journal = true;
    if (card.type === "custom:igor-news-card" && typeof card.url === "string") found.feeds.add(card.url);
    Object.values(node).forEach(walk);
  };
  for (const name of role.dashboards) {
    const dashboard = dashboards.get(name);
    if (dashboard) viewsOf(dashboard, role).forEach(walk);
  }
  return found;
}

/** A number when the state is one, else the state as written. */
const valueOf = (s: unknown): number | string | null => {
  if (typeof s === "number") return Number.isFinite(s) ? s : null;
  if (typeof s !== "string") return null;
  return /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s.trim()) ? Number(s) : s;
};
const msOf = (t: unknown): number | undefined => {
  const ms = typeof t === "number" ? t : typeof t === "string" ? Date.parse(t) : NaN;
  return Number.isFinite(ms) ? Math.round(ms) : undefined;
};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The entity ids of a list, if it is one of 1 to 8 entity ids. */
function entityList(raw: unknown): string[] | undefined {
  const list = typeof raw === "string" ? raw.split(",").map((x) => x.trim()) : Array.isArray(raw) ? raw : undefined;
  if (!list || list.length < 1 || list.length > MAX_ENTITIES || !list.every((e) => typeof e === "string" && ID.test(e))) return undefined;
  return [...new Set(list as string[])];
}

export interface Registry {
  areas: { id: string; nom: string }[];
  entities: Map<string, { piece?: string; nom?: string; icone?: string; appareil?: string; appareil_nom?: string }>;
}

/** Le registre de Home Assistant (zones, appareils, entités), tel quel : chaque porte le coupe à ce que son rôle lit. */
export async function lireRegistre(ask: HaAsk): Promise<Registry> {
  const [areas, devices, display] = await ask([{ type: "config/area_registry/list" }, { type: "config/device_registry/list" }, { type: "config/entity_registry/list_for_display" }]);
  const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
  const deviceInfo = new Map<string, { nom?: string; area?: string }>();
  for (const d of Array.isArray(devices) ? (devices as Record<string, unknown>[]) : []) {
    const id = str(d?.id);
    if (id) deviceInfo.set(id, { nom: str(d.name_by_user) ?? str(d.name), area: str(d.area_id) });
  }
  // The short form (no administrator needed); the long one when Home Assistant does not know it.
  let rows: { id?: string; device?: string; area?: string; name?: string; icon?: string }[];
  const short = display && typeof display === "object" ? (display as { entities?: unknown }).entities : undefined;
  if (Array.isArray(short)) {
    rows = (short as Record<string, unknown>[]).map((e) => ({ id: str(e?.ei), device: str(e?.di), area: str(e?.ai), name: str(e?.en), icon: str(e?.ic) }));
  } else {
    const [long] = await ask([{ type: "config/entity_registry/list" }]);
    if (!Array.isArray(long)) throw new Error("registry not read");
    rows = (long as Record<string, unknown>[])
      .filter((e) => !e?.disabled_by)
      .map((e) => ({ id: str(e?.entity_id), device: str(e?.device_id), area: str(e?.area_id), name: str(e?.name) ?? str(e?.original_name), icon: str(e?.icon) }));
  }
  const entities: Registry["entities"] = new Map();
  for (const r of rows) {
    if (!r.id || !ID.test(r.id)) continue;
    const dev = r.device ? deviceInfo.get(r.device) : undefined;
    const piece = r.area ?? dev?.area;
    entities.set(r.id, {
      ...(piece ? { piece } : {}), ...(r.name ? { nom: r.name } : {}), ...(r.icon ? { icone: r.icon } : {}),
      ...(r.device ? { appareil: r.device } : {}), ...(dev?.nom ? { appareil_nom: dev.nom } : {}),
    });
  }
  const pieces = (Array.isArray(areas) ? (areas as Record<string, unknown>[]) : [])
    .map((a) => ({ id: str(a?.area_id), nom: str(a?.name) }))
    .filter((a): a is { id: string; nom: string } => !!a.id && !!a.nom);
  return { areas: pieces, entities };
}

export function appReadRoutes(router: Router, options: AppReadOptions): void {
  const { log, now } = options;
  const who = (req: Signed) => `${req.device!.id} (${req.role!.name})`;
  const noDashboards: ReadonlyMap<string, Dashboard> = new Map();

  // Each read costs Home Assistant a request: at most READS_PER_MINUTE per device, then 429.
  const reads = new Map<string, number[]>();
  const tooMany = (req: Signed, res: Response): boolean => {
    const t = now();
    const id = req.device!.id;
    const recent = (reads.get(id) ?? []).filter((at) => t - at < 60_000 && at <= t);
    if (recent.length >= READS_PER_MINUTE) {
      reads.set(id, recent);
      res.status(429).json({ error: "too many requests" });
      return true;
    }
    recent.push(t);
    reads.set(id, recent);
    return false;
  };
  for (const path of ["/lire", "/historique", "/statistiques", "/image", "/registre"]) {
    router.use(path, (req: Signed, res: Response, next: () => void) => {
      if (!tooMany(req, res)) next();
    });
  }

  router.post("/lire", async (req: Signed, res: Response) => {
    const body = options.bodyOf(req);
    const service = typeof body?.service === "string" ? body.service : "";
    if (!body) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!Object.hasOwn(READ_SERVICES, service)) {
      log(`[app] ${who(req)}: REFUSED to read ${/^[a-z_]+\.[a-z0-9_]+$/.test(service) ? service : "(no service)"}`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const parsed = READ_SERVICES[service as ReadService].safeParse(body.data === undefined ? {} : body.data);
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const data = parsed.data as Record<string, unknown>;
    const role = req.role!;
    let allowed = role.admin;
    // A role with views reads the journal and the news its views show, and only the feeds written there:
    // any other address would be fetched by Home Assistant from inside the house.
    if (!allowed && role.views && (service === "nives.journal" || service === "nives.news")) {
      const shown = cardsShown(options.dashboards ? await options.dashboards().catch(() => noDashboards) : noDashboards, role);
      allowed = service === "nives.journal" ? shown.journal : shown.feeds.has(String(data.url));
    }
    if (!allowed) {
      log(`[app] ${who(req)}: REFUSED to read ${service}`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    try {
      const answer = await options.ha.call("nives", service.slice("nives.".length), [], data, true);
      res.json({ resultat: answer ?? null });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  /** The ids, all read by the role; else the status to answer. */
  const readable = async (req: Signed, ids: string[]): Promise<true | 403> => {
    const reach = await options.reach(req.role!);
    if (ids.every((id) => reach.mayRead(id))) return true;
    log(`[app] ${who(req)}: REFUSED the past of ${ids.filter((id) => !reach.mayRead(id)).join(",")}`);
    return 403;
  };

  router.get("/historique", async (req: Signed, res: Response) => {
    const ids = entityList(req.query.entites);
    const hoursRaw = req.query.heures === undefined ? "24" : req.query.heures;
    const hours = typeof hoursRaw === "string" && /^\d{1,3}$/.test(hoursRaw) ? Number(hoursRaw) : NaN;
    if (!ids || !(hours >= 1 && hours <= 168)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!options.ask) {
      res.status(503).json({ error: "unavailable" });
      return;
    }
    if ((await readable(req, ids)) !== true) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const end = now();
    try {
      const [answer] = await options.ask([{
        type: "history/history_during_period", start_time: new Date(end - hours * HOUR).toISOString(), end_time: new Date(end).toISOString(),
        entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false,
      }]);
      const got = answer && typeof answer === "object" ? (answer as Record<string, unknown>) : {};
      const series: Record<string, [number, number | string | null][]> = {};
      for (const id of ids) {
        const rows = Array.isArray(got[id]) ? (got[id] as Record<string, unknown>[]) : [];
        const points: [number, number | string | null][] = [];
        for (const r of rows) {
          if (!r || typeof r !== "object") continue;
          // The WebSocket's compressed rows: seconds; the long form (first row sometimes): ISO.
          const t = typeof r.lc === "number" ? r.lc * 1000 : typeof r.lu === "number" ? r.lu * 1000 : msOf(r.last_changed ?? r.last_updated);
          if (t === undefined || !Number.isFinite(t)) continue;
          points.push([Math.round(t), valueOf(r.s ?? r.state)]);
        }
        series[id] = downsample(points, MAX_POINTS);
      }
      res.json({ series });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  const StatsBody = z.strictObject({
    entites: z.array(z.string().regex(ID)).min(1).max(MAX_ENTITIES),
    periode: z.enum(["hour", "day"]),
    heures: z.number().int().min(1).max(2160),
  });
  router.post("/statistiques", async (req: Signed, res: Response) => {
    const parsed = StatsBody.safeParse(options.bodyOf(req));
    if (!parsed.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!options.ask) {
      res.status(503).json({ error: "unavailable" });
      return;
    }
    const ids = [...new Set(parsed.data.entites)];
    if ((await readable(req, ids)) !== true) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const end = now();
    try {
      const [answer] = await options.ask([{
        type: "recorder/statistics_during_period", start_time: new Date(end - parsed.data.heures * HOUR).toISOString(), end_time: new Date(end).toISOString(),
        statistic_ids: ids, period: parsed.data.periode, types: ["mean", "min", "max", "sum"],
      }]);
      const got = answer && typeof answer === "object" ? (answer as Record<string, unknown>) : {};
      const series: Record<string, (number | null)[][]> = {};
      for (const id of ids) {
        const rows = (Array.isArray(got[id]) ? (got[id] as Record<string, unknown>[]) : [])
          .map((r) => ({ at: msOf(r?.start), mean: num(r?.mean), min: num(r?.min), max: num(r?.max), sum: num(r?.sum) }))
          .filter((r): r is { at: number; mean: number | null; min: number | null; max: number | null; sum: number | null } => r.at !== undefined);
        // Too many buckets: merged by consecutive groups (mean of means, lowest min, highest max, last sum).
        const size = Math.ceil(rows.length / MAX_POINTS) || 1;
        const out: (number | null)[][] = [];
        for (let i = 0; i < rows.length; i += size) {
          const group = rows.slice(i, i + size);
          const means = group.map((g) => g.mean).filter((x): x is number => x !== null);
          const mins = group.map((g) => g.min).filter((x): x is number => x !== null);
          const maxs = group.map((g) => g.max).filter((x): x is number => x !== null);
          const sum = group[group.length - 1].sum;
          const point: (number | null)[] = [group[0].at, means.length ? means.reduce((a, b) => a + b, 0) / means.length : null, mins.length ? Math.min(...mins) : null, maxs.length ? Math.max(...maxs) : null];
          if (sum !== null) point.push(sum);
          out.push(point);
        }
        series[id] = out;
      }
      res.json({ series });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  router.get("/image", async (req: Signed, res: Response) => {
    const id = typeof req.query.entity === "string" ? req.query.entity : "";
    if (!ID.test(id) || !/^(camera|image)\./.test(id)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!(await options.reach(req.role!)).mayRead(id)) {
      log(`[app] ${who(req)}: REFUSED the image of ${id}`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (!options.ha.picture) {
      res.status(503).json({ error: "unavailable" });
      return;
    }
    try {
      const etats = await options.ha.states();
      // La caméra réglée comme masquée dans les Réglages : aucune image, ici non plus.
      if (options.masquee?.(id, etats)) {
        res.status(409).json({ error: "masquee" });
        return;
      }
      if (!etats.some((s) => s.entity_id === id)) {
        res.status(404).json({ error: "not found" });
        return;
      }
      // Asked with the site's token (in the request's header, server side): no token of the state's address is used nor given.
      const picture = await options.ha.picture(`/api/${id.startsWith("camera.") ? "camera_proxy" : "image_proxy"}/${id}`);
      const type = picture.type.split(";")[0].trim().toLowerCase();
      if ((type !== "image/jpeg" && type !== "image/png") || picture.body.length > IMAGE_MAX) {
        res.status(502).json({ error: "image refused" });
        return;
      }
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(picture.body);
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  // The registries, read once a minute for every device; each answer is cut to what its role reads.
  let registry: { at: number; value: Promise<Registry> } | undefined;

  router.get("/registre", async (req: Signed, res: Response) => {
    if (!options.ask) {
      res.status(503).json({ error: "unavailable" });
      return;
    }
    const t = now();
    if (!registry || t - registry.at >= REGISTRY_TTL_MS) {
      const value = lireRegistre(options.ask);
      registry = { at: t, value };
      // A failed reading is not kept: the next request asks again.
      value.catch(() => { if (registry?.value === value) registry = undefined; });
    }
    const reading = registry.value;
    try {
      const [read, reach] = await Promise.all([reading, options.reach(req.role!)]);
      const entites: Record<string, object> = {};
      const used = new Set<string>();
      for (const [id, info] of read.entities) {
        if (!reach.mayRead(id)) continue;
        entites[id] = info;
        if (info.piece) used.add(info.piece);
      }
      // An administrator sees every room; any other role, the rooms of what it reads.
      res.json({ pieces: req.role!.admin ? read.areas : read.areas.filter((a) => used.has(a.id)), entites });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });
}
