/** La page d'un artiste et la recherche groupée. Forme de Deezer : vraies réponses enregistrées par deezer-python ; celle de Wikipédia vient de sa documentation. */
import { describe, expect, it } from "vitest";
import { Artistes, lireAlbums, lirePresentation, lireTitres } from "./artiste.js";
import { MusicAssistant, vides, type ElementMusique, type TypeMedia } from "./ma.js";
import { haSimule, salon } from "./ma-test-kit.js";
import { mots, premierDe } from "./premier.js";

const env = { MUSIQUE_ENTREE: "01ABCDEFGH" }, L = "media_player.salon", U = "deezer--x1://artist/27";
const cover = (n: string) => `https://e-cdns-images.dzcdn.net/images/cover/${n}/500x500-000000-80-0-0.jpg`;
const titre = (id: number, title: string, artiste = 27, album = id * 10) => ({ id, title, duration: 200 + id, artist: { id: artiste, name: artiste === 27 ? "Camille Untel" : "Groupe inventé" }, album: { id: album, title: `Album ${album}`, cover_big: cover(String(album)) }, contributors: [] });
const top = { data: [titre(1, "Nationale 12"), titre(2, "Nationale 12"), titre(3, "Les phares", 40, 77), titre(4, "Autre", 40, 77), titre(5, "Pluie")], total: 5 };
const albums = { data: [
  { id: 1, title: "Retour", release_date: "2018-02-01", record_type: "album", cover_big: cover("a") }, { id: 2, title: "Nationale 12", release_date: "2026-05-01", record_type: "album" },
  { id: 3, title: "NATIONALE 12", release_date: "2026-05-02", record_type: "album" }, { id: 4, title: "Kiosque", release_date: "2025-01-01", record_type: "single" }, { id: 5, title: "Quatre", release_date: "0000-00-00", record_type: "ep" }, { id: "../6", title: "Faux" }, null,
] };
const wiki = (pages: unknown[]) => ({ query: { pages } });
const texte = "Camille Untel est une chanteuse française, née dans un croquis, connue pour ses chansons de route.\nElle joue aussi du piano.";
const ok = (o: unknown) => ({ ok: true as const, url: "", type: "application/json", corps: Buffer.from(JSON.stringify(o)) });
const web = (r: Record<string, unknown>, vues: string[] = []) => async (u: string) => { vues.push(u); const k = Object.keys(r).find((x) => u.includes(x)); return k ? ok(r[k]) : ({ ok: false as const, raison: "delai" as const }); };
const tout = { "/top": top, "/albums": albums, "/related": { data: [{ id: 6404, name: "Les Peupliers", picture_big: "https://e-cdns-images.dzcdn.net/images/artist//500x500-000000-80-0-0.jpg" }] }, "artist/27": { id: 27, name: "Camille Untel", picture_xl: "https://e-cdns-images.dzcdn.net/images/artist/f2/1000x1000-000000-80-0-0.jpg" } };
const el = (type: TypeMedia, nom: string, artiste?: string): ElementMusique => ({ uri: `deezer://${type}/${mots(nom).replace(/ /g, "-")}`, type, nom, ...(artiste ? { artiste } : {}) });

