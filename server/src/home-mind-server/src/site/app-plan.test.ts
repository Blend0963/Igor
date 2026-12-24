/** Le plan de la maison lu par un téléphone appairé (GET /site/app/toile/plan) : la maquette de l'application. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { FICHIER_PLAN, memoirePlan } from "./mur/plan.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, talk: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }], dashboards: ["igor-admin"], home: "/igor-admin" },
  { name: "muet", device: true, read: ["light.salon"], dashboards: ["igor-admin"] },
  { name: "autoradio", device: true, vehicle: true, talk: true, read: ["sensor.*"], dashboards: ["igor-voiture"] },
  { name: "sans-maison", device: true, read: ["*"], dashboards: [] },
] });
const PLAN = {
  v: 1, cadre: [100, 100, 900, 1300], hauteur: 118, murs: [[100, 100, 146, 1300]],
  meubles: [{ nom: "Canapé", boites: [[400, 300, 460, 600, 0, 74, 1]] }],
  emplacements: { "light.salon": { x: 500, y: 400, z: 165 }, "light.chambre": { x: 500, y: 900, z: 165 }, "igor.voix": { x: 300, y: 300, z: 100 } },
};

describe("le plan de la maison sur le téléphone", () => {
  let dossier: string, b: Bench;
  beforeEach(async () => { dossier = mkdtempSync(path.join(tmpdir(), "plan-app-")); b = await bench(ROLES, { plan: memoirePlan(dossier) }); });
  afterEach(() => { b.close(); rmSync(dossier, { recursive: true, force: true }); });
  const deposer = () => writeFileSync(path.join(dossier, FICHIER_PLAN), JSON.stringify(PLAN));

  it("rend le plan et la place des appareils, en lecture seule, sans cache", async () => {
    deposer();
    const r = await (await b.device("telephone"))("GET", "/toile/plan");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const corps = await r.json() as Record<string, unknown>;
    expect(corps.plan).toEqual(PLAN);
    expect(corps.rev).toMatch(/^[0-9a-f]{16}$/);
    expect(corps.modifiable).toBe(false);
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
  it("sans signature, rien ; et rien ne s'écrit par cette porte", async () => {
    deposer();
    expect((await fetch(`${b.origin}/site/app/toile/plan`)).status).toBeGreaterThanOrEqual(400);
    expect((await (await b.device("telephone"))("PUT", "/toile/plan", { rev: "x", emplacements: {}, meubles: [] })).status).toBe(404);
  });
});
