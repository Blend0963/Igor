import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { parseVoitureReglages } from "./voiture-relais.js";
import { litresEstimes } from "./voiture-carnet.js";
import { Pompe, POMPE_MS } from "./voiture-pompe.js";

// Le plein à la pompe (croquis 242). Tout ici est inventé.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], notify: true, phone: "tout" },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
  { name: "mur", device: true, read: ["sensor.*"] },
] });
const REGLAGES = parseVoitureReglages({ v: 1, gestes: {}, plein_script: "script.essai", carnet: { km: "sensor.km", litres_depuis_plein: "input_number.brut", correction_conso: "input_text.k" } });
const etat = (entity_id: string, state: string) => ({ entity_id, state, attributes: {} });
const ETATS = [etat("sensor.km", "84512.4"), etat("input_number.brut", "40"), etat("input_text.k", "1.15")] as never[];

let b: Bench | undefined;
afterEach(() => { b?.close(); b = undefined; });
const banc = async (states = async (): Promise<never[]> => ETATS) => {
  const lines: string[] = [];
  b = await bench(ROLES, { log: (l) => lines.push(l), ha: { states, call: async () => undefined } as never, voiture: { webhook: async () => true, reglages: () => REGLAGES } });
  return { tel: await b.device("telephone", "Banc", "alice"), car: await b.device("autoradio", "Banc", "alice"), autre: await b.device("autoradio", "Banc", "bruno"), mur: await b.device("mur"), lines };
};

const lu = async (d: Send) => (await (await d("GET", "/voiture/pompe")).json()) as { montant: unknown; note: unknown };

describe("l'estimation", () => {
  it("brut × correction ; correction folle ignorée ; invraisemblable : null", () => {
    expect(litresEstimes(ETATS, REGLAGES)).toBe(46);
    expect(litresEstimes([etat("input_number.brut", "40"), etat("input_text.k", "9")] as never[], REGLAGES)).toBe(40);
    for (const s of ["-1", "140", "unavailable"]) expect(litresEstimes([etat("input_number.brut", s)] as never[], REGLAGES)).toBeNull();
    expect(litresEstimes([etat("input_number.brut", "0")] as never[], REGLAGES)).toBe(0);
    expect(litresEstimes(ETATS, parseVoitureReglages({ v: 1 }))).toBeNull();
  });
});

describe("/voiture/pompe", () => {
  it("le montant du téléphone arrive à l'autoradio de la même personne, et part quand le plein est noté", async () => {
    const { tel, car, autre, lines } = await banc();
    expect(await (await car("GET", "/voiture/pompe")).json()).toMatchObject({ ok: true, plein: true, km: 84512, litres: 46, montant: null, note: null });
    expect((await tel("POST", "/voiture/pompe", { v: 1, eur: 77.7 })).status).toBe(200);
    expect((await lu(car)).montant).toMatchObject({ eur: 77.7 });
    expect((await lu(autre)).montant).toBeNull();
    expect((await tel("POST", "/voiture/plein", { v: 1, id: "a".repeat(32), litres: 46, prix_litre: 1.689, km: 84512 })).status).toBe(200);
    expect(await (await car("GET", "/voiture/pompe")).json()).toMatchObject({ montant: null, note: { litres: 46, eur: 77.69 } });
    expect(lines.join("\n")).not.toMatch(/77\.|84512/);
  });
  it("noté depuis l'autoradio : le téléphone le sait", async () => {
    const { tel, car } = await banc();
    expect((await car("POST", "/voiture/file", { v: 1, id: "b".repeat(32), kind: "plein", at: 2_000_000_000_000, data: { litres: 40, km: 1 } })).status).toBe(200);
    expect((await lu(tel)).note).toMatchObject({ litres: 40, eur: null });
  });
  it("noté du téléphone : le même plein validé sur l'autoradio n'est pas noté deux fois", async () => {
    let appels = 0;
    b = await bench(ROLES, { log: () => {}, ha: { states: async () => ETATS, call: async () => { appels++; } } as never, voiture: { webhook: async () => true, reglages: () => REGLAGES } });
    const tel = await b.device("telephone", "Banc", "alice"), car = await b.device("autoradio", "Banc", "alice");
    expect((await tel("POST", "/voiture/plein", { v: 1, id: "a".repeat(32), litres: 46, km: 84512 })).status).toBe(200);
    const file = (id: string, km: number) => car("POST", "/voiture/file", { v: 1, id: id.repeat(32), kind: "plein", at: 2_000_000_000_000, data: { litres: 45, km } });
    expect(await (await file("b", 84514)).json()).toEqual({ ok: true, deja: true });
    expect(appels).toBe(1);
    expect(await (await file("c", 84700)).json()).toEqual({ ok: true, deja: false });
    expect(appels).toBe(2);
  });
  it("droits et bornes : l'autoradio n'envoie pas de montant, le mur ne lit rien", async () => {
    const { tel, car, mur } = await banc();
    expect((await car("POST", "/voiture/pompe", { v: 1, eur: 50 })).status).toBe(403);
    expect((await mur("GET", "/voiture/pompe")).status).toBe(403);
    for (const eur of [0, 2.99, 301, "50", null]) expect((await tel("POST", "/voiture/pompe", { v: 1, eur })).status).toBe(400);
  });
  it("la maison ne répond pas : le montant reste lisible", async () => {
    const { tel, car } = await banc(async () => { throw new Error("panne"); });
    await tel("POST", "/voiture/pompe", { v: 1, eur: 60 });
    expect(await (await car("GET", "/voiture/pompe")).json()).toMatchObject({ km: null, litres: null, montant: { eur: 60 } });
  });
  it("trois heures au plus", () => {
    let t = 1_000; const p = new Pompe(() => t);
    p.montant("a", 50); t += POMPE_MS - 1; expect(p.vue("a").montant?.eur).toBe(50); t += 1; expect(p.vue("a").montant).toBeNull();
  });
});
