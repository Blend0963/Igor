/**
 * Le toucher d'un bouton ⚡ (POST /pieces/agir) sur les trois portes : le jeton revérifié (acteur, durée), le
 * droit recalculé, la clé du mur à chaque toucher, la confirmation des actions lourdes. Tout est inventé.
 */
import { afterEach, describe, expect, it } from "vitest";
import express, { raw, Router, type NextFunction, type Request, type Response } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseRoles, type Role } from "../site/roles.js";
import type { Device } from "../site/devices.js";
import { deviceReach } from "../site/app-router.js";
import { JetonsAction, type Acteur } from "./actions.js";
import { brancherAlarme } from "../llm/alarme-interrupteur.js";
import { agirSurJeton, mountAgir } from "./agir-routes.js";
import { setPiecesAcces } from "./demande.js";
import { fabriqueJetons } from "../site/mur/jetons-mur.js";
import { jetonsAppareil } from "../site/mur/maison.js";

const ROLES = parseRoles({
  roles: [
    { name: "famille", groups: ["famille"], read: ["light.*"], call: [{ services: ["light.*"], entities: ["light.*"] }] },
    { name: "invite", groups: ["invites"], read: ["light.*"] },
    { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"], call: [{ services: ["light.*"], entities: ["light.*"] }] },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", read: ["*"], call: [{ services: ["light.*", "lock.*", "scene.*"], entities: ["light.*", "lock.*", "scene.*"] }] },
    { name: "mur-verrouille", device: true },
  ],
});
const role = (n: string) => ROLES.find((r) => r.name === n)!;
const TEL = "a".repeat(24), MUR = "m".repeat(24);
const APPAREILS: Device[] = [
  { id: TEL, name: "Tel", role: "telephone", publicKey: "x", fingerprint: "x", state: "active", createdAt: 0, owner: "camille" },
];
type Json = Record<string, any>;

