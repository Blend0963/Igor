import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import type { SiteState } from "./router.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { voitureDeps, type VoitureOptions, type VoitureReglages } from "./app-voiture.js";
import { parseVoitureReglages, relaisWebhook } from "./voiture-relais.js";

// Tout ici est inventé : ni le vrai identifiant du webhook, ni les vraies entités ne sont dans ce dépôt.
const ID_WEBHOOK = "identifiant-invente-0001";
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], notify: true },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
  { name: "tablette", device: true, read: ["light.*"] },
] });
const T0 = 2_000_000_000_000;
const REGLAGES = parseVoitureReglages({
  v: 1, effacer_bouton: "input_button.essai_effacer",
  gestes: { plein: "input_button.essai_plein" },
  carnet: { km: "sensor.essai_km", echeances: [{ nom: "Vidange", reste_km: "sensor.essai_vidange", reste_jours: null }] },
});
const DIAG = { mil: false, codes: [{ code: "P1351", description: "Essai" }], pending: [], incomplete_monitors: [], monitors: [{ name: "Essai", complete: true }], ts: T0 };
const TRIP = { id: 1765000000, active: true, start: T0 - 60_000, end: 0, distance_km: 12.3, paused: false, t0_100: null, eco_score: 80 };
const mesures = (more: Record<string, unknown> = {}) => ({ v: 1, at: T0, available: true, device: "Voiture d'essai", pids: { "0C": 850, "0D": 42, "100": 14.1 }, ...more });
const hex = (n: number) => n.toString(16).padStart(32, "0");
const state = (entity_id: string, s: string, attributes: Record<string, unknown> = {}): SiteState => ({ entity_id, state: s, attributes, last_changed: "", last_updated: "" });

interface Banc { b: Bench; relayes: unknown[]; appels: unknown[][]; lines: string[]; ha: { repond: boolean; states: SiteState[]; panne: boolean }; change?: (s: SiteState) => void; revient?: () => void; abonnements: number; arrets: number }
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

async function banc(voiture: Partial<VoitureOptions> & { sansWebhook?: boolean; sansReglages?: boolean } = {}): Promise<Banc> {
  const x: Banc = { b: undefined as never, relayes: [], appels: [], lines: [], ha: { repond: true, states: [], panne: false }, abonnements: 0, arrets: 0 };
  const { sansWebhook, sansReglages, ...rest } = voiture;
  x.b = await bench(ROLES, {
    log: (l) => x.lines.push(l),
    ha: {
      states: async () => { if (x.ha.panne) throw new Error("panne"); return x.ha.states; },
      call: async (...args: unknown[]) => { if (x.ha.panne) throw new Error("panne"); x.appels.push(args); },
    } as never,
    events: { subscribe: (l, again) => { x.abonnements++; x.change = l; x.revient = again; return () => { x.arrets++; x.change = undefined; }; } },
    voiture: {
      ...(sansWebhook ? {} : { webhook: async (body: unknown) => { if (!x.ha.repond) return false; x.relayes.push(body); return true; } }),
      ...(sansReglages ? {} : { reglages: () => REGLAGES as VoitureReglages }),
      ...rest,
    },
  });
  ouvert = x.b;
  return x;
}
const brut = (text: string) => Buffer.from(text, "utf8");

describe("la voiture : le droit", () => {
  it("403 sans `vehicle` (téléphone administrateur, tablette), journalisé", async () => {
    const x = await banc();
    for (const role of ["telephone", "tablette"]) {
      const d = await x.b.device(role);
      for (const [method, path, body] of [["POST", "/voiture/mesures", mesures()], ["POST", "/voiture/file", { v: 1, id: hex(1), kind: "geste", at: T0, data: { geste: "plein" } }], ["GET", "/voiture/carnet", undefined]] as const) {
        const res = await d(method, path, body);
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ ok: false, error: "not allowed" });
      }
    }
    expect(x.relayes).toEqual([]);
    expect(x.appels).toEqual([]);
    expect(x.lines.filter((l) => l.includes("REFUSÉ"))).toHaveLength(6);
  });
});

