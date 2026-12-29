/**
 * The site's gateway: the only way from the site to Home Assistant.
 *
 *   GET  /me       who you are, your role, your pages
 *   GET  /states   the entities your role may read, nothing else
 *   POST /service  one service on named entities, if your role lists it
 *   GET  /dashboards, /dashboard/:name   the dashboards your role may open
 *   GET  /icon/:name   the drawing of an icon ("mdi:home", or "mdi.home": the wall's proxy refuses ":" in a path)
 *
 * Home Assistant is never reachable from outside: the site holds the one
 * connection and lets through, role by role, what is written in the roles
 * file. Everything else is refused, and every refusal and every call is
 * logged with the user's name.
 */
import { demandeDuSite } from "../pieces/portes.js";
import type { DemandePieces } from "../pieces/demande.js";
import type { Composition } from "../pieces/schema.js";
import { Router, json, type Request, type Response, type NextFunction } from "express";
import { identityOf } from "./identity.js";
import { canCall, canRead, roleOf, type Identity, type Role } from "./roles.js";
import type { HaAsk } from "./ha-ws.js";
import type { DeviceRegistry } from "./devices.js";
import type { DeviceMessages } from "./device-messages.js";
import { deviceAdminRoutes } from "./devices-admin.js";
import { editorRoutes, type EditorOptions } from "./editor-routes.js";
import { siteSettingsRouter } from "./settings-keys.js";
import { reglagesMurRouter, type ReglagesMurDeps } from "./reglages-mur-routes.js";
import type { GeoRelay } from "./geo-relay.js";
import { catalogue, parsePick, sceneQuestion, SCENE_SYSTEM } from "./scene.js";
import { answerPhrase, type Phrase, type PhraseQuota } from "../llm/phrase.js";
import { siteLieuRoutes } from "./app-lieu.js";
import type { PhraseLieu } from "../llm/phrase-lieu.js";
import { siteMontreRoutes, type MontreOptions } from "./app-montre.js";
import { siteBureauRoutes, type Bureau } from "./app-bureau.js";
import express from "express";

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
  /** With `wantResponse`, resolves to what the service answers (a forecast, a journal). */
  call(domain: string, service: string, entityIds: string[], data: Record<string, unknown>, wantResponse?: boolean): Promise<unknown>;
  /** The states of these entities since `start` (ISO), as Home Assistant's REST history gives them. */
  history?(start: string, entityIds: string[]): Promise<unknown>;
  /** A picture of Home Assistant's own (a camera's image, a cover), by its /api/… path. */
  picture?(path: string): Promise<{ type: string; body: Buffer }>;
}

/** A dashboard as Home Assistant writes it: a title and views of cards. */
export interface Dashboard {
  title?: string;
  views: unknown[];
}

/** What the gateway needs of Igor to let a visitor talk to him. */
export interface SiteIgor {
  /** `son` : le rôle de la personne a `son` (le propriétaire d'Igor l'a toujours, index.ts). */
  ask(user: string, text: string, droits?: { son?: boolean; pieces?: DemandePieces }): Promise<{ answer: string; actions?: Array<{ kind: string; label: string }>; composition?: Composition }>;
  /** A short judgement of the model (which cards answer); undefined when it fails. */
  judge?(system: string, user: string): Promise<string | undefined>;
  transcribe?(audio: Buffer, mime: string): Promise<string>;
  speak?(text: string): Promise<Buffer>;
}

