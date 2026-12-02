/**
 * The editor's operations on a dashboard (the one dashboard every screen
 * shows): add, move, remove, rename. Pure: a configuration in, a new one out,
 * all or nothing, and every field an operation does not know is kept.
 *
 * A dashboard here is the shape of Igor's: views, each one `igor-wall` card
 * holding columns of cards; a card may be wrapped as `{ grow, card }`.
 * A card is aimed at by its place AND a print of its content: if another
 * screen changed it meanwhile, the print no longer matches and the operation
 * is refused, never applied somewhere else.
 */
import { createHash } from "node:crypto";
import type { Dashboard } from "./router.js";

export interface CardAddress {
  view: string;
  column: number;
  card: number;
  /** cardPrint() of the card aimed at. */
  print: string;
}

export type Op =
  | { op: "add-tile"; at: CardAddress; entity: string; name?: string; icon?: string }
  | { op: "remove-tile"; at: CardAddress; index: number }
  | { op: "move-tile"; at: CardAddress; from: number; to: number }
  | { op: "rename-tile"; at: CardAddress; index: number; name: string }
  | { op: "set-tile-icon"; at: CardAddress; index: number; icon: string }
  /** The sources a player's tile shows, real name → name shown ({} forgets them). */
  | { op: "set-tile-sources"; at: CardAddress; index: number; sources: Record<string, string> }
  | { op: "add-card"; view: string; column: number; position: number; card: Record<string, unknown> }
  | { op: "remove-card"; at: CardAddress }
  | { op: "move-card"; at: CardAddress; to: { view: string; column: number; position: number } }
  | { op: "add-fact"; at: CardAddress; entity: string; name?: string }
  | { op: "add-view"; title: string; path: string }
  | { op: "rename-view"; view: string; title: string }
  | { op: "remove-view"; view: string };

export type Applied = { ok: true; config: Dashboard } | { ok: false; error: "stale" | "invalid"; detail: string };

/** The cards the editor makes. Others are moved and removed, never made here. */
const MADE = new Set(["custom:igor-tiles-card", "custom:igor-mini-card", "custom:igor-facts-card"]);
const ENTITY = /^[a-z_]+\.[a-z0-9_]+$/;
const PATH = /^[a-z0-9-]{1,40}$/;
const ICON = /^mdi:[a-z0-9-]{1,64}$/;

type Obj = Record<string, unknown>;
class Refused extends Error {
  constructor(readonly error: "stale" | "invalid", detail: string) {
    super(detail);
  }
}
const invalid = (detail: string): never => {
  throw new Refused("invalid", detail);
};
const stale = (detail: string): never => {
  throw new Refused("stale", detail);
};

const unwrap = (c: unknown): unknown => (c && typeof c === "object" && "card" in (c as Obj) && "grow" in (c as Obj) ? (c as Obj).card : c);

export function cardPrint(card: unknown): string {
  return createHash("sha256").update(JSON.stringify(unwrap(card)) ?? "").digest("hex").slice(0, 12);
}

export function dashboardVersion(config: Dashboard): string {
  return createHash("sha256").update(JSON.stringify(config)).digest("hex");
}

const text = (s: unknown, max = 60): string => {
  if (typeof s !== "string" || !s.trim() || s.length > max || /[<>\u0000-\u001f]/.test(s)) invalid("text");
  return (s as string).trim();
};
const entity = (s: unknown): string => (typeof s === "string" && ENTITY.test(s) ? s : invalid("entity"));
const index = (n: unknown, length: number, end = false): number =>
  Number.isInteger(n) && (n as number) >= 0 && (n as number) < length + (end ? 1 : 0) ? (n as number) : invalid("index");