describe("POST /voiture/mesures", () => {
  it("relaie le corps d'avant, exactement : sans `v`, avec `ts`", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const res = await car("POST", "/voiture/mesures", mesures({ diag: DIAG, trip: TRIP }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, relaye: true });
    expect(x.relayes).toEqual([{ available: true, ts: T0, device: "Voiture d'essai", pids: { "0C": 850, "0D": 42, "100": 14.1 }, diag: DIAG, trip: TRIP }]);
    await car("POST", "/voiture/mesures", mesures({ available: false, pids: {} }));
    expect(x.relayes[1]).toEqual({ available: false, ts: T0, device: "Voiture d'essai", pids: {} });
  });
  it("refuse une forme fausse (400) sans rien relayer", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const faux: unknown[] = [
      mesures({ autre: 1 }),
      mesures({ v: 2 }),
      { ...mesures(), v: undefined },
      mesures({ pids: { "0c": 1 } }),
      mesures({ pids: { "0C0C0": 1 } }),
      mesures({ pids: { RPM: 1 } }),
      mesures({ pids: { "0C": "850" } }),
      mesures({ pids: { "0C": null } }),
      mesures({ pids: { "0C": 1e7 + 1 } }),
      mesures({ pids: Object.fromEntries(Array.from({ length: 97 }, (_, i) => [(i + 16).toString(16).toUpperCase().padStart(2, "0"), i])) }),
      mesures({ device: "" }),
      mesures({ device: "x".repeat(41) }),
      mesures({ at: T0 + 25 * 3_600_000 }),
      mesures({ at: T0 - 25 * 3_600_000 }),
      mesures({ at: "maintenant" }),
      mesures({ diag: { ...DIAG, codes: [{ code: "X0000", description: "" }] } }),
      mesures({ diag: { ...DIAG, codes: [{ code: "P1351", description: "x".repeat(201) }] } }),
      mesures({ diag: { ...DIAG, pending: Array.from({ length: 41 }, () => ({ code: "P0001", description: "" })) } }),
      mesures({ diag: { ...DIAG, monitors: Array.from({ length: 21 }, () => ({ name: "x", complete: true })) } }),
      mesures({ diag: { ...DIAG, autre: 1 } }),
      // Les caractères de contrôle sont refusés dans tous les textes, comme dans `device`.
      mesures({ device: "Voiture\nd'essai" }),
      mesures({ diag: { ...DIAG, codes: [{ code: "P1351", description: "Essai\u0000" }] } }),
      mesures({ diag: { ...DIAG, pending: [{ code: "P1351", description: "Essai\u001b[2J" }] } }),
      mesures({ diag: { ...DIAG, incomplete_monitors: ["Essai\r\nautre"] } }),
      mesures({ diag: { ...DIAG, monitors: [{ name: "Essai\u0085", complete: true }] } }),
      mesures({ diag: { ...DIAG, last_clear: { success: true, message: "Fait\u007f", ts: T0 } } }),
      mesures({ trip: { ...TRIP, id: -1 } }),
      mesures({ trip: { ...TRIP, id: 1.5 } }),
      mesures({ trip: { ...TRIP, distance_km: "loin" } }),
      mesures({ trip: { ...TRIP, active: 1 } }),
      mesures({ trip: { ...TRIP, "Clé": 1 } }),
      [mesures()],
    ];
    for (const body of faux) {
      const res = await car("POST", "/voiture/mesures", body);
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "requête refusée" });
    }
    // Une valeur non finie (1e999 se lit « Infinity ») et un corps qui n'est pas du JSON.
    expect((await car("POST", "/voiture/mesures", brut(JSON.stringify(mesures()).replace("850", "1e999")), "application/json")).status).toBe(400);
    expect((await car("POST", "/voiture/mesures", brut("{pas du json"), "application/json")).status).toBe(400);
    expect(x.relayes).toEqual([]);
    // 96 mesures passent.
    const plein = mesures({ pids: Object.fromEntries(Array.from({ length: 96 }, (_, i) => [(i + 16).toString(16).toUpperCase().padStart(2, "0"), i])) });
    expect((await car("POST", "/voiture/mesures", plein)).status).toBe(200);
  });
  it("refuse un corps de 13 Ko (400), accepte le même sous 12 Ko", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const codes = (n: number) => Array.from({ length: n }, () => ({ code: "P0001", description: "d".repeat(200) }));
    const gros = mesures({ diag: { ...DIAG, codes: codes(40), pending: codes(15) } });
    const taille = Buffer.byteLength(JSON.stringify(gros));
    expect(taille).toBeGreaterThan(12 * 1024);
    expect(taille).toBeLessThan(16 * 1024);
    expect((await car("POST", "/voiture/mesures", gros)).status).toBe(400);
    const moins = mesures({ diag: { ...DIAG, codes: codes(40), pending: codes(5) } });
    expect(Buffer.byteLength(JSON.stringify(moins))).toBeLessThan(12 * 1024);
    expect((await car("POST", "/voiture/mesures", moins)).status).toBe(200);
    expect(x.relayes).toHaveLength(1);
  });
  it("une par seconde, rafale de trois : 429 au-delà, par appareil", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const autre = await x.b.device("autoradio", "Autre");
    const envoie = async (d: Send) => (await d("POST", "/voiture/mesures", mesures({ at: T0 }))).status;
    expect([await envoie(car), await envoie(car), await envoie(car)]).toEqual([200, 200, 200]);
    const res = await car("POST", "/voiture/mesures", mesures());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, error: "too soon" });
    expect(await envoie(autre)).toBe(200);
    x.b.advance(1000);
    expect([await envoie(car), await envoie(car)]).toEqual([200, 429]);
    x.b.advance(60_000);
    expect([await envoie(car), await envoie(car), await envoie(car), await envoie(car)]).toEqual([200, 200, 200, 429]);
  });
  it("sans webhook réglé, ou si Home Assistant ne répond pas : 200 et `relaye: false`", async () => {
    const sans = await banc({ sansWebhook: true });
    const res = await (await sans.b.device("autoradio"))("POST", "/voiture/mesures", mesures());
    expect([res.status, await res.json()]).toEqual([200, { ok: true, relaye: false }]);
    sans.b.close();
    const x = await banc();
    x.ha.repond = false;
    const muet = await (await x.b.device("autoradio"))("POST", "/voiture/mesures", mesures());
    expect([muet.status, await muet.json()]).toEqual([200, { ok: true, relaye: false }]);
  });
  it("l'identifiant du webhook n'est dans aucune réponse ni aucune ligne du journal ; le journal ne garde aucune mesure", async () => {
    const lines: string[] = [];
    const dataDir = mkdtempSync(join(tmpdir(), "voiture-"));
    const deps = voitureDeps({ env: { VOITURE_WEBHOOK_ID: ID_WEBHOOK }, haUrl: "http://ha.example", dataDir, log: (l: string) => lines.push(l) } as never);
    expect(deps.webhook).toBeTypeOf("function");
    expect(deps.dossier).toBe(dataDir);
    const urls: string[] = [];
    let mode: "ok" | "refus" | "panne" = "ok";
    const fauxFetch = (async (url: string) => {
      urls.push(url);
      if (mode === "panne") throw new Error(`connexion refusée vers ${url}`);
      return new Response(`écho ${url}`, { status: mode === "ok" ? 200 : 404 });
    }) as never;
    const x = await banc({ webhook: relaisWebhook("http://ha.example", ID_WEBHOOK, fauxFetch) });
    const car = await x.b.device("autoradio");
    const textes: string[] = [];
    for (mode of ["ok", "refus", "panne"] as const) {
      textes.push(await (await car("POST", "/voiture/mesures", mesures({ diag: DIAG, trip: TRIP }))).text());
      textes.push(await (await car("POST", "/voiture/file", { v: 1, id: hex(urls.length), kind: "defauts", at: T0, data: { device: "Voiture d'essai", diag: DIAG } })).text());
      x.b.advance(5000);
    }
    expect(urls).toHaveLength(6);
    expect(urls[0]).toContain(ID_WEBHOOK);
    const tout = [...textes, ...x.lines, ...lines].join("\n");
    expect(tout).not.toContain(ID_WEBHOOK);
    expect(tout).not.toContain("ha.example");
    expect(x.lines.join("\n").split(car.id).join("<id>")).not.toMatch(/850|14\.1|P1351|Voiture d'essai|12\.3/);
    // Un identifiant mal formé n'est ni utilisé ni cité.
    const mauvais: string[] = [];
    expect(voitureDeps({ env: { VOITURE_WEBHOOK_ID: "mal formé / secret" }, haUrl: "http://ha.example", log: (l: string) => mauvais.push(l) } as never).webhook).toBeUndefined();
    expect(voitureDeps({ env: {}, haUrl: "http://ha.example", log: (l: string) => mauvais.push(l) } as never)).toEqual({});
    expect(mauvais.join("\n")).not.toContain("secret");
  });
  it("sans identifiant de webhook, relaie par l'événement igor_voiture avec le jeton du cœur ; un webhook réglé reste prioritaire", async () => {
    const lines: string[] = [];
    const par = voitureDeps({ env: { HA_TOKEN: "jeton-du-coeur-0123456789" }, haUrl: "http://ha.example", log: (l: string) => lines.push(l) } as never);
    expect(par.webhook).toBeTypeOf("function");
    expect(lines.join("\n")).toContain("événement igor_voiture");
    expect(lines.join("\n")).not.toContain("jeton-du-coeur");
    const urls: string[] = [];
    const fauxFetch = (async (url: string) => { urls.push(url); return new Response("", { status: 200 }); }) as never;
    const orig = globalThis.fetch; globalThis.fetch = fauxFetch;
    try {
      await voitureDeps({ env: { HA_TOKEN: "jeton-du-coeur-0123456789" }, haUrl: "http://ha.example", log: () => {} } as never).webhook!({ a: 1 });
      await voitureDeps({ env: { HA_TOKEN: "jeton-du-coeur-0123456789", VOITURE_WEBHOOK_ID: ID_WEBHOOK }, haUrl: "http://ha.example", log: () => {} } as never).webhook!({ a: 1 });
    } finally { globalThis.fetch = orig; }
    expect(urls).toEqual(["http://ha.example/api/events/igor_voiture", `http://ha.example/api/webhook/${ID_WEBHOOK}`]);
    // Un identifiant mal formé : ni webhook ni événement (on ne change pas de chemin en silence).
    expect(voitureDeps({ env: { HA_TOKEN: "jeton-du-coeur-0123456789", VOITURE_WEBHOOK_ID: "mal formé" }, haUrl: "http://ha.example", log: () => {} } as never).webhook).toBeUndefined();
  });
});

