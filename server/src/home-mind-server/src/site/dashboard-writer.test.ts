import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DashboardWriter } from "./dashboard-writer.js";
import type { Dashboard } from "./router.js";

const v = (title: string): Dashboard => ({ title, views: [{ path: "x", cards: [] }] });
let dirs: string[] = [];
const dir = () => { const d = mkdtempSync(join(tmpdir(), "igor-ed-")); dirs.push(d); return d; };
afterEach(() => { dirs.forEach((d) => rmSync(d, { recursive: true, force: true })); dirs = []; });

describe("saving a dashboard to Home Assistant", () => {
  it("saves with lovelace/config/save and the dashboard's url_path", async () => {
    const sent: unknown[] = [];
    const w = new DashboardWriter({ ask: async (m) => { sent.push(...m); return m.map(() => null); }, dir: dir() });
    expect(await w.save("igor-admin", v("A"), v("B"))).toMatchObject({ ok: true });
    expect(sent).toEqual([{ type: "lovelace/config/save", url_path: "igor-admin", config: v("B") }]);
  });
  it("keeps the version it replaces, 30 at most, readable by its owner only", async () => {
    const d = dir();
    let t = 1_000;
    const w = new DashboardWriter({ ask: async (m) => m.map(() => null), dir: d, now: () => t++ });
    for (let i = 0; i < 35; i++) await w.save("igor-admin", v(`v${i}`), v(`v${i + 1}`));
    const kept = readdirSync(join(d, "igor-admin"));
    expect(kept.length).toBe(30);
    expect(statSync(join(d, "igor-admin", kept[0])).mode & 0o777).toBe(0o600);
  });
  it("undo puts the last one back, then the one before", async () => {
    const saved: Dashboard[] = [];
    const w = new DashboardWriter({ ask: async (m) => { saved.push((m[0] as { config: Dashboard }).config); return [null]; }, dir: dir() });
    await w.save("igor-admin", v("A"), v("B"));
    await w.save("igor-admin", v("B"), v("C"));
    const one = await w.undo("igor-admin", v("C"));
    expect(one).toMatchObject({ ok: true, config: v("B") });
    const two = await w.undo("igor-admin", v("B"));
    expect(two).toMatchObject({ ok: true, config: v("A") });
    expect(saved.at(-1)).toEqual(v("A"));
  });
  it("undo refuses when the dashboard moved on since the save it would undo", async () => {
    const w = new DashboardWriter({ ask: async (m) => m.map(() => null), dir: dir() });
    await w.save("igor-admin", v("A"), v("B"));
    expect(await w.undo("igor-admin", v("changé ailleurs"))).toEqual({ ok: false, error: "moved" });
    expect(await w.undo("igor-admin", v("B"))).toMatchObject({ ok: true, config: v("A") });
  });
  it("nothing to undo", async () => {
    const w = new DashboardWriter({ ask: async (m) => m.map(() => null), dir: dir() });
    expect(await w.undo("igor-admin", v("A"))).toEqual({ ok: false, error: "nothing" });
  });
  it("refuses more than 512 KB, nothing sent", async () => {
    let sent = 0;
    const w = new DashboardWriter({ ask: async (m) => { sent++; return m.map(() => null); }, dir: dir() });
    const big: Dashboard = { views: [{ path: "x", cards: [{ type: "x", text: "a".repeat(600_000) }] }] };
    expect(await w.save("igor-admin", v("A"), big)).toEqual({ ok: false, error: "too large" });
    expect(sent).toBe(0);
  });
  it("Home Assistant refusing is said, and no version is kept", async () => {
    const d = dir();
    const w = new DashboardWriter({ ask: async (m) => m.map(() => undefined), dir: d });
    expect(await w.save("igor-admin", v("A"), v("B"))).toEqual({ ok: false, error: "refused" });
    const failing = new DashboardWriter({ ask: async () => { throw new Error("down"); }, dir: d });
    expect(await failing.save("igor-admin", v("A"), v("B"))).toEqual({ ok: false, error: "refused" });
    expect(await w.undo("igor-admin", v("B"))).toEqual({ ok: false, error: "nothing" });
  });
  it("a name that is not a dashboard's never reaches the disk", async () => {
    const w = new DashboardWriter({ ask: async (m) => m.map(() => null), dir: dir() });
    expect(await w.save("../etc", v("A"), v("B"))).toEqual({ ok: false, error: "refused" });
  });
});
