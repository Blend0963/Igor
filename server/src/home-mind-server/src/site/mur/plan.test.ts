/* eslint-disable @typescript-eslint/no-explicit-any */
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { ECRITURES_PAR_MINUTE, FICHIER_PLAN, memoirePlan, monterPlan, validerPlan, VOIX_IGOR } from "./plan.js";
import type { Role } from "../roles.js";

/** Un logement inventé : deux pièces, une cloison, une fenêtre en haut. */
const PLAN = {
  v: 1, cadre: [100, 100, 900, 1300], hauteur: 118,
  murs: [[100, 100, 146, 1300], [854, 100, 900, 1300], [146, 100, 300, 146], [700, 100, 854, 146], [146, 1254, 854, 1300], [146, 700, 500, 740]],
  ombres: [[600, 760, 700, 1000]],
  fenetre: [300, 100, 700, 146],
  plante: [780, 220],
  meubles: [{ nom: "Canapé", boites: [[400, 300, 460, 600, 0, 74, 1], [460, 310, 560, 590, 0, 42, 1.12]] }, { nom: "Placard", fixe: true, boites: [[600, 760, 700, 1000, 0, 118, 0.8]] }],
  pieces: [{ nom: "chambre", boite: [146, 740, 854, 1254] }, { nom: "séjour", boite: [146, 146, 854, 740] }],
  emplacements: { "light.essai": { x: 500, y: 400, z: 165 } },
};

let dossier: string, server: Server, url: string;
let ouvert: boolean, verrouille: boolean, invite: boolean, alarme: boolean, proprio: boolean, horloge: number;
let illisibles: Set<string>;
const fichier = () => path.join(dossier, FICHIER_PLAN);
const deposer = (p: unknown = PLAN) => writeFileSync(fichier(), JSON.stringify(p));

