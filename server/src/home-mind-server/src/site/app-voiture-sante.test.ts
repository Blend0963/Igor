import { afterEach, describe, expect, it } from "vitest";
import { executerMoment, brancherMoments } from "../llm/voiture-moment.js";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { RelevesVoiture } from "./voiture-releves.js";
import { TrajetsVoiture } from "./voiture-trajets.js";
import { parseVoitureReglages } from "./voiture-relais.js";
import { gz, releve } from "./voiture-releve-kit.js";

// Les relevés de la voiture, sa santé, la correction de la consommation (croquis 245). Tout est inventé.
const MIN = 60_000, J = 86_400_000, NOW = 2_000_000_000_000, D = NOW - J;
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], notify: true, phone: "tout" },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
  { name: "tablette", device: true, read: ["light.*"] },
] });
const REGLAGES = parseVoitureReglages({ v: 1, gestes: {}, vehicule: { nom: "Banc" }, carnet: { km: "sensor.km", pleins: "sensor.pleins", correction_conso: "input_text.k", echeances: [{ nom: "Contrôle technique", reste_jours: "sensor.ct" }] } });
let b: Bench | undefined;
afterEach(() => { b?.close(); b = undefined; brancherMoments(undefined); });
const banc = async () => {
  let t = NOW;
  const m = { k: "", panne: false };
  const states = async () => {
    if (m.panne) throw new Error("panne");
    return [{ entity_id: "sensor.km", state: "200000" }, { entity_id: "input_text.k", state: m.k }, { entity_id: "sensor.ct", state: "12" }, { entity_id: "sensor.pleins", state: "1", attributes: { pleins: [{ date: "2026-11-02", litres: 50, eur: 80 }] } }] as never[];
  };
  const trajets = new TrajetsVoiture({ now: () => t }), releves = new RelevesVoiture({ now: () => t });
  b = await bench(ROLES, { ha: { states, call: async () => undefined } as never, voiture: { webhook: async () => true, trajets, releves, reglages: () => REGLAGES } });
  return { b, m, trajets, releves, heure: (x: number) => { t = x; }, tel: await b.device("telephone", "Banc", "alice"), car: await b.device("autoradio", "Banc", "alice"), autre: await b.device("telephone", "Banc", "bruno"), tab: await b.device("tablette", "Banc", "alice") };
};
const trip = (id: number, more = {}) => ({ id, active: false, start: id, end: id + 20 * MIN, distance_km: 20, fuel_l: 1, eco_score: 86, harsh_brake: 1, idle_min: 4, crank_v: 10.4, ...more });
const element = (n: number, kind: string, data: unknown, at = NOW) => ({ v: 1, id: n.toString(16).padStart(32, "0"), kind, at, data: { device: "Banc", ...(data as object) } });
const envoi = (id: number, r = releve({ id })) => ({ v: 1, id, gz: gz(r) });
const P0299 = { code: "P0299", description: "Suralimentation insuffisante" };
const diag = (ts: number, codes: unknown[] = [], more = {}) => ({ mil: codes.length > 0, codes, pending: [], incomplete_monitors: [], monitors: [{ name: "Filtre à particules", complete: false }], ts, ...more });
const lis = async (r: Response) => ({ s: r.status, c: (await r.json()) as Record<string, any> }); // eslint-disable-line @typescript-eslint/no-explicit-any

