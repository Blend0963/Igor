import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ArretProgramme } from "./arret.js";
import { EcoutesStore } from "./ecoutes.js";
import { enceinteParmi, genreEnceinte } from "./enceinte/routes.js";
import { Lecteur, type GenreEnceinte } from "./lecteur.js";
import { MusicAssistant } from "./ma.js";
import { haSimule } from "./ma-test-kit.js";
import { ChercheurParoles, lireLrc } from "./paroles.js";
import { memeSuite, mountPartout, selections } from "./partout.js";
import type { EtatHa } from "../pieces/resolveurs.js";

const defaire: (() => void)[] = [];
afterEach(() => { for (const f of defaire.splice(0)) f(); });
const T = Date.parse("2026-12-30T12:00:00Z");
const e = (id: string, nom: string, state = "idle", a: Record<string, unknown> = {}, depuis = 60_000): EtatHa => ({
  entity_id: `media_player.${id}`, state, last_changed: new Date(T - depuis).toISOString(),
  attributes: { friendly_name: nom, mass_player_type: "player", volume_level: 0.4, ...(state === "idle" ? {} : { media_title: "Un titre", media_artist: "Une voix", media_album_name: "Un album", media_duration: 200, media_position: 92, entity_picture: "https://images.exemple/a.jpg" }), ...a },
});
const piste = (n: number) => ({ queue_item_id: `q${n}`, name: `T${n}`, media_item: { uri: `deezer://track/${n}`, name: `T${n}`, media_type: "track" } });

