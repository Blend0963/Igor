/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createEcransMurRouter, journee, lienCarte, type DepsEcrans } from "./ecrans.js";
import { RecentsMur } from "./recents.js";
import { JETONS } from "../../pieces/actions.js";
import { JetonsFiche } from "./jetons-mur.js";
import type { Role } from "../roles.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true, geo: "carte" });
const T = Date.UTC(2026, 11, 12, 9, 0);
const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });

let server: Server;
let url: string;
let cle: string;
let roleCourant: Role;
let envois: { personne: string; lien: string }[];
let recents: RecentsMur;
let veilles: string[];
let fiches: JetonsFiche;
let horloge: number;
let lisibleFiche: (id: string) => boolean;
const MUR_ID = "m".repeat(24);

beforeEach(async () => {
  cle = "on";
  roleCourant = MUR;
  envois = [];
  veilles = [];
  horloge = T;
  lisibleFiche = () => true;
  fiches = new JetonsFiche(() => horloge);
  recents = new RecentsMur({ now: () => T });
  const d: DepsEcrans = {
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    etats: async () => [E("light.salon", "on"), E("light.cuisine", "off"), E("lock.entree", "locked"), E("sensor.proxmox_cpu", "12", { unit_of_measurement: "%" }), E("switch.vm_101", "on", { friendly_name: "VM 101" })],
    pieces: () => [{ nom: "Salon", entites: ["light.salon"] }],
    portee: async () => ({ lisible: (id: string) => lisibleFiche(id), droits: { peutAppeler: (s) => s !== "lock.unlock", son: false } }),
    proprietaire: (a) => (a === "m".repeat(24) ? "alice" : undefined),
    agenda: () => [{ titre: "Dentiste", debut: T + 3_600_000, journee: false }, { titre: "Passé", debut: T - 5 * 3_600_000, journee: false }],
    fuseau: () => "Europe/Paris",
    recents,
    rouvrir: async (_r, _a, rec) => ({ v: 1, phrase: rec.phrase, pieces: [], suite: [], niveau: 2, raison: "récent" }),
    envoyerLien: (personne, lien) => { envois.push({ personne, lien }); return 1; },
    regles: () => ({ lumieres: ["light.salon"], volets: [], delai_s: 120, roles: ["mur"], cle_retiree_min: 5 }),
    eteindreEcran: (a) => { veilles.push(a); return true; },
    fiches,
    now: () => T,
  };
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    res.locals.murDevice = "m".repeat(24);
    next();
  });
  app.use(createEcransMurRouter(d));
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => server.close());

const get = (p: string) => fetch(url + p);
const post = (p: string, corps: unknown) => fetch(url + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });

describe("les écrans du mur", () => {
  it("refuse sans clé ou hors d'un rôle de mur", async () => {
    cle = "off";
    expect((await get("/toile/accueil")).status).toBe(403);
    expect((await get("/toile/maison")).status).toBe(403);
    expect((await get("/geo/tiles/x")).status).toBe(403);
    cle = "on";
    roleCourant = role({ wall: false });
    expect((await get("/toile/recents")).status).toBe(403);
  });

  it("sert la maison sans jeton, puis une pièce avec ses jetons", async () => {
    const v: any = await (await get("/toile/maison")).json();
    expect(v.pieces.map((p: { id: string }) => p.id)).toEqual(["salon", "ailleurs"]);
    expect(v.reseau).toBe(true);
    expect(JSON.stringify(v)).not.toContain("jetons");
    const salon: any = await (await get("/toile/maison/salon")).json();
    expect(JETONS.lire(salon.appareils[0].jetons.basculer)?.acteur).toEqual({ porte: "mur", personne: "maison", role: "mur", appareil: "m".repeat(24) });
    const reseau: any = await (await get("/toile/maison/reseau")).json();
    expect(reseau.appareils[0]).toMatchObject({ entite: "sensor.proxmox_cpu", unite: "%" });
    expect((await get("/toile/maison/inconnue")).status).toBe(404);
    expect((await get("/toile/maison/..%2Fx")).status).toBe(400);
  });

  it("sert l'accueil : agenda du jour, « Tout éteindre », nuit", async () => {
    const a: any = await (await get("/toile/accueil")).json();
    expect(a.agenda).toEqual([{ titre: "Dentiste", debut: T + 3_600_000, journee: false }]);
    expect(a.allumes.n).toBe(1);
    expect(JETONS.lire(a.allumes.jeton)?.arguments).toMatchObject({ domain: "light", service: "turn_off", entity_id: ["light.salon"] });
    expect(a.nuit).toMatchObject({ active: false, eteindre: false });
    expect(a.nuit.restes[0].entite).toBe("light.salon");
    expect(a.envoyer).toBe(true);
  });

  it("garde, rouvre, épingle et oublie les Récents de ce mur", async () => {
    const r = recents.ajouter("m".repeat(24), "Météo ?", { phrase: "Voici.", pieces: [{ id: "pAAAAAAAAAA", type: "meteo", sorte: "native", ref: { lieu: "maison" }, donnees: {} } as never] })!;
    const l: any = await (await get("/toile/recents")).json();
    expect(l.recents[0]).toMatchObject({ id: r.id, question: "Météo ?", pieces: [{ type: "meteo" }] });
    expect((await (await post("/toile/recents/rouvrir", { id: r.id })).json() as any).plan.phrase).toBe("Voici.");
    expect((await post("/toile/recents/rouvrir", { id: "x" })).status).toBe(400);
    expect((await post("/toile/recents/epingle", { id: r.id, oui: true })).status).toBe(200);
    expect((await (await get("/toile/accueil")).json() as any).epingles[0].id).toBe(r.id);
    expect((await post("/toile/recents/oublier", { id: r.id })).status).toBe(200);
    expect((await post("/toile/recents/oublier", { id: r.id })).status).toBe(404);
  });

  it("envoie un lien OpenStreetMap aux téléphones du propriétaire du mur", async () => {
    const r = await post("/toile/envoyer", { lat: 45.123456, lon: 4.5, nom: "Gare" });
    expect(await r.json() as any).toEqual({ ok: true, telephones: 1 });
    expect(envois).toEqual([{ personne: "alice", lien: "https://www.openstreetmap.org/?mlat=45.12346&mlon=4.50000#map=17/45.12346/4.50000" }]);
    expect((await post("/toile/envoyer", { lat: 200, lon: 0 })).status).toBe(400);
    expect((await post("/toile/envoyer", { lat: 1, lon: 1, autre: 1 })).status).toBe(400);
  });

  it("igor-geo : 503 sans carte réglée", async () => {
    expect((await get("/geo/tiles/1/2/3")).status).toBe(503);
  });

  it("calcule la journée de la maison et le lien de carte", () => {
    const j = journee(T, "Europe/Paris");
    expect(new Date(j.de).toISOString()).toBe("2026-12-11T23:00:00.000Z");
    expect(j.a - j.de).toBe(86_400_000);
    expect(lienCarte(1, 2)).toMatch(/^https:\/\/www\.openstreetmap\.org\//);
  });
});

describe("« Éteindre l'écran » du mur", () => {
  it("met en veille ce mur seul, même clé retirée", async () => {
    cle = "off";
    const r = await post("/toile/ecran/veille", {});
    expect(r.status).toBe(200);
    expect(veilles).toEqual(["m".repeat(24)]);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("refuse hors d'un rôle de mur, et sans corps inattendu", async () => {
    roleCourant = role({ wall: false });
    expect((await post("/toile/ecran/veille", {})).status).toBe(403);
    roleCourant = MUR;
    expect((await post("/toile/ecran/veille", { valeur: "on" })).status).toBe(400);
    expect(veilles).toEqual([]);
  });
});

describe("la fiche d'une tuile (GET /toile/fiche)", () => {
  it("un jeton valide donne une pièce fiche, jamais en cache", async () => {
    const r = await get(`/toile/fiche?ref=${fiches.creer(MUR_ID, "switch.vm_101")}`);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const { piece } = await r.json() as any;
    expect(piece.type).toBe("fiche");
    expect(piece.sorte).toBe("native");
    expect(piece.donnees.titre).toBe("VM 101");
    expect(piece.donnees.etat).toBe("Allumé");
    expect(piece.ref.jeton).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("le bouton d'une machine porte un jeton opaque et le drapeau lourd ; aucune commande n'est rendue", async () => {
    const r = await get(`/toile/fiche?ref=${fiches.creer(MUR_ID, "switch.vm_101")}`);
    const { piece } = await r.json() as any;
    const b = piece.donnees.boutons[0];
    expect(b).toMatchObject({ libelle: "Arrêter", lourd: true });
    expect(JETONS.lire(b.jeton)?.arguments).toMatchObject({ service: "turn_off", entity_id: ["switch.vm_101"] });
    expect(JSON.stringify(piece)).not.toContain("turn_off");
  });

  it("un jeton d'un autre appareil, inconnu, mal formé ou absent : 404", async () => {
    expect((await get(`/toile/fiche?ref=${fiches.creer("z".repeat(24), "switch.vm_101")}`)).status).toBe(404);
    expect((await get(`/toile/fiche?ref=${"A".repeat(22)}`)).status).toBe(404);
    expect((await get("/toile/fiche?ref=court")).status).toBe(404);
    expect((await get("/toile/fiche")).status).toBe(404);
  });

  it("un jeton expiré (10 min) : 404", async () => {
    const j = fiches.creer(MUR_ID, "switch.vm_101");
    horloge = T + 9 * 60_000;
    expect((await get(`/toile/fiche?ref=${j}`)).status).toBe(200);
    horloge = T + 10 * 60_000 + 1;
    expect((await get(`/toile/fiche?ref=${j}`)).status).toBe(404);
  });

  it("une entité que le rôle ne lit plus : 404", async () => {
    const j = fiches.creer(MUR_ID, "switch.vm_101");
    lisibleFiche = (id) => id !== "switch.vm_101";
    expect((await get(`/toile/fiche?ref=${j}`)).status).toBe(404);
  });

  it("un rôle qui n'est pas un mur : 403 ; la clé retirée : 403", async () => {
    const j = fiches.creer(MUR_ID, "switch.vm_101");
    roleCourant = role({ wall: false });
    expect((await get(`/toile/fiche?ref=${j}`)).status).toBe(403);
    roleCourant = MUR;
    cle = "off";
    expect((await get(`/toile/fiche?ref=${j}`)).status).toBe(403);
  });
});