describe("le relevé d'un trajet", () => {
  it("l'autoradio l'envoie, le téléphone le lit ; rejoué, plus long, d'un autre", async () => {
    const x = await banc();
    await x.car("POST", "/voiture/file", element(1, "trajet", { trip: trip(D) }));
    expect((await lis(await x.car("POST", "/voiture/releves", envoi(D, releve({ id: D, n: 600 }))))).c).toEqual({ ok: true, deja: false });
    expect((await lis(await x.car("POST", "/voiture/releves", envoi(D, releve({ id: D, n: 600 }))))).c.deja).toBe(true);
    const r = releve({ id: D, codes: [{ a: D + 5 * MIN, ...P0299, attente: false, figee: { "0C": 2310 } }] });
    expect((await lis(await x.car("POST", "/voiture/releves", envoi(D, r)))).c.deja).toBe(false);
    const v = await lis(await x.tel("GET", `/voiture/releves/v-${D}`));
    expect(v.c).toMatchObject({ ok: true, debut: D, eco: 86, freinages: 1, ralentiMin: 4, creux: 10.4, resume: { montee: 6, turboMax: 1.32 }, conso: { km: 20, brute: 5, corrigee: 5 }, moments: [] });
    expect(v.c.codes).toEqual([{ a: D + 5 * MIN, ...P0299, attente: false, trajet: `v-${D}`, figee: { "0C": 2310 } }]);
    expect(v.c.parts).toEqual([gz(r)]);
    expect((await lis(await x.tel("GET", `/voiture/releves/v-${D}?courbes=0`))).c.parts).toBeUndefined();
    expect((await x.autre("GET", `/voiture/releves/v-${D}`)).status).toBe(404);
    expect((await x.tab("GET", `/voiture/releves/v-${D}`)).status).toBe(403);
    expect((await x.tab("GET", "/voiture/sante")).status).toBe(403);
    expect((await x.tel("POST", "/voiture/releves", envoi(D))).status).toBe(403);
    expect((await x.car("POST", "/voiture/releves", envoi(D + 1, releve({ id: D })))).status).toBe(400);
    expect(x.b.journal.join("\n")).not.toMatch(/P0299|Suralimentation|5,0|10\.4/);
  });
  it("réuni avec la part du téléphone ; effacé avec elle", async () => {
    const x = await banc();
    for (const [i, id] of [D, D + 40 * MIN].entries()) {
      await x.car("POST", "/voiture/file", element(i, "trajet", { trip: trip(id) }));
      await x.car("POST", "/voiture/releves", envoi(id));
    }
    const id = "00000000-0000-4000-8000-000000000001";
    await x.tel("POST", "/voiture/trajets", { v: 1, id, debut: D, fin: D + 60 * MIN, distanceM: 40_000, trace: [[45.7, 4.8], [45.8, 4.8]] });
    const v = (await lis(await x.tel("GET", `/voiture/releves/t-${id}`))).c;
    expect(v.parts).toHaveLength(2);
    expect(v).toMatchObject({ freinages: 2, creux: 10.4, resume: { eauMax: 88, fap: 28, montee: 6 }, conso: { km: 40, brute: 5 } });
    // Repris : la part du téléphone est remplacée, celles de l'autoradio attendent la suivante.
    // L'application envoie l'identifiant nu.
    expect((await x.tel("DELETE", `/voiture/trajets/${id}`)).status).toBe(200);
    expect(x.releves.gz("alice", D)).not.toBeNull();
    await x.tel("POST", "/voiture/trajets", { v: 1, id: id.replace(/1$/, "2"), debut: D, fin: D + 62 * MIN, distanceM: 41_000, trace: [[45.7, 4.8], [45.8, 4.8]] });
    expect((await lis(await x.tel("GET", `/voiture/releves/t-${id.replace(/1$/, "2")}`))).c.parts).toHaveLength(2);
    await x.tel("DELETE", `/voiture/trajets/t-${id.replace(/1$/, "2")}`);
    expect(x.releves.gz("alice", D)).toBeNull();
    expect((await lis(await x.tel("GET", "/voiture/trajets"))).c.trajets).toEqual([]);
    expect((await x.tel("GET", `/voiture/releves/t-${id}`)).status).toBe(404);
  });
  it("effacé avant que l'autoradio ne l'envoie : ni le trajet ni son relevé ne reviennent", async () => {
    const x = await banc();
    await x.car("POST", "/voiture/file", element(1, "trajet", { trip: trip(D) }));
    expect((await x.tel("DELETE", `/voiture/trajets/v-${D}`)).status).toBe(200);
    expect((await lis(await x.car("POST", "/voiture/releves", envoi(D)))).c).toEqual({ ok: true, deja: true });
    expect(x.releves.gz("alice", D)).toBeNull();
    await x.car("POST", "/voiture/file", element(2, "trajet", { trip: trip(D) }));
    expect((await lis(await x.tel("GET", "/voiture/trajets"))).c.trajets).toEqual([]);
    await x.car("POST", "/voiture/file", element(3, "trajet", { trip: trip(D + 60 * MIN) }));
    expect((await lis(await x.tel("GET", "/voiture/trajets"))).c.trajets).toHaveLength(1);
  });
  it("une horloge d'autoradio en avance : relevé refusé, codes non répétés", async () => {
    const x = await banc(), futur = NOW + 900 * J;
    expect((await x.car("POST", "/voiture/releves", envoi(futur, releve({ id: futur })))).status).toBe(400);
    let t = NOW;
    const r = new RelevesVoiture({ now: () => t });
    for (let i = 0; i < 30; i++, t += 11 * MIN) r.diag("alice", { mil: true, codes: [P0299], pending: [], monitors: [], ts: futur, last_clear: { success: true, ts: futur - J } });
    expect(r.codes("alice")).toHaveLength(1);
    expect(r.etat("alice")).toMatchObject({ efface: null, diag: { a: t - 11 * MIN } });
    r.diag("alice", { mil: false, codes: [], pending: [], monitors: [], ts: t });
    expect(r.etat("alice").diag?.codes).toEqual([]);
  });
  it("un trajet d'avant les relevés : ce qu'on sait, rien de plus", async () => {
    const x = await banc();
    await x.car("POST", "/voiture/file", element(1, "trajet", { trip: trip(D, { crank_v: null }) }));
    expect((await lis(await x.tel("GET", `/voiture/releves/v-${D}`))).c).toMatchObject({ creux: null, resume: null, parts: [] });
  });
});

