/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Le téléphone du propriétaire piloté depuis le mur : clé posée seulement, toujours le téléphone du propriétaire du
 * mur, haut-parleur pour appeler et répondre, gestes avec `X-Igor-Site`, quotas, journal sans numéro ni texte.
 * Tout est inventé.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createTelephoneMurRouter, GESTES_PAR_MINUTE } from "./telephone-routes.js";
import type { Role } from "../roles.js";
import type { Device } from "../devices.js";
import type { AppelTelephone, PhoneAnswer } from "../phone-bridge.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true });
const MUR_ID = "m".repeat(24), MUR_INVITE = "n".repeat(24), TEL = "a".repeat(24), TEL_INVITE = "b".repeat(24);
const dev = (id: string, owner?: string): Device => ({ id, name: "Appareil", role: "mur", publicKey: "", fingerprint: "", state: "active", createdAt: 0, ...(owner ? { owner } : {}) });
const MSG = "7d0e8c1a-1b2c-4d3e-8f90-123456789abc";

let server: Server;
let url: string;
let cle: string;
let murCourant: string;
let roleCourant: Role;
let demandes: { id: string; nom: string; args: Record<string, unknown> }[];
let reponse: PhoneAnswer;
let appel: AppelTelephone | undefined;
let journal: string[];
let horloge: number;

beforeEach(async () => {
  cle = "on"; murCourant = MUR_ID; roleCourant = MUR; demandes = []; reponse = { ok: true, resultat: {} }; appel = undefined; journal = []; horloge = 2_000_000_000_000;
  const devices = [dev(MUR_ID, "proprietaire"), dev(MUR_INVITE, "invite"), dev("o".repeat(24))];
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    res.locals.murDevice = murCourant;
    next();
  });
  app.use(createTelephoneMurRouter({
    telephone: {
      phoneOf: (owner) => (owner === "proprietaire" ? { id: TEL, name: "Tel" } : owner === "invite" ? { id: TEL_INVITE, name: "Tel" } : undefined),
      capacites: () => ["appels", "contacts", "notifications"],
      joignable: (id) => id === TEL,
      appelDe: () => appel,
      ask: async (id, nom, args) => { demandes.push({ id, nom, args }); return reponse; },
    },
    appel: { pourMur: (id) => ({ attend: id === TEL, muet: false }) },
    devices: { list: () => devices },
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    now: () => horloge,
    log: (l) => journal.push(l),
  }));
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => server.close());

const get = async (p: string) => { const r = await fetch(url + p); return { statut: r.status, j: await r.json().catch(() => null) as any }; };
const post = async (p: string, corps: unknown = {}, site = true) => {
  const r = await fetch(url + p, { method: "POST", headers: { "content-type": "application/json", ...(site ? { "x-igor-site": "1" } : {}) }, body: JSON.stringify(corps) });
  return { statut: r.status, j: await r.json().catch(() => null) as any };
};

describe("l'état du téléphone au mur", () => {
  it("rend l'appel du téléphone du propriétaire, ses capacités et ce que fait Igor", async () => {
    appel = { etat: "sonne", nom: "Personne d'essai", numero: "06 00 00 00 00", depuis: horloge - 3000 };
    const { statut, j } = await get("/telephone");
    expect(statut).toBe(200);
    expect(j.telephone).toEqual({
      joignable: true,
      capacites: { appels: true, contacts: true, journal: false, messages: true },
      appel: { etat: "sonne", nom: "Personne d'essai", numero: "06 00 00 00 00", depuis: horloge - 3000 },
      igor: { attend: true, muet: false },
    });
  });

  it("sans appel : « aucun » ; sans propriétaire : null", async () => {
    expect((await get("/telephone")).j.telephone.appel).toEqual({ etat: "aucun" });
    murCourant = "o".repeat(24);
    expect((await get("/telephone")).j).toEqual({ telephone: null });
  });

  it("clé retirée, verrouillé ou pas un mur : 403, rien", async () => {
    cle = "off";
    expect((await get("/telephone")).statut).toBe(403);
    expect((await post("/telephone/appeler", { numero: "0600000000" })).statut).toBe(403);
    cle = "on";
    roleCourant = role({});
    expect((await get("/telephone")).statut).toBe(403);
    expect(demandes).toEqual([]);
  });
});