describe("POST /pieces/agir", () => {
  let server: Server | undefined;
  afterEach(() => { server?.close(); server = undefined; });

  async function monter(o: { cle?: string; protegees?: string[]; lent?: number; now?: () => number; appareils?: Device[] } = {}) {
    const appels: string[] = [];
    const lignes: string[] = [];
    const jetons = new JetonsAction(o.now);
    const etats = [
      { entity_id: "light.salon", state: "off", attributes: { friendly_name: "Salon" } },
      { entity_id: "lock.porte", state: "locked", attributes: { friendly_name: "Porte d'entrée" } },
    ];
    const deps = {
      ha: { call: async (d: string, s: string, e: string[]) => { appels.push(`${d}.${s} ${e.join(",")}`); return []; }, states: async () => { if (o.lent) await new Promise((ok) => setTimeout(ok, o.lent)); return etats; } },
      reachOf: async (r: Role) => deviceReach(r, undefined, new Set(o.protegees ?? [])),
      readState: (id: string) => (id ? { state: o.cle ?? "on" } : undefined),
      proprietaire: () => "camille",
      log: (l: string) => lignes.push(l),
      jetons,
      ...(o.now ? { now: o.now } : {}),
    };
    const app = express();
    const site = Router();
    site.use((req: Request, _res: Response, next: NextFunction) => {
      const user = req.headers["x-test-user"];
      const groups = String(req.headers["x-test-groups"] ?? "").split(",");
      if (typeof user === "string") Object.assign(req, { who: { user, groups }, role: ROLES.find((r) => r.groups.some((g) => groups.includes(g))) });
      next();
    });
    mountAgir(site, deps, "site");
    const appli = Router();
    appli.use(raw({ type: () => true, limit: 16 * 1024 }));
    appli.use((req: Request, _res: Response, next: NextFunction) => {
      const d = (o.appareils ?? APPAREILS).find((x) => x.id === req.headers["x-test-device"]);
      // Comme la porte signée : le rôle effectif (x-test-role : celui de la clé retirée).
      if (d) Object.assign(req, { device: d, role: role(String(req.headers["x-test-role"] ?? d.role)) });
      next();
    });
    mountAgir(appli, { ...deps, bodyOf: (req) => (Buffer.isBuffer(req.body) && req.body.length ? JSON.parse(req.body.toString()) : {}) }, "app");
    const mur = Router();
    mur.use((req: Request, res: Response, next: NextFunction) => {
      // Comme mur-router.ts : le rôle effectif selon la clé, l'appareil dans res.locals.
      Object.assign(req, { role: (o.cle ?? "on") === "on" ? role("mur") : role("mur-verrouille") });
      res.locals.murDevice = MUR;
      next();
    });
    mountAgir(mur, deps, "mur");
    app.use("/site", site);
    app.use("/app", appli);
    app.use("/mur", mur);
    server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const lire = async (chemin: string, headers: Record<string, string> = {}) => {
      const r = await fetch(`http://127.0.0.1:${port}${chemin}`, { headers });
      return { status: r.status, body: (await r.json()) as Json };
    };
    const poster = async (chemin: string, corps: unknown, headers: Record<string, string> = {}) => {
      const r = await fetch(`http://127.0.0.1:${port}${chemin}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(corps) });
      return { status: r.status, body: (await r.json()) as Json };
    };
    return { appels, lignes, jetons, poster, lire };
  }

  const famille: Acteur = { porte: "site", personne: "alice", role: "famille" };
  const enSite = { "x-test-user": "alice", "x-test-groups": "famille", "x-igor-site": "1" };
  const allumer = { domain: "light", service: "turn_on", entity_id: ["light.salon"] };

  it("site : fait l'action une fois, relit l'état, puis le jeton est périmé", async () => {
    const m = await monter();
    const jeton = m.jetons.creer({ acteur: famille, libelle: "Allumer", outil: "call_service", arguments: allumer });
    const r = await m.poster("/site/pieces/agir", { jeton }, enSite);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, etats: [{ entite: "light.salon", etat: "off" }] });
    expect(m.appels).toEqual(["light.turn_on light.salon"]);
    expect((await m.poster("/site/pieces/agir", { jeton }, enSite)).status).toBe(404);
    expect(m.lignes.join("\n")).not.toContain(jeton);
  });

  it("refuse le jeton d'un autre acteur, sans X-Igor-Site, ou un corps faux", async () => {
    const m = await monter();
    const jeton = m.jetons.creer({ acteur: { ...famille, personne: "bob" }, libelle: "x", outil: "call_service", arguments: allumer });
    expect((await m.poster("/site/pieces/agir", { jeton }, enSite)).status).toBe(404);
    expect((await m.poster("/site/pieces/agir", { jeton }, { ...enSite, "x-igor-site": "" })).status).toBe(400);
    expect((await m.poster("/site/pieces/agir", { jeton, autre: 1 }, enSite)).status).toBe(400);
    expect(m.appels).toEqual([]);
  });

  it("recalcule le droit au toucher : un rôle qui ne peut plus appeler est refusé", async () => {
    const m = await monter();
    const jeton = m.jetons.creer({ acteur: { porte: "site", personne: "inv", role: "invite" }, libelle: "x", outil: "call_service", arguments: allumer });
    const r = await m.poster("/site/pieces/agir", { jeton }, { "x-test-user": "inv", "x-test-groups": "invites", "x-igor-site": "1" });
    expect(r.status).toBe(403);
    expect(m.appels).toEqual([]);
  });

  it("app : l'appareil signé, avec sa portée", async () => {
    const m = await monter();
    const jeton = m.jetons.creer({ acteur: { porte: "app", personne: "camille", role: "telephone", appareil: TEL }, libelle: "x", outil: "call_service", arguments: allumer });
    expect((await m.poster("/app/pieces/agir", { jeton }, { "x-test-device": TEL })).status).toBe(200);
    expect(m.appels).toHaveLength(1);
  });

  const murActeur: Acteur = { porte: "mur", personne: "maison", role: "mur", appareil: MUR };

  it("mur : la clé est revérifiée à chaque toucher", async () => {
    const m = await monter({ cle: "off" });
    const jeton = m.jetons.creer({ acteur: murActeur, libelle: "x", outil: "call_service", arguments: allumer });
    const r = await m.poster("/mur/pieces/agir", { jeton });
    expect(r).toEqual({ status: 403, body: { ok: false, error: "clé absente" } });
    expect(m.appels).toEqual([]);
  });

  it("mur, clé présente : la serrure passe (même protégée), après confirmation", async () => {
    const m = await monter({ protegees: ["lock.porte"] });
    const ouvrir = { domain: "lock", service: "unlock", entity_id: ["lock.porte"] };
    const jeton = m.jetons.creer({ acteur: murActeur, libelle: "Ouvrir", outil: "call_service", arguments: ouvrir });
    const q = await m.poster("/mur/pieces/agir", { jeton });
    expect(q.status).toBe(200);
    expect(q.body.ok).toBe(false);
    expect(q.body.confirmer).toMatch(/Porte d'entrée/);
    expect(m.appels).toEqual([]);
    expect(q.body.nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const r = await m.poster("/mur/pieces/agir", { jeton, confirme: true, nonce: q.body.nonce });
    expect(r.body.ok).toBe(true);
    expect(m.appels).toEqual(["lock.unlock lock.porte"]);
  });

  // Le toucher humain d'une tuile de scène sur le mur : le jeton est fabriqué par la vraie fabrique de la Maison
  // (jetonsAppareil), le toucher passe par la vraie route du mur (POST /mur/pieces/agir) : pas de question.
  describe("scène : le toucher d'une tuile du mur", () => {
    const tuile = { entite: "scene.tamisee", nom: "Tamisée", domaine: "scene", etat: "scening", onglet: "scenes", jetons: {} } as never;
    const droits = { peutAppeler: () => true, son: false };

    it("la tuile de la Maison lance la scène tout de suite : 200 ok, aucune question", async () => {
      const m = await monter();
      const j = jetonsAppareil(tuile, fabriqueJetons(murActeur, droits, m.jetons));
      const jeton = Object.values(j)[0] as string;
      expect(jeton).toBeTruthy();
      const r = await m.poster("/mur/pieces/agir", { jeton });
      expect(r.status).toBe(200);
      expect(r.body.confirmer).toBeUndefined();
      expect(r.body.ok).toBe(true);
      expect(m.appels).toEqual(["scene.turn_on scene.tamisee"]);
    });

    it("la même scène par un jeton de pièce ou de tour d'Igor (sans l'indicateur du toucher) reste lourde", async () => {
      const m = await monter();
      const jeton = m.jetons.creer({ acteur: murActeur, libelle: "Lancer", outil: "call_service", arguments: { domain: "scene", service: "turn_on", entity_id: ["scene.tamisee"] } });
      const r = await m.poster("/mur/pieces/agir", { jeton });
      expect(r.body.ok).toBe(false);
      expect(r.body.confirmer).toMatch(/Tamisée|scene\.tamisee/);
      expect(m.appels).toEqual([]);
    });

    it("l'indicateur du toucher ne vaut pas pour un script, ni pour une scène par un autre service", async () => {
      const m = await monter();
      for (const [domain, service, entity] of [["script", "turn_on", "script.minuteur"], ["scene", "apply", "scene.tamisee"]]) {
        const jeton = m.jetons.creer({ acteur: murActeur, libelle: "x", outil: "call_service", arguments: { domain, service, entity_id: [entity] }, toucher: true });
        const r = await m.poster("/mur/pieces/agir", { jeton });
        expect(r.status === 403 || r.body.confirmer !== undefined).toBe(true);
      }
      expect(m.appels).toEqual([]);
    });

    it("l'indicateur ne vaut que sur le mur : un jeton du site ou d'une application garde la question", async () => {
      const m = await monter();
      const jeton = m.jetons.creer({ acteur: famille, libelle: "x", outil: "call_service", arguments: { domain: "scene", service: "turn_on", entity_id: ["scene.tamisee"] }, toucher: true });
      const r = await m.poster("/site/pieces/agir", { jeton }, enSite);
      expect(m.appels).toEqual([]);
      expect(r.status === 403 || r.body.confirmer !== undefined).toBe(true);
    });
  });

  it("I-5 : deux touchers simultanés d'un jeton à usage unique n'agissent qu'une fois", async () => {
    const m = await monter({ lent: 40 });
    const jeton = m.jetons.creer({ acteur: famille, libelle: "Allumer", outil: "call_service", arguments: allumer });
    const [a, b] = await Promise.all([m.poster("/site/pieces/agir", { jeton }, enSite), m.poster("/site/pieces/agir", { jeton }, enSite)]);
    expect([a.status, b.status].sort()).toEqual([200, 404]);
    expect(m.appels).toEqual(["light.turn_on light.salon"]);
  });

  it("I-5 : la question d'une action lourde garde le jeton vivant ; deux confirmations simultanées n'agissent qu'une fois", async () => {
    const m = await monter({ lent: 40 });
    const jeton = m.jetons.creer({ acteur: murActeur, libelle: "Ouvrir", outil: "call_service", arguments: { domain: "lock", service: "unlock", entity_id: ["lock.porte"] } });
    const q = await m.poster("/mur/pieces/agir", { jeton });
    expect(q.body.confirmer).toBeDefined();
    const [a, b] = await Promise.all([m.poster("/mur/pieces/agir", { jeton, confirme: true, nonce: q.body.nonce }), m.poster("/mur/pieces/agir", { jeton, confirme: true, nonce: q.body.nonce })]);
    expect([a.status, b.status].sort()).toEqual([200, 404]);
    expect(m.appels).toEqual(["lock.unlock lock.porte"]);
  });

  it("M-1 : `confirme` sans le nonce de la question (ou faux, ou périmé) repose la question", async () => {
    let t = 1_000_000;
    const m = await monter({ now: () => t });
    const ouvrir = { domain: "lock", service: "unlock", entity_id: ["lock.porte"] };
    const jeton = m.jetons.creer({ acteur: murActeur, libelle: "Ouvrir", outil: "call_service", arguments: ouvrir });
    const sans = await m.poster("/mur/pieces/agir", { jeton, confirme: true });
    expect(sans.body).toMatchObject({ ok: false, confirmer: expect.any(String) });
    expect((await m.poster("/mur/pieces/agir", { jeton, confirme: true, nonce: "B".repeat(22) })).body.confirmer).toBeDefined();
    // Le nonce d'un autre jeton ne vaut rien pour celui-ci.
    const autre = m.jetons.creer({ acteur: murActeur, libelle: "Ouvrir", outil: "call_service", arguments: ouvrir });
    const qa = await m.poster("/mur/pieces/agir", { jeton: autre });
    expect((await m.poster("/mur/pieces/agir", { jeton, confirme: true, nonce: qa.body.nonce })).body.confirmer).toBeDefined();
    const q = await m.poster("/mur/pieces/agir", { jeton });
    t += 31_000;
    expect((await m.poster("/mur/pieces/agir", { jeton, confirme: true, nonce: q.body.nonce })).body.confirmer).toBeDefined();
    expect(m.appels).toEqual([]);
    const q2 = await m.poster("/mur/pieces/agir", { jeton });
    expect((await m.poster("/mur/pieces/agir", { jeton, confirme: true, nonce: q2.body.nonce })).body.ok).toBe(true);
    expect(m.appels).toEqual(["lock.unlock lock.porte"]);
  });

  it("la serrure reste protégée pour un autre appareil", async () => {
    const tel = deviceReach(role("telephone"), undefined, new Set(["lock.porte"]));
    expect(tel.sansProtegees).toBeUndefined();
    const mur = deviceReach(role("mur"), undefined, new Set(["lock.porte"]));
    expect(mur.sansProtegees).toBe(true);
    expect(mur.mayCall("lock.unlock", ["lock.porte"])).toBe(true);
    expect(mur.mayCall("homeassistant.restart", [])).toBe(false);
    expect(deviceReach(role("mur-verrouille"), undefined).mayCall("lock.unlock", ["lock.porte"])).toBe(false);
  });

  it("limite à 30 touchers par minute", async () => {
    const m = await monter();
    let dernier = 0;
    for (let i = 0; i < 31; i++) dernier = (await m.poster("/site/pieces/agir", { jeton: "A".repeat(22) }, enSite)).status;
    expect(dernier).toBe(429);
  });

  it("GET /pieces/meteo : la météo de la maison par le service d'Igor ; un vrai état indisponible", async () => {
    const m = await monter();
    setPiecesAcces({ etats: async () => [{ entity_id: "zone.home", state: "0", attributes: { latitude: 1, longitude: 2 } }], meteo: () => ({ pret: true, deLaMaison: async () => { throw new Error("panne"); }, pour: async () => null }) });
    const r = await m.lire("/site/pieces/meteo?lieu=maison", { "x-test-user": "alice", "x-test-groups": "famille" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ etat: "indisponible", lieu: { id: "maison" }, lieux: [{ id: "maison" }] });
    expect((await m.lire("/site/pieces/meteo?lieu=weather.x", { "x-test-user": "alice", "x-test-groups": "famille" })).status).toBe(400);
    expect((await m.lire("/site/pieces/meteo?lieu=zone.inconnue", { "x-test-user": "alice", "x-test-groups": "famille" })).status).toBe(404);
    setPiecesAcces({});
  });

  it("M-a : le mur par la porte des applications : jamais une action lourde (la confirmation n'existe que dans sa session)", async () => {
    const MUR_APP: Device = { id: MUR, name: "Mur", role: "mur", publicKey: "x", fingerprint: "x", state: "active", createdAt: 0, owner: "camille" };
    const m = await monter({ appareils: [...APPAREILS, MUR_APP] });
    const acteur: Acteur = { porte: "app", personne: "camille", role: "mur", appareil: MUR };
    const ouvrir = m.jetons.creer({ acteur, libelle: "Ouvrir", outil: "call_service", arguments: { domain: "lock", service: "unlock", entity_id: ["lock.porte"] } });
    expect((await m.poster("/app/pieces/agir", { jeton: ouvrir }, { "x-test-device": MUR })).status).toBe(403);
    expect((await m.poster("/app/pieces/agir", { jeton: ouvrir, confirme: true, nonce: "A".repeat(22) }, { "x-test-device": MUR })).status).toBe(403);
    const lampe = m.jetons.creer({ acteur, libelle: "x", outil: "call_service", arguments: allumer });
    expect((await m.poster("/app/pieces/agir", { jeton: lampe }, { "x-test-device": MUR })).status).toBe(200);
    expect(m.appels).toEqual(["light.turn_on light.salon"]);
  });

  it("l'alarme qui n'est qu'un interrupteur : le bouton ⚡ d'un appareil, même administrateur, ne l'éteint pas ; au mur, une question", async () => {
    brancherAlarme(() => "input_boolean.veille");
    try {
      const partis: string[] = [], lignes: string[] = [], jetons = new JetonsAction();
      const ha = { call: async (d: string, n: string) => { partis.push(`${d}.${n}`); return []; }, states: async () => [{ entity_id: "input_boolean.veille", state: "on", attributes: {} }] };
      const toucher = (porte: "app" | "mur") => {
        const acteur: Acteur = { porte, personne: "camille", role: "x", appareil: TEL };
        const jeton = jetons.creer({ acteur, libelle: "x", outil: "call_service", arguments: { domain: "input_boolean", service: "turn_off", entity_id: ["input_boolean.veille"] } });
        return agirSurJeton({ ha, log: (l) => lignes.push(l) }, jetons, { acteur, qui: "x", droits: { peutAppeler: () => true, son: false }, lisible: () => true }, { jeton });
      };
      expect((await toucher("app")).status).toBe(403); expect(lignes.join()).toContain("demande son code");
      expect((await toucher("mur")).body).toHaveProperty("confirmer");
      expect(partis).toEqual([]);
    } finally { brancherAlarme(() => undefined); }
  });

  it("M-2 : GET /pieces/meteo refusé à un appareil verrouillé (clé retirée) ou sans lecture", async () => {
    const SANS = "s".repeat(24);
    const m = await monter({ appareils: [...APPAREILS, { id: SANS, name: "Sans", role: "mur-verrouille", publicKey: "x", fingerprint: "x", state: "active", createdAt: 0 }] });
    setPiecesAcces({ etats: async () => [{ entity_id: "zone.home", state: "0", attributes: { latitude: 1, longitude: 2 } }], meteo: () => ({ pret: true, deLaMaison: async () => { throw new Error("panne"); }, pour: async () => null }) });
    expect((await m.lire("/app/pieces/meteo?lieu=maison", { "x-test-device": TEL })).status).toBe(200);
    expect((await m.lire("/app/pieces/meteo?lieu=maison", { "x-test-device": TEL, "x-test-role": "mur-verrouille" })).status).toBe(403);
    expect((await m.lire("/app/pieces/meteo?lieu=maison", { "x-test-device": SANS })).status).toBe(403);
    setPiecesAcces({});
  });
});
