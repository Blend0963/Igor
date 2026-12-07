/**
 * The editor's routes, the same for the site (people, behind the portal) and
 * for the applications (paired devices, signed requests):
 *
 *   GET  /editeur/:nom           the dashboard as Home Assistant holds it now, and its version
 *   POST /editeur/:nom           { version, ops }: applied to that version only (409 if it moved on)
 *   POST /editeur/:nom/annuler   the version before the last save, put back
 *   GET  /editeur/:nom/a-ranger  what appeared in Home Assistant and is on no card yet (site/inbox.ts)
 *   POST /editeur/:nom/a-ranger/ignorer   { entity_id }: never proposed again for this dashboard
 *
 * The dashboard is always read fresh from Home Assistant (never the site's
 * cache, which keeps only the views), changed by site/editor.ts, and saved by
 * the writing account (site/dashboard-writer.ts).
 */
import type { Request, Response, Router } from "express";
import { applyOps, dashboardVersion, type Op } from "./editor.js";
import type { DashboardWriter } from "./dashboard-writer.js";
import type { Dashboard } from "./router.js";
import type { Inbox, RegistryEntry } from "./inbox.js";

export interface EditorOptions {
  /** The dashboard as Home Assistant holds it now (every field), or undefined. */
  read(name: string): Promise<Dashboard | undefined>;
  /** Without it (no writing token), the editor answers 503 and nothing else changes. */
  writer?: DashboardWriter;
  /** The site's own copy of the dashboards is read again after a save. */
  refresh(): void;
  /** The tray of things to place, and Home Assistant's entities to fill it. */
  inbox?: Inbox;
  registry?(): Promise<RegistryEntry[]>;
}

const ENTITY = /^[a-z_]+\.[a-z0-9_]+$/;
/** The entities an operation puts on the dashboard (so they leave the tray). */
const entitiesPut = (ops: Op[]): string[] =>
  ops.flatMap((o) => ("entity" in o && typeof o.entity === "string" ? [o.entity] : o.op === "add-card" && typeof o.card?.entity === "string" ? [o.card.entity as string] : []));

export interface EditorMount {
  editor?: EditorOptions;
  /** May this request edit this dashboard? */
  mayEdit(req: Request, name: string): boolean;
  /** The request's JSON body, however the router read it. */
  bodyOf(req: Request): Record<string, unknown> | undefined;
  /** Who asked, for the journal. */
  who(req: Request): string;
  /** Requests that change something must carry X-Igor-Site (the site's own pages). */
  siteHeader: boolean;
  log(line: string): void;
}

// One change at a time per dashboard: read, compare, apply, save are one step, or two screens
// saving at once would both be told « done » and the first change would be lost. Shared by every
// way that writes a dashboard (this editor, the players' sources of site/app-sources.ts).
const queues = new Map<string, Promise<unknown>>();
export function oneAtATime<T>(name: string, work: () => Promise<T>): Promise<T> {
  const run = (queues.get(name) ?? Promise.resolve()).catch(() => undefined).then(work);
  queues.set(name, run);
  void run.finally(() => { if (queues.get(name) === run) queues.delete(name); }).catch(() => undefined);
  return run;
}

export function editorRoutes(router: Router, m: EditorMount): void {
  const guard = (req: Request, res: Response, post: boolean): string | undefined => {
    const name = String(req.params.nom ?? "");
    if (!m.mayEdit(req, name)) {
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    if (!m.editor?.writer) {
      res.status(503).json({ error: "editor not set up" });
      return undefined;
    }
    if (post && m.siteHeader && req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return undefined;
    }
    return name;
  };
  const current = async (name: string, res: Response): Promise<Dashboard | undefined> => {
    const config = await m.editor!.read(name).catch(() => undefined);
    if (!config || !Array.isArray(config.views)) res.status(502).json({ error: "home assistant unavailable" });
    return config && Array.isArray(config.views) ? config : undefined;
  };

  router.get("/editeur/:nom", async (req: Request, res: Response) => {
    const name = guard(req, res, false);
    if (!name) return;
    const config = await current(name, res);
    if (config) res.json({ config, version: dashboardVersion(config) });
  });

  router.post("/editeur/:nom", async (req: Request, res: Response) => {
    const name = guard(req, res, true);
    if (!name) return;
    const body = m.bodyOf(req) ?? {};
    await oneAtATime(name, async () => {
      const config = await current(name, res);
      if (!config) return;
      const version = dashboardVersion(config);
      if (body.version !== version) {
        res.status(409).json({ error: "stale", version });
        return;
      }
      const applied = applyOps(config, body.ops as Op[]);
      if (!applied.ok) {
        res.status(applied.error === "stale" ? 409 : 400).json(applied.error === "stale" ? { error: "stale", version } : { error: "invalid", detail: applied.detail });
        return;
      }
      const saved = await m.editor!.writer!.save(name, config, applied.config);
      if (!saved.ok) {
        res.status(saved.error === "too large" ? 413 : 502).json({ error: saved.error });
        return;
      }
      m.editor!.refresh();
      for (const id of entitiesPut(body.ops as Op[])) m.editor!.inbox?.placed(name, id);
      m.log(`[site] ${m.who(req)}: ${name} changed (${(body.ops as Op[]).map((o) => o.op).join(", ")})`);
      res.json({ version: dashboardVersion(applied.config) });
    });
  });

  // Undo: given the version the screen sees, refused (409) if the dashboard moved on since the last save.
  router.post("/editeur/:nom/annuler", async (req: Request, res: Response) => {
    const name = guard(req, res, true);
    if (!name) return;
    const asked = m.bodyOf(req)?.version;
    await oneAtATime(name, async () => {
      const config = await current(name, res);
      if (!config) return;
      const version = dashboardVersion(config);
      if (asked !== version) {
        res.status(409).json({ error: "stale", version });
        return;
      }
      const undone = await m.editor!.writer!.undo(name, config);
      if (!undone.ok) {
        res.status(undone.error === "nothing" ? 404 : undone.error === "moved" ? 409 : 502).json(undone.error === "moved" ? { error: "stale", version } : { error: undone.error });
        return;
      }
      m.editor!.refresh();
      m.log(`[site] ${m.who(req)}: ${name} change undone`);
      res.json({ version: dashboardVersion(undone.config) });
    });
  });

  router.get("/editeur/:nom/a-ranger", async (req: Request, res: Response) => {
    const name = guard(req, res, false);
    if (!name) return;
    if (!m.editor!.inbox || !m.editor!.registry) {
      res.json([]);
      return;
    }
    const config = await current(name, res);
    if (!config) return;
    const all = await m.editor!.registry().catch(() => undefined);
    if (!all) {
      res.status(502).json({ error: "home assistant unavailable" });
      return;
    }
    res.json(m.editor!.inbox.list(name, all, config));
  });

  router.post("/editeur/:nom/a-ranger/ignorer", (req: Request, res: Response) => {
    const name = guard(req, res, true);
    if (!name) return;
    const id = m.bodyOf(req)?.entity_id;
    if (typeof id !== "string" || !ENTITY.test(id)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    m.editor!.inbox?.ignore(name, id);
    res.json({ ok: true });
  });
}
