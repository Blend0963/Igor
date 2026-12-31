import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { TrajetsVoiture, lireTrajetTelephone, TRAJETS_PAR_HEURE } from "./voiture-trajets.js";
import { parseVoitureReglages } from "./voiture-relais.js";

// Le carnet des trajets (croquis 147, C). Tout ici est inventé : aucune vraie position, aucun vrai trajet.
const T0 = 2_000_000_000_000;
const MIN = 60_000;
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const trace = (n: number) => Array.from({ length: n }, (_, i) => [45.7 + i / 10_000, 4.8 + i / 10_000]);
const tel = (n: number, debut: number, fin: number, more: Record<string, unknown> = {}) => ({
  v: 1, id: uuid(n), debut, fin, distanceM: 31_200, trace: trace(50), depart: "Maison", arrivee: "Lyon", peagesEur: 12.4, peagesEstime: false, carburantEur: 4.1, ...more,
});
const trip = (start: number, end: number) => ({ id: start, active: false, start, end, distance_km: 31.5, duration_min: (end - start) / MIN, fuel_l: 2.3, eco_score: 81 });

describe("lireTrajetTelephone : la forme stricte", () => {
  it("accepte la forme du contrat, arrondit la trace à 5 décimales", () => {
    const t = lireTrajetTelephone(tel(1, T0, T0 + 30 * MIN, { trace: [[45.1234567, 4.7654321], [45.2, 4.8]] }));
    expect(t?.trace[0]).toEqual([45.12346, 4.76543]);
  });
  it("refuse une clé inconnue, null, des bornes fausses, une trace trop longue ou une heure à l'envers", () => {
    for (const more of [{ x: 1 }, { depart: null }, { peagesEur: 1000.5 }, { distanceM: -1 }, { trace: trace(2001) }, { trace: [[91, 0], [0, 0]] },
      { fin: T0 - 1 }, { id: "pas-un-uuid" }, { depart: "a".repeat(61) }, { v: 2 }, { trace: [[1, 2]] }]) {
      expect(lireTrajetTelephone(tel(1, T0, T0 + MIN, more)), JSON.stringify(more).slice(0, 40)).toBeUndefined();
    }
  });
});

describe("TrajetsVoiture : téléphone et autoradio réunis", () => {
  it("réunit les deux parts qui se recouvrent pour moitié ; idempotent ; par personne", () => {
    const s = new TrajetsVoiture({ now: () => T0 + 60 * MIN });
    expect(s.ajouterTelephone("ana", lireTrajetTelephone(tel(1, T0, T0 + 30 * MIN))!)).toBe("ok");
    expect(s.ajouterTelephone("ana", lireTrajetTelephone(tel(1, T0, T0 + 30 * MIN))!)).toBe("deja");
    s.ajouterVoiture("ana", trip(T0 + 2 * MIN, T0 + 29 * MIN));
    s.ajouterVoiture("ana", trip(T0 + 2 * MIN, T0 + 29 * MIN));
    s.ajouterVoiture("ana", trip(T0 + 40 * MIN, T0 + 50 * MIN)); // sans téléphone
    const { trajets } = s.liste("ana", undefined, 10);
    expect(trajets).toHaveLength(2);
    expect(trajets[0]).toMatchObject({ debut: T0 + 40 * MIN, km: 31.5, litres: 2.3, eco: 81, depart: null, peagesEur: null, trace: false });
    expect(trajets[1]).toMatchObject({ id: `t-${uuid(1)}`, debut: T0, km: 31.5, litres: 2.3, eco: 81, depart: "Maison", arrivee: "Lyon", peagesEur: 12.4, peagesEstime: false, carburantEur: 4.1, trace: true });
    expect(s.liste("bob", undefined, 10).trajets).toEqual([]);
    expect(s.detail("bob", `t-${uuid(1)}`)).toBeUndefined();
    expect(s.detail("ana", `t-${uuid(1)}`)?.points).toHaveLength(50);
    expect(s.recouvreTelephone("ana", T0 + 5 * MIN, T0 + 25 * MIN)).toBe(true);
    expect(s.recouvreTelephone("ana", T0 + 40 * MIN, T0 + 50 * MIN)).toBe(false);
  });
  it("pages par heure de début ; effacer retire les deux parts ; 2 ans gardés", () => {
    let now = T0;
    const s = new TrajetsVoiture({ now: () => now });
    for (let i = 0; i < 5; i++) s.ajouterTelephone("ana", lireTrajetTelephone(tel(i + 1, T0 + i * 60 * MIN, T0 + i * 60 * MIN + 10 * MIN))!);
    const p1 = s.liste("ana", undefined, 2);
    expect(p1.trajets.map((t) => t.debut)).toEqual([T0 + 240 * MIN, T0 + 180 * MIN]);
    expect(s.liste("ana", p1.suite!, 10).trajets).toHaveLength(3);
    s.ajouterVoiture("ana", trip(T0 + 1 * MIN, T0 + 9 * MIN));
    expect(s.effacer("ana", `t-${uuid(1)}`, true)).toBe(true);
    expect(s.liste("ana", undefined, 10).trajets).toHaveLength(4);
    expect(s.effacer("ana", `t-${uuid(1)}`)).toBe(false);
    now = T0 + 3 * 365 * 86_400_000;
    s.purger();
    expect(s.liste("ana", undefined, 10).trajets).toEqual([]);
  });
  it("fichier en mode 600", () => {
    const dir = mkdtempSync(join(tmpdir(), "trajets-"));
    const s = new TrajetsVoiture({ chemin: join(dir, "trajets.db") });
    s.ajouterVoiture("ana", trip(T0, T0 + MIN));
    expect(statSync(join(dir, "trajets.db")).mode & 0o777).toBe(0o600);
  });
});

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, phone: "tout", admin: true, read: ["*"], notify: true },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
  { name: "tablette", device: true, read: ["*"] },
] });
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

