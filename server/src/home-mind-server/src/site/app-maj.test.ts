import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseRoles } from "./roles.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { createMajIgor } from "./maj-igor.js";
import { createMajMaison } from "./maj-maison.js";
import { createMajJournal } from "./maj-journal.js";
import { annonceAdmins, APK_LIEN } from "./maj-veille.js";
import { GENERATION_ATTENDUE, majDeps, type MajOptions } from "./app-maj.js";
import { fileURLToPath } from "node:url";
import { dirname as path_dirname } from "node:path";
import type { SiteState } from "./router.js";
import type { SiteContexte } from "./contexte.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, notify: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }], phone: "tout" },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
  { name: "tablette", device: true, views: ["commandes"], notify: true },
] });
const ETAT = { v: 1, generation: 1, installee: "0.66.1", id: "0123456789abcdef", phase: "repos", code: "ok", de: "0.66.0", vers: "0.66.1", depuis: 1_764_990_000, retour: "aucun" };
const entite = (id: string, state: string, attributes: Record<string, unknown> = {}): SiteState => ({
  entity_id: id, state, last_changed: "", last_updated: "",
  attributes: { installed_version: "1.0.0", latest_version: "1.1.0", in_progress: false, supported_features: 1 | 8 | 16, friendly_name: "Un module", ...attributes },
});

const ROUTES: Array<[string, string, unknown?]> = [
  ["GET", "/maj"],
  ["GET", "/maj/igor/etat"],
  ["POST", "/maj/igor/preparer", {}],
  ["POST", "/maj/igor/lancer", { jeton: "0".repeat(32) }],
  ["GET", "/maj/maison"],
  ["POST", "/maj/maison/notes", { id: "update.un_module" }],
  ["POST", "/maj/maison/preparer", { ids: ["update.un_module"] }],
  ["POST", "/maj/maison/installer", { jeton: "0".repeat(32), sauvegarde: true }],
];

let dossier: string;
let b: Bench;
let journalFile: string;
let lignes: string[];
let appels: Array<{ domain: string; service: string; ids: string[]; data: Record<string, unknown> }>;
let etats: SiteState[];
let master: string | undefined;
let haEnPanne: boolean;

const json = async (r: Response) => (await r.json()) as Record<string, any>;
const demande = () => join(dossier, "demande", "demande");
const calme = () => new Promise((r) => setTimeout(r, 10));
const dits = () => appels.filter((a) => a.domain === "persistent_notification").map((a) => String(a.data.message));

async function monte(maj?: (now: () => number) => MajOptions | undefined): Promise<void> {
  let t = 0;
  const ha = {
    states: async () => { if (haEnPanne) throw new Error("injoignable"); return etats; },
    call: async (domain: string, service: string, ids: string[], data: Record<string, unknown>) => { appels.push({ domain, service, ids, data }); return undefined; },
  };
  const now = () => 2_000_000_000_000 + t;
  const journal = createMajJournal({ file: journalFile });
  const options = maj
    ? maj(now)
    : {
        igor: createMajIgor({ dossier, installee: "0.66.1", generation: 1, now, versionDeMaster: async () => master, infraDeMaster: async () => 1, quiALance: (id) => journal.parDe(id) }),
        maison: createMajMaison({ ha, now, pause: async () => {}, ask: async () => ["# Notes\n\ntexte"] }),
        application: async () => ({ disponible: "1.0.8", publiee_a: 1_764_900_000_000, lien: `${APK_LIEN}1.0.8` }),
        journal,
        annonce: (texte: string, sauf: string) => { annonceAdmins(b.messages, ROLES, texte, sauf); },
      };
  b = await bench(ROLES, { ha: ha as never, log: (l) => lignes.push(l), ...(options ? { maj: options } : {}) });
  const avance = b.advance;
  b.advance = (ms) => { t += ms; avance(ms); };
}

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), "app-maj-"));
  mkdirSync(join(dossier, "demande"));
  mkdirSync(join(dossier, "etat"));
  writeFileSync(join(dossier, "etat", "etat.json"), JSON.stringify(ETAT));
  journalFile = join(dossier, "maj-journal.jsonl");
  lignes = [];
  appels = [];
  master = "0.67.0";
  haEnPanne = false;
  etats = [entite("update.un_module", "on"), entite("update.home_assistant_core_update", "on", { title: "Home Assistant Core" }), entite("update.rien", "off"), entite("light.salon", "on")];
});
afterEach(() => {
  b?.close();
  rmSync(dossier, { recursive: true, force: true });
});

