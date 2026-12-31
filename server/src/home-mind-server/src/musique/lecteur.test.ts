import { describe, expect, it } from "vitest";
import { MusicAssistant, lireRecherche, lireFile, reglageMusique, estLecteurMusique, ErreurMusique } from "./ma.js";
import { Lecteur, etatDuLecteur, deezerDe, serviceDeCommande, FONDU_PAS, adressePochette, versionPochette, sansDoublons, nomAffiche } from "./lecteur.js";
import { EcoutesStore, SuiviEcoutes } from "./ecoutes.js";
import { haSimule, salon } from "./ma-test-kit.js";

const env = { MUSIQUE_LECTEUR: "media_player.salon", MUSIQUE_ENTREE: "01ABCDEFGH" } as NodeJS.ProcessEnv;

describe("Music Assistant (simulé)", () => {
  it("lit les réglages et refuse les formes fausses", () => {
    expect(reglageMusique(env)).toEqual({ lecteur: "media_player.salon", entree: "01ABCDEFGH" });
    expect(reglageMusique({ MUSIQUE_LECTEUR: "light.x", MUSIQUE_ENTREE: "a b" } as NodeJS.ProcessEnv)).toEqual({});
  });

  it("reconnaît un lecteur de Music Assistant", () => {
    expect(estLecteurMusique(salon(), {})).toBe(true);
    expect(estLecteurMusique({ entity_id: "media_player.tele", state: "on", attributes: {} }, {})).toBe(false);
    expect(estLecteurMusique({ entity_id: "media_player.tele", state: "on", attributes: {} }, { lecteur: "media_player.tele" })).toBe(true);
  });

  it("cherche avec l'entrée réglée et lit les résultats", async () => {
    const ha = haSimule({ reponses: { "music_assistant.search": { tracks: [{ uri: "deezer://track/1", name: "So What", media_type: "track", artists: [{ name: "Miles Davis" }], image: "https://x.exemple/i.jpg" }], albums: [{ name: "sans uri" }] } } });
    const r = await new MusicAssistant(ha, env).chercher("jazz");
    expect(ha.appels[0].data).toMatchObject({ config_entry_id: "01ABCDEFGH", name: "jazz" });
    expect(r.titres).toEqual([{ uri: "deezer://track/1", type: "track", nom: "So What", artiste: "Miles Davis", image: "https://x.exemple/i.jpg" }]);
    expect(r.albums).toEqual([]);
  });

  it("sans entrée réglée : non_reglee, sans appel", async () => {
    const ha = haSimule();
    await expect(new MusicAssistant(ha, {} as NodeJS.ProcessEnv).chercher("jazz")).rejects.toMatchObject({ code: "non_reglee" });
    expect(ha.appels).toEqual([]);
  });

  it("Home Assistant en panne : injoignable", async () => {
    const ha = haSimule({ panne: ["music_assistant.get_library"] });
    await expect(new MusicAssistant(ha, env).bibliotheque("playlist")).rejects.toBeInstanceOf(ErreurMusique);
  });

  it("joue sur un lecteur valide seulement", async () => {
    const ha = haSimule();
    const ma = new MusicAssistant(ha, env);
    await ma.jouer("media_player.salon", { media: "deezer://track/9", type: "track", enqueue: "add" });
    expect(ha.appels[0]).toMatchObject({ service: "play_media", ids: ["media_player.salon"], data: { media_id: "deezer://track/9", enqueue: "add" } });
    await expect(ma.jouer("light.salon", { media: "x" })).rejects.toMatchObject({ code: "refuse" });
  });

  it("lit une file et une recherche de forme inattendue sans panne", () => {
    expect(lireRecherche("n'importe quoi")).toEqual({ titres: [], albums: [], artistes: [], playlists: [], radios: [], podcasts: [] });
    const f = lireFile({ "media_player.salon": { shuffle_enabled: true, repeat_mode: "all", current_index: 0, items: [{ media_item: { uri: "deezer://track/1", name: "A" } }, { media_item: { uri: "deezer://track/2", name: "B" } }] } }, "media_player.salon");
    expect(f?.aleatoire).toBe(true);
    expect(f?.suivants.map((s) => s.nom)).toEqual(["B"]);
  });
});

