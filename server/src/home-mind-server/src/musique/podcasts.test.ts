import { describe, expect, it } from "vitest";
import { Contenus } from "./contenus.js";
import { MusicAssistant } from "./ma.js";
import { haSimule, salon } from "./ma-test-kit.js";
import { lirePodcasts, memePodcast, PodcastsPublics } from "./podcasts.js";

const ok = (o: unknown) => ({ ok: true as const, status: 200, type: "application/json", corps: Buffer.from(JSON.stringify(o)), adresse: "" }) as never;
const env = { MUSIQUE_ENTREE: "01ABCDEFGH", MUSIQUE_LECTEUR: "media_player.salon" } as never;
const liste = { data: [{ id: 6, title: "Le jazz", picture_big: "https://e-cdns-images.dzcdn.net/a.jpg" }, { id: "x", title: "Faux" }, { id: 7, title: "" }, { id: 8, title: "Histoires <b>vraies" }] };

describe("les podcasts publics de Deezer", () => {
  it("un numéro et un nom, sinon rien", () => {
    expect(lirePodcasts(JSON.stringify(liste), 9)).toEqual([
      { uri: "deezer://podcast/6", type: "podcast", nom: "Le jazz", image: "https://e-cdns-images.dzcdn.net/a.jpg" }, { uri: "deezer://podcast/8", type: "podcast", nom: "Histoires b vraies" }]);
    for (const x of ["", "null", "{}", "<html>"]) expect(lirePodcasts(x, 9)).toEqual([]);
  });
  it("le même podcast sous deux noms", () => {
    expect(memePodcast("L'Heure du Crime", "l’heure du crime - RTL")).toBe(true);
    expect(memePodcast("Émission été", "emission ete")).toBe(true);
    for (const [a, b] of [["Jazz", "Jazz club"], ["Le jazz club", "Le jazz clubs"], ["", ""]]) expect(memePodcast(a, b)).toBe(false);
  });
  it("la dernière liste sert six heures, et encore si Deezer se tait", async () => {
    let n = 0, t = 0, panne = false;
    const p = new PodcastsPublics({ now: () => t, lireJson: async () => { n++; if (panne) throw new Error("coupé"); return ok(liste); } });
    expect(await p.populaires()).toHaveLength(2); await p.populaires(); expect(n).toBe(1);
    t = 7 * 3_600_000; panne = true;
    expect(await p.populaires()).toHaveLength(2); expect(n).toBe(2);
  });
});

it("les épisodes d'un podcast venu d'une autre source : le même chez Deezer, par son nom", async () => {
  const vues: string[] = [], ha = haSimule({ etats: [salon()], panne: [], reponses: { "music_assistant.search": { podcasts: [] } } });
  const c = new Contenus(new MusicAssistant(ha, env), { lireJson: async (u) => { vues.push(u); return ok(u.includes("/search/") ? liste : { data: [{ id: 1, title: "Un" }], total: 1 }); } });
  c.montres([{ uri: "itunes_podcasts://podcast/abc", type: "podcast", nom: "Le Jazz" }]);
  expect((await c.lire("media_player.salon", "itunes_podcasts://podcast/abc", "podcast")).elements.map((e) => e.nom)).toEqual(["Un"]);
  expect(vues).toEqual(["https://api.deezer.com/search/podcast?q=Le%20Jazz&limit=10", "https://api.deezer.com/podcast/6/episodes?limit=100&index=0"]);
});
