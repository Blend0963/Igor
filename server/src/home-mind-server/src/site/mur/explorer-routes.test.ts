/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createEcransMurRouter, type DepsEcrans } from "./ecrans.js";
import { RecentsMur } from "./recents.js";
import type { Role } from "../roles.js";

// L'Explorer du mur (lot L3) : le trajet en quatre modes, « Au téléphone » (ordre destination), l'avis d'Igor.
const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: true, device: true, ...o }) as unknown as Role;
const MUR_ID = "m".repeat(24);
// La place de la République, à Paris (lieu public).
const MAISON = { entity_id: "zone.home", state: "0", attributes: { latitude: 48.867512, longitude: 2.363821 } };

let server: Server;
let url: string;
let cle: string;
let roleCourant: Role;
let etats: Array<typeof MAISON>;
let appelsGeo: Array<Record<string, unknown>>;
let geoActif: boolean;
let admissions: number;
let refusAdmission: { status: 403 | 429; corps: { error: string } } | undefined;
let destinations: Array<{ personne: string; d: Record<string, unknown> }>;
let telephones: number;
let lieux: Array<{ corps: unknown; qui: unknown }>;
let journal: string[];

const route = (duration: number) => ({ status: 200, body: { enabled: true, ok: true, route: { duration, distance: 5000, coords: [[2.36, 48.86], [2.33, 48.82]] } } });

beforeEach(async () => {
  cle = "on"; roleCourant = role({ wall: true, geo: "carte" }); etats = [MAISON]; appelsGeo = []; geoActif = true;
  admissions = 0; refusAdmission = undefined; destinations = []; telephones = 1; lieux = []; journal = [];
  const d: DepsEcrans = {
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    etats: async () => etats as never,
    pieces: () => [],
    portee: async () => ({ lisible: () => true, droits: { peutAppeler: () => true, son: false } }),
    proprietaire: (a) => (a === MUR_ID ? "alice" : undefined),
    fuseau: () => "Europe/Paris",
    recents: new RecentsMur({ now: () => 0 }),
    rouvrir: async () => undefined,
    admission: { prendre: () => { admissions++; return refusAdmission; } },
    envoyerDestination: (personne, dest) => { destinations.push({ personne, d: dest as never }); return telephones; },
    lieu: async (corps, qui) => { lieux.push({ corps, qui }); return { status: 200, body: { ok: true, text: "Ouvert jusqu'à 20 h." } }; },
    geo: {
      get enabled() { return geoActif; },
      internal: async (_m: string, _p: string, _w: string, body: Record<string, unknown>) => {
        appelsGeo.push(body);
        if (body.mode === "car") return route(1080);
        if (body.mode === "bicycle") return route(2460);
        throw new Error("off");
      },
    } as never,
    log: (l) => journal.push(l),
  };
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    res.locals.murDevice = MUR_ID;
    next();
  });
  app.use(createEcransMurRouter(d));
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => server.close());

const post = (p: string, corps: unknown) => fetch(url + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });
const DEST = { lat: 48.8233, lon: 2.3258, nom: "Porte d'Orléans" };

