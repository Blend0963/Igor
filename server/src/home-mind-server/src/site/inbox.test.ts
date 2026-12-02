import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Inbox, type RegistryEntry } from "./inbox.js";
import type { Dashboard } from "./router.js";

const board: Dashboard = { views: [
  { path: "commandes", cards: [{ type: "custom:igor-tiles-card", tiles: [{ entity: "light.salon" }] }] },
  { path: "maison", cards: [] },
] };
const e = (entity_id: string, extra: Partial<RegistryEntry> = {}): RegistryEntry => ({ entity_id, ...extra });
let dirs: string[] = [];
const file = () => { const d = mkdtempSync(join(tmpdir(), "igor-inbox-")); dirs.push(d); return join(d, "inbox.json"); };
afterEach(() => { dirs.forEach((d) => rmSync(d, { recursive: true, force: true })); dirs = []; });
const BASE = [e("light.salon"), e("light.cuisine"), e("sensor.vieux")];

describe("the tray of things to place", () => {
  it("first run knows everything, proposes nothing", () => {
    const inbox = new Inbox({ file: file() });
    expect(inbox.list("igor-admin", BASE, board)).toEqual([]);
  });
  it("a new lamp is proposed for commandes, a new temperature for maison", () => {
    const inbox = new Inbox({ file: file() });
    inbox.list("igor-admin", BASE, board);
    const next = [...BASE, e("light.chambre", { name: "Chambre" }), e("sensor.chambre_t", { device_class: "temperature" }), e("binary_sensor.porte")];
    expect(inbox.list("igor-admin", next, board)).toEqual([
      { entity_id: "light.chambre", name: "Chambre", view: "commandes" },
      { entity_id: "sensor.chambre_t", name: "sensor.chambre_t", view: "maison" },
      { entity_id: "binary_sensor.porte", name: "binary_sensor.porte", view: "commandes" },
    ]);
  });
  it("an entity already on the dashboard is not proposed", () => {
    const inbox = new Inbox({ file: file() });
    inbox.list("igor-admin", [], board);
    expect(inbox.list("igor-admin", [e("light.salon")], board)).toEqual([]);
  });
  it("technical, hidden, browser_mod and other machinery are not proposed", () => {
    const inbox = new Inbox({ file: file() });
    inbox.list("igor-admin", [], board);
    const next = [e("sensor.x", { entity_category: "diagnostic" }), e("switch.y", { hidden: true }), e("light.browser_mod_z"), e("update.a"), e("device_tracker.b"), e("person.c"), e("zone.d"), e("sun.sun")];
    expect(inbox.list("igor-admin", next, board)).toEqual([]);
  });
  it("ignored stays ignored after a restart, per dashboard", () => {
    const f = file();
    const one = new Inbox({ file: f });
    one.list("igor-admin", [], board);
    one.ignore("igor-admin", "light.chambre");
    const again = new Inbox({ file: f });
    expect(again.list("igor-admin", [e("light.chambre")], board)).toEqual([]);
    expect(again.list("igor-pc", [e("light.chambre")], board).map((s) => s.entity_id)).toEqual(["light.chambre"]);
    expect(statSync(f).mode & 0o777).toBe(0o600);
  });
  it("placed or ignored before the first reading floods nothing", () => {
    const inbox = new Inbox({ file: file() });
    inbox.placed("igor-admin", "light.x");
    inbox.ignore("igor-pc", "light.y");
    const many = Array.from({ length: 2000 }, (_, i) => e(`light.l${i}`));
    expect(inbox.list("igor-admin", many, board)).toEqual([]);
    expect(inbox.list("igor-admin", [...many, e("light.x"), e("light.nouvelle")], board).map((s) => s.entity_id)).toEqual(["light.nouvelle"]);
  });
  it("a kept file of the wrong shape starts again, quietly", () => {
    const f = file();
    require("node:fs").writeFileSync(f, "{}");
    const inbox = new Inbox({ file: f });
    expect(inbox.list("igor-admin", [e("light.a")], board)).toEqual([]);
  });
  it("placed is not proposed again", () => {
    const inbox = new Inbox({ file: file() });
    inbox.list("igor-admin", [], board);
    inbox.placed("igor-admin", "light.chambre");
    expect(inbox.list("igor-admin", [e("light.chambre")], board)).toEqual([]);
  });
  it("a dashboard without a commandes view suggests its first view", () => {
    const inbox = new Inbox({ file: file() });
    const only: Dashboard = { views: [{ path: "accueil", cards: [] }] };
    inbox.list("igor-pc", [], only);
    expect(inbox.list("igor-pc", [e("light.chambre")], only)).toEqual([{ entity_id: "light.chambre", name: "light.chambre", view: "accueil" }]);
  });
});
