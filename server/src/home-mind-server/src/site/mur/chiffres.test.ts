/**
 * « La maison en chiffres » (GET /toile/chiffres, porte du mur) : le choix des capteurs, la courbe bornée, la clé.
 * Tout est inventé (aucun nom d'entité réel).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createEcransMurRouter, type DepsEcrans } from "./ecrans.js";
import { RecentsMur } from "./recents.js";
import type { Role } from "../roles.js";
import { choisirCapteurs, reduire } from "./chiffres.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true });
const VERROUILLE = role({ name: "mur-verrouille" });
const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
const NOW = 1_800_000_000_000;
const ETATS = [
  E("sensor.compteur_puissance", "1250", { friendly_name: "Compteur puissance", device_class: "power", unit_of_measurement: "W" }),
  E("sensor.prise_bureau", "40", { friendly_name: "Prise", device_class: "power", unit_of_measurement: "W" }),
  E("sensor.energie_jour", "6.42", { device_class: "energy", unit_of_measurement: "kWh" }),
  E("sensor.cout_jour", "1.234", { device_class: "monetary", unit_of_measurement: "€" }),
  E("sensor.energie_mois", "180.5", { device_class: "energy", unit_of_measurement: "kWh" }),
  E("sensor.temperature_disque", "45", { device_class: "temperature", unit_of_measurement: "°C" }),
  E("sensor.temperature_salon", "20.46", { device_class: "temperature", unit_of_measurement: "°C" }),
  E("sensor.humidite_salon", "51.2", { device_class: "humidity", unit_of_measurement: "%" }),
  E("sensor.secret", "999", { device_class: "power", unit_of_measurement: "kW" }),
];
const PIECES = [{ nom: "Salon", entites: ["sensor.temperature_salon", "sensor.humidite_salon", "sensor.temperature_disque"] }];

let server: Server, url = "", cle = "on", pieces = PIECES;
const lisible = (id: string) => id !== "sensor.secret";
beforeEach(async () => {
  cle = "on"; pieces = PIECES;
  const d: DepsEcrans = {
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    etats: async () => ETATS,
    pieces: () => pieces,
    portee: async () => ({ lisible, droits: { peutAppeler: () => false, son: false } }),
    proprietaire: () => "alice",
    fuseau: () => "Europe/Paris",
    recents: new RecentsMur({ now: () => 0 }),
    rouvrir: async () => undefined,
    now: () => NOW,
    historiqueChiffres: async (_id, de) => Array.from({ length: 500 }, (_, i) => ({ a: de + i * 170_000, etat: i % 50 === 7 ? "unavailable" : String(1000 + i) })),
  };
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = cle === "on" ? MUR : VERROUILLE;
    res.locals.murDevice = "m".repeat(24);
    next();
  });
  app.use(createEcransMurRouter(d));
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/toile/chiffres`;
});
afterEach(() => server.close());

describe("La maison en chiffres", () => {
  it("rend la puissance du compteur et sa courbe bornée, l'énergie et le coût, l'intérieur par pièce", async () => {
    const r = await fetch(url);
    expect(r.status).toBe(200);
    const c = await r.json() as { puissance: { nom: string; valeur: number; points: [number, number][] }; energie: Record<string, unknown>; interieur: unknown[] };
    expect(c.puissance.nom).toBe("Compteur puissance");
    expect(c.puissance.valeur).toBe(1250);
    expect(c.puissance.points.length).toBeLessThanOrEqual(300);
    expect(c.puissance.points.every(([t, v]) => t >= NOW - 86_400_000 && Number.isFinite(v))).toBe(true);
    expect(c.energie).toEqual({ jour: { kwh: 6.4, eur: 1.23 }, mois: { kwh: 180.5 } });
    expect(c.interieur).toEqual([{ piece: "Salon", temperature: 20.5, humidite: 51 }]);
    // Une entité que le rôle ne lit pas n'est jamais choisie, même plus forte.
    expect(JSON.stringify(c)).not.toContain("999000");
  });

  it("sans capteur d'intérieur rattaché à une pièce : la liste est vide (disques et météo écartés)", async () => {
    pieces = [{ nom: "Bureau", entites: ["sensor.temperature_disque"] }];
    expect((await (await fetch(url)).json() as { interieur: unknown[] }).interieur).toEqual([]);
  });

  it("clé retirée : 403, rien n'est lu", async () => {
    cle = "off";
    expect((await fetch(url)).status).toBe(403);
  });

  it("reduire garde au plus 300 points, le dernier compris", () => {
    const p = Array.from({ length: 1000 }, (_, i) => i);
    const r = reduire(p);
    expect(r.length).toBe(300);
    expect(r[299]).toBe(999);
    expect(reduire([1, 2])).toEqual([1, 2]);
  });

  it("sans compteur nommé, la plus forte puissance lue ; rien sans capteur", () => {
    expect(choisirCapteurs([E("sensor.a", "10", { device_class: "power", unit_of_measurement: "W" }), E("sensor.b", "0.5", { device_class: "power", unit_of_measurement: "kW" })], [], () => true).puissance?.entity_id).toBe("sensor.b");
    expect(choisirCapteurs([], [], () => true)).toEqual({ energie: {}, interieur: [] });
  });
});