describe("POST /voiture/file", () => {
  const element = (n: number, kind: string, data: unknown, more: Record<string, unknown> = {}) => ({ v: 1, id: hex(n), kind, at: T0, heure_douteuse: false, data, ...more });
  const FERME = { ...TRIP, active: false, end: T0 };

  it("relaie un trajet, des défauts, un effacement, dans le format d'avant", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const clear = { ...DIAG, last_clear: { success: true, message: "Fait", ts: T0 } };
    const at = T0 - 3 * 86_400_000; // un trajet arrive parfois des jours après
    expect(await (await car("POST", "/voiture/file", element(1, "trajet", { device: "Voiture d'essai", trip: FERME }, { at, heure_douteuse: true }))).json()).toEqual({ ok: true, deja: false });
    expect(await (await car("POST", "/voiture/file", element(2, "defauts", { device: "Voiture d'essai", diag: DIAG }))).json()).toEqual({ ok: true, deja: false });
    expect(await (await car("POST", "/voiture/file", element(3, "effacement", { device: "Voiture d'essai", diag: clear }))).json()).toEqual({ ok: true, deja: false });
    // Trois jours de retard, horloge sûre : l'heure de l'autoradio est gardée.
    expect(await (await car("POST", "/voiture/file", element(4, "trajet", { device: "Voiture d'essai", trip: { ...FERME, id: FERME.id + 1 } }, { at }))).json()).toEqual({ ok: true, deja: false });
    expect(x.relayes).toEqual([
      // Heure douteuse : daté à la réception.
      { available: false, ts: T0, device: "Voiture d'essai", pids: {}, trip: FERME },
      { available: false, ts: T0, device: "Voiture d'essai", pids: {}, diag: DIAG },
      { available: false, ts: T0, device: "Voiture d'essai", pids: {}, diag: clear },
      { available: false, ts: at, device: "Voiture d'essai", pids: {}, trip: { ...FERME, id: FERME.id + 1 } },
    ]);
    expect(x.lines.filter((l) => l.includes("défauts effacés depuis l'autoradio"))).toHaveLength(1);
  });
  it("une heure à plus de 30 jours de celle du site, dans un sens ou dans l'autre, est remplacée par celle de la réception", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const clear = { ...DIAG, last_clear: { success: true, message: "Fait", ts: T0 } };
    const MOIS = 30 * 86_400_000;
    const envois: Array<[string, unknown, number]> = [
      ["trajet", { device: "Voiture d'essai", trip: FERME }, T0 - MOIS - 1],
      ["defauts", { device: "Voiture d'essai", diag: DIAG }, T0 + MOIS + 1],
      ["effacement", { device: "Voiture d'essai", diag: clear }, 0],
      ["defauts", { device: "Voiture d'essai", diag: DIAG }, T0 - MOIS],
    ];
    for (const [i, [kind, data, at]] of envois.entries()) expect((await car("POST", "/voiture/file", element(40 + i, kind, data, { at }))).status).toBe(200);
    expect(x.relayes.map((r) => (r as { ts: number }).ts)).toEqual([T0, T0, T0, T0 - MOIS]);
  });
  it("un identifiant déjà traité n'est pas relayé deux fois (`deja: true`), même après un redémarrage du site", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "voiture-"));
    const x = await banc({ dossier });
    const car = await x.b.device("autoradio");
    const body = element(7, "trajet", { device: "Voiture d'essai", trip: FERME });
    expect(await (await car("POST", "/voiture/file", body)).json()).toEqual({ ok: true, deja: false });
    expect(await (await car("POST", "/voiture/file", body)).json()).toEqual({ ok: true, deja: true });
    // Le même identifiant avec un autre contenu : toujours « déjà ».
    expect(await (await car("POST", "/voiture/file", element(7, "geste", { geste: "plein" }))).json()).toEqual({ ok: true, deja: true });
    expect(x.relayes).toHaveLength(1);
    expect(x.appels).toHaveLength(0);
    x.b.close();
    const y = await banc({ dossier });
    expect(await (await (await y.b.device("autoradio"))("POST", "/voiture/file", body)).json()).toEqual({ ok: true, deja: true });
    expect(y.relayes).toHaveLength(0);
  });
  it("502 quand la maison ne répond pas : rien n'est noté « traité », l'élément repasse ensuite", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    x.ha.repond = false;
    x.ha.panne = true;
    const trajet = element(8, "trajet", { device: "Voiture d'essai", trip: FERME });
    const geste = element(9, "geste", { geste: "plein" });
    for (const body of [trajet, geste]) {
      const res = await car("POST", "/voiture/file", body);
      expect([res.status, await res.json()]).toEqual([502, { ok: false, error: "maison injoignable" }]);
    }
    x.ha.repond = true;
    x.ha.panne = false;
    expect(await (await car("POST", "/voiture/file", trajet)).json()).toEqual({ ok: true, deja: false });
    expect(await (await car("POST", "/voiture/file", geste)).json()).toEqual({ ok: true, deja: false });
    expect(x.relayes).toHaveLength(1);
    expect(x.appels).toEqual([["input_button", "press", ["input_button.essai_plein"], {}]]);
  });
  it("503 « non réglé » sans webhook (relais) ou sans voiture.json (geste) : rien n'est noté", async () => {
    const x = await banc({ sansWebhook: true, sansReglages: true });
    const car = await x.b.device("autoradio");
    for (const body of [element(10, "trajet", { device: "Voiture d'essai", trip: FERME }), element(11, "geste", { geste: "plein" })]) {
      for (let i = 0; i < 2; i++) {
        const res = await car("POST", "/voiture/file", body);
        expect([res.status, await res.json()]).toEqual([503, { ok: false, error: "non réglé" }]);
      }
    }
  });
  it("un geste appuie sur le bouton réglé, et seulement lui ; inconnu 404 ; de plus de 24 h 409", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    expect(await (await car("POST", "/voiture/file", element(20, "geste", { geste: "plein" }))).json()).toEqual({ ok: true, deja: false });
    expect(x.appels).toEqual([["input_button", "press", ["input_button.essai_plein"], {}]]);
    expect(x.relayes).toEqual([]);
    for (const geste of ["vidange", "klaxon", "input_button.essai_plein", "__proto__"]) {
      const res = await car("POST", "/voiture/file", element(21, "geste", { geste }));
      expect([res.status, await res.json()]).toEqual([404, { ok: false, error: "geste inconnu" }]);
    }
    const vieux = await car("POST", "/voiture/file", element(22, "geste", { geste: "plein" }, { at: T0 - 25 * 3_600_000 }));
    expect([vieux.status, await vieux.json()]).toEqual([409, { ok: false, error: "trop tard" }]);
    expect((await car("POST", "/voiture/file", element(23, "geste", { geste: "plein" }, { at: T0 - 23 * 3_600_000 }))).status).toBe(200);
    expect(x.appels).toHaveLength(2);
  });
  it("un geste dont l'heure est douteuse est daté à la réception : fait une fois, jamais 409", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    // L'horloge de l'autoradio était fausse hors ligne : des années d'écart, dans un sens ou l'autre.
    for (const [n, at] of [[30, 0], [31, T0 - 400 * 86_400_000], [32, T0 + 30 * 86_400_000]] as const) {
      const res = await car("POST", "/voiture/file", element(n, "geste", { geste: "plein" }, { at, heure_douteuse: true }));
      expect([res.status, await res.json()]).toEqual([200, { ok: true, deja: false }]);
    }
    expect(x.appels).toHaveLength(3);
    // Rejoué : déjà fait, le bouton n'est pas pressé de nouveau.
    expect(await (await car("POST", "/voiture/file", element(30, "geste", { geste: "plein" }, { at: 0, heure_douteuse: true }))).json()).toEqual({ ok: true, deja: true });
    expect(x.appels).toHaveLength(3);
    expect(x.lines.filter((l) => l.includes("daté à la réception"))).toHaveLength(3);
    // Le reste des verrous tient : geste inconnu 404, heure sûre et vieille 409.
    expect((await car("POST", "/voiture/file", element(33, "geste", { geste: "klaxon" }, { at: 0, heure_douteuse: true }))).status).toBe(404);
    expect((await car("POST", "/voiture/file", element(34, "geste", { geste: "plein" }, { at: T0 - 25 * 3_600_000, heure_douteuse: false }))).status).toBe(409);
    expect(x.appels).toHaveLength(3);
  });
  it("un bouton réglé qui ne serait pas un input_button n'est jamais pressé", async () => {
    const x = await banc({ reglages: () => ({ v: 1, gestes: { plein: "lock.essai_porte" } }) });
    const car = await x.b.device("autoradio");
    expect((await car("POST", "/voiture/file", element(24, "geste", { geste: "plein" }))).status).toBe(404);
    expect(x.appels).toEqual([]);
  });
  it("refuse une forme fausse (400)", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const faux: unknown[] = [
      { ...element(30, "geste", { geste: "plein" }), id: "court" },
      { ...element(30, "geste", { geste: "plein" }), id: hex(30).toUpperCase().replace(/0/g, "A") },
      element(30, "klaxon", {}),
      element(30, "geste", { geste: "plein" }, { v: 2 }),
      element(30, "geste", { geste: "plein" }, { autre: 1 }),
      element(30, "geste", { geste: "plein", entity_id: "lock.essai_porte" }),
      element(30, "geste", { geste: 5 }),
      element(30, "geste", "plein"),
      element(30, "trajet", { device: "Voiture d'essai", trip: TRIP }), // encore en cours
      element(30, "trajet", { device: "Voiture d'essai" }),
      element(30, "trajet", { device: "Voiture d'essai", trip: FERME, diag: DIAG }),
      element(30, "defauts", { device: "Voiture d'essai", diag: { ...DIAG, codes: [{ code: "p1351", description: "" }] } }),
      element(30, "effacement", { device: "Voiture d'essai", diag: DIAG }), // sans compte rendu
      element(30, "effacement", { device: "Voiture d'essai", diag: { ...DIAG, last_clear: { success: true, message: "Fait\nautre", ts: T0 } } }),
      element(30, "defauts", { device: "Voiture d'essai", diag: { ...DIAG, codes: [{ code: "P1351", description: "Essai\tautre" }] } }),
      element(30, "defauts", { device: "Voiture d'essai", diag: DIAG }, { at: -1 }),
    ];
    for (const body of faux) {
      const res = await car("POST", "/voiture/file", body);
      expect(res.status, JSON.stringify(body).slice(0, 120)).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "requête refusée" });
    }
    const gros = element(31, "defauts", { device: "Voiture d'essai", diag: { ...DIAG, codes: Array.from({ length: 40 }, () => ({ code: "P0001", description: "d".repeat(200) })), pending: Array.from({ length: 15 }, () => ({ code: "P0001", description: "d".repeat(200) })) } });
    expect((await car("POST", "/voiture/file", gros)).status).toBe(400);
    expect(x.relayes).toEqual([]);
    expect(x.appels).toEqual([]);
  });
  it("30 par minute", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    for (let i = 0; i < 30; i++) expect((await car("POST", "/voiture/file", element(100 + i, "defauts", { device: "Voiture d'essai", diag: DIAG }))).status).toBe(200);
    const res = await car("POST", "/voiture/file", element(200, "defauts", { device: "Voiture d'essai", diag: DIAG }));
    expect([res.status, await res.json()]).toEqual([429, { ok: false, error: "too soon" }]);
    x.b.advance(61_000);
    expect((await car("POST", "/voiture/file", element(200, "defauts", { device: "Voiture d'essai", diag: DIAG }))).status).toBe(200);
  });
});

