import { mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileVue, lecteurReglages, parseVoitureReglages, relaisEvenement, relaisWebhook, EVENEMENT_VOITURE } from "./voiture-relais.js";

// Des valeurs inventées : ni le vrai identifiant, ni les vraies entités ne sont dans ce dépôt.
const ID_WEBHOOK = "identifiant-invente-0001";
const hex = (n: number) => n.toString(16).padStart(32, "0");

describe("voiture.json", () => {
  it("se lit : boutons, gestes, carnet", () => {
    const r = parseVoitureReglages({
      v: 1, effacer_bouton: "input_button.essai_effacer",
      gestes: { plein: "input_button.essai_plein", "filtre-air": "input_button.essai_filtre" },
      carnet: { km: "sensor.essai_km", echeances: [{ nom: "Vidange", reste_km: "sensor.essai_vidange", reste_jours: "sensor.essai_vidange#jours" }], pleins: "sensor.essai_pleins" },
    });
    expect(r.gestes).toEqual({ plein: "input_button.essai_plein", "filtre-air": "input_button.essai_filtre" });
    expect(r.carnet?.echeances[0]).toEqual({ nom: "Vidange", reste_km: "sensor.essai_vidange", reste_jours: "sensor.essai_vidange#jours" });
    expect(parseVoitureReglages({ v: 1 })).toEqual({ v: 1, gestes: {} });
  });
  it("accepte un bloc « vehicule » facultatif : le nom et les chiffres d'usine", () => {
    const vehicule = { nom: "Voiture d'essai 2.0", chevaux: 136, regime_puissance: 4000, couple_nm: 320, regime_couple: 2000 };
    expect(parseVoitureReglages({ v: 1, vehicule }).vehicule).toEqual(vehicule);
    expect(parseVoitureReglages({ v: 1, vehicule: { nom: "Essai" } }).vehicule).toEqual({ nom: "Essai" });
    expect(parseVoitureReglages({ v: 1, vehicule: {} }).vehicule).toEqual({});
    for (const mauvais of [
      { nom: "" }, { nom: "x".repeat(61) }, { nom: "Essai\u0007" }, { nom: 4 },
      { chevaux: 0 }, { chevaux: 136.5 }, { chevaux: 3000 }, { chevaux: "136" },
      { regime_puissance: 50 }, { regime_puissance: 30000 }, { couple_nm: -1 }, { couple_nm: 10000 }, { regime_couple: 2000.5 },
      { couleur: "rouge" },
    ]) {
      expect(() => parseVoitureReglages({ v: 1, vehicule: mauvais })).toThrow();
    }
  });
  it("refuse un geste ou un effacement qui viserait autre chose qu'un input_button", () => {
    for (const cible of ["lock.essai_porte", "script.essai", "input_button.essai/../x", "input_button.", "INPUT_BUTTON.essai", "input_button.essai,lock.essai"]) {
      expect(() => parseVoitureReglages({ v: 1, gestes: { plein: cible } })).toThrow();
      expect(() => parseVoitureReglages({ v: 1, effacer_bouton: cible })).toThrow();
    }
  });
  it("refuse un geste hors de la liste, une clé inconnue, une autre version, et ne cite rien du fichier", () => {
    expect(() => parseVoitureReglages({ v: 1, gestes: { klaxon: "input_button.essai" } })).toThrow();
    expect(() => parseVoitureReglages({ v: 1, autre: 1 })).toThrow();
    expect(() => parseVoitureReglages({ v: 2 })).toThrow();
    expect(() => parseVoitureReglages(null)).toThrow();
    expect(() => parseVoitureReglages({ v: 1, carnet: { km: "sensor.essai km" } })).toThrow();
    expect(() => parseVoitureReglages({ v: 1, carnet: { echeances: Array.from({ length: 13 }, () => ({ nom: "x" })) } })).toThrow();
    try {
      parseVoitureReglages({ v: 1, gestes: { plein: "lock.essai_secret" } });
    } catch (error) {
      expect(String(error)).not.toContain("essai_secret");
    }
  });
  it("est relu quand il change ; absent ou illisible, il n'est pas réglé, et le journal ne dit rien du contenu", () => {
    const dir = mkdtempSync(join(tmpdir(), "voiture-"));
    const file = join(dir, "voiture.json");
    const lines: string[] = [];
    const lit = lecteurReglages(file, (l) => lines.push(l));
    expect(lit()).toBeUndefined();
    expect(lit()).toBeUndefined();
    expect(lines).toHaveLength(1);
    writeFileSync(file, JSON.stringify({ v: 1, gestes: { plein: "input_button.essai_plein" } }));
    expect(lit()?.gestes.plein).toBe("input_button.essai_plein");
    writeFileSync(file, JSON.stringify({ v: 1, gestes: { plein: "lock.essai_porte_interdite" } }));
    utimesSync(file, new Date(), new Date(Date.now() + 5000));
    expect(lit()).toBeUndefined();
    writeFileSync(file, "{pas du json");
    utimesSync(file, new Date(), new Date(Date.now() + 9000));
    expect(lit()).toBeUndefined();
    expect(lines.join("\n")).not.toMatch(/essai_|input_button|lock\./);
  });
});

