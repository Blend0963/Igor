import { EtatDiscussion } from "./mur/discussion.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { AvantModele, createToileRouter, composerEtPublier, publierPassagesDits, noterPlan, type ToileDeps } from "./toile-routes.js";
import { PlafondToile } from "./toile.js";
import { TableauToile } from "./regisseur.js";
import type { Role } from "./roles.js";
import type { SceneCard } from "./scene.js";
import type { Composition, PieceIgor } from "../pieces/schema.js";
import { EnCoursMur } from "./mur/en-cours.js";
import { EcouteMur } from "./mur/ecoute.js";
import { setPiecesAcces } from "../pieces/demande.js";
import "../pieces/resolveurs-base.js";
import { SourcePassages, brancherPiecePassages } from "./mur/passages.js";
import { MemoireMur } from "./mur/memoire-mur.js";

// Le champ `wall` arrive dans roleSchema par une autre équipe : objets construits à la main.
const role = (o: Partial<Role> & { wall?: boolean }): Role => ({ name: "x", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, disarm: false, admin: false, edit: [], notify: false, sendPosition: false, positions: [], ...o }) as unknown as Role;
const MUR = role({ name: "mur", wall: true, talk: true, geo: "carte", read: ["camera.entree", "sensor.*"] } as never);
const VERROUILLE = role({ name: "mur-verrouille" });

const CARTES: SceneCard[] = [{ id: "c1", label: "energie · Électricité", config: { type: "custom:igor-energie-card", entity: "sensor.conso" } }];

interface Banc {
  url: string;
  server: Server;
  d: ToileDeps;
  etats: Map<string, string>;
  appels: { oneShot: number; repondre: number };
  reponseModele: string | undefined;
  texte: string;
  composition: Composition | undefined;
  vu?: { ecran?: string; types?: string[] };
  questions: string[];
}

let b: Banc;
let roleCourant: Role | undefined;

