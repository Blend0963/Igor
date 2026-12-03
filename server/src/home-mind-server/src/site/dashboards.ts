/**
 * The site's dashboards: the very files Home Assistant's raw configuration
 * editor shows, dropped in a folder. `igor-wall.yaml` is the dashboard at
 * /igor-wall. The site runs the same cards with the same configuration; it
 * draws nothing of its own.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import * as mdi from "@mdi/js";
import type { Dashboard } from "./router.js";
import type { HaAsk } from "./ha-ws.js";

const FILE = /^(igor-[a-z0-9-]+)\.(ya?ml|json)$/;

/** Reads every dashboard of a folder; a wrong file is named and skipped. */
export function loadDashboards(dir: string, log: (line: string) => void = console.error): Map<string, Dashboard> {
  const found = new Map<string, Dashboard>();
  for (const file of readdirSync(dir).sort()) {
    const m = FILE.exec(file);
    if (!m) continue;
    try {
      const text = readFileSync(join(dir, file), "utf8");
      const data = (m[2] === "json" ? JSON.parse(text) : parse(text)) as Dashboard | null;
      if (!data || !Array.isArray(data.views) || !data.views.length) throw new Error("no views");
      found.set(m[1], { title: typeof data.title === "string" ? data.title : undefined, views: data.views });
    } catch (err) {
      log(`Site: dashboard ${file} skipped — ${err instanceof Error ? err.message : err}`);
    }
  }
  return found;
}

const NAME = /^igor-[a-z0-9-]+$/;

/**
 * The dashboards as they are in Home Assistant right now: every one whose
 * address begins with « igor- », read through the site's own account. What is
 * changed in Home Assistant shows on the site within a minute. The files of
 * `fallback` fill in for what Home Assistant does not give (or while it is
 * away); the last good answer is kept.
 */
/** The dashboards as they are now; `invalidate()` makes the next call read them again (after the editor saved). */
export type LiveDashboards = (() => Promise<ReadonlyMap<string, Dashboard>>) & { invalidate(): void };

export function liveDashboards(ask: HaAsk, fallback: ReadonlyMap<string, Dashboard> = new Map(), ttlMs = 60000, log: (line: string) => void = console.error): LiveDashboards {
  let known: ReadonlyMap<string, Dashboard> = fallback;
  let at = 0;
  let reading: Promise<ReadonlyMap<string, Dashboard>> | undefined;
  async function read(): Promise<ReadonlyMap<string, Dashboard>> {
    try {
      const [list] = (await ask([{ type: "lovelace/dashboards/list" }])) as [{ url_path?: string; title?: string }[] | undefined];
      const mine = (list ?? []).filter((d) => typeof d.url_path === "string" && NAME.test(d.url_path));
      const configs = (await ask(mine.map((d) => ({ type: "lovelace/config", url_path: d.url_path })))) as ({ title?: string; views?: unknown[] } | undefined)[];
      const next = new Map(fallback);
      mine.forEach((d, i) => {
        const cfg = configs[i];
        if (cfg && Array.isArray(cfg.views) && cfg.views.length) next.set(d.url_path!, { title: cfg.title ?? d.title, views: cfg.views });
      });
      known = next;
    } catch (err) {
      log(`Site: dashboards not read from Home Assistant — ${err instanceof Error ? err.message : err}`);
    }
    at = Date.now();
    return known;
  }
  // Read once at least, or asked again after a save: wait for Home Assistant. Merely old: the copy
  // kept answers at once and a reading starts behind it, so a touch on the tablet (/site/app/service
  // reads what its views show) never waits for Home Assistant's WebSocket once a minute.
  let mustWait = true;
  const refresh = () => (reading ??= read().finally(() => {
    reading = undefined;
    mustWait = false;
  }));
  const live = () => {
    if (Date.now() - at < ttlMs) return Promise.resolve(known);
    if (mustWait) return refresh();
    void refresh();
    return Promise.resolve(known);
  };
  return Object.assign(live, { invalidate: () => { at = 0; mustWait = true; } });
}

/** "mdi:ceiling-light" → the SVG path of the icon, as Home Assistant draws it. */
export function mdiIcon(name: string): string | undefined {
  const m = /^mdi:([a-z0-9-]+)$/.exec(name);
  if (!m) return undefined;
  const key = "mdi" + m[1].split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
  const path = (mdi as Record<string, unknown>)[key];
  return typeof path === "string" ? path : undefined;
}

/**
 * Home Assistant's theme file → the same variables as plain CSS (dark mode):
 * the cards read them exactly as they do inside Home Assistant.
 */
export function themeCss(file: string, fallback = "Igor Journal"): (name?: string) => string {
  const themes = (parse(readFileSync(file, "utf8"), { merge: true }) ?? {}) as Record<string, Record<string, unknown>>;
  const css = new Map<string, string>();
  for (const [name, theme] of Object.entries(themes)) {
    const dark = ((theme.modes as Record<string, unknown> | undefined)?.dark ?? {}) as Record<string, unknown>;
    const lines = Object.entries({ ...theme, ...dark })
      .filter(([k, v]) => /^[a-zA-Z0-9_-]+$/.test(k) && (typeof v === "string" || typeof v === "number") && !/[;{}<]/.test(String(v)))
      .map(([k, v]) => `--${k}:${v};`);
    css.set(name, `:root{${lines.join("")}}`);
  }
  return (name) => css.get(name ?? "") ?? css.get(fallback) ?? "";
}