function monte(etats: EtatHa[], o: { reponses?: Record<string, unknown>; tenues?: Partial<Record<GenreEnceinte, string>>; endormies?: GenreEnceinte[]; reveil?: (g: GenreEnceinte) => boolean; ecoutes?: EcoutesStore; fetch?: typeof fetch } = {}) {
  const ha = haSimule({ etats, reponses: o.reponses ?? Object.fromEntries([["music_assistant.get_queue", { items: 1, current_index: 0, current_item: piste(1) }]]) });
  const ma = new MusicAssistant(ha, { MUSIQUE_LECTEUR: "media_player.salon" }), lecteur = new Lecteur(ma, async () => {}, () => T);
  const tenues: Partial<Record<GenreEnceinte, string>> = o.tenues ?? { telephone: "tel", voiture: "auto", pc: "pc" };
  const endormies = new Set(o.endormies);
  const noms = { telephone: "Téléphone", voiture: "Autoradio", pc: "PC" } as const;
  const enceintes = { pour: (g: GenreEnceinte) => ({ nom: noms[g], mac: undefined, get tenuePar() { return tenues[g]; }, get ecoutee() { return !!tenues[g] && !endormies.has(g); }, get presente() { return !!tenues[g] && !endormies.has(g); } }) } as never;
  const arret = new ArretProgramme({ ma, lecteur, log: () => {}, now: () => T });
  defaire.push(() => arret.annule());
  const journal: string[] = [];
  let horloge = T;
  const app = express();
  mountPartout(app, {
    ma, lecteur, enceintes, arret, images: { garderPochette: () => undefined, preparer: () => {}, garder: (x: string) => x, servir: async (x: string) => ({ type: "image/jpeg", corps: Buffer.from(x) }) } as never,
    paroles: new ChercheurParoles({ env: {}, fetch: o.fetch ?? (async () => new Response("[]")) }), ...(o.ecoutes ? { ecoutes: o.ecoutes } : {}),
    dataDir: mkdtempSync(path.join(tmpdir(), "partout-")), corps: express.json({ limit: "64kb" }), log: (l) => journal.push(l),
    qui: (q) => { const x = String(q.headers.x ?? ""); return x === "auto" ? { genre: "voiture", id: x } : x.startsWith("tel") ? { genre: "telephone", id: x } : x === "pc" ? { genre: "pc", id: x } : undefined; },
    reveiller: (g) => (o.reveil ? o.reveil(g) : false), now: () => horloge, attendre: async (ms) => { horloge += ms; },
  });
  const s = app.listen(0);
  defaire.push(() => { s.close(); });
  const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}/musique/partout`;
  return {
    ha, arret, journal, tenues, endormies, etats,
    lis: async (c = "", x = "auto") => { const r = await fetch(base + c, { headers: { x } }); return [r.status, await r.json()] as [number, any]; },
    dis: async (c: string, b: unknown, x = "auto") => { const r = await fetch(base + c, { method: "POST", headers: { x, "content-type": "application/json" }, body: JSON.stringify(b) }); return [r.status, await r.json()] as [number, any]; },
    transferts: () => ha.appels.filter((a) => a.service === "transfer_queue").map((a) => [a.ids[0], a.data.source_player, a.data.auto_play]),
  };
}
const maison = (tel = "playing", auto = "idle", salon = "idle") => [e("salon", "VM son", salon), e("cuisine", "Cuisine"), e("telephone", "Téléphone", tel), e("autoradio", "Autoradio", auto), e("pc", "PC")];

describe("Qui est une enceinte", () => {
  const app = { id: "a", owner: "moi" } as never;
  it("le téléphone d'Igor, l'autoradio et le PC administrateur de son propriétaire, et eux seuls", () => {
    const g = (r: object, a = app) => genreEnceinte({ device: true, ...r } as never, a, "moi");
    expect([g({ phone: "tout", admin: true }), g({ enceinte: true }), g({ bureau: true, admin: true })]).toEqual(["telephone", "voiture", "pc"]);
    expect([g({ admin: true }), g({ bureau: true }), g({ phone: "telecommande", vehicle: true }), g({ son: true }), g({ phone: "tout", admin: true }, { id: "a", owner: "autre" } as never)]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(genreEnceinte({ device: true, enceinte: true } as never, { id: "a" } as never, undefined)).toBeUndefined();
  });
  it("chacune retrouve son entité par son nom", () => {
    const l = maison();
    expect(enceinteParmi({ nom: "Téléphone", mac: undefined } as never)(l)?.entity_id).toBe("media_player.telephone");
    expect(enceinteParmi({ nom: "PC", mac: undefined } as never)(l)?.entity_id).toBe("media_player.pc");
  });
});

describe("Où est la musique", () => {
  it("l'autoradio voit les quatre, et de la maison la seule enceinte par défaut ; ce qui joue ailleurs lui est proposé", async () => {
    const [, r] = await monte(maison()).lis();
    expect(r.enceintes.map((x: any) => [x.genre, x.nom, x.ici, x.present])).toEqual([["telephone", "Téléphone", false, true], ["voiture", "Autoradio", true, true], ["pc", "PC", false, true], ["maison", "Salon", false, true]]);
    expect([r.joue, r.proposer, r.suite]).toEqual([0, 0, "proposer"]);
    expect([r.enceintes[0].titre, r.enceintes[0].position, r.enceintes[0].volume, r.enceintes[3].volume]).toEqual(["Un titre", 92, undefined, 40]);
  });
  it("le téléphone voit toute la maison ; rien n'est proposé à qui joue déjà", async () => {
    const [, r] = await monte(maison()).lis("", "tel");
    expect(r.enceintes.length).toBe(5);
    expect([r.joue, r.proposer]).toEqual([0, undefined]);
  });
  it("une vieille pause n'est plus proposée, une récente l'est, sauf si l'on écoutait ici après", async () => {
    const pause = (depuis: number, auto?: number) => monte([e("telephone", "Téléphone", "paused", {}, depuis), e("autoradio", "Autoradio", auto === undefined ? "idle" : "paused", {}, auto)]).lis().then((x) => x[1].proposer);
    expect(await pause(31 * 60_000)).toBeUndefined();
    expect(await pause(5 * 60_000)).toBe(0);
    expect(await pause(5 * 60_000, 60_000)).toBeUndefined();
    expect(await pause(60_000, 5 * 60_000)).toBe(0);
  });
  it("une pause de plus de trente minutes, lecteur au repos : encore montrée, plus proposée ailleurs", async () => {
    const [, r] = await monte([e("telephone", "Téléphone", "idle", { media_title: "Un titre", media_position: 12 }, 45 * 60_000), e("autoradio", "Autoradio")]).lis();
    expect([r.joue, r.proposer, r.enceintes[0].etat, r.enceintes[0].titre]).toEqual([0, undefined, "pause", "Un titre"]);
  });
  it("un second téléphone ne se croit pas l'enceinte tenue par le premier", async () => {
    const [, r] = await monte(maison()).lis("", "tel2");
    expect(r.enceintes[0].ici).toBe(false);
  });
  it("personne d'autre n'entre", async () => {
    const m = monte(maison());
    expect((await m.lis("", "tablette"))[0]).toBe(403);
    expect((await m.dis("/deplacer", { vers: "pc" }, ""))[0]).toBe(403);
    expect(m.ha.appels).toEqual([]);
  });
});

describe("Déplacer", () => {
  it("de là où elle joue vers ici, avec sa position", async () => {
    const m = monte(maison());
    expect(await m.dis("/deplacer", { vers: "voiture" })).toEqual([200, { ok: true, lecteur: "media_player.autoradio" }]);
    expect(m.transferts()).toEqual([["media_player.autoradio", "media_player.telephone", true]]);
    expect(m.journal.join()).not.toMatch(/Un titre|media_player/);
  });
  it("aucune musique : rien ne part", async () => {
    const m = monte(maison("idle"));
    expect(await m.dis("/deplacer", { vers: "voiture" })).toEqual([409, { ok: false, error: "vide" }]);
    expect(await m.dis("/deplacer", { vers: "voiture", de: "pc" })).toEqual([409, { ok: false, error: "vide" }]);
    expect(m.transferts()).toEqual([]);
  });
  it("l'autoradio n'atteint pas les autres enceintes de la maison", async () => {
    const m = monte(maison());
    expect((await m.dis("/deplacer", { vers: "media_player.cuisine" }))[0]).toBe(404);
    expect((await m.dis("/deplacer", { vers: "media_player.cuisine" }, "tel"))[0]).toBe(200);
    expect((await m.dis("/deplacer", { vers: "media_player.cuisine; x" }, "tel"))[0]).toBe(400);
  });
  it("réveille un téléphone endormi, puis déplace", async () => {
    const etats = maison("unavailable", "playing"); let m: ReturnType<typeof monte>;
    m = monte(etats, { endormies: ["telephone"], reveil: () => { m.endormies.delete("telephone"); etats[2].state = "idle"; return true; } });
    expect((await m.dis("/deplacer", { vers: "telephone" }))[0]).toBe(200);
    expect(m.transferts()).toEqual([["media_player.telephone", "media_player.autoradio", true]]);
  });
  it("un double appui ne déplace qu'une fois ; ce qui joue déjà à l'arrivée n'est pas remplacé par une vieille pause", async () => {
    const m = monte(maison()), appel = m.ha.call.bind(m.ha);
    m.ha.call = async (...x) => { await new Promise((f) => setTimeout(f, 40)); return appel(...x); };
    const r = await Promise.all([m.dis("/deplacer", { vers: "voiture" }), m.dis("/deplacer", { vers: "voiture" })]);
    expect([r.map((x) => x[0]), m.transferts().length]).toEqual([[200, 200], 1]);
    const n = monte(maison("paused", "idle", "playing"));
    expect(await n.dis("/deplacer", { vers: "maison" })).toEqual([200, { ok: true, lecteur: "media_player.salon" }]);
    expect(n.transferts()).toEqual([]);
    expect((await n.dis("/deplacer", { vers: "maison", de: "telephone" }))[0]).toBe(200);
    expect(n.transferts().length).toBe(1);
  });
  it("une source sans file ne se déplace pas ; « maison » n'est jamais une autre pièce", async () => {
    const m = monte(maison(), { reponses: {} });
    expect((await m.dis("/deplacer", { vers: "voiture" }))[1].error).toBe("vide");
    const n = monte(maison("playing", "idle", "unavailable"));
    expect((await n.dis("/deplacer", { vers: "maison" }, "tel"))[1].error).toBe("absente");
    expect(n.transferts()).toEqual([]);
  });
  it("l'autoradio n'apprend pas le nom des pièces groupées", async () => {
    const m = monte([e("salon", "VM son", "playing", { group_members: ["media_player.salon", "media_player.chambre"] }), e("autoradio", "Autoradio")]);
    expect(JSON.stringify((await m.lis())[1])).not.toContain("chambre");
    expect(JSON.stringify((await m.lis("", "tel"))[1])).toContain("chambre");
  });
  it("dit l'appareil absent, sans attendre s'il n'y a personne à réveiller", async () => {
    const m = monte(maison("playing"), { tenues: { telephone: "tel", voiture: "auto" } });
    expect(await m.dis("/deplacer", { vers: "pc" }, "tel")).toEqual([409, { ok: false, error: "absente" }]);
    const n = monte(maison("unavailable", "playing"), { endormies: ["telephone"], reveil: () => true });
    expect(await n.dis("/deplacer", { vers: "telephone" })).toEqual([409, { ok: false, error: "absente" }]);
    expect([...m.transferts(), ...n.transferts()]).toEqual([]);
  });
});

describe("La file", () => {
  const reponses = () => ({ "music_assistant.get_queue": { "media_player.telephone": { items: 4, current_index: 0, shuffle_enabled: false, repeat_mode: "off", current_item: piste(1), next_item: piste(2), queue_items: [piste(2), piste(3), piste(4)] } } });
  it("se lit en entier et se range, sans titre nouveau", async () => {
    const m = monte(maison(), { reponses: reponses() });
    const [, r] = await m.lis("/file?lecteur=media_player.telephone", "tel");
    expect([r.elements.map((x: any) => x.nom), r.total, r.modifiable]).toEqual([["T2", "T3", "T4"], 3, true]);
    const range = (courant: number, ...o: number[]) => m.dis("/file", { lecteur: "media_player.telephone", courant: `deezer://track/${courant}`, ordre: o.map((n) => `deezer://track/${n}`) }, "tel");
    expect((await range(1, 4, 2))[0]).toBe(200);
    const listes = () => m.ha.appels.filter((a) => a.service === "play_media").map((a) => [a.ids[0], a.data.enqueue, ...(a.data.media_id as string[]).map((u) => u.at(-1))]);
    // T2, déjà confié à l'enceinte, est resté en tête : la suite est redonnée sans lui, il ne jouera pas deux fois.
    expect(listes()).toEqual([["media_player.telephone", "replace_next", "4", "2"], ["media_player.telephone", "replace_next", "4"]]);
    const n = m.ha.appels.filter((a) => a.service === "play_media").length;
    expect((await range(1, 9))[1].error).toBe("change");
    expect((await range(2, 3))[1].error).toBe("change");
    expect((await range(1, 2, 2))[1].error).toBe("change");
    expect(m.ha.appels.filter((a) => a.service === "play_media").length).toBe(n);
  });
  it("un Home Assistant plus ancien : le suivant seul, sans la ranger", async () => {
    const r0 = reponses(); delete (r0["music_assistant.get_queue"]["media_player.telephone"] as any).queue_items;
    const [, r] = await monte(maison(), { reponses: r0 }).lis("/file?lecteur=media_player.telephone", "tel");
    expect([r.elements.map((x: any) => x.nom), r.modifiable]).toEqual([["T2"], false]);
  });
  it("l'autoradio ne lit que la sienne", async () => {
    expect((await monte(maison()).lis("/file?lecteur=media_player.telephone"))[0]).toBe(403);
  });
  it("compte les titres en double", () => {
    expect([memeSuite(["a", "a", "b"], ["a", "b", "a"]), memeSuite(["a", "b"], ["a", "a"]), memeSuite(["a"], [])]).toEqual([true, false, true]);
  });
});