async function monter(plafond = 200): Promise<Banc> {
  const etats = new Map<string, string>([["binary_sensor.igor_cle", "on"]]);
  const appels = { oneShot: 0, repondre: 0 };
  const banc = {
    etats, appels, questions: [], texte: "",
    reponseModele: '{"phrase":"Votre conso.","pieces":[{"type":"carte","id":"c1"},{"type":"html"}]}',
    composition: { v: 1, phrase: "Votre conso.", suite: [], pieces: [{ id: "pAAAAAAAAAA", type: "vignette", sorte: "native", ref: { id: "c1" }, donnees: {} }] },
  } as unknown as Banc;
  const t = Date.UTC(2026, 11, 12, 10, 0);
  const d: ToileDeps = {
    oneShot: async () => {
      appels.oneShot++;
      return banc.reponseModele;
    },
    repondre: async (q, _role, _appareil, o) => {
      appels.repondre++;
      banc.questions.push(q);
      banc.vu = o;
      return { texte: banc.texte || `Réponse à ${q}`, ...(banc.composition ? { composition: banc.composition } : {}) };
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
    _res.locals.murDevice = "m".repeat(24);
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
    expect(j.plan.pieces).toMatchObject([{ type: "meteo", sorte: "native", ref: { lieu: "maison" } }]);
    expect(b.appels).toEqual({ oneShot: 0, repondre: 0 });
    expect(b.d.plafond.compte()).toBe(0);
  });

  it("niveau 2 : UN tour d'Igor qui compose ses pièces, la vignette porte sa config, aucun second appel", async () => {
    const r = await fetch(b.url + "/toile/demander", { method: "POST", headers: { "content-type": "application/json", "x-igor-pieces": "vignette,meteo,question" }, body: JSON.stringify({ question: "compare ma conso", ecran: "écran : vide" }) });
    expect(r.status).toBe(200);
    const j = (await r.json()) as { plan: { v: number; niveau: number; phrase: string; pieces: Array<Record<string, unknown>> } };
    expect(j.plan).toMatchObject({ v: 1, niveau: 2, phrase: "Votre conso." });
    expect(j.plan.pieces).toMatchObject([{ type: "vignette", ref: { id: "c1" }, donnees: { config: CARTES[0].config } }]);
    expect(b.appels).toEqual({ oneShot: 0, repondre: 1 });
    expect(b.vu).toEqual({ ecran: "écran : vide", types: ["vignette", "meteo", "question"] });
    expect(b.d.plafond.compte()).toBe(1);
  });

  it("la réponse dit le moteur qui a vraiment répondu : le tour, sinon règle écrite, sinon neutre", async () => {
    // Le niveau 1 : aucune modèle.
    const n1 = (await (await post("/toile/demander", { question: "Quelle est la météo ?" })).json()) as { moteur: unknown };
    expect(n1.moteur).toEqual({ qui: "autre", libelle: "règle écrite d'Igor (sans modèle)" });
    // Un tour qui ne dit rien de son moteur : neutre, rien d'inventé.
    const inconnu = (await (await post("/toile/demander", { question: "compare ma conso" })).json()) as { moteur: unknown };
    expect(inconnu.moteur).toEqual({ qui: "autre", libelle: "Igor" });
    // Un tour qui le dit.
    const repondre = b.d.repondre;
    b.d.repondre = async (...a) => ({ ...(await repondre(...a) as { texte: string }), moteur: { qui: "mistral", libelle: "Mistral (la parole locale n'a pas su)" } });
    const mistral = (await (await post("/toile/demander", { question: "compare encore ma conso" })).json()) as { moteur: unknown; plan: unknown };
    expect(mistral.moteur).toEqual({ qui: "mistral", libelle: "Mistral (la parole locale n'a pas su)" });
    expect(mistral.plan).toBeDefined();
  });

  it("une publication de niveau 1 pendant un tour en cours ne vide pas son plan", async () => {
    const enCours = new EnCoursMur();
    b.d.enCours = enCours;
    enCours.commencer("autre", "d1");
    await post("/toile/demander", { question: "Quelle est la météo ?" });
    expect(enCours.lire("autre")?.demande).toBe("d1");
  });

  it("le tour du mur finit son plan en cours après la publication, et aussi après un échec", async () => {
    const enCours = new EnCoursMur();
    b.d.enCours = enCours;
    const appareil = "m".repeat(24);
    const repondre = b.d.repondre;
    b.d.repondre = async (...a) => {
      enCours.commencer(appareil, "d1");
      return repondre(...a);
    };
    expect((await post("/toile/demander", { question: "compare ma conso" })).status).toBe(200);
    expect(enCours.lire(appareil)).toBeUndefined();
    b.d.repondre = async () => {
      enCours.commencer(appareil, "d2");
      throw new Error("boum");
    };
    expect((await post("/toile/demander", { question: "compare encore" })).status).toBe(502);
    expect(enCours.lire(appareil)).toBeUndefined();
  });

  it("composerEtPublier : une composition de la voix n'appelle pas oneShot, et le plan est publié", async () => {
    const plan = await composerEtPublier(b.d, "compare ma conso", "Voici.", "voix", MUR, undefined, b.composition);
    expect(b.appels.oneShot).toBe(0);
    expect(plan.pieces).toHaveLength(1);
    expect(b.d.tableau.sourceDuDernier()).toBe("voix");
  });

  it("niveau 2 sans pièce composée : la réponse longue en texte", async () => {
    b.composition = undefined;
    b.texte = "a".repeat(400);
    const j = (await (await post("/toile/demander", { question: "compare ma conso" })).json()) as { plan: { pieces: Array<Record<string, unknown>> } };
    expect(j.plan.pieces).toMatchObject([{ type: "texte", sorte: "composee", ref: { corps: "a".repeat(400) } }]);
    expect(b.appels.oneShot).toBe(0);
  });

  it("une question posée : « la deuxième » y répond pendant 1 minute, la question rappelée à Igor", async () => {
    b.composition = { v: 1, phrase: "Laquelle ?", suite: [], question: "pQQQQQQQQQQ", pieces: [{ id: "pQQQQQQQQQQ", type: "question", sorte: "question", ref: { question: "Quelle lampe ?", choix: [{ texte: "Salon" }, { texte: "Cave" }] }, donnees: {} }] };
    await post("/toile/demander", { question: "allume la lampe" });
    b.composition = undefined;
    await post("/toile/demander", { question: "la deuxième" });
    expect(b.questions.at(-1)).toBe("Cave (ma réponse à votre question « Quelle lampe ? »)");
  });

  it("M-3 : un 429 ne consomme pas la question en attente ; le plafond n'est pas pris pour rien", async () => {
    b.server.close();
    b = await monter(1);
    b.composition = { v: 1, phrase: "Laquelle ?", suite: [], question: "pQQQQQQQQQQ", pieces: [{ id: "pQQQQQQQQQQ", type: "question", sorte: "question", ref: { question: "Quelle lampe ?", choix: [{ texte: "Salon" }, { texte: "Cave" }] }, donnees: {} }] };
    await post("/toile/demander", { question: "allume la lampe" });
    b.composition = undefined;
    // Le plafond est atteint : 429, la question attend toujours.
    expect((await post("/toile/demander", { question: "la deuxième" })).status).toBe(429);
    b.d.plafond = new PlafondToile(200, () => Date.UTC(2026, 11, 12, 10, 0));
    // (Le routeur lit d.plafond à chaque demande.)
    await post("/toile/demander", { question: "la deuxième" });
    expect(b.questions.at(-1)).toBe("Cave (ma réponse à votre question « Quelle lampe ? »)");
  });

  it("M-b : un plafond partagé qui refuse rend le tour du jour pris", async () => {
    b.server.close();
    b = await monter(0);
    b.server.close();
    // Un seul tour du jour pour ce banc : s'il était perdu au premier refus, le second échouerait.
    b.d.tours = new PlafondToile(1, () => Date.UTC(2026, 11, 12, 10, 0));
    const express2 = (await import("express")).default;
    const app = express2();
    app.use((req: Request, res: Response, next: NextFunction) => { (req as Request & { role?: Role }).role = roleCourant; res.locals.murDevice = "m".repeat(24); next(); });
    app.use("/mur/api", createToileRouter(b.d));
    b.server = app.listen(0);
    await new Promise<void>((r) => b.server.once("listening", () => r()));
    b.url = `http://127.0.0.1:${(b.server.address() as AddressInfo).port}/mur/api`;
    expect((await post("/toile/demander", { question: "compare ma conso" })).status).toBe(429);
    expect(b.d.tours.compte()).toBe(0);
    b.d.plafond = new PlafondToile(200, () => Date.UTC(2026, 11, 12, 10, 0));
    expect((await post("/toile/demander", { question: "compare ma conso" })).status).toBe(200);
  });

  it("M-5 : le niveau 1 B2 passe par apresPlan (Récents) ; la question d'Igor passe avant la musique", async () => {
    const vus: string[] = [];
    const niveau1: string[] = [];
    b.d.apresPlan = (_a, q) => { vus.push(q); };
    b.d.niveau1 = [async (q) => { niveau1.push(q); return /deuxi|musique/.test(q) ? { v: 1, phrase: "Musique.", pieces: [], suite: [], niveau: 1, raison: "r" } as never : undefined; }];
    await post("/toile/demander", { question: "mets de la musique" });
    expect(vus).toEqual(["mets de la musique"]);
    b.composition = { v: 1, phrase: "Laquelle ?", suite: [], question: "pQQQQQQQQQQ", pieces: [{ id: "pQQQQQQQQQQ", type: "question", sorte: "question", ref: { question: "Quelle lampe ?", choix: [{ texte: "Salon" }, { texte: "Cave" }] }, donnees: {} }] };
    await post("/toile/demander", { question: "allume la lampe" });
    b.composition = undefined;
    niveau1.length = 0;
    await post("/toile/demander", { question: "la deuxième" });
    expect(niveau1).toEqual([]);
    expect(b.questions.at(-1)).toBe("Cave (ma réponse à votre question « Quelle lampe ? »)");
  });

  it("plafond du jour atteint : 429 et Igor n'est pas appelé", async () => {
    b.server.close();
    b = await monter(0);
    const r = await post("/toile/demander", { question: "compare ma conso" });
    expect(r.status).toBe(429);
    expect(b.appels).toEqual({ oneShot: 0, repondre: 0 });
  });

  it("réparation du mur : une réponse vide d'Igor devient une erreur dite (le modèle a répondu : le tour reste compté)", async () => {
    b.composition = undefined;
    b.d.repondre = async () => { b.appels.repondre++; return { texte: "  " }; };
    const r = await post("/toile/demander", { question: "compare ma conso" });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "vide", phrase: "Igor n'a rien répondu. Réessayez dans un instant." });
    expect(b.d.plafond.compte()).toBe(1);
    // Rien n'est publié : la toile ne montre pas une réponse vide.
    expect(((await (await fetch(b.url + "/toile/etat")).json()) as { mode: string }).mode).not.toBe("toile");
  });

  it("réparation du mur : Igor en panne, 502, le tour reste compté et l'erreur est journalisée (sans la question)", async () => {
    const lignes: string[] = [];
    b.d.log = (l) => lignes.push(l);
    b.d.repondre = async () => { throw new Error("modèle injoignable"); };
    const r = await post("/toile/demander", { question: "compare ma conso secrète" });
    expect(r.status).toBe(502);
    expect(b.d.plafond.compte()).toBe(1);
    expect(lignes.join("\n")).toContain("modèle injoignable");
    expect(lignes.join("\n")).not.toContain("secrète");
  });

  it("un refus avant le modèle (mur sans propriétaire) rend le tour aux plafonds", async () => {
    b.d.repondre = async () => { throw new AvantModele("ce mur n'a pas de propriétaire"); };
    const r = await post("/toile/demander", { question: "compare ma conso" });
    expect(r.status).toBe(502);
    expect(b.d.plafond.compte()).toBe(0);
  });

  it("réparation du mur : une erreur du niveau 1 est journalisée, et la demande continue", async () => {
    const lignes: string[] = [];
    b.d.log = (l) => lignes.push(l);
    b.d.niveau1 = [async () => { throw new Error("musique cassée"); }];
    expect((await post("/toile/demander", { question: "compare ma conso" })).status).toBe(200);
    expect(lignes.join("\n")).toContain("musique cassée");
  });

  it("le plan est publié sur la toile", async () => {
    await post("/toile/demander", { question: "compare ma conso" });
    const e = (await (await fetch(b.url + "/toile/etat")).json()) as { mode: string; plan?: { pieces: Array<Record<string, unknown>> } };
    expect(e.mode).toBe("toile");
    expect(e.plan?.pieces[0]).toMatchObject({ type: "vignette", ref: { id: "c1" }, donnees: { config: CARTES[0].config } });
  });

  it("au-delà du plafond : 429 sans appeler Igor ; le niveau 1 continue", async () => {
    b.server.close();
    b = await monter(1);
    await post("/toile/demander", { question: "compare ma conso" });
    const r = await post("/toile/demander", { question: "et hier ?" });
    expect(r.status).toBe(429);
    expect(b.appels).toEqual({ oneShot: 0, repondre: 1 });
    const m = (await (await post("/toile/demander", { question: "la météo" })).json()) as { plan: { niveau: number } };
    expect(m.plan.niveau).toBe(1);
  });

  it("la voix : une réponse du modèle illisible donne un texte avec la réponse d'Igor", async () => {
    b.reponseModele = "désolé";
    const plan = await composerEtPublier(b.d, "compare ma conso", "Réponse à compare ma conso", "voix", MUR);
    expect(plan.pieces).toMatchObject([{ type: "texte", ref: { corps: "Réponse à compare ma conso" } }]);
  });

  it("niveau 1 : « la carte » ouvre explorer centré sur la maison ; pas « la carte bancaire »", async () => {
    const j = (await (await post("/toile/demander", { question: "montre la carte" })).json()) as { plan: { niveau: number; pieces: Array<Record<string, unknown>> } };
    expect(j.plan.niveau).toBe(1);
    expect(j.plan.pieces).toMatchObject([{ type: "explorer", ref: { centre: "maison" } }]);
    await post("/toile/demander", { question: "où est ma carte bancaire" });
    expect(b.appels.repondre).toBe(1);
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

  it("l'écran donné au tour d'Igor est coupé à 1 200 caractères", async () => {
    await post("/toile/demander", { question: "compare ma conso", ecran: "z".repeat(5000) });
    expect(b.vu?.ecran).toHaveLength(1200);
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

  it("voix : ce que l'oreille signale se lit clé présente seulement, et jamais d'une oreille qui ne signale rien", async () => {
    const vocal = new EcouteMur();
    b.d.vocal = vocal;
    const lire = async () => ((await (await fetch(b.url + "/toile/etat")).json()) as { voix?: unknown }).voix;
    expect(await lire()).toBeUndefined();
    vocal.signaler({ entend: true });
    expect(await lire()).toEqual({ entend: true, dit: false });
    b.etats.set("binary_sensor.igor_cle", "off");
    expect(await lire()).toBeUndefined();
    b.etats.set("binary_sensor.igor_cle", "on");
  });

  it("vocal : la conversation de l'oreille se lit clé présente ; le tour, publié comme celui d'un mur, n'apparaît qu'une fois (même plan)", async () => {
    const vocal = new EcouteMur();
    b.d.vocal = vocal;
    const lire = async () => (await (await fetch(b.url + "/toile/etat")).json()) as { vocal?: { id: number; phase: string; demande?: string }; plan?: { phrase: string; source?: string } };
    expect((await lire()).vocal).toBeUndefined();
    vocal.ecouter();
    expect((await lire()).vocal).toEqual({ id: 1, phase: "ecoute" });
    vocal.demander("quelle heure est-il");
    // La fin : le plan est publié (source « mur », sa phrase est montrée) PUIS l'état passe à « fin ».
    await composerEtPublier(b.d, "quelle heure est-il", "Il est midi.", "mur", MUR);
    vocal.finir();
    const e = await lire();
    expect(e.vocal).toEqual({ id: 1, phase: "fin", demande: "quelle heure est-il" });
    expect(e.plan?.source).toBe("mur");
    expect(e.plan?.phrase).toBe("Il est midi.");
    // Clé retirée : plus rien de la conversation (le verrou ne dit rien).
    b.etats.set("binary_sensor.igor_cle", "off");
    expect((await lire()).vocal).toBeUndefined();
    roleCourant = VERROUILLE;
    expect(Object.keys((await lire()) as object).sort()).toEqual(["mode", "version"]);
  });

  it("en_cours : les pièces déjà composées, pour le mur clé présente seulement", async () => {
    const enCours = new EnCoursMur();
    b.d.enCours = enCours;
    const appareil = "m".repeat(24);
    enCours.commencer(appareil, "d1");
    enCours.ajouter(appareil, "d1", { id: "pAAAAAAAAAA", type: "meteo", sorte: "native", ref: { lieu: "maison" }, donnees: {} } as PieceIgor);
    const lire = async () => (await (await fetch(b.url + "/toile/etat")).json()) as Record<string, unknown>;
    const e = await lire();
    expect(e.en_cours).toMatchObject({ demande: "d1", pieces: [{ id: "pAAAAAAAAAA", type: "meteo" }] });
    // Clé retirée : le verrou et rien d'autre.
    b.etats.set("binary_sensor.igor_cle", "off");
    expect((await lire()).en_cours).toBeUndefined();
    b.etats.set("binary_sensor.igor_cle", "on");
    // Un rôle sans `wall` n'y a pas droit.
    roleCourant = VERROUILLE;
    expect(Object.keys(await lire()).sort()).toEqual(["mode", "version"]);
    roleCourant = MUR;
    // Une demande sans pièce encore : rien à montrer.
    enCours.commencer(appareil, "d2");
    expect((await lire()).en_cours).toMatchObject({ demande: "d2", pieces: [] });
    enCours.finir(appareil);
    expect((await lire()).en_cours).toBeUndefined();
  });

  it("clé retirée : la lecture vide aussi la table, un ancien plan ne revient pas à la clé reposée", async () => {
    const enCours = new EnCoursMur();
    b.d.enCours = enCours;
    const appareil = "m".repeat(24);
    enCours.commencer(appareil, "d1");
    b.etats.set("binary_sensor.igor_cle", "off");
    await fetch(b.url + "/toile/etat");
    b.etats.set("binary_sensor.igor_cle", "on");
    expect(enCours.lire(appareil)).toBeUndefined();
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
    expect(plan.pieces).toMatchObject([{ type: "vignette", ref: { id: "c1" } }]);
    expect(b.appels.oneShot).toBe(1);
    expect(b.d.tableau.etat("on", false).plan).toEqual(plan);
  });
});

describe("GET /toile/etat : la source du plan", () => {
  it("un plan dit à la voix porte source « voix » (le mur n'en montre que les pièces) ; un plan du mur, « mur »", async () => {
    await composerEtPublier(b.d, "compare ma conso", "Vous avez consommé 12 kWh.", "voix", MUR);
    const lire = async () => (await (await fetch(b.url + "/toile/etat")).json()) as { plan?: { source?: string } };
    expect((await lire()).plan?.source).toBe("voix");
    await composerEtPublier(b.d, "compare ma conso", "Vous avez consommé 12 kWh.", "mur", MUR);
    expect((await lire()).plan?.source).toBe("mur");
  });
});

describe("l'itinéraire dit à la voix (niveau 1, sans composition ni modèle)", () => {
  const MAISON = { entity_id: "zone.home", state: "zoning", attributes: { latitude: 48.8675, longitude: 2.3638 } };
  const appels: string[] = [];
  const geo = {
    enabled: true,
    internal: async (_m: "GET" | "POST", path: string) => {
      appels.push(path);
      if (path.endsWith("car_search")) return { status: 200, body: { ok: true, results: [{ name: "Porte d'Orléans", lat: 48.8233, lon: 2.3258 }] } };
      return { status: 200, body: { enabled: true, ok: true, route: { mode: "transit", legs: [{ mode: "subway", kind: "métro", line: "4", color: "#BB4C9C", duration: 900, coords: [[2.36, 48.86], [2.33, 48.82]], from: "République", to: "Porte d'Orléans" }] } } };
    },
  };
  beforeEach(() => {
    appels.length = 0;
    setPiecesAcces({ etats: async () => [MAISON], geo });
  });
  afterEach(() => setPiecesAcces({}));

  it("« quel est mon trajet de chez moi jusqu'à Porte d'Orléans » : une pièce explorer avec itinéraire, remplie", async () => {
    const plan = await composerEtPublier(b.d, "quel est mon trajet de chez moi jusqu'à Porte d'Orléans", "Voici le trajet.", "voix", MUR);
    expect(plan.niveau).toBe(1);
    expect(plan.pieces).toMatchObject([{ type: "explorer", ref: { itineraire: { de: "maison", a: { recherche: "Porte d'Orléans" } } }, donnees: { itineraire: { minutes: 15 } } }]);
    expect(b.appels).toEqual({ oneShot: 0, repondre: 0 });
    expect(b.d.tableau.etat("on", false).plan).toEqual(plan);
  });

  it("« allume le salon » ne donne pas d'itinéraire", async () => {
    const plan = await composerEtPublier(b.d, "allume le salon", "C'est fait.", "voix", MUR);
    expect(plan.pieces.some((p) => p.type === "explorer")).toBe(false);
    expect(appels).toEqual([]);
  });

  it("igor-geo en panne : la phrase dit l'erreur, jamais une carte vide ni « Voici le trajet »", async () => {
    setPiecesAcces({ etats: async () => [MAISON] });
    const plan = await composerEtPublier(b.d, "itinéraire jusqu'à la gare Saint-Lazare", "", "voix", MUR);
    expect(plan.pieces).toEqual([]);
    expect(plan.phrase).toMatch(/pas disponibles/);
    expect(plan.phrase).not.toMatch(/^Voici/);
  });

  it("deux lieux proches : la phrase propose les noms trouvés", async () => {
    const deux = { enabled: true, internal: async () => ({ status: 200, body: { ok: true, results: [{ name: "République (métro)", lat: 48.8675, lon: 2.3638 }, { name: "République (tram)", lat: 48.8678, lon: 2.3641 }] } }) };
    setPiecesAcces({ etats: async () => [MAISON], geo: deux });
    const plan = await composerEtPublier(b.d, "comment aller à République", "", "voix", MUR);
    expect(plan.pieces).toEqual([]);
    expect(plan.phrase).toContain("République (métro)");
    expect(plan.phrase).toContain("République (tram)");
    expect(plan.phrase).not.toContain("Ask the person");
  });

  it("la demande écrite du mur passe par le même chemin", async () => {
    const r = await post("/toile/demander", { question: "comment aller de chez moi à Porte d'Orléans" });
    const j = (await r.json()) as { plan: { niveau: number; pieces: Array<{ type: string; donnees: Record<string, unknown> }> } };
    expect(j.plan.niveau).toBe(1);
    expect(j.plan.pieces[0]).toMatchObject({ type: "explorer", donnees: { itineraire: { minutes: 15 } } });
    expect(b.appels.repondre).toBe(0);
  });
});

describe("les passages d'une ligne, demandés au mur (niveau 1, sans modèle)", () => {
  const APP = "m".repeat(24);
  let memoire: MemoireMur;
  let source: SourcePassages;
  const MAISON = { entity_id: "zone.home", state: "0", attributes: { latitude: 45.5, longitude: 4.8 } };
  beforeEach(() => {
    memoire = new MemoireMur();
    const geo = {
      enabled: true,
      internal: async (_m: string, c: string) => c.startsWith("/geo/places/near")
        ? { status: 200, body: { ok: true, library: "ready", places: [{ name: "Gare", lat: 45.5005, lon: 4.8 }] } }
        : { status: 200, body: { ok: true, departures: [{ line: "J", direction: "Pontoise", min: 6 }] } },
    };
    source = new SourcePassages({ geo: geo as never, etats: async () => [MAISON], memoire });
    brancherPiecePassages(source);
    setPiecesAcces({ etats: async () => [MAISON] });
    b.d.reglerPassages = (a, r) => source.regler(a, r);
  });
  afterEach(() => setPiecesAcces({}));

  it("écrit : règle le mur, publie l'écran passages, aucun appel au modèle", async () => {
    const r = await post("/toile/demander", { question: "je veux que tu me mettes tous les prochains arrêts de la ligne J" });
    const j = (await r.json()) as { plan: { niveau: number; phrase: string; pieces: Array<{ type: string; titre?: string }> } };
    expect(r.status).toBe(200);
    expect(j.plan.niveau).toBe(1);
    expect(j.plan.pieces).toMatchObject([{ type: "passages", titre: "Gare" }]);
    expect(j.plan.phrase).toContain("ligne J");
    expect(memoire.passages(APP)).toEqual({ arret: "Gare", ligne: "J" });
    expect(b.appels).toEqual({ oneShot: 0, repondre: 0 });
  });

  it("aucun arrêt ne sert la ligne : rien n'est gardé, une pièce texte porte la phrase", async () => {
    const r = await post("/toile/demander", { question: "les prochains trains de la ligne Z" });
    const j = (await r.json()) as { plan: { phrase: string; pieces: Array<{ type: string; ref: { corps?: string } }> } };
    expect(j.plan.phrase).toBe("Je ne vois pas de départ de la ligne Z dans les 2 prochaines heures près de la maison.");
    expect(j.plan.pieces).toMatchObject([{ type: "texte", ref: { corps: j.plan.phrase } }]);
    expect(memoire.passages(APP)).toBeUndefined();
  });

  it("une commande de la maison ne règle rien", async () => {
    await post("/toile/demander", { question: "allume la ligne de lumières" });
    expect(memoire.passages(APP)).toBeUndefined();
    expect(b.appels.repondre).toBe(1);
  });

  it("clé retirée : 403, rien n'est réglé", async () => {
    b.etats.set("binary_sensor.igor_cle", "off");
    roleCourant = VERROUILLE;
    expect((await post("/toile/demander", { question: "mets-moi la ligne J" })).status).toBe(403);
    expect(memoire.passages(APP)).toBeUndefined();
  });

  it("dit à voix haute : publierPassagesDits publie l'écran passages (ou la phrase seule) de CE mur", async () => {
    await source.regler(APP, { ligne: "J" });
    await publierPassagesDits(b.d, MUR, APP, { phrase: "Voici la ligne J.", regle: true });
    expect((b.d.tableau.etat("on", false).plan as unknown as { pieces: Array<{ type: string }> }).pieces).toMatchObject([{ type: "passages" }]);
    await publierPassagesDits(b.d, MUR, APP, { phrase: "Je ne vois pas de départ.", regle: false });
    expect((b.d.tableau.etat("on", false).plan as unknown as { pieces: Array<{ type: string }>; phrase: string })).toMatchObject({ phrase: "Je ne vois pas de départ.", pieces: [{ type: "texte" }] });
  });
});

describe("recent_id : la page sait quel Récent est sa fenêtre", () => {
  const APP = "m".repeat(24);
  let n: number;
  const lireEtat = async () => (await (await fetch(b.url + "/toile/etat")).json()) as Record<string, unknown>;
  beforeEach(() => {
    n = 0;
    b.d.derniersRecents = new Map();
    b.d.apresPlan = () => `recent-${++n}`;
  });

  it("chaque réponse qui publie un plan rend le recent_id, et /toile/etat celui du plan courant", async () => {
    const j = (await (await post("/toile/demander", { question: "Quelle est la météo ?" })).json()) as { recent_id?: string };
    expect(j.recent_id).toBe("recent-1");
    expect((await lireEtat()).recent_id).toBe("recent-1");
    // Un tour d'Igor (niveau 2) : l'id du plan composé.
    const k = (await (await post("/toile/demander", { question: "compare ma conso" })).json()) as { recent_id?: string };
    expect(k.recent_id).toBe("recent-2");
    expect((await lireEtat()).recent_id).toBe("recent-2");
  });

  it("sans Récent gardé (rien de rouvrable), pas de recent_id", async () => {
    b.d.apresPlan = () => undefined;
    const j = (await (await post("/toile/demander", { question: "Quelle est la météo ?" })).json()) as Record<string, unknown>;
    expect(j).not.toHaveProperty("recent_id");
    expect(await lireEtat()).not.toHaveProperty("recent_id");
  });

  it("clé retirée : /toile/etat ne rend plus rien, et l'id est oublié quand la clé revient", async () => {
    await post("/toile/demander", { question: "Quelle est la météo ?" });
    b.etats.set("binary_sensor.igor_cle", "off");
    expect(await lireEtat()).not.toHaveProperty("recent_id");
    expect(b.d.derniersRecents!.has(APP)).toBe(false);
    b.etats.set("binary_sensor.igor_cle", "on");
    expect(await lireEtat()).not.toHaveProperty("recent_id");
  });

  it("le verrou ne rend jamais d'id", async () => {
    await post("/toile/demander", { question: "Quelle est la météo ?" });
    roleCourant = VERROUILLE;
    expect(Object.keys(await lireEtat()).sort()).toEqual(["mode", "version"]);
  });

  it("les plans dits entrent aussi dans les Récents : passages dits (noterPlan) et réponse dite", async () => {
    const vus: Array<[string, string]> = [];
    b.d.apresPlan = (a, q) => { vus.push([a, q]); return `recent-${++n}`; };
    await publierPassagesDits(b.d, MUR, APP, { phrase: "Je ne vois pas de départ.", regle: false, question: "la ligne Z" });
    expect(vus).toEqual([[APP, "la ligne Z"]]);
    expect((await lireEtat()).recent_id).toBe("recent-1");
    const plan = await composerEtPublier(b.d, "la météo", "Voici.", "voix", MUR);
    expect(noterPlan(b.d, APP, "la météo", plan)).toBe("recent-2");
    expect((await lireEtat()).recent_id).toBe("recent-2");
  });
});

describe("le niveau 1 qui sort de la maison passe sous les quotas du mur (I-1)", () => {
  const MAISON = { entity_id: "zone.home", state: "zoning", attributes: { latitude: 48.8675, longitude: 2.3638 } };
  const appels: string[] = [];
  const geo = {
    enabled: true,
    internal: async (_m: "GET" | "POST", path: string) => {
      appels.push(path);
      if (path.endsWith("car_search")) return { status: 200, body: { ok: true, results: [{ name: "Porte d'Orléans", lat: 48.8233, lon: 2.3258 }] } };
      return { status: 200, body: { enabled: true, ok: true, route: { mode: "transit", legs: [{ mode: "subway", kind: "métro", line: "4", color: "#BB4C9C", duration: 900, coords: [[2.36, 48.86], [2.33, 48.82]], from: "République", to: "Porte d'Orléans" }] } } };
    },
  };
  beforeEach(() => {
    appels.length = 0;
    setPiecesAcces({ etats: async () => [MAISON], geo });
  });
  afterEach(() => setPiecesAcces({}));

  it("la 11e demande de trajet dans la minute reçoit 429 et n'appelle pas igor-geo", async () => {
    for (let i = 0; i < 10; i++) expect((await post("/toile/demander", { question: "trajet jusqu'à Porte d'Orléans" })).status).toBe(200);
    const avant = appels.length;
    expect(avant).toBeGreaterThan(0);
    expect((await post("/toile/demander", { question: "trajet jusqu'à Porte d'Orléans" })).status).toBe(429);
    expect(appels.length).toBe(avant);
  });

  it("le plafond du jour s'applique aussi : le trajet compte un tour", async () => {
    await post("/toile/demander", { question: "trajet jusqu'à Porte d'Orléans" });
    expect(b.d.plafond.compte()).toBe(1);
  });

  it("un rôle sans talk : 403, aucun appel à igor-geo", async () => {
    roleCourant = role({ name: "mur", wall: true, talk: false, geo: "carte" } as never);
    expect((await post("/toile/demander", { question: "trajet jusqu'à Porte d'Orléans" })).status).toBe(403);
    expect(appels).toEqual([]);
  });

  it("le réglage des passages passe sous les mêmes quotas", async () => {
    let n = 0;
    b.d.reglerPassages = async () => { n++; return { phrase: "Voici les passages.", regle: false }; };
    for (let i = 0; i < 10; i++) expect((await post("/toile/demander", { question: "les prochains arrêts de la ligne J" })).status).toBe(200);
    expect((await post("/toile/demander", { question: "les prochains arrêts de la ligne J" })).status).toBe(429);
    expect(n).toBe(10);
    roleCourant = role({ name: "mur", wall: true, talk: false, geo: "carte" } as never);
    expect((await post("/toile/demander", { question: "les prochains arrêts de la ligne J" })).status).toBe(403);
    expect(n).toBe(10);
  });

  it("la carte et la météo (qui ne sortent pas) restent libres de quota", async () => {
    for (let i = 0; i < 12; i++) expect((await post("/toile/demander", { question: "la carte" })).status).toBe(200);
    expect(b.d.plafond.compte()).toBe(0);
  });
});

describe("le droit geo du rôle pour les trajets (I-2)", () => {
  const MAISON = { entity_id: "zone.home", state: "zoning", attributes: { latitude: 48.8675, longitude: 2.3638 } };
  const appels: string[] = [];
  const geo = { enabled: true, internal: async (_m: string, path: string) => { appels.push(path); return { status: 200, body: { ok: true, results: [] } }; } };
  const SANS_GEO = role({ name: "mur", wall: true, talk: true, geo: "none", read: [] } as never);
  beforeEach(() => {
    appels.length = 0;
    setPiecesAcces({ etats: async () => [MAISON], geo });
  });
  afterEach(() => setPiecesAcces({}));

  it("écrit : un rôle geo none reçoit une pièce texte, sans appel à igor-geo", async () => {
    roleCourant = SANS_GEO;
    const r = await post("/toile/demander", { question: "comment aller de chez moi à Porte d'Orléans" });
    expect(r.status).toBe(200);
    const j = (await r.json()) as { plan: { phrase: string; pieces: Array<{ type: string; ref: { corps?: string } }> } };
    expect(j.plan.pieces).toHaveLength(1);
    expect(j.plan.pieces[0]).toMatchObject({ type: "texte", ref: { corps: "Les trajets ne sont pas ouverts à cet appareil" } });
    expect(appels).toEqual([]);
  });

  it("voix : composerEtPublier avec un rôle geo none, même pièce texte, aucun appel", async () => {
    const plan = await composerEtPublier(b.d, "quel est mon trajet de chez moi jusqu'à Porte d'Orléans", "", "voix", SANS_GEO);
    expect(plan.pieces).toMatchObject([{ type: "texte", ref: { corps: expect.stringMatching(/ne sont pas ouverts à cet appareil/) } }]);
    expect(appels).toEqual([]);
  });

  it("un rôle geo carte garde l'itinéraire", async () => {
    await composerEtPublier(b.d, "quel est mon trajet de chez moi jusqu'à Porte d'Orléans", "", "voix", MUR);
    expect(appels.length).toBeGreaterThan(0);
  });
});

describe("le mode discussion au mur (croquis 160)", () => {
  it("GET /toile/etat rend l'état rapporté par l'oreille, clé présente seulement", async () => {
    const discussion = new EtatDiscussion(() => Date.UTC(2026, 11, 12, 10, 0));
    b.d.discussion = discussion;
    const lire = async () => (await (await fetch(b.url + "/toile/etat")).json()) as { discussion?: unknown };
    expect((await lire()).discussion).toEqual({ presente: false, actif: false });
    discussion.rapporter({ actif: true, resteS: 120 });
    expect((await lire()).discussion).toEqual({ presente: true, actif: true, jusqua: Date.UTC(2026, 11, 12, 10, 2) });
    b.etats.set("binary_sensor.igor_cle", "off");
    expect((await lire()).discussion).toBeUndefined();
  });

  it("POST /toile/discussion pose l'ordre du mur ; refusé sans oreille, sans clé, hors du mur, corps faux", async () => {
    const discussion = new EtatDiscussion(() => Date.UTC(2026, 11, 12, 10, 0));
    b.d.discussion = discussion;
    expect((await post("/toile/discussion", { actif: true })).status).toBe(409);
    discussion.rapporter({ actif: false, resteS: 0 });
    expect((await post("/toile/discussion", { actif: "oui" })).status).toBe(400);
    const r = await post("/toile/discussion", { actif: true });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(discussion.rapporter({ actif: false, resteS: 0 })).toMatchObject({ actif: true, source: "mur" });
    b.etats.set("binary_sensor.igor_cle", "off");
    // Clé retirée : le mur ne peut plus ouvrir, mais peut toujours fermer une discussion en cours.
    expect((await post("/toile/discussion", { actif: true })).status).toBe(403);
    expect((await post("/toile/discussion", { actif: false })).status).toBe(200);
    b.etats.set("binary_sensor.igor_cle", "on");
    roleCourant = VERROUILLE;
    expect((await post("/toile/discussion", { actif: false })).status).toBe(403);
    roleCourant = MUR;
    delete b.d.discussion;
    expect((await post("/toile/discussion", { actif: false })).status).toBe(503);
  });
  it("POST /toile/discussion : 6 ordres par minute au plus (chacun fait parler l'oreille)", async () => {
    let t = Date.UTC(2026, 11, 12, 10, 0);
    const discussion = new EtatDiscussion(() => t);
    b.d.discussion = discussion;
    discussion.rapporter({ actif: false, resteS: 0 });
    for (let i = 0; i < 6; i++) expect((await post("/toile/discussion", { actif: i % 2 === 0 })).status).toBe(200);
    expect((await post("/toile/discussion", { actif: true })).status).toBe(429);
  });
});

describe("la maison qui écoute dans la toile (plan du 21 décembre 2026)", () => {
  it("GET /toile/etat porte sourdine, invite, seul, locuteur (pour le mur seulement)", async () => {
    b.d.etatMaison = () => ({ sourdine: { active: true, jusqu_a: null, cause: "bouton" }, invite: true, seul: null, locuteur: null });
    const e = await (await fetch(b.url + "/toile/etat")).json();
    expect(e).toMatchObject({ sourdine: { active: true, cause: "bouton" }, invite: true, seul: null, locuteur: null });
    roleCourant = VERROUILLE;
    const v = (await (await fetch(b.url + "/toile/etat")).json()) as { sourdine?: unknown };
    expect(v.sourdine).toBeUndefined();
  });

  it("un tour arrêté par Stop : 409 « arrete », rien de publié", async () => {
    const { ArretDemande } = await import("./maison/arret.js");
    b.d.repondre = async () => { throw new ArretDemande(); };
    const r = await post("/toile/demander", { question: "raconte une longue histoire" });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "arrete" });
  });
});