describe("le relais par un événement de Home Assistant (sans webhook)", () => {
  const JETON = "jeton-du-coeur-0123456789";
  it("crée l'événement igor_voiture avec le corps tel quel, par le jeton du cœur", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const relais = relaisEvenement("http://ha.example:8123/", JETON, (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response("{}", { status: 200 }); }) as never);
    expect(await relais({ available: true, ts: 5, device: "Essai", pids: { "0C": 850 } })).toBe(true);
    expect(EVENEMENT_VOITURE).toBe("igor_voiture");
    expect(calls[0].url).toBe("http://ha.example:8123/api/events/igor_voiture");
    expect(calls[0].init.method).toBe("POST");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${JETON}`);
    expect(calls[0].init.redirect).toBe("manual");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ available: true, ts: 5, device: "Essai", pids: { "0C": 850 } });
  });
  it("rend false sans lever et dit pourquoi, sans le jeton ni l'adresse", async () => {
    const raisons: string[] = [];
    const note = (r: string) => raisons.push(r);
    expect(await relaisEvenement("http://ha.example", JETON, (async () => new Response("", { status: 401 })) as never, 3000, note)({})).toBe(false);
    expect(await relaisEvenement("http://ha.example", JETON, (async () => { throw new Error(`échec ${JETON}`); }) as never, 3000, note)({})).toBe(false);
    const lent = (async (_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)))) as never;
    expect(await relaisEvenement("http://ha.example", JETON, lent, 30, note)({})).toBe(false);
    expect(raisons).toEqual(["HTTP 401", "injoignable", "délai dépassé"]);
  });
  it("sans jeton, ne relaie rien", async () => {
    let appele = false;
    expect(await relaisEvenement("http://ha.example", "", (async () => { appele = true; return new Response("", { status: 200 }); }) as never)({})).toBe(false);
    expect(appele).toBe(false);
  });
});

describe("le relais vers le webhook de Home Assistant", () => {
  it("poste le corps tel quel à l'adresse du webhook", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const relais = relaisWebhook("http://ha.example:8123/", ID_WEBHOOK, (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response("", { status: 200 }); }) as never);
    expect(await relais({ available: true, ts: 5, device: "Essai", pids: { "0C": 850 } })).toBe(true);
    expect(calls[0].url).toBe(`http://ha.example:8123/api/webhook/${ID_WEBHOOK}`);
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ available: true, ts: 5, device: "Essai", pids: { "0C": 850 } });
  });
  it("rend false sans lever : refus, panne, pas de réponse en 3 s", async () => {
    expect(await relaisWebhook("http://ha.example", ID_WEBHOOK, (async () => new Response("", { status: 500 })) as never)({})).toBe(false);
    expect(await relaisWebhook("http://ha.example", ID_WEBHOOK, (async () => { throw new Error(`échec vers ${ID_WEBHOOK}`); }) as never)({})).toBe(false);
    const lent = (async (_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("abort"))))) as never;
    expect(await relaisWebhook("http://ha.example", ID_WEBHOOK, lent, 30)({})).toBe(false);
  });
  it("dit pourquoi il a échoué, sans l'adresse ni l'identifiant : HTTP n, injoignable, délai dépassé", async () => {
    const raisons: string[] = [];
    const note = (r: string) => raisons.push(r);
    await relaisWebhook("http://ha.example", ID_WEBHOOK, (async () => new Response("", { status: 404 })) as never, 3000, note)({});
    await relaisWebhook("http://ha.example", ID_WEBHOOK, (async () => new Response("", { status: 302, headers: { location: "https://ailleurs.example/" } })) as never, 3000, note)({});
    await relaisWebhook("http://ha.example", ID_WEBHOOK, (async () => { throw new Error(`échec vers ${ID_WEBHOOK}`); }) as never, 3000, note)({});
    const lent = (async (_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)))) as never;
    await relaisWebhook("http://ha.example", ID_WEBHOOK, lent, 30, note)({});
    await relaisWebhook("http://ha.example", ID_WEBHOOK, (async () => new Response("", { status: 200 })) as never, 3000, note)({});
    expect(raisons).toEqual(["HTTP 404", "HTTP 302", "injoignable", "délai dépassé"]);
  });
  it("ne poste rien avec un identifiant mal formé", async () => {
    let called = 0;
    const f = (async () => { called++; return new Response(""); }) as never;
    for (const id of ["", "court", "../../api/services/lock/unlock", "a b c d e f g h", "abc?x=1abcdef"]) expect(await relaisWebhook("http://ha.example", id, f)({})).toBe(false);
    expect(called).toBe(0);
  });
});

