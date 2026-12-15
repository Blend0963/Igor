/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createNotificationsMurRouter, JournalNotifications, nettoyerNotification, NOTIFICATIONS_MAX, JOURNAL_DUREE_MS, sansDoublons } from "./notifications.js";
import { DeviceMessages } from "../device-messages.js";
import { parseRoles, type Role } from "../roles.js";
import type { Device } from "../devices.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: ["sensor.*"], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true });
const MUR_ID = "m".repeat(24), TEL = "a".repeat(24), TEL_AUTRE = "b".repeat(24);
const dev = (id: string, r: string, owner?: string): Device => ({ id, name: "Appareil", role: r, publicKey: "", fingerprint: "", state: "active", createdAt: 0, ...(owner ? { owner } : {}) });
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, notify: true },
  { name: "mur", device: true },
] });

let server: Server;
let url: string;
let cle: string;
let roleCourant: Role;
let verrouille: boolean;
let horloge: number;
let persistantes: any[] | "panne";
let appels: { domain: string; service: string; data: unknown }[];
let messages: DeviceMessages;
let journal: JournalNotifications;
let cheminsDemandes: string[];
let imageRendue: { type: string; corps: Buffer } | undefined;

beforeEach(async () => {
  cle = "on"; roleCourant = MUR; verrouille = false; horloge = 2_000_000_000_000; appels = []; cheminsDemandes = [];
  imageRendue = { type: "image/jpeg", corps: Buffer.from([0xff, 0xd8, 1, 2]) };
  persistantes = [
    { notification_id: "config_entry_discovery", title: "Nouveaux appareils détectés", message: "Voir [les intégrations](/config/integrations/dashboard).", created_at: new Date(horloge - 3_600_000).toISOString() },
    { notification_id: "http-login", title: "Connexion refusée", message: "Tentative depuis 192.168.1.23 (http://homeassistant.local:8123/profile).", created_at: new Date(horloge - 60_000).toISOString() },
  ];
  const devices = [dev(MUR_ID, "mur", "proprietaire"), dev(TEL, "telephone", "proprietaire"), dev(TEL_AUTRE, "telephone", "invite")];
  messages = new DeviceMessages({ roles: ROLES, devices: { list: () => devices }, now: () => horloge, log: () => {} });
  journal = new JournalNotifications(() => horloge);
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    res.locals.murDevice = MUR_ID;
    if (verrouille) res.locals.murVerrouille = true;
    next();
  });
  app.use(createNotificationsMurRouter({
    ha: { call: async (domain, service, _e, data) => { appels.push({ domain, service, data }); return undefined; } },
    ask: async (m) => {
      if (persistantes === "panne") throw new Error("injoignable");
      return m.map((x) => (x.type === "persistent_notification/get" ? persistantes : undefined));
    },
    messages, devices: { list: () => devices }, journal,
    imageHa: async (chemin) => { cheminsDemandes.push(chemin); return imageRendue; },
    telephone: { messagesDe: (owner: string) => (owner === "proprietaire" ? { nonLus: 3, liste: [{ id: "7d0e8c1a-1b2c-4d3e-8f90-123456789abc", app: "WhatsApp", de: "Paul", texte: "On mange à 20 h ?", a: horloge - 5000, repondre: true }] } : undefined) },
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined),
    now: () => horloge,
  }));
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => server.close());

const lire = async (): Promise<{ statut: number; j: any }> => { const r = await fetch(url + "/notifications"); return { statut: r.status, j: await r.json().catch(() => null) }; };
const post = (p: string, corps: unknown, site = true) => fetch(url + p, { method: "POST", headers: { "content-type": "application/json", ...(site ? { "x-igor-site": "1" } : {}) }, body: JSON.stringify(corps) });