describe("le lecteur", () => {
  it("lit l'état sans jamais rendre l'adresse de la pochette", () => {
    const e = etatDuLecteur(salon({ media_position_updated_at: new Date(0).toISOString() }), "media_player.salon", 20_000);
    expect(e).toMatchObject({ etat: "lecture", titre: "So What", artiste: "Miles Davis", position: 30, volume: 40, deezer: "123456", source: "Deezer" });
    expect(e.pochette).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(JSON.stringify(e)).not.toContain("token");
  });

  it("lit un numéro Deezer", () => {
    expect(deezerDe("https://www.deezer.com/fr/track/42")).toBe("42");
    expect(deezerDe("spotify://track/42")).toBeUndefined();
  });

  it("traduit les commandes", () => {
    const e = etatDuLecteur(salon(), "media_player.salon");
    expect(serviceDeCommande("plus", e)).toEqual({ service: "volume_set", data: { volume_level: 0.45 } });
    expect(serviceDeCommande("volume", e, 150)).toBeUndefined();
    expect(serviceDeCommande("repetition", e)?.data).toEqual({ repeat: "all" });
    // 0.107.0 : se placer dans le morceau, dans sa durée ; une durée inconnue (une radio) ne se parcourt pas.
    const d = { ...e, duree: 545 };
    expect(serviceDeCommande("position", d, 120.4)).toEqual({ service: "media_seek", data: { seek_position: 120 } });
    for (const v of [-1, 546, undefined, "12", NaN]) expect(serviceDeCommande("position", d, v)).toBeUndefined();
    expect(serviceDeCommande("position", { ...e, duree: undefined }, 12)).toBeUndefined();
  });

  it("commande la pause", async () => {
    const ha = haSimule({ etats: [salon()] });
    const l = new Lecteur(new MusicAssistant(ha, env));
    expect((await l.commande("media_player.salon", "pause")).etat).toBe("pause");
  });

  it("0.90.1 : la réponse est celle attendue, sans relire tous les états après l'appel", async () => {
    const ha = haSimule({ etats: [salon()] });
    let lectures = 0;
    const states = ha.states.bind(ha);
    ha.states = async () => { lectures++; return states(); };
    const l = new Lecteur(new MusicAssistant(ha, env));
    const r = await l.commande("media_player.salon", "plus");
    expect(lectures).toBe(1);
    expect(r.volume).toBe(45);
    expect((await l.commande("media_player.salon", "basculer")).etat).toBe("pause");
  });

  it("Bonne nuit : fondu en 5 pas, arrêt, volume d'avant remis", async () => {
    const ha = haSimule({ etats: [salon()] });
    const attentes: number[] = [];
    const l = new Lecteur(new MusicAssistant(ha, env), async (ms) => { attentes.push(ms); });
    expect(await l.bonneNuit()).toEqual(["media_player.salon"]);
    expect(attentes).toHaveLength(FONDU_PAS);
    const volumes = ha.appels.filter((a) => a.service === "volume_set").map((a) => a.data.volume_level);
    expect(volumes).toEqual([0.32, 0.24, 0.16, 0.08, 0, 0.4]);
    expect(ha.appels.some((a) => a.service === "media_stop")).toBe(true);
  });

  it("après une longue pause, Music Assistant met le lecteur au repos : le morceau reste montré, en pause, et se reprend", async () => {
    const t = Date.parse("2026-12-31T12:00:00Z"), il = (h: number) => new Date(t - h * 3_600_000).toISOString();
    const au = (h: number, a = {}, change = h) => etatDuLecteur({ ...salon({ media_position_updated_at: il(h), ...a }, "idle"), last_changed: il(change) }, "media_player.salon", t);
    expect(au(1)).toMatchObject({ etat: "pause", repos: true, titre: "So What" });
    expect(au(1).position).toBe(etatDuLecteur(salon({}, "paused"), "media_player.salon", t).position);
    // Hier soir, même si Home Assistant vient de redémarrer ; une file vide, ou jouée jusqu'au bout : rien à reprendre.
    for (const x of [au(20), au(20, {}, 0), au(1, { media_title: undefined }), au(1, { media_position: 0 }), au(1, { media_position: 199, media_duration: 200 })]) { expect(x.etat).toBe("arret"); expect(x.titre).toBeUndefined(); }
    const ha = haSimule({ etats: [{ ...salon({}, "idle"), last_changed: new Date().toISOString() }] });
    const r = await new Lecteur(new MusicAssistant(ha, env)).commande("media_player.salon", "lecture");
    expect(r).toMatchObject({ etat: "lecture", titre: "So What" }); expect(r.repos).toBeUndefined();
    expect(ha.appels.map((a) => a.service)).toEqual(["media_play"]);
  });

  it("Bonne nuit sans musique : rien", async () => {
    const ha = haSimule({ etats: [salon({}, "idle")] });
    expect(await new Lecteur(new MusicAssistant(ha, env)).bonneNuit()).toEqual([]);
    expect(ha.appels).toEqual([]);
  });
});

