/** La musique à la porte des appareils : un rôle qui a `son`, les routes du mur, un corps lu après la signature. Home Assistant et Music Assistant simulés. */
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bench, type Bench } from "./app-test-kit.js";
import { parseRoles } from "./roles.js";
import { brancherB2 } from "./b2-branchement.js";
import { haSimule, salon } from "../musique/ma-test-kit.js";
import { IMAGES_PAR_MINUTE, MUSIQUE_PAR_MINUTE } from "../musique/routes.js";

const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], talk: true },
  { name: "pc", device: true, bureau: true, admin: true, son: true, read: ["*"], call: [{ services: ["media_player.media_pause"], entities: ["media_player.*"] }] },
  { name: "tablette_sans_son", device: true, admin: true, read: ["*"], call: [{ services: ["media_player.media_pause"], entities: ["media_player.*"] }] },
] });

describe("la musique par un appareil signé", () => {
  let b: Bench, ha: ReturnType<typeof haSimule>, dossier: string, web: Record<string, unknown>;
  const avant = { ...process.env };
  beforeEach(async () => {
    process.env.MUSIQUE_ENTREE = "01ABCDEFGH"; process.env.MUSIQUE_LECTEUR = "media_player.salon";
    ha = haSimule({ etats: [salon()], reponses: { "media_player.browse_media": { "media_player.salon": { title: "Soir", children: [
      { title: "Miles Davis - So What", media_content_type: "music", media_content_id: "deezer://track/1", thumbnail: "https://e-cdns-images.dzcdn.net/images/cover/a/264x264-000000-80-0-0.jpg" },
      { title: "Radio", media_content_type: "music", media_content_id: "builtin://radio/http://192.0.2.7/flux" },
    ] } } } });
    dossier = mkdtempSync(path.join(os.tmpdir(), "igor-musique-"));
    web = {};
    // Le vrai Deezer changerait le résultat selon l'endroit où l'essai tourne.
    const lireJson = async (u: string) => { const o = Object.entries(web).find(([k]) => u.includes(k))?.[1]; return o ? { ok: true as const, url: u, type: "application/json", corps: Buffer.from(JSON.stringify(o)) } : { ok: false as const, raison: "injoignable" as const }; };
    const b2 = brancherB2({ ha, lireJson, dataDir: dossier, readState: () => undefined, devices: { list: () => [] } as never, roles: ROLES, messages: {} as never, proprietaire: () => "alice", fuseau: () => "Europe/Paris" } as never);
    b = await bench(ROLES, { coeur: (router) => b2!.monterApp(router) });
  });
  afterEach(() => { b.close(); rmSync(dossier, { recursive: true, force: true }); process.env = { ...avant }; });

  it("le PC qui a `son` lit et commande ; sans `son`, rien ne passe et rien n'est commandé", async () => {
    const pc = await b.device("pc", "PC", "alice"), sans = await b.device("tablette_sans_son", "Tablette", "alice");
    const r = await (await pc("GET", "/musique/lecteur")).json() as { etat: { titre: string } };
    expect(r.etat.titre).toBe("So What"); expect(JSON.stringify(r)).not.toMatch(/token|entity_picture|media_player_proxy/);
    const p = await pc("POST", "/musique/lecteur/commande", { commande: "pause" });
    expect(p.status).toBe(200); expect(ha.appels.map((a) => a.service)).toContain("media_pause");
    ha.appels.length = 0;
    for (const chemin of ["/musique/lecteur", "/musique/lecteur/pochette", "/musique/lecteur/chercher?q=jazz", "/musique/lecteur/bibliotheque?type=album"]) expect((await sans("GET", chemin)).status, chemin).toBe(403);
    for (const chemin of ["commande", "jouer", "groupe", "favori"]) expect((await sans("POST", `/musique/lecteur/${chemin}`, { commande: "pause", uri: "deezer://track/5" })).status, chemin).toBe(403);
    expect(ha.appels).toEqual([]);
  });

  it("ouvre une playlist : titres sans adresse d'image ni flux du réseau ; une adresse fausse ou d'un autre genre est refusée", async () => {
    const pc = await b.device("pc", "PC", "alice");
    const r = await pc("GET", `/musique/lecteur/contenu?type=playlist&uri=${encodeURIComponent("library://playlist/4")}`);
    expect(r.status).toBe(200);
    const o = await r.json() as { titre: string; elements: { nom: string; image?: string }[] };
    expect(o.titre).toBe("Soir"); expect(o.elements.map((e) => e.nom)).toEqual(["So What"]);
    expect(o.elements[0].image).toMatch(/^[A-Za-z0-9_-]+$/); expect(JSON.stringify(o)).not.toMatch(/dzcdn|192\.0\.2/);
    ha.appels.length = 0;
    for (const q of ["type=playlist", "type=track&uri=deezer://track/1", "type=album&uri=library://playlist/4", "type=playlist&uri=http://playlist/4", "type=playlist&uri=builtin://playlist/http%3A%2F%2F192.0.2.7%2Fx"]) expect((await pc("GET", `/musique/lecteur/contenu?${q}`)).status, q).toBe(400);
    expect((await pc("GET", "/musique/lecteur/contenu?type=playlist&uri=library://playlist/4&lecteur=media_player.inconnu")).status).toBe(404);
    expect(ha.appels.filter((a) => a.service === "browse_media")).toEqual([]);
    const sans = await b.device("tablette_sans_son", "Tablette", "alice");
    expect((await sans("GET", "/musique/lecteur/contenu?type=playlist&uri=library://playlist/4")).status).toBe(403);
  });

  it("la vignette d'une liste passe la porte des appareils, quel que soit son numéro (elle manquait partout jusqu'à la 0.134)", async () => {
    const pc = await b.device("pc", "PC", "alice"), jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(40)]);
    const enfants = Array.from({ length: 40 }, (_, i) => ({ title: `Titre ${i}`, media_content_id: `deezer://track/${i + 1}`, thumbnail: `/api/media_player_proxy/media_player.salon?cache=${i}` }));
    ha.reponses["media_player.browse_media"] = { "media_player.salon": { title: "Longue", children: enfants } };
    ha.picture = async () => ({ type: "image/jpeg", body: jpeg });
    const o = await (await pc("GET", "/musique/lecteur/contenu?type=playlist&uri=library://playlist/8")).json() as { elements: { image: string }[] };
    for (const e of o.elements) { const r = await pc("GET", `/musique/lecteur/image/${e.image}`); expect(r.status, e.image).toBe(200); expect(Buffer.from(await r.arrayBuffer())).toEqual(jpeg); }
  });

  it("une longue playlist vient par pages ; un podcast hors de Deezer se dit sans épisodes", async () => {
    const pc = await b.device("pc", "PC", "alice");
    ha.reponses["media_player.browse_media"] = { "media_player.salon": { title: "Longue", children: Array.from({ length: 450 }, (_, i) => ({ title: `Titre ${i}`, media_content_id: `deezer://track/${i + 1}` })) } };
    const page = async (n: string) => await (await pc("GET", `/musique/lecteur/contenu?type=playlist&uri=library://playlist/9${n}`)).json() as { elements: { nom: string }[]; total: number };
    const [a, c] = [await page(""), await page("&depuis=400")];
    expect([a.elements.length, a.total, c.elements.length, c.elements[0].nom]).toEqual([200, 450, 50, "Titre 400"]);
    expect(ha.appels.filter((x) => x.service === "browse_media")).toHaveLength(1);
    for (const d of ["-1", "x", "1.5"]) expect((await pc("GET", `/musique/lecteur/contenu?type=playlist&uri=library://playlist/9&depuis=${d}`)).status).toBe(400);
    const p = await pc("GET", "/musique/lecteur/contenu?type=podcast&uri=itunes--x://podcast/9");
    expect([p.status, await p.json()]).toEqual([404, { ok: false, error: "sans_episodes" }]);
  });

  it("la recherche groupée dit le meilleur résultat ; un seul genre, non", async () => {
    const pc = await b.device("pc", "PC", "alice");
    ha.reponses["music_assistant.search"] = { tracks: [{ uri: "tidal://track/1", name: "Nationale 12", media_type: "track" }], artists: [{ uri: "tidal://artist/2", name: "Camille Untel", media_type: "artist" }] };
    expect(await (await pc("GET", "/musique/lecteur/chercher?q=camille")).json()).toMatchObject({ premier: { type: "artist", nom: "Camille Untel" }, titres: [{ nom: "Nationale 12" }] });
    expect(await (await pc("GET", "/musique/lecteur/chercher?q=camille&type=track")).json()).not.toHaveProperty("premier");
  });

  it("un podcast public du nom de l'artiste se propose, sans devenir le meilleur résultat", async () => {
    const pc = await b.device("pc", "PC", "alice");
    web = { "/search/podcast": { data: [{ id: 7, title: "Camille" }] } };
    ha.reponses["music_assistant.search"] = { artists: [{ uri: "tidal://artist/2", name: "Camille Untel", media_type: "artist" }] };
    expect(await (await pc("GET", "/musique/lecteur/chercher?q=camille")).json()).toMatchObject({ premier: { type: "artist", nom: "Camille Untel" }, podcasts: [{ uri: "deezer://podcast/7", nom: "Camille" }] });
  });

  it("un podcast suivi dans la bibliothèque, absent de la recherche de Music Assistant : ses épisodes viennent de la liste publique", async () => {
    const pc = await b.device("pc", "PC", "alice");
    ha.reponses["music_assistant.get_library"] = { items: [{ uri: "library://podcast/3", name: "Le Viseur", media_type: "podcast" }] };
    ha.reponses["music_assistant.search"] = { podcasts: [] };
    web = { "/search/podcast": { data: [{ id: 41, title: "Le Viseur et ses amis" }, { id: 42, title: "Le Viseur" }] }, "/podcast/42/episodes": { data: [{ id: 5, title: "Un épisode", release_date: "2026-12-29 06:30:00", duration: 3788 }], total: 1 } };
    const r = await pc("GET", "/musique/lecteur/contenu?type=podcast&uri=library://podcast/3");
    expect([r.status, await r.json()]).toMatchObject([200, { total: 1, elements: [{ uri: "deezer://podcast_episode/5", nom: "Un épisode", date: "2026-12-29", duree: 3788 }] }]);
  });

  it("la page d'un artiste hors de Deezer : ses albums ; une adresse qui n'en est pas une : refusée", async () => {
    const pc = await b.device("pc", "PC", "alice");
    ha.reponses["media_player.browse_media"] = { "media_player.salon": { title: "Camille", children: [{ title: "Camille - Retour", media_content_id: "tidal://album/1" }] } };
    const r = await pc("GET", "/musique/lecteur/artiste?uri=tidal://artist/2&nom=Camille%20Untel");
    expect([r.status, await r.json()]).toMatchObject([200, { nom: "Camille Untel", albums: [{ nom: "Retour" }], meilleurs: [], proches: [] }]);
    for (const x of ["artiste", "apropos"]) for (const q of ["", "?uri=tidal://album/2&nom=x", "?uri=http://192.0.2.1/artist/2&nom=x", "?uri=tidal://artist/2&nom=http://x.exemple"]) expect((await pc("GET", `/musique/lecteur/${x}${q}`)).status, x + q).toBe(400);
  });

  it("un mix part d'une adresse, sans mode ni recherche", async () => {
    const pc = await b.device("pc", "PC", "alice");
    expect((await pc("POST", "/musique/lecteur/jouer", { uri: "deezer://track/1", type: "track", mix: true })).status).toBe(200);
    expect(ha.appels.filter((a) => a.service === "play_media").at(-1)?.data).toMatchObject({ media_id: "deezer://track/1", enqueue: "replace_next", radio_mode: true });
    for (const c of [{ uri: "deezer://track/1", mix: true, mode: "next" }, { recherche: "jazz", mix: true }, { uri: "deezer://radio/1", mix: true }, { uri: "deezer://track/1", type: "radio", mix: true }, { uri: "deezer://track/1", mix: false }, { uri: "deezer://track/1", radio: true }])
      expect((await pc("POST", "/musique/lecteur/jouer", c)).status, JSON.stringify(c)).toBe(400);
  });

  it("un épisode se joue par son numéro", async () => {
    const pc = await b.device("pc", "PC", "alice");
    expect((await pc("POST", "/musique/lecteur/jouer", { uri: "deezer--x1://podcast_episode/42", type: "podcast_episode", mode: "replace" })).status).toBe(200);
    expect(ha.appels.at(-1)).toMatchObject({ service: "play_media", data: { media_id: "deezer--x1://podcast_episode/42", media_type: "podcast_episode", enqueue: "replace" } });
  });

  it("les derniers écoutés : l'ordre demandé à Music Assistant", async () => {
    const pc = await b.device("pc", "PC", "alice");
    // `recents: true` dit à l'application que l'ordre est bien celui-là : un cœur d'avant ne le dit pas.
    expect(await (await pc("GET", "/musique/lecteur/bibliotheque?type=track&recents=1")).json()).toMatchObject({ recents: true });
    expect(await (await pc("GET", "/musique/lecteur/bibliotheque?type=track")).json()).not.toHaveProperty("recents");
    expect(ha.appels.find((a) => a.service === "get_library")?.data).toMatchObject({ media_type: "track", order_by: "last_played_desc" });
  });

  it("un corps faux, trop gros ou qui n'est pas du JSON : refusé ; un lecteur hors liste aussi", async () => {
    const pc = await b.device("pc", "PC", "alice");
    expect((await pc("POST", "/musique/lecteur/commande", { commande: "exploser" })).status).toBe(400);
    expect((await pc("POST", "/musique/lecteur/commande", Buffer.from("{"), "application/json")).status).toBe(400);
    expect((await pc("POST", "/musique/lecteur/commande", { commande: "pause", x: "y".repeat(5000) })).status).toBe(413);
    expect((await pc("POST", "/musique/lecteur/commande", { commande: "pause", lecteur: "media_player.inconnu" })).status).toBe(404);
    expect((await pc("GET", "/musique/lecteur?lecteur=media_player.inconnu")).status).toBe(404);
    expect(ha.appels.filter((a) => a.service === "media_pause")).toEqual([]);
  });

  it("les images ont leur compte : elles n'épuisent pas celui des gestes", async () => {
    const pc = await b.device("pc", "PC", "alice");
    for (let i = 0; i < IMAGES_PAR_MINUTE; i++) expect((await pc("GET", "/musique/lecteur/pochette?lecteur=media_player.salon")).status).toBe(200);
    expect((await pc("GET", "/musique/lecteur/pochette?lecteur=media_player.salon")).status).toBe(429);
    for (let i = 0; i < MUSIQUE_PAR_MINUTE; i++) expect((await pc("GET", "/musique/lecteur")).status).toBe(200);
    expect((await pc("GET", "/musique/lecteur")).status).toBe(429);
  });

  it("les playlists d'Igor : créées, complétées, montrées avec les autres, ouvertes et jouées ; un fichier abîmé ne cache pas la bibliothèque", async () => {
    const pc = await b.device("pc", "PC", "alice"), sans = await b.device("tablette_sans_son", "Tablette", "alice");
    const t = (n: number) => ({ uri: `deezer://track/${n}`, nom: `Titre ${n}`, artiste: "X", duree: 60 }), P = "/musique/lecteur/playlists";
    const cree = await (await pc("POST", P, { nom: "Route", titre: t(1) })).json() as { uri: string };
    expect(cree.uri).toMatch(/^igor:\/\/playlist\/[0-9a-f]{12}$/);
    expect((await pc("POST", P, { uri: cree.uri, titre: t(2) })).status).toBe(200);
    const deux = await pc("POST", P, { uri: cree.uri, titre: t(2) }); expect(deux.status).toBe(409); expect(await deux.json()).toMatchObject({ error: "deja" });
    expect((await pc("POST", P, { uri: "igor://playlist/000000000000", titre: t(1) })).status).toBe(404);
    for (const faux of [{ nom: "" }, { nom: "<x>" }, { uri: "library://playlist/1", titre: t(1) }, { uri: cree.uri, titre: { ...t(1), uri: "http://track/1" } }, { uri: cree.uri, titre: { ...t(1), uri: "deezer://album/1" } }]) expect((await pc("POST", P, faux)).status).toBe(400);
    expect((await sans("POST", P, { nom: "Non" })).status).toBe(403);
    expect(statSync(path.join(dossier, "playlists.json")).mode & 0o777).toBe(0o600);
    const l = await (await pc("GET", "/musique/lecteur/bibliotheque?type=playlist")).json() as { elements: unknown[] };
    expect(l.elements[0]).toEqual({ uri: cree.uri, type: "playlist", nom: "Route" });
    const o = await (await pc("GET", `/musique/lecteur/contenu?type=playlist&uri=${encodeURIComponent(cree.uri)}`)).json();
    expect(o).toEqual({ titre: "Route", total: 2, elements: [{ ...t(1), type: "track" }, { ...t(2), type: "track" }] });
    ha.appels.length = 0;
    expect((await pc("POST", "/musique/lecteur/jouer", { uri: cree.uri, type: "playlist" })).status).toBe(200);
    expect(ha.appels.find((a) => a.service === "play_media")?.data).toMatchObject({ media_id: ["deezer://track/1", "deezer://track/2"], enqueue: "replace" });
    expect((await pc("POST", P, { uri: cree.uri, retirer: "deezer://track/1" })).status).toBe(200);
    ha.appels.length = 0;
    expect((await pc("POST", "/musique/lecteur/jouer", { uri: cree.uri, mix: true })).status).toBe(200);
    expect(ha.appels.filter((a) => a.service === "play_media").every((a) => a.data.media_id === "deezer://track/2")).toBe(true);
    expect((await pc("POST", P, { uri: cree.uri, supprimer: true })).status).toBe(200);
    expect((await pc("POST", "/musique/lecteur/jouer", { uri: cree.uri })).status).toBe(404);
    writeFileSync(path.join(dossier, "playlists.json"), "{abîmé");
    expect((await pc("GET", "/musique/lecteur/bibliotheque?type=playlist")).status).toBe(200);
    expect((await pc("POST", P, { nom: "X" })).status).toBe(500);
  });

  it("un titre aimé le reste à l'écran", async () => {
    const pc = await b.device("pc", "PC", "alice");
    ha.etats.push({ entity_id: "button.salon_favorite_now_playing", state: "unknown", attributes: {} } as never);
    ha.reponses["music_assistant.get_queue"] = { "media_player.salon": { current_index: 0, items: 1, current_item: { media_item: { uri: "deezer://track/1", name: "So What", media_type: "track" } } } };
    const lit = async () => (await (await pc("GET", "/musique/lecteur")).json() as { file: { courant: { favori?: boolean } } }).file.courant.favori;
    expect(await lit()).toBeUndefined();
    expect((await pc("POST", "/musique/lecteur/favori", {})).status).toBe(200);
    expect(await lit()).toBe(true);
  });

  it("les stations favorites : ajoutées une fois, gardées sur le disque, retirées ; jamais l'adresse de l'image à l'écran", async () => {
    const pc = await b.device("pc", "PC", "alice"), sans = await b.device("tablette_sans_son", "Tablette", "alice");
    const s = { uri: "radiobrowser://radio/9617a958-0601-11e8-ae97-52543be04c81", nom: "Radio inventée" };
    expect((await pc("POST", "/musique/lecteur/stations", s)).status).toBe(200);
    expect((await pc("POST", "/musique/lecteur/stations", { ...s, nom: "Radio renommée" })).status).toBe(200);
    expect(await (await pc("GET", "/musique/lecteur/stations")).json()).toEqual({ stations: [{ uri: s.uri, nom: "Radio renommée", type: "radio" }] });
    expect(statSync(path.join(dossier, "stations.json")).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(path.join(dossier, "stations.json"), "utf8"))).toHaveLength(1);
    for (const faux of [{ ...s, uri: "deezer://track/1" }, { ...s, uri: "builtin://radio/http://192.0.2.7/x" }, { ...s, nom: " " }, { ...s, image: "https://x.exemple/i.png" }, { uri: s.uri }])
      expect((await pc("POST", "/musique/lecteur/stations", faux)).status).toBe(400);
    expect((await sans("GET", "/musique/lecteur/stations")).status).toBe(403);
    expect((await sans("POST", "/musique/lecteur/stations", { uri: s.uri, retirer: true })).status).toBe(403);
    expect((await pc("POST", "/musique/lecteur/stations", { uri: s.uri, retirer: true })).status).toBe(200);
    expect(await (await pc("GET", "/musique/lecteur/stations")).json()).toEqual({ stations: [] });
  });

  it("une station trouvée garde son image, donnée en numéro", async () => {
    ha.reponses["music_assistant.search"] = { radio: [{ uri: "deezer--x1://radio/31061", name: "Radio inventée", media_type: "radio", image: "https://images.exemple/r.png" }] };
    const pc = await b.device("pc", "PC", "alice");
    const r = await (await pc("GET", "/musique/lecteur/chercher?q=radio&type=radio")).json() as { radios: { uri: string; nom: string; image: string }[] };
    expect(ha.appels.find((a) => a.service === "search")?.data).toMatchObject({ media_type: ["radio"], limit: 25 });
    const { uri, nom, image } = r.radios[0];
    expect((await pc("POST", "/musique/lecteur/stations", { uri, nom, image })).status).toBe(200);
    const l = await (await pc("GET", "/musique/lecteur/stations")).json() as { stations: unknown[] };
    expect(l.stations).toEqual([{ uri, nom, type: "radio", image }]);
    expect(readFileSync(path.join(dossier, "stations.json"), "utf8")).toContain("https://images.exemple/r.png");
    expect((await pc("GET", "/musique/lecteur/chercher?q=radio&type=video")).status).toBe(400);
  });

  it("une liste illisible n'est jamais écrasée", async () => {
    const pc = await b.device("pc", "PC", "alice");
    writeFileSync(path.join(dossier, "stations.json"), "{abîmé");
    expect((await pc("GET", "/musique/lecteur/stations")).status).toBe(500);
    expect((await pc("POST", "/musique/lecteur/stations", { uri: "radiobrowser://radio/a1", nom: "X" })).status).toBe(500);
    expect(readFileSync(path.join(dossier, "stations.json"), "utf8")).toBe("{abîmé");
  });
});