export interface SiteOptions {
  roles: readonly Role[];
  /** Dashboards by address ("igor-wall"), as they are now. */
  dashboards?: () => Promise<ReadonlyMap<string, Dashboard>>;
  /** The drawing (an SVG path, 24 × 24) of an icon, or undefined. */
  icon?: (name: string) => string | undefined;
  /** Igor himself: asked in words, he answers in words. */
  igor?: SiteIgor;
  /** Questions to Home Assistant's WebSocket (long statistics). */
  ask?: HaAsk;
  /** A theme's variables, as CSS, by its name; the site's own theme when the name is unknown or unset. */
  themeCss?: (name?: string, dashboard?: string) => string;
  trustedProxies: readonly string[];
  /** The editor of dashboards (site/editor-routes.ts); without it, its routes answer 503. */
  editor?: EditorOptions;
  /** Paired devices (site/devices.ts); without it, the owner's page of devices answers 404. */
  devices?: DeviceRegistry;
  /** What the devices are sent and report (site/device-messages.ts): the page shows their state and sends a test. */
  messages?: DeviceMessages;
  ha: HaGate;
  /** igor-geo (site/geo-relay.ts) : les clés des services de « Réglages d'Igor » (site/settings-keys.ts). */
  geo?: GeoRelay;
  /**
   * La phrase d'Igor (llm/phrase.ts) : quelques mots sur des données du web,
   * sans outil ni conversation, avec son quota propre. Sans elle, /igor/phrase répond 503.
   */
  phrase?: { say: Phrase; quota: PhraseQuota };
  /** Quelques mots sur un lieu touché (llm/phrase-lieu.ts) ; sans elle, /igor/lieu n'existe pas. */
  lieu?: PhraseLieu;
  /**
   * Les routes du cœur (coeur.ts) : /reglages/coeur, /reglages/ha, /fils, /memoire, /rappels, /couts.
   * Montées avant /reglages (les clés des services), qui répond 404 au reste.
   */
  coeur?: (router: Router) => void;
  /** La montre (site/app-montre.ts) : le carnet de la personne connectée, en lecture et gestes. */
  montre?: MontreOptions;
  /** « Réglages d'Igor › Le mur » (site/reglages-mur-routes.ts) : la mémoire du mur, quand il est branché. */
  reglagesMur?: Pick<ReglagesMurDeps, "memoire" | "proprietaire" | "compteur">;
  /** « Retrouver mon téléphone » pour la personne connectée (site/app-bureau.ts) : /bureau/telephone… */
  bureau?: Bureau;
  log?: (line: string) => void;
}

export const ID = /^[a-z_]+\.[a-z0-9_]+$/;
/** Keys that would aim a call at something the role's list cannot vouch for. */
export const TARGET_KEYS = ["entity_id", "target", "area_id", "device_id", "floor_id", "label_id"];
/** Attributes that carry a key to something else (a camera's stream token). */
export const SECRET_ATTRIBUTES = ["access_token", "entity_picture"];
/**
 * Services no page of the site may call, whatever a role says, even « * »:
 * they stop or rewrite the house itself. They are done in Home Assistant.
 */
export const NEVER = /^(hassio\.|homeassistant\.(stop|restart|reload_all|reload_core_config|set_location)$|shell_command\.|python_script\.|pyscript\.|recorder\.|backup\.|system_log\.|logger\.|persistent_notification\.dismiss_all$|nives\.dns_rule$)/;
/** Services that only read: allowed on what the role may read. */
const READ_SERVICES = ["weather.get_forecasts"];
const PICTURE_PATH = /^\/api\/(camera_proxy|media_player_proxy|image_proxy)\//;
const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/;

/** A state as the site gives it: no key to anything, pictures by the gateway's own address (`base`). */
function publicState(s: SiteState, base = "/site/api"): SiteState {
  const attributes = Object.fromEntries(Object.entries(s.attributes ?? {}).filter(([k]) => !SECRET_ATTRIBUTES.includes(k)));
  const picture = s.attributes?.entity_picture;
  if (typeof picture === "string") {
    if (PICTURE_PATH.test(picture)) attributes.entity_picture = `${base}/picture/${s.entity_id}?v=${encodeURIComponent(s.last_updated)}`;
    else if (/^https:\/\//.test(picture)) attributes.entity_picture = picture;
  }
  return { ...s, attributes };
}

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
  router.use(siteApiRoutes(options));
  return router;
}

/**
 * The gateway's routes, once `req.role` (and `req.who`) are set: by the portal's identity
 * above, or by the wall's session (site/mur-router.ts, which mounts them under its /api).
 * `base` is the address they are mounted at (the pictures' address).
 */
