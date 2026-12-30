/** Les listes lues à part et les épisodes de Deezer (la forme : une vraie réponse enregistrée par la bibliothèque deezer-python). */
import { describe, expect, it } from "vitest";
import { Contenus, lireEpisodes, SansEpisodes } from "./contenus.js";
import { lireElement, MusicAssistant, type PorteHaMusique } from "./ma.js";
import { haSimule, salon } from "./ma-test-kit.js";

const L = "media_player.salon", env = { MUSIQUE_ENTREE: "01ABCDEFGH" };
const reponse = JSON.stringify({ data: [
  { id: 238455362, title: "Episode 9: Follow the money", release_date: "2020-08-06 09:00:00", duration: 2747, picture: "https://e-cdns-images.dzcdn.net/images/talk/34df/180x180-000000-80-0-0.jpg", type: "episode" },
  { id: 236605992, title: "A message", release_date: "0000-00-00 00:00:00", duration: 95, type: "episode" }, { id: "x/..", title: "Faux" }, null,
], total: 312 });
const ok = (t: string) => ({ ok: true as const, url: "", type: "application/json", corps: Buffer.from(t) });
/** Une demande que l'essai termine quand il veut. */
function lente(ha: PorteHaMusique) {
  let finir!: (x: unknown) => void, rater!: (e: Error) => void, n = 0;
  return { ha: { ...ha, call: () => { n++; return new Promise((a, b) => { finir = a; rater = b; }); } } as PorteHaMusique, finir: (x: unknown) => finir(x), rater: () => rater(new Error("coupé")), n: () => n };
}

describe("les listes lues à part", () => {
  it("une longue playlist : `encours`, une seule lecture, puis la liste", async () => {
    const l = lente(haSimule({ etats: [salon()] })), c = new Contenus(new MusicAssistant(l.ha, env), { patienceMs: 5 });
    expect(await c.lire(L, "library://playlist/1", "playlist")).toEqual({ titre: "", elements: [], total: 0, encours: true });
    expect((await c.lire(L, "library://playlist/1", "playlist")).encours).toBe(true);
    l.finir({ [L]: { title: "Longue", children: [{ title: "A - B", media_content_id: "deezer://track/1" }] } });
    await new Promise((r) => setTimeout(r, 1));
    expect(await c.lire(L, "library://playlist/1", "playlist")).toMatchObject({ titre: "Longue", total: 1 });
    expect(l.n()).toBe(1);
  });
  it("un échec tardif est dit, puis la liste se redemande", async () => {
    let t = 1_000_000;
    const l = lente(haSimule()), c = new Contenus(new MusicAssistant(l.ha, env), { patienceMs: 5, now: () => t });
    await c.lire(L, "library://playlist/1", "playlist");
    l.rater();
    await expect(c.lire(L, "library://playlist/1", "playlist")).rejects.toThrow();
    t += 4_000;
    expect((await c.lire(L, "library://playlist/1", "playlist")).encours).toBe(true);
    expect(l.n()).toBe(2);
  });
  it("jouer une longue playlist n'est pas une erreur", async () => {
    const l = lente(haSimule()), journal: string[] = [], ma = new MusicAssistant(l.ha, env);
    expect(await ma.lancer(L, { media: "library://playlist/1", type: "playlist" }, (x) => journal.push(x), 5)).toEqual({ encours: true });
    l.rater(); await new Promise((r) => setTimeout(r, 1));
    expect(journal).toEqual(["[musique] liste refusée par Music Assistant (coupé)"]);
    await expect(new MusicAssistant(haSimule({ panne: ["music_assistant.play_media"] }), env).lancer(L, { media: "library://playlist/1" })).rejects.toThrow();
  });
});

describe("une seule liste à la fois", () => {
  it("pendant qu'une playlist se prépare, tout autre départ est refusé sur ce lecteur seulement", async () => {
    const l = lente(haSimule()), ma = new MusicAssistant(l.ha, env);
    await ma.lancer(L, { media: "library://playlist/1" }, undefined, 5);
    await expect(ma.lancer(L, { media: "deezer://track/1", type: "track" })).rejects.toMatchObject({ code: "encours" });
    await expect(ma.preparer(L, async () => 1)).rejects.toMatchObject({ code: "encours" });
    expect(l.n()).toBe(1);
    l.finir({}); await new Promise((r) => setTimeout(r, 1));
    expect(await ma.lancer("media_player.autre", { media: "deezer://track/1", type: "track" }, undefined, 5)).toEqual({ encours: true });
    expect(await ma.lancer(L, { media: "deezer://track/2", type: "track" }, undefined, 5)).toEqual({ encours: true });
  });
  it("un épisode reste lisible dans la suite", () => {
    expect(lireElement({ uri: "deezer://podcast_episode/4", name: "Épisode", media_type: "podcast_episode" })?.type).toBe("podcast_episode");
  });
});

describe("les épisodes d'un podcast", () => {
  it("la réponse de Deezer : date, durée, image ; un numéro étrange est laissé", () => {
    expect(lireEpisodes(reponse, "deezer--x1")).toEqual({ total: 312, lus: 4, elements: [
      { uri: "deezer--x1://podcast_episode/238455362", type: "podcast_episode", nom: "Episode 9: Follow the money", duree: 2747, date: "2020-08-06", image: "https://e-cdns-images.dzcdn.net/images/talk/34df/180x180-000000-80-0-0.jpg" },
      { uri: "deezer--x1://podcast_episode/236605992", type: "podcast_episode", nom: "A message", duree: 95 },
    ] });
    for (const x of ["", "{}", "null", '{"error":{"code":800}}', "<html>"]) expect(lireEpisodes(x, "deezer")).toBeUndefined();
  });
  it("seul le numéro part, page par page ; un podcast de la bibliothèque est retrouvé par son nom", async () => {
    const vues: string[] = [];
    const ha = haSimule({ reponses: {
      "music_assistant.get_library": { items: [{ uri: "library://podcast/7", name: "Le jazz", media_type: "podcast" }] },
      "music_assistant.search": { podcasts: [{ uri: "deezer--x1://podcast/5", name: "Le jazz club", media_type: "podcast" }, { uri: "deezer--x1://podcast/6", name: "Le jazz", media_type: "podcast" }] },
    } });
    const c = new Contenus(new MusicAssistant(ha, env), { lireJson: async (u) => { vues.push(u); return ok(reponse); } });
    expect((await c.lire(L, "deezer--x1://podcast/699612", "podcast", 100)).total).toBe(102);
    await c.lire(L, "library://podcast/7", "podcast");
    expect(vues).toEqual(["https://api.deezer.com/podcast/699612/episodes?limit=100&index=100", "https://api.deezer.com/podcast/6/episodes?limit=100&index=0"]);
    await expect(c.lire(L, "library://podcast/8", "podcast")).rejects.toBeInstanceOf(SansEpisodes);
    await expect(c.lire(L, "rss://podcast/https", "podcast")).rejects.toBeInstanceOf(SansEpisodes);
  });
});