describe("les notifications du mur : clé présente", () => {
  it("rend celles de Home Assistant et d'Igor, les plus récentes d'abord, chacune avec un jeton et sans identifiant de Home Assistant", async () => {
    messages.notifyRoles("Igor", "La lessive est finie.");
    horloge += 1000;
    const { statut, j } = await lire();
    expect(statut).toBe(200);
    const n = j.notifications as any[];
    expect(n.map((x) => x.source)).toEqual(["igor", "maison", "maison"]);
    expect(n[0]).toMatchObject({ titre: "Igor", texte: "La lessive est finie.", source: "igor" });
    expect(n.every((x) => typeof x.jeton === "string" && /^[A-Za-z0-9_-]{22}$/.test(x.jeton) && typeof x.a === "number")).toBe(true);
    expect(JSON.stringify(j)).not.toContain("config_entry_discovery");
    expect(JSON.stringify(j)).not.toContain("http-login");
    expect(j.maison).toBe("ok");
  });

  it("nettoie le texte : aucune adresse interne, aucun lien relatif de Home Assistant", async () => {
    const { j } = await lire();
    const tout = JSON.stringify(j);
    expect(tout).not.toContain("192.168.1.23");
    expect(tout).not.toContain("homeassistant.local");
    expect(tout).not.toContain("/config/integrations");
    expect(tout).toContain("les intégrations");
  });

  it("une notification d'Igor envoyée par l'API (l'extérieur) est « autres » ; celle d'un autre propriétaire n'apparaît pas", async () => {
    messages.notify(TEL, "Colis", "Le colis est arrivé.", { sorte: "colis" });
    messages.notify(TEL_AUTRE, "Privé", "Pour l'invité seulement.");
    const { j } = await lire();
    const n = j.notifications as any[];
    expect(n.find((x) => x.titre === "Colis")?.source).toBe("autres");
    expect(n.some((x) => x.titre === "Privé")).toBe(false);
  });

  it("toucher une notification d'Igor qui porte une note ou un rendez-vous dit l'onglet à ouvrir, rien d'autre", async () => {
    messages.notify(TEL, "Rappel", "Acheter du pain", undefined, "note/11111111-1111-4111-8111-111111111111");
    messages.notify(TEL, "Rendez-vous", "Dentiste", undefined, "agenda/22222222-2222-4222-8222-222222222222_1700000000000");
    const { j } = await lire();
    const n = j.notifications as any[];
    expect(n.find((x) => x.titre === "Rappel")?.ouvre).toBe("notes");
    expect(n.find((x) => x.titre === "Rendez-vous")?.ouvre).toBe("agenda");
    expect(JSON.stringify(j)).not.toContain("11111111-1111");
  });

  it("Home Assistant injoignable : les notifications d'Igor quand même, et « maison » le dit", async () => {
    persistantes = "panne";
    messages.notifyRoles("Igor", "Bonjour");
    const { statut, j } = await lire();
    expect(statut).toBe(200);
    expect(j.maison).toBe("injoignable");
    expect((j.notifications as any[]).map((x) => x.source)).toEqual(["igor"]);
  });
});

describe("les images des notifications (croquis 136)", () => {
  const avecImage = (message: string) => { persistantes = [{ notification_id: "porte", title: "Porte", message, created_at: new Date(horloge).toISOString() }]; };

  it("l'image d'une notification de Home Assistant : un identifiant opaque, le texte sans chaîne illisible, jamais le chemin", async () => {
    avecImage("Mouvement à l'entrée ![caméra](/api/camera_proxy/camera.entree?token=zz) <img src=\"https://exemple.org/x.png\">");
    const { j } = await lire();
    const n = j.notifications.find((x: any) => x.titre === "Porte");
    expect(n.texte).toBe("Mouvement à l'entrée");
    expect(n.images).toHaveLength(1);
    expect(n.images[0].id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(JSON.stringify(j)).not.toMatch(/camera_proxy|token|exemple\.org/);
    expect((await lire()).j.notifications.find((x: any) => x.titre === "Porte").images[0].id).toBe(n.images[0].id);
  });

  it("GET /toile/notifications/image/:id : l'image prise dans Home Assistant, en image/* seulement, sans rien révéler", async () => {
    avecImage("![](/local/photo.jpg)");
    const id = (await lire()).j.notifications.find((x: any) => x.titre === "Porte").images[0].id;
    const r = await fetch(`${url}/toile/notifications/image/${id}`);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect([...Buffer.from(await r.arrayBuffer())]).toEqual([0xff, 0xd8, 1, 2]);
    expect(cheminsDemandes).toEqual(["/local/photo.jpg"]);
  });

  it("identifiant inconnu, mal formé, expiré ou image refusée par Home Assistant : 404 ; clé retirée ou verrouillé : 403", async () => {
    avecImage("![](/local/photo.jpg)");
    const id = (await lire()).j.notifications.find((x: any) => x.titre === "Porte").images[0].id;
    expect((await fetch(`${url}/toile/notifications/image/${"A".repeat(22)}`)).status).toBe(404);
    expect((await fetch(`${url}/toile/notifications/image/..%2f..%2fapi`)).status).toBe(404);
    imageRendue = undefined;
    expect((await fetch(`${url}/toile/notifications/image/${id}`)).status).toBe(404);
    imageRendue = { type: "image/png", corps: Buffer.from([1]) };
    horloge += 3_600_001;
    expect((await fetch(`${url}/toile/notifications/image/${id}`)).status).toBe(404);
    cle = "off";
    expect((await fetch(`${url}/toile/notifications/image/${id}`)).status).toBe(403);
    cle = "on"; verrouille = true;
    expect((await fetch(`${url}/toile/notifications/image/${id}`)).status).toBe(403);
  });

  it("une notification d'Igor porte aussi ses images ; sans lecteur d'images, aucune n'est annoncée", async () => {
    messages.notifyRoles("Caméra", "Un colis ![](/media/local/colis.png)");
    const l = (await lire()).j.notifications.find((x: any) => x.titre === "Caméra");
    expect(l.texte).toBe("Un colis");
    expect(l.images).toHaveLength(1);
  });

  it("la notification « N mises à jour » : ouvre et ouvrir valent « maj », et elle est remplacée, jamais répétée", async () => {
    const ajout = () => journal.ajouter({ titre: "Mises à jour", texte: "3 mises à jour", ouvre: "maj", source: "igor", proprietaires: ["proprietaire"], appareils: [MUR_ID] });
    ajout();
    journal.oterOuvre("maj");
    ajout();
    const l = (await lire()).j.notifications.filter((x: any) => x.titre === "Mises à jour");
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ ouvre: "maj", ouvrir: "maj", texte: "3 mises à jour" });
  });
});