describe("POST /toile/trajet : les quatre modes", () => {
  it("rend les modes obtenus ; un mode en panne est absent ; une seule demande prise dans le plafond", async () => {
    const r = await post("/toile/trajet", DEST);
    expect(r.status).toBe(200);
    const j: any = await r.json();
    expect(j.ok).toBe(true);
    expect(j.modes.map((m: { mode: string; minutes: number }) => [m.mode, m.minutes])).toEqual([["voiture", 18], ["velo", 41]]);
    expect(appelsGeo.map((b) => b.mode).sort()).toEqual(["bicycle", "car", "pedestrian", "transit"]);
    expect(admissions).toBe(1);
    expect(JSON.stringify(journal)).not.toMatch(/48\.|Orléans/);
  });

  it("vérifie le corps, la clé, le niveau geo du rôle, igor-geo et la maison avant tout appel ou quota", async () => {
    for (const bad of [{ ...DEST, lat: 91 }, { ...DEST, nom: "" }, { ...DEST, nom: "x".repeat(121) }, { ...DEST, autre: 1 }, { lat: 1, lon: 2 }, [1]]) {
      expect((await post("/toile/trajet", bad)).status, JSON.stringify(bad)).toBe(400);
    }
    cle = "off";
    expect((await post("/toile/trajet", DEST)).status).toBe(403);
    cle = "on";
    roleCourant = role({ wall: true, geo: "none" });
    expect((await post("/toile/trajet", DEST)).status).toBe(403);
    roleCourant = role({ wall: true });
    expect((await post("/toile/trajet", DEST)).status).toBe(403);
    roleCourant = role({ wall: true, geo: "tout" });
    geoActif = false;
    expect((await post("/toile/trajet", DEST)).status).toBe(503);
    geoActif = true;
    etats = [];
    expect((await post("/toile/trajet", DEST)).status).toBe(409);
    expect(appelsGeo).toEqual([]);
    expect(admissions).toBe(0);
  });

  it("le plafond du jour refuse : 429, aucun appel à igor-geo", async () => {
    refusAdmission = { status: 429, corps: { error: "plafond" } };
    const r = await post("/toile/trajet", DEST);
    expect(r.status).toBe(429);
    expect(appelsGeo).toEqual([]);
  });
});

describe("POST /toile/envoyer : l'ordre destination aux téléphones du propriétaire", () => {
  it("envoie le lieu et le mode ; plus jamais de lien OpenStreetMap", async () => {
    const r = await post("/toile/envoyer", { ...DEST, mode: "pedestrian" });
    expect(await r.json()).toEqual({ ok: true, telephones: 1 });
    expect(destinations).toEqual([{ personne: "alice", d: { value: "pedestrian", nom: "Porte d'Orléans", lat: 48.8233, lon: 2.3258 } }]);
  });

  it("sans mode : les transports ; aucun téléphone : telephones 0 (la page le dit)", async () => {
    telephones = 0;
    expect(await (await post("/toile/envoyer", DEST)).json()).toEqual({ ok: true, telephones: 0 });
    expect(destinations[0].d.value).toBe("transit");
  });

  it("refuse un corps faux", async () => {
    // (Un lieu sans nom est accepté : une pièce de la conversation en envoie ; voir ecrans.test.ts.)
    for (const bad of [{ ...DEST, mode: "avion" }, { ...DEST, nom: 3 }, { ...DEST, nom: "x".repeat(481) }, { ...DEST, lat: 200 }, { ...DEST, x: 1 }]) {
      expect((await post("/toile/envoyer", bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(destinations).toEqual([]);
  });
});

describe("POST /toile/lieu : l'avis d'Igor sur un lieu touché", () => {
  const FAITS = { v: 1, id: "n123", nom: "Boulangerie", lat: 48.86, lon: 2.36, sous_classe: "bakery" };
  it("passe les faits à la phrase du lieu, le mur en appareil partagé", async () => {
    const r = await post("/toile/lieu", FAITS);
    expect(await r.json()).toEqual({ ok: true, text: "Ouvert jusqu'à 20 h." });
    expect(lieux).toEqual([{ corps: FAITS, qui: { cle: `device:${MUR_ID}`, partage: true, court: false, carte: "carte" } }]);
    expect(JSON.stringify(journal)).not.toContain("Boulangerie");
  });
  it("refusé clé retirée, ou à un rôle qui ne parle pas, sans lire le corps", async () => {
    cle = "off";
    expect((await post("/toile/lieu", FAITS)).status).toBe(403);
    cle = "on";
    roleCourant = role({ wall: true, geo: "carte", talk: false });
    expect((await post("/toile/lieu", FAITS)).status).toBe(403);
    expect(lieux).toEqual([]);
  });
});