describe("la santé de la voiture", () => {
  it("le diagnostic, les codes datés, les contrôles, l'effacement et les échéances", async () => {
    const x = await banc();
    await x.car("POST", "/voiture/mesures", { v: 1, at: NOW, available: true, device: "Banc", pids: {}, diag: diag(NOW - 10 * MIN, [P0299]) });
    let s = (await lis(await x.tel("GET", "/voiture/sante"))).c;
    expect(s).toMatchObject({ ok: true, km: 200000, vehicule: { nom: "Banc" }, trajets: 0, efface: null, correction: { valeur: 1, source: "aucune" }, diag: { voyant: true, codes: [{ ...P0299, attente: false }], controles: [{ nom: "Filtre à particules", pret: false }] } });
    expect(s.codes).toEqual([{ ...P0299, a: NOW - 10 * MIN, attente: false, trajet: null, figee: null }]);
    expect(s.echeances).toEqual([{ nom: "Contrôle technique", reste_km: null, reste_jours: 12, etat: "bientot" }]);
    expect(s.tendances.map((t: { cle: string; etat: string }) => [t.cle, t.etat])).toEqual([["demarrage", "peu"], ["charge", "peu"], ["montee", "peu"], ["turbo", "peu"], ["air", "peu"]]);
    await x.car("POST", "/voiture/file", element(3, "effacement", { diag: diag(NOW, [], { last_clear: { success: true, message: "ok", ts: NOW - 1000 } }) }));
    s = (await lis(await x.tel("GET", "/voiture/sante"))).c;
    expect(s).toMatchObject({ efface: NOW - 1000, diag: { voyant: false, codes: [] } });
    expect(s.codes).toHaveLength(1);
    // Un vieil élément de la file ne remplace pas l'état plus récent.
    await x.car("POST", "/voiture/file", element(4, "defauts", { diag: diag(NOW - J, [P0299]) }));
    expect((await lis(await x.tel("GET", "/voiture/sante"))).c.diag.codes).toEqual([]);
  });
  it("le même code vu en direct puis dans le relevé : une seule ligne, avec ses mesures", () => {
    const r = new RelevesVoiture({ now: () => NOW });
    r.diag("alice", { mil: true, codes: [P0299], pending: [], monitors: [], ts: D + 5 * MIN });
    r.diag("alice", { mil: true, codes: [P0299], pending: [], monitors: [], ts: D + 45 * MIN });
    r.ajouter("alice", { id: D, debut: D, n: 1, col: {}, codes: [{ ...P0299, a: D + 5 * MIN - 2000, attente: false, figee: { "0D": 112 } }] }, gz(releve()));
    expect(r.codes("alice")).toEqual([{ ...P0299, a: D + 5 * MIN, attente: false, figee: { "0D": 112 }, releve: D }]);
  });
  it("la maison muette : la santé répond quand même", async () => {
    const x = await banc();
    x.m.panne = true;
    expect((await lis(await x.tel("GET", "/voiture/sante"))).c).toMatchObject({ ok: true, km: null, echeances: [] });
  });
});