describe("Les paroles", () => {
  it("lit les temps, même plusieurs par ligne", () => {
    expect(lireLrc("[ar:X]\n[00:12.50]Deux\n[00:01.2][01:00]Un\nsans temps")).toEqual([{ ms: 1200, texte: "Un" }, { ms: 12_500, texte: "Deux" }, { ms: 60_000, texte: "Un" }]);
  });
  it("ne demande que le titre, prend la bonne durée, et ne redemande pas", async () => {
    const vus: string[] = [];
    const m = monte(maison(), { fetch: (async (u: string) => { vus.push(u); return u.includes("/get?") ? new Response("{}", { status: 404 }) : new Response(JSON.stringify([{ duration: 260, syncedLyrics: "[00:01]Autre" }, { duration: 201, syncedLyrics: "[00:01]Bonne" }])); }) as never });
    const c = "/paroles?lecteur=media_player.telephone";
    expect(await m.lis(c, "tel")).toEqual([200, { titre: "Un titre", lignes: [{ ms: 1000, texte: "Bonne" }], synchro: true }]);
    await m.lis(c, "tel");
    expect(vus.length).toBe(2);
    expect([...new URL(vus[0]).searchParams.keys()].sort()).toEqual(["album_name", "artist_name", "duration", "track_name"]);
  });
  it("les paroles exactes sans temps valent mieux que rien ; une demande sur deux suffit", async () => {
    const p = (get: () => Response, search: () => Response) => new ChercheurParoles({ env: {}, fetch: (async (u: string) => (u.includes("/get?") ? get() : search())) as never }).de({ titre: "a", artiste: "b", album: "c", duree: 100 });
    expect(await p(() => new Response(JSON.stringify({ plainLyrics: "Un" })), () => new Response("[]"))).toEqual({ synchro: false, lignes: [{ texte: "Un" }] });
    expect((await p(() => { throw new Error("réseau"); }, () => new Response(JSON.stringify([{ duration: 100, syncedLyrics: "[00:01]Un" }]))))?.synchro).toBe(true);
    await expect(p(() => { throw new Error("réseau"); }, () => new Response("[]"))).rejects.toThrow();
  });
  it("dit qu'il n'y en a pas ; une panne n'est pas gardée", async () => {
    expect((await monte(maison()).lis("/paroles?lecteur=media_player.telephone", "tel"))[1].error).toBe("sans_paroles");
    let n = 0;
    const p = new ChercheurParoles({ env: {}, fetch: (async () => { n++; throw new Error("réseau"); }) as never });
    await expect(p.de({ titre: "a", artiste: "b" })).rejects.toThrow();
    await expect(p.de({ titre: "a", artiste: "b" })).rejects.toThrow();
    expect(n).toBe(2);
    expect(await new ChercheurParoles({ env: { MUSIQUE_PAROLES: "off" }, fetch: (async () => { throw new Error("jamais"); }) as never }).de({ titre: "a", artiste: "b" })).toBeUndefined();
  });
});