describe("un effacement sans relevé", () => {
  const element = (n: number, data: unknown) => ({ v: 1, id: hex(n), kind: "effacement", at: T0, heure_douteuse: false, data });
  it("est accepté sans `diag` ou avec `diag: null`, noté une fois, et rien ne part vers la maison", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    expect(await (await car("POST", "/voiture/file", element(40, { device: "Voiture d'essai" }))).json()).toEqual({ ok: true, deja: false });
    expect(await (await car("POST", "/voiture/file", element(41, { device: "Voiture d'essai", diag: null }))).json()).toEqual({ ok: true, deja: false });
    expect(await (await car("POST", "/voiture/file", element(40, { device: "Voiture d'essai" }))).json()).toEqual({ ok: true, deja: true });
    // Aucun relevé inventé : ni listes vides (« 0 code »), ni envoi sans relevé (qui éteindrait les capteurs de défauts).
    expect(x.relayes).toEqual([]);
    expect(x.appels).toEqual([]);
    expect(x.lines.filter((l) => l.includes("effacement sans relevé")).length).toBe(2);
  });
  it("est accepté même sans relais réglé ou maison injoignable (il n'y a rien à relayer)", async () => {
    const sans = await banc({ sansWebhook: true });
    expect(await (await (await sans.b.device("autoradio"))("POST", "/voiture/file", element(42, { device: "Voiture d'essai" }))).json()).toEqual({ ok: true, deja: false });
    sans.b.close();
    const x = await banc();
    x.ha.repond = false;
    expect(await (await (await x.b.device("autoradio"))("POST", "/voiture/file", element(43, { device: "Voiture d'essai", diag: null }))).json()).toEqual({ ok: true, deja: false });
  });
  it("un relevé donné doit toujours porter son compte rendu ; les autres genres exigent toujours le leur", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    for (const body of [
      element(44, { device: "Voiture d'essai", diag: DIAG }),
      element(44, { device: "Voiture d'essai", diag: {} }),
      element(44, { diag: null }),
      { ...element(44, { device: "Voiture d'essai" }), kind: "defauts" },
      { ...element(44, { device: "Voiture d'essai", diag: null }), kind: "defauts" },
    ]) {
      expect((await car("POST", "/voiture/file", body)).status).toBe(400);
    }
    expect(x.relayes).toEqual([]);
  });
});

