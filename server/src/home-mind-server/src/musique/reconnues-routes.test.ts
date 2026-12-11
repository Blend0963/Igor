/**
 * Les routes des musiques reconnues : par la vraie porte signée des applications (site/app-test-kit.ts)
 * et par la porte du navigateur (site/coeur-test-kit.ts). Droit des notes, zod strict, quotas, journal.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseRoles } from "../site/roles.js";
import { bench, type Bench } from "../site/app-test-kit.js";
import { banc, type Banc } from "../site/coeur-test-kit.js";
import { mountReconnues, LECTURES_PAR_MINUTE, GESTES_PAR_MINUTE } from "./reconnues-routes.js";
import { ReconnuesStore, type Morceau } from "./reconnues.js";

const morceau = (titre: string, artiste = "Artiste Caché"): Morceau => ({ titre, artiste, album: null, dureeS: null, deezer: null });
const json = async (r: globalThis.Response) => (await r.json()) as Record<string, any>;

describe("Reconnues : la porte signée des applications", () => {
  const ROLES = parseRoles({ roles: [
    { name: "telephone", device: true, admin: true, talk: true, phone: "tout", read: ["*"] },
    { name: "parleur", device: true, talk: true, read: ["sensor.*"] },
    { name: "muet", device: true, views: ["commandes"] },
    { name: "autoradio", device: true, vehicle: true, talk: true, read: ["sensor.*"] },
    { name: "mur", device: true, talk: true, views: ["accueil"], read: ["*"] },
    { name: "tablette", device: true, talk: true, read: ["light.*"] },
  ] });
  const journal: string[] = [];
  let store = new ReconnuesStore();
  let horloge = 2_000_000_000_000;
  let b: Bench;
  beforeAll(async () => {
    b = await bench(ROLES, { coeur: (router) => mountReconnues(router, { store: () => store, proprietaire: () => "proprietaire", log: (l) => journal.push(l), now: () => horloge }, "app") });
  });
  afterAll(() => b.close());
  beforeEach(() => { store = new ReconnuesStore(); journal.length = 0; });

  it("liste les siennes, plus récentes d'abord, avec la forme exacte du contrat ; pages par `avant`", async () => {
    const tel = await b.device("telephone", "Tel A");
    const r1 = store.ranger("proprietaire", { ...morceau("Chanson Secrète"), album: "Album", dureeS: 200, deezer: "42" }, "voiture");
    store.ranger("proprietaire", morceau("Deuxième"), "telephone");
    store.ranger("autre", morceau("Pas à moi"), "telephone");
    const res = await tel("GET", "/musique/reconnues?n=1");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const p1 = await json(res);
    expect(p1.reconnues.map((x: { titre: string }) => x.titre)).toEqual(["Deuxième"]);
    expect(typeof p1.suite).toBe("number");
    const p2 = await json(await tel("GET", `/musique/reconnues?n=1&avant=${p1.suite}`));
    expect(p2).toEqual({ reconnues: [{ id: r1.id, a: r1.a, titre: "Chanson Secrète", artiste: "Artiste Caché", album: "Album", dureeS: 200, deezer: "42", appareil: "voiture", fois: 1 }], suite: null });
    expect((await json(await tel("GET", "/musique/reconnues?appareil=voiture"))).reconnues).toHaveLength(1);
    expect((await json(await tel("GET", "/musique/reconnues?q=deux"))).reconnues).toHaveLength(1);
  });

  it("refuse une requête hors du contrat (400) : clé inconnue, n hors bornes, q trop long, appareil inconnu, répétée", async () => {
    const tel = await b.device("telephone", "Tel B");
    for (const q of ["n=0", "n=101", "n=abc", "avant=-1", "avant=1e9", `q=${"x".repeat(61)}`, "appareil=tablette", "autre=1", "n=1&n=2"]) {
      expect((await tel("GET", `/musique/reconnues?${q}`)).status, q).toBe(400);
    }
  });

  it("seulement un téléphone `phone: \"tout\"` ou l'autoradio : un rôle qui parle sans eux, un mur qui parle, une tablette, sans propriétaire : 403", async () => {
    store.ranger("proprietaire", morceau("Chanson"), "telephone");
    const parleur = await b.device("parleur", "Parleur");
    expect((await parleur("GET", "/musique/reconnues")).status).toBe(403);
    const mur = await b.device("mur", "Mur");
    expect((await mur("GET", "/musique/reconnues")).status).toBe(403);
    expect((await mur("POST", "/musique/reconnues/effacer-tout", { confirmer: true })).status).toBe(403);
    const tablette = await b.device("tablette", "Tablette");
    expect((await tablette("GET", "/musique/reconnues")).status).toBe(403);
    expect(store.lister("proprietaire").reconnues).toHaveLength(1);
    const car = await b.device("autoradio", "Voiture");
    expect((await json(await car("GET", "/musique/reconnues"))).reconnues).toHaveLength(1);
    const muet = await b.device("muet", "Muet");
    expect((await muet("GET", "/musique/reconnues")).status).toBe(403);
    const orphelin = await b.device("telephone", "Orphelin", null);
    expect((await orphelin("GET", "/musique/reconnues")).status).toBe(403);
    expect((await orphelin("DELETE", `/musique/reconnues/${"0".repeat(8)}-0000-4000-8000-000000000000`)).status).toBe(403);
  });

  it("DELETE : la sienne seulement (une autre ou une inconnue : 404) ; effacer-tout exige {confirmer: true}", async () => {
    const tel = await b.device("telephone", "Tel C");
    const a = store.ranger("proprietaire", morceau("Un"), "telephone");
    store.ranger("proprietaire", morceau("Deux"), "telephone");
    const autre = store.ranger("autre", morceau("Trois"), "telephone");
    expect((await tel("DELETE", `/musique/reconnues/${autre.id}`)).status).toBe(404);
    expect((await tel("DELETE", "/musique/reconnues/pas-un-uuid")).status).toBe(404);
    const ok = await tel("DELETE", `/musique/reconnues/${a.id}`);
    expect([ok.status, await ok.json()]).toEqual([200, { ok: true }]);
    expect((await tel("DELETE", `/musique/reconnues/${a.id}`)).status).toBe(404);
    for (const corps of [{}, { confirmer: false }, { confirmer: "true" }, { confirmer: true, autre: 1 }]) {
      expect((await tel("POST", "/musique/reconnues/effacer-tout", corps)).status, JSON.stringify(corps)).toBe(400);
    }
    expect(journal.some((l) => l.includes("depuis le téléphone"))).toBe(true);
    const tout = await tel("POST", "/musique/reconnues/effacer-tout", { confirmer: true });
    expect([tout.status, await tout.json()]).toEqual([200, { ok: true, effaces: 1 }]);
    expect(store.lister("autre").reconnues).toHaveLength(1);
    // Le journal ne dit ni titre ni artiste.
    expect(journal.join("\n")).not.toMatch(/Un|Deux|Trois|Artiste|Caché/);
    expect(journal.some((l) => l.startsWith("[musique]"))).toBe(true);
  });

  it("quotas par appareil : 60 lectures et 20 gestes par minute (429), une autre minute repasse", async () => {
    const tel = await b.device("telephone", "Tel D");
    for (let i = 0; i < LECTURES_PAR_MINUTE; i++) expect((await tel("GET", "/musique/reconnues")).status).toBe(200);
    expect((await tel("GET", "/musique/reconnues")).status).toBe(429);
    const id = `${"0".repeat(8)}-0000-4000-8000-000000000000`;
    for (let i = 0; i < GESTES_PAR_MINUTE; i++) expect((await tel("DELETE", `/musique/reconnues/${id}`)).status).toBe(404);
    expect((await tel("DELETE", `/musique/reconnues/${id}`)).status).toBe(429);
    const autre = await b.device("telephone", "Tel E");
    expect((await autre("GET", "/musique/reconnues")).status).toBe(200);
    horloge += 61_000;
    expect((await tel("GET", "/musique/reconnues")).status).toBe(200);
  });
});

describe("Reconnues : la porte du navigateur", () => {
  let b: Banc;
  let store = new ReconnuesStore();
  beforeAll(async () => {
    b = await banc((router, porte) => mountReconnues(router, { store: () => store, proprietaire: () => "camille", log: () => {} }, porte));
  });
  afterAll(() => b.close());
  beforeEach(() => { store = new ReconnuesStore(); });

  it("la personne connectée voit les siennes ; un invité et un rôle sans parole : 403 ; geste sans X-Igor-Site : 400", async () => {
    store.ranger("camille", morceau("À Camille"), "maison");
    store.ranger("lea", morceau("À Léa"), "telephone");
    expect((await json(await b.site("GET", "/musique/reconnues", "camille", "admins"))).reconnues.map((x: { titre: string }) => x.titre)).toEqual(["À Camille"]);
    expect((await json(await b.site("GET", "/musique/reconnues", "lea", "famille"))).reconnues.map((x: { titre: string }) => x.titre)).toEqual(["À Léa"]);
    expect((await b.site("GET", "/musique/reconnues", "zoe", "invites")).status).toBe(403);
    expect((await b.site("POST", "/musique/reconnues/effacer-tout", "camille", "admins", { confirmer: true }, false)).status).toBe(400);
    const r = await b.site("POST", "/musique/reconnues/effacer-tout", "camille", "admins", { confirmer: true });
    expect([r.status, await r.json()]).toEqual([200, { ok: true, effaces: 1 }]);
    const id = store.lister("lea").reconnues[0].id;
    expect((await b.site("DELETE", `/musique/reconnues/${id}`, "camille", "admins")).status).toBe(404);
    expect((await b.site("DELETE", `/musique/reconnues/${id}`, "lea", "famille")).status).toBe(200);
  });

  it("sans magasin : 503", async () => {
    const vide = await banc((router, porte) => mountReconnues(router, { store: () => undefined, proprietaire: () => "camille", log: () => {} }, porte));
    expect((await vide.site("GET", "/musique/reconnues", "camille", "admins")).status).toBe(503);
    vide.close();
  });
});

describe("Reconnues : le journal dit d'où vient le geste", () => {
  it("« depuis l'autoradio » pour un rôle `vehicle`", async () => {
    const ROLES = parseRoles({ roles: [{ name: "autoradio", device: true, vehicle: true, talk: true, read: ["sensor.*"] }] });
    const journal: string[] = [];
    const store = new ReconnuesStore();
    const b = await bench(ROLES, { coeur: (router) => mountReconnues(router, { store: () => store, proprietaire: () => "proprietaire", log: (l) => journal.push(l) }, "app") });
    try {
      const r = store.ranger("proprietaire", morceau("Chanson"), "voiture");
      const car = await b.device("autoradio", "Voiture");
      expect((await car("DELETE", `/musique/reconnues/${r.id}`)).status).toBe(200);
      expect(journal.at(-1)).toMatch(/depuis l'autoradio$/);
    } finally {
      b.close();
    }
  });
});

describe("Reconnues : jouer un morceau reconnu sur un lecteur de la maison (porte des applications)", () => {
  const ROLES = parseRoles({ roles: [
    { name: "telephone", device: true, admin: true, talk: true, phone: "tout", read: ["*"], dashboards: ["igor-maison"] },
    { name: "autoradio", device: true, vehicle: true, talk: true, read: ["sensor.*"], dashboards: ["igor-voiture"] },
    { name: "mur", device: true, talk: true, views: ["accueil"], read: ["*"], dashboards: ["igor-maison"] },
    { name: "parleur", device: true, talk: true, read: ["sensor.*"], dashboards: ["igor-maison"] },
  ] });
  const DASHBOARDS = new Map([
    ["igor-maison", { views: [
      { path: "accueil", cards: [{ type: "custom:igor-music-card", players: ["media_player.enceinte_salon"] }, { type: "tile", entity: "media_player.protege" }] },
      { path: "lumieres", cards: [{ type: "tile", entity: "light.salon" }, { type: "tile", entity: "media_player.chambre", tap_action: { entity: "media_player.cache" } }] },
    ] }],
    ["igor-voiture", { views: [{ path: "route", cards: [{ type: "tile", entity: "media_player.enceinte_salon" }] }] }],
  ]);
  const journal: string[] = [];
  const appels: unknown[][] = [];
  let panne = false;
  let store = new ReconnuesStore();
  let horloge = 2_000_000_000_000;
  let b: Bench;
  beforeAll(async () => {
    b = await bench(ROLES, {
      dashboards: async () => DASHBOARDS,
      protectedEntities: new Set(["media_player.protege"]),
      ha: { states: async () => [], call: async () => { throw new Error("la route /service n'est pas celle-ci"); } } as never,
      coeur: (router, _bodyOf, lecteurs) => mountReconnues(router, {
        store: () => store, proprietaire: () => "proprietaire", log: (l) => journal.push(l), now: () => horloge,
        jouer: {
          ha: { call: async (...a: unknown[]) => { appels.push(a); if (panne) throw new Error("HA en panne"); } },
          lecteurs,
        },
      }, "app"),
    });
  });
  afterAll(() => b.close());
  beforeEach(() => { store = new ReconnuesStore(); journal.length = 0; appels.length = 0; panne = false; horloge += 61_000; });

  it("joue la ligne rangée (jamais un texte du client) sur un lecteur montré : {ok: true} ; journal sans titre ni artiste", async () => {
    const tel = await b.device("telephone", "Tel J");
    const r = store.ranger("proprietaire", morceau("Chanson Secrète", "Artiste Caché"), "telephone");
    const res = await tel("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur: "media_player.enceinte_salon" });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ ok: true });
    expect(appels).toEqual([["music_assistant", "play_media", ["media_player.enceinte_salon"], { media_id: "Artiste Caché - Chanson Secrète", media_type: "track" }]]);
    expect(journal.at(-1)).toBe(`[musique] reconnue ${r.id} jouée sur media_player.enceinte_salon par « Tel J » (proprietaire) depuis le téléphone`);
    expect(journal.join("\n")).not.toMatch(/Chanson|Artiste/);
  });

  it("sans artiste rangé : le titre seul", async () => {
    const tel = await b.device("telephone", "Tel K");
    const r = store.ranger("proprietaire", morceau("Seul", ""), "telephone");
    expect((await tel("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur: "media_player.enceinte_salon" })).status).toBe(200);
    expect(appels[0][3]).toEqual({ media_id: "Seul", media_type: "track" });
  });

  it("l'autoradio joue sur un lecteur de ses propres vues", async () => {
    const car = await b.device("autoradio", "Voiture J");
    const r = store.ranger("proprietaire", morceau("Route"), "voiture");
    expect((await car("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur: "media_player.enceinte_salon" })).status).toBe(200);
    expect(journal.at(-1)).toMatch(/depuis l'autoradio$/);
  });

  it("la ligne d'un autre ou une inconnue : 404 ; aucun appel", async () => {
    const tel = await b.device("telephone", "Tel L");
    const autre = store.ranger("autre", morceau("Pas à moi"), "telephone");
    expect((await tel("POST", `/musique/reconnues/${autre.id}/jouer`, { lecteur: "media_player.enceinte_salon" })).status).toBe(404);
    expect((await tel("POST", `/musique/reconnues/${"0".repeat(8)}-0000-4000-8000-000000000000/jouer`, { lecteur: "media_player.enceinte_salon" })).status).toBe(404);
    expect((await tel("POST", "/musique/reconnues/pas-un-id/jouer", { lecteur: "media_player.enceinte_salon" })).status).toBe(404);
    expect(appels).toEqual([]);
  });

  it("un lecteur non montré, protégé, caché dans une action, ou pas un media_player : 403 `not allowed`", async () => {
    const tel = await b.device("telephone", "Tel M");
    const car = await b.device("autoradio", "Voiture M");
    const r = store.ranger("proprietaire", morceau("Chanson"), "telephone");
    for (const lecteur of ["media_player.inconnu", "media_player.protege", "media_player.cache"]) {
      const res = await tel("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur });
      expect(res.status, lecteur).toBe(403);
      expect(await json(res)).toEqual({ error: "not allowed" });
    }
    // Montré au téléphone, pas dans les vues de l'autoradio.
    expect((await car("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur: "media_player.chambre" })).status).toBe(403);
    expect(appels).toEqual([]);
    expect(journal.join("\n")).not.toMatch(/Chanson/);
  });

  it("corps hors contrat : 400 (clé en plus, media_id du client, lecteur d'un autre domaine, vide)", async () => {
    const tel = await b.device("telephone", "Tel N");
    const r = store.ranger("proprietaire", morceau("Chanson"), "telephone");
    for (const corps of [{ lecteur: "media_player.enceinte_salon", media_id: "http://ailleurs" }, { lecteur: "light.salon" }, { lecteur: "media_player.Salon" }, {}, []]) {
      expect((await tel("POST", `/musique/reconnues/${r.id}/jouer`, corps)).status, JSON.stringify(corps)).toBe(400);
    }
    expect(appels).toEqual([]);
  });

  it("même droit que les autres routes des reconnues : mur, parleur, sans propriétaire : 403", async () => {
    const r = store.ranger("proprietaire", morceau("Chanson"), "telephone");
    for (const [role, owner] of [["mur", undefined], ["parleur", undefined], ["telephone", null]] as const) {
      const send = await b.device(role, `X ${role}`, owner);
      expect((await send("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur: "media_player.enceinte_salon" })).status, role).toBe(403);
    }
    expect(appels).toEqual([]);
  });

  it("Home Assistant échoue : 502 `maison injoignable`", async () => {
    const tel = await b.device("telephone", "Tel O");
    const r = store.ranger("proprietaire", morceau("Chanson"), "telephone");
    panne = true;
    const res = await tel("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur: "media_player.enceinte_salon" });
    expect(res.status).toBe(502);
    expect(await json(res)).toEqual({ error: "maison injoignable" });
  });

  it("quota des gestes : 20 par minute avec les suppressions (429)", async () => {
    const tel = await b.device("telephone", "Tel P");
    const r = store.ranger("proprietaire", morceau("Chanson"), "telephone");
    for (let i = 0; i < GESTES_PAR_MINUTE; i++) expect((await tel("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur: "media_player.enceinte_salon" })).status).toBe(200);
    expect((await tel("POST", `/musique/reconnues/${r.id}/jouer`, { lecteur: "media_player.enceinte_salon" })).status).toBe(429);
    expect((await tel("DELETE", `/musique/reconnues/${r.id}`)).status).toBe(429);
  });
});
