/**
 * `GET /site/app/moment` (contrat § 4.3) : même droit que la météo, le paquet de la personne.
 */
import { afterEach, describe, expect, it } from "vitest";
import express, { raw, Router, type NextFunction, type Request, type Response } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseRoles } from "../roles.js";
import { banc, type Banc } from "../coeur-test-kit.js";
import { mountMoment } from "./route.js";
import type { Paquet } from "./moteur.js";

const VIDE: Paquet = { v: 2, a: 5, liste: [], meteo: null, cases: [] };
const TEL = "aaaaaaaaaaaaaaaaaaaaaaaa", AUTORADIO = "cccccccccccccccccccccccc", SANS_PROPRIO = "eeeeeeeeeeeeeeeeeeeeeeee";

describe("GET /site/app/moment", () => {
  let b: Banc | undefined;
  afterEach(() => { b?.close(); b = undefined; });

  it("le paquet du propriétaire de l'appareil ; refus aux autres rôles ; rien au navigateur", async () => {
    const demandes: string[] = [];
    b = await banc((router, porte) => mountMoment(router, {
      moments: () => ({ pour: async (p: string) => { demandes.push(p); return VIDE; }, recevoirResume: () => {} }),
      proprietaire: () => "camille", log: () => {},
    }, porte));
    const r = await b.app("GET", "/moment", TEL);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(VIDE);
    expect(demandes).toEqual(["camille"]);
    expect((await b.app("GET", "/moment", AUTORADIO)).status).toBe(403);
    expect((await b.app("GET", "/moment", SANS_PROPRIO)).status).toBe(403);
    expect((await b.site("GET", "/moment", "camille", "admins")).status).toBe(404);
  });

  it("sans moteur → 503 ; quota → 429", async () => {
    b = await banc((router, porte) => mountMoment(router, { moments: () => undefined, proprietaire: () => "camille", log: () => {}, parMinute: 1 }, porte));
    const r = await b.app("GET", "/moment", TEL);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, error: "non réglé" });
    expect((await b.app("GET", "/moment", TEL)).status).toBe(429);
  });
});

describe("GET /site/app/moment : le même critère que l'envoi de l'événement", () => {
  it("un appareil qui parle à Igor mais n'est pas un téléphone d'Igor (`phone` autre que « tout ») → 403, sans calcul", async () => {
    const roles = parseRoles({ roles: [
      { name: "telephone", device: true, admin: true, phone: "tout" },
      { name: "assistant", device: true, talk: true },
      { name: "telecommande", device: true, admin: true, phone: "telecommande" },
    ] });
    const appareils: Record<string, { id: string; name: string; role: string; owner?: string }> = {
      t: { id: "t", name: "T", role: "telephone", owner: "camille" },
      a: { id: "a", name: "A", role: "assistant", owner: "camille" },
      r: { id: "r", name: "R", role: "telecommande", owner: "camille" },
    };
    const demandes: string[] = [];
    const app = express();
    const appli = Router();
    appli.use(raw({ type: () => true }));
    appli.use((req: Request, _res: Response, next: NextFunction) => {
      const d = appareils[String(req.headers["x-test-device"])];
      if (d) Object.assign(req, { device: d, role: roles.find((x) => x.name === d.role) });
      next();
    });
    mountMoment(appli, { moments: () => ({ pour: async (p: string) => { demandes.push(p); return VIDE; }, recevoirResume: () => {} }), proprietaire: () => "camille", log: () => {} }, "app");
    app.use("/site/app", appli);
    const server: Server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const get = (d: string) => fetch(`${base}/site/app/moment`, { headers: { "x-test-device": d } });
      expect((await get("t")).status).toBe(200);
      expect((await get("a")).status).toBe(403);
      expect((await get("r")).status).toBe(403);
      expect(demandes).toEqual(["camille"]);
    } finally {
      server.close();
    }
  });
});

describe("POST /site/app/resume", () => {
  let b: Banc | undefined;
  afterEach(() => { b?.close(); b = undefined; });
  const BON = { v: 1, batterie: 42, enCharge: false, casque: true, agendaPose: false, messages: [{ app: "Messagerie", de: "Léa", n: 3 }], position: { lat: 45.123, lon: 5.987 } };

  it("téléphone `phone: \"tout\"` avec propriétaire seulement ; zod strict ; 12 par minute ; rien au journal que « résumé reçu »", async () => {
    const recus: Array<[string, unknown]> = [];
    const lignes: string[] = [];
    b = await banc((router, porte) => mountMoment(router, {
      moments: () => ({ pour: async () => VIDE, recevoirResume: (d, r) => { recus.push([d.id, r]); } }),
      proprietaire: () => "camille", log: (l) => lignes.push(l),
    }, porte));
    const r = await b.app("POST", "/resume", TEL, BON);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(recus).toEqual([[TEL, { ...BON, position: { lat: 45.12, lon: 5.99 } }]]);
    expect((await b.app("POST", "/resume", AUTORADIO, BON)).status).toBe(403);
    expect((await b.app("POST", "/resume", SANS_PROPRIO, BON)).status).toBe(403);
    expect((await b.app("POST", "/resume", TEL, { ...BON, texte: "x" })).status).toBe(400);
    expect((await b.app("POST", "/resume", TEL, { ...BON, batterie: 120 })).status).toBe(400);
    expect((await b.site("POST", "/resume", "camille", "admins", BON)).status).toBe(404);
    for (let i = 0; i < 9; i++) expect((await b.app("POST", "/resume", TEL, BON)).status).toBe(200);
    expect((await b.app("POST", "/resume", TEL, BON)).status).toBe(429);
    expect(recus).toHaveLength(10);
    expect(lignes.join("\n")).not.toMatch(/Léa|Messagerie|42|45\.1|camille/);
  });
});
