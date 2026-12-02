import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { parseRoles } from "./roles.js";
import { createSiteRouter, type Dashboard } from "./router.js";
import { bench, type Bench } from "./app-test-kit.js";
import { DashboardWriter } from "./dashboard-writer.js";
import { Inbox, type RegistryEntry } from "./inbox.js";
import { cardPrint, dashboardVersion } from "./editor.js";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"], dashboards: ["igor-admin", "igor-pc"], edit: ["igor-admin", "igor-pc"] },
  { name: "famille", groups: ["famille"], read: ["light.*"], dashboards: ["igor-admin"] },
  { name: "telephone", device: true, admin: true, read: ["*"], dashboards: ["igor-admin"], edit: ["igor-admin"] },
  { name: "tablette", device: true, views: ["commandes"], dashboards: ["igor-admin"] },
  { name: "autoradio", device: true, read: ["sensor.*"] },
] });
const tiles = { type: "custom:igor-tiles-card", tiles: [{ entity: "light.a" }] };
const fresh = (): Dashboard & Record<string, unknown> => ({ title: "Igor", kiosk_mode: { hide: true }, views: [{ path: "commandes", cards: [{ type: "custom:igor-wall", columns: [{ cards: [tiles] }] }] }] });

describe("the editor's routes", () => {
  let stored: Dashboard & Record<string, unknown>;
  let haRefuses = false, refreshed = 0;
  // A real Home Assistant takes a moment to answer: two screens can be between a read and a save at once.
  const ask = async (m: readonly Record<string, unknown>[]) => { await new Promise((r) => setTimeout(r, 5)); return m.map((q) => {
    if (q.type === "lovelace/config") return structuredClone(stored);
    if (q.type === "lovelace/config/save") { if (haRefuses) return undefined; stored = structuredClone(q.config as typeof stored); return null; }
    return undefined;
  }); };
  const versions = mkdtempSync(join(tmpdir(), "igor-ed-"));
  let registry: RegistryEntry[] = [{ entity_id: "light.a" }];
  const inboxes: Inbox[] = [];
  const editor = () => ({ inbox: (inboxes[inboxes.length] = new Inbox()), registry: async () => registry, read: async (name: string) => (await ask([{ type: "lovelace/config", url_path: name }]))[0] as Dashboard, writer: new DashboardWriter({ ask, dir: versions }), refresh: () => { refreshed++; } });
  let site: Server, base = "", app: Bench, bare: Bench;
  beforeEach(() => { stored = fresh(); haRefuses = false; });
  beforeAll(async () => {
    const e = express();
    e.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], ha: { states: async () => [], call: async () => ({}) } as never, editor: editor() }));
    site = e.listen(0, "127.0.0.1");
    await new Promise((r) => site.once("listening", r));
    base = `http://127.0.0.1:${(site.address() as AddressInfo).port}/site/api`;
    app = await bench(ROLES, { editor: editor() });
    bare = await bench(ROLES, { editor: { read: editor().read, refresh: () => {} } });
  });
  afterAll(() => { site.close(); app.close(); bare.close(); });
  const owner = { "remote-user": "corentin", "remote-groups": "admins" };
  const asSite = (path: string, who: Record<string, string>, body?: unknown) => fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { ...who, ...(body === undefined ? {} : { "content-type": "application/json", "x-igor-site": "1" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const addTile = (version: string) => ({ version, ops: [{ op: "add-tile", at: { view: "commandes", column: 0, card: 0, print: cardPrint(tiles) }, entity: "light.chambre" }] });

  it("the owner and the admin phone may edit igor-admin", async () => {
    const got = (await (await asSite("/editeur/igor-admin", owner)).json()) as { config: Dashboard; version: string };
    expect(got.version).toBe(dashboardVersion(fresh()));
    expect(got.config).toEqual(fresh());
    const res = await asSite("/editeur/igor-admin", owner, addTile(got.version));
    expect(res.status).toBe(200);
    expect(((stored.views[0] as { cards: { columns: { cards: { tiles: unknown[] }[] }[] }[] }).cards[0].columns[0].cards[0].tiles).length).toBe(2);
    expect(stored.kiosk_mode).toEqual({ hide: true });
    const phone = await app.device("telephone");
    const p = (await (await phone("GET", "/editeur/igor-admin")).json()) as { version: string; config: Dashboard };
    const card = (p.config.views[0] as { cards: { columns: { cards: unknown[] }[] }[] }).cards[0].columns[0].cards[0];
    const op = { op: "add-tile", at: { view: "commandes", column: 0, card: 0, print: cardPrint(card) }, entity: "light.bureau" };
    expect((await phone("POST", "/editeur/igor-admin", { version: p.version, ops: [op] })).status).toBe(200);
  });
  it("the tablet, the car and a role without edit may not", async () => {
    expect((await asSite("/editeur/igor-admin", { "remote-user": "zoe", "remote-groups": "famille" })).status).toBe(403);
    expect((await (await app.device("tablette"))("GET", "/editeur/igor-admin")).status).toBe(403);
    expect((await (await app.device("autoradio"))("GET", "/editeur/igor-admin")).status).toBe(403);
    expect((await (await app.device("telephone"))("GET", "/editeur/igor-pc")).status).toBe(403);
  });
  it("a stale version is refused, and the current one is given", async () => {
    const res = await asSite("/editeur/igor-admin", owner, addTile("0".repeat(64)));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "stale", version: dashboardVersion(fresh()) });
    expect(stored).toEqual(fresh());
  });
  it("an operation that does not hold is 400", async () => {
    const res = await asSite("/editeur/igor-admin", owner, { version: dashboardVersion(fresh()), ops: [{ op: "add-view", title: "x", path: "commandes" }] });
    expect(res.status).toBe(400);
  });
  it("Home Assistant refusing gives 502 and keeps nothing", async () => {
    haRefuses = true;
    const res = await asSite("/editeur/igor-admin", owner, addTile(dashboardVersion(fresh())));
    expect(res.status).toBe(502);
    expect(stored).toEqual(fresh());
  });
  it("after a save the dashboards are read again", async () => {
    const before = refreshed;
    await asSite("/editeur/igor-admin", owner, addTile(dashboardVersion(fresh())));
    expect(refreshed).toBe(before + 1);
  });
  it("undo undoes the last save, and only if nothing moved on since", async () => {
    const after = (await (await asSite("/editeur/igor-admin", owner, addTile(dashboardVersion(fresh())))).json()) as { version: string };
    expect(stored).not.toEqual(fresh());
    // Someone changed it since (another screen, or Home Assistant itself): undo would erase that, refused.
    const changed = structuredClone(stored);
    (changed.views[0] as { title?: string }).title = "changé ailleurs";
    const keep = stored;
    stored = changed;
    expect((await asSite("/editeur/igor-admin/annuler", owner, { version: after.version })).status).toBe(409);
    stored = keep;
    expect((await asSite("/editeur/igor-admin/annuler", owner, { version: "0".repeat(64) })).status).toBe(409);
    const res = await asSite("/editeur/igor-admin/annuler", owner, { version: after.version });
    expect(res.status).toBe(200);
    expect(stored).toEqual(fresh());
  });
  it("two screens saving at once: one wins, the other is told, nothing is lost silently", async () => {
    const v0 = dashboardVersion(fresh());
    const rename = (title: string) => asSite("/editeur/igor-admin", owner, { version: v0, ops: [{ op: "add-view", title, path: title }] });
    const [a, b] = await Promise.all([rename("una"), rename("dos")]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });
  it("the site's form needs X-Igor-Site", async () => {
    const res = await fetch(base + "/editeur/igor-admin", { method: "POST", headers: { ...owner, "content-type": "application/json" }, body: JSON.stringify(addTile(dashboardVersion(fresh()))) });
    expect(res.status).toBe(400);
  });
  it("the tray proposes what appeared since, and forgets what is ignored or placed", async () => {
    registry = [{ entity_id: "light.a" }];
    expect(await (await asSite("/editeur/igor-admin/a-ranger", owner)).json()).toEqual([]);
    registry = [{ entity_id: "light.a" }, { entity_id: "light.veilleuse", name: "Veilleuse" }, { entity_id: "light.bureau" }];
    expect(await (await asSite("/editeur/igor-admin/a-ranger", owner)).json()).toEqual([
      { entity_id: "light.veilleuse", name: "Veilleuse", view: "commandes" }, { entity_id: "light.bureau", name: "light.bureau", view: "commandes" },
    ]);
    expect((await asSite("/editeur/igor-admin/a-ranger/ignorer", owner, { entity_id: "light.bureau" })).status).toBe(200);
    const op = { op: "add-tile", at: { view: "commandes", column: 0, card: 0, print: cardPrint(tiles) }, entity: "light.veilleuse" };
    expect((await asSite("/editeur/igor-admin", owner, { version: dashboardVersion(fresh()), ops: [op] })).status).toBe(200);
    expect(await (await asSite("/editeur/igor-admin/a-ranger", owner)).json()).toEqual([]);
    expect((await asSite("/editeur/igor-admin/a-ranger/ignorer", owner, { entity_id: "pas une entité" })).status).toBe(400);
  });
  it("the tray is for who may edit", async () => {
    expect((await asSite("/editeur/igor-admin/a-ranger", { "remote-user": "zoe", "remote-groups": "famille" })).status).toBe(403);
  });
  it("no writer, 503", async () => {
    const phone = await bare.device("telephone");
    expect((await phone("GET", "/editeur/igor-admin")).status).toBe(503);
  });
});
