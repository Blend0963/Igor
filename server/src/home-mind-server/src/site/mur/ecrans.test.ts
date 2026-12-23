/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createEcransMurRouter, journee, type DepsEcrans } from "./ecrans.js";
import { RecentsMur } from "./recents.js";
import { JETONS } from "../../pieces/actions.js";
import { JetonsFiche } from "./jetons-mur.js";
import type { Role } from "../roles.js";
import { MemoireMur } from "./memoire-mur.js";
import { Transitions } from "./transitions.js";
import type { Passages } from "./passages.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true, geo: "carte" });
const T = Date.UTC(2026, 11, 12, 9, 0);
const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed?: string } => ({ entity_id, state, attributes });

let server: Server;
let url: string;
let cle: string;
let roleCourant: Role;
let verrouille = false;
let envois: { personne: string; d: unknown }[];
let recents: RecentsMur;
let veilles: string[];
let accuseEcran: "accuse" | "sans_accuse" | "injoignable" | undefined;
let fiches: JetonsFiche;
let horloge: number;
let lisibleFiche: (id: string) => boolean;
let agendaCourant: { titre: string; debut: number; journee: boolean; fin?: number; couleur?: string }[];
// `true` : l'agenda simulé ne rend que ce qui commence dans la journée demandée, comme le vrai.
let parJour = false;
let etatsCourants: ReturnType<typeof E>[];
let passagesCourants: Passages;
let passagesVus: (string | undefined)[];
let recentCourant: string | undefined;
let rouvertes: Array<{ pieces: Array<{ type: string }> }>;
let memoire: MemoireMur;
let admissionCourante: { prendre: (r: Role) => { status: 403 | 429; corps: { error: string } } | undefined } | undefined;
let agirAppels: { jeton: string }[];
let phraseCourante: { phrase: string; mot: string | null } | undefined;
let phrasesDemandees: (string | undefined)[];
let agirReponse: { status: number; body: Record<string, unknown> };
const agirAttente: { p?: Promise<void> } = {};
let appelPermis: (s: string) => boolean;
let proprioIgor = true;
const MUR_ID = "m".repeat(24);

