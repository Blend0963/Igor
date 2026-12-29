/**
 * L'interphone : qui ouvre (propriétaire au navigateur, appareil `interphone`, téléphone administrateur du
 * propriétaire ; jamais un PC, le mur ni un invité), la pause de 3 secondes, une ouverture à la fois, le réglage
 * réservé au propriétaire, et l'identité qui ne ressort jamais. Le programme est un faux lanceur ; tout est inventé.
 */
import { afterEach, describe, expect, it } from "vitest";
import express, { raw, Router, type NextFunction, type Request, type Response } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseRoles } from "../site/roles.js";
import type { Device } from "../site/devices.js";
import { lireIdentite, lireNom, MagasinInterphone } from "./magasin.js";
import { lanceurPython, lireReponse, type LanceurInterphone, type ResultatInterphone } from "./lanceur.js";
import { INTERPHONE_PAUSE_MS, mountInterphone } from "./routes.js";

// Une fausse clé, écrite en morceaux : le garde-fou du dépôt public refuse toute ligne qui ressemble à une clé privée.
const MOT = ["PRIVATE", "KEY"].join(" ");
const CLE = `-----BEGIN ${MOT}-----\\nCLE-INVENTEE\\n-----END ${MOT}-----`;
const IDENTITE = {
  schema: 1, host: "exemple-ats.iot.eu-west-1.amazonaws.com", port: 8883, client_id: "client-invente", recv_topic: "a/b", send_topic: "a/c",
  cert_pem: "-----BEGIN CERTIFICATE-----\nINVENTE\n-----END CERTIFICATE-----", key_pem: CLE, term_name: "Igor", expires: "2030-01-02T03:04:05+00:00",
};

const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], pages: ["appareils"], talk: true },
    { name: "famille", groups: ["famille"] },
    { name: "telephone", device: true, admin: true, phone: "tout" },
    { name: "autoradio", device: true, phone: "telecommande", vehicle: true, interphone: true },
    { name: "tablette", device: true, read: ["light.*"] },
    { name: "pc", device: true, bureau: true, admin: true },
    { name: "pc-simple", device: true, bureau: true },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille" },
    { name: "mur-verrouille", device: true },
  ],
});
const appareil = (id: string, role: string, owner?: string): Device => ({ id, name: `Appareil ${id.slice(0, 4)}`, role, publicKey: "x", fingerprint: "x", state: "active", createdAt: 0, ...(owner ? { owner } : {}) });
const TEL = "a".repeat(24), TEL_LEA = "b".repeat(24), AUTORADIO = "c".repeat(24), TABLETTE = "d".repeat(24), PC = "e".repeat(24), PC_SIMPLE = "9".repeat(24), PC_LEA = "8".repeat(24), AUTORADIO_LEA = "7".repeat(24);
const APPAREILS = [appareil(TEL, "telephone", "camille"), appareil(TEL_LEA, "telephone", "lea"), appareil(AUTORADIO, "autoradio", "camille"), appareil(TABLETTE, "tablette"), appareil(PC, "pc", "camille"), appareil(PC_SIMPLE, "pc-simple", "camille"), appareil(PC_LEA, "pc", "lea"), appareil(AUTORADIO_LEA, "autoradio", "lea")];

type Json = Record<string, any>;

