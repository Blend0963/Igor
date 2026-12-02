/**
 * The tray of things to place (« À ranger »): what appeared in Home Assistant
 * since the editor was first used, and is on no card of the dashboard yet.
 *
 * On its first reading every entity present is « known »: the thousands that
 * exist already never flood the tray. Technical things (diagnostics, hidden,
 * the browser's own, updates…) are never proposed. What the owner ignores or
 * places on a dashboard is remembered for that dashboard, across restarts.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Dashboard } from "./router.js";

export interface RegistryEntry {
  entity_id: string;
  name?: string | null;
  entity_category?: string | null;
  hidden?: boolean;
  /** The class of a sensor ("temperature"), when Home Assistant gives it. */
  device_class?: string | null;
}

export interface Suggestion {
  entity_id: string;
  name: string;
  view: string;
}

interface Kept {
  /** Set by the first reading: until then, marks are kept but nothing is « known » yet. */
  primed: boolean;
  known: string[];
  ignored: Record<string, string[]>;
  placed: Record<string, string[]>;
}

const MACHINERY = new Set(["update", "device_tracker", "person", "zone", "sun", "event", "conversation", "tts", "stt", "wake_word", "ai_task", "assist_satellite"]);
const SWITCHED = new Set(["light", "switch", "fan", "cover", "media_player", "vacuum", "scene", "input_boolean", "binary_sensor", "lock", "climate"]);
const ENTITY = /^([a-z_]+)\.[a-z0-9_]+$/;

export class Inbox {
  private kept: Kept | undefined;

  constructor(private readonly opts: { file?: string } = {}) {
    if (opts.file && existsSync(opts.file)) {
      try {
        const k = JSON.parse(readFileSync(opts.file, "utf8")) as Partial<Kept>;
        const marks = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, string[]>) : {});
        // A file of another shape is started again (nothing floods: the next reading knows everything).
        this.kept = Array.isArray(k.known) ? { primed: k.primed !== false, known: k.known, ignored: marks(k.ignored), placed: marks(k.placed) } : undefined;
      } catch {
        // Unreadable: start again from what exists now (nothing floods the tray).
        this.kept = undefined;
      }
    }
  }

  /** What to place on this dashboard, with the view suggested for each. */
  list(dashboard: string, all: readonly RegistryEntry[], config: Dashboard): Suggestion[] {
    if (!this.kept?.primed) {
      this.kept = { primed: true, known: all.map((e) => e.entity_id), ignored: this.kept?.ignored ?? {}, placed: this.kept?.placed ?? {} };
      this.save();
      return [];
    }
    const known = new Set(this.kept.known);
    const ignored = new Set(this.kept.ignored[dashboard] ?? []);
    const placed = new Set(this.kept.placed[dashboard] ?? []);
    const shown = JSON.stringify(config);
    const views = config.views.map((v) => (v as { path?: unknown })?.path).filter((p): p is string => typeof p === "string");
    const first = views[0] ?? "";
    const suggest = (e: RegistryEntry): string => {
      const domain = ENTITY.exec(e.entity_id)![1];
      if (domain === "sensor" && (e.device_class === "temperature" || e.device_class === "humidity") && views.includes("maison")) return "maison";
      if (SWITCHED.has(domain) && views.includes("commandes")) return "commandes";
      return first;
    };
    return all
      .filter((e) => {
        const m = ENTITY.exec(e.entity_id);
        if (!m || known.has(e.entity_id) || ignored.has(e.entity_id) || placed.has(e.entity_id)) return false;
        if (e.entity_category || e.hidden || MACHINERY.has(m[1]) || e.entity_id.startsWith("light.browser_mod_")) return false;
        return !shown.includes(`"${e.entity_id}"`);
      })
      .map((e) => ({ entity_id: e.entity_id, name: e.name?.trim() || e.entity_id, view: suggest(e) }));
  }

  ignore(dashboard: string, entityId: string): void {
    this.mark("ignored", dashboard, entityId);
  }

  placed(dashboard: string, entityId: string): void {
    this.mark("placed", dashboard, entityId);
  }

  private mark(kind: "ignored" | "placed", dashboard: string, entityId: string): void {
    this.kept ??= { primed: false, known: [], ignored: {}, placed: {} };
    const list = (this.kept[kind][dashboard] ??= []);
    if (!list.includes(entityId)) list.push(entityId);
    this.save();
  }

  private save(): void {
    if (!this.opts.file || !this.kept) return;
    writeFileSync(this.opts.file, JSON.stringify(this.kept), { mode: 0o600 });
    chmodSync(this.opts.file, 0o600);
  }
}