describe("GET /voiture/carnet", () => {
  it("rend le carnet lu dans Home Assistant ; un champ illisible vaut null", async () => {
    const x = await banc();
    x.ha.states = [state("sensor.essai_km", "123456"), state("sensor.essai_vidange", "unavailable")];
    const res = await (await x.b.device("autoradio"))("GET", "/voiture/carnet");
    expect(res.status).toBe(200);
    const texte = await res.text();
    expect(JSON.parse(texte)).toEqual({
      ok: true, at: T0, km: 123456, correction: null,
      echeances: [{ nom: "Vidange", reste_km: null, reste_jours: null, etat: "ok" }],
      carburant: { mois_eur: null, mois: [], pleins: [] }, dernier_trajet: null, gestes: ["plein"],
      vehicule: null, recalage: false, plein: false, meteo: null,
    });
    expect(texte).not.toMatch(/sensor\.|input_button\./);
  });
  it("ajoute la météo là où est la voiture et le véhicule ; une météo en panne ne bloque pas le carnet", async () => {
    const vehicule = { nom: "Voiture d'essai 2.0", chevaux: 136 };
    let panne = false;
    let demandes = 0;
    const x = await banc({
      reglages: () => parseVoitureReglages({ v: 1, carnet: { km: "sensor.essai_km" }, vehicule }),
      meteo: async () => { demandes++; if (panne) throw new Error("igor-geo en panne"); return { temp: 12, condition: "cloudy", bientot: "pluie vers 15 h" }; },
    });
    x.ha.states = [state("sensor.essai_km", "123456")];
    const car = await x.b.device("autoradio");
    const res = await car("GET", "/voiture/carnet");
    expect([res.status, await res.json()]).toEqual([200, expect.objectContaining({ ok: true, km: 123456, vehicule, meteo: { temp: 12, condition: "cloudy", bientot: "pluie vers 15 h" } })]);
    panne = true;
    const sans = await car("GET", "/voiture/carnet");
    expect([sans.status, await sans.json()]).toEqual([200, expect.objectContaining({ ok: true, km: 123456, vehicule, meteo: null })]);
    // Un rôle sans la voiture ne fait rien demander à igor-geo.
    expect((await (await x.b.device("tablette"))("GET", "/voiture/carnet")).status).toBe(403);
    expect(demandes).toBe(2);
  });
  it("voitureDeps branche la météo quand igor-geo est réglé, et seulement alors", async () => {
    const appels: string[] = [];
    const geo = { enabled: true, internal: async (_m: string, path: string) => { appels.push(path); return { status: 200, body: { ok: true, condition: "sunny", temperature: 20.4, prochainement: "" } }; } };
    const deps = voitureDeps({ env: {}, haUrl: "http://ha.example", geo, log: () => {} } as never);
    expect(await deps.meteo?.()).toEqual({ temp: 20, condition: "sunny", bientot: "" });
    expect(appels).toEqual(["/geo/weather/car"]);
    expect(voitureDeps({ env: {}, haUrl: "http://ha.example", geo: { enabled: false }, log: () => {} } as never).meteo).toBeUndefined();
  });
  it("503 sans voiture.json, 502 si Home Assistant ne répond pas, 429 au-delà de 30 par minute", async () => {
    const sans = await banc({ sansReglages: true });
    const r503 = await (await sans.b.device("autoradio"))("GET", "/voiture/carnet");
    expect([r503.status, await r503.json()]).toEqual([503, { ok: false, error: "non réglé" }]);
    sans.b.close();
    const x = await banc();
    const car = await x.b.device("autoradio");
    x.ha.panne = true;
    const r502 = await car("GET", "/voiture/carnet");
    expect([r502.status, await r502.json()]).toEqual([502, { ok: false, error: "maison injoignable" }]);
    x.ha.panne = false;
    for (let i = 0; i < 29; i++) expect((await car("GET", "/voiture/carnet")).status).toBe(200);
    expect((await car("GET", "/voiture/carnet")).status).toBe(429);
  });
});