describe("le droit : administrateur ET confirmé, sur chaque route", () => {
  it.each(ROUTES)("%s %s : 403 pour l'autoradio, la tablette et un administrateur sans propriétaire", async (method, path, body) => {
    await monte();
    const autoradio = await b.device("autoradio");
    const tablette = await b.device("tablette");
    const sansProprietaire = await b.device("telephone", "Orphelin", null);
    for (const appareil of [autoradio, tablette, sansProprietaire]) {
      const res = await appareil(method, path, body);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ ok: false, error: "not allowed" });
    }
    expect(lignes.filter((l) => l.includes("REFUSÉ"))).toHaveLength(3);
    expect(existsSync(demande())).toBe(false);
    expect(appels).toEqual([]);
  });

  it.each(ROUTES)("%s %s : fermé sans signature", async (method, path, body) => {
    await monte();
    const res = await fetch(`${b.origin}/site/app${path}`, { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
    expect(res.status).toBe(401);
  });

  it("un appareil révoqué n'entre plus", async () => {
    await monte();
    const phone = await b.device("telephone");
    b.registry.revoke(phone.id);
    expect((await phone("GET", "/maj")).status).toBe(401);
  });

  it("le refus ne dépend pas de ce qui est branché", async () => {
    await monte(() => ({}));
    const autoradio = await b.device("autoradio");
    for (const [method, path, body] of ROUTES) expect((await autoradio(method, path, body)).status).toBe(403);
  });
});

describe("GET /maj et /maj/igor/etat", () => {
  it("rend l'écran entier, sans cache", async () => {
    await monte();
    const phone = await b.device("telephone");
    const res = await phone("GET", "/maj");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      ok: true, at: 2_000_000_000_000,
      igor: {
        installee: "0.66.1", disponible: "0.67.0", verifiee_a: 2_000_000_000_000, a_jour: false, service: "pret",
        etat: { id: "0123456789abcdef", phase: "repos", code: "ok", de: "0.66.0", vers: "0.66.1", depuis: 1_764_990_000_000, retour: "aucun" },
        journal: [],
      },
      application: { disponible: "1.0.8", publiee_a: 1_764_900_000_000, lien: `${APK_LIEN}1.0.8` },
      maison: { joignable: true, disponibles: 2, en_cours: 0 },
    });
    expect(await json(await phone("GET", "/maj/igor/etat"))).toMatchObject({ ok: true, igor: { service: "pret", installee: "0.66.1" } });
  });

  it("un état piégé n'est jamais rendu : service absent", async () => {
    await monte();
    writeFileSync(join(dossier, "etat", "etat.json"), JSON.stringify({ ...ETAT, code: "<img src=x onerror=alert(1)>", sortie: "docker: Error" }));
    const phone = await b.device("telephone");
    const texte = await (await phone("GET", "/maj/igor/etat")).text();
    expect(JSON.parse(texte).igor).toMatchObject({ service: "absent", etat: null });
    expect(texte).not.toMatch(/onerror|docker/);
  });

  it("rien de branché, maison en panne, annonce d'APK piégée : des valeurs neutres", async () => {
    haEnPanne = true;
    await monte((now) => ({
      maison: createMajMaison({ ha: { states: async () => { throw new Error("x"); }, call: async () => undefined }, now }),
      application: async () => ({ disponible: "1.0.8", publiee_a: 1, lien: "https://example.org/apk-pirate" }),
    }));
    const phone = await b.device("telephone");
    const body = await json(await phone("GET", "/maj"));
    expect(body.igor).toEqual({ installee: null, disponible: null, verifiee_a: null, a_jour: false, service: "absent", etat: null, journal: [] });
    expect(body.application).toBeNull();
    expect(body.maison).toEqual({ joignable: false, disponibles: 0, en_cours: 0 });
    expect(await json(await phone("POST", "/maj/igor/preparer", {}))).toEqual({ ok: false, error: "service absent" });
    expect((await phone("POST", "/maj/igor/lancer", { jeton: "0".repeat(32) })).status).toBe(503);
    expect((await phone("GET", "/maj/maison")).status).toBe(502);
  });

  it("quotas : 30 par minute pour l'écran, 60 pour le suivi, par appareil", async () => {
    await monte();
    const phone = await b.device("telephone"), autre = await b.device("telephone");
    for (let i = 0; i < 30; i++) expect((await phone("GET", "/maj")).status).toBe(200);
    const trop = await phone("GET", "/maj");
    expect(trop.status).toBe(429);
    expect(await trop.json()).toEqual({ ok: false, error: "too soon" });
    expect((await autre("GET", "/maj")).status).toBe(200);
    for (let i = 0; i < 60; i++) expect((await phone("GET", "/maj/igor/etat")).status).toBe(200);
    expect((await phone("GET", "/maj/igor/etat")).status).toBe(429);
    b.advance(60_000);
    expect((await phone("GET", "/maj")).status).toBe(200);
  });
});