describe("les écoutes", () => {
  it("range un morceau une fois après 30 s, et des habitudes en agrégats", () => {
    let t = 1_000_000;
    const store = new EcoutesStore({ now: () => t });
    const suivi = new SuiviEcoutes(() => store, () => t);
    const e = { ...etatDuLecteur(salon({ media_position: 0 }), "media_player.salon"), position: 0 };
    suivi.observer([e]);
    expect(store.compte()).toBe(0);
    t += 31_000;
    suivi.observer([e]);
    suivi.observer([e]);
    expect(store.compte()).toBe(1);
    const h = store.habitudes();
    expect(h).toContain("Miles Davis (1)");
    expect(h).not.toContain("So What");
    expect(h.length).toBeLessThanOrEqual(400);
  });

  it("purge au-delà de deux ans", () => {
    let t = 0;
    const store = new EcoutesStore({ now: () => t });
    store.ranger({ titre: "A", artiste: null, album: null, deezer: null, lecteur: "media_player.salon" });
    t = 3 * 365 * 86_400_000;
    expect(store.purger()).toBe(1);
  });
});

describe("0.97.0 : pochette par Home Assistant, lecteurs sans doublon", () => {
  it("une pochette en http (Music Assistant sur le réseau de la maison) passe par le relais de Home Assistant", () => {
    expect(adressePochette("media_player.salon", "http://192.0.2.5:8095/imageproxy?path=x")).toBe(`/api/media_player_proxy/media_player.salon?cache=${versionPochette("http://192.0.2.5:8095/imageproxy?path=x")}`);
    expect(adressePochette("media_player.salon", "/api/media_player_proxy/media_player.salon?token=t")).toBe("/api/media_player_proxy/media_player.salon?token=t");
    expect(adressePochette("media_player.salon", "https://cdn.exemple.test/a.jpg")).toBe("https://cdn.exemple.test/a.jpg");
    expect(adressePochette("media_player.salon", "")).toBeUndefined();
  });

  it("deux lecteurs du même nom affiché : on garde « VM son » (le vrai lecteur du salon)", () => {
    const l = [
      { lecteur: "media_player.salon", nom: "Salon", etat: "arret" as const },
      { lecteur: "media_player.vm_son", nom: "VM son", etat: "arret" as const },
      { lecteur: "media_player.cuisine", nom: "Cuisine", etat: "arret" as const },
    ];
    expect(sansDoublons(l).map((x) => x.lecteur)).toEqual(["media_player.vm_son", "media_player.cuisine"]);
    expect(nomAffiche("vm-son")).toBe("Salon");
    expect(nomAffiche("Cuisine")).toBe("Cuisine");
  });

  it("à nom égal sans « VM son », celui qui joue reste, sinon le premier", () => {
    const l = [
      { lecteur: "media_player.a", nom: "Salon", etat: "arret" as const },
      { lecteur: "media_player.b", nom: "salon", etat: "lecture" as const },
    ];
    expect(sansDoublons(l).map((x) => x.lecteur)).toEqual(["media_player.b"]);
  });
});
