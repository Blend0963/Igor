import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import type { SiteState } from "./router.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { VoitureOptions, VoitureReglages } from "./app-voiture.js";
import { parseVoitureReglages } from "./voiture-relais.js";

// Le recalage du kilométrage depuis l'autoradio (`kind: "kilometrage"` de la file). Tout ici est inventé :
// ni les vraies entités, ni un vrai kilométrage ne sont dans ce dépôt.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], notify: true },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
] });
const T0 = 2_000_000_000_000;
const ENTITE = "input_number.essai_compteur";
const REGLAGES = parseVoitureReglages({
  v: 1, gestes: { plein: "input_button.essai_plein" }, recaler_km: ENTITE,
  carnet: { km: "sensor.essai_km", echeances: [] },
});
const hex = (n: number) => n.toString(16).padStart(32, "0");
const state = (entity_id: string, s: string, attributes: Record<string, unknown> = {}): SiteState => ({ entity_id, state: s, attributes, last_changed: "", last_updated: "" });
const element = (n: number, data: unknown, more: Record<string, unknown> = {}) => ({ v: 1, id: hex(n), kind: "kilometrage", at: T0, heure_douteuse: false, data, ...more });

interface Banc { b: Bench; appels: unknown[][]; relayes: unknown[]; lines: string[]; ha: { states: SiteState[]; panne: boolean; appelEnPanne: boolean } }
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

/** `null` : pas de voiture.json. */
async function banc(donnes: VoitureReglages | null = REGLAGES, more: Partial<VoitureOptions> = {}): Promise<Banc> {
  const reglages = donnes ?? undefined;
  const x: Banc = { b: undefined as never, appels: [], relayes: [], lines: [], ha: { states: [state(ENTITE, "1000.0", { min: 0, max: 999999, step: 0.1 })], panne: false, appelEnPanne: false } };
  x.b = await bench(ROLES, {
    log: (l) => x.lines.push(l),
    ha: {
      states: async () => { if (x.ha.panne) throw new Error("panne"); return x.ha.states; },
      call: async (...args: unknown[]) => { if (x.ha.panne || x.ha.appelEnPanne) throw new Error("panne"); x.appels.push(args); },
    } as never,
    voiture: { webhook: async (body: unknown) => { x.relayes.push(body); return true; }, reglages: () => reglages, ...more },
  });
  ouvert = x.b;
  return x;
}

describe("voiture.json : « recaler_km »", () => {
  it("se lit : une entité input_number, facultative", () => {
    expect(REGLAGES.recaler_km).toBe(ENTITE);
    expect(parseVoitureReglages({ v: 1 }).recaler_km).toBeUndefined();
  });
  it("refuse tout ce qui n'est pas un input_number (aucun autre service n'est appelé)", () => {
    for (const cible of ["input_button.essai", "sensor.essai_km", "counter.essai", "script.essai", "input_number.", "INPUT_NUMBER.essai", "input_number.essai#attr", "input_number.essai,lock.essai", 5]) {
      expect(() => parseVoitureReglages({ v: 1, recaler_km: cible })).toThrow();
    }
  });
});

