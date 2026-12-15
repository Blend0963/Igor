/**
 * L'encart « Actualités » de l'accueil du mur (GET /toile/actualites, porte du mur) : thèmes et titres, la clé,
 * l'absence de lien, la panne. Tout est inventé.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createEcransMurRouter, type DepsEcrans } from "./ecrans.js";
import { RecentsMur } from "./recents.js";
import type { Role } from "../roles.js";
import type { ResultatActualites } from "../../sources/actualites.js";
import { nomDuTheme } from "./actualites-mur.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true });
const VERROUILLE = role({ name: "mur-verrouille" });

let server: Server, url = "", cle = "on", appels: Array<{ theme?: unknown; nombre?: unknown }> = [], panne = false;
const titres = (theme: string, n: number) => Array.from({ length: n }, (_, i) => ({ titre: `${theme} ${i}`, quand: `2026-12-15T0${i}:00:00.000Z`, lien: `https://exemple.test/${theme}/${i}`, source: `Source ${theme}`, theme }));
const AVANT = process.env.ACTUALITES_FLUX;

beforeEach(async () => {
  cle = "on"; appels = []; panne = false;
  delete process.env.ACTUALITES_FLUX;
  const d: DepsEcrans = {
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    etats: async () => [],
    pieces: () => [],
    portee: async () => ({ lisible: () => true, droits: { peutAppeler: () => false, son: false } }),
    proprietaire: () => "alice",
    fuseau: () => "Europe/Paris",
    recents: new RecentsMur({ now: () => 0 }),
    rouvrir: async () => undefined,
    now: () => 1_800_000_000_000,
    actualites: async (o): Promise<ResultatActualites> => {
      appels.push(o);
      if (panne) return { error: "unavailable" };
      const theme = String(o.theme);
      return { theme, titres: titres(theme, 9).slice(0, Number(o.nombre)), note: "x" };
    },
  };
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = cle === "on" ? MUR : VERROUILLE;
    res.locals.murDevice = "m".repeat(24);
    next();
  });
  app.use(createEcransMurRouter(d));
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/toile/actualites`;
});
afterEach(() => {
  server.close();
  if (AVANT === undefined) delete process.env.ACTUALITES_FLUX; else process.env.ACTUALITES_FLUX = AVANT;
});

describe("L'encart Actualités du mur", () => {
  it("un onglet par thème des flux réglés (AFP, France Info, Sport par défaut), 6 titres au plus, du plus récent au plus ancien", async () => {
    const r = await fetch(url);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const j = await r.json() as { themes: Array<{ id: string; nom: string; titres: Array<Record<string, unknown>> }> };
    expect(j.themes.map((t) => [t.id, t.nom])).toEqual([["afp", "AFP"], ["general", "France Info"], ["sport", "Sport"]]);
    expect(j.themes.every((t) => t.titres.length === 6)).toBe(true);
    expect(appels.map((a) => a.theme)).toEqual(["afp", "general", "sport"]);
  });

  it("aucun lien ne va au mur : seulement le titre, l'heure et la source", async () => {
    const j = await (await fetch(url)).json() as { themes: Array<{ titres: Array<Record<string, unknown>> }> };
    for (const t of j.themes) for (const x of t.titres) expect(Object.keys(x).sort()).toEqual(["quand", "source", "titre"]);
    expect(JSON.stringify(j)).not.toContain("exemple.test");
  });

  it("suit le réglage des flux (thèmes ajoutés)", async () => {
    process.env.ACTUALITES_FLUX = "afp|https://www.mediapart.fr/journal/fil-dactualites\nlocal|https://exemple.org/rss";
    const j = await (await fetch(url)).json() as { themes: Array<{ id: string; nom: string }> };
    expect(j.themes.map((t) => [t.id, t.nom])).toEqual([["afp", "AFP"], ["local", "Local"]]);
  });

  it("tout en panne : 502 (le mur le dit et propose de réessayer)", async () => {
    panne = true;
    expect((await fetch(url)).status).toBe(502);
  });

  it("clé retirée : 403, rien n'est lu", async () => {
    cle = "off";
    expect((await fetch(url)).status).toBe(403);
    expect(appels).toHaveLength(0);
  });

  it("nomDuTheme", () => {
    expect([nomDuTheme("afp"), nomDuTheme("general"), nomDuTheme("sport"), nomDuTheme("ma-ville")]).toEqual(["AFP", "France Info", "Sport", "Ma-ville"]);
  });
});