function viewOf(config: Dashboard, path: string): Obj {
  const v = config.views.find((x) => !!x && typeof x === "object" && (x as Obj).path === path);
  return (v as Obj) ?? invalid(`view ${path}`);
}
function columnsOf(view: Obj): { cards: unknown[] }[] {
  const wall = Array.isArray(view.cards) ? (view.cards[0] as Obj) : undefined;
  if (!wall || wall.type !== "custom:igor-wall" || !Array.isArray(wall.columns)) return invalid("not an igor-wall view");
  return wall.columns as { cards: unknown[] }[];
}
function columnOf(config: Dashboard, view: string, column: number): unknown[] {
  const columns = columnsOf(viewOf(config, view));
  const c = columns[column];
  if (!c || !Array.isArray(c.cards)) return invalid("column");
  return c.cards;
}
/** Every card list of the dashboard, to find a card wherever earlier operations of the batch moved it. */
function lists(config: Dashboard): unknown[][] {
  const all: unknown[][] = [];
  for (const v of config.views) {
    try {
      for (const c of columnsOf(v as Obj)) if (Array.isArray(c.cards)) all.push(c.cards);
    } catch {
      /* a view that is not igor-wall holds nothing the editor aims at */
    }
  }
  return all;
}
/** Where a card resolved before the batch is now, and the card itself. */
function aim(config: Dashboard, refs: Map<CardAddress, unknown>, at: CardAddress): { list: unknown[]; i: number; card: Obj } {
  const ref = refs.get(at);
  for (const list of lists(config)) {
    const i = list.indexOf(ref);
    if (i >= 0) return { list, i, card: unwrap(ref) as Obj };
  }
  return stale("card removed by an earlier operation");
}
/** Every address of the batch is checked against the dashboard as it was before it: place and print. */
function resolve(config: Dashboard, ops: Op[]): Map<CardAddress, unknown> {
  const refs = new Map<CardAddress, unknown>();
  for (const op of ops) {
    const at = (op as { at?: CardAddress }).at;
    if (!at) continue;
    let list: unknown[];
    try {
      list = columnOf(config, at.view, at.column);
    } catch {
      return stale("place");
    }
    const raw = list[at.card];
    if (raw === undefined || cardPrint(raw) !== at.print) return stale("print");
    refs.set(at, raw);
  }
  return refs;
}
function tilesOf(card: Obj): Obj[] {
  if (card.type !== "custom:igor-tiles-card" || !Array.isArray(card.tiles)) return invalid("not a tiles card");
  return card.tiles as Obj[];
}

/**
 * The fields of each card the editor makes, and nothing else, at any depth:
 * a card is drawn by the screens of the house, so a field the editor does
 * not know (a colour, a service on a tile, an action) could make a screen
 * run what nobody chose.
 */
const SIZES = new Set(["small", "big", "giant"]);
function only(o: unknown, keys: readonly string[], what: string): Obj {
  if (!o || typeof o !== "object" || Array.isArray(o)) return invalid(what);
  for (const k of Object.keys(o as Obj)) if (!keys.includes(k)) invalid(`${what}: field ${k}`);
  return o as Obj;
}
function line(o: unknown, what: string): Obj {
  const l = only(o, ["entity", "name", "icon"], what);
  const out: Obj = { entity: entity(l.entity) };
  if (l.name !== undefined) out.name = text(l.name);
  if (l.icon !== undefined) out.icon = typeof l.icon === "string" && ICON.test(l.icon) ? l.icon : invalid("icon");
  return out;
}
function checkCard(card: unknown): Obj {
  const type = card && typeof card === "object" ? (card as Obj).type : undefined;
  if (!MADE.has(String(type))) return invalid("card type");
  if (type === "custom:igor-mini-card") {
    const { type: _t, ...rest } = only(card, ["type", "entity", "name", "icon"], "card");
    return { type, ...line(rest, "card") };
  }
  if (type === "custom:igor-facts-card") {
    const c = only(card, ["type", "title", "rows"], "card");
    if (!Array.isArray(c.rows) || c.rows.length > 30) invalid("rows");
    const out: Obj = { type, rows: (c.rows as unknown[]).map((r) => line(only(r, ["entity", "name"], "row"), "row")) };
    if (c.title !== undefined) out.title = text(c.title);
    return out;
  }
  const c = only(card, ["type", "size", "columns", "states", "tiles"], "card");
  if (!Array.isArray(c.tiles) || c.tiles.length > 40) invalid("tiles");
  const out: Obj = { type, tiles: (c.tiles as unknown[]).map((t) => line(t, "tile")) };
  if (c.size !== undefined) out.size = SIZES.has(String(c.size)) ? c.size : invalid("size");
  if (c.columns !== undefined) out.columns = Number.isInteger(c.columns) && (c.columns as number) >= 1 && (c.columns as number) <= 6 ? c.columns : invalid("columns");
  if (c.states !== undefined) out.states = typeof c.states === "boolean" ? c.states : invalid("states");
  return out;
}

