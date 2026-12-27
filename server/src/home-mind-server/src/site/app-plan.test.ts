/** Le plan de la maison par un téléphone appairé (/site/app/toile/plan) : la maquette de l'application, et « Placer ». */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { ECRITURES_PAR_MINUTE, FICHIER_PLAN, memoirePlan } from "./mur/plan.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", talk: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }], dashboards: ["igor-admin"], home: "/igor-admin" },
  { name: "tablette", device: true, admin: true, read: ["*"], dashboards: ["igor-admin"], home: "/igor-admin" },
  { name: "muet", device: true, read: ["light.salon"], dashboards: ["igor-admin"] },
  { name: "autoradio", device: true, vehicle: true, talk: true, read: ["sensor.*"], dashboards: ["igor-voiture"] },
  { name: "sans-maison", device: true, read: ["*"], dashboards: [] },
  // Le PC : aucun tableau. L'administrateur est l'appareil personnel de son propriétaire ; le borné n'est qu'un PC.
  { name: "pc", device: true, bureau: true, admin: true, talk: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }] },
  { name: "pc-borne", device: true, bureau: true, talk: true, read: ["light.*"] },
] });
const PLAN = {
  v: 1, cadre: [100, 100, 900, 1300], hauteur: 118, murs: [[100, 100, 146, 1300]],
  meubles: [{ nom: "Canapé", boites: [[400, 300, 460, 600, 0, 74, 1]] }],
  emplacements: { "light.salon": { x: 500, y: 400, z: 165 }, "light.chambre": { x: 500, y: 900, z: 165 }, "igor.voix": { x: 300, y: 300, z: 100 } },
};

