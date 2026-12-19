import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { VoitureReglages } from "./app-voiture.js";
import { parseVoitureReglages } from "./voiture-relais.js";
import { lireCarnet } from "./voiture-carnet.js";

// Le plein saisi sur l'autoradio (croquis 147, D) : `kind: "plein"` de la file → script.turn_on sur le script
// que donne voiture.json (`plein_script`), avec des nombres bornés et rien d'autre. Tout ici est inventé.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], notify: true },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
] });
const T0 = 2_000_000_000_000;
const SCRIPT = "script.essai_plein_fait";
const REGLAGES = parseVoitureReglages({ v: 1, gestes: {}, plein_script: SCRIPT, carnet: { echeances: [] } });
const hex = (n: number) => n.toString(16).padStart(32, "0");
const element = (n: number, data: unknown) => ({ v: 1, id: hex(n), kind: "plein", at: T0, data });

let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

async function banc(donne: VoitureReglages | null = REGLAGES) {
  const reglages = donne ?? undefined;
  const x = { appels: [] as unknown[][], lines: [] as string[], panne: false, b: undefined as unknown as Bench };
  x.b = await bench(ROLES, {
    log: (l) => x.lines.push(l),
    ha: { states: async () => [], call: async (...a: unknown[]) => { if (x.panne) throw new Error("panne"); x.appels.push(a); } } as never,
    voiture: { webhook: async () => true, reglages: () => reglages },
  });
  ouvert = x.b;
  return x;
}

describe("voiture.json : « plein_script »", () => {
  it("un script.* seulement, facultatif ; le carnet dit `plein`", () => {
    expect(REGLAGES.plein_script).toBe(SCRIPT);
    for (const s of ["input_button.x", "script.", "SCRIPT.x", "script.x#a", "script.x,lock.y", 3]) expect(() => parseVoitureReglages({ v: 1, plein_script: s })).toThrow();
    expect(lireCarnet([], REGLAGES).plein).toBe(true);
    expect(lireCarnet([], parseVoitureReglages({ v: 1 })).plein).toBe(false);
  });
});

describe("POST /voiture/file, kind « plein »", () => {
  it("lance le script avec km, litres et prix_litre ; idempotent ; journal sans valeur", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    const res = await car("POST", "/voiture/file", element(1, { litres: 52.3, prix_litre: 1.789, km: 184312 }));
    expect([res.status, await res.json()]).toEqual([200, { ok: true, deja: false }]);
    expect(x.appels).toEqual([["script", "turn_on", [SCRIPT], { variables: { km: 184312, litres: 52.3, prix_litre: 1.789 } }]]);
    expect(await (await car("POST", "/voiture/file", element(1, { litres: 52.3, prix_litre: 1.789, km: 184312 }))).json()).toEqual({ ok: true, deja: true });
    expect(x.appels).toHaveLength(1);
    expect(x.lines.join("\n")).toContain("plein enregistré");
    expect(x.lines.join("\n")).not.toMatch(/\b52(\.3)?\b|1\.789|184312|essai_plein/);
  });
  it("sans prix : le script prend le sien ; hors bornes ou mal formé : 400 « requête refusée »", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    expect((await car("POST", "/voiture/file", element(2, { litres: 40, km: 1000 }))).status).toBe(200);
    expect(x.appels[0]).toEqual(["script", "turn_on", [SCRIPT], { variables: { km: 1000, litres: 40 } }]);
    let n = 10;
    for (const data of [{ litres: 0, km: 1 }, { litres: 100.01, km: 1 }, { litres: 40, km: -1 }, { litres: 40, km: 1_000_000 }, { litres: 40, km: 1.5 },
      { litres: 40, km: 1, prix_litre: 4.01 }, { litres: 40, km: 1, prix_litre: -1 }, { litres: "40", km: 1 }, { litres: 40 }, { litres: 40, km: 1, entity_id: "lock.x" }]) {
      expect((await car("POST", "/voiture/file", element(n++, data))).status, JSON.stringify(data)).toBe(400);
    }
    expect(x.appels).toHaveLength(1);
  });
  it("400 « non réglé » sans voiture.json ou sans plein_script (refus durable) ; 502 si la maison ne répond pas", async () => {
    for (const r of [null, parseVoitureReglages({ v: 1 })]) {
      const x = await banc(r);
      const car = await x.b.device("autoradio");
      const res = await car("POST", "/voiture/file", element(3, { litres: 40, km: 1 }));
      expect([res.status, await res.json()]).toEqual([400, { ok: false, error: "non réglé" }]);
      x.b.close();
    }
    const x = await banc();
    const car = await x.b.device("autoradio");
    x.panne = true;
    expect((await car("POST", "/voiture/file", element(4, { litres: 40, km: 1 }))).status).toBe(502);
    x.panne = false;
    expect((await car("POST", "/voiture/file", element(4, { litres: 40, km: 1 }))).status).toBe(200);
  });
  it("un script réglé qui ne serait pas un script.* n'est jamais appelé (deuxième verrou)", async () => {
    const x = await banc({ v: 1, gestes: {}, plein_script: "lock.porte" } as VoitureReglages);
    const car = await x.b.device("autoradio");
    expect((await car("POST", "/voiture/file", element(5, { litres: 40, km: 1 }))).status).toBe(400);
    expect(x.appels).toEqual([]);
  });
  it("3 par minute par appareil (429)", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio");
    for (let i = 0; i < 3; i++) expect((await car("POST", "/voiture/file", element(20 + i, { litres: 40, km: 1 }))).status).toBe(200);
    expect((await car("POST", "/voiture/file", element(30, { litres: 40, km: 1 }))).status).toBe(429);
  });
});
