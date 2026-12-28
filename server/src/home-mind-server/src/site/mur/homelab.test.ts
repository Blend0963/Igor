/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHomelabRouter, LECTURES_PAR_MINUTE } from "./homelab.js";
import type { Role } from "../roles.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: ["sensor.*", "binary_sensor.*", "button.*"], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true });

let server: Server;
let url: string;
let cle: string;
let roleCourant: Role;
let verrouille: boolean;
let appels: { domain: string; service: string; entites: string[]; data: unknown; reponse?: boolean }[];
let horloge: number;
let lectures: number;
let monde: string;

const ENTITES = [
  { entity_id: "sensor.pve_node_cpu_used", platform: "proxmoxve", device_id: "0a1b2c3d4e5f", translation_key: "node_cpu" },
  { entity_id: "sensor.ct_web_state", platform: "portainer", device_id: "9f8e7d6c5b4a" },
  { entity_id: "light.salon", platform: "hue", device_id: "112233445566" },
  { entity_id: "sensor.cache", platform: "portainer", device_id: "9f8e7d6c5b4a", disabled_by: "user" },
  { entity_id: "sensor.pve_hacs_cpu_utilise", platform: "proxmoxve_custom", device_id: "0a1b2c3d4e5f" },
  { entity_id: "switch.pve_prive", platform: "proxmoxve", device_id: "0a1b2c3d4e5f" },
];
const APPAREILS = [{ id: "0a1b2c3d4e5f", name: "Node pve", name_by_user: null }, { id: "9f8e7d6c5b4a", name: "web", name_by_user: "Web" }, { id: "112233445566", name: "Salon" }];

beforeEach(async () => {
  cle = "on"; roleCourant = MUR; verrouille = false; appels = []; horloge = 1_000_000; lectures = 0;
  const dossier = mkdtempSync(path.join(tmpdir(), "monde-"));
  monde = path.join(dossier, "igor-world.json");
  writeFileSync(monde, '{"features":[]}');
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    res.locals.murDevice = "m".repeat(24);
    if (verrouille) res.locals.murVerrouille = true;
    next();
  });
  app.use(createHomelabRouter({
    ha: { call: async (domain, service, entites, data, reponse) => { appels.push({ domain, service, entites, data, reponse }); return { nodes: [] }; } },
    ask: async (m) => { lectures++; return m.map((x) => (x.type === "config/entity_registry/list" ? ENTITES : APPAREILS)); },
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    monde, now: () => horloge,
  }));
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => server.close());

const post = (p: string, corps: unknown, site = true) => fetch(url + p, { method: "POST", headers: { "content-type": "application/json", ...(site ? { "x-igor-site": "1" } : {}) }, body: JSON.stringify(corps) });

describe("l'écran Homelab du mur : lectures", () => {
  it("lit les trois services du réseau, en lecture seule, avec réponse", async () => {
    for (const s of ["nives.net_map", "nives.dns_log", "nives.dns_map"]) {
      const r = await post("/homelab/lire", { service: s, data: s === "nives.dns_map" ? { minutes: 15 } : {} });
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ resultat: { nodes: [] } });
    }
    expect(appels.map((a) => a.service)).toEqual(["net_map", "dns_log", "dns_map"]);
    expect(appels.every((a) => a.domain === "nives" && a.reponse === true && a.entites.length === 0)).toBe(true);
  });

  it("refuse tout autre service, une valeur hors bornes, une clé en trop", async () => {
    expect((await post("/homelab/lire", { service: "nives.wifi_scan" })).status).toBe(403);
    expect((await post("/homelab/lire", { service: "light.turn_on" })).status).toBe(403);
    expect((await post("/homelab/lire", { service: "nives.dns_log", data: { limit: 9999 } })).status).toBe(400);
    expect((await post("/homelab/lire", { service: "nives.net_map", data: { x: 1 } })).status).toBe(400);
    expect((await post("/homelab/lire", { service: "nives.net_map" }, false)).status).toBe(400);
    expect(appels).toEqual([]);
  });

  it("clé retirée, rôle verrouillé ou pas un mur : 403 partout", async () => {
    const tout = async () => [(await post("/homelab/lire", { service: "nives.net_map" })).status, (await fetch(url + "/homelab/registre")).status, (await fetch(url + "/homelab/monde")).status];
    cle = "off";
    expect(await tout()).toEqual([403, 403, 403]);
    cle = "on"; verrouille = true;
    expect(await tout()).toEqual([403, 403, 403]);
    verrouille = false; roleCourant = role({ wall: false });
    expect(await tout()).toEqual([403, 403, 403]);
    expect(appels).toEqual([]);
  });

  it("limite les lectures par minute", async () => {
    for (let i = 0; i < LECTURES_PAR_MINUTE; i++) expect((await post("/homelab/lire", { service: "nives.net_map" })).status).toBe(200);
    expect((await post("/homelab/lire", { service: "nives.net_map" })).status).toBe(429);
    horloge += 61_000;
    expect((await post("/homelab/lire", { service: "nives.net_map" })).status).toBe(200);
  });
});

describe("l'écran Homelab du mur : registres", () => {
  it("rend les entités Proxmox et Docker lisibles, et leurs appareils, rien d'autre", async () => {
    const r: any = await (await fetch(url + "/homelab/registre")).json();
    expect(Object.keys(r.entities).sort()).toEqual(["sensor.ct_web_state", "sensor.pve_hacs_cpu_utilise", "sensor.pve_node_cpu_used"]);
    // Aucun identifiant de Home Assistant ne va à la page : des numéros locaux à la réponse (d0, d1…), cohérents entre entités et appareils.
    expect(r.entities["sensor.pve_node_cpu_used"]).toEqual({ platform: "proxmoxve", device_id: "d0", translation_key: "node_cpu" });
    expect(r.entities["sensor.ct_web_state"].device_id).toBe("d1");
    expect(r.devices).toEqual({ d0: { name: "Node pve" }, d1: { name: "web", name_by_user: "Web" } });
    expect(JSON.stringify(r)).not.toMatch(/0a1b2c3d4e5f|9f8e7d6c5b4a|112233445566/);
  });

  it("ne rend que ce que le rôle lit", async () => {
    roleCourant = role({ wall: true, read: ["sensor.ct_*"] });
    const r: any = await (await fetch(url + "/homelab/registre")).json();
    expect(Object.keys(r.entities)).toEqual(["sensor.ct_web_state"]);
    expect(Object.keys(r.devices)).toEqual(["d0"]);
  });

  it("garde la lecture une minute", async () => {
    await fetch(url + "/homelab/registre"); await fetch(url + "/homelab/registre");
    expect(lectures).toBe(1);
    horloge += 61_000;
    await fetch(url + "/homelab/registre");
    expect(lectures).toBe(2);
  });
});

describe("l'écran Homelab du mur : le monde", () => {
  it("sert le fond de carte", async () => {
    const r = await fetch(url + "/homelab/monde");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ features: [] });
  });
});