describe("routes /voiture/trajets et /voiture/plein", () => {
  async function banc() {
    const x = { lines: [] as string[], appels: [] as unknown[][], trajets: new TrajetsVoiture({ now: () => T0 }), b: undefined as unknown as Bench };
    x.b = await bench(ROLES, {
      log: (l) => x.lines.push(l),
      ha: { states: async () => [], call: async (...a: unknown[]) => { x.appels.push(a); } } as never,
      voiture: { webhook: async () => true, reglages: () => parseVoitureReglages({ v: 1, plein_script: "script.essai_plein" }), trajets: x.trajets },
    });
    ouvert = x.b;
    return x;
  }
  it("le téléphone range ; le téléphone et l'autoradio du même propriétaire lisent ; le journal ne dit ni lieu ni montant", async () => {
    const x = await banc();
    const phone = await x.b.device("telephone", "Tel", "ana");
    const car = await x.b.device("autoradio", "Auto", "ana");
    const autre = await x.b.device("telephone", "Tel2", "bob");
    const r = await phone("POST", "/voiture/trajets", tel(1, T0 - 40 * MIN, T0 - 10 * MIN, { trace: trace(2000) }));
    expect([r.status, await r.json()]).toEqual([200, { ok: true, deja: false }]);
    expect(await (await phone("POST", "/voiture/trajets", tel(1, T0 - 40 * MIN, T0 - 10 * MIN))).json()).toEqual({ ok: true, deja: true });
    const l = await (await car("GET", "/voiture/trajets?n=5")).json() as { trajets: unknown[] };
    expect(l.trajets).toHaveLength(1);
    expect(l.trajets[0]).toMatchObject({ depart: "Maison", peagesEur: 12.4 });
    expect(((await (await autre("GET", "/voiture/trajets")).json()) as { trajets: unknown[] }).trajets).toEqual([]);
    const d = await (await car("GET", `/voiture/trajets/t-${uuid(1)}`)).json() as { trajet: { points: unknown[] } };
    expect(d.trajet.points.length).toBeLessThanOrEqual(300);
    expect((await autre("GET", `/voiture/trajets/t-${uuid(1)}`)).status).toBe(404);
    expect((await car("DELETE", `/voiture/trajets/t-${uuid(1)}`)).status).toBe(403); // effacer : le téléphone seulement
    expect(x.lines.join("\n")).not.toMatch(/Maison|Lyon|12[.,]4|45\.7/);
  });
  it("droits : un rôle à views ou sans propriétaire est refusé ; forme fausse 400 ; quota", async () => {
    const x = await banc();
    const tab = await x.b.device("tablette", "Tab", "ana");
    expect((await tab("GET", "/voiture/trajets")).status).toBe(403);
    const sans = await x.b.device("telephone", "Tel", null);
    expect((await sans("POST", "/voiture/trajets", tel(2, T0 - MIN * 9, T0 - MIN))).status).toBe(403);
    const phone = await x.b.device("telephone", "Tel", "ana");
    expect((await phone("POST", "/voiture/trajets", { ...tel(3, T0 - 9 * MIN, T0 - MIN), x: 1 })).status).toBe(400);
    for (let i = 0; i < TRAJETS_PAR_HEURE; i++) await phone("POST", "/voiture/trajets", tel(100 + i, T0 - 9 * MIN, T0 - MIN));
    expect((await phone("POST", "/voiture/trajets", tel(999, T0 - 9 * MIN, T0 - MIN))).status).toBe(429);
  });
  it("le trajet de l'autoradio (file) est rangé chez son propriétaire, même si la maison ne répond pas", async () => {
    const x = await banc();
    const car = await x.b.device("autoradio", "Auto", "ana");
    const res = await car("POST", "/voiture/file", { v: 1, id: "a".repeat(32), kind: "trajet", at: T0, data: { device: "obd", trip: trip(T0 - 20 * MIN, T0 - 5 * MIN) } });
    expect(res.status).toBe(200);
    expect(x.trajets.liste("ana", undefined, 5).trajets[0]).toMatchObject({ km: 31.5, litres: 2.3 });
  });
  it("POST /voiture/plein du téléphone : même script, mêmes bornes, idempotent", async () => {
    const x = await banc();
    const phone = await x.b.device("telephone", "Tel", "ana");
    const p = { v: 1, id: "b".repeat(32), litres: 41.2, prix_litre: 1.8, km: 1000 };
    expect(await (await phone("POST", "/voiture/plein", p)).json()).toEqual({ ok: true, deja: false });
    expect(await (await phone("POST", "/voiture/plein", p)).json()).toEqual({ ok: true, deja: true });
    expect(x.appels).toEqual([["script", "turn_on", ["script.essai_plein"], { variables: { km: 1000, litres: 41.2, prix_litre: 1.8 } }]]);
    expect((await phone("POST", "/voiture/plein", { ...p, id: "c".repeat(32), litres: 101 })).status).toBe(400);
    const tab = await x.b.device("tablette", "Tab", "ana");
    expect((await tab("POST", "/voiture/plein", { ...p, id: "d".repeat(32) })).status).toBe(403);
  });
});