export function siteApiRoutes(options: SiteOptions, base = "/site/api"): Router {
  const log = options.log ?? ((line: string) => console.log(line));
  const router = Router();

  const noDashboards: ReadonlyMap<string, Dashboard> = new Map();
  const dashboards = () => (options.dashboards ? options.dashboards().catch(() => noDashboards) : Promise.resolve(noDashboards));
  const allowed = (role: Role, all: ReadonlyMap<string, Dashboard>) =>
    role.dashboards.filter((d) => all.has(d)).map((d) => ({ url_path: d, title: all.get(d)!.title ?? d }));

  router.get("/me", async (req: Asked, res: Response) => {
    res.json({
      user: req.who!.user,
      name: req.who!.name ?? req.who!.user,
      role: req.role!.name,
      pages: req.role!.pages,
      dashboards: allowed(req.role!, await dashboards()),
      home: req.role!.home ?? null,
      home_narrow: req.role!.home_narrow ?? null,
      edit: options.editor?.writer ? req.role!.edit : [],
      talk: req.role!.talk && !!options.igor,
      voice: req.role!.talk && !!options.igor?.transcribe,
    });
  });

  router.get("/dashboards", async (req: Asked, res: Response) => {
    res.json(allowed(req.role!, await dashboards()));
  });

  router.get("/dashboard/:name", async (req: Asked, res: Response) => {
    const name = String(req.params.name);
    const dashboard = req.role!.dashboards.includes(name) ? (await dashboards()).get(name) : undefined;
    if (!dashboard) {
      // Unknown and forbidden look the same: the names of the others stay unknown.
      res.status(404).json({ error: "not found" });
      return;
    }
    res.json(dashboard);
  });

  router.get("/theme.css", (req: Asked, res: Response) => {
    res.type("text/css").send(options.themeCss?.(req.role!.theme, typeof req.query.d === "string" ? req.query.d : undefined) ?? "");
  });

  // Talking to Igor. He answers in words; the screen is then given the cards,
  // among those of the visitor's own dashboards, that answer the question.
  const mayTalk = (req: Asked, res: Response): boolean => {
    if (req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return false;
    }
    if (!req.role!.talk || !options.igor) {
      res.status(403).json({ error: "not allowed" });
      return false;
    }
    return true;
  };

  router.post("/igor/ask", json({ limit: "16kb" }), async (req: Asked, res: Response) => {
    if (!mayTalk(req, res)) return;
    const text = typeof (req.body as { text?: unknown })?.text === "string" ? (req.body as { text: string }).text.trim() : "";
    if (!text || text.length > 2000) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    try {
      // Les pièces d'Igor : seulement si la page annonce ce qu'elle dessine (X-Igor-Pieces).
      const pieces = req.headers["x-igor-pieces"] ? demandeDuSite({ entete: req.headers["x-igor-pieces"], personne: req.who!.user, role: req.role!, cartes: catalogue(await dashboards(), req.role!.dashboards) }) : undefined;
      const said = await options.igor!.ask(req.who!.user, text, { son: req.role!.son, ...(pieces ? { pieces } : {}) });
      log(`[site] ${req.who!.user} (${req.role!.name}): asked Igor`);
      let scene: unknown[] = [];
      if (options.igor!.judge && said.answer) {
        const cards = catalogue(await dashboards(), req.role!.dashboards);
        if (cards.length) scene = parsePick(await options.igor!.judge(SCENE_SYSTEM, sceneQuestion(text, said.answer, cards)), cards).map((c) => c.config);
      }
      res.json({ answer: said.answer, actions: said.actions ?? [], scene, ...(said.composition ? { composition: said.composition } : {}) });
    } catch {
      res.status(502).json({ error: "igor unavailable" });
    }
  });

  // Ce que la carte demande sur des données du web (fiche d'un lieu, gare, randonnée) :
  // jamais un tour d'Igor, aucun outil, rien de gardé (llm/phrase.ts).
  router.post("/igor/phrase", json({ limit: "32kb" }), async (req: Asked, res: Response) => {
    if (req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ ok: false, error: "missing X-Igor-Site" });
      return;
    }
    if (!req.role!.talk) {
      res.status(403).json({ ok: false, error: "not allowed" });
      return;
    }
    if (!options.phrase) {
      res.status(503).json({ ok: false, error: "igor unavailable" });
      return;
    }
    const said = await answerPhrase(options.phrase.say, options.phrase.quota, `user:${req.who!.user}`, req.body);
    // Ni la question ni le contexte dans le journal.
    log(`[site] ${req.who!.user} (${req.role!.name}): phrase ${said.status}`);
    res.status(said.status).json(said.body);
  });

  // Le lieu touché sur la carte (site/app-lieu.ts) : même droit que /igor/phrase.
  siteLieuRoutes(router, { lieu: options.lieu, log });

  router.post("/igor/stt", express.raw({ type: ["audio/*", "application/octet-stream"], limit: "8mb" }), async (req: Asked, res: Response) => {
    if (!mayTalk(req, res)) return;
    if (!options.igor!.transcribe || !Buffer.isBuffer(req.body) || !req.body.length) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    try {
      res.json({ text: await options.igor!.transcribe(req.body, String(req.headers["content-type"] ?? "audio/webm").split(";")[0]) });
    } catch {
      res.status(502).json({ error: "igor unavailable" });
    }
  });

  router.post("/igor/tts", json({ limit: "32kb" }), async (req: Asked, res: Response) => {
    if (!mayTalk(req, res)) return;
    const text = typeof (req.body as { text?: unknown })?.text === "string" ? (req.body as { text: string }).text.trim().slice(0, 1500) : "";
    if (!options.igor!.speak || !text) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    try {
      res.setHeader("Content-Type", "audio/mpeg");
      res.send(await options.igor!.speak(text));
    } catch {
      res.status(502).json({ error: "igor unavailable" });
    }
  });

  // Icons are the same for everyone and never change: the browser keeps them.
  // "mdi.home" is read as "mdi:home": the proxy in front of the wall refuses ":" (and "%3A") in a path.
  router.get("/icon/:name", (req: Asked, res: Response) => {
    const name = String(req.params.name);
    const path = /^[a-z]+[:.][a-z0-9-]+$/.test(name) ? options.icon?.(name.replace(".", ":")) : undefined;
    if (!path) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.setHeader("Cache-Control", "private, max-age=604800, immutable");
    res.json({ path });
  });

  router.get("/states", async (req: Asked, res: Response) => {
    try {
      const all = await options.ha.states();
      res.json(all.filter((s) => canRead(req.role!, s.entity_id)).map((s) => publicState(s, base)));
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
    const body = (req.body ?? {}) as { service?: unknown; entity_id?: unknown; data?: unknown; return_response?: unknown };
    const service = typeof body.service === "string" ? body.service : "";
    const asked = body.entity_id === undefined || body.entity_id === null ? [] : Array.isArray(body.entity_id) ? body.entity_id : [body.entity_id];
    const entities = asked.filter((e): e is string => typeof e === "string");
    const data = body.data === undefined ? {} : body.data;
    const wellFormed =
      ID.test(service) &&
      entities.length <= 50 &&
      entities.length === asked.length &&
      entities.every((e) => ID.test(e)) &&
      typeof data === "object" &&
      data !== null &&
      !Array.isArray(data) &&
      !TARGET_KEYS.some((k) => k in (data as object));
    if (!wellFormed) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const reads = READ_SERVICES.includes(service) && entities.length > 0 && entities.every((e) => canRead(req.role!, e));
    // Les mises à jour de Home Assistant ont un seul chemin, avec confirmation (/site/app/maj, site/app-maj.ts) :
    // jamais par ici, quel que soit le rôle. Aucune page ni carte du site ne s'en sert.
    const isUpdate = service.startsWith("update.") || entities.some((e) => e.startsWith("update."));
    if (isUpdate || NEVER.test(service) || (!reads && !canCall(req.role!, service, entities))) {
      log(`[site] ${req.who!.user} (${req.role!.name}): REFUSED ${service} on ${entities.join(",") || "(no entity)"}`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const [domain, name] = service.split(".");
    try {
      const wantResponse = body.return_response === true;
      const response = await options.ha.call(domain, name, entities, data as Record<string, unknown>, wantResponse);
      // What only reads is asked again and again by the cards: not worth a line each time.
      if (!wantResponse) log(`[site] ${req.who!.user} (${req.role!.name}): ${service} on ${entities.join(",") || "(no entity)"}`);
      res.json(wantResponse ? { ok: true, response: response ?? null } : { ok: true });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  /** The entity ids of a query, all readable by the role, or undefined. */
  const readable = (role: Role, ids: unknown): string[] | undefined => {
    const list = (Array.isArray(ids) ? ids : typeof ids === "string" ? ids.split(",") : []).filter((e): e is string => typeof e === "string" && ID.test(e));
    const asked = Array.isArray(ids) ? ids.length : typeof ids === "string" ? ids.split(",").length : 0;
    return list.length > 0 && list.length <= 50 && list.length === asked && list.every((e) => canRead(role, e)) ? list : undefined;
  };

  // The past of what the role may read: the charts.
  router.get("/history", async (req: Asked, res: Response) => {
    const start = String(req.query.start ?? "");
    const ids = readable(req.role!, req.query.ids);
    if (!ISO.test(start) || !options.ha.history) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!ids) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    try {
      res.json(await options.ha.history(start, ids));
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  // Two questions of the recorder, by name: nothing else of the WebSocket.
  router.post("/recorder", json({ limit: "16kb" }), async (req: Asked, res: Response) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const stats = b.type === "recorder/statistics_during_period";
    if ((!stats && b.type !== "history/history_during_period") || typeof b.start_time !== "string" || !ISO.test(b.start_time) || !options.ask) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const ids = readable(req.role!, stats ? b.statistic_ids : b.entity_ids);
    if (!ids) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const end = typeof b.end_time === "string" && ISO.test(b.end_time) ? { end_time: b.end_time } : {};
    const message = stats
      ? { type: b.type, start_time: b.start_time, ...end, statistic_ids: ids, period: ["5minute", "hour", "day", "week", "month"].includes(String(b.period)) ? b.period : "hour", types: (Array.isArray(b.types) ? b.types : ["mean"]).filter((x) => ["mean", "min", "max", "sum", "state", "change", "last_reset"].includes(String(x))) }
      : { type: b.type, start_time: b.start_time, ...end, entity_ids: ids, minimal_response: b.minimal_response === true, no_attributes: b.no_attributes !== false, significant_changes_only: b.significant_changes_only === true };
    try {
      const [answer] = await options.ask([message]);
      res.json(answer ?? {});
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  // A camera's image, a record's cover: fetched by the gateway, for who may read the entity.
  router.get("/picture/:entity", async (req: Asked, res: Response) => {
    const id = String(req.params.entity);
    if (!ID.test(id) || !canRead(req.role!, id) || !options.ha.picture) {
      res.status(404).json({ error: "not found" });
      return;
    }
    try {
      const state = (await options.ha.states()).find((s) => s.entity_id === id);
      const path = state?.attributes?.entity_picture;
      if (typeof path !== "string" || !PICTURE_PATH.test(path)) {
        res.status(404).json({ error: "not found" });
        return;
      }
      const picture = await options.ha.picture(path);
      // Only an image leaves, whatever Home Assistant sent.
      if (!/^image\/(jpeg|png|webp|gif)$/.test(picture.type.split(";")[0].trim())) {
        res.status(404).json({ error: "not found" });
        return;
      }
      res.setHeader("Content-Type", picture.type);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(picture.body);
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  options.coeur?.(router);
  siteMontreRoutes(router, { montre: options.montre, log });
  siteBureauRoutes(router, { bureau: options.bureau, log });
  deviceAdminRoutes(router, options.devices, options.roles, log, options.messages);
  // « Réglages d'Igor » : le même droit que la page « Appareils » (site/settings-keys.ts).
  if (options.reglagesMur) router.use("/reglages/mur", reglagesMurRouter({ ...options.reglagesMur, log }));
  router.use("/reglages", siteSettingsRouter({ relay: options.geo, ha: options.ha, ...(options.reglagesMur ? { proprietaire: options.reglagesMur.proprietaire as () => string | undefined } : {}), log }));
  router.use("/editeur", json({ limit: "64kb" }));
  editorRoutes(router, {
    editor: options.editor,
    mayEdit: (req, name) => !(req as Asked).role!.device && (req as Asked).role!.edit.includes(name),
    bodyOf: (req) => (req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : undefined),
    who: (req) => `${(req as Asked).who!.user} (${(req as Asked).role!.name})`,
    siteHeader: true,
    log,
  });

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not found" });
  });

  return router;
}