describe("POST /voiture/file, kind « kilometrage »", () => {
  it("règle l'entité donnée par input_number.set_value, et rien d'autre ; idempotent", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const res = await car("POST", "/voiture/file", element(1, { km: 123456 }));
    expect([res.status, await res.json()]).toEqual([200, { ok: true, deja: false }]);
    expect(x.appels).toEqual([["input_number", "set_value", [ENTITE], { value: 123456 }]]);
    expect(x.relayes).toEqual([]);
    expect(await (await car("POST", "/voiture/file", element(1, { km: 123456 }))).json()).toEqual({ ok: true, deja: true });
    expect(x.appels).toHaveLength(1);
  });
  it("0 et 2 000 000 passent (dans les bornes de l'entité) ; hors de 0 à 2 000 000, pas entier ou mal formé : 400", async () => {
    const x = await banc();
    x.ha.states = [state(ENTITE, "5", { min: 0, max: 2_000_000 })];
    const car = await x.b.device("autoradio");
    expect((await car("POST", "/voiture/file", element(2, { km: 0 }))).status).toBe(200);
    expect((await car("POST", "/voiture/file", element(3, { km: 2_000_000 }))).status).toBe(200);
    let n = 10;
    for (const data of [{ km: -1 }, { km: 2_000_001 }, { km: 12.5 }, { km: "123" }, { km: null }, {}, { km: 1, entity_id: "lock.essai" }, { valeur: 1 }]) {
      const res = await car("POST", "/voiture/file", element(n++, data));
      expect([res.status, await res.json()]).toEqual([400, { ok: false, error: "requête refusée" }]);
    }
    expect(x.appels).toHaveLength(2);
  });
  it("une valeur hors des bornes de l'entité de Home Assistant : 400 « hors bornes », rien n'est appelé", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const res = await car("POST", "/voiture/file", element(4, { km: 1_500_000 }));
    expect([res.status, await res.json()]).toEqual([400, { ok: false, error: "hors bornes" }]);
    expect(x.appels).toEqual([]);
  });
  it("400 « non réglé » (refus durable : l'application met l'élément de côté) sans voiture.json, sans « recaler_km », ou si l'entité n'existe pas ; rien n'est noté", async () => {
    for (const [reglages, states] of [
      [null, undefined],
      [parseVoitureReglages({ v: 1, carnet: { echeances: [] } }), undefined],
      [REGLAGES, [] as SiteState[]],
    ] as const) {
      const x = await banc(reglages);
      if (states) x.ha.states = states;
      const car = await x.b.device("autoradio");
      for (let i = 0; i < 2; i++) {
        const res = await car("POST", "/voiture/file", element(5, { km: 1000 }));
        expect([res.status, await res.json()]).toEqual([400, { ok: false, error: "non réglé" }]);
      }
      expect(x.appels).toEqual([]);
      x.b.close();
    }
  });
  it("une entité réglée qui ne serait pas un input_number n'est jamais appelée (deuxième verrou)", async () => {
    const x = await banc({ v: 1, gestes: {}, recaler_km: "lock.essai_porte" } as VoitureReglages);
    x.ha.states = [state("lock.essai_porte", "locked")];
    const car = await x.b.device("autoradio");
    expect((await car("POST", "/voiture/file", element(6, { km: 1000 }))).status).toBe(400);
    expect(x.appels).toEqual([]);
  });
  it("502 « maison injoignable » si les états ou l'appel échouent : rien n'est noté, l'élément repasse ensuite", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    x.ha.panne = true;
    expect(await (await car("POST", "/voiture/file", element(7, { km: 1000 }))).json()).toEqual({ ok: false, error: "maison injoignable" });
    x.ha.panne = false;
    x.ha.appelEnPanne = true;
    expect((await car("POST", "/voiture/file", element(7, { km: 1000 }))).status).toBe(502);
    x.ha.appelEnPanne = false;
    expect(await (await car("POST", "/voiture/file", element(7, { km: 1000 }))).json()).toEqual({ ok: true, deja: false });
  });
  it("une heure douteuse ou vieille ne change rien : le recalage est fait (son ordre dans la file le garde juste)", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    expect((await car("POST", "/voiture/file", element(8, { km: 1000 }, { at: 0, heure_douteuse: true }))).status).toBe(200);
    expect((await car("POST", "/voiture/file", element(9, { km: 1001 }, { at: T0 - 3 * 86_400_000 }))).status).toBe(200);
    expect(x.appels).toHaveLength(2);
  });
  it("3 par minute et 20 par jour par appareil (429), les autres éléments de la file passent toujours", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    for (let i = 0; i < 3; i++) expect((await car("POST", "/voiture/file", element(100 + i, { km: 1000 + i }))).status).toBe(200);
    expect(await (await car("POST", "/voiture/file", element(110, { km: 2000 }))).json()).toEqual({ ok: false, error: "too soon" });
    expect((await car("POST", "/voiture/file", { v: 1, id: hex(111), kind: "geste", at: T0, data: { geste: "plein" } })).status).toBe(200);
    let faits = 3;
    for (let m = 1; m < 10; m++) {
      x.b.advance(60_000);
      for (let i = 0; i < 3; i++) if ((await car("POST", "/voiture/file", element(200 + m * 10 + i, { km: 1000 }))).status === 200) faits++;
    }
    expect(faits).toBe(20);
  });
  it("le quota du jour ne compte que les recalages faits : des 502 répétés ne l'épuisent pas (le plafond par minute, lui, compte chaque essai)", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    x.ha.appelEnPanne = true;
    for (let m = 0; m < 30; m++) {
      expect((await car("POST", "/voiture/file", element(500, { km: 1000 }))).status).toBe(502);
      x.b.advance(60_000);
    }
    x.ha.appelEnPanne = false;
    let faits = 0;
    for (let m = 0; m < 10; m++) {
      for (let i = 0; i < 3; i++) if ((await car("POST", "/voiture/file", element(600 + m * 10 + i, { km: 1000 }))).status === 200) faits++;
      x.b.advance(60_000);
    }
    expect(faits).toBe(20);
    // Le plafond par minute compte aussi les essais manqués.
    x.b.advance(86_400_000);
    x.ha.appelEnPanne = true;
    for (let i = 0; i < 3; i++) expect((await car("POST", "/voiture/file", element(700, { km: 1000 }))).status).toBe(502);
    expect((await car("POST", "/voiture/file", element(700, { km: 1000 }))).status).toBe(429);
  });
  it("le journal dit qui a recalé, jamais la valeur ni l'entité ; les pannes une fois par minute", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    await car("POST", "/voiture/file", element(300, { km: 123456 }));
    await car("POST", "/voiture/file", element(301, { km: 1_500_000 }));
    x.ha.appelEnPanne = true;
    await car("POST", "/voiture/file", element(302, { km: 654321 }));
    const lignes = x.lines.filter((l) => l.startsWith("[voiture]"));
    expect(lignes).toEqual([
      `[voiture] ${car.id} : kilométrage recalé`,
      `[voiture] ${car.id} : file (kilometrage) 400 « hors bornes » : la valeur sort des bornes de l'entité de Home Assistant`,
      `[voiture] ${car.id} : file (kilometrage) 502 « maison injoignable » : Home Assistant n'a pas réglé le kilométrage`,
    ]);
    expect(x.lines.join("\n")).not.toMatch(/123456|1500000|654321|123 456|essai_compteur|input_number/);
  });
  it("400 « non réglé » sans « recaler_km » journalisé avec sa cause", async () => {
    const x = await banc(parseVoitureReglages({ v: 1 }));
    const car = await x.b.device("autoradio");
    await car("POST", "/voiture/file", element(400, { km: 1 }));
    expect(x.lines.filter((l) => l.startsWith("[voiture]"))).toEqual([`[voiture] ${car.id} : file (kilometrage) 400 « non réglé » : voiture.json n'a pas « recaler_km »`]);
  });
});

describe("GET /voiture/carnet : « recalage »", () => {
  it("dit si le recalage est réglé, sans jamais nommer l'entité", async () => {
    const x = await banc();
    const texte = await (await (await x.b.device("autoradio"))("GET", "/voiture/carnet")).text();
    expect(JSON.parse(texte).recalage).toBe(true);
    expect(texte).not.toContain("essai_compteur");
    x.b.close();
    const y = await banc(parseVoitureReglages({ v: 1, carnet: { echeances: [] } }));
    expect(((await (await (await y.b.device("autoradio"))("GET", "/voiture/carnet")).json()) as { recalage: boolean }).recalage).toBe(false);
  });
});
