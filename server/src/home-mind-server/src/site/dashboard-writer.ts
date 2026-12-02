/**
 * Saving a dashboard to Home Assistant, from the editor (site/editor.ts).
 *
 * Through Home Assistant's WebSocket (`lovelace/config/save`), with a token
 * of its own: saving a dashboard needs an administrator of Home Assistant,
 * which the site's reading account is not, by choice. Before each save the
 * version it replaces is kept on disk (the last 30), so « undo » can put it
 * back.
 */
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HaAsk } from "./ha-ws.js";
import type { Dashboard } from "./router.js";

const NAME = /^igor-[a-z0-9-]{1,40}$/;

export interface WriterOptions {
  /** A conversation with Home Assistant made with the WRITING token. */
  ask: HaAsk;
  /** Where the versions are kept; without it, no undo (tests). */
  dir?: string;
  keep?: number;
  maxBytes?: number;
  now?: () => number;
}

export class DashboardWriter {
  private readonly keep: number;
  private readonly maxBytes: number;
  private readonly now: () => number;
  /** Two saves in the same millisecond still make two versions, in order. */
  private seq = 0;

  constructor(private readonly opts: WriterOptions) {
    this.keep = opts.keep ?? 30;
    this.maxBytes = opts.maxBytes ?? 512 * 1024;
    this.now = opts.now ?? Date.now;
  }

  /** Saves `next` in place of `current`, keeping `current` as the version to go back to. */
  async save(name: string, current: Dashboard, next: Dashboard): Promise<{ ok: true } | { ok: false; error: "too large" | "refused" }> {
    if (!NAME.test(name)) return { ok: false, error: "refused" };
    if (Buffer.byteLength(JSON.stringify(next)) > this.maxBytes) return { ok: false, error: "too large" };
    if (!(await this.send(name, next))) return { ok: false, error: "refused" };
    this.remember(name, current);
    return { ok: true };
  }

  /** Puts back the last version kept (`current` is what is there now, for the record). */
  async undo(name: string, current: Dashboard): Promise<{ ok: true; config: Dashboard } | { ok: false; error: "nothing" | "refused" }> {
    void current;
    const folder = this.folder(name);
    const files = folder && existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith(".json")).sort() : [];
    const last = files.at(-1);
    if (!folder || !last) return { ok: false, error: "nothing" };
    const config = JSON.parse(readFileSync(join(folder, last), "utf8")) as Dashboard;
    if (!(await this.send(name, config))) return { ok: false, error: "refused" };
    rmSync(join(folder, last), { force: true });
    return { ok: true, config };
  }

  private async send(name: string, config: Dashboard): Promise<boolean> {
    try {
      const [answer] = await this.opts.ask([{ type: "lovelace/config/save", url_path: name, config }]);
      // A question Home Assistant refuses comes back undefined (site/ha-ws.ts); a save answers null.
      return answer !== undefined;
    } catch {
      return false;
    }
  }

  private folder(name: string): string | undefined {
    return this.opts.dir && NAME.test(name) ? join(this.opts.dir, name) : undefined;
  }

  private remember(name: string, config: Dashboard): void {
    const folder = this.folder(name);
    if (!folder) return;
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const file = join(folder, `${String(this.now()).padStart(15, "0")}-${String(this.seq++ % 1000).padStart(3, "0")}.json`);
    writeFileSync(file, JSON.stringify(config), { mode: 0o600 });
    chmodSync(file, 0o600);
    const files = readdirSync(folder).filter((f) => f.endsWith(".json")).sort();
    for (const old of files.slice(0, Math.max(0, files.length - this.keep))) rmSync(join(folder, old), { force: true });
  }
}
