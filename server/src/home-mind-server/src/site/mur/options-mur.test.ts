/**
 * La feuille d'options du mur de bout en bout : `GET /toile/options` (porte du mur) fabrique les jetons, `POST
 * /pieces/agir {jeton, valeur}` (même porte, vraie route) les revérifie : clé, mur, rôle, bornes. Tout est inventé.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createEcransMurRouter, type DepsEcrans } from "./ecrans.js";
import { RecentsMur } from "./recents.js";
import { JetonsAction } from "../../pieces/actions.js";
import { agirSurJeton, mountAgir } from "../../pieces/agir-routes.js";
import type { Role } from "../roles.js";
import { fabriqueJetons } from "./jetons-mur.js";
import { MEDIA, VENTILO } from "./capacites.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true });
const VERROUILLE = role({ name: "mur-verrouille" });
const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
const ETATS = [
  E("light.bandeau", "on", { friendly_name: "Bandeau", brightness: 100, supported_color_modes: ["color_temp", "hs"], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6000 }),
  E("fan.ventilo", "on", { friendly_name: "Ventilateur", supported_features: VENTILO.VITESSE | VENTILO.PRESET | VENTILO.ALLUMER | VENTILO.ETEINDRE, percentage: 50, preset_modes: ["auto", "nuit"] }),
  E("media_player.enceinte", "playing", { friendly_name: "Enceinte", supported_features: MEDIA.VOLUME_SET | MEDIA.PAUSE, volume_level: 0.2 }),
  E("cover.salon", "open", { friendly_name: "Volet", supported_features: 15, current_position: 40 }),
  E("climate.salon", "heat", { friendly_name: "Chauffage", supported_features: 1, temperature: 19, min_temp: 12, max_temp: 25, hvac_modes: ["off", "heat"] }),
  E("sensor.temperature", "21"),
];
const MUR_ID = "m".repeat(24);

let server: Server;
let url: string;
let cle: string;
let appareil: string;
let permis: (s: string) => boolean;
let lisible: (id: string) => boolean;
let appels: Array<{ service: string; ids: string[]; data: Record<string, unknown> }>;
let lignes: string[];

beforeEach(async () => {
  cle = "on";
  appareil = MUR_ID;
  permis = () => true;
  lisible = () => true;
  appels = [];
  lignes = [];
  const portee = async () => ({ lisible: (id: string) => lisible(id), droits: { peutAppeler: (s: string) => permis(s), son: false } });
  const d: DepsEcrans = {
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    etats: async () => ETATS,
    pieces: () => [],
    portee,
    proprietaire: () => "alice",
    fuseau: () => "Europe/Paris",
    recents: new RecentsMur({ now: () => 0 }),
    rouvrir: async () => undefined,
  };
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    // Comme mur-router.ts : le rôle effectif selon la clé, l'appareil dans res.locals.
    (req as Request & { role?: Role }).role = cle === "on" ? MUR : VERROUILLE;
    res.locals.murDevice = appareil;
    next();
  });
  app.use(createEcransMurRouter(d));
  const agir = express.Router();
  mountAgir(agir, {
    ha: { call: async (dom, s, ids, data) => { appels.push({ service: `${dom}.${s}`, ids, data }); }, states: async () => ETATS },
    reachOf: async () => ({ mayCall: (s: string) => permis(s), mayRead: (id: string) => lisible(id) }) as any,
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    proprietaire: () => "alice",
    log: (l) => lignes.push(l),
  }, "mur");
  app.use(agir);
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => server.close());

const options = async (e: string) => {
  const r = await fetch(`${url}/toile/options?e=${encodeURIComponent(e)}`);
  return { status: r.status, corps: (await r.json()) as any };
};
const agir = async (corps: unknown) => {
  const r = await fetch(`${url}/pieces/agir`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });
  return { status: r.status, corps: (await r.json()) as any };
};
const groupe = (o: any, libelle: string) => o.options.groupes.find((g: any) => g.libelle === libelle);

describe("la feuille d'options du mur et ses jetons « avec valeur »", () => {
  it("un curseur d'intensité passe une valeur bornée, liée à l'appareil et à l'entité", async () => {
    const o = (await options("light.bandeau")).corps;
    const j = groupe(o, "Intensité").jeton;
    expect((await agir({ jeton: j, valeur: 55 })).status).toBe(200);
    expect(appels).toEqual([{ service: "light.turn_on", ids: ["light.bandeau"], data: { brightness_pct: 55 } }]);
    // Hors bornes : refusé, rien n'est appelé.
    for (const v of [0, 101, -5, 1e9]) expect((await agir({ jeton: j, valeur: v })).status).toBe(403);
    expect((await agir({ jeton: j, valeur: "55" })).status).toBe(403);
    expect((await agir({ jeton: j, valeur: [1, 2, 3] })).status).toBe(403);
    expect(appels).toHaveLength(1);
    // Répétable : un autre glissé du même curseur passe.
    expect((await agir({ jeton: j, valeur: 1 })).status).toBe(200);
    expect(lignes.join("\n")).not.toContain(j);
  });

  it("le blanc dans les bornes de la lampe, les couleurs en trois entiers 0..255", async () => {
    const o = (await options("light.bandeau")).corps;
    const blanc = groupe(o, "Chaleur du blanc").jeton, couleur = groupe(o, "Couleur").jeton;
    expect((await agir({ jeton: blanc, valeur: 2100 })).status).toBe(403);
    expect((await agir({ jeton: blanc, valeur: 6500 })).status).toBe(403);
    expect((await agir({ jeton: blanc, valeur: 4000 })).status).toBe(200);
    expect((await agir({ jeton: couleur, valeur: [255, 0, 0] })).status).toBe(200);
    expect((await agir({ jeton: couleur, valeur: [256, 0, 0] })).status).toBe(400);
    expect((await agir({ jeton: couleur, valeur: [1.5, 0, 0] })).status).toBe(400);
    expect((await agir({ jeton: couleur, valeur: 12 })).status).toBe(403);
    expect(appels.map((a) => a.data)).toEqual([{ color_temp_kelvin: 4000 }, { rgb_color: [255, 0, 0] }]);
  });

  it("vitesse 0..100, préréglage parmi ceux de l'entité, position 0..100, volume 0..1, consigne dans ses bornes", async () => {
    const f = (await options("fan.ventilo")).corps;
    expect((await agir({ jeton: groupe(f, "Vitesse").jeton, valeur: 100 })).status).toBe(200);
    expect((await agir({ jeton: groupe(f, "Mode").jeton, valeur: "turbo" })).status).toBe(403);
    expect((await agir({ jeton: groupe(f, "Mode").jeton, valeur: "nuit" })).status).toBe(200);
    const c = (await options("cover.salon")).corps;
    expect((await agir({ jeton: groupe(c, "Position").jeton, valeur: 101 })).status).toBe(403);
    expect((await agir({ jeton: groupe(c, "Position").jeton, valeur: 0 })).status).toBe(200);
    const m = (await options("media_player.enceinte")).corps;
    expect(groupe(m, "Volume")).toMatchObject({ min: 0, max: 100, valeur: 20, diviseur: 100 });
    expect((await agir({ jeton: groupe(m, "Volume").jeton, valeur: 1.2 })).status).toBe(403);
    expect((await agir({ jeton: groupe(m, "Volume").jeton, valeur: 0.355 })).status).toBe(200);
    const t = (await options("climate.salon")).corps;
    expect((await agir({ jeton: groupe(t, "Consigne").jeton, valeur: 30 })).status).toBe(403);
    expect((await agir({ jeton: groupe(t, "Consigne").jeton, valeur: 20.5 })).status).toBe(200);
    expect(appels.map((a) => [a.service, a.data])).toEqual([
      ["fan.set_percentage", { percentage: 100 }], ["fan.set_preset_mode", { preset_mode: "nuit" }],
      ["cover.set_cover_position", { position: 0 }], ["media_player.volume_set", { volume_level: 0.36 }],
      ["climate.set_temperature", { temperature: 20.5 }],
    ]);
  });

  it("un jeton avec valeur exige sa valeur ; un jeton ordinaire la refuse", async () => {
    const o = (await options("light.bandeau")).corps;
    expect((await agir({ jeton: groupe(o, "Intensité").jeton })).status).toBe(400);
    const allumer = groupe(o, "Lumière").boutons[0].jeton;
    expect((await agir({ jeton: allumer, valeur: 50 })).status).toBe(400);
    expect((await agir({ jeton: allumer })).status).toBe(200);
    expect(appels.map((a) => [a.service, a.data])).toEqual([["light.turn_on", {}]]);
  });

  it("clé retirée : la feuille ne s'ouvre pas et un jeton déjà reçu ne passe plus", async () => {
    const j = groupe((await options("light.bandeau")).corps, "Intensité").jeton;
    cle = "off";
    expect((await options("light.bandeau")).status).toBe(403);
    expect(await agir({ jeton: j, valeur: 50 })).toEqual({ status: 403, corps: { ok: false, error: "clé absente" } });
    expect(appels).toEqual([]);
  });

  it("un jeton reçu par un autre mur ne vaut rien ici", async () => {
    const j = groupe((await options("light.bandeau")).corps, "Intensité").jeton;
    appareil = "n".repeat(24);
    expect((await agir({ jeton: j, valeur: 50 })).status).toBe(404);
    expect(appels).toEqual([]);
  });

  it("seuls les services permis au rôle du mur : pas de jeton sinon, et un droit retiré refuse au toucher", async () => {
    permis = (s) => s !== "fan.set_percentage";
    const f = (await options("fan.ventilo")).corps;
    expect(groupe(f, "Vitesse")).toBeUndefined();
    expect(groupe(f, "Mode")).toBeDefined();
    permis = () => true;
    const j = groupe((await options("light.bandeau")).corps, "Intensité").jeton;
    permis = (s) => s !== "light.turn_on";
    expect((await agir({ jeton: j, valeur: 50 })).status).toBe(403);
    expect(appels).toEqual([]);
  });

  it("une entité illisible, non commandable ou mal écrite ne s'ouvre pas", async () => {
    lisible = (id) => id !== "light.bandeau";
    expect((await options("light.bandeau")).status).toBe(404);
    expect((await options("sensor.temperature")).status).toBe(400);
    expect((await options("light.x/../y")).status).toBe(400);
    expect((await options("light.absente")).status).toBe(404);
  });
});

describe("la durée des jetons avec valeur", () => {
  it("2 minutes, puis « bouton périmé »", async () => {
    let t = 0;
    const jetons = new JetonsAction(() => t);
    const acteur = { porte: "mur" as const, personne: "maison", role: "mur", appareil: MUR_ID };
    const f = fabriqueJetons(acteur, { peutAppeler: () => true, son: false }, jetons);
    const j = f.valeur("Intensité", "light.turn_on", "light.bandeau", "brightness_pct", { genre: "entier", min: 1, max: 100 })!;
    const fait: string[] = [];
    const deps = { ha: { call: async (d: string, s: string) => { fait.push(`${d}.${s}`); } }, log: () => {} };
    const t0 = { acteur, qui: "mur", droits: { peutAppeler: () => true, son: false }, lisible: () => true };
    expect((await agirSurJeton(deps, jetons, t0, { jeton: j, valeur: 10 })).status).toBe(200);
    t = 2 * 60_000 + 1;
    expect((await agirSurJeton(deps, jetons, t0, { jeton: j, valeur: 10 })).status).toBe(404);
    expect(fait).toEqual(["light.turn_on"]);
  });

  it("des bornes écrites dans le jeton ne peuvent pas élargir la liste fermée", () => {
    const f = fabriqueJetons({ porte: "mur", personne: "maison", role: "mur", appareil: MUR_ID }, { peutAppeler: () => true, son: false }, new JetonsAction());
    expect(f.valeur("x", "light.turn_on", "light.a", "brightness_pct", { genre: "entier", min: 0, max: 255 })).toBeUndefined();
    expect(f.valeur("x", "light.turn_off", "light.a", "brightness_pct", { genre: "entier", min: 1, max: 100 })).toBeUndefined();
    expect(f.valeur("x", "light.turn_on", "fan.a", "brightness_pct", { genre: "entier", min: 1, max: 100 })).toBeUndefined();
    expect(f.valeur("x", "light.turn_on", "light.a", "transition", { genre: "entier", min: 1, max: 100 })).toBeUndefined();
    expect(f.valeur("x", "fan.set_preset_mode", "fan.a", "preset_mode", { genre: "choix", choix: [] })).toBeUndefined();
    expect(f.valeur("x", "media_player.volume_set", "media_player.a", "volume_level", { genre: "reel", min: 0, max: 2 })).toBeUndefined();
  });
});