beforeEach(async () => {
  cle = "on";
  proprioIgor = true;
  roleCourant = MUR;
  verrouille = false;
  envois = [];
  veilles = [];
  accuseEcran = undefined;
  horloge = T;
  lisibleFiche = () => true;
  parJour = false;
  agendaCourant = [{ titre: "Dentiste", debut: T + 3_600_000, journee: false }, { titre: "Passé", debut: T - 5 * 3_600_000, journee: false }];
  etatsCourants = [E("light.salon", "on"), E("light.cuisine", "off"), E("lock.entree", "locked"), E("sensor.proxmox_cpu", "12", { unit_of_measurement: "%" }), E("switch.vm_101", "on", { friendly_name: "VM 101" })];
  passagesCourants = { etat: "indisponible", departs: [] };
  passagesVus = [];
  recentCourant = undefined;
  rouvertes = [];
  memoire = new MemoireMur();
  admissionCourante = undefined;
  agirAppels = [];
  phraseCourante = { phrase: "Cinq degrés et ciel clair.", mot: "Cinq degrés" };
  phrasesDemandees = [];
  agirReponse = { status: 200, body: { ok: true, etats: [] } };
  appelPermis = (s) => s !== "lock.unlock";
  fiches = new JetonsFiche(() => horloge);
  recents = new RecentsMur({ now: () => T });
  const d: DepsEcrans = {
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    etats: async () => etatsCourants,
    pieces: () => [{ nom: "Salon", entites: ["light.salon"] }],
    portee: async () => ({ lisible: (id: string) => lisibleFiche(id), droits: { peutAppeler: (s) => appelPermis(s), son: false } }),
    proprietaire: (a) => (a === "m".repeat(24) ? "alice" : undefined),
    proprietaireDIgor: () => proprioIgor,
    agenda: (_p, de, a) => (parJour ? agendaCourant.filter((o) => o.debut >= de && o.debut < a) : agendaCourant),
    passages: { proches: async (a?: string) => { passagesVus.push(a); return passagesCourants; } } as never,
    memoire,
    transitions: new Transitions(),
    agir: async (_t: unknown, corps: { jeton: string }) => { agirAppels.push(corps); if (agirAttente.p) await agirAttente.p; return agirReponse; },
    motsFr: new URL("../../../public/site/mur-mots-fr.txt", import.meta.url).pathname,
    phraseMoment: async (personne) => { phrasesDemandees.push(personne); return phraseCourante; },
    fuseau: () => "Europe/Paris",
    recents,
    admission: { prendre: (r) => admissionCourante?.prendre(r) },
    recentId: () => recentCourant,
    rouvrir: async (_r, _a, rec) => (rouvertes.push(rec), { v: 1, phrase: rec.phrase, pieces: [], suite: [], niveau: 2, raison: "récent" }),
    envoyerDestination: (personne, d) => { envois.push({ personne, d }); return 1; },
    regles: () => ({ lumieres: ["light.salon"], volets: [], delai_s: 120, roles: ["mur"], cle_retiree_min: 5, role_mur: "mur", relance_min: 10 }),
    eteindreEcran: async (a) => { if (!accuseEcran) { veilles.push(a); return "accuse"; } return accuseEcran; },
    fiches,
    now: () => horloge,
  };
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    res.locals.murDevice = "m".repeat(24);
    if (verrouille) res.locals.murVerrouille = true;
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
    expect(v.pieces.map((p: { id: string }) => p.id)).toEqual(["salon", "lumieres", "securite"]);
    expect(v.reseau).toBe(true);
    expect(JSON.stringify(v)).not.toContain("jetons");
    const salon: any = await (await get("/toile/maison/salon")).json();
    expect(JETONS.lire(salon.appareils[0].jetons.basculer)?.acteur).toEqual({ porte: "mur", personne: "maison", role: "mur", appareil: "m".repeat(24) });
    const reseau: any = await (await get("/toile/maison/reseau")).json();
    expect(reseau.appareils[0]).toMatchObject({ entite: "sensor.proxmox_cpu", unite: "%" });
    expect((await get("/toile/maison/inconnue")).status).toBe(404);
    expect((await get("/toile/maison/..%2Fx")).status).toBe(400);
  });

  it("sert l'accueil : agenda du jour, « Tout éteindre », pas de noir", async () => {
    const a: any = await (await get("/toile/accueil")).json();
    expect(a.agenda).toEqual([{ titre: "Dentiste", debut: T + 3_600_000, journee: false }]);
    expect(a.allumes.n).toBe(1);
    expect(JETONS.lire(a.allumes.jeton)?.arguments).toMatchObject({ domain: "light", service: "turn_off", entity_id: ["light.salon"] });
    expect(a.noir).toBe(false);
    expect(a.nuit).toBeUndefined();
    expect(a.envoyer).toBe(true);
  });

  it("l'accueil donne la durée, la couleur du calendrier et le premier rendez-vous du lendemain", async () => {
    const DEMAIN = T + 24 * 3_600_000;
    agendaCourant = [
      { titre: "Dîner", debut: T + 3_600_000, fin: T + 9_000_000, journee: false, couleur: "#4fc8bd" },
      { titre: "Fête", debut: T, fin: T + 86_400_000, journee: true, couleur: "rouge" },
      { titre: "Dentiste", debut: DEMAIN, journee: false },
    ];
    parJour = true;
    const a: any = await (await get("/toile/accueil")).json();
    expect(a.agenda[0]).toEqual({ titre: "Dîner", debut: T + 3_600_000, fin: T + 9_000_000, journee: false, couleur: "#4fc8bd" });
    // Une journée entière n'a pas de durée ; une couleur qui n'en est pas une n'est pas rendue.
    expect(a.agenda[1]).toEqual({ titre: "Fête", debut: T, journee: true });
    expect(a.demain).toEqual({ titre: "Dentiste", debut: DEMAIN, journee: false });
    agendaCourant = agendaCourant.slice(0, 2);
    expect(((await (await get("/toile/accueil")).json()) as any).demain).toBeUndefined();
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

  const PIECE_METEO = { id: "pAAAAAAAAAA", type: "meteo", sorte: "native", ref: { lieu: "maison" }, donnees: {} } as never;
  const PIECE_VIGNETTE = { id: "pBBBBBBBBBB", type: "vignette", sorte: "native", ref: { id: "c1" }, donnees: {} } as never;
  const M = "m".repeat(24);

  it("la corbeille : jeter une fenêtre pose l'oubli en place, un jour plus tard, sur CE mur seulement", async () => {
    const r = recents.ajouter(M, "Météo ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    const autre = recents.ajouter("x".repeat(24), "Chez l'autre ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    const ok = await post("/toile/recents/jeter", { recent_id: r.id });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
    expect(recents.lire(M, r.id)).toMatchObject({ id: r.id, a: r.a, oublier_a: horloge + 86_400_000 });
    // Un Récent entièrement jeté n'apparaît plus dans la liste ; les autres ne portent pas oublier_a.
    expect(((await (await get("/toile/recents")).json()) as any).recents).toEqual([]);
    recents.ajouter(M, "Autre ?", { phrase: "Voici.", pieces: [PIECE_METEO] });
    const l2: any = await (await get("/toile/recents")).json();
    expect(l2.recents.find((x: any) => x.question === "Autre ?")).not.toHaveProperty("oublier_a");
    // Les Récents d'un autre mur ne se touchent pas.
    expect((await post("/toile/recents/jeter", { recent_id: autre.id })).status).toBe(404);
    expect(recents.liste("x".repeat(24))[0].oublier_a).toBeUndefined();
  });

  it("la corbeille : plan_id est accepté comme alias, jamais les deux ; une jetée rejouée répond 200 sans rien changer", async () => {
    const r = recents.ajouter(M, "Météo ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    expect((await post("/toile/recents/jeter", { plan_id: r.id })).status).toBe(200);
    const oubli = recents.lire(M, r.id)!.oublier_a;
    horloge += 3_600_000;
    expect((await post("/toile/recents/jeter", { plan_id: r.id })).status).toBe(200);
    expect((await post("/toile/recents/jeter", { recent_id: r.id })).status).toBe(200);
    expect(recents.lire(M, r.id)?.oublier_a).toBe(oubli);
    expect((await post("/toile/recents/jeter", { recent_id: r.id, plan_id: r.id })).status).toBe(400);
  });

  it("la corbeille : une question redemandée change l'id ; jeter avec l'id rendu (le frais) donne 200", async () => {
    const vieux = recents.ajouter(M, "Météo ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    const frais = recents.ajouter(M, "Météo ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    expect(frais.id).not.toBe(vieux.id);
    expect((await post("/toile/recents/jeter", { recent_id: frais.id })).status).toBe(200);
    expect(recents.lire(M, frais.id)?.oublier_a).toBe(horloge + 86_400_000);
  });

  it("la corbeille : une pièce, c'est une fenêtre ; sans piece, le plan entier", async () => {
    const r = recents.ajouter(M, "Deux ?", { phrase: "Voici.", pieces: [PIECE_METEO, PIECE_VIGNETTE] })!;
    expect((await post("/toile/recents/jeter", { recent_id: r.id, piece: 0 })).status).toBe(200);
    expect(recents.lire(M, r.id)).toMatchObject({ jetees: [0] });
    expect(recents.lire(M, r.id)?.oublier_a).toBeUndefined();
    // Rejouée : la pièce 1 est toujours là.
    expect((await post("/toile/recents/jeter", { recent_id: r.id, piece: 0 })).status).toBe(200);
    expect(recents.lire(M, r.id)).toMatchObject({ jetees: [0] });
    expect(recents.lire(M, r.id)?.oublier_a).toBeUndefined();
    expect((await post("/toile/recents/jeter", { recent_id: r.id, piece: 1 })).status).toBe(200);
    expect(recents.lire(M, r.id)?.oublier_a).toBe(horloge + 86_400_000);
    const e = recents.ajouter(M, "Entier ?", { phrase: "Voici.", pieces: [PIECE_METEO, PIECE_VIGNETTE] })!;
    expect((await post("/toile/recents/jeter", { recent_id: e.id })).status).toBe(200);
    expect(recents.lire(M, e.id)?.oublier_a).toBe(horloge + 86_400_000);
    expect(recents.lire(M, e.id)?.pieces).toHaveLength(2);
  });

  it("la corbeille : plan inconnu 404, corps mal formé ou piece hors bornes 400, jamais d'élément arbitraire", async () => {
    const r = recents.ajouter(M, "Météo ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    const avant = recents.liste(M).length;
    expect((await post("/toile/recents/jeter", { recent_id: "11111111-2222-3333-4444-555555555555" })).status).toBe(404);
    expect((await post("/toile/recents/jeter", { recent_id: "inconnu" })).status).toBe(404);
    for (const corps of [{}, { recent_id: 3 }, { recent_id: "" }, { recent_id: "a".repeat(101) }, { recent_id: "a", titre: "x" }, { piece: 0 },
      { recent_id: r.id, piece: -1 }, { recent_id: r.id, piece: 3 }, { recent_id: r.id, piece: 1.5 }, { recent_id: r.id, piece: "0" }, [], null]) {
      expect((await post("/toile/recents/jeter", corps)).status).toBe(400);
    }
    expect(recents.liste(M)).toHaveLength(avant);
    expect(recents.lire(M, r.id)?.oublier_a).toBeUndefined();
  });

  it("la corbeille : 403 sans clé ou hors d'un rôle de mur, et rien n'est touché", async () => {
    const r = recents.ajouter(M, "Météo ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    cle = "off";
    expect((await post("/toile/recents/jeter", { recent_id: r.id })).status).toBe(403);
    cle = "on";
    roleCourant = role({ wall: false });
    expect((await post("/toile/recents/jeter", { recent_id: r.id })).status).toBe(403);
    roleCourant = MUR;
    expect(recents.lire(M, r.id)?.oublier_a).toBeUndefined();
  });

  it("l'accueil ne montre pas les pièces jetées d'une épinglée ; épingler remet tout", async () => {
    const r = recents.ajouter(M, "Deux ?", { phrase: "Voici.", pieces: [PIECE_METEO, PIECE_VIGNETTE] })!;
    await post("/toile/recents/jeter", { recent_id: r.id, piece: 0 });
    await post("/toile/recents/epingle", { id: r.id, oui: true });
    const a: any = await (await get("/toile/accueil")).json();
    expect(a.epingles[0].pieces).toHaveLength(2);
    // Une épinglée dont une pièce a été jetée avant l'épingle : on la reprend entière.
    const q = recents.ajouter(M, "Trois ?", { phrase: "Voici.", pieces: [PIECE_METEO, PIECE_VIGNETTE] })!;
    await post("/toile/recents/jeter", { recent_id: q.id, piece: 1 });
    recents.lire(M, q.id)!.epingle = true;
    const b: any = await (await get("/toile/accueil")).json();
    expect(b.epingles.find((x: any) => x.id === q.id).pieces).toEqual([{ type: "meteo" }]);
  });

  it("un Récent entièrement jeté n'apparaît plus dans la liste", async () => {
    const r = recents.ajouter(M, "Deux ?", { phrase: "Voici.", pieces: [PIECE_METEO, PIECE_VIGNETTE] })!;
    await post("/toile/recents/jeter", { recent_id: r.id });
    const l: any = await (await get("/toile/recents")).json();
    expect(l.recents.find((x: any) => x.id === r.id)).toBeUndefined();
    await post("/toile/recents/jeter", { recent_id: r.id });
  });

  it("rouvrir après avoir jeté la pièce 0 : le plan rouvert n'a plus la pièce 0", async () => {
    const r = recents.ajouter(M, "Deux ?", { phrase: "Voici.", pieces: [PIECE_METEO, PIECE_VIGNETTE] })!;
    await post("/toile/recents/jeter", { recent_id: r.id, piece: 0 });
    await post("/toile/recents/rouvrir", { id: r.id });
    expect(rouvertes.at(-1)?.pieces.map((p) => p.type)).toEqual(["vignette"]);
    const l: any = await (await get("/toile/recents")).json();
    expect(l.recents.find((x: any) => x.id === r.id).pieces).toEqual([{ type: "vignette" }]);
  });

  it("rouvrir un Récent avec itinéraire passe sous les quotas du mur, sans les prendre pour une météo (I-1)", async () => {
    let prises = 0;
    admissionCourante = { prendre: () => (++prises > 1 ? { status: 429, corps: { error: "too many" } } : undefined) };
    const trajet = { id: "pBBBBBBBBBB", type: "explorer", sorte: "native", ref: { centre: "maison", itineraire: { de: "maison", a: { recherche: "Porte d'Orléans" } } }, donnees: {} } as never;
    const t = recents.ajouter(M, "Trajet ?", { phrase: "Voici.", pieces: [trajet] })!;
    const m = recents.ajouter(M, "Météo ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    expect((await post("/toile/recents/rouvrir", { id: t.id })).status).toBe(200);
    expect(prises).toBe(1);
    const n = rouvertes.length;
    expect((await post("/toile/recents/rouvrir", { id: t.id })).status).toBe(429);
    expect(rouvertes.length).toBe(n);
    expect(prises).toBe(2);
    expect((await post("/toile/recents/rouvrir", { id: m.id })).status).toBe(200);
    expect(prises).toBe(2);
  });

  it("rouvrir rend le recent_id du Récent frais quand le cœur le connaît", async () => {
    recentCourant = "frais-1";
    const r = recents.ajouter(M, "Météo ?", { phrase: "Voici.", pieces: [PIECE_METEO] })!;
    const j: any = await (await post("/toile/recents/rouvrir", { id: r.id })).json();
    expect(j.recent_id).toBe("frais-1");
  });

  it("envoie le lieu en ordre destination aux téléphones du propriétaire du mur (plus de lien)", async () => {
    const r = await post("/toile/envoyer", { lat: 45.123456, lon: 4.5, nom: "Gare" });
    expect(await r.json() as any).toEqual({ ok: true, telephones: 1 });
    expect(envois).toEqual([{ personne: "alice", d: { value: "transit", nom: "Gare", lat: 45.123456, lon: 4.5 } }]);
    expect((await post("/toile/envoyer", { lat: 200, lon: 0, nom: "Gare" })).status).toBe(400);
    expect((await post("/toile/envoyer", { lat: 1, lon: 1, nom: "Gare", autre: 1 })).status).toBe(400);
  });

  it("un lieu sans nom (pièces de la conversation) part sous un nom par défaut, à pied s'il le dit", async () => {
    expect((await post("/toile/envoyer", { lat: 45.1, lon: 4.5 })).status).toBe(200);
    expect((await post("/toile/envoyer", { lat: 45.1, lon: 4.5, nom: "  ", mode: "pedestrian" })).status).toBe(200);
    expect(envois.map((e) => e.d)).toEqual([
      { value: "transit", nom: "Lieu choisi sur le mur", lat: 45.1, lon: 4.5 },
      { value: "pedestrian", nom: "Lieu choisi sur le mur", lat: 45.1, lon: 4.5 },
    ]);
    expect((await post("/toile/envoyer", { lat: 45.1, lon: 4.5, nom: 3 })).status).toBe(400);
    expect((await post("/toile/envoyer", { lat: 45.1, lon: 4.5, mode: "avion" })).status).toBe(400);
  });

  it("igor-geo : 503 sans carte réglée", async () => {
    expect((await get("/geo/tiles/1/2/3")).status).toBe(503);
  });

  it("calcule la journée de la maison", () => {
    const j = journee(T, "Europe/Paris");
    expect(new Date(j.de).toISOString()).toBe("2026-12-11T23:00:00.000Z");
    expect(j.a - j.de).toBe(86_400_000);
  });
});

describe("quotas des gestes sans clé ou sans coût (M3, M4)", () => {
  it("/toile/envoyer : 10 par minute et par mur, puis 429", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await post("/toile/envoyer", { lat: 45.1, lon: 4.5, nom: "Gare" })).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(2);
    expect(codes.slice(0, 3)).not.toContain(429);
  });
  it("/toile/ecran/veille : 10 par minute et par mur, puis 429, même clé retirée", async () => {
    cle = "off";
    roleCourant = role({ wall: false });
    verrouille = true;
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await post("/toile/ecran/veille", {})).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(2);
  });
});

describe("« Éteindre l'écran » du mur", () => {
  it("met en veille ce mur seul, même clé retirée", async () => {
    cle = "off";
    // Clé retirée : la porte du mur donne le rôle verrouillé (sans `wall`) et pose murVerrouille.
    roleCourant = role({ wall: false });
    verrouille = true;
    const r = await post("/toile/ecran/veille", {});
    expect(r.status).toBe(200);
    expect(veilles).toEqual(["m".repeat(24)]);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("l'ordre part et l'agent l'accuse : 200 avec accuse: true", async () => {
    const r = await post("/toile/ecran/veille", {});
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, accuse: true });
  });

  it("pas d'accusé de l'agent dans le délai : 504 « sans accusé » (le bouton dit que l'écran n'a pas répondu)", async () => {
    accuseEcran = "sans_accuse";
    const r = await post("/toile/ecran/veille", {});
    expect(r.status).toBe(504);
    expect(await r.json()).toEqual({ error: "sans accusé" });
  });

  it("aucun écran joignable (appareil inconnu ou retiré) : 503", async () => {
    accuseEcran = "injoignable";
    const r = await post("/toile/ecran/veille", {});
    expect(r.status).toBe(503);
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

describe("les moments de l'accueil et leur réponse (POST /toile/moment/repondre)", () => {
  const lourdeOK = { ok: false, confirmer: "Verrouiller « Porte » ?", nonce: "N".repeat(22) };

  const rdvProche = () => { agendaCourant = [{ titre: "Dentiste", debut: horloge + 40 * 60_000, journee: false }]; passagesCourants = { etat: "ok", departs: [{ mode: "RER", ligne: "B", direction: "Nord", min: 12 }] }; };
  const proposition = async (): Promise<any> => ((await (await get("/toile/accueil")).json() as any).moments as any[]).find((m) => m.genre === "proposition");

  it("l'accueil porte moments et autres, sans identifiant d'entité ni commande", async () => {
    etatsCourants = [...etatsCourants, E("binary_sensor.fuite_cave", "on", { device_class: "moisture", friendly_name: "Fuite" })];
    const a: any = await (await get("/toile/accueil")).json();
    expect(a.moments.map((m: any) => m.genre)).toContain("alerte");
    expect(a.autres).toBe(0);
    expect(JSON.stringify(a.moments)).not.toContain("fuite_cave");
  });

  it("?tous=1 rend tous les moments (20 au plus), sans plafond de 3 par défaut ; mêmes règles d'accès", async () => {
    agendaCourant = [];
    etatsCourants = [...etatsCourants, ...[1, 2, 3, 4, 5].map((i) => E(`binary_sensor.fuite_${i}`, "on", { device_class: "moisture", friendly_name: `Fuite ${i}` }))];
    const a: any = await (await get("/toile/accueil")).json();
    expect(a.moments.length).toBe(3);
    expect(a.autres).toBe(2);
    const t: any = await (await get("/toile/accueil?tous=1")).json();
    expect(t.moments.length).toBe(5);
    expect(t.autres).toBe(0);
    expect(t.moments.map((m: any) => m.id)).toEqual(expect.arrayContaining(a.moments.map((m: any) => m.id)));
    expect(JSON.stringify(t.moments)).not.toContain("fuite_");
    cle = "off";
    expect((await get("/toile/accueil?tous=1")).status).toBe(403);
    cle = "on";
    roleCourant = role({ wall: false });
    expect((await get("/toile/accueil?tous=1")).status).toBe(403);
  });

  it("403 clé retirée, 403 hors d'un mur", async () => {
    cle = "off";
    expect((await post("/toile/moment/repondre", { id: "x", choix: "non" })).status).toBe(403);
    cle = "on";
    roleCourant = role({ wall: false });
    expect((await post("/toile/moment/repondre", { id: "x", choix: "non" })).status).toBe(403);
  });

  it("400 pour un corps invalide : choix inconnu, id trop long ou absent, champ en trop", async () => {
    expect((await post("/toile/moment/repondre", { id: "x", choix: "peut-etre" })).status).toBe(400);
    expect((await post("/toile/moment/repondre", { id: "x".repeat(101), choix: "oui" })).status).toBe(400);
    expect((await post("/toile/moment/repondre", { id: 3, choix: "oui" })).status).toBe(400);
    expect((await post("/toile/moment/repondre", { choix: "oui" })).status).toBe(400);
    expect((await post("/toile/moment/repondre", { id: "x", choix: "oui", jeton: "y" })).status).toBe(400);
  });

  it("404 pour un moment inconnu", async () => {
    expect((await post("/toile/moment/repondre", { id: "proposition-inconnue", choix: "oui" })).status).toBe(404);
  });

  it("« Oui » sur un départ ouvre les passages, sans toucher à l'action ni au modèle", async () => {
    rdvProche();
    const p = await proposition();
    expect(p.titre).toContain("Dentiste");
    const r = await post("/toile/moment/repondre", { id: p.id, choix: "oui" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, ouvrir: { ecran: "passages" } });
    expect(agirAppels).toEqual([]);
    // Et la proposition ne revient pas tout de suite.
    expect(await proposition()).toBeUndefined();
  });

  it("« Non » : la proposition s'efface ; deux « Non » sur le sujet le coupent", async () => {
    rdvProche();
    const p = await proposition();
    expect((await post("/toile/moment/repondre", { id: p.id, choix: "non" })).status).toBe(200);
    expect(await proposition()).toBeUndefined();
    expect(memoire.coupe("depart", T)).toBe(false);
    memoire.non("depart", T + 1000);
    expect(memoire.coupe("depart", T)).toBe(true);
  });

  it("« Plus tard » écarte une alerte une heure", async () => {
    agendaCourant = [];
    etatsCourants = [...etatsCourants, E("binary_sensor.fuite_cave", "on", { device_class: "moisture", friendly_name: "Fuite" })];
    const m = ((await (await get("/toile/accueil")).json() as any).moments as any[])[0];
    expect((await post("/toile/moment/repondre", { id: m.id, choix: "plus_tard" })).status).toBe(200);
    expect(((await (await get("/toile/accueil")).json() as any).moments as any[]).length).toBe(0);
  });

  it("« Plus tard » sur une alerte de sécurité ne la cache que 10 minutes (M-6)", async () => {
    agendaCourant = [];
    etatsCourants = [...etatsCourants, E("binary_sensor.fumee_cuisine", "on", { device_class: "smoke", friendly_name: "Fumée" })];
    const m = ((await (await get("/toile/accueil")).json() as any).moments as any[])[0];
    expect((await post("/toile/moment/repondre", { id: m.id, choix: "plus_tard" })).status).toBe(200);
    const vus = async () => ((await (await get("/toile/accueil")).json() as any).moments as any[]).length;
    horloge = T + 9 * 60_000;
    expect(await vus()).toBe(0);
    horloge = T + 10 * 60_000 + 1000;
    expect(await vus()).toBe(1);
  });

  it("« Oui » sur une alerte ouvre sa fiche par un jeton lié à ce mur", async () => {
    etatsCourants = [...etatsCourants, E("binary_sensor.fuite_cave", "on", { device_class: "moisture", friendly_name: "Fuite" })];
    const m = ((await (await get("/toile/accueil")).json() as any).moments as any[])[0];
    const r: any = await (await post("/toile/moment/repondre", { id: m.id, choix: "oui" })).json();
    expect(r.ouvrir.ecran).toBe("fiche");
    expect(fiches.lire(r.ouvrir.ref, MUR_ID)).toEqual({ entite: "binary_sensor.fuite_cave" });
  });

  it("« Oui » sur la sécurité passe par le même chemin que /pieces/agir, avec le second toucher", async () => {
    etatsCourants = [...etatsCourants.filter((e) => e.entity_id !== "lock.entree"), { ...E("lock.entree", "unlocked", { friendly_name: "Porte" }), last_changed: new Date(T - 40 * 60_000).toISOString() }];
    const p = await proposition();
    expect(p.titre).toContain("Porte");
    agirReponse = { status: 200, body: lourdeOK };
    const r: any = await (await post("/toile/moment/repondre", { id: p.id, choix: "oui" })).json();
    expect(agirAppels.length).toBe(1);
    expect(JETONS.lire(r.jeton)?.arguments).toMatchObject({ domain: "lock", service: "lock", entity_id: ["lock.entree"] });
    expect(r).toMatchObject({ ok: false, confirmer: lourdeOK.confirmer, nonce: lourdeOK.nonce });
  });

  it("« Oui » lourd sans confirmation ne masque pas la proposition ; « Oui » réussi non plus ne la rend pas irrattrapable", async () => {
    etatsCourants = [...etatsCourants.filter((e) => e.entity_id !== "lock.entree"), { ...E("lock.entree", "unlocked", { friendly_name: "Porte" }), last_changed: new Date(T - 40 * 60_000).toISOString() }];
    const p = await proposition();
    agirReponse = { status: 200, body: lourdeOK };
    await post("/toile/moment/repondre", { id: p.id, choix: "oui" });
    expect((await proposition())?.id).toBe(p.id);
    agirReponse = { status: 502, body: { ok: false, error: "maison injoignable" } };
    const r = await post("/toile/moment/repondre", { id: p.id, choix: "oui" });
    expect(r.status).toBe(502);
    expect((await proposition())?.id).toBe(p.id);
  });

  it("un « Oui » lourd confirmé et réussi masque la proposition", async () => {
    etatsCourants = [...etatsCourants.filter((e) => e.entity_id !== "lock.entree"), { ...E("lock.entree", "unlocked", { friendly_name: "Porte" }), last_changed: new Date(T - 40 * 60_000).toISOString() }];
    const p = await proposition();
    agirReponse = { status: 200, body: { ok: true, etats: [] } };
    expect((await post("/toile/moment/repondre", { id: p.id, choix: "oui" })).status).toBe(200);
    expect(await proposition()).toBeUndefined();
  });

  it("un « Oui » qui retombe sur la fiche ne masque pas la proposition", async () => {
    etatsCourants = [...etatsCourants.filter((e) => e.entity_id !== "lock.entree"), { ...E("lock.entree", "unlocked", { friendly_name: "Porte" }), last_changed: new Date(T - 40 * 60_000).toISOString() }];
    const p = await proposition();
    appelPermis = () => false;
    const r: any = await (await post("/toile/moment/repondre", { id: p.id, choix: "oui" })).json();
    expect(r.ouvrir.ecran).toBe("fiche");
    expect((await proposition())?.id).toBe(p.id);
  });

  it("deux « Oui » simultanés n'agissent qu'une fois : le second reçoit 409", async () => {
    etatsCourants = [...etatsCourants.filter((e) => e.entity_id !== "lock.entree"), { ...E("lock.entree", "unlocked", { friendly_name: "Porte" }), last_changed: new Date(T - 40 * 60_000).toISOString() }];
    const p = await proposition();
    let lacher!: () => void;
    const attente = new Promise<void>((r) => { lacher = r; });
    agirReponse = { status: 200, body: lourdeOK };
    const avant = agirAppels;
    // le premier agir attend : le second « Oui » arrive pendant ce temps
    (agirAttente as any).p = attente;
    const a = post("/toile/moment/repondre", { id: p.id, choix: "oui" });
    await new Promise((r) => setTimeout(r, 50));
    const b = await post("/toile/moment/repondre", { id: p.id, choix: "oui" });
    expect(b.status).toBe(409);
    lacher();
    expect((await a).status).toBe(200);
    expect(avant.length).toBe(1);
    (agirAttente as any).p = undefined;
  });

  it("repondre a le même quota que /pieces/agir : 30 par minute", async () => {
    let dernier = 0;
    for (let i = 0; i < 31; i++) dernier = (await post("/toile/moment/repondre", { id: "inconnu", choix: "non" })).status;
    expect(dernier).toBe(429);
  });

  it("« Oui » sur une action que le rôle ne peut pas faire ouvre la fiche, sans agir", async () => {
    etatsCourants = [...etatsCourants.filter((e) => e.entity_id !== "lock.entree"), { ...E("lock.entree", "unlocked", { friendly_name: "Porte" }), last_changed: new Date(T - 40 * 60_000).toISOString() }];
    const p = await proposition();
    appelPermis = () => false;
    const r: any = await (await post("/toile/moment/repondre", { id: p.id, choix: "oui" })).json();
    expect(agirAppels).toEqual([]);
    expect(r.ouvrir.ecran).toBe("fiche");
    expect(fiches.lire(r.ouvrir.ref, MUR_ID)).toEqual({ entite: "lock.entree" });
  });

  it("une entité devenue illisible : la proposition disparaît et « Oui » est refusé", async () => {
    etatsCourants = [...etatsCourants, { ...E("sensor.capteur_cave", "unavailable", { friendly_name: "Capteur cave" }), last_changed: new Date(T - 7 * 3_600_000).toISOString() }];
    const p = await proposition();
    lisibleFiche = (id) => id !== "sensor.capteur_cave";
    expect(await proposition()).toBeUndefined();
    expect((await post("/toile/moment/repondre", { id: p.id, choix: "oui" })).status).toBe(404);
  });

  it("jamais de proposition la nuit", async () => {
    rdvProche();
    expect(await proposition()).toBeDefined();
    horloge = T + 13 * 3_600_000; // 23 h à Paris
    rdvProche();
    expect(await proposition()).toBeUndefined();
  });
});

describe("les passages réglés du mur", () => {
  const MUR_M = "m".repeat(24);

  it("GET /toile/passages lit le réglage de CE mur, et un « aucun » n'a pas de texte à afficher", async () => {
    passagesCourants = { etat: "aucun", departs: [] };
    const p: any = await (await get("/toile/passages")).json();
    expect(passagesVus).toEqual([MUR_M]);
    expect(p).toEqual({ etat: "aucun", departs: [] });
    expect(JSON.stringify(p)).not.toMatch(/aucun arrêt/i);
  });

  it("l'accueil ne porte aucune carte de passages", async () => {
    passagesCourants = { etat: "aucun", departs: [] };
    const a: any = await (await get("/toile/accueil")).json();
    expect(Object.keys(a).filter((k) => /passage/i.test(k))).toEqual([]);
    expect(JSON.stringify(a)).not.toMatch(/aucun arrêt/i);
  });

  it("POST /toile/passages/annuler remet le réglage d'avant", async () => {
    memoire.reglerPassages(MUR_M, { arret: "Gare", ligne: "J" });
    memoire.reglerPassages(MUR_M, { arret: "Mairie", ligne: "91" });
    const r = await post("/toile/passages/annuler", {});
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(memoire.passages(MUR_M)).toEqual({ arret: "Gare", ligne: "J" });
    expect((await post("/toile/passages/annuler", {})).status).toBe(404);
    expect((await post("/toile/passages/annuler", { x: 1 })).status).toBe(400);
  });

  it("annuler exige le rôle mur et la clé", async () => {
    memoire.reglerPassages(MUR_M, { arret: "Gare", ligne: "J" });
    cle = "off";
    expect((await post("/toile/passages/annuler", {})).status).toBe(403);
    cle = "on";
    roleCourant = role({ wall: false });
    expect((await post("/toile/passages/annuler", {})).status).toBe(403);
    expect(memoire.passages(MUR_M)).toEqual({ arret: "Gare", ligne: "J" });
  });
});

describe("la liste de mots du clavier (GET /toile/mots)", () => {
  it("rend les mots français en texte brut, gardés en cache par le navigateur", async () => {
    const r = await get("/toile/mots");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/plain");
    expect(r.headers.get("cache-control")).toContain("max-age");
    const mots = (await r.text()).split("\n");
    expect(mots.length).toBeGreaterThan(10000);
    expect(mots).toContain("bonjour");
    expect(mots.every((m) => /^[^\s]{1,30}$/.test(m))).toBe(true);
  });
  it("sans clé ou hors d'un rôle de mur : 403", async () => {
    cle = "off";
    expect((await get("/toile/mots")).status).toBe(403);
    cle = "on";
  });
});

describe("la phrase d'Igor de l'accueil du mur (GET /toile/phrase)", () => {
  it("rend la phrase du moment du propriétaire du mur, sans cache navigateur", async () => {
    const r = await get("/toile/phrase");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ phrase: "Cinq degrés et ciel clair.", mot: "Cinq degrés" });
    expect(phrasesDemandees).toEqual(["alice"]);
  });
  it("sans clé ou hors d'un rôle de mur : 403, et le moteur n'est pas interrogé", async () => {
    cle = "off";
    expect((await get("/toile/phrase")).status).toBe(403);
    cle = "on"; roleCourant = role({});
    expect((await get("/toile/phrase")).status).toBe(403);
    expect(phrasesDemandees).toEqual([]);
  });
  it("rien à dire : 204 (le mur se tait, sans erreur)", async () => {
    phraseCourante = undefined;
    expect((await get("/toile/phrase")).status).toBe(204);
  });
  it("la phrase est bornée (300 caractères) et nettoyée avant de partir", async () => {
    phraseCourante = { phrase: "x".repeat(500), mot: null };
    const j = await (await get("/toile/phrase")).json() as { phrase: string };
    expect(j.phrase.length).toBeLessThanOrEqual(300);
  });
});

const put = (p: string, corps: unknown) => fetch(url + p, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });

describe("la personnalisation de la Maison (GET et PUT /toile/maison/perso)", () => {
  it("refuse sans clé ou pour un autre propriétaire que celui d'Igor, et sert la lecture à tout mur", async () => {
    cle = "off";
    expect((await put("/toile/maison/perso", { perso: {} })).status).toBe(403);
    expect((await get("/toile/maison/perso")).status).toBe(403);
    cle = "on";
    proprioIgor = false;
    expect((await put("/toile/maison/perso", { perso: { "light.salon": { masque: true } } })).status).toBe(403);
    expect(((await (await get("/toile/maison/perso")).json()) as { perso: object }).perso).toEqual({});
  });

  it("valide strictement le corps", async () => {
    const mauvais = [
      { "Light.salon": { masque: true } }, { salon: { masque: true } }, { "light.salon": { masque: "oui" } },
      { "light.salon": { nom: "x".repeat(41) } }, { "light.salon": { nom: "a\u0007b" } }, { "light.salon": { autre: true } },
      Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`light.l${i}`, { masque: true }])),
    ];
    for (const m of mauvais) expect((await put("/toile/maison/perso", { perso: m })).status).toBe(400);
    expect((await put("/toile/maison/perso", {})).status).toBe(400);
  });

  it("garde les choix et les applique à la liste servie (nom, masque, mode modification)", async () => {
    expect((await put("/toile/maison/perso", { perso: { "light.salon": { nom: "Grande lampe" }, "light.cuisine": { masque: true } } })).status).toBe(200);
    const v: any = await (await get("/toile/maison")).json();
    expect(v.pieces[0].appareils[0].nom).toBe("Grande lampe");
    const m: any = await (await get("/toile/maison?modifier=1")).json();
    const tous = m.pieces.flatMap((p: any) => p.appareils);
    expect(tous.find((a: any) => a.entite === "light.cuisine")?.masque).toBe(true);
    expect(v.pieces.flatMap((p: any) => p.appareils).some((a: any) => a.entite === "light.cuisine")).toBe(false);
  });

  it("20 écritures par minute", async () => {
    for (let i = 0; i < 20; i++) expect((await put("/toile/maison/perso", { perso: {} })).status).toBe(200);
    expect((await put("/toile/maison/perso", { perso: {} })).status).toBe(429);
  });
});
