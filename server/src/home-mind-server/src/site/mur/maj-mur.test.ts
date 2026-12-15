/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createMajMur, type MajMur } from "./maj-mur.js";
import { JournalNotifications } from "./notifications.js";
import type { Role } from "../roles.js";
import type { Device } from "../devices.js";
import type { Ligne, MajMaison } from "../maj-maison.js";
import type { MajIgor } from "../maj-igor.js";
import type { LigneConteneur, MajConteneurs } from "../maj-conteneurs.js";

const role = (o: Record<string, unknown>): Role => ({ name: "mur", groups: [], users: [], read: [], except: [], call: [], pages: [], dashboards: [], talk: false, device: true, ...o }) as unknown as Role;
const MUR = role({ wall: true });
const MUR_ID = "m".repeat(24);
const dev = (id: string, r: string, owner?: string): Device => ({ id, name: "Mur", role: r, publicKey: "", fingerprint: "", state: "active", createdAt: 0, ...(owner ? { owner } : {}) });

const ligne = (id: string, nom: string, genre: Ligne["genre"], nouvelle = "2", extra: Partial<Ligne> = {}): Ligne => ({
  id, nom, genre, installee: "1", nouvelle, en_cours: false, progression: null, resume: null, lien: null, installable: true, sauvegarde: true, redemarre: genre === "coeur", notes: false, ignoree: false, ...extra,
});

let server: Server, url: string, cle: string, roleCourant: Role, verrouille: boolean, horloge: number;
let journalAppels: string[];
let ha: Ligne[];
let igorEtat: { installee: string; disponible: string; a_jour: boolean; phase?: string };
let conteneurs: LigneConteneur[];
let maj: MajMur;
let notifs: JournalNotifications;
let sondages: number;
let refuserMaison: string | undefined;
let auto: boolean;
let lent: boolean;


beforeEach(async () => {
  cle = "on"; roleCourant = MUR; verrouille = false; horloge = 2_000_000_000_000; journalAppels = []; sondages = 0; refuserMaison = undefined; auto = false; lent = false;
  ha = [
    ligne("update.home_assistant_core_update", "Home Assistant Core", "coeur", "2026.12.2"),
    ligne("update.mosquitto_update", "Mosquitto", "module"),
    ligne("update.zigbee_update", "Zigbee2MQTT", "module"),
    ligne("update.hacs_update", "HACS", "integration"),
  ];
  igorEtat = { installee: "0.93.2", disponible: "0.94.0", a_jour: false };
  conteneurs = [{ id: "ct:1:nextcloud", nom: "nextcloud", de: "nextcloud:latest", a: "nouvelle image", etat: "dispo" }];
  const maison: MajMaison = {
    liste: async () => ha,
    vue: async () => {
      sondages++;
      // Mode « tout » : une installation lancée finit au deuxième sondage ; sinon elle ne finit que quand l'essai le dit.
      if (auto) for (const l of ha) if (l.en_cours && ++l.progression! >= 2) { l.en_cours = false; l.nouvelle = null; }
      return { lignes: ha.filter((l) => l.nouvelle !== null || l.en_cours), a_jour: 0 };
    },
    notes: async () => "",
    preparer: async (_d, ids) => {
      if (refuserMaison) return { ok: false as const, status: 409, error: refuserMaison };
      pret = ids;
      return { ok: true as const, jeton: "j".repeat(32), expire_dans_s: 120, lignes: [], refusees: [] };
    },
    installer: async (_d, _j, sauvegarde) => {
      journalAppels.push(`ha:${pret.join(",")}${sauvegarde ? ":sauvegarde" : ""}`);
      for (const l of ha) if (pret.includes(l.id)) { l.en_cours = true; l.progression = 0; }
      return { ok: true as const, lancees: pret, refusees: [] };
    },
  };
  let pret: string[] = [];
  const igor: MajIgor = {
    lire: async () => ({ ...igorEtat, verifiee_a: horloge, service: "pret" as const, etat: igorEtat.phase ? { id: "x", phase: igorEtat.phase as any, code: "ok" as const, de: "0.93.2", vers: "0.94.0", depuis: horloge, retour: "aucun" as const } : null, journal: [] }),
    preparer: async () => ({ ok: true as const, jeton: "a".repeat(32), de: "0.93.2", vers: "0.94.0", expire_dans_s: 120 }),
    lancer: async () => { journalAppels.push("igor"); igorEtat.phase = "demandee"; return { ok: true as const, id: "id", vers: "0.94.0" }; },
  };
  const cts: MajConteneurs = {
    configure: () => true,
    liste: async () => conteneurs,
    installer: async (id) => { journalAppels.push(`ct:${id}`); conteneurs = conteneurs.filter((c) => c.id !== id); return { ok: true as const }; },
  };
  notifs = new JournalNotifications(() => horloge);
  const devices = [dev(MUR_ID, "mur", "proprietaire"), dev("t".repeat(24), "telephone", "proprietaire")];
  maj = createMajMur({
    maison, igor, conteneurs: cts, devices: { list: () => devices }, roles: [MUR, role({ name: "telephone", wall: undefined })],
    readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined), journal: notifs, now: () => horloge, pause: async () => { horloge += 1000; if (lent) await new Promise((r) => setTimeout(r, 3)); }, log: (l) => journalAppels.push(`log:${l}`),
  });
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    (req as Request & { role?: Role }).role = roleCourant;
    res.locals.murDevice = MUR_ID;
    if (verrouille) res.locals.murVerrouille = true;
    next();
  });
  app.use(maj.router);
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => { maj.arreter(); server.close(); });