describe("l'ordre « obd »", () => {
  const ordres = (x: Banc, d: Send) => x.b.messages.pending(d.id).filter((o) => o.event === "ordre").map((o) => `${o.data.kind}:${o.data.value}`);
  const pression = (age: number) => state("input_button.essai_effacer", new Date(T0 - age).toISOString());
  const tick = () => new Promise((r) => setTimeout(r, 10));

  it("part à l'autoradio sur une pression de moins de 2 min, pas sur une vieille, jamais au téléphone", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const phone = await x.b.device("telephone");
    // Tant que l'autoradio n'a rien envoyé, le site n'écoute pas.
    expect(x.abonnements).toBe(0);
    await car("POST", "/voiture/mesures", mesures());
    expect(x.abonnements).toBe(1);
    x.change!(pression(3 * 60_000));
    expect(ordres(x, car)).toEqual([]);
    x.change!(state("input_button.essai_autre", new Date(T0).toISOString()));
    x.change!(state("input_button.essai_effacer", "unknown"));
    expect(ordres(x, car)).toEqual([]);
    x.change!(pression(30_000));
    expect(ordres(x, car)).toEqual(["obd:effacer"]);
    expect(ordres(x, phone)).toEqual([]);
    // La même pression vue deux fois ne donne pas deux ordres.
    x.change!(pression(30_000));
    expect(ordres(x, car)).toEqual(["obd:effacer"]);
    expect(x.lines.join("\n")).not.toContain("essai_effacer");
  });
  it("une pression faite juste avant que la voiture n'envoie, ou pendant une coupure, est rattrapée", async () => {
    const x = await banc();
    x.ha.states = [pression(60_000)];
    const car = await x.b.device("autoradio");
    await car("POST", "/voiture/mesures", mesures());
    await tick();
    expect(ordres(x, car)).toEqual(["obd:effacer"]);
    x.b.advance(60_000);
    x.ha.states = [state("input_button.essai_effacer", new Date(T0 + 50_000).toISOString())];
    x.revient!();
    await tick();
    expect(ordres(x, car)).toEqual(["obd:effacer", "obd:effacer"]);
  });
  it("le site cesse d'écouter 5 min après les dernières mesures, et reprend aux suivantes", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    await car("POST", "/voiture/mesures", mesures());
    const change = x.change!;
    x.b.advance(5 * 60_000 + 1);
    change(state("input_button.essai_effacer", new Date(T0 + 5 * 60_000).toISOString()));
    expect(x.arrets).toBe(1);
    expect(ordres(x, car)).toEqual([]);
    await car("POST", "/voiture/mesures", mesures({ at: T0 + 5 * 60_000 }));
    expect(x.abonnements).toBe(2);
  });
  it("sans bouton réglé, le site n'écoute rien", async () => {
    const x = await banc({ sansReglages: true });
    await (await x.b.device("autoradio"))("POST", "/voiture/mesures", mesures());
    expect(x.abonnements).toBe(0);
  });
});

