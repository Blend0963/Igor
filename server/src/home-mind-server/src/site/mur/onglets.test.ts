/**
 * « Tout ce qu'a le téléphone » sur le mur (L4) : par la vraie porte du mur (mur-router.ts) et le vrai filtre
 * (mur-branchement.ts `apiDuMur`). Clé retirée : chaque nouvelle adresse refusée ; clé présente : la personne
 * est le propriétaire du mur, avec un rôle de personne ; un autre appareil n'a rien de neuf.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express, { Router, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import path from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { parseRoles, type Identity, type Role } from "../roles.js";
import { DeviceRegistry } from "../devices.js";
import { SessionsMur } from "../mur-session.js";
import { createMurRouter } from "../mur-router.js";
import { siteApiRoutes } from "../router.js";
import { apiDuMur } from "../mur-branchement.js";
import { adapterAuMur, createOngletsMurRouter, moiDuMur, pageDuMur, PAGES_ONGLETS, roleDuProprietaire } from "./onglets.js";

const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], read: ["*"], call: [{ services: ["*"], entities: ["*"] }], pages: ["appareils"] },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", talk: true, read: ["light.*"], call: [{ services: ["light.turn_on"], entities: ["light.*"] }] },
    { name: "mur-verrouille", device: true },
    { name: "telephone", device: true, phone: "tout", admin: true, talk: true },
    { name: "autoradio", device: true, vehicle: true, talk: true },
  ],
});
const DOSSIER = path.resolve(import.meta.dirname, "../../../public/site");
const cle_ = () => generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "der", type: "spki" }).toString("base64");

type Vu = { user?: string; device?: boolean; wall?: boolean; pages?: string[]; admin?: boolean };

describe("le mur a tout ce qu'a le propriétaire, clé présente seulement", () => {
  let server: Server, origin = "";
  let cle: string | undefined = "on";
  let proprio: string | undefined = "proprietaire";
  const registry = new DeviceRegistry({ isDeviceRole: (r) => ROLES.some((x) => x.name === r && x.device) });
  const sessions = new SessionsMur();
  let cookie = "", cookieSansProprio = "", idMur = "";
  const autres: string[] = [];
  const vus: Vu[] = [];
  const journal: string[] = [];

  beforeAll(async () => {
    const a = registry.claim(registry.createCode("mur", "Mur").code, cle_(), "192.0.2.1");
    if (!a.ok) throw new Error("claim");
    registry.confirm(a.deviceId, "proprietaire");
    idMur = a.deviceId;
    cookie = sessions.ouvrir(sessions.lien(a.deviceId))!.cookie;
    const b = registry.claim(registry.createCode("mur", "Mur 2").code, cle_(), "192.0.2.2");
    if (!b.ok) throw new Error("claim");
    registry.confirm(b.deviceId, "");
    cookieSansProprio = sessions.ouvrir(sessions.lien(b.deviceId))!.cookie;
    // Un téléphone et un autoradio du même propriétaire : une session du mur à leur nom ne vaut rien.
    for (const role of ["telephone", "autoradio"]) {
      const c = registry.claim(registry.createCode(role, role).code, cle_(), "192.0.2.3");
      if (!c.ok) throw new Error("claim");
      registry.confirm(c.deviceId, "proprietaire");
      autres.push(sessions.ouvrir(sessions.lien(c.deviceId))!.cookie);
    }
    const ha = { states: async () => [], call: async () => undefined };
    // Ce que voient les routes du site montées par le cœur : la personne et son rôle.
    const coeur = (r: Router) => {
      const echo = (req: Request & { who?: Identity; role?: Role }, res: Response) => {
        vus.push({ user: req.who?.user, device: req.role?.device, wall: req.role?.wall, pages: req.role?.pages, admin: req.role?.admin });
        res.json({ ok: true, user: req.who?.user });
      };
      for (const p of ["/fils", "/fils/f1/message", "/memoire", "/rappels", "/couts", "/notes", "/agenda/evenements", "/meteo", "/reglages/coeur", "/reglages/coeur/redemarrer", "/reglages/ha", "/reglages/ha/code", "/reglages/cles/tomtom_key", "/igor/stt", "/igor/tts", "/pieces/agir", "/igor/ask", "/phrase", "/bourse", "/bourse/portefeuille", "/bourse/valeurs", "/bourse/serie", "/bourse/actus"]) {
        r.get(p, echo);
        r.post(p, echo);
        r.put(p, echo);
        r.delete(p, echo);
      }
    };
    const igor = { ask: async () => ({ answer: "" }), transcribe: async () => "bonjour", speak: async () => Buffer.from("x") } as never;
    const moi = siteApiRoutes({ roles: ROLES, trustedProxies: [], ha, devices: registry, coeur, igor, log: () => {} }, "/site/app/mur/api/moi");
    const toile = siteApiRoutes({ roles: ROLES, trustedProxies: [], ha, devices: registry, coeur, log: () => {} }, "/site/app/mur/api");
    const app = express();
    app.use("/site/app/mur", createMurRouter({
      registry, sessions, roles: ROLES, host: "igor.example", log: () => {},
      readState: (id) => (id === "binary_sensor.igor_cle" && cle !== undefined ? { state: cle } : undefined),
      siteApi: apiDuMur(toile, undefined, moiDuMur({
        api: moi,
        proprietaire: () => proprio,
        proprietaireDe: (appareil) => {
          const d = registry.list().find((x) => x.id === appareil && x.state === "active");
          return d?.owner ? { owner: d.owner, name: d.name } : undefined;
        },
        log: (l) => journal.push(l),
      })),
      onglets: createOngletsMurRouter({ dossier: DOSSIER, log: (l) => journal.push(l) }),
      page: path.join(DOSSIER, "mur-toile.html"), cartes: path.join("nulle-part", "igor-wall.js"),
    }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  beforeEach(() => { cle = "on"; proprio = "proprietaire"; vus.length = 0; journal.length = 0; });

  const get = (p: string, c = cookie) => fetch(origin + p, { headers: { cookie: `igor_mur=${c}` }, redirect: "manual" });
  const post = (p: string, c = cookie) => fetch(origin + p, { method: "POST", headers: { cookie: `igor_mur=${c}`, "content-type": "application/json", "x-igor-site": "1" }, body: "{}" });
  const API_MOI = ["/me", "/fils", "/memoire", "/rappels", "/couts", "/notes", "/agenda/evenements", "/meteo", "/reglages/coeur"];

  describe("clé retirée : rien de neuf ne s'ouvre", () => {
    for (const etat of ["off", "unknown", undefined]) {
      it(`clé ${String(etat)} : chaque page, chaque fichier, chaque route du propriétaire refusés (403)`, async () => {
        cle = etat;
        for (const p of PAGES_ONGLETS) expect((await get(`/site/app/mur/onglets/${p}`)).status, p).toBe(403);
        for (const f of ["coeur.js", "fils.js", "mur-onglets.css", "activites.json"]) expect((await get(`/site/app/mur/onglets/${f}`)).status, f).toBe(403);
        for (const p of API_MOI) {
          expect((await get(`/site/app/mur/api/moi${p}`)).status, p).toBe(403);
          expect((await post(`/site/app/mur/api/moi${p}`)).status, p).toBe(403);
        }
        expect(vus).toEqual([]);
      });
    }

    it("le routeur des pages revérifie la clé lui-même (monté sans le verrou de la porte)", async () => {
      const app = express();
      app.use((_req, res, next) => { res.locals.murDevice = "x"; res.locals.murVerrouille = true; next(); });
      app.use("/o", createOngletsMurRouter({ dossier: DOSSIER }));
      app.use("/m", moiDuMur({ api: Router().get("/me", (_q, r) => r.json({ fuite: true })), proprietaire: () => "p", proprietaireDe: () => ({ owner: "p", name: "M" }) }));
      const s = app.listen(0, "127.0.0.1");
      await new Promise((r) => s.once("listening", r));
      const o = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
      expect((await fetch(o + "/o/fils")).status).toBe(403);
      expect((await fetch(o + "/m/me")).status).toBe(403);
      s.close();
    });

    it("la toile garde ses refus : /fils, /memoire… sans /moi répondent toujours 404, clé présente", async () => {
      for (const p of ["/fils", "/memoire", "/notes", "/reglages/coeur", "/igor/ask"]) expect((await get(`/site/app/mur/api${p}`)).status, p).toBe(404);
      expect(vus).toEqual([]);
    });
  });

  describe("clé présente : le propriétaire", () => {
    it("chaque route du propriétaire répond, pour le propriétaire, avec un rôle de personne", async () => {
      for (const p of API_MOI.slice(1)) {
        const r = await get(`/site/app/mur/api/moi${p}`);
        expect(r.status, p).toBe(200);
        expect(((await r.json()) as { user: string }).user).toBe("proprietaire");
      }
      expect(vus.length).toBe(API_MOI.length - 1);
      for (const v of vus) {
        expect(v).toMatchObject({ user: "proprietaire", device: false, admin: false });
        expect(v.wall).toBeUndefined();
        expect(v.pages).toEqual(expect.arrayContaining(["fils", "memoire", "notes", "agenda", "sante", "sport", "appareils"]));
      }
    });

    it("/moi/me nomme le propriétaire ; /me de la toile reste le mur", async () => {
      expect(((await (await get("/site/app/mur/api/moi/me")).json()) as { user: string }).user).toBe("proprietaire");
      expect(((await (await get("/site/app/mur/api/me")).json()) as { user: string }).user).toBe(`mur:${idMur}`);
    });

    it("un geste est journalisé sans contenu", async () => {
      expect((await post("/site/app/mur/api/moi/notes")).status).toBe(200);
      expect(journal.some((l) => l.includes("POST /notes pour le propriétaire"))).toBe(true);
    });

    it("hors de la liste : 404, même encodé ou en casse changée (rien ne retombe sur l'API de la toile)", async () => {
      for (const p of ["/igor/ask", "/phrase", "/devices", "/states", "/service", "/%69gor/ask", "/IGOR/ask", "/inbox", "/musique/reconnues", "/editor/x"]) {
        expect((await get(`/site/app/mur/api/moi${p}`)).status, p).toBe(404);
      }
      expect(vus).toEqual([]);
    });

    it("le portefeuille de la Bourse : lu seulement (GET), jamais écrit d'ici, et rien d'autre de la Bourse", async () => {
      expect((await get("/site/app/mur/api/moi/bourse/portefeuille")).status).toBe(200);
      vus.length = 0;
      for (const m of ["PUT", "POST", "DELETE", "PATCH"]) expect((await appel(m, "/bourse/portefeuille")).status, m).toBe(405);
      for (const p of ["/bourse", "/bourse/serie", "/bourse/valeurs", "/bourse/portefeuille/x", "/bourse/actus"]) expect((await get(`/site/app/mur/api/moi${p}`)).status, p).toBe(404);
      expect((await appel("PUT", "/bourse/valeurs")).status).toBe(404);
      cle = "off";
      expect((await get("/site/app/mur/api/moi/bourse/portefeuille")).status).toBe(403);
      expect(vus).toEqual([]);
    });

    const SENSIBLES = ["/reglages/coeur", "/reglages/cles/tomtom_key", "/memoire", "/couts", "/fils", "/igor/stt", "/igor/tts", "/pieces/agir", "/bourse/portefeuille", "/BOURSE/portefeuille"];
    const aucun = ["PUT", "DELETE", "POST", "GET"] as const;
    const appel = (m: string, p: string, c = cookie) => fetch(origin + "/site/app/mur/api/moi" + p, { method: m, headers: { cookie: `igor_mur=${c}`, "content-type": "application/json", "x-igor-site": "1" }, ...(m === "GET" || m === "DELETE" ? {} : { body: "{}" }) });

    it("mur d'une autre personne que le propriétaire d'Igor : Réglages, Mémoire, Coûts et Fils refusés (403), le reste répond", async () => {
      proprio = "quelquun-d-autre";
      for (const p of SENSIBLES) for (const m of aucun) expect((await appel(m, p)).status, `${m} ${p}`).toBe(403);
      expect(vus).toEqual([]);
      expect((await get("/site/app/mur/api/moi/notes")).status).toBe(200);
    });

    it("propriétaire d'Igor non réglé : les mêmes chemins refusés (403)", async () => {
      proprio = undefined;
      for (const p of SENSIBLES) for (const m of aucun) expect((await appel(m, p)).status, `${m} ${p}`).toBe(403);
      expect(vus).toEqual([]);
      expect((await get("/site/app/mur/api/moi/notes")).status).toBe(200);
    });

    it("le propriétaire d'Igor, lui, y accède ; la page « appareils » ne vient qu'avec ce droit", async () => {
      for (const p of ["/reglages/coeur", "/memoire", "/couts", "/fils"]) expect((await get(`/site/app/mur/api/moi${p}`)).status, p).toBe(200);
      expect(vus.every((v) => v.pages?.includes("appareils"))).toBe(true);
      vus.length = 0;
      proprio = "x";
      expect((await get("/site/app/mur/api/moi/notes")).status).toBe(200);
      expect(vus[0]?.pages).not.toContain("appareils");
    });

    it("la dictée, la voix et les boutons ⚡ des Fils : clé retirée 403, autre propriétaire 403, propriétaire d'Igor 200 ; /igor/ask reste 404", async () => {
      const audio = (p: string, c = cookie) => fetch(origin + "/site/app/mur/api/moi" + p, { method: "POST", headers: { cookie: `igor_mur=${c}`, "content-type": p.endsWith("stt") ? "audio/webm" : "application/json", "x-igor-site": "1" }, body: p.endsWith("stt") ? Buffer.from("abc") : JSON.stringify({ text: "x" }) });
      for (const p of ["/igor/stt", "/igor/tts"]) expect((await audio(p)).status, p).toBe(200);
      expect((await appel("POST", "/pieces/agir")).status).toBe(200);
      expect((await appel("POST", "/igor/ask")).status).toBe(404);
      expect((await appel("POST", "/igor/%61sk")).status).toBe(404);
      cle = "off";
      for (const p of ["/igor/stt", "/igor/tts", "/pieces/agir"]) expect((await audio(p)).status, p).toBe(403);
      cle = "on";
      proprio = "autre";
      for (const p of ["/igor/stt", "/igor/tts", "/pieces/agir"]) expect((await audio(p)).status, p).toBe(403);
    });

    it("les Fils du mur sont ceux du propriétaire : liste, lecture et envoi passent par son identité, jamais celle de l'appareil", async () => {
      for (const [m, p] of [["GET", "/fils"], ["GET", "/fils/f1/message"], ["POST", "/fils/f1/message"]] as const) {
        const r = await appel(m, p);
        expect(r.status, `${m} ${p}`).toBe(200);
        expect(((await r.json()) as { user: string }).user, p).toBe("proprietaire");
      }
      expect(vus.map((v) => v.user)).toEqual(["proprietaire", "proprietaire", "proprietaire"]);
      expect(vus.some((v) => String(v.user).startsWith("mur:"))).toBe(false);
    });

    it("l'appairage de Home Assistant et le redémarrage du cœur : refusés (403) au mur, même pour le propriétaire", async () => {
      for (const [m, p] of [["POST", "/reglages/ha/code"], ["DELETE", "/reglages/ha"], ["GET", "/reglages/ha"], ["POST", "/reglages/coeur/redemarrer"], ["POST", "/reglages/coeur/redemarrer/"], ["POST", "/reglages/%68a/code"]] as const) {
        expect((await appel(m, p)).status, `${m} ${p}`).toBe(403);
      }
      expect(vus).toEqual([]);
      expect(journal.some((l) => l.includes("refusé"))).toBe(true);
    });

    it("un mur sans propriétaire : 403", async () => {
      expect((await get("/site/app/mur/api/moi/notes", cookieSansProprio)).status).toBe(403);
      expect(vus).toEqual([]);
    });

    it("sans cookie ou avec un faux : refusé (401), même clé présente", async () => {
      expect((await fetch(origin + "/site/app/mur/api/moi/notes")).status).toBe(401);
      expect((await get("/site/app/mur/api/moi/notes", "faux")).status).toBe(401);
      expect((await get("/site/app/mur/onglets/fils", "faux")).status).not.toBe(200);
    });

    it("un autre appareil (téléphone, autoradio) : rien de neuf par la porte du mur", async () => {
      for (const c of autres) {
        expect((await get("/site/app/mur/api/moi/notes", c)).status).toBe(401);
        expect((await get("/site/app/mur/onglets/fils", c)).status).not.toBe(200);
      }
      expect(vus).toEqual([]);
    });

    it("les pages : servies adaptées au mur, feuille du portrait en dernier", async () => {
      for (const p of PAGES_ONGLETS) {
        const r = await get(`/site/app/mur/onglets/${p}`);
        expect(r.status, p).toBe(200);
        expect(r.headers.get("content-type")).toMatch(/text\/html/);
        const html = await r.text();
        expect(html, p).not.toMatch(/["'`]\/site\/api/);
        expect(html).not.toMatch(/["'`]\/site\/(coeur|fils|memoire|notes|agenda)[."'`]/);
        expect(html).toContain('<link rel="stylesheet" href="/site/app/mur/onglets/mur-onglets.css">');
      }
      expect((await get("/site/app/mur/onglets/sport")).headers.get("content-security-policy")).toMatch(/api\.mapbox\.com|mapbox/);
    });

    it("la toile peut montrer ces pages dans une fenêtre (frame-src 'self'), rien d'autre", async () => {
      const csp = (await get("/site/app/mur/")).headers.get("content-security-policy") ?? "";
      expect(csp).toContain("frame-src 'self'");
      expect(csp).toContain("frame-ancestors 'self'");
    });

    it("les fichiers : la liste fermée seulement, réécrits ; tout le reste 404", async () => {
      const js = await get("/site/app/mur/onglets/coeur.js");
      expect(js.status).toBe(200);
      const t = await js.text();
      expect(t).toContain("/site/app/mur/api/moi");
      expect(t).not.toMatch(/["'`]\/site\/api/);
      expect((await get("/site/app/mur/onglets/mur-onglets.css")).status).toBe(200);
      for (const f of ["index", "appareils.html", "editeur.js", "mur-toile.html", "site-hass.js", "..%2Fdevices.json", "%2e%2e%2fdevices.json", "fils.html", "FILS", "coeur.js.map"]) {
        expect((await get(`/site/app/mur/onglets/${f}`)).status, f).toBe(404);
      }
    });
  });
});

describe("les adresses réécrites pour le mur", () => {
  it("l'API, la carte, les cartes, les polices, les pages et fichiers connus", () => {
    expect(adapterAuMur('fetch("/site/api/fils")')).toBe('fetch("/site/app/mur/api/moi/fils")');
    expect(adapterAuMur('const API = "/site/api";')).toBe('const API = "/site/app/mur/api/moi";');
    expect(adapterAuMur('"/site/geo/mapbox"')).toBe('"/site/app/mur/api/geo/mapbox"');
    expect(adapterAuMur('src="/site/nives_static/igor-wall.js"')).toBe('src="/site/app/mur/cartes.js"');
    expect(adapterAuMur('href="/site/notes#abc"')).toBe('href="/site/app/mur/onglets/notes#abc"');
    expect(adapterAuMur('href="/site/fils?fil=1"')).toBe('href="/site/app/mur/onglets/fils?fil=1"');
    expect(adapterAuMur('href="/site/coeur.css"')).toBe('href="/site/app/mur/onglets/coeur.css"');
  });
  it("le reste ne bouge pas, et rien n'est réécrit deux fois", () => {
    for (const s of ['"/site/"', '"/site/editeur.html?tableau="', '"/site/appareils.html"', '"/site/apiculture"', '"/site/app/mur/api"', '"/site/pont"']) expect(adapterAuMur(s)).toBe(s);
    const une = adapterAuMur('"/site/api/x" "/site/fils"');
    expect(adapterAuMur(une)).toBe(une);
  });
  it("la page porte la feuille du mur avant </head>", () => {
    expect(pageDuMur("<html><head><title>x</title></head><body></body></html>")).toMatch(/mur-onglets\.css">\n<\/head>/);
  });
  it("le mode mur : la classe « mur » sur <html> (une seule fois) et la feuille du mur, sans toucher aux pages du site", () => {
    const h = pageDuMur('<!doctype html><html lang="fr"><head></head><body></body></html>');
    expect(h).toContain('<html class="mur" data-mur="1" lang="fr">');
    expect(h.match(/class="mur"/g)).toHaveLength(1);
    expect(h).toContain('href="/site/app/mur/onglets/mur-onglets.css"');
    // La feuille ne s'applique qu'avec la classe : rien hors de html.mur.
    const css = readFileSync(new URL("../../../public/site/mur-onglets.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const regles = css.split("}").map((r) => r.split("{")[0]!.trim()).filter(Boolean);
    expect(regles.every((r) => r.split(",").every((s) => s.trim().startsWith("html.mur")))).toBe(true);
    // Les pages du site hors du mur n'ont ni la classe ni la feuille.
    expect(readFileSync(new URL("../../../public/site/rappels.html", import.meta.url), "utf8")).not.toMatch(/class="mur"|mur-onglets/);
  });
  it("le rôle de personne : rien d'un appareil", () => {
    const r = roleDuProprietaire(ROLES.find((x) => x.name === "mur")!);
    expect(r).toMatchObject({ device: false, admin: false, phone: "none", vehicle: false, disarm: false, notify: false, sendPosition: false, talk: true });
    expect(r.wall).toBeUndefined();
    expect(r.key_locked).toBeUndefined();
    expect(r.read).toEqual(["light.*"]);
  });
});
