import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { bench, type Bench } from "./app-test-kit.js";
import { AppareilsVus, NOUVEAU_MS } from "./appareils-vus.js";
import { commandesDe, recomposer } from "./disposition-ecran.js";
import { DashboardWriter } from "./dashboard-writer.js";
import { dashboardVersion } from "./editor.js";
import { parseRoles } from "./roles.js";
import type { Dashboard } from "./router.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }], dashboards: ["igor-admin", "igor-voiture"], home: "/igor-admin" },
  { name: "tablette", device: true, views: ["accueil"], dashboards: ["igor-tablette"], home: "/igor-tablette/accueil" },
  { name: "autoradio", device: true, vehicle: true, dashboards: ["igor-voiture"] },
] });
const mur = (...cards: unknown[]) => [{ type: "custom:igor-wall", columns: [{ cards }] }];
const tuiles = (...tiles: unknown[]) => ({ type: "custom:igor-tiles-card", columns: 3, tiles });
const ADMIN: Dashboard = { title: "Igor", views: [
  { path: "accueil", cards: mur({ type: "custom:igor-weather-card", entity: "weather.ici" }) },
  { path: "commandes", cards: mur(
    { grow: true, card: tuiles({ entity: "light.salon", name: "Salon", sources: { a: "b" } }, { entity: "cover.volet", service: "cover.open_cover" }) },
    tuiles({ entity: "fan.ventilo" }, { alarm: "x", name: "Réveil" }), { type: "custom:igor-facts-card", rows: [{ entity: "lock.entree" }] }) },
] };
const TABLETTE: Dashboard = { views: [{ path: "accueil", cards: mur(tuiles({ entity: "light.salon" })) }, { path: "autre", cards: mur(tuiles({ entity: "light.cave" })) }] };
const MAISON = [
  { nom: "Salon", vraie: true, appareils: [["light.salon", "Salon"], ["light.lampadaire", "Lampadaire"], ["lock.entree", "Entrée"], ["script.cinema", "Cinéma"], ["sensor.t", "Température"]] },
  { nom: "Lampes", vraie: false, appareils: [["light.store", "Store"], ["input_boolean.alarme", "Alarme"]] },
].map((p) => ({ ...p, appareils: p.appareils.map(([entite, nom]) => ({ entite, nom })) }));

describe("recomposer une page de commandes", () => {
  const entites = (d: Dashboard | undefined) => d && commandesDe(d, "commandes").map((c) => c.entite ?? c.nom);
  it("déplace, retire, ajoute, et garde chaque champ qu'il ne connaît pas", () => {
    const d = recomposer(ADMIN, "commandes", ["1.0", "0.0", { entite: "light.lampadaire" }, "1.1"])!;
    expect(entites(d)).toEqual(["fan.ventilo", "light.salon", "light.lampadaire", "Réveil"]);
    expect(JSON.stringify(d)).toContain('"sources":{"a":"b"}');
    expect(JSON.stringify(d)).toContain("igor-facts-card");
    expect(entites(ADMIN)).toEqual(["light.salon", "cover.volet", "fan.ventilo", "Réveil"]);
  });
  it("le même ordre ne change rien, à l'octet", () => {
    expect(dashboardVersion(recomposer(ADMIN, "commandes", ["0.0", "0.1", "1.0", "1.1"])!)).toBe(dashboardVersion(ADMIN));
  });
  it("tout retirer laisse la page en place ; un identifiant inconnu ou doublé est refusé", () => {
    expect(entites(recomposer(ADMIN, "commandes", []))).toEqual([]);
    expect(recomposer(recomposer(ADMIN, "commandes", [])!, "commandes", [{ entite: "light.salon" }])).toBeDefined();
    for (const o of [["9.0"], ["0.0", "0.0"], [{ entite: "pas une entité" }], [null], [3]]) expect(recomposer(ADMIN, "commandes", o)).toBeUndefined();
    expect(recomposer(ADMIN, "accueil", [])).toBeUndefined();
  });
});

describe("les appareils nouveaux", () => {
  it("rien à la première lecture, puis ce qui apparaît, trente jours, même après un redémarrage", () => {
    let t = 1_000; const fichier = join(mkdtempSync(join(tmpdir(), "vus-")), "vus.json");
    const v = new AppareilsVus({ fichier, now: () => t });
    expect(v.noter([]).size).toBe(0);
    expect(v.noter(["light.a"]).size).toBe(0);
    t = 5_000;
    expect([...v.noter(["light.a", "light.b"])]).toEqual([["light.b", 5_000]]);
    const w = new AppareilsVus({ fichier, now: () => t });
    expect([...w.noter(["light.a", "light.b"])]).toEqual([["light.b", 5_000]]);
    t += NOUVEAU_MS;
    expect(w.noter(["light.a", "light.b"]).size).toBe(0);
  });
});