describe("le journal des pannes de la voiture (`docker logs igor | grep '[voiture]'`)", () => {
  const FERME = { ...TRIP, active: false, end: T0 };
  const fileEl = (n: number, kind: string, data: unknown) => ({ v: 1, id: hex(n), kind, at: T0, data });
  const lignes = (x: Banc, mot: string) => x.lines.filter((l) => l.startsWith("[voiture]") && l.includes(mot));

  it("dit chaque cause avec l'appareil, au plus une ligne par minute et par cause, puis combien ont été tues", async () => {
    const x = await banc({ sansWebhook: true, sansReglages: true });
    const car = await x.b.device("autoradio");
    for (let i = 0; i < 3; i++) expect((await car("POST", "/voiture/file", fileEl(1, "trajet", { device: "Voiture d'essai", trip: FERME }))).status).toBe(503);
    expect(lignes(x, "relais absent")).toEqual([`[voiture] ${car.id} : file (trajet) 503 « non réglé » : relais absent (VOITURE_WEBHOOK_ID mal formé, ou ni webhook ni jeton de Home Assistant)`]);
    expect((await car("POST", "/voiture/file", fileEl(2, "geste", { geste: "plein" }))).status).toBe(503);
    expect(lignes(x, "geste")).toEqual([`[voiture] ${car.id} : file (geste) 503 « non réglé » : voiture.json absent ou illisible`]);
    expect((await car("GET", "/voiture/carnet")).status).toBe(503);
    expect(lignes(x, "carnet")).toEqual([`[voiture] ${car.id} : carnet 503 « non réglé » : voiture.json absent ou illisible`]);
    expect((await car("POST", "/voiture/mesures", mesures())).status).toBe(200);
    expect(lignes(x, "mesures")).toEqual([`[voiture] ${car.id} : mesures non relayées : relais absent (VOITURE_WEBHOOK_ID mal formé, ou ni webhook ni jeton de Home Assistant)`]);
    x.b.advance(60_000);
    expect((await car("POST", "/voiture/file", fileEl(1, "trajet", { device: "Voiture d'essai", trip: FERME }))).status).toBe(503);
    expect(lignes(x, "relais absent").at(-1)).toBe(`[voiture] ${car.id} : file (trajet) 503 « non réglé » : relais absent (VOITURE_WEBHOOK_ID mal formé, ou ni webhook ni jeton de Home Assistant) (2 de plus tues depuis la ligne précédente)`);
  });

  it("502 « maison injoignable » : le webhook (avec la raison, jamais l'adresse), les états, le bouton", async () => {
    let raison = "HTTP 404";
    const x = await banc({ webhookPanne: () => raison });
    const car = await x.b.device("autoradio");
    x.ha.repond = false;
    x.ha.panne = true;
    expect((await car("POST", "/voiture/file", fileEl(3, "defauts", { device: "Voiture d'essai", diag: DIAG }))).status).toBe(502);
    expect(lignes(x, "(defauts)")).toEqual([`[voiture] ${car.id} : file (defauts) 502 « maison injoignable » : le webhook de Home Assistant n'a pas répondu (HTTP 404)`]);
    raison = "délai dépassé";
    expect(await (await car("POST", "/voiture/mesures", mesures())).json()).toEqual({ ok: true, relaye: false });
    expect(lignes(x, "mesures")).toEqual([`[voiture] ${car.id} : mesures non relayées : le webhook de Home Assistant n'a pas répondu (délai dépassé)`]);
    expect((await car("POST", "/voiture/file", fileEl(4, "geste", { geste: "plein" }))).status).toBe(502);
    expect(lignes(x, "geste")).toEqual([`[voiture] ${car.id} : file (geste) 502 « maison injoignable » : Home Assistant n'a pas pressé le bouton`]);
    expect((await car("GET", "/voiture/carnet")).status).toBe(502);
    expect(lignes(x, "carnet")).toEqual([`[voiture] ${car.id} : carnet 502 « maison injoignable » : les états de Home Assistant n'ont pas été lus`]);
    // Rien du contenu : ni mesure, ni défaut, ni entité, ni nom de voiture.
    expect(x.lines.join("\n")).not.toMatch(/\b850\b|P1351|Voiture d'essai|input_button|sensor\.|essai_/);
  });

  it("le carnet sans bloc « carnet », et le carnet rendu sans météo", async () => {
    const sansCarnet = await banc({ reglages: () => ({ v: 1, gestes: {} }) as VoitureReglages });
    const c1 = await sansCarnet.b.device("autoradio");
    expect((await c1("GET", "/voiture/carnet")).status).toBe(503);
    expect(lignes(sansCarnet, "carnet")).toEqual([`[voiture] ${c1.id} : carnet 503 « non réglé » : voiture.json n'a pas de bloc « carnet »`]);
    sansCarnet.b.close();
    const sansGeo = await banc();
    const c2 = await sansGeo.b.device("autoradio");
    expect((await c2("GET", "/voiture/carnet")).status).toBe(200);
    expect(lignes(sansGeo, "météo")).toEqual([`[voiture] ${c2.id} : carnet rendu sans météo : igor-geo n'est pas réglé`]);
    sansGeo.b.close();
    const muet = await banc({ meteo: async () => null });
    const c3 = await muet.b.device("autoradio");
    expect((await c3("GET", "/voiture/carnet")).status).toBe(200);
    expect(lignes(muet, "météo")).toEqual([`[voiture] ${c3.id} : carnet rendu sans météo : igor-geo n'a pas donné de météo (voir son diagnostic)`]);
  });

  it("une requête réussie n'écrit rien de plus", async () => {
    const x = await banc({ meteo: async () => ({ temp: 3, condition: "rainy", bientot: "" }) });
    const car = await x.b.device("autoradio");
    await car("POST", "/voiture/mesures", mesures());
    await car("GET", "/voiture/carnet");
    expect(x.lines.filter((l) => l.startsWith("[voiture]"))).toEqual([]);
  });
});
