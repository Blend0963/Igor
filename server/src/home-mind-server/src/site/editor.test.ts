import { describe, expect, it } from "vitest";
import { applyOps, cardPrint, dashboardVersion, type CardAddress, type Op } from "./editor.js";
import type { Dashboard } from "./router.js";

const tiles = () => ({ type: "custom:igor-tiles-card", size: "giant", tiles: [{ entity: "light.a", name: "A", tap: "more-info" }, { entity: "light.b", name: "B" }] });
const facts = () => ({ type: "custom:igor-facts-card", title: "état", rows: [{ entity: "sensor.t", name: "t" }] });
const board = (): Dashboard => ({
  title: "Igor",
  views: [
    { title: "Commandes", path: "commandes", type: "panel", cards: [{ type: "custom:igor-wall", kiosk: true, stack_below: 1100, bar: { tabs: true }, columns: [{ cards: [{ grow: true, card: tiles() }] }] }] },
    { title: "Maison", path: "maison", type: "panel", cards: [{ type: "custom:igor-wall", columns: [{ cards: [facts(), { type: "custom:igor-mini-card", entity: "sensor.h" }] }, { cards: [] }] }] },
  ],
});
const at = (view: string, column: number, card: number, d = board()): CardAddress => {
  const v = (d.views as { path: string; cards: { columns: { cards: unknown[] }[] }[] }[]).find((x) => x.path === view)!;
  return { view, column, card, print: cardPrint(v.cards[0].columns[column].cards[card]) };
};
const cardsOf = (d: Dashboard, view: string, column: number) => ((d.views as { path: string; cards: { columns: { cards: unknown[] }[] }[] }[]).find((x) => x.path === view)!.cards[0].columns[column].cards);
const ok = (d: Dashboard, ops: Op[]) => { const r = applyOps(d, ops); if (!r.ok) throw new Error(`${r.error}: ${r.detail}`); return r.config; };