describe("la mise à jour d'Igor en deux temps", () => {
  const prepare = async (phone: Send) => (await json(await phone("POST", "/maj/igor/preparer", {}))).jeton as string;

  it("prépare, lance, dépose la demande, note, signale et notifie les autres administrateurs", async () => {
    await monte();
    const phone = await b.device("telephone", "Téléphone du banc"), autre = await b.device("telephone", "Second"), tablette = await b.device("tablette");
    const pret = await phone("POST", "/maj/igor/preparer", {});
    expect(pret.status).toBe(200);
    const p = await pret.json() as Record<string, any>;
    expect(p).toEqual({ ok: true, jeton: expect.stringMatching(/^[0-9a-f]{32}$/), de: "0.66.1", vers: "0.67.0", expire_dans_s: 120 });
    const res = await phone("POST", "/maj/igor/lancer", { jeton: p.jeton });
    expect(res.status).toBe(202);
    const lance = await res.json() as Record<string, any>;
    expect(lance).toEqual({ ok: true, id: expect.stringMatching(/^[0-9a-f]{16}$/), vers: "0.67.0" });
    expect(readFileSync(demande(), "utf8")).toBe(`{"id":"${lance.id}","vers":"0.67.0"}\n`);
    expect(readdirSync(join(dossier, "demande"))).toEqual(["demande"]);
    await calme();
    // Le journal du site : qui, quoi, les versions ; jamais le jeton.
    const journal = readFileSync(journalFile, "utf8");
    expect(JSON.parse(journal.trim())).toEqual({ at: 2_000_000_000_000, quoi: "igor", par: "Téléphone du banc", id: lance.id, de: "0.66.1", vers: "0.67.0" });
    expect(statSync(journalFile).mode & 0o777).toBe(0o600);
    expect(journal).not.toContain(p.jeton);
    expect(lignes.join("\n")).not.toContain(p.jeton);
    expect(lignes.some((l) => l.includes("LANCÉE") && l.includes("0.66.1 → 0.67.0"))).toBe(true);
    // Home Assistant est prévenu ; les autres administrateurs aussi, pas celui qui a lancé, pas la tablette.
    expect(dits()).toEqual(["Mise à jour d'Igor lancée (0.66.1 → 0.67.0) depuis Téléphone du banc."]);
    expect(b.messages.pending(autre.id).map((m) => m.data)).toMatchObject([{ kind: "notification", title: "Mises à jour", text: "Mise à jour d'Igor lancée (0.66.1 → 0.67.0) depuis Téléphone du banc." }]);
    expect(b.messages.pending(phone.id)).toEqual([]);
    expect(b.messages.pending(tablette.id)).toEqual([]);
    // Une demande attend : plus rien ne se prépare ni ne se lance.
    expect(await json(await autre("POST", "/maj/igor/preparer", {}))).toEqual({ ok: false, error: "en cours" });
  });

  it("le journal de l'écran dit qui a lancé", async () => {
    await monte();
    const phone = await b.device("telephone", "Téléphone du banc");
    const lance = await json(await phone("POST", "/maj/igor/lancer", { jeton: await prepare(phone) }));
    const { phase: _phase, ...ligne } = { ...ETAT, id: lance.id, de: "0.66.1", vers: "0.67.0", installee: "0.67.0" };
    writeFileSync(join(dossier, "etat", "journal.jsonl"), `${JSON.stringify(ligne)}\n`);
    b.advance(2000);
    expect((await json(await phone("GET", "/maj/igor/etat"))).igor.journal).toEqual([{ at: 1_764_990_000_000, code: "ok", de: "0.66.1", vers: "0.67.0", par: "Téléphone du banc" }]);
  });

  it("jeton faux, rejoué, périmé, d'un autre appareil : 403 `jeton refusé`, rien n'est déposé", async () => {
    await monte();
    const phone = await b.device("telephone"), autre = await b.device("telephone");
    const jeton = await prepare(phone);
    const refuse = async (r: Response) => { expect(r.status).toBe(403); expect(await r.json()).toEqual({ ok: false, error: "jeton refusé" }); };
    await refuse(await phone("POST", "/maj/igor/lancer", { jeton: "f".repeat(32) }));
    await refuse(await autre("POST", "/maj/igor/lancer", { jeton }));
    await prepare(autre);
    await refuse(await autre("POST", "/maj/igor/lancer", { jeton }));
    expect(existsSync(demande())).toBe(false);
    // Périmé.
    b.advance(120_000);
    await refuse(await phone("POST", "/maj/igor/lancer", { jeton }));
    // Rejoué.
    const bon = await prepare(phone);
    expect((await phone("POST", "/maj/igor/lancer", { jeton: bon })).status).toBe(202);
    rmSync(demande());
    b.advance(11 * 60_000);
    await refuse(await phone("POST", "/maj/igor/lancer", { jeton: bon }));
    expect(existsSync(demande())).toBe(false);
    expect(dits()).toHaveLength(1);
  });

  it("le jeton d'une préparation de la maison ne lance pas Igor, et l'inverse", async () => {
    await monte();
    const phone = await b.device("telephone");
    const maison = (await json(await phone("POST", "/maj/maison/preparer", { ids: ["update.un_module"] }))).jeton as string;
    const igor = await prepare(phone);
    expect((await phone("POST", "/maj/igor/lancer", { jeton: maison })).status).toBe(403);
    expect((await phone("POST", "/maj/maison/installer", { jeton: igor, sauvegarde: true })).status).toBe(403);
    expect(existsSync(demande())).toBe(false);
    expect(appels).toEqual([]);
  });

  it("la version de master mal formée : 502, jamais écrite nulle part", async () => {
    await monte();
    master = '0.67.0","x":"$(reboot)';
    const phone = await b.device("telephone");
    const res = await phone("POST", "/maj/igor/preparer", {});
    expect(res.status).toBe(502);
    const texte = await res.text();
    expect(JSON.parse(texte)).toEqual({ ok: false, error: "version illisible" });
    expect(texte).not.toContain("reboot");
    expect(lignes.join("\n")).not.toContain("reboot");
    expect(existsSync(demande())).toBe(false);
  });

  it("aucun champ de la requête n'atteint la demande", async () => {
    await monte();
    const phone = await b.device("telephone");
    for (const body of [{ vers: "9.9.9" }, { v: 2 }, { id: "aaaaaaaaaaaaaaaa" }, [], "texte"]) {
      const res = await phone("POST", "/maj/igor/preparer", body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "requête refusée" });
    }
    const jeton = await prepare(phone);
    for (const body of [{ jeton, vers: "9.9.9" }, { jeton, id: "aaaaaaaaaaaaaaaa" }, { jeton: 12 }, {}, { jeton, v: 2 }]) {
      expect((await phone("POST", "/maj/igor/lancer", body)).status).toBe(400);
    }
    expect(existsSync(demande())).toBe(false);
    expect((await phone("POST", "/maj/igor/lancer", { v: 1, jeton })).status).toBe(202);
    expect(readFileSync(demande(), "utf8")).toMatch(/^\{"id":"[0-9a-f]{16}","vers":"0\.67\.0"\}\n$/);
  });

  it("un corps de plus de 12 Ko : 400", async () => {
    await monte();
    const phone = await b.device("telephone");
    expect((await phone("POST", "/maj/igor/preparer", { v: 1, bourre: undefined, x: undefined })).status).toBe(200);
    expect((await phone("POST", "/maj/maison/preparer", { ids: ["update.un_module"], v: 1, ...{ [" ".repeat(1)]: undefined } })).status).toBe(200);
    const gros = Buffer.from(`{"jeton":"${"0".repeat(32)}"${" ".repeat(13_000)}}`);
    expect((await phone("POST", "/maj/igor/lancer", gros, "application/json")).status).toBe(400);
  });

  it("quota de lancement : le second avant 10 min est refusé, même d'un autre appareil", async () => {
    await monte();
    const phone = await b.device("telephone"), autre = await b.device("telephone");
    expect((await phone("POST", "/maj/igor/lancer", { jeton: await prepare(phone) })).status).toBe(202);
    rmSync(demande());
    const res = await autre("POST", "/maj/igor/lancer", { jeton: await prepare(autre) });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, error: "too soon" });
    expect(existsSync(demande())).toBe(false);
  });

  it("le nom de l'appareil est nettoyé avant le journal et les annonces", async () => {
    await monte();
    const phone = await b.device("telephone", `Tél‮\u0007\nligne ${"x".repeat(200)}`);
    expect((await phone("POST", "/maj/igor/lancer", { jeton: await prepare(phone) })).status).toBe(202);
    const par = JSON.parse(readFileSync(journalFile, "utf8").trim()).par as string;
    expect(Array.from(par).length).toBeLessThanOrEqual(80);
    expect(par).not.toMatch(/[‮\u0007\n]/);
    expect(readFileSync(demande(), "utf8")).not.toContain("Tél");
  });
});