describe("les identifiants de la file déjà traités", () => {
  it("note, retrouve, et garde d'un démarrage à l'autre dans un fichier en mode 600", () => {
    const file = join(mkdtempSync(join(tmpdir(), "voiture-")), "voiture-file.json");
    let t = 1_000_000;
    const vue = new FileVue(file, () => t);
    expect(vue.vu(hex(1))).toBe(false);
    vue.note(hex(1));
    expect(vue.vu(hex(1))).toBe(true);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(new FileVue(file, () => t).vu(hex(1))).toBe(true);
    expect(new FileVue(file, () => t).vu(hex(2))).toBe(false);
    t += 31 * 86_400_000;
    expect(new FileVue(file, () => t).vu(hex(1))).toBe(false);
  });
  it("garde 2 000 identifiants au plus, les plus récents, et rien d'autre qu'eux", () => {
    const file = join(mkdtempSync(join(tmpdir(), "voiture-")), "voiture-file.json");
    let t = 1_000_000;
    const vue = new FileVue(file, () => t);
    for (let i = 0; i < 2005; i++) { t += 1; if (i % 500 === 0 || i > 2000) vue.note(hex(i)); else (vue as unknown as { ids: Map<string, number> }).ids.set(hex(i), t); }
    expect(vue.vu(hex(0))).toBe(false);
    expect(vue.vu(hex(4))).toBe(false);
    expect(vue.vu(hex(5))).toBe(true);
    expect(vue.vu(hex(2004))).toBe(true);
    const stored = JSON.parse(readFileSync(file, "utf8")) as { ids: unknown[] };
    expect(stored.ids.length).toBeLessThanOrEqual(2000);
    vue.note("pas-un-identifiant");
    expect(vue.vu("pas-un-identifiant")).toBe(false);
  });
  it("repart vide d'un fichier abîmé", () => {
    const file = join(mkdtempSync(join(tmpdir(), "voiture-")), "voiture-file.json");
    writeFileSync(file, "{abîmé");
    const vue = new FileVue(file);
    expect(vue.vu(hex(1))).toBe(false);
    vue.note(hex(1));
    expect(new FileVue(file).vu(hex(1))).toBe(true);
  });
});