const lire = async () => { const r = await fetch(url + "/toile/maj"); return { statut: r.status, j: (await r.json()) as any }; };
const post = (p: string, corps: unknown = {}, site = true) => fetch(url + p, { method: "POST", headers: { "content-type": "application/json", ...(site ? { "x-igor-site": "1" } : {}) }, body: JSON.stringify(corps) });

describe("GET /toile/maj", () => {
  it("rend les lignes dans l'ordre : modules, conteneurs, Home Assistant, Igor ; total = ce qui reste à faire", async () => {
    const { statut, j } = await lire();
    expect(statut).toBe(200);
    expect(j.lignes.map((l: any) => [l.genre, l.nom])).toEqual([
      ["module", "Mosquitto"], ["module", "Zigbee2MQTT"], ["conteneur", "nextcloud"], ["ha", "HACS"], ["ha", "Home Assistant Core"], ["igor", "Igor"],
    ]);
    expect(j.lignes[0]).toEqual({ id: "update.mosquitto_update", genre: "module", nom: "Mosquitto", de: "1", a: "2", etat: "dispo" });
    expect(j.lignes[5]).toEqual({ id: "igor", genre: "igor", nom: "Igor", de: "0.93.2", a: "0.94.0", etat: "dispo" });
    expect(j.total).toBe(6);
    expect(JSON.stringify(j)).not.toMatch(/sous|sauvegarde|installable/);
  });

  it("une installation en cours : état et progression ; une source qui se tait n'empêche pas les autres", async () => {
    ha[1].en_cours = true; ha[1].progression = 40;
    const { j } = await lire();
    expect(j.lignes.find((l: any) => l.id === "update.mosquitto_update")).toMatchObject({ etat: "en_cours", progression: 40 });
    expect(j.total).toBe(6);
  });

  it("les lignes ignorées ou non installables ne sont pas proposées", async () => {
    ha[1].ignoree = true; ha[2].installable = false;
    expect((await lire()).j.lignes.map((l: any) => l.nom)).not.toEqual(expect.arrayContaining(["Mosquitto", "Zigbee2MQTT"]));
  });
});

describe("droits : rôle mur ET clé « on »", () => {
  it("clé retirée, mur verrouillé, ou pas un mur : 403 partout, rien n'est lancé", async () => {
    for (const regler of [() => { cle = "off"; }, () => { cle = "on"; verrouille = true; }, () => { verrouille = false; roleCourant = role({ name: "tablette" }); }]) {
      regler();
      expect((await fetch(url + "/toile/maj")).status).toBe(403);
      expect((await post("/toile/maj/installer", { id: "update.mosquitto_update" })).status).toBe(403);
      expect((await post("/toile/maj/tout")).status).toBe(403);
    }
    expect(journalAppels.filter((a) => !a.startsWith("log:"))).toEqual([]);
  });
  it("sans l'en-tête du site, un id mal formé, un id inconnu : refusés", async () => {
    expect((await post("/toile/maj/installer", { id: "update.mosquitto_update" }, false)).status).toBe(400);
    expect((await post("/toile/maj/installer", { id: "light.salon" })).status).toBe(400);
    expect((await post("/toile/maj/installer", { id: "update.inconnue_update" })).status).toBe(409);
    expect((await post("/toile/maj/installer", { id: "ct:1:igor" })).status).toBe(409);
    expect((await post("/toile/maj/installer", { id: "ct:1:../x" })).status).toBe(400);
    expect((await post("/toile/maj/installer", { id: "update.mosquitto_update", en_trop: 1 })).status).toBe(400);
    expect(journalAppels.filter((a) => !a.startsWith("log:"))).toEqual([]);
  });
});