describe("la maison", () => {
  it("GET /maj/maison : les lignes et le nombre d'entités à jour", async () => {
    await monte();
    const phone = await b.device("telephone");
    const body = await json(await phone("GET", "/maj/maison"));
    expect(body).toMatchObject({ ok: true, at: 2_000_000_000_000, a_jour: 1 });
    expect(body.mises_a_jour.map((l: { id: string }) => l.id)).toEqual(["update.home_assistant_core_update", "update.un_module"]);
    haEnPanne = true;
    const res = await phone("GET", "/maj/maison");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "maison injoignable" });
  });

  it("les notes : texte, 404 inconnue, 400 pour ce qui n'est pas une entité update", async () => {
    await monte();
    const phone = await b.device("telephone");
    expect(await json(await phone("POST", "/maj/maison/notes", { id: "update.un_module" }))).toEqual({ ok: true, notes: "# Notes\n\ntexte" });
    const inconnue = await phone("POST", "/maj/maison/notes", { id: "update.inexistante" });
    expect(inconnue.status).toBe(404);
    expect(await inconnue.json()).toEqual({ ok: false, error: "inconnue" });
    for (const id of ["light.salon", "update.../x", 12, undefined]) expect((await phone("POST", "/maj/maison/notes", { id })).status).toBe(400);
    for (let i = 0; i < 19; i++) await phone("POST", "/maj/maison/notes", { id: "update.un_module" });
    expect((await phone("POST", "/maj/maison/notes", { id: "update.un_module" })).status).toBe(429);
  });

  it("prépare et installe : update.install seulement, dans l'ordre, journal, signalement, notification", async () => {
    await monte();
    const phone = await b.device("telephone", "Téléphone du banc"), autre = await b.device("telephone");
    const pret = await json(await phone("POST", "/maj/maison/preparer", { ids: ["update.home_assistant_core_update", "update.un_module", "update.rien", "update.fantome"] }));
    expect(pret).toMatchObject({
      ok: true, expire_dans_s: 120,
      lignes: [{ id: "update.un_module", nouvelle: "1.1.0", sauvegarde: true, redemarre: false }, { id: "update.home_assistant_core_update", redemarre: true }],
      refusees: [{ id: "update.rien", raison: "à jour" }, { id: "update.fantome", raison: "inconnue" }],
    });
    const res = await phone("POST", "/maj/maison/installer", { jeton: pret.jeton, sauvegarde: true });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, lancees: ["update.un_module", "update.home_assistant_core_update"], refusees: [] });
    await calme();
    expect(appels.filter((a) => a.domain !== "persistent_notification")).toEqual([
      { domain: "update", service: "install", ids: ["update.un_module"], data: { backup: true } },
      { domain: "update", service: "install", ids: ["update.home_assistant_core_update"], data: { backup: true } },
    ]);
    expect(JSON.parse(readFileSync(journalFile, "utf8").trim())).toEqual({ at: 2_000_000_000_000, quoi: "maison", par: "Téléphone du banc", ids: ["update.un_module", "update.home_assistant_core_update"] });
    expect(dits()).toEqual(["2 mises à jour de Home Assistant lancées depuis Téléphone du banc : update.un_module, update.home_assistant_core_update."]);
    expect(b.messages.pending(autre.id).map((m) => m.data.text)).toEqual(["2 mises à jour de Home Assistant lancées depuis Téléphone du banc."]);
    expect(lignes.join("\n")).not.toContain(pret.jeton);
    // Rejoué.
    expect((await phone("POST", "/maj/maison/installer", { jeton: pret.jeton, sauvegarde: true })).status).toBe(403);
  });

  it("la version qui change entre les deux temps : refusée, rien n'est appelé ni annoncé", async () => {
    await monte();
    const phone = await b.device("telephone");
    const pret = await json(await phone("POST", "/maj/maison/preparer", { ids: ["update.un_module"] }));
    etats[0] = entite("update.un_module", "on", { latest_version: "6.6.6" });
    const res = await phone("POST", "/maj/maison/installer", { jeton: pret.jeton, sauvegarde: true });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, lancees: [], refusees: [{ id: "update.un_module", raison: "version changée" }] });
    await calme();
    expect(appels).toEqual([]);
    expect(existsSync(journalFile)).toBe(false);
  });

  it("refuse ce qui est mal formé, et tout autre service ou entité", async () => {
    await monte();
    const phone = await b.device("telephone");
    for (const body of [{}, { ids: [] }, { ids: "update.un_module" }, { ids: ["light.salon"] }, { ids: ["update.un_module"], service: "homeassistant.restart" }, { ids: ["update.un_module"], v: 3 }]) {
      const res = await phone("POST", "/maj/maison/preparer", body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "requête refusée" });
    }
    const vide = await phone("POST", "/maj/maison/preparer", { ids: ["update.rien"] });
    expect(vide.status).toBe(409);
    expect(await vide.json()).toEqual({ ok: false, error: "rien à installer" });
    const pret = await json(await phone("POST", "/maj/maison/preparer", { ids: ["update.un_module"] }));
    for (const body of [{ jeton: pret.jeton }, { jeton: pret.jeton, sauvegarde: "true" }, { jeton: pret.jeton, sauvegarde: true, ids: ["update.home_assistant_core_update"] }, { jeton: pret.jeton, sauvegarde: true, entity_id: "light.salon" }, { sauvegarde: true }]) {
      expect((await phone("POST", "/maj/maison/installer", body)).status).toBe(400);
    }
    await calme();
    expect(appels).toEqual([]);
  });

  it("update.install reste fermé par /service, même pour l'administrateur", async () => {
    await monte();
    const phone = await b.device("telephone");
    expect((await phone("POST", "/service", { service: "update.install", entities: ["update.un_module"], data: {} })).status).toBe(403);
    expect(appels).toEqual([]);
  });
});

