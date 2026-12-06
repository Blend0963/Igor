/** Les sources affichées d'un lecteur, réglées depuis les applications : droit, validation, écriture sur chaque tuile. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { DashboardWriter } from "./dashboard-writer.js";
import type { Dashboard } from "./router.js";
import { sourceOps, SOURCES_PAR_FENETRE } from "./app-sources.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }], dashboards: ["igor-admin"] },
  { name: "tablette", device: true, views: ["commandes"], dashboards: ["igor-admin"] },
  { name: "autoradio", device: true, read: ["sensor.*"], dashboards: ["igor-admin"] },
] });
const VP = "media_player.videoprojecteur";
const SOURCES = ["HDMI 1", "HDMI 2", "Wi-Fi", "USB"];
const STATES = [
  { entity_id: VP, state: "on", attributes: { friendly_name: "Vidéoprojecteur", source: "HDMI 1", source_list: SOURCES } },
  { entity_id: "media_player.cache", state: "on", attributes: { source_list: SOURCES } },
  { entity_id: "media_player.etrange", state: "on", attributes: { source_list: ["HDMI 1", "Box<1>", " USB", "A\u0007"] } },
  { entity_id: "media_player.autre", state: "on", attributes: { source_list: SOURCES } },
  { entity_id: "light.a", state: "on", attributes: {} },
];
type Obj = Record<string, unknown>;
const wall = (cards: unknown[]) => ({ type: "custom:igor-wall", columns: [{ cards }] });
const fresh = (): Record<string, Dashboard & Obj> => ({
  "igor-admin": { title: "Igor", kiosk_mode: { hide: true }, views: [
    { path: "commandes", cards: [wall([
      { type: "custom:igor-tiles-card", size: "big", tiles: [{ entity: "light.a" }, { entity: VP, name: "Vidéoprojecteur", icon: "mdi:projector", sources: { "HDMI 2": "Console", "USB": "USB" } }, { entity: "media_player.etrange" }] },
    ])] },
    { path: "cachee", cards: [wall([{ type: "custom:igor-tiles-card", tiles: [{ entity: "media_player.autre" }] }])] },
  ] },
  // Un autre tableau (le mur du salon) : sa tuile du même lecteur suit aussi.
  "igor-salon": { title: "Salon", views: [{ path: "salon", cards: [wall([{ grow: 1, card: { type: "custom:igor-tiles-card", tiles: [{ entity: VP }] } }])] }] },
});
const tileOf = (d: Dashboard, view: number, card: number, tile: number): Obj => {
  const c = ((d.views[view] as Obj).cards as Obj[])[0].columns as { cards: Obj[] }[];
  const raw = c[0].cards[card];
  return ((("card" in raw ? raw.card : raw) as Obj).tiles as Obj[])[tile];
};

describe("sourceOps", () => {
  it("une opération par tuile du lecteur, dans l'ordre de source_list, en gardant les noms déjà donnés", () => {
    const d = fresh()["igor-admin"];
    const ops = sourceOps(d, VP, ["HDMI 1", "HDMI 2"], {}, SOURCES);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ op: "set-tile-sources", index: 1, at: { view: "commandes", column: 0, card: 0 }, sources: { "HDMI 1": "HDMI 1", "HDMI 2": "Console" } });
    expect(Object.keys((ops[0] as { sources: Obj }).sources)).toEqual(["HDMI 1", "HDMI 2"]);
    const renamed = sourceOps(d, VP, ["USB", "HDMI 1"], { "HDMI 1": "Box" }, SOURCES)[0] as { sources: Obj };
    expect(renamed.sources).toEqual({ "HDMI 1": "Box", "USB": "USB" });
    expect(Object.keys(renamed.sources)).toEqual(["HDMI 1", "USB"]);
    expect(sourceOps(d, "media_player.cache", ["HDMI 1"], {}, SOURCES)).toEqual([]);
  });
});

describe("POST /site/app/sources", () => {
  let stored = fresh();
  let haDown = false, refreshed = 0;
  const ask = async (m: readonly Obj[]) => m.map((q) => {
    if (q.type === "lovelace/config") return structuredClone(stored[q.url_path as string]);
    if (q.type === "lovelace/config/save") { stored[q.url_path as string] = structuredClone(q.config as Dashboard & Obj); return null; }
    return undefined;
  });
  const read = async (name: string) => (await ask([{ type: "lovelace/config", url_path: name }]))[0] as Dashboard;
  const ha = { states: async () => { if (haDown) throw new Error("down"); return structuredClone(STATES); }, call: async () => undefined } as never;
  const dashboards = async () => new Map(Object.entries(structuredClone(stored)));
  let b: Bench, bare: Bench;
  beforeEach(() => { stored = fresh(); haDown = false; refreshed = 0; });
  beforeAll(async () => {
    const editor = { read, writer: new DashboardWriter({ ask, dir: mkdtempSync(join(tmpdir(), "igor-src-")) }), refresh: () => { refreshed++; } };
    b = await bench(ROLES, { ha, dashboards, editor });
    bare = await bench(ROLES, { ha, dashboards, editor: { read, refresh: () => {} } });
  });
  afterAll(() => { b.close(); bare.close(); });

  it("la tablette (sans administration) masque des sources : chaque tuile du lecteur, sur les tableaux de son rôle, est réécrite", async () => {
    const tab = await b.device("tablette");
    const res = await tab("POST", "/sources", { entity_id: VP, visibles: ["HDMI 1", "HDMI 2"] });
    expect([res.status, await res.json()]).toEqual([200, { ok: true, tuiles: 1 }]);
    const admin = tileOf(stored["igor-admin"], 0, 0, 1);
    expect(admin).toEqual({ entity: VP, name: "Vidéoprojecteur", icon: "mdi:projector", sources: { "HDMI 1": "HDMI 1", "HDMI 2": "Console" } });
    // Le mur du salon n'est pas dans les tableaux de la tablette : il n'est pas touché.
    expect(stored["igor-salon"]).toEqual(fresh()["igor-salon"]);
    expect(tileOf(stored["igor-admin"], 0, 0, 0)).toEqual({ entity: "light.a" });
    expect(stored["igor-admin"].kiosk_mode).toEqual({ hide: true });
    expect(refreshed).toBeGreaterThan(0);
  });

  it("le téléphone renomme en même temps ; les noms sont nettoyés de leurs espaces", async () => {
    const tel = await b.device("telephone");
    const res = await tel("POST", "/sources", { entity_id: VP, visibles: ["HDMI 2", "HDMI 1"], noms: { "HDMI 1": "  Box  " } });
    expect(res.status).toBe(200);
    expect(tileOf(stored["igor-admin"], 0, 0, 1).sources).toEqual({ "HDMI 1": "Box", "HDMI 2": "Console" });
  });

  it("403 : un rôle qui ne commande pas ce lecteur, ou un lecteur hors des vues de la tablette", async () => {
    const car = await b.device("autoradio");
    expect((await car("POST", "/sources", { entity_id: VP, visibles: ["HDMI 1"] })).status).toBe(403);
    const tab = await b.device("tablette", "Tablette 2");
    expect((await tab("POST", "/sources", { entity_id: "media_player.autre", visibles: ["HDMI 1"] })).status).toBe(403);
    expect(stored).toEqual(fresh());
  });

  it("404 : un lecteur qui n'est sur aucune tuile des tableaux de l'appareil, ou inconnu de Home Assistant", async () => {
    const tel = await b.device("telephone", "Tel 404");
    expect((await tel("POST", "/sources", { entity_id: "media_player.cache", visibles: ["HDMI 1"] })).status).toBe(404);
    expect((await tel("POST", "/sources", { entity_id: "media_player.inconnu", visibles: ["HDMI 1"] })).status).toBe(404);
    expect(stored).toEqual(fresh());
  });

  it("400 : tout ce qui n'est pas une liste propre de sources du lecteur", async () => {
    const tel = await b.device("telephone", "Tel 400");
    const bad: unknown[] = [
      {}, "texte", [VP],
      { entity_id: "light.a", visibles: ["HDMI 1"] },
      { entity_id: "media_player.Videoprojecteur", visibles: ["HDMI 1"] },
      { entity_id: VP, visibles: [] },
      { entity_id: VP, visibles: "HDMI 1" },
      { entity_id: VP, visibles: ["HDMI 9"] },
      { entity_id: VP, visibles: ["HDMI 1", "HDMI 1"] },
      { entity_id: VP, visibles: [1] },
      { entity_id: VP, visibles: Array.from({ length: 21 }, (_, i) => `S${i}`) },
      { entity_id: VP, visibles: ["HDMI 1"], noms: { "HDMI 2": "Console" } },
      { entity_id: VP, visibles: ["HDMI 1"], noms: { "HDMI 1": "x".repeat(41) } },
      { entity_id: VP, visibles: ["HDMI 1"], noms: { "HDMI 1": "<img src=x>" } },
      { entity_id: VP, visibles: ["HDMI 1"], noms: { "HDMI 1": "a\nb" } },
      { entity_id: VP, visibles: ["HDMI 1"], noms: { "HDMI 1": "   " } },
      { entity_id: VP, visibles: ["HDMI 1"], noms: { "HDMI 1": 3 } },
      { entity_id: VP, visibles: ["HDMI 1"], noms: ["Box"] },
      { entity_id: VP, visibles: ["HDMI 1"], autre: true },
      { entity_id: VP, visibles: ["__proto__"] },
    ];
    for (const body of bad) expect([JSON.stringify(body).slice(0, 60), (await tel("POST", "/sources", body)).status]).toEqual([JSON.stringify(body).slice(0, 60), 400]);
    expect(stored).toEqual(fresh());
  });

  it("400 : une source de source_list que l'éditeur refuserait (< >, contrôle, espace en bordure), sans rien écrire", async () => {
    const tel = await b.device("telephone", "Tel etrange");
    for (const v of ["Box<1>", " USB", "A\u0007"]) expect((await tel("POST", "/sources", { entity_id: "media_player.etrange", visibles: [v] })).status).toBe(400);
    expect((await tel("POST", "/sources", { entity_id: "media_player.etrange", visibles: ["HDMI 1"] })).status).toBe(200);
    expect(stored["igor-salon"]).toEqual(fresh()["igor-salon"]);
  });

  it("les refus comptent aussi dans la limite de débit", async () => {
    const tel = await b.device("telephone", "Tel refus");
    for (let i = 0; i < SOURCES_PAR_FENETRE; i++) expect((await tel("POST", "/sources", { entity_id: "media_player.cache", visibles: ["HDMI 1"] })).status).toBe(404);
    expect((await tel("POST", "/sources", { entity_id: VP, visibles: ["HDMI 1"] })).status).toBe(429);
    expect(stored).toEqual(fresh());
  });

  it("502 sans Home Assistant, 503 sans compte d'écriture", async () => {
    const tel = await b.device("telephone", "Tel 502");
    haDown = true;
    expect((await tel("POST", "/sources", { entity_id: VP, visibles: ["HDMI 1"] })).status).toBe(502);
    haDown = false;
    const other = await bare.device("telephone");
    expect((await other("POST", "/sources", { entity_id: VP, visibles: ["HDMI 1"] })).status).toBe(503);
    expect(stored).toEqual(fresh());
  });

  it(`429 au-delà de ${SOURCES_PAR_FENETRE} réglages en dix minutes, par appareil`, async () => {
    const tel = await b.device("telephone", "Tel 429");
    for (let i = 0; i < SOURCES_PAR_FENETRE; i++) expect((await tel("POST", "/sources", { entity_id: VP, visibles: [SOURCES[i % 4]] })).status).toBe(200);
    expect((await tel("POST", "/sources", { entity_id: VP, visibles: ["HDMI 1"] })).status).toBe(429);
    b.advance(10 * 60_000 + 1);
    expect((await tel("POST", "/sources", { entity_id: VP, visibles: ["HDMI 1"] })).status).toBe(200);
  });
});