beforeEach(() => {
  dossier = mkdtempSync(path.join(tmpdir(), "plan-"));
  ouvert = true; verrouille = false; invite = false; alarme = false; proprio = true; horloge = 1_000_000;
  illisibles = new Set();
  const router = express.Router();
  monterPlan(router, {
    garde: (_q, res) => { if (ouvert) return { role: { name: "mur", wall: true } as unknown as Role, appareil: "mur-1" }; res.status(403).json({ error: "not allowed" }); return undefined; },
    lisible: async () => (id) => !illisibles.has(id),
    appareils: async () => [{ entite: "light.essai", domaine: "light" }, { entite: "light.essai", domaine: "light" }, { entite: "lock.porte", domaine: "lock" }],
    proprietaireDIgor: () => proprio, invite: () => invite, alarme: () => alarme,
    memoire: memoirePlan(dossier), now: () => horloge,
  });
  const app = express();
  app.use((_q: Request, res: Response, next: NextFunction) => { if (verrouille) res.locals.murVerrouille = true; next(); });
  app.use(router);
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/toile/plan`;
});
afterEach(() => { server.close(); rmSync(dossier, { recursive: true, force: true }); });

const lire = async (): Promise<any> => (await fetch(url)).json();
const mettre = (corps: unknown, entetes: Record<string, string> = { "x-igor-site": "1" }) => fetch(url, { method: "PUT", headers: { "content-type": "application/json", ...entetes }, body: JSON.stringify(corps) });
const places = (plan: any) => plan.meubles.map((m: any) => m.boites.map((b: number[]) => b.slice(0, 4)));

describe("le plan de la maison : la lecture", () => {
  it("sans fichier, sans dossier ou fichier abîmé : pas de plan, et ce n'est pas une panne", async () => {
    expect(await lire()).toEqual({ plan: null, modifiable: false });
    writeFileSync(fichier(), "{abîmé");
    expect(await lire()).toEqual({ plan: null, modifiable: false });
    expect(memoirePlan(undefined).lire()).toBeUndefined();
  });

  it("rend le plan déposé, sa révision, et relit un fichier remplacé sans redémarrer", async () => {
    deposer();
    const a = await lire();
    expect(a.plan).toEqual(PLAN);
    expect(a.modifiable).toBe(true);
    deposer({ ...PLAN, plante: undefined });
    utimesSync(fichier(), new Date(), new Date(Date.now() + 5000));
    const b = await lire();
    expect(b.plan.plante).toBeUndefined();
    expect(b.rev).not.toBe(a.rev);
  });

  it("refusée quand la garde refuse ; une entité que le mur ne lit pas n'est pas dite", async () => {
    deposer();
    illisibles.add("light.essai");
    expect((await lire()).plan.emplacements).toEqual({});
    ouvert = false;
    expect((await fetch(url)).status).toBe(403);
  });

  it("n'est pas modifiable pour un autre que le propriétaire, en mode invité, verrouillé ou en alarme", async () => {
    deposer();
    for (const regler of [() => (proprio = false), () => (invite = true), () => (verrouille = true), () => (alarme = true)]) {
      proprio = true; invite = verrouille = alarme = false;
      regler();
      expect((await lire()).modifiable).toBe(false);
    }
  });
});

describe("les appareils à poser", () => {
  it("en une fois, sans doublon ni serrure ; refusés quand la garde refuse", async () => {
    expect(await (await fetch(`${url}/appareils`)).json()).toEqual({ appareils: [{ entite: "light.essai", domaine: "light" }, VOIX_IGOR] });
    ouvert = false;
    expect((await fetch(`${url}/appareils`)).status).toBe(403);
  });
});

describe("le plan de la maison : l'enregistrement", () => {
  it("garde les emplacements et les meubles déplacés, sur disque, et ne touche ni aux murs ni aux hauteurs", async () => {
    deposer();
    const { plan, rev } = await lire();
    const m = places(plan);
    m[0] = m[0].map(([a, b, c, d]: number[]) => [a + 30, b + 10.04, c + 30, d + 10.04]);
    const r = await mettre({ rev, emplacements: { "light.essai": { x: 450.04, y: 380, z: 90 }, "fan.essai": { x: 700, y: 1100, z: 20 } }, meubles: m });
    expect(r.status).toBe(200);
    const disque = JSON.parse(readFileSync(fichier(), "utf8"));
    expect(disque.emplacements).toEqual({ "light.essai": { x: 450, y: 380, z: 90 }, "fan.essai": { x: 700, y: 1100, z: 20 } });
    expect(disque.meubles[0].boites[0]).toEqual([430, 310, 490, 610, 0, 74, 1]);
    expect(disque.murs).toEqual(PLAN.murs);
    expect(statSync(fichier()).mode & 0o777).toBe(0o600);
    expect((await lire()).rev).toBe((await r.json() as any).rev);
  });

  it("refusé hors du propriétaire, en mode invité, verrouillé, en alarme ou sans l'en-tête du site : rien n'est écrit", async () => {
    deposer();
    const { rev, plan } = await lire(), avant = readFileSync(fichier(), "utf8"), corps = { rev, emplacements: {}, meubles: places(plan) };
    proprio = false; expect((await mettre(corps)).status).toBe(403); proprio = true;
    invite = true; expect((await mettre(corps)).status).toBe(403); invite = false;
    verrouille = true; expect((await mettre(corps)).status).toBe(403); verrouille = false;
    alarme = true; expect((await mettre(corps)).status).toBe(403); alarme = false;
    ouvert = false; expect((await mettre(corps)).status).toBe(403); ouvert = true;
    expect((await mettre(corps, {})).status).toBe(400);
    expect(readFileSync(fichier(), "utf8")).toBe(avant);
  });

  it("refuse une entrée hors bornes", async () => {
    deposer();
    const { rev, plan } = await lire(), meubles = places(plan), bon = { rev, emplacements: {}, meubles };
    const E = (e: unknown) => ({ ...bon, emplacements: e });
    const trop = Object.fromEntries(Array.from({ length: 121 }, (_, i) => [`light.l${i}`, { x: 500, y: 400, z: 90 }]));
    const mauvais = [
      {}, { ...bon, murs: [] }, E({ "Light.X": { x: 1, y: 1, z: 1 } }), E({ "lock.porte": { x: 500, y: 400, z: 90 } }), E({ "light.a": { x: 5000, y: 400, z: 90 } }),
      E({ "light.a": { x: 500, y: 400, z: 900 } }), E({ "light.a": { x: "5", y: 400, z: 90 } }), E({ "light.a": { x: 500, y: 400, z: 90, nom: "x" } }), E(trop),
      { ...bon, meubles: [[[0, 0, 5000, 10]]] }, { ...bon, meubles: [] }, { ...bon, meubles: [[[460, 300, 400, 600], meubles[0][1]], meubles[1]] },
      { ...bon, meubles: [[[20, 300, 80, 600], meubles[0][1]], meubles[1]] },
    ];
    for (const m of mauvais) expect((await mettre(m)).status, JSON.stringify(m).slice(0, 120)).toBe(400);
  });

  it("un meuble fixe ne bouge pas ; une entité que le mur ne lit pas garde sa place", async () => {
    deposer();
    illisibles.add("light.essai");
    const { rev, plan } = await lire(), m = places(plan);
    m[1] = [[500, 760, 600, 1000]];
    expect((await mettre({ rev, emplacements: { "light.essai": { x: 300, y: 300, z: 20 } }, meubles: m })).status).toBe(200);
    const d = JSON.parse(readFileSync(fichier(), "utf8"));
    expect(d.meubles[1]).toEqual(PLAN.meubles[1]);
    expect(d.emplacements).toEqual(PLAN.emplacements);
  });

  it("sans plan : 404 ; un plan changé entre-temps : 409", async () => {
    expect((await mettre({ rev: "0".repeat(16), emplacements: {}, meubles: [] })).status).toBe(404);
    deposer();
    const { plan } = await lire();
    expect((await mettre({ rev: "0".repeat(16), emplacements: {}, meubles: places(plan) })).status).toBe(409);
  });

  it("limite les écritures d'un mur", async () => {
    deposer();
    let { rev } = await lire();
    const m = places(PLAN);
    for (let i = 0; i < ECRITURES_PAR_MINUTE; i++) { const r = await mettre({ rev, emplacements: {}, meubles: m }); expect(r.status).toBe(200); rev = ((await r.json()) as any).rev; }
    expect((await mettre({ rev, emplacements: {}, meubles: m })).status).toBe(429);
    horloge += 61_000;
    expect((await mettre({ rev, emplacements: {}, meubles: m })).status).toBe(200);
  });
});

describe("la voix d'Igor (croquis 193) : une pastille du mur, pas une entité de la maison", () => {
  it("se pose, se relit et se retire, même quand la maison ne la connaît pas ; elle n'a aucun jeton", async () => {
    deposer();
    illisibles.add(VOIX_IGOR.entite);
    const { rev, plan } = await lire(), voix = { x: 800, y: 235, z: 90 };
    expect((await mettre({ rev, emplacements: { [VOIX_IGOR.entite]: voix }, meubles: places(plan) })).status).toBe(200);
    const apres = await lire();
    expect(apres.plan.emplacements[VOIX_IGOR.entite]).toEqual(voix);
    expect((await mettre({ rev: apres.rev, emplacements: {}, meubles: places(plan) })).status).toBe(200);
    expect((await lire()).plan.emplacements).toEqual({});
    expect(VOIX_IGOR).not.toHaveProperty("jetons");
  });
  it("elle seule : aucun autre nom de ce genre", async () => {
    deposer();
    const { rev, plan } = await lire();
    for (const id of ["igor.autre", "igor.voix2", "xigor.voix", "igor.voix\n"]) expect((await mettre({ rev, emplacements: { [id]: { x: 800, y: 235, z: 90 } }, meubles: places(plan) })).status, id).toBe(400);
  });
});

describe("le fichier du plan", () => {
  it("est validé strictement", () => {
    expect(validerPlan(PLAN)).toEqual(PLAN);
    for (const x of [null, [], {}, { ...PLAN, v: 2 }, { ...PLAN, autre: 1 }, { ...PLAN, cadre: [0, 0, 10, 10] }, { ...PLAN, murs: [[1, 2, 3]] }, { ...PLAN, murs: Array(81).fill(PLAN.murs[0]) },
      { ...PLAN, murs: [[0, 0, 50, 50]] }, { ...PLAN, meubles: [{ nom: "", boites: [] }] }, { ...PLAN, hauteur: 5000 }, { ...PLAN, plante: [1, 1] }, { ...PLAN, fenetre: [300, 600, 700, 646] }]) expect(validerPlan(x), JSON.stringify(x)?.slice(0, 80)).toBeUndefined();
  });
});
