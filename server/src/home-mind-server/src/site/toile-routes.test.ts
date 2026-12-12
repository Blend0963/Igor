import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createToileRouter, composerEtPublier, type ToileDeps } from "./toile-routes.js";
import { PlafondToile } from "./toile.js";
import { TableauToile } from "./regisseur.js";
import type { Role } from "./roles.js";
import type { SceneCard } from "./scene.js";

// Le champ `wall` arrive dans roleSchema par une autre équipe : objets construits à la main.
const role = (o: Partial<Role> & { wall?: boolean }): Role => ({ name: "x", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, disarm: false, admin: false, edit: [], notify: false, sendPosition: false, positions: [], ...o }) as unknown as Role;
const MUR = role({ name: "mur", wall: true, talk: true, read: ["camera.entree", "sensor.*"] });
const VERROUILLE = role({ name: "mur-verrouille" });

const CARTES: SceneCard[] = [{ id: "c1", label: "energie · Électricité", config: { type: "custom:igor-energie-card", entity: "sensor.conso" } }];

interface Banc {
  url: string;
  server: Server;
  d: ToileDeps;
  etats: Map<string, string>;
  appels: { oneShot: number; repondre: number };
  reponseModele: string | undefined;
}

let b: Banc;
let roleCourant: Role | undefined;

