/**
 * Les sources affichées d'un lecteur (`media_player`), réglées depuis les
 * applications (la fiche d'options : « Sources affichées › »), derrière la
 * porte signée de app-router.ts :
 *
 *   POST /sources   { entity_id, visibles: [source…], noms?: { source: nom } } → { ok, tuiles }
 *
 * Le réglage est celui de la tuile (`sources` : vrai nom → nom montré, le même
 * que l'éditeur du site écrit par `set-tile-sources`) : il vaut pour tous les
 * écrans. Chaque tuile de ce lecteur, sur les tableaux du rôle, est réécrite,
 * par le compte d'écriture des tableaux (site/dashboard-writer.ts, donc avec
 * l'annulation de l'éditeur) et une écriture à la fois par tableau. Seuls
 * les tableaux du rôle de l'appareil sont touchés.
 *
 * Qui peut écrire : un appareil signé dont le rôle commande déjà ce lecteur
 * (`media_player.select_source` permis par `deviceReach` : les vues de la
 * tablette, les droits d'un administrateur), et seulement pour un lecteur posé
 * sur une tuile des tableaux de ce rôle. Rien d'autre n'est écrit que la clé
 * `sources` de ces tuiles. Les sources doivent être dans `source_list` du
 * lecteur (20 au plus, une au moins), sans `<` `>`, contrôle ni espace en bordure ; un nom fait 1 à 40 caractères, sans
 * caractère de contrôle ni `<` `>`. 30 demandes par appareil en dix minutes, refus compris.
 */
import type { Request, Response, Router } from "express";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { Dashboard, HaGate } from "./router.js";
import type { DeviceReach } from "../llm/device-turn.js";
import type { EditorOptions } from "./editor-routes.js";
import { oneAtATime } from "./editor-routes.js";
import { applyOps, cardPrint, type Op } from "./editor.js";
import { viewsOf } from "./shown.js";

export interface AppSourcesOptions {
  ha: HaGate;
  dashboards?: () => Promise<ReadonlyMap<string, Dashboard>>;
  editor?: EditorOptions;
  reach: (role: Role) => Promise<DeviceReach>;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
  now: () => number;
}

type Signed = Request & { device?: Device; role?: Role };
type Obj = Record<string, unknown>;

const PLAYER = /^media_player\.[a-z0-9_]{1,100}$/;
const BOARD = /^igor-[a-z0-9-]{1,40}$/;
const TILES = "custom:igor-tiles-card";
export const MAX_SOURCES = 20;
export const MAX_NOM = 40;
export const SOURCES_PAR_FENETRE = 30;
const FENETRE_MS = 10 * 60_000;
/** Ce qu'un nom montré ne contient jamais. */
const INTERDIT = /[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

const isObj = (o: unknown): o is Obj => !!o && typeof o === "object" && !Array.isArray(o);
const unwrap = (c: unknown): unknown => (isObj(c) && "card" in c && "grow" in c ? c.card : c);

/**
 * Les opérations de l'éditeur qui donnent à chaque tuile de [entity] les
 * sources [visibles], dans l'ordre de [sourceList] ; un nom pris dans [noms],
 * sinon celui que la tuile donnait déjà, sinon le vrai nom.
 */
export function sourceOps(config: Dashboard, entity: string, visibles: readonly string[], noms: Readonly<Record<string, string>>, sourceList: readonly string[]): Op[] {
  const ordered = sourceList.filter((s) => visibles.includes(s));
  const ops: Op[] = [];
  for (const v of config.views) {
    if (!isObj(v) || typeof v.path !== "string" || !Array.isArray(v.cards)) continue;
    const wall = v.cards[0];
    if (!isObj(wall) || wall.type !== "custom:igor-wall" || !Array.isArray(wall.columns)) continue;
    wall.columns.forEach((col: unknown, c: number) => {
      if (!isObj(col) || !Array.isArray(col.cards)) return;
      col.cards.forEach((raw: unknown, i: number) => {
        const card = unwrap(raw);
        if (!isObj(card) || card.type !== TILES || !Array.isArray(card.tiles)) return;
        card.tiles.forEach((t: unknown, j: number) => {
          if (!isObj(t) || t.entity !== entity) return;
          const before = isObj(t.sources) ? t.sources : {};
          const shown = (s: string) => (Object.hasOwn(noms, s) ? noms[s] : typeof before[s] === "string" && Object.hasOwn(before, s) ? (before[s] as string) : s);
          ops.push({
            op: "set-tile-sources",
            at: { view: v.path as string, column: c, card: i, print: cardPrint(raw) },
            index: j,
            sources: Object.fromEntries(ordered.map((s) => [s, shown(s)])),
          });
        });
      });
    });
  }
  return ops;
}

/** Ce lecteur est-il sur une tuile des vues que ce rôle voit ? */
function onRoleTiles(dashboards: ReadonlyMap<string, Dashboard>, role: Role, entity: string): boolean {
  let found = false;
  const walk = (node: unknown): void => {
    if (found) return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!isObj(node)) return;
    if (node.type === TILES && Array.isArray(node.tiles) && node.tiles.some((t) => isObj(t) && t.entity === entity)) { found = true; return; }
    Object.values(node).forEach(walk);
  };
  for (const name of role.dashboards) {
    const d = dashboards.get(name);
    if (d) viewsOf(d, role).forEach(walk);
  }
  return found;
}