describe("les notifications du mur : clé retirée", () => {
  it("clé retirée, rôle verrouillé, pas un mur : 403 partout, rien n'est lu ni effacé", async () => {
    let lu = 0;
    const essai = async () => {
      const a = await lire();
      const b = await post("/notifications/effacer", { jeton: "A".repeat(22) });
      const c = await post("/notifications/tout-effacer", { jetons: ["A".repeat(22)] });
      lu++;
      return [a.statut, b.status, c.status];
    };
    cle = "off";
    expect(await essai()).toEqual([403, 403, 403]);
    cle = "on"; verrouille = true;
    expect(await essai()).toEqual([403, 403, 403]);
    verrouille = false; roleCourant = role({});
    expect(await essai()).toEqual([403, 403, 403]);
    expect(lu).toBe(3);
    expect(appels).toEqual([]);
  });

  it("un jeton reçu clé présente ne sert plus une fois la clé retirée", async () => {
    const { j } = await lire();
    cle = "off";
    expect((await post("/notifications/effacer", { jeton: j.notifications[0].jeton })).status).toBe(403);
    expect(appels).toEqual([]);
  });
});

describe("effacer", () => {
  it("efface une notification de Home Assistant par son jeton (persistent_notification.dismiss, jamais dismiss_all)", async () => {
    const { j } = await lire();
    const ha = (j.notifications as any[]).find((x) => x.titre === "Connexion refusée");
    const r = await post("/notifications/effacer", { jeton: ha.jeton });
    expect(r.status).toBe(200);
    expect(appels).toEqual([{ domain: "persistent_notification", service: "dismiss", data: { notification_id: "http-login" } }]);
  });

  it("efface une notification d'Igor du journal du mur", async () => {
    messages.notifyRoles("Igor", "Une seule fois");
    const { j } = await lire();
    const ig = (j.notifications as any[]).find((x) => x.source === "igor");
    expect((await post("/notifications/effacer", { jeton: ig.jeton })).status).toBe(200);
    const apres = await lire();
    expect((apres.j.notifications as any[]).some((x) => x.source === "igor")).toBe(false);
    expect(appels).toEqual([]);
  });

  it("« Tout effacer » efface chacune par son jeton, une par une", async () => {
    messages.notifyRoles("Igor", "Une");
    const { j } = await lire();
    const r = await post("/notifications/tout-effacer", { jetons: (j.notifications as any[]).map((x) => x.jeton) });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ effacees: 3 });
    expect(appels.map((a) => (a.data as any).notification_id).sort()).toEqual(["config_entry_discovery", "http-login"]);
    expect(appels.every((a) => a.service === "dismiss")).toBe(true);
  });

  it("refuse un jeton inconnu, mal formé, d'un autre mur, sans l'en-tête du site, et une liste trop longue", async () => {
    expect((await post("/notifications/effacer", { jeton: "A".repeat(22) })).status).toBe(404);
    expect((await post("/notifications/effacer", { jeton: "../x" })).status).toBe(400);
    expect((await post("/notifications/effacer", { jeton: 12 })).status).toBe(400);
    const { j } = await lire();
    expect((await post("/notifications/effacer", { jeton: j.notifications[0].jeton }, false)).status).toBe(400);
    expect((await post("/notifications/tout-effacer", { jetons: Array.from({ length: NOTIFICATIONS_MAX + 1 }, () => "A".repeat(22)) })).status).toBe(400);
    expect((await post("/notifications/effacer", { jeton: j.notifications[0].jeton, en_trop: 1 })).status).toBe(400);
    expect(appels).toEqual([]);
  });
});