async function monter(plafond = 200): Promise<Banc> {
  const etats = new Map<string, string>([["binary_sensor.igor_cle", "on"]]);
  const appels = { oneShot: 0, repondre: 0 };
  const banc = { etats, appels, reponseModele: '{"phrase":"Votre conso.","pieces":[{"type":"carte","id":"c1"},{"type":"html"}]}' } as Banc;
  const t = Date.UTC(2026, 11, 12, 10, 0);
  const d: ToileDeps = {
    oneShot: async () => {
      appels.oneShot++;
      return banc.reponseModele;
    },
    repondre: async (q) => {
      appels.repondre++;
      return `Réponse à ${q}`;
    },
    catalogue: () => CARTES,
    lisible: (r, id) => (r.read ?? []).some((p) => p === id || (p.endsWith("*") && id.startsWith(p.slice(0, -1)))),
    readState: (id) => (etats.has(id) ? { state: etats.get(id)! } : undefined),
    alarmes: () => ["alarm_control_panel.maison"],
    plafond: new PlafondToile(plafond, () => t),
    tableau: new TableauToile(() => t),
    now: () => t,
  };
  banc.d = d;
  const app = express();
  app.use((req: Request, _res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    next();
  });
  app.use("/mur/api", createToileRouter(d));
  const server = app.listen(0);
  await new Promise<void>((r) => server.once("listening", () => r()));
  banc.server = server;
  banc.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mur/api`;
  return banc;
}

const post = (chemin: string, body: unknown) => fetch(b.url + chemin, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(async () => {
  roleCourant = MUR;
  b = await monter();
});
afterEach(() => {
  b.server.close();
});

describe("POST /toile/demander", () => {
  it("niveau 1 : rendu sans Igor ni modèle, et le plafond n'est pas consommé", async () => {
    const r = await post("/toile/demander", { question: "Quelle est la météo ?" });
    expect(r.status).toBe(200);
    const j = (await r.json()) as { plan: { niveau: number; pieces: unknown[] } };
    expect(j.plan.niveau).toBe(1);
    expect(j.plan.pieces).toEqual([{ type: "meteo" }]);
    expect(b.appels).toEqual({ oneShot: 0, repondre: 0 });
    expect(b.d.plafond.compte()).toBe(0);
  });

  it("niveau 2 : Igor répond, le modèle compose, la carte porte sa config, le type inconnu est retiré", async () => {
    const r = await post("/toile/demander", { question: "compare ma conso", ecran: "écran : vide" });
    expect(r.status).toBe(200);
    const j = (await r.json()) as { plan: { niveau: number; phrase: string; pieces: Array<Record<string, unknown>> } };
    expect(j.plan.niveau).toBe(2);
    expect(j.plan.phrase).toBe("Votre conso.");
    expect(j.plan.pieces).toEqual([{ type: "carte", id: "c1", config: CARTES[0].config }]);
    expect(b.appels).toEqual({ oneShot: 1, repondre: 1 });
    expect(b.d.plafond.compte()).toBe(1);
  });

  it("plafond du jour atteint : 429 et Igor n'est pas appelé", async () => {
    b.server.close();
    b = await monter(0);
    const r = await post("/toile/demander", { question: "compare ma conso" });
    expect(r.status).toBe(429);
    expect(b.appels).toEqual({ oneShot: 0, repondre: 0 });
  });

  it("le plan est publié sur la toile", async () => {
    await post("/toile/demander", { question: "compare ma conso" });
    const e = (await (await fetch(b.url + "/toile/etat")).json()) as { mode: string; plan?: { pieces: Array<Record<string, unknown>> } };
    expect(e.mode).toBe("toile");
    expect(e.plan?.pieces[0]).toMatchObject({ type: "carte", id: "c1", config: CARTES[0].config });
  });

  it("au-delà du plafond : 429 sans appeler Igor ; le niveau 1 continue", async () => {
    b.server.close();
    b = await monter(1);
    await post("/toile/demander", { question: "compare ma conso" });
    const r = await post("/toile/demander", { question: "et hier ?" });
    expect(r.status).toBe(429);
    expect(b.appels).toEqual({ oneShot: 1, repondre: 1 });
    const m = (await (await post("/toile/demander", { question: "la météo" })).json()) as { plan: { niveau: number } };
    expect(m.plan.niveau).toBe(1);
  });

  it("une réponse du modèle illisible donne un texte avec la réponse d'Igor", async () => {
    b.reponseModele = "désolé";
    const j = (await (await post("/toile/demander", { question: "compare ma conso" })).json()) as { plan: { pieces: Array<Record<string, unknown>> } };
    expect(j.plan.pieces).toEqual([{ type: "texte", corps: "Réponse à compare ma conso" }]);
  });

  it("le rôle mur-verrouille reçoit 403", async () => {
    roleCourant = VERROUILLE;
    expect((await post("/toile/demander", { question: "la météo" })).status).toBe(403);
  });

  it("un rôle sans « wall » reçoit 403, et sans rôle aussi", async () => {
    roleCourant = role({ name: "tablette", talk: true });
    expect((await post("/toile/demander", { question: "la météo" })).status).toBe(403);
    roleCourant = undefined;
    expect((await post("/toile/demander", { question: "la météo" })).status).toBe(403);
  });

  it("clé pas « on » au moment de la demande : 403 (une panne n'ouvre jamais)", async () => {
    b.etats.set("binary_sensor.igor_cle", "unavailable");
    expect((await post("/toile/demander", { question: "la météo" })).status).toBe(403);
  });

  it("question vide, trop longue ou absente : 400", async () => {
    expect((await post("/toile/demander", { question: "" })).status).toBe(400);
    expect((await post("/toile/demander", { question: "a".repeat(501) })).status).toBe(400);
    expect((await post("/toile/demander", {})).status).toBe(400);
    expect((await post("/toile/demander", { question: "x", ecran: 3 })).status).toBe(400);
  });

  it("l'écran envoyé au modèle est coupé à 1 200 caractères", async () => {
    let vu = "";
    b.d.oneShot = async (_s, u) => {
      vu = u;
      return '{"phrase":"x","pieces":[]}';
    };
    await post("/toile/demander", { question: "compare ma conso", ecran: "z".repeat(5000) });
    expect(vu).toContain("z".repeat(1200));
    expect(vu).not.toContain("z".repeat(1201));
  });
});

describe("GET /toile/etat", () => {
  it("le rôle mur-verrouille ne reçoit ni plan ni raison", async () => {
    await post("/toile/demander", { question: "la météo" });
    roleCourant = VERROUILLE;
    const e = (await (await fetch(b.url + "/toile/etat")).json()) as Record<string, unknown>;
    expect(Object.keys(e).sort()).toEqual(["mode", "version"]);
    expect(e.mode).toBe("verrou");
  });

  it("alarme active : mode alarme, même verrouillé", async () => {
    b.etats.set("alarm_control_panel.maison", "triggered");
    b.etats.set("binary_sensor.igor_cle", "off");
    roleCourant = VERROUILLE;
    const e = (await (await fetch(b.url + "/toile/etat")).json()) as Record<string, unknown>;
    expect(e).toEqual({ mode: "alarme", version: expect.any(Number) });
  });

  it("le mur reçoit mode, raison et version", async () => {
    const e = (await (await fetch(b.url + "/toile/etat")).json()) as Record<string, unknown>;
    expect(e.mode).toBe("veille");
    expect(typeof e.raison).toBe("string");
    expect(typeof e.version).toBe("number");
  });
});

describe("POST /toile/touche et GET /toile/compteur", () => {
  it("touche : 200 pour le mur, 403 verrouillé", async () => {
    expect((await post("/toile/touche", {})).status).toBe(200);
    roleCourant = VERROUILLE;
    expect((await post("/toile/touche", {})).status).toBe(403);
  });

  it("compteur : aujourd'hui, plafond, estimation", async () => {
    await post("/toile/demander", { question: "compare ma conso" });
    const c = (await (await fetch(b.url + "/toile/compteur")).json()) as Record<string, number>;
    expect(c).toEqual({ aujourdhui: 1, plafond: 200, estimation_centimes: 0.2 });
    roleCourant = VERROUILLE;
    expect((await fetch(b.url + "/toile/compteur")).status).toBe(403);
  });
});

describe("composerEtPublier (le branchement voix)", () => {
  it("compose et publie avec la source « voix »", async () => {
    const plan = await composerEtPublier(b.d, "compare ma conso", "Vous avez consommé 12 kWh.", "voix", MUR);
    expect(plan.pieces).toEqual([{ type: "carte", id: "c1" }]);
    expect(b.d.tableau.etat("on", false).plan).toEqual(plan);
  });
});