function apply(config: Dashboard, refs: Map<CardAddress, unknown>, op: Op): void {
  switch (op.op) {
    case "add-tile": {
      const tile: Obj = { entity: entity(op.entity) };
      if (op.name !== undefined) tile.name = text(op.name);
      if (op.icon !== undefined) tile.icon = ICON.test(op.icon) ? op.icon : invalid("icon");
      tilesOf(aim(config, refs, op.at).card).push(tile);
      return;
    }
    case "remove-tile": {
      const tiles = tilesOf(aim(config, refs, op.at).card);
      tiles.splice(index(op.index, tiles.length), 1);
      return;
    }
    case "move-tile": {
      const tiles = tilesOf(aim(config, refs, op.at).card);
      const [t] = tiles.splice(index(op.from, tiles.length), 1);
      tiles.splice(index(op.to, tiles.length, true), 0, t);
      return;
    }
    case "rename-tile": {
      const tiles = tilesOf(aim(config, refs, op.at).card);
      tiles[index(op.index, tiles.length)].name = text(op.name);
      return;
    }
    case "set-tile-icon": {
      const tiles = tilesOf(aim(config, refs, op.at).card);
      tiles[index(op.index, tiles.length)].icon = ICON.test(op.icon) ? op.icon : invalid("icon");
      return;
    }
    case "set-tile-sources": {
      const tiles = tilesOf(aim(config, refs, op.at).card);
      const tile = tiles[index(op.index, tiles.length)];
      const given = op.sources;
      if (!given || typeof given !== "object" || Array.isArray(given)) invalid("sources");
      const pairs = Object.entries(given);
      if (pairs.length > 20) invalid("sources");
      if (!pairs.length) {
        delete tile.sources;
        return;
      }
      tile.sources = Object.fromEntries(pairs.map(([k, v]) => [text(k), text(v)]));
      return;
    }
    case "add-card": {
      const list = columnOf(config, op.view, op.column);
      list.splice(index(op.position, list.length, true), 0, checkCard(op.card));
      return;
    }
    case "remove-card": {
      const { list, i } = aim(config, refs, op.at);
      list.splice(i, 1);
      return;
    }
    case "move-card": {
      const { list, i } = aim(config, refs, op.at);
      const [card] = list.splice(i, 1);
      const to = columnOf(config, op.to.view, op.to.column);
      to.splice(index(op.to.position, to.length, true), 0, card);
      return;
    }
    case "add-fact": {
      const { card } = aim(config, refs, op.at);
      if (card.type !== "custom:igor-facts-card" || !Array.isArray(card.rows)) invalid("not a facts card");
      const row: Obj = { entity: entity(op.entity) };
      if (op.name !== undefined) row.name = text(op.name);
      (card.rows as Obj[]).push(row);
      return;
    }
    case "add-view": {
      if (typeof op.path !== "string" || !PATH.test(op.path)) invalid("view path");
      if (config.views.some((v) => (v as Obj)?.path === op.path)) invalid("view path taken");
      config.views.push({ title: text(op.title), path: op.path, type: "panel", cards: [{ type: "custom:igor-wall", columns: [{ cards: [] }] }] });
      return;
    }
    case "rename-view": {
      viewOf(config, op.view).title = text(op.title);
      return;
    }
    case "remove-view": {
      const v = viewOf(config, op.view);
      if (config.views.length <= 1) invalid("last view");
      config.views.splice(config.views.indexOf(v), 1);
      return;
    }
    default:
      invalid("unknown operation");
  }
}

export function applyOps(config: Dashboard, ops: Op[]): Applied {
  if (!Array.isArray(ops) || ops.length === 0 || ops.length > 50) return { ok: false, error: "invalid", detail: "operations" };
  const next = structuredClone(config);
  try {
    const refs = resolve(next, ops);
    for (const op of ops) apply(next, refs, op);
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.error, detail: e.message };
    return { ok: false, error: "invalid", detail: "malformed operation" };
  }
  return { ok: true, config: next };
}