describe("modifier la page Maison depuis le téléphone", () => {
  let b: Bench | undefined;
  afterEach(() => b?.close());
  async function banc(writer = true) {
    const d: Record<string, Dashboard> = { "igor-admin": structuredClone(ADMIN), "igor-tablette": structuredClone(TABLETTE) };
    b = await bench(ROLES, {
      proprietaire: () => "proprietaire", protectedEntities: new Set(["input_boolean.alarme"]),
      dashboards: async () => new Map(Object.entries(d)), piecesMaison: async (lisible) => MAISON.map((p) => ({ ...p, appareils: p.appareils.filter((a) => lisible(a.entite)) })),
      editor: { read: async (n) => d[n], refresh: () => {}, ...(writer ? { writer: new DashboardWriter({ ask: async (m) => m.map((q) => { d[String(q.url_path)] = q.config as Dashboard; return null; }) }) } : {}) },
    });
    return { d, b };
  }
  const lis = (r: Response) => r.json() as Promise<any>;

  it("dit les commandes et leur pièce, ce qui s'ajoute, et les écrans", async () => {
    const { b } = await banc();
    const tel = await b.device("telephone");
    const r = await lis(await tel("GET", "/disposition/igor-admin?vue=commandes"));
    expect(r.version).toBe(dashboardVersion(ADMIN));
    expect(r.commandes).toEqual([
      { id: "0.0", entite: "light.salon", nom: "Salon", piece: "Salon" }, { id: "0.1", entite: "cover.volet", piece: null },
      { id: "1.0", entite: "fan.ventilo", piece: null }, { id: "1.1", nom: "Réveil", piece: null },
    ]);
    // Jamais la serrure, le capteur ni l'entité protégée.
    expect(r.pieces.map((p: any) => [p.nom, p.appareils.map((a: any) => a.entite)])).toEqual([["Salon", ["light.salon", "light.lampadaire", "script.cinema"]], ["Lampes", ["light.store"]]]);
    expect(r.nouveaux).toEqual([]);
    expect(r.ecrans).toEqual([
      { tableau: "igor-tablette", vue: "accueil", nom: "Tablette", borne: true, commandes: 1 },
      { tableau: "igor-admin", vue: "commandes", nom: "Téléphone", borne: false, commandes: 4 },
    ]);
    expect((await lis(await tel("GET", "/disposition/igor-tablette"))).pieces[0].appareils.map((a: any) => a.entite)).toEqual(["light.salon", "light.lampadaire"]);
  });

  it("enregistre, et affiche aussi sur la tablette, qui gagne alors le droit, et rien d'autre", async () => {
    const { b, d } = await banc();
    const tel = await b.device("telephone"), tab = await b.device("tablette");
    const allume = () => tab("POST", "/service", { service: "light.turn_on", entity_id: ["light.lampadaire"], data: {} }).then((r) => r.status);
    expect(await allume()).toBe(403);
    const r = await tel("PUT", "/disposition/igor-admin", { vue: "commandes", version: dashboardVersion(ADMIN), ordre: ["1.0", "0.0", { entite: "light.lampadaire" }], aussi: { "igor-tablette": ["light.lampadaire", "light.salon"] } });
    expect(r.status).toBe(200);
    expect(await lis(r)).toEqual({ version: dashboardVersion(d["igor-admin"]), ailleurs: { "igor-tablette": true } });
    expect(commandesDe(d["igor-admin"], "commandes").map((c) => c.entite)).toEqual(["fan.ventilo", "light.salon", "light.lampadaire"]);
    expect(commandesDe(d["igor-tablette"], "accueil").map((c) => c.entite)).toEqual(["light.salon", "light.lampadaire"]);
    expect(await allume()).toBe(200);
  });

  it("une disposition qui a changé entre-temps n'est pas écrasée", async () => {
    const { b, d } = await banc();
    const tel = await b.device("telephone");
    const r = await tel("PUT", "/disposition/igor-admin", { vue: "commandes", version: "ancienne", ordre: [], aussi: { "igor-tablette": ["light.lampadaire"] } });
    expect(r.status).toBe(409);
    expect(d["igor-admin"]).toEqual(ADMIN);
    expect(d["igor-tablette"]).toEqual(TABLETTE);
  });

  it("refuse une serrure, l'alarme, un inconnu, un script pour la tablette, un écran ou une vue hors de la liste", async () => {
    const { b, d } = await banc();
    const tel = await b.device("telephone"), version = dashboardVersion(ADMIN);
    const met = (corps: object, t = "igor-admin") => tel("PUT", `/disposition/${t}`, { vue: "commandes", version, ordre: ["0.0"], ...corps }).then((r) => r.status);
    for (const entite of ["lock.entree", "input_boolean.alarme", "light.inventee", "sensor.t"]) {
      expect([entite, await met({ ordre: [{ entite }] })]).toEqual([entite, 400]);
      expect([entite, await met({ aussi: { "igor-tablette": [entite] } })]).toEqual([entite, 400]);
    }
    expect(await met({ aussi: { "igor-tablette": ["script.cinema"] } })).toBe(400);
    expect(await met({ aussi: { "igor-voiture": ["light.salon"] } })).toBe(400);
    expect(await met({ vue: "accueil" })).toBe(404);
    expect(await met({ vue: "autre" }, "igor-tablette")).toBe(404);
    expect(await met({}, "igor-voiture")).toBe(404);
    expect(await met({ ordre: "x" })).toBe(400);
    expect(d["igor-admin"]).toEqual(ADMIN);
    expect(d["igor-tablette"]).toEqual(TABLETTE);
  });

  it("propriétaire d'Igor seulement : ni la tablette, ni l'autoradio, ni le téléphone de quelqu'un d'autre", async () => {
    const { b } = await banc();
    for (const e of [await b.device("tablette"), await b.device("autoradio"), await b.device("telephone", "Autre", "invite")]) {
      expect((await e("GET", "/disposition/igor-admin?vue=commandes")).status).toBe(403);
      expect((await e("PUT", "/disposition/igor-tablette", { vue: "accueil", version: "x", ordre: [] })).status).toBe(403);
    }
  });
  it("sans magasin : 503", async () => {
    const { b } = await banc(false);
    expect((await (await b.device("telephone"))("GET", "/disposition/igor-admin?vue=commandes")).status).toBe(503);
  });
});
