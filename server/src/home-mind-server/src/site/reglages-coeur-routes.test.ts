import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express, { raw, Router, type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseRoles, type Role } from "./roles.js";
import { ReglagesStore } from "../settings/store.js";
import { appReglagesCoeurRoutes, REGLAGES_COEUR_MAX_BODY, reglagesCoeurSiteRouter } from "./reglages-coeur-routes.js";

const SECRET = "SECRET-DU-BANC-0123456789abcdef";
const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"], pages: ["commandes", "appareils"] },
  { name: "invite", groups: ["invites"], pages: ["commandes"] },
  { name: "telephone", device: true, admin: true, read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
  { name: "autoradio", device: true, read: ["sensor.*"] },
] });
const role = (n: string): Role => ROLES.find((r) => r.name === n)!;
type Told = { domain: string; service: string; data: Record<string, unknown> };

let dir = "";
let store: ReglagesStore;
const lines: string[] = [];
const told: Told[] = [];
let stops = 0;
const ha = { call: async (domain: string, service: string, _e: string[], data: Record<string, unknown>) => { told.push({ domain, service, data }); return {}; } };

function listen(app: express.Express): Promise<{ server: Server; base: string }> {
  const server = app.listen(0, "127.0.0.1");
  return new Promise((r) => server.once("listening", () => r({ server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` })));
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "reglages-routes-"));
  store = new ReglagesStore({ dir, log: () => {}, env: {} });
  lines.length = 0; told.length = 0; stops = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const deps = () => ({ store, ha, log: (l: string) => lines.push(l), arreter: () => { stops++; } });

const _req_mur = (req: Request) => req.headers["x-mur"] === "1";

describe("Réglages du cœur, depuis le navigateur (/site/api/reglages/coeur)", () => {
  let server: Server, base = "";
  beforeAll(async () => {
    const app = express();
    // Le portail : l'identité et le rôle, comme les pose site/router.ts.
    app.use("/site/api", (req: Request & { who?: unknown; role?: Role }, _res: Response, next: NextFunction) => {
      const user = req.headers["remote-user"];
      if (typeof user === "string") { req.who = { user }; req.role = role(user === "zoe" ? "invite" : "proprietaire"); }
      if (_req_mur(req)) (req as { deMur?: boolean }).deMur = true;
      next();
    });
    // Le magasin change à chaque essai : le routeur le prend par une fonction.
    app.use("/site/api/reglages/coeur", (req, res, next) => reglagesCoeurSiteRouter(deps())(req, res, next));
    ({ server, base } = await listen(app));
    base += "/site/api/reglages/coeur";
  });
  afterAll(() => server.close());
  const owner = { "remote-user": "camille" };
  const call = (method: string, p: string, headers: Record<string, string>, body?: unknown, site = true) =>
    fetch(base + p, { method, headers: { ...headers, ...(site ? { "x-igor-site": "1" } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });

  it("fermé à qui n'est pas identifié, à un rôle sans la page, et à qui n'est pas le propriétaire réglé", async () => {
    expect((await call("GET", "", {})).status).toBe(403);
    expect((await call("GET", "", { "remote-user": "zoe" })).status).toBe(403);
    expect((await call("PUT", "", { "remote-user": "zoe" }, { voix: "Paul" })).status).toBe(403);
    store.modifier({ proprietaire: "camille" }, "amorce");
    expect((await call("GET", "", { "remote-user": "alex" })).status).toBe(403);
    expect((await call("GET", "", owner)).status).toBe(200);
    expect(store.valeurs()).toEqual({ proprietaire: "camille" });
  });

  it("un appel venu du mur : refusé tant que `proprietaire` n'est pas posé, journalisé « depuis le mur » ensuite", async () => {
    const mur = { ...owner, "x-mur": "1" };
    expect((await call("GET", "", mur)).status).toBe(403);
    expect((await call("PUT", "", mur, { proprietaire: "camille", voix: "Paul" })).status).toBe(403);
    expect(store.valeurs()).toEqual({});
    store.modifier({ proprietaire: "camille" }, "amorce");
    expect((await call("GET", "", mur)).status).toBe(200);
    expect((await call("PUT", "", mur, { voix: "Paul" })).status).toBe(200);
    expect(lines.join("\n")).toContain("camille depuis le mur");
    expect(lines.join("\n")).not.toContain("camille depuis le site");
  });

  it("GET : valeurs, état des secrets, schéma, historique, redémarrage attendu ; jamais un secret", async () => {
    store.ecrireSecret("mistral", SECRET, "camille");
    store.modifier({ voix: "Paul" }, "camille");
    const r = await call("GET", "", owner, undefined, false);
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).not.toContain(SECRET);
    const b = JSON.parse(text);
    expect(b.valeurs).toEqual({ voix: "Paul" });
    expect(b.secrets).toEqual({ mistral: "reglee", cle_modele: "vide", local_cle: "vide", acrcloud_cle: "vide", acrcloud_secret: "vide", agenda_nextcloud_mdp: "vide", mistral_appareils: "vide", son_jeton: "vide", portainer_cle: "vide" });
    expect(b.schema.find((x: { cle: string }) => x.cle === "voix")).toMatchObject({ famille: "Voix", type: "texte", redemarrage: true });
    expect(b.historique).toEqual([{ a: expect.any(Number), par: "camille", cles: ["voix"] }]);
    expect(b.redemarrageAttendu).toBe(true);
    expect(text).not.toMatch(/tavily/i);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("PUT : écrit seulement depuis une page du site, 400 sans rien écrire si une valeur est refusée", async () => {
    expect((await call("PUT", "", owner, { voix: "Paul" }, false)).status).toBe(400);
    expect(store.valeurs()).toEqual({});
    let r = await call("PUT", "", owner, { voix: "Paul", local_url: "pas une adresse" });
    expect(r.status).toBe(400);
    const b = (await r.json()) as { erreurs: Record<string, string> };
    expect(Object.keys(b.erreurs)).toEqual(["local_url"]);
    expect(store.valeurs()).toEqual({});
    r = await call("PUT", "", owner, { voix: "Paul", veille: "on" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ valeurs: { voix: "Paul", veille: "on" }, redemarrageAttendu: true });
    expect(lines.join("\n")).toContain("réglages du cœur modifiés par camille depuis le site : veille, voix");
    expect(lines.join("\n")).not.toContain("Paul");
    await new Promise((res) => setTimeout(res, 10));
    expect(told[0]).toMatchObject({ domain: "persistent_notification", service: "create", data: { title: "Igor · réglages" } });
    expect((await call("PUT", "", owner, [1, 2])).status).toBe(400);
    expect((await call("PUT", "", owner, "{pas du json")).status).toBe(400);
  });

  it("PUT : le propriétaire ne se retire pas l'accès lui-même", async () => {
    const r = await call("PUT", "", owner, { proprietaire: "quelquun" });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { erreurs: Record<string, string> }).erreurs.proprietaire).toBeDefined();
    expect((await call("PUT", "", owner, { proprietaire: "camille" })).status).toBe(200);
  });

  it("secrets : écrits, effacés, jamais relus, jamais dans le journal ni dans Home Assistant", async () => {
    store.modifier({ voix: "Paul" }, "camille");
    let r = await call("PUT", "/secrets/mistral", owner, { valeur: SECRET });
    expect(r.status).toBe(200);
    let text = await r.text();
    expect(JSON.parse(text)).toEqual({ cle: "mistral", etat: "reglee", redemarrageAttendu: true });
    expect(readFileSync(path.join(dir, "secrets", "mistral"), "utf8")).toBe(SECRET);
    r = await call("DELETE", "/secrets/mistral", owner);
    text += await r.text();
    expect(r.status).toBe(200);
    expect(store.secrets().mistral).toBe("vide");
    await new Promise((res) => setTimeout(res, 10));
    for (const s of [text, ...lines, JSON.stringify(told), readFileSync(path.join(dir, "reglages.json"), "utf8").toString()]) expect(s).not.toContain(SECRET);
    expect(lines.join("\n")).toContain("clé Mistral remplacée par camille depuis le site");
    expect((await call("PUT", "/secrets/tavily", owner, { valeur: SECRET })).status).toBe(404);
    expect((await call("PUT", "/secrets/__proto__", owner, { valeur: SECRET })).status).toBe(404);
    expect((await call("PUT", "/secrets/mistral", owner, { valeur: "" })).status).toBe(400);
    expect((await call("PUT", "/secrets/mistral", owner, { valeur: SECRET }, false)).status).toBe(400);
    expect(store.secrets().mistral).toBe("vide");
  });

  it("revenir : remet l'état choisi ; index faux → 400", async () => {
    store.modifier({ voix: "Paul" }, "a");
    store.modifier({ voix: "Marie" }, "b");
    let r = await call("POST", "/revenir", owner, { index: 0 });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { valeurs: unknown }).valeurs).toEqual({ voix: "Paul" });
    r = await call("POST", "/revenir", owner, { index: 99 });
    expect(r.status).toBe(400);
    r = await call("POST", "/revenir", owner, { index: "0" });
    expect(r.status).toBe(400);
  });

  it("redémarrer : 202 puis l'arrêt injecté ; sans lui, 503", async () => {
    expect((await call("POST", "/redemarrer", owner, undefined, false)).status).toBe(400);
    const r = await call("POST", "/redemarrer", owner);
    expect(r.status).toBe(202);
    await new Promise((res) => setTimeout(res, 30));
    expect(stops).toBe(1);
    expect(lines.join("\n")).toContain("redémarrage demandé par camille depuis le site");
  });

  it("un corps trop gros : 413, sans le corps", async () => {
    const r = await call("PUT", "", owner, JSON.stringify({ prompt: "x".repeat(REGLAGES_COEUR_MAX_BODY + 10) }));
    expect(r.status).toBe(413);
    expect(await r.text()).not.toContain("xxxx");
  });
});

describe("Réglages du cœur, depuis l'application (/site/app/reglages/coeur)", () => {
  let server: Server, base = "";
  beforeAll(async () => {
    const app = express();
    // La porte des applications : la signature est vérifiée avant, elle pose l'appareil et son rôle.
    app.use("/site/app", raw({ type: () => true, limit: REGLAGES_COEUR_MAX_BODY }), (req: Request & { device?: unknown; role?: Role }, _res: Response, next: NextFunction) => {
      const r = String(req.headers["x-role"] ?? "");
      req.role = role(r);
      req.device = { id: `dev-${r}`, name: r === "telephone" ? "Téléphone" : r, owner: String(req.headers["x-owner"] ?? "camille") };
      next();
    });
    const bodyOf = (req: Request) => { try { const o = JSON.parse((req.body as Buffer).toString("utf8")); return o && typeof o === "object" && !Array.isArray(o) ? o : undefined; } catch { return undefined; } };
    app.use("/site/app", (req, res, next) => { const r = Router(); appReglagesCoeurRoutes(r, { ...deps(), bodyOf }); r(req, res, next); });
    ({ server, base } = await listen(app));
    base += "/site/app";
  });
  afterAll(() => server.close());
  const send = (who: string, method: string, p: string, body?: unknown, owner = "camille") =>
    fetch(base + p, { method, headers: { "x-role": who, "x-owner": owner, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });

  it("refusé à tout appareil sans `admin` : tablette, autoradio", async () => {
    for (const who of ["tablette", "autoradio"]) {
      expect((await send(who, "GET", "/reglages/coeur")).status).toBe(403);
      expect((await send(who, "PUT", "/reglages/coeur", { voix: "Paul" })).status).toBe(403);
      expect((await send(who, "PUT", "/reglages/coeur/secrets/mistral", { valeur: SECRET })).status).toBe(403);
      expect((await send(who, "POST", "/reglages/coeur/redemarrer")).status).toBe(403);
    }
    expect(store.valeurs()).toEqual({});
    expect(stops).toBe(0);
    expect(lines.join("\n")).toContain("REFUSED the core settings");
  });

  it("le téléphone administrateur lit et règle, noté « depuis le téléphone »", async () => {
    let r = await send("telephone", "GET", "/reglages/coeur");
    expect(r.status).toBe(200);
    expect(((await r.json()) as { secrets: unknown }).secrets).toEqual({ mistral: "vide", cle_modele: "vide", local_cle: "vide", acrcloud_cle: "vide", acrcloud_secret: "vide", agenda_nextcloud_mdp: "vide", mistral_appareils: "vide", son_jeton: "vide", portainer_cle: "vide" });
    r = await send("telephone", "PUT", "/reglages/coeur", { voix: "Paul" });
    expect(r.status).toBe(200);
    expect(lines.join("\n")).toContain("réglages du cœur modifiés par « Téléphone » (camille) depuis le téléphone : voix");
    r = await send("telephone", "PUT", "/reglages/coeur", { jetons_max: 3 });
    expect(r.status).toBe(400);
  });

  it("un secret par son nom, avec « - » pour « _ » (la porte des applications refuse « _ » dans l'adresse)", async () => {
    let r = await send("telephone", "PUT", "/reglages/coeur/secrets/cle-modele", { valeur: SECRET });
    expect(r.status).toBe(200);
    expect(await r.text()).not.toContain(SECRET);
    expect(store.secrets().cle_modele).toBe("reglee");
    r = await send("telephone", "DELETE", "/reglages/coeur/secrets/cle-modele");
    expect(r.status).toBe(200);
    expect(store.secrets().cle_modele).toBe("vide");
    // Les clés d'ACRCloud (reconnaissance musicale), de même.
    for (const nom of ["acrcloud-cle", "acrcloud-secret"]) {
      r = await send("telephone", "PUT", `/reglages/coeur/secrets/${nom}`, { valeur: SECRET });
      expect(r.status).toBe(200);
      expect(await r.text()).not.toContain(SECRET);
    }
    expect([store.secrets().acrcloud_cle, store.secrets().acrcloud_secret]).toEqual(["reglee", "reglee"]);
    for (const l of lines) expect(l).not.toContain(SECRET);
  });

  it("un téléphone administrateur d'une autre personne que le propriétaire réglé : 403", async () => {
    store.modifier({ proprietaire: "camille" }, "amorce");
    expect((await send("telephone", "GET", "/reglages/coeur", undefined, "alex")).status).toBe(403);
    expect((await send("telephone", "GET", "/reglages/coeur")).status).toBe(200);
  });

  it("revenir et redémarrer", async () => {
    store.modifier({ voix: "Paul" }, "a");
    expect((await send("telephone", "POST", "/reglages/coeur/revenir", { index: 0 })).status).toBe(200);
    expect(store.valeurs()).toEqual({});
    expect((await send("telephone", "POST", "/reglages/coeur/redemarrer")).status).toBe(202);
    await new Promise((res) => setTimeout(res, 30));
    expect(stops).toBe(1);
  });
});