describe("majDeps", () => {
  const contexte = (env: Record<string, string | undefined>, dataDir?: string): SiteContexte => ({
    env, haUrl: "http://ha.invalid", roles: ROLES, ha: { states: async () => [], call: async () => undefined },
    oneShot: () => undefined, phraseQuota: {} as never, ...(dataDir ? { dataDir } : {}), log: (l) => lignes.push(l),
  });

  it("sans dossier partagé : la maison seule, la mise à jour d'Igor fermée", () => {
    const deps = majDeps(contexte({}))!;
    expect(deps.igor).toBeUndefined();
    expect(deps.maison).toBeDefined();
    expect(deps.application).toBeDefined();
  });

  it("sans IGOR_MAJ_GENERATION, le site attend la génération 2 (0.87.0) : un service de génération 1 dit « intervention »", async () => {
    expect(GENERATION_ATTENDUE).toBe(2);
    expect(JSON.parse(readFileSync(join(path_dirname(fileURLToPath(import.meta.url)), "../../../../deploiement.json"), "utf8"))).toEqual({ infra: GENERATION_ATTENDUE });
    const ancienne = majDeps(contexte({ IGOR_MAJ_DIR: dossier, IGOR_IMAGE_VERSION: "0.66.1" }, dossier))!;
    expect(await ancienne.igor!.preparer("a".repeat(24))).toMatchObject({ ok: false, status: 409, error: "intervention" });
    writeFileSync(join(dossier, "etat", "etat.json"), JSON.stringify({ ...ETAT, generation: 2 }));
    const neuve = majDeps(contexte({ IGOR_MAJ_DIR: dossier, IGOR_IMAGE_VERSION: "0.66.1" }, dossier))!;
    expect(await neuve.igor!.preparer("a".repeat(24))).not.toMatchObject({ error: "intervention" });
    const forcee = majDeps(contexte({ IGOR_MAJ_DIR: dossier, IGOR_MAJ_GENERATION: "x", IGOR_IMAGE_VERSION: "0.66.1" }, dossier))!;
    writeFileSync(join(dossier, "etat", "etat.json"), JSON.stringify(ETAT));
    expect(await forcee.igor!.preparer("a".repeat(24))).toMatchObject({ error: "intervention" });
  });

  it("avec un dossier qui existe : Igor est branché ; un dossier douteux est refusé", async () => {
    const deps = majDeps(contexte({ IGOR_MAJ_DIR: dossier, IGOR_MAJ_GENERATION: "2", IGOR_IMAGE_VERSION: "0.66.1" }, dossier))!;
    expect(deps.igor).toBeDefined();
    expect(lignes.join("\n")).toContain("0.66.1");
    for (const mauvais of [join(dossier, "absent"), `${dossier}/../x`, "relatif/maj", join(dossier, "etat", "etat.json")]) {
      expect(majDeps(contexte({ IGOR_MAJ_DIR: mauvais }))!.igor).toBeUndefined();
    }
  });
});