describe("un moment noté", () => {
  it("rangé à l'heure, montré à l'autoradio de la personne, lisible, effaçable", async () => {
    const x = await banc();
    await x.car("POST", "/voiture/file", element(1, "trajet", { trip: trip(NOW - 5 * MIN) }));
    const f: unknown[] = [];
    x.b.messages.subscribe(x.car.id, (o) => f.push(JSON.stringify(o)));
    expect(executerMoment(undefined, { text: "vibre" })).toHaveProperty("error");
    expect(executerMoment("alice", { text: "  " })).toHaveProperty("error");
    expect(executerMoment("alice", { text: "vibre en\naccélérant" })).toMatchObject({ noted: true });
    expect(f.join()).toMatch(/"kind":"moment","value":"vibre en accélérant"/);
    const s = (await lis(await x.car("GET", "/voiture/sante"))).c;
    expect(s.moments).toEqual([{ id: expect.stringMatching(/^[0-9a-f]{32}$/), a: NOW, texte: "vibre en accélérant", trajet: `v-${NOW - 5 * MIN}` }]);
    expect((await lis(await x.tel("GET", `/voiture/releves/v-${NOW - 5 * MIN}`))).c.moments).toHaveLength(1);
    const chemin = `/voiture/moments/${s.moments[0].id}`;
    expect((await x.car("DELETE", chemin)).status).toBe(403);
    expect((await x.autre("DELETE", chemin)).status).toBe(404);
    expect((await x.tel("DELETE", chemin)).status).toBe(200);
    expect(x.b.journal.join("\n")).not.toMatch(/vibre/);
  });
});

describe("la consommation corrigée", () => {
  it("celle des pleins partout, puis celle de la voiture, jusqu'au plein suivant", async () => {
    const x = await banc();
    await x.car("POST", "/voiture/file", element(1, "trajet", { trip: trip(D) }));
    x.m.k = "1.2";
    const litres = async () => (await lis(await x.tel("GET", "/voiture/trajets"))).c.trajets[0];
    expect(await litres()).toMatchObject({ litres: 1.2, carburantEur: 1.92 });
    expect((await lis(await x.tel("GET", "/voiture/depenses"))).c.mois[0].carburantEur).toBe(1.92);
    expect((await lis(await x.car("GET", "/voiture/carnet"))).c.correction).toBe(1.2);
    const e = (l100: number, trajet = `v-${D}`) => x.tel("POST", "/voiture/etalonnage", { v: 1, trajet, l100 });
    expect((await lis(await e(7))).c).toEqual({ ok: true, correction: 1.4 });
    expect((await litres()).litres).toBe(1.4);
    expect((await lis(await x.tel("GET", `/voiture/releves/v-${D}?courbes=0`))).c.conso).toEqual({ km: 20, brute: 5, corrigee: 7 });
    x.m.panne = true;
    expect((await litres()).litres).toBe(1.4);
    x.m.panne = false; x.m.k = "unavailable";
    expect((await litres()).litres).toBe(1.4);
    await e(7);
    x.m.k = "1.2";
    expect((await litres()).litres).toBe(1.4);
    x.m.k = "1.3";
    expect((await litres()).litres).toBe(1.3);
    expect((await e(29)).status).toBe(400);
    expect((await e(7, "v-1")).status).toBe(404);
    expect((await x.car("POST", "/voiture/etalonnage", { v: 1, trajet: `v-${D}`, l100: 7 })).status).toBe(403);
  });
  it("un morceau sans litres : la moyenne du reste, pas d'étalonnage", async () => {
    const x = await banc(), id = "00000000-0000-4000-8000-000000000003";
    await x.car("POST", "/voiture/file", element(1, "trajet", { trip: trip(D) }));
    await x.car("POST", "/voiture/file", element(2, "trajet", { trip: trip(D + 40 * MIN, { fuel_l: null }) }));
    await x.tel("POST", "/voiture/trajets", { v: 1, id, debut: D, fin: D + 60 * MIN, distanceM: 40_000, trace: [[45.7, 4.8], [45.8, 4.8]] });
    expect((await lis(await x.tel("GET", `/voiture/releves/t-${id}`))).c.conso).toEqual({ km: 20, brute: 5, corrigee: 5 });
    expect((await x.tel("POST", "/voiture/etalonnage", { v: 1, trajet: `t-${id}`, l100: 7 })).status).toBe(400);
  });
  it("sans correction : null au carnet ; un trajet trop court n'étalonne rien", async () => {
    const x = await banc();
    await x.car("POST", "/voiture/file", element(1, "trajet", { trip: trip(D, { distance_km: 3 }) }));
    expect((await lis(await x.car("GET", "/voiture/carnet"))).c.correction).toBeNull();
    expect((await lis(await x.tel("POST", "/voiture/etalonnage", { v: 1, trajet: `v-${D}`, l100: 7 }))).c).toEqual({ ok: false, error: "trajet trop court" });
  });
});