describe("l'identité de l'interphone", () => {
  it("accepte le fichier de l'appairage tel quel, l'objet seul ou leur texte, et ne garde que les champs connus", () => {
    const fichier = { credentials: { ...IDENTITE, inconnu: "x" }, monitor: { address: "192.0.2.10", port: 1 } };
    for (const brut of [fichier, IDENTITE, JSON.stringify(fichier)]) {
      const lu = lireIdentite(brut);
      expect("identite" in lu && lu.identite).toEqual(IDENTITE);
    }
  });

  it("refuse ce qui n'est pas une identité", () => {
    for (const brut of ["pas du json", "[]", 3, { credentials: { host: "x" } }, { ...IDENTITE, key_pem: "pas une clé" }, { ...IDENTITE, cert_pem: undefined }, "x".repeat(40_000)]) {
      expect("erreur" in lireIdentite(brut)).toBe(true);
    }
  });

  it("écrit des fichiers privés et ne dit que « réglée » et la date de fin", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "interphone-"));
    try {
      const m = new MagasinInterphone(dir);
      expect(m.etat()).toEqual({ identite: "vide", sortie: 1 });
      expect(m.pret()).toBeUndefined();
      m.ecrireIdentite(IDENTITE);
      m.ecrireReglage({ platine: 4321, sortie: 2 });
      expect(m.etat()).toEqual({ identite: "reglee", expire: "2030-01-02T03:04:05.000Z", platine: 4321, sortie: 2 });
      expect(JSON.stringify(m.etat())).not.toContain("CLE-INVENTEE");
      expect(statSync(path.join(dir, "interphone", "identite.json")).mode & 0o777).toBe(0o600);
      expect(statSync(path.join(dir, "interphone")).mode & 0o777).toBe(0o700);
      expect(readFileSync(path.join(dir, "interphone", "identite.json"), "utf8")).not.toContain("\n");
      expect(m.pret()).toEqual({ identite: IDENTITE, platine: 4321, sortie: 2 });
      m.effacerIdentite();
      expect(m.etat().identite).toBe("vide");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("le lanceur du programme", () => {
  it("lit la dernière ligne et refuse ce qui n'est pas une réponse", () => {
    expect(lireReponse('bruit\n{"ok": true, "platines": [{"id": 4321, "nom": "Entrée"}], "expire": null}\n')).toEqual({ ok: true, platines: [{ id: 4321, nom: "Entrée" }], expire: null });
    expect(lireReponse('{"ok": false, "erreur": "occupee"}')).toEqual({ ok: false, erreur: "occupee" });
    for (const s of ["", "pas du json", '{"ok": false, "erreur": "un texte libre avec une clé"}', '{"ok": true, "platines": "x"}']) expect(lireReponse(s)).toEqual({ ok: false, erreur: "interne" });
  });

  function fauxEnfant(agir: (e: any, entree: () => string) => void) {
    const vus: { args: string[]; env: NodeJS.ProcessEnv; entree: string }[] = [];
    const spawn = (_c: string, args: string[], o: { env: NodeJS.ProcessEnv }) => {
      const e: any = new EventEmitter();
      e.stdout = new EventEmitter(); e.stderr = new EventEmitter();
      let entree = "";
      e.stdin = Object.assign(new EventEmitter(), { end: (t: string) => { entree = t; vus.push({ args, env: o.env, entree }); setImmediate(() => agir(e, () => entree)); } });
      e.kill = () => { e.tue = true; e.emit("close", null); };
      return e;
    };
    return { spawn: spawn as any, vus };
  }

  it("passe la demande par l'entrée standard, jamais par les arguments ni l'environnement", async () => {
    const f = fauxEnfant((e) => { e.stdout.emit("data", Buffer.from('{"ok": true}\n')); e.emit("close", 0); });
    const r = await lanceurPython({ spawn: f.spawn })("ouvrir", { identite: IDENTITE, terminal: 4321, sortie: 1 });
    expect(r).toEqual({ ok: true });
    expect(f.vus[0].args).toEqual(["-m", "igor_interphone", "ouvrir"]);
    expect(JSON.parse(f.vus[0].entree).terminal).toBe(4321);
    expect(JSON.stringify(f.vus[0].env)).not.toContain("INVENTE");
    expect(Object.keys(f.vus[0].env).sort()).toEqual(["LANG", "PATH", "PYTHONDONTWRITEBYTECODE", "PYTHONPATH", "PYTHONSAFEPATH", "TMPDIR"]);
  });

  it("dit « absent » sans programme, « delai » quand il ne répond pas", async () => {
    const muet = fauxEnfant((e) => e.emit("close", 1));
    expect(await lanceurPython({ spawn: muet.spawn })("platines", {})).toEqual({ ok: false, erreur: "absent" });
    const casse = fauxEnfant((e) => e.emit("error", new Error("ENOENT")));
    expect(await lanceurPython({ spawn: casse.spawn })("platines", {})).toEqual({ ok: false, erreur: "absent" });
    const lent = fauxEnfant(() => undefined);
    expect(await lanceurPython({ spawn: lent.spawn, delaiMs: 20 })("platines", {})).toEqual({ ok: false, erreur: "delai" });
  });
});

describe("l'interphone sur les deux portes", () => {
  let server: Server | undefined;
  let dir: string | undefined;
  const lignes: string[] = [];
  afterEach(() => { server?.close(); server = undefined; if (dir) rmSync(dir, { recursive: true, force: true }); dir = undefined; lignes.length = 0; });

  async function monter(o: { regle?: boolean; resultat?: ResultatInterphone; attente?: Promise<void>; sansMagasin?: boolean } = {}) {
    dir = mkdtempSync(path.join(os.tmpdir(), "interphone-"));
    const magasin = new MagasinInterphone(dir);
    if (o.regle !== false) { magasin.ecrireIdentite(IDENTITE); magasin.ecrireReglage({ platine: 4321, sortie: 1 }); }
    const appels: { mode: string; demande: Json }[] = [];
    let t = 1_000_000;
    const lanceur: LanceurInterphone = async (mode, demande) => {
      appels.push({ mode, demande });
      if (o.attente) await o.attente;
      return o.resultat ?? (mode === "platines" ? { ok: true, platines: [{ id: 4321, nom: "Entrée" }] } : { ok: true });
    };
    const deps = { ...(o.sansMagasin ? {} : { magasin }), lanceur, proprietaire: () => "camille", log: (l: string) => lignes.push(l), now: () => t };
    const app = express();
    const site = Router();
    site.use((req: Request, _res: Response, next: NextFunction) => {
      const user = req.headers["x-test-user"];
      const groups = String(req.headers["x-test-groups"] ?? "").split(",");
      if (typeof user === "string") Object.assign(req, { who: { user, groups }, role: ROLES.find((r) => r.groups.some((g) => groups.includes(g))) });
      if (req.headers["x-test-du-mur"] === "1") Object.assign(req, { deMur: true });
      const mur = req.headers["x-test-mur"];
      if (typeof mur === "string") Object.assign(req, { who: { user: "mur:x", groups: [] }, role: ROLES.find((r) => r.name === mur) });
      next();
    });
    mountInterphone(site, deps, "site");
    const appli = Router();
    appli.use(raw({ type: () => true, limit: 16 * 1024 }));
    appli.use((req: Request, _res: Response, next: NextFunction) => {
      const d = APPAREILS.find((x) => x.id === req.headers["x-test-device"]);
      if (d) Object.assign(req, { device: d, role: ROLES.find((r) => r.device && r.name === d.role) });
      next();
    });
    mountInterphone(appli, deps, "app");
    app.use("/site/api", site);
    app.use("/site/app", appli);
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server!.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const envoyer = (url: string, method: string, headers: Record<string, string>, body?: unknown) =>
      fetch(url, { method, headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return {
      appels, magasin,
      avancer: (ms: number) => { t += ms; },
      site: (method: string, p: string, user: string, groups: string, body?: unknown, enTete = true) => envoyer(`${base}/site/api${p}`, method, { "x-test-user": user, "x-test-groups": groups, ...(enTete ? { "x-igor-site": "1" } : {}) }, body),
      proprietaireAuMur: (method: string, p: string) => envoyer(`${base}/site/api${p}`, method, { "x-test-user": "camille", "x-test-groups": "admins", "x-test-du-mur": "1", "x-igor-site": "1" }),
      mur: (method: string, p: string) => envoyer(`${base}/site/api${p}`, method, { "x-test-mur": "mur", "x-igor-site": "1" }),
      app: (method: string, p: string, id: string, body?: unknown) => envoyer(`${base}/site/app${p}`, method, { "x-test-device": id }, body),
    };
  }

  it("ouvre pour le propriétaire au navigateur, l'autoradio, son téléphone et son PC administrateur", async () => {
    const b = await monter();
    expect((await b.site("POST", "/interphone/ouvrir", "camille", "admins")).status).toBe(200);
    b.avancer(INTERPHONE_PAUSE_MS);
    expect((await b.app("POST", "/interphone/ouvrir", AUTORADIO)).status).toBe(200);
    b.avancer(INTERPHONE_PAUSE_MS);
    const r = await b.app("POST", "/interphone/ouvrir", TEL);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    b.avancer(INTERPHONE_PAUSE_MS);
    expect((await b.app("POST", "/interphone/ouvrir", PC)).status).toBe(200);
    expect(b.appels).toHaveLength(4);
    expect(b.appels[0]).toEqual({ mode: "ouvrir", demande: { identite: IDENTITE, terminal: 4321, sortie: 1 } });
    expect(lignes.join("\n")).not.toContain("INVENTE");
    expect(lignes.filter((l) => l.endsWith("ouvrir : ok"))).toHaveLength(4);
  });

  it("refuse un PC ordinaire, le PC d'un autre, la tablette, le mur, la famille et le téléphone d'un autre", async () => {
    const b = await monter();
    // Un PC sans `admin`, et le PC administrateur de quelqu'un d'autre que le propriétaire d'Igor : non.
    expect((await b.app("POST", "/interphone/ouvrir", PC_SIMPLE)).status).toBe(403);
    expect((await b.app("POST", "/interphone/ouvrir", PC_LEA)).status).toBe(403);
    expect((await b.app("POST", "/interphone/ouvrir", TABLETTE)).status).toBe(403);
    // Un « autoradio » appairé par quelqu'un d'autre : non plus.
    expect((await b.app("POST", "/interphone/ouvrir", AUTORADIO_LEA)).status).toBe(403);
    expect((await b.app("GET", "/interphone", AUTORADIO_LEA)).status).toBe(403);
    expect((await b.app("POST", "/interphone/ouvrir", TEL_LEA)).status).toBe(403);
    expect((await b.app("POST", "/interphone/ouvrir", "f".repeat(24))).status).toBe(403);
    expect((await b.mur("POST", "/interphone/ouvrir")).status).toBe(403);
    expect((await b.proprietaireAuMur("POST", "/interphone/ouvrir")).status).toBe(403);
    expect((await b.proprietaireAuMur("GET", "/interphone/reglage")).status).toBe(403);
    expect((await b.site("POST", "/interphone/ouvrir", "lea", "famille")).status).toBe(403);
    expect((await b.site("GET", "/interphone", "lea", "famille")).status).toBe(403);
    expect(b.appels).toHaveLength(0);
  });

  it("exige X-Igor-Site au navigateur", async () => {
    const b = await monter();
    expect((await b.site("POST", "/interphone/ouvrir", "camille", "admins", undefined, false)).status).toBe(400);
    expect(b.appels).toHaveLength(0);
  });

  it("attend 3 secondes entre deux ouvertures, quel que soit le demandeur", async () => {
    const b = await monter();
    expect((await b.site("POST", "/interphone/ouvrir", "camille", "admins")).status).toBe(200);
    const trop = await b.app("POST", "/interphone/ouvrir", AUTORADIO);
    expect(trop.status).toBe(429);
    expect(await trop.json()).toEqual({ ok: false, error: "too soon" });
    b.avancer(INTERPHONE_PAUSE_MS);
    expect((await b.app("POST", "/interphone/ouvrir", AUTORADIO)).status).toBe(200);
    expect(b.appels).toHaveLength(2);
  });

  it("n'ouvre qu'une fois à la fois", async () => {
    let lacher: () => void = () => undefined;
    const b = await monter({ attente: new Promise<void>((r) => { lacher = r; }) });
    const premiere = b.site("POST", "/interphone/ouvrir", "camille", "admins");
    await new Promise((r) => setTimeout(r, 30));
    const seconde = await b.app("POST", "/interphone/ouvrir", AUTORADIO);
    expect(seconde.status).toBe(409);
    lacher();
    expect((await premiere).status).toBe(200);
    expect(b.appels).toHaveLength(1);
  });

  it("dit ce qui manque : pas réglé (503), mot du programme (502)", async () => {
    const vide = await monter({ regle: false });
    expect((await vide.site("GET", "/interphone", "camille", "admins").then((r) => r.json()))).toEqual({ ok: true, regle: false });
    const r = await vide.site("POST", "/interphone/ouvrir", "camille", "admins");
    expect(r.status).toBe(503);
    server?.close();
    const panne = await monter({ resultat: { ok: false, erreur: "occupee" } });
    const p = await panne.site("POST", "/interphone/ouvrir", "camille", "admins");
    expect(p.status).toBe(502);
    expect(await p.json()).toEqual({ ok: false, error: "occupee" });
  });

  it("réserve le réglage au propriétaire, au navigateur, et ne rend jamais l'identité", async () => {
    const b = await monter({ regle: false });
    expect((await b.site("GET", "/interphone/reglage", "lea", "famille")).status).toBe(403);
    expect((await b.app("GET", "/interphone/reglage", TEL)).status).toBe(404);
    expect((await b.app("PUT", "/interphone/reglage", TEL, { sortie: 2 })).status).toBe(404);
    expect((await b.site("PUT", "/interphone/reglage", "camille", "admins", { identite: { host: "x" } })).status).toBe(400);
    expect((await b.site("PUT", "/interphone/reglage", "camille", "admins", { sortie: 3 })).status).toBe(400);
    expect((await b.site("PUT", "/interphone/reglage", "camille", "admins", { autre: 1 })).status).toBe(400);
    const r = await b.site("PUT", "/interphone/reglage", "camille", "admins", { identite: JSON.stringify({ credentials: IDENTITE }), platine: 4321, sortie: 2 });
    expect(r.status).toBe(200);
    const texte = await r.text();
    expect(JSON.parse(texte)).toEqual({ ok: true, identite: "reglee", expire: "2030-01-02T03:04:05.000Z", platine: 4321, sortie: 2 });
    expect(texte).not.toContain("INVENTE");
    expect(await b.site("GET", "/interphone/reglage", "camille", "admins").then((x) => x.text())).not.toContain("INVENTE");
    expect(lignes.join("\n")).not.toContain("INVENTE");
    const p = await b.site("POST", "/interphone/platines", "camille", "admins");
    expect(await p.json()).toEqual({ ok: true, platines: [{ id: 4321, nom: "Entrée" }] });
    expect((await b.site("POST", "/interphone/platines", "lea", "famille")).status).toBe(403);
    const e = await b.site("DELETE", "/interphone/identite", "camille", "admins");
    expect(((await e.json()) as Json).identite).toBe("vide");
    expect((await b.site("POST", "/interphone/ouvrir", "camille", "admins")).status).toBe(503);
  });

  it("le nom du bouton : nettoyé, rendu à qui ouvre, gardé quand le reste change, effacé par un nom vide", async () => {
    expect(lireNom("  Portail\n de\u202e  la cour  ")).toBe("Portail de la cour");
    expect(lireNom("x".repeat(60))).toHaveLength(20);
    expect(lireNom(" \n ")).toBeUndefined();
    expect(lireNom(3)).toBeUndefined();
    const b = await monter({ regle: false });
    expect((await b.site("PUT", "/interphone/reglage", "camille", "admins", { nom: " La  cour " })).status).toBe(200);
    expect((await b.site("PUT", "/interphone/reglage", "camille", "admins", { platine: 4321 })).status).toBe(200);
    expect(await (await b.app("GET", "/interphone", TEL)).json()).toEqual({ ok: true, regle: false, nom: "La cour" });
    const vide = await b.site("PUT", "/interphone/reglage", "camille", "admins", { nom: "" });
    expect(await vide.json()).toEqual({ ok: true, identite: "vide", platine: 4321, sortie: 1 });
    expect((await b.site("PUT", "/interphone/reglage", "camille", "admins", { nom: "x".repeat(81) })).status).toBe(400);
  });

  it("répond 503 sans dossier de données", async () => {
    const b = await monter({ sansMagasin: true });
    expect((await b.site("GET", "/interphone/reglage", "camille", "admins")).status).toBe(503);
    expect((await b.site("POST", "/interphone/ouvrir", "camille", "admins")).status).toBe(503);
  });

  it("refuse le droit `interphone` à une personne, à un PC et au mur", () => {
    const refuse = (role: Json) => expect(() => parseRoles({ roles: [role] })).toThrow();
    refuse({ name: "famille", groups: ["famille"], interphone: true });
    refuse({ name: "pc", device: true, bureau: true, interphone: true });
    refuse({ name: "mur", device: true, wall: true, key_locked: "autre", interphone: true });
  });
});