describe("les gestes", () => {
  it("appeler et répondre partent en haut-parleur, au téléphone du propriétaire du mur", async () => {
    expect((await post("/telephone/appeler", { numero: "06 00 00 00 00" })).j).toEqual({ ok: true });
    expect((await post("/telephone/repondre")).statut).toBe(200);
    expect((await post("/telephone/raccrocher")).statut).toBe(200);
    expect(demandes).toEqual([
      { id: TEL, nom: "appeler", args: { numero: "06 00 00 00 00", hautParleur: true } },
      { id: TEL, nom: "appel_repondre", args: { hautParleur: true } },
      { id: TEL, nom: "appel_raccrocher", args: {} },
    ]);
  });

  it("le mur d'un autre propriétaire pilote SON téléphone, jamais celui du propriétaire", async () => {
    murCourant = MUR_INVITE;
    await post("/telephone/raccrocher");
    expect(demandes.map((x) => x.id)).toEqual([TEL_INVITE]);
  });

  it("sans téléphone : 409", async () => {
    murCourant = "o".repeat(24);
    expect((await post("/telephone/raccrocher")).statut).toBe(409);
  });

  it("sans X-Igor-Site, clé inconnue ou corps faux : 400, rien n'est envoyé", async () => {
    expect((await post("/telephone/appeler", { numero: "0600000000" }, false)).statut).toBe(400);
    expect((await post("/telephone/appeler", { numero: "0600000000", hautParleur: false })).statut).toBe(400);
    expect((await post("/telephone/repondre", { hautParleur: false })).statut).toBe(400);
    expect((await post("/telephone/message/lu", { id: "pas-un-uuid" })).statut).toBe(400);
    expect(demandes).toEqual([]);
  });

  it("une erreur du téléphone : 502 avec son mot ; « invalide » : 400", async () => {
    reponse = { ok: false, erreur: "hors_ligne" };
    expect(await post("/telephone/raccrocher")).toEqual({ statut: 502, j: { ok: false, erreur: "hors_ligne" } });
    reponse = { ok: false, erreur: "invalide" };
    expect((await post("/telephone/appeler", { numero: "*#06#" })).statut).toBe(400);
  });

  it("contacts, journal, répondre à un message, le marquer lu", async () => {
    reponse = { ok: true, resultat: { contacts: [{ nom: "Personne d'essai", numeros: [{ numero: "0600000000", type: "mobile" }] }] } };
    expect((await get("/telephone/contacts?q=Pers")).j.contacts).toHaveLength(1);
    reponse = { ok: true, resultat: { appels: [] } };
    expect((await get("/telephone/journal")).j).toEqual({ ok: true, appels: [] });
    reponse = { ok: true, resultat: {} };
    await post("/telephone/message/repondre", { id: MSG, texte: "J'arrive" });
    await post("/telephone/message/lu", { id: MSG });
    expect(demandes.map((x) => [x.nom, x.args])).toEqual([
      ["contacts_chercher", { requete: "Pers" }],
      ["appels_journal", { limite: 20 }],
      ["message_repondre", { id: MSG, texte: "J'arrive" }],
      ["message_lu", { id: MSG }],
    ]);
    expect((await get("/telephone/contacts")).statut).toBe(400);
    expect((await get("/telephone/contacts?q=" + "x".repeat(61))).statut).toBe(400);
  });

  it("le journal ne dit ni numéro, ni nom, ni texte", async () => {
    await post("/telephone/appeler", { numero: "06 00 00 00 00" });
    await post("/telephone/message/repondre", { id: MSG, texte: "Un secret" });
    await get("/telephone/contacts?q=Personne");
    const tout = journal.join("\n");
    expect(tout).toContain("appeler → ok");
    expect(tout).not.toMatch(/06 00|Un secret|Personne|7d0e8c1a/);
  });

  it("quota des gestes par minute", async () => {
    for (let i = 0; i < GESTES_PAR_MINUTE; i++) expect((await post("/telephone/raccrocher")).statut).toBe(200);
    expect((await post("/telephone/raccrocher")).statut).toBe(429);
    horloge += 60_000;
    expect((await post("/telephone/raccrocher")).statut).toBe(200);
  });
});