describe("the editor's operations", () => {
  it("adds a tile at the end of a tiles card", () => {
    const next = ok(board(), [{ op: "add-tile", at: at("commandes", 0, 0), entity: "light.chambre", name: "Chambre", icon: "mdi:lamp" }]);
    expect((cardsOf(next, "commandes", 0)[0] as { card: { tiles: unknown[] } }).card.tiles.at(-1)).toEqual({ entity: "light.chambre", name: "Chambre", icon: "mdi:lamp" });
  });
  it("keeps every field it does not know", () => {
    const next = ok(board(), [{ op: "add-tile", at: at("commandes", 0, 0), entity: "light.c" }]);
    const wall = (next.views[0] as { cards: Record<string, unknown>[] }).cards[0];
    expect(wall).toMatchObject({ kiosk: true, stack_below: 1100, bar: { tabs: true } });
    const wrapped = cardsOf(next, "commandes", 0)[0] as { grow: boolean; card: { size: string; tiles: { tap?: string }[] } };
    expect(wrapped.grow).toBe(true);
    expect(wrapped.card.size).toBe("giant");
    expect(wrapped.card.tiles[0].tap).toBe("more-info");
  });
  it("an address that no longer matches is refused", () => {
    const r = applyOps(board(), [{ op: "add-tile", at: { ...at("commandes", 0, 0), print: "000000000000" }, entity: "light.c" }]);
    expect(r).toMatchObject({ ok: false, error: "stale" });
    expect(applyOps(board(), [{ op: "remove-card", at: { view: "maison", column: 0, card: 9, print: "x" } }])).toMatchObject({ ok: false, error: "stale" });
  });
  it("moves a card across columns and views", () => {
    const next = ok(board(), [{ op: "move-card", at: at("maison", 0, 1), to: { view: "maison", column: 1, position: 0 } }]);
    expect(cardsOf(next, "maison", 0).length).toBe(1);
    expect(cardsOf(next, "maison", 1)).toEqual([{ type: "custom:igor-mini-card", entity: "sensor.h" }]);
    const other = ok(board(), [{ op: "move-card", at: at("maison", 0, 0), to: { view: "commandes", column: 0, position: 1 } }]);
    expect(cardsOf(other, "commandes", 0)[1]).toEqual(facts());
  });
  it("moves, removes, renames tiles and sets their icon", () => {
    const a = at("commandes", 0, 0);
    let next = ok(board(), [{ op: "move-tile", at: a, from: 1, to: 0 }]);
    const t = (d: Dashboard) => (cardsOf(d, "commandes", 0)[0] as { card: { tiles: { entity: string; name?: string; icon?: string }[] } }).card.tiles;
    expect(t(next).map((x) => x.entity)).toEqual(["light.b", "light.a"]);
    next = ok(board(), [{ op: "rename-tile", at: a, index: 0, name: "Salon" }, { op: "set-tile-icon", at: a, index: 0, icon: "mdi:sofa" }]);
    expect(t(next)[0]).toMatchObject({ name: "Salon", icon: "mdi:sofa" });
    next = ok(board(), [{ op: "remove-tile", at: a, index: 0 }]);
    expect(t(next).map((x) => x.entity)).toEqual(["light.b"]);
  });
  it("keeps the sources a tile shows, by their names, and forgets them when emptied", () => {
    const a = at("commandes", 0, 0);
    const t = (d: Dashboard) => (cardsOf(d, "commandes", 0)[0] as { card: { tiles: { sources?: Record<string, string> }[] } }).card.tiles;
    let next = ok(board(), [{ op: "set-tile-sources", at: a, index: 0, sources: { "HDMI 1": "Shield", "HDMI 2": "PS5" } }]);
    expect(t(next)[0].sources).toEqual({ "HDMI 1": "Shield", "HDMI 2": "PS5" });
    next = ok(next, [{ op: "set-tile-sources", at: at("commandes", 0, 0, next), index: 0, sources: {} }]);
    expect(t(next)[0].sources).toBeUndefined();
  });
  it("refuses sources that are not short plain names", () => {
    const a = at("commandes", 0, 0);
    expect(applyOps(board(), [{ op: "set-tile-sources", at: a, index: 0, sources: { "HDMI 1": "<img onerror=x>" } }])).toMatchObject({ ok: false, error: "invalid" });
    expect(applyOps(board(), [{ op: "set-tile-sources", at: a, index: 0, sources: { "": "x" } }])).toMatchObject({ ok: false, error: "invalid" });
    const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`S${i}`, `N${i}`]));
    expect(applyOps(board(), [{ op: "set-tile-sources", at: a, index: 0, sources: many }])).toMatchObject({ ok: false, error: "invalid" });
    expect(applyOps(board(), [{ op: "set-tile-sources", at: a, index: 0, sources: ["HDMI 1"] as unknown as Record<string, string> }])).toMatchObject({ ok: false, error: "invalid" });
  });
  it("adds a fact line, adds and removes a card, renames and removes a view", () => {
    let next = ok(board(), [{ op: "add-fact", at: at("maison", 0, 0), entity: "binary_sensor.porte", name: "porte" }]);
    expect((cardsOf(next, "maison", 0)[0] as { rows: unknown[] }).rows.at(-1)).toEqual({ entity: "binary_sensor.porte", name: "porte" });
    next = ok(board(), [{ op: "add-card", view: "maison", column: 1, position: 0, card: { type: "custom:igor-mini-card", entity: "sensor.co2" } }]);
    expect(cardsOf(next, "maison", 1)).toEqual([{ type: "custom:igor-mini-card", entity: "sensor.co2" }]);
    next = ok(board(), [{ op: "remove-card", at: at("maison", 0, 1) }]);
    expect(cardsOf(next, "maison", 0).length).toBe(1);
    next = ok(board(), [{ op: "rename-view", view: "maison", title: "Chez nous" }, { op: "remove-view", view: "commandes" }]);
    expect(next.views.map((v) => (v as { title: string }).title)).toEqual(["Chez nous"]);
  });
  it("adds a view with one empty column", () => {
    const next = ok(board(), [{ op: "add-view", title: "Chambre", path: "chambre" }]);
    expect(next.views.at(-1)).toEqual({ title: "Chambre", path: "chambre", type: "panel", cards: [{ type: "custom:igor-wall", columns: [{ cards: [] }] }] });
  });
  it("refuses a card type the editor does not make", () => {
    expect(applyOps(board(), [{ op: "add-card", view: "maison", column: 0, position: 0, card: { type: "custom:igor-proxmox-card" } }])).toMatchObject({ ok: false, error: "invalid" });
    expect(applyOps(board(), [{ op: "add-card", view: "maison", column: 0, position: 0, card: { type: "custom:igor-mini-card", entity: "pas une entité" } }])).toMatchObject({ ok: false, error: "invalid" });
  });
  it("add-card refuses fields it does not make, at any depth", () => {
    const add = (card: Record<string, unknown>) => applyOps(board(), [{ op: "add-card", view: "maison", column: 1, position: 0, card }]);
    expect(add({ type: "custom:igor-mini-card", entity: "sensor.t", color: '"/><img src=x onerror=alert(1)>' })).toMatchObject({ ok: false, error: "invalid" });
    expect(add({ type: "custom:igor-tiles-card", tiles: [{ entity: "light.a", name: "Lampe", service: "lock.unlock", target: { entity_id: "lock.porte" } }] })).toMatchObject({ ok: false, error: "invalid" });
    expect(add({ type: "custom:igor-facts-card", title: "x", rows: [{ entity: "sensor.t", text: { on: "<b>" } }] })).toMatchObject({ ok: false, error: "invalid" });
    expect(add({ type: "custom:igor-mini-card", entity: "sensor.t", tap_action: { action: "url", url_path: "https://x" } })).toMatchObject({ ok: false, error: "invalid" });
    expect(add({ type: "custom:igor-tiles-card", size: "giant", columns: 3, tiles: [{ entity: "light.a", name: "A", icon: "mdi:lamp" }] })).toMatchObject({ ok: true });
    expect(add({ type: "custom:igor-facts-card", title: "état", rows: [{ entity: "sensor.t", name: "t" }] })).toMatchObject({ ok: true });
    expect(add({ type: "custom:igor-mini-card", entity: "sensor.t", name: "t", icon: "mdi:thermometer" })).toMatchObject({ ok: true });
    expect(add({ type: "custom:igor-tiles-card", size: "énorme", tiles: [] })).toMatchObject({ ok: false, error: "invalid" });
  });
  it("refuses a view path already taken or not [a-z0-9-]", () => {
    expect(applyOps(board(), [{ op: "add-view", title: "x", path: "maison" }])).toMatchObject({ ok: false, error: "invalid" });
    expect(applyOps(board(), [{ op: "add-view", title: "x", path: "Pas bon" }])).toMatchObject({ ok: false, error: "invalid" });
  });
  it("refuses an entity id that is not one", () => {
    expect(applyOps(board(), [{ op: "add-tile", at: at("commandes", 0, 0), entity: "javascript:alert(1)" }])).toMatchObject({ ok: false, error: "invalid" });
  });
  it("all or nothing, and the original is never touched", () => {
    const d = board();
    const before = JSON.stringify(d);
    const r = applyOps(d, [{ op: "add-tile", at: at("commandes", 0, 0, d), entity: "light.c" }, { op: "remove-view", view: "absente" }]);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(d)).toBe(before);
  });
  it("a removed view cannot be the last one", () => {
    expect(applyOps(board(), [{ op: "remove-view", view: "commandes" }, { op: "remove-view", view: "maison" }])).toMatchObject({ ok: false, error: "invalid" });
  });
  it("the version changes with the content and only with it", () => {
    expect(dashboardVersion(board())).toBe(dashboardVersion(board()));
    expect(dashboardVersion(ok(board(), [{ op: "rename-view", view: "maison", title: "y" }]))).not.toBe(dashboardVersion(board()));
  });
});