describe("POST /toile/maj/installer", () => {
  it("un module : lancé avec sauvegarde, puis « en cours », puis « fait » une fois parti de la liste", async () => {
    const r = await post("/toile/maj/installer", { id: "update.mosquitto_update" });
    expect(await r.json()).toEqual({ ok: true, id: "update.mosquitto_update", etat: "en_cours" });
    expect(journalAppels).toContain("ha:update.mosquitto_update:sauvegarde");
    expect((await lire()).j.lignes.find((l: any) => l.id === "update.mosquitto_update").etat).toBe("en_cours");
    ha[1].en_cours = false; ha[1].nouvelle = null;
    const fait = (await lire()).j.lignes.find((l: any) => l.id === "update.mosquitto_update");
    expect(fait.etat).toBe("fait");
    // Une seconde fois : à jour.
    expect((await post("/toile/maj/installer", { id: "update.mosquitto_update" })).status).toBe(409);
  });
  it("une ligne lancée qui ne bouge pas en 3 minutes : « erreur »", async () => {
    await post("/toile/maj/installer", { id: "update.hacs_update" });
    ha[3].en_cours = false;
    horloge += 4 * 60_000;
    expect((await lire()).j.lignes.find((l: any) => l.id === "update.hacs_update").etat).toBe("erreur");
  });
  it("Igor : dépose la demande ; un conteneur : Portainer ; un refus de la maison : son statut", async () => {
    expect((await post("/toile/maj/installer", { id: "igor" })).status).toBe(200);
    expect(journalAppels).toContain("igor");
    expect((await lire()).j.lignes.find((l: any) => l.id === "igor").etat).toBe("en_cours");
    expect((await post("/toile/maj/installer", { id: "ct:1:nextcloud" })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 10));
    expect(journalAppels).toContain("ct:ct:1:nextcloud");
    refuserMaison = "non installable";
    const r = await post("/toile/maj/installer", { id: "update.hacs_update" });
    expect([r.status, ((await r.json()) as any).error]).toEqual([409, "non installable"]);
  });
});

describe("POST /toile/maj/tout : modules, conteneurs, cœur de Home Assistant, puis Igor", () => {
  it("dans cet ordre, le cœur avec sauvegarde et après la fin des modules ; une seule fois à la fois", async () => {
    auto = true; lent = true;
    const r = await post("/toile/maj/tout");
    expect(await r.json()).toEqual({ ok: true, demarre: true });
    // Pendant le travail : refusé.
    expect((await post("/toile/maj/tout")).status).toBe(409);
    for (let i = 0; i < 1000 && !journalAppels.includes("igor"); i++) await new Promise((x) => setTimeout(x, 5));
    expect(journalAppels.filter((a) => !a.startsWith("log:"))).toEqual([
      "ha:update.mosquitto_update,update.zigbee_update,update.hacs_update:sauvegarde",
      "ct:ct:1:nextcloud",
      "ha:update.home_assistant_core_update:sauvegarde",
      "igor",
    ]);
    // Le cœur n'est lancé qu'une fois les modules finis.
    expect(ha.find((l) => l.id === "update.mosquitto_update")!.nouvelle).toBeNull();
  });
});

describe("la notification du mur « N mises à jour »", () => {
  it("une fois par liste, remplacée quand elle change, retirée quand tout est à jour, rien clé retirée", async () => {
    await maj.annoncer();
    await maj.annoncer();
    const l = () => notifs.lister("proprietaire", MUR_ID);
    expect(l()).toHaveLength(1);
    expect(l()[0]).toMatchObject({ titre: "Mises à jour", texte: "6 mises à jour", ouvre: "maj" });
    ha = ha.slice(0, 1); conteneurs = []; igorEtat.a_jour = true;
    await maj.annoncer();
    expect(l()).toHaveLength(1);
    expect(l()[0].texte).toBe("1 mise à jour");
    ha = [];
    await maj.annoncer();
    expect(l()).toHaveLength(0);
    ha = [ligne("update.x_update", "X", "module")];
    cle = "off";
    await maj.annoncer();
    expect(l()).toHaveLength(0);
  });
});

describe("le journal ne dit jamais de jeton", () => {
  it("rien qui ressemble au jeton de confirmation", async () => {
    await post("/toile/maj/installer", { id: "update.mosquitto_update" });
    expect(journalAppels.join("\n")).not.toContain("j".repeat(32));
  });
});