describe("la page d'un artiste", () => {
  it("titres sans doublon, apparitions d'après les titres d'un autre", () => {
    const r = lireTitres(top, "deezer", "27");
    expect(r.meilleurs.map((e) => e.uri)).toEqual(["deezer://track/1", "deezer://track/3", "deezer://track/4", "deezer://track/5"]);
    expect(r.meilleurs[0]).toEqual({ uri: "deezer://track/1", type: "track", nom: "Nationale 12", artiste: "Camille Untel", album: "Album 10", duree: 201, image: cover("10") });
    expect(r.apparitions).toEqual([{ uri: "deezer://album/77", type: "album", nom: "Album 77", artiste: "Groupe inventé", image: cover("77") }]);
  });
  it("albums et singles séparés, du plus récent au plus ancien", () => {
    const r = lireAlbums(albums, "deezer", "Camille Untel");
    expect(r.albums.map((e) => [e.nom, e.annee])).toEqual([["Nationale 12", "2026"], ["Retour", "2018"]]);
    expect(r.singles.map((e) => [e.nom, e.annee])).toEqual([["Kiosque", "2025"], ["Quatre", undefined]]);
  });
  it("tout ensemble, une seule fois ; une image vide de Deezer est laissée", async () => {
    const vues: string[] = [], a = new Artistes(new MusicAssistant(haSimule({ etats: [salon()] }), env), { lireJson: web(tout, vues) });
    const [p] = await Promise.all([a.page(L, U, "Camille"), a.page(L, U, "Camille"), a.meilleurs(U, "Camille")]);
    expect([p.nom, p.meilleurs.length, p.albums.length, p.singles.length, p.apparitions.length]).toEqual(["Camille Untel", 4, 2, 2, 1]);
    expect(p.proches).toEqual([{ uri: "deezer--x1://artist/6404", type: "artist", nom: "Les Peupliers" }]);
    expect(p.image).toContain("/artist/f2/");
    expect(vues).toHaveLength(4);
    expect(vues.every((u) => /^https:\/\/api\.deezer\.com\/artist\/27(\/|$)/.test(u))).toBe(true);
  });
  it("Deezer absent ou en erreur : les albums de Music Assistant, puis la vraie page quand il revient", async () => {
    const ha = haSimule({ reponses: { "media_player.browse_media": { [L]: { title: "Camille", children: [{ title: "Camille - Retour", media_content_id: "deezer--x1://album/1" }] } } } });
    let r: Record<string, unknown> = { "api.deezer.com": { error: { type: "Exception", message: "Quota limit exceeded", code: 4 } } };
    const a = new Artistes(new MusicAssistant(ha, env), { lireJson: (u) => web(r)(u) });
    expect(await a.page(L, U, "Camille")).toMatchObject({ nom: "Camille", meilleurs: [], albums: [{ nom: "Retour" }] });
    r = tout;
    expect((await a.page(L, U, "Camille")).meilleurs).toHaveLength(4);
  });
  it("un artiste de la bibliothèque : retrouvé par son nom exact, jamais un voisin", async () => {
    const ha = haSimule({ reponses: { "music_assistant.search": { artists: [{ uri: "deezer--x1://artist/9", name: "Camille Untel Trio", media_type: "artist" }, { uri: U, name: "CAMILLE UNTEL", media_type: "artist" }] } } });
    const vues: string[] = [], a = new Artistes(new MusicAssistant(ha, env), { lireJson: web(tout, vues) });
    expect(await a.page(L, "library://artist/3", "Camille Untel")).toMatchObject({ uri: "library://artist/3", nom: "Camille Untel" });
    expect(await a.meilleurs("library://artist/4", "Camille")).toEqual([]);
    expect(vues.some((u) => u.includes("/9"))).toBe(false);
  });
});

describe("la présentation", () => {
  it("la bonne page, celle qui précise le métier d'abord", () => {
    expect(lirePresentation(wiki([{ title: "Camille Untel", index: 1, extract: texte.replace("Camille", "Autre Camille") }, { title: "Camille Untel (chanteuse)", index: 3, extract: texte }]), "camille untel")).toBe(texte);
  });
  it("un homonyme, une page de tri, une page trop courte ou d'un autre nom : aucune", () => {
    for (const p of [
      { title: "Camille Untel", extract: "Camille Untel est une commune fictive, située entre deux départements inventés, avec une mairie et un pont." },
      { title: "Camille Untel", extract: texte, pageprops: { disambiguation: "" } }, { title: "Camille Untel", extract: "Chanteuse." },
      { title: "Discographie de Camille Untel", extract: texte }, { title: "Camille Untel" }, null,
    ]) expect(lirePresentation(wiki([p]), "Camille Untel")).toBeUndefined();
    for (const o of [undefined, {}, { query: {} }]) expect(lirePresentation(o, "Camille")).toBeUndefined();
  });
  it("seul le nom part, une fois ; un long texte est coupé à un mot, sans balisage", async () => {
    const vues: string[] = [], a = new Artistes(new MusicAssistant(haSimule(), env), { lireJson: web({ "fr.wikipedia.org": wiki([{ title: "Camille Untel", extract: `${texte} <b>x</b> ${"mot ".repeat(3000)}` }]) }, vues) });
    const t = await a.presentation("Camille Untel");
    await a.presentation("CAMILLE UNTEL");
    expect(t!.length).toBeLessThanOrEqual(4001);
    expect(t).toMatch(/mot…$/); expect(t).not.toMatch(/[<>]/); expect(t).toContain("\nElle joue");
    expect(vues).toHaveLength(1);
    expect(new URL(vues[0]).searchParams.get("gsrsearch")).toBe("camille untel musique");
  });
});

describe("le meilleur résultat", () => {
  const r = { ...vides(), artistes: [el("artist", "Camille Untel"), el("artist", "Nour")], titres: [el("track", "Nationale 12", "Camille Untel"), el("track", "Été")], podcasts: [el("podcast", "Jazz en dix nuits")], radios: [el("radio", "Onde")] };
  it.each([["camille", "Camille Untel"], ["Camille untel", "Camille Untel"], ["nationale 12", "Nationale 12"], ["nationale 12 camille", "Nationale 12"], ["jazz", "Jazz en dix nuits"], ["ete", "Été"], ["onde", "Onde"], ["camile untell", "Camille Untel"]])("%s → %s", (q, nom) => expect(premierDe(q, r)?.nom).toBe(nom));
  it("un titre du même nom qu'un artiste : l'artiste ; aucun résultat : aucun", () => {
    expect(premierDe("nour", { ...r, titres: [el("track", "Nour", "Autre")] })?.type).toBe("artist");
    expect(premierDe("x", vides())).toBeUndefined();
  });
});