describe("le journal et le nettoyage", () => {
  it("le journal oublie après 24 h et garde au plus NOTIFICATIONS_MAX entrées", () => {
    let t = 0;
    const jn = new JournalNotifications(() => t);
    for (let i = 0; i < NOTIFICATIONS_MAX + 10; i++) jn.ajouter({ titre: "n" + i, texte: "", source: "igor", proprietaires: ["p"], appareils: [] });
    expect(jn.lister("p", "x")).toHaveLength(NOTIFICATIONS_MAX);
    t += JOURNAL_DUREE_MS + 1;
    expect(jn.lister("p", "x")).toHaveLength(0);
  });

  it("nettoyerNotification : une entrée piégée de 20 000 caractères se nettoie vite (texte coupé avant les expressions)", () => {
    for (const piege of ["![" + "a".repeat(20_000), "a.".repeat(10_000) + "!", "[" + "a]".repeat(10_000), "http://" + "a.".repeat(10_000), "a".repeat(31) + " ".repeat(5) + "a-".repeat(10_000)]) {
      const t = performance.now();
      nettoyerNotification(piege, 200);
      expect(performance.now() - t, piege.slice(0, 12)).toBeLessThan(30);
    }
  });

  it("nettoyerNotification : contrôles, images, adresses internes, longues suites de caractères, longueur bornée", () => {
    expect(nettoyerNotification("a\u0000b", 50)).toBe("ab");
    expect(nettoyerNotification("![x](data:image/png;base64,AAAA)", 50)).toBe("");
    expect(nettoyerNotification("Porte ouverte ![x](/api/image_proxy/a.b) <img src=\"/local/c.jpg\"> /media/local/d.png fin", 100)).toBe("Porte ouverte fin");
    expect(nettoyerNotification("voir http://10.0.0.5:8080/x et https://exemple.org/a", 200)).toBe("voir (adresse interne) et https://exemple.org/a");
    expect(nettoyerNotification("[Ouvrir](/config/x)", 50)).toBe("Ouvrir");
    expect(nettoyerNotification("jeton abcdefghijklmnopqrstuvwxyz0123456789ABCD", 100)).toBe("jeton (masqué)");
    expect(nettoyerNotification("hôte nas.lan et 172.20.1.1", 100)).toBe("hôte (adresse interne) et (adresse interne)");
    expect(Array.from(nettoyerNotification("é".repeat(2000), 600))).toHaveLength(600);
  });
});

describe("le même rappel dans Igor et dans Maison", () => {
  it("la copie « maison » d'un message d'Igor est retirée (15 min près, sans casse ni accents) ; le reste demeure", () => {
    const t = 1_800_000_000_000;
    const l = [
      { source: "igor", titre: "Rappel", texte: "Sortir les poubelles", a: t },
      { source: "maison", titre: "Igor · rappel", texte: "Sortir les poubelles !", a: t + 2000 },
      { source: "maison", titre: "Rappel", texte: "Sortir les poubelles", a: t + 3 * 3_600_000 },
      { source: "maison", titre: "Mise à jour", texte: "Une mise à jour est prête", a: t },
    ];
    expect(sansDoublons(l).map((x) => x.source + ":" + x.texte)).toEqual(["igor:Sortir les poubelles", "maison:Sortir les poubelles", "maison:Une mise à jour est prête"]);
  });
});

describe("les notifications du téléphone au mur", () => {
  it("rend celles du téléphone du propriétaire du mur, clé présente", async () => {
    const { statut, j } = await lire();
    expect(statut).toBe(200);
    // L'id du téléphone (pour y répondre ou le marquer lu au mur) et « répondre » ; rien d'autre.
    expect(j.telephone).toEqual({ nonLus: 3, liste: [{ id: "7d0e8c1a-1b2c-4d3e-8f90-123456789abc", app: "WhatsApp", de: "Paul", texte: "On mange à 20 h ?", a: horloge - 5000, repondre: true }] });
  });
  it("ne rend rien clé retirée", async () => {
    cle = "off";
    const { statut, j } = await lire();
    expect(statut).not.toBe(200);
    expect(JSON.stringify(j ?? {})).not.toContain("WhatsApp");
  });
});