/** Le corps lu strictement ; undefined s'il est refusé. */
function readBody(body: Obj | undefined): { entity: string; visibles: string[]; noms: Record<string, string> } | undefined {
  if (!body) return undefined;
  if (Object.keys(body).some((k) => k !== "entity_id" && k !== "visibles" && k !== "noms")) return undefined;
  const { entity_id: entity, visibles, noms } = body;
  if (typeof entity !== "string" || !PLAYER.test(entity)) return undefined;
  if (!Array.isArray(visibles) || visibles.length < 1 || visibles.length > MAX_SOURCES) return undefined;
  // Le même filtre que `text()` de l'éditeur (editor.ts), qui refuserait sinon l'écriture.
  if (!visibles.every((s): s is string => typeof s === "string" && s.length > 0 && s.length <= 60 && s === s.trim() && !INTERDIT.test(s))) return undefined;
  if (new Set(visibles).size !== visibles.length) return undefined;
  const clean: Record<string, string> = Object.create(null);
  if (noms !== undefined) {
    if (!isObj(noms)) return undefined;
    for (const [k, v] of Object.entries(noms)) {
      if (!visibles.includes(k) || typeof v !== "string") return undefined;
      const n = v.trim();
      if (!n || [...n].length > MAX_NOM || INTERDIT.test(n)) return undefined;
      clean[k] = n;
    }
  }
  return { entity, visibles, noms: clean };
}

export function appSourceRoutes(router: Router, o: AppSourcesOptions): void {
  const counts = new Map<string, number[]>();
  const tooMany = (id: string): boolean => {
    const t = o.now();
    const recent = (counts.get(id) ?? []).filter((x) => t - x < FENETRE_MS);
    if (recent.length >= SOURCES_PAR_FENETRE) { counts.set(id, recent); return true; }
    recent.push(t);
    counts.set(id, recent);
    return false;
  };

  router.post("/sources", async (req: Signed, res: Response) => {
    const who = `${req.device!.id} (${req.role!.name})`;
    const asked = readBody(o.bodyOf(req));
    if (!asked) { res.status(400).json({ error: "bad request" }); return; }
    const { entity, visibles, noms } = asked;
    // Compté avant toute lecture : les refus aussi.
    if (tooMany(req.device!.id)) { res.status(429).json({ error: "too many" }); return; }
    if (!(await o.reach(req.role!)).mayCall("media_player.select_source", [entity])) {
      o.log(`[app] ${who}: REFUSED the sources of ${entity}`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const all = o.dashboards ? await o.dashboards().catch(() => undefined) : undefined;
    if (!all) { res.status(502).json({ error: "dashboards unavailable" }); return; }
    if (!onRoleTiles(all, req.role!, entity)) { res.status(404).json({ error: "no such tile" }); return; }
    let sourceList: string[];
    try {
      const state = (await o.ha.states()).find((s) => s.entity_id === entity);
      if (!state) { res.status(404).json({ error: "no such player" }); return; }
      const list = (state.attributes as Obj | undefined)?.source_list;
      sourceList = Array.isArray(list) ? list.filter((s): s is string => typeof s === "string") : [];
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
      return;
    }
    if (!visibles.every((s) => sourceList.includes(s))) { res.status(400).json({ error: "bad request" }); return; }
    const writer = o.editor?.writer;
    if (!o.editor || !writer) { res.status(503).json({ error: "editor not set up" }); return; }

    let tuiles = 0;
    for (const name of [...all.keys()].filter((n) => BOARD.test(n) && req.role!.dashboards.includes(n))) {
      const outcome = await oneAtATime(name, async (): Promise<"ok" | "fail"> => {
        const config = await o.editor!.read(name).catch(() => undefined);
        if (!config || !Array.isArray(config.views)) return "fail";
        const ops = sourceOps(config, entity, visibles, noms, sourceList);
        if (!ops.length) return "ok";
        const applied = applyOps(config, ops);
        if (!applied.ok) return "fail";
        const saved = await writer.save(name, config, applied.config);
        if (!saved.ok) return "fail";
        tuiles += ops.length;
        return "ok";
      });
      if (outcome === "fail") {
        if (tuiles) o.editor.refresh();
        o.log(`[app] ${who}: sources of ${entity} not saved on ${name}`);
        res.status(502).json({ error: "home assistant unavailable", tuiles });
        return;
      }
    }
    if (tuiles) o.editor.refresh();
    o.log(`[app] ${who}: sources of ${entity} set (${visibles.length} shown, ${tuiles} tiles)`);
    res.json({ ok: true, tuiles });
  });
}