describe("L'arrêt, le réglage et les sélections", () => {
  it("se programme, s'annule, et ne se règle pas depuis la voiture", async () => {
    const m = monte(maison());
    expect((await m.dis("/arret", { minutes: 30 }, "tel"))[1].arret).toEqual({ a: T + 1_800_000 });
    expect((await m.lis())[1].arret).toEqual({ a: T + 1_800_000 });
    expect((await m.dis("/arret", { annuler: true }, "tel"))[1]).toEqual({ ok: true });
    expect((await m.dis("/arret", { fin: true }, "tel"))[1].arret).toEqual({ fin: true });
    expect((await m.dis("/arret", { minutes: 0 }, "tel"))[0]).toBe(400);
    for (const [c, b] of [["/arret", { minutes: 5 }], ["/suite", { suite: "auto" }], ["/selection", { cle: "mois" }]] as const) expect((await m.dis(c, b))[0]).toBe(403);
  });
  it("met en pause partout à l'heure dite", async () => {
    const ha = haSimule({ etats: maison("playing", "idle", "playing") }), ma = new MusicAssistant(ha, {}), l = new Lecteur(ma, async () => {}, () => T);
    const a = new ArretProgramme({ ma, lecteur: l, log: () => {}, now: () => T });
    a.dans(0.0005);
    await new Promise((r) => setTimeout(r, 120));
    expect([a.etat, ha.etats.map((x) => x.state)]).toEqual([undefined, ["paused", "idle", "paused", "idle", "idle"]]);
  });
  it("la fin du titre se suit d'une enceinte à l'autre", async () => {
    let t = T;
    const etats = [e("telephone", "Téléphone", "playing", { media_position: 199.5 }), e("salon", "Salon", "idle")];
    const ha = haSimule({ etats }), ma = new MusicAssistant(ha, {}), l = new Lecteur(ma, async () => {}, () => t);
    const a = new ArretProgramme({ ma, lecteur: l, log: () => {}, now: () => t });
    defaire.push(() => a.annule());
    a.finDuTitre((await l.lire("media_player.telephone", false)).etat);
    Object.assign(etats[0], e("telephone", "Téléphone", "idle"));
    Object.assign(etats[1], e("salon", "Salon", "playing", { media_position: 20 }));
    a.deplace("media_player.salon");
    await new Promise((r) => setTimeout(r, 200));
    expect([a.etat, etats[1].state]).toEqual([{ fin: true }, "playing"]);
  });
  it("la fin du titre passée, un lecteur au repos ne retient pas l'arrêt", async () => {
    let t = T;
    const etats = [e("telephone", "Téléphone", "playing", { media_position: 199.5 })];
    const ha = haSimule({ etats }), ma = new MusicAssistant(ha, {}), l = new Lecteur(ma, async () => {}, () => t);
    const a = new ArretProgramme({ ma, lecteur: l, log: () => {}, now: () => t });
    defaire.push(() => a.annule());
    a.finDuTitre((await l.lire("media_player.telephone", false)).etat);
    Object.assign(etats[0], e("telephone", "Téléphone", "idle", { media_title: "Un titre", media_position: 150 })); t += 60_000;
    await new Promise((r) => setTimeout(r, 300));
    expect(a.etat).toBeUndefined();
  });
  it("Home Assistant muet : l'arrêt est retenté, puis abandonné", async () => {
    let n = 0;
    const etats = maison("playing"), ha = haSimule({ etats }), appel = ha.call.bind(ha);
    ha.call = async (...x) => { if (x[1] === "media_pause" && n++ < 2) throw new Error("muet"); return appel(...x); };
    const ma = new MusicAssistant(ha, {}), a = new ArretProgramme({ ma, lecteur: new Lecteur(ma, async () => {}, () => T), log: () => {}, now: () => T, reessaiMs: 10 });
    a.dans(0.0005);
    await new Promise((r) => setTimeout(r, 200));
    expect([a.etat, etats[2].state, n]).toEqual([undefined, "paused", 3]);
  });
  it("retient « Continuer là où je suis »", async () => {
    const m = monte(maison());
    expect((await m.dis("/suite", { suite: "auto" }, "pc"))[0]).toBe(200);
    expect((await m.lis())[1].suite).toBe("auto");
    expect((await m.dis("/suite", { suite: "toujours" }, "pc"))[0]).toBe(400);
  });
  it("tire les sélections des écoutes, et ne joue qu'elles", async () => {
    let t = T - 3 * 86_400_000;
    const ecoutes = new EcoutesStore({ now: () => t });
    for (let i = 0; i < 9; i++) for (let k = 0; k <= (i === 4 ? 3 : 0); k++) ecoutes.ranger({ titre: `T${i}`, artiste: i % 2 ? "Une voix" : "Un duo", album: null, deezer: String(100 + i), lecteur: "x" });
    ecoutes.ranger({ titre: "Sans numéro", artiste: null, album: null, deezer: null, lecteur: "x" });
    expect(selections(ecoutes, T).map((x) => [x.cle.replace(/\d+/, "N"), x.titre, x.uris.length])).toEqual([["mois", "Le mois en musique", 9], ["comme-N", "Un duo", 1], ["comme-N", "Une voix", 1]]);
    expect(selections(ecoutes, T)[0].uris[0]).toBe("deezer://track/104");
    expect(selections(ecoutes, T + 60 * 86_400_000)).toEqual([]);
    const m = monte(maison(), { ecoutes });
    expect((await m.lis("/selections", "tel"))[1].selections[0]).toEqual({ cle: "mois", titre: "Le mois en musique", sous: "Les titres les plus écoutés", n: 9 });
    expect((await m.dis("/selection", { cle: "mois" }, "tel"))[0]).toBe(200);
    expect(m.ha.appels.at(-1)).toMatchObject({ service: "play_media", ids: ["media_player.telephone"], data: { enqueue: "replace" } });
    expect((await m.dis("/selection", { cle: "comme-999" }, "tel"))[0]).toBe(404);
    ecoutes.fermer(); t = 0;
  });
});