describe("le plan de la maison sur le téléphone", () => {
  let dossier: string, b: Bench;
  beforeEach(async () => { dossier = mkdtempSync(path.join(tmpdir(), "plan-app-")); b = await bench(ROLES, {
    plan: memoirePlan(dossier), proprietaire: () => "proprietaire",
    placables: async (lisible) => [{ entite: "light.salon", nom: "Plafonnier", domaine: "light" }, { entite: "light.cave", nom: "Cave", domaine: "light" }].filter((a) => lisible(a.entite)),
  }); });
  afterEach(() => { b.close(); rmSync(dossier, { recursive: true, force: true }); });
  const deposer = () => writeFileSync(path.join(dossier, FICHIER_PLAN), JSON.stringify(PLAN));

  it("rend le plan et la place des appareils, sans cache", async () => {
    deposer();
    const r = await (await b.device("telephone"))("GET", "/toile/plan");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const corps = await r.json() as Record<string, unknown>;
    expect(corps.plan).toEqual(PLAN);
    expect(corps.rev).toMatch(/^[0-9a-f]{16}$/);
    expect(corps.modifiable).toBe(true);
  });
  it("ne montre que les appareils que le rôle lit, et la voix d'Igor qu'à qui lui parle", async () => {
    deposer();
    const { plan } = await (await (await b.device("muet"))("GET", "/toile/plan")).json() as { plan: typeof PLAN };
    expect(Object.keys(plan.emplacements)).toEqual(["light.salon"]);
  });
  it("sans fichier : pas de plan, et ce n'est pas une panne ; déposé ensuite, il arrive", async () => {
    const tel = await b.device("telephone");
    expect(await (await tel("GET", "/toile/plan")).json()).toEqual({ plan: null, modifiable: false });
    deposer();
    expect((await (await tel("GET", "/toile/plan")).json() as { plan: unknown }).plan).toEqual(PLAN);
  });
  it("refuse la voiture, un rôle sans tableau de la maison, et un appareil dont personne ne répond", async () => {
    deposer();
    expect((await (await b.device("autoradio"))("GET", "/toile/plan")).status).toBe(403);
    expect((await (await b.device("sans-maison"))("GET", "/toile/plan")).status).toBe(403);
    expect((await (await b.device("telephone", "Banc", null))("GET", "/toile/plan")).status).toBe(403);
  });
  it("le PC administrateur, sans tableau, lit le plan et le place comme le téléphone ; le PC borné n'a rien (403)", async () => {
    deposer();
    const pc = await b.device("pc");
    const vu = await (await pc("GET", "/toile/plan")).json() as { plan: typeof PLAN; rev: string; modifiable: boolean };
    expect(vu.plan).toEqual(PLAN);
    expect(vu.modifiable).toBe(true);
    expect((await pc("GET", "/toile/plan/appareils")).status).toBe(200);
    const r = await pc("PUT", "/toile/plan", { rev: vu.rev, emplacements: { "light.salon": { x: 520, y: 410, z: 90 } }, meubles: [[[410, 320, 470, 620]]] });
    expect(r.status).toBe(200);
    expect((JSON.parse(readFileSync(path.join(dossier, FICHIER_PLAN), "utf8")) as typeof PLAN).emplacements).toEqual({ "light.salon": { x: 520, y: 410, z: 90 } });
    // Le PC administrateur d'une autre personne lit, sans placer ; celui dont personne ne répond n'a rien.
    const autre = await b.device("pc", "Banc", "Camille");
    const lu = await (await autre("GET", "/toile/plan")).json() as { rev: string; modifiable: boolean };
    expect(lu.modifiable).toBe(false);
    expect((await autre("PUT", "/toile/plan", { rev: lu.rev, emplacements: {}, meubles: [[[410, 320, 470, 620]]] })).status).toBe(403);
    expect((await (await b.device("pc", "Banc", null))("GET", "/toile/plan")).status).toBe(403);
    const avant = readFileSync(path.join(dossier, FICHIER_PLAN), "utf8");
    const borne = await b.device("pc-borne");
    expect((await borne("GET", "/toile/plan")).status).toBe(403);
    expect((await borne("GET", "/toile/plan/appareils")).status).toBe(403);
    expect((await borne("PUT", "/toile/plan", { rev: lu.rev, emplacements: {}, meubles: [[[410, 320, 470, 620]]] })).status).toBe(403);
    expect(readFileSync(path.join(dossier, FICHIER_PLAN), "utf8")).toBe(avant);
  });
  it("sans signature, rien", async () => {
    deposer();
    expect((await fetch(`${b.origin}/site/app/toile/plan`)).status).toBeGreaterThanOrEqual(400);
    expect((await fetch(`${b.origin}/site/app/toile/plan`, { method: "PUT", body: "{}" })).status).toBeGreaterThanOrEqual(400);
  });

  // ----- « Placer » (croquis 208) -----
  const lu = () => JSON.parse(readFileSync(path.join(dossier, FICHIER_PLAN), "utf8")) as typeof PLAN;
  const revision = async (tel: Awaited<ReturnType<Bench["device"]>>) => (await (await tel("GET", "/toile/plan")).json() as { rev: string }).rev;
  const MEUBLES = [[[410, 320, 470, 620]]];
  const corps = (rev: string) => ({ rev, emplacements: { "light.salon": { x: 520.04, y: 410, z: 90 }, "igor.voix": { x: 300, y: 300, z: 100 } }, meubles: MEUBLES });

  it("« Placer » enregistre la place des appareils et des meubles, et rien d'autre", async () => {
    deposer();
    const tel = await b.device("telephone"), avant = await revision(tel);
    const r = await tel("PUT", "/toile/plan", corps(avant));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, rev: await revision(tel) });
    expect(lu()).toEqual({ ...PLAN, meubles: [{ nom: "Canapé", boites: [[410, 320, 470, 620, 0, 74, 1]] }], emplacements: { "light.salon": { x: 520, y: 410, z: 90 }, "igor.voix": { x: 300, y: 300, z: 100 } } });
    // Le plan d'avant ne s'écrase pas : 409.
    expect((await tel("PUT", "/toile/plan", corps(avant))).status).toBe(409);
  });
  it("seul le téléphone du propriétaire d'Igor modifie ; les autres lisent sans pouvoir placer", async () => {
    deposer();
    for (const [role, personne] of [["telephone", "Camille"], ["tablette", "proprietaire"], ["muet", "proprietaire"]] as const) {
      const d = await b.device(role, "Banc", personne);
      const vu = await (await d("GET", "/toile/plan")).json() as { rev: string; modifiable: boolean };
      expect(vu.modifiable).toBe(false);
      expect((await d("PUT", "/toile/plan", corps(vu.rev))).status).toBe(403);
      expect((await d("GET", "/toile/plan/appareils")).status).toBe(403);
    }
    expect((await (await b.device("autoradio"))("PUT", "/toile/plan", corps("x"))).status).toBe(403);
    expect(lu()).toEqual(PLAN);
  });
  it("refuse un corps abîmé, un point hors du plan, et trop d'écritures", async () => {
    deposer();
    const tel = await b.device("telephone"), rev = await revision(tel);
    expect((await tel("PUT", "/toile/plan", { ...corps(rev), murs: [] })).status).toBe(400);
    expect((await tel("PUT", "/toile/plan", { ...corps(rev), meubles: [] })).status).toBe(400);
    expect((await tel("PUT", "/toile/plan", { ...corps(rev), emplacements: { "light.salon": { x: 3000, y: 1, z: 1 } } })).status).toBe(400);
    expect((await tel("PUT", "/toile/plan", { ...corps(rev), emplacements: { "lock.porte": { x: 500, y: 500, z: 1 } } })).status).toBe(400);
    expect(lu()).toEqual(PLAN);
    let r = rev;
    for (let i = 0; i < ECRITURES_PAR_MINUTE; i++) r = (await (await tel("PUT", "/toile/plan", { ...corps(r), emplacements: { "light.salon": { x: 500 + i, y: 400, z: 90 } } })).json() as { rev: string }).rev;
    expect((await tel("PUT", "/toile/plan", corps(r))).status).toBe(429);
    b.advance(61_000);
    expect((await tel("PUT", "/toile/plan", corps(r))).status).toBe(200);
  });
  it("dit ce qui se place, avec la voix d'Igor", async () => {
    deposer();
    const r = await (await b.device("telephone"))("GET", "/toile/plan/appareils");
    expect(await r.json()).toEqual({ appareils: [{ entite: "light.salon", nom: "Plafonnier", domaine: "light" }, { entite: "light.cave", nom: "Cave", domaine: "light" }, { entite: "igor.voix", nom: "Voix d'Igor", domaine: "igor" }] });
  });
});
