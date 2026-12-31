import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { TrajetsVoiture } from "./voiture-trajets.js";
import { parseVoitureReglages } from "./voiture-relais.js";
import { prixDuLitre } from "./voiture-carnet.js";
import { CoutEnCours, COUT_MS, reunis, type Paiement, type Peage } from "./voiture-peages.js";

// Les péages comptés sans rien saisir (croquis 244). Tout ici est inventé.
const MIN = 60_000, H = 60 * MIN, T0 = Date.UTC(2026, 10, 12, 9);
const g = (eur: number, a: number, nom = "Val-Songe"): Peage => ({ nom, eur, a, paye: false });
const p = (eur: number, a: number, id = "p"): Paiement => ({ id, eur, a, nom: null });
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

describe("reunis", () => {
  const trajet = { debut: T0, fin: T0 + 2 * H, estimes: [g(6.1, T0 + 30 * MIN, "Belle-Rive"), g(12.4, T0 + 90 * MIN)] };
  it("la somme payée prend la place de l'estimation de sa gare", () => {
    const r = reunis([trajet], [p(6.3, T0 + 33 * MIN)]);
    expect(r.peages[0]).toEqual([{ nom: "Belle-Rive", eur: 6.3, a: T0 + 30 * MIN, paye: true }, g(12.4, T0 + 90 * MIN)]);
    expect(r.seuls).toEqual([]);
    expect(trajet.estimes[0].paye).toBe(false);
  });
  it("une notification du lendemain retrouve sa gare au prix, et ne compte pas deux fois", () => {
    expect(reunis([trajet], [p(12.4, T0 + 26 * H)]).peages[0][1]).toMatchObject({ eur: 12.4, paye: true });
  });
  it("une gare que l'estimation n'avait pas vue s'ajoute ; hors de tout trajet, elle reste seule", () => {
    const r = reunis([trajet], [p(2.3, T0 + 60 * MIN), p(4.8, T0 + 80 * H, "q")]);
    expect(r.peages[0].map((x) => x.eur)).toEqual([6.1, 2.3, 12.4]);
    expect(r.seuls.map((x) => x.id)).toEqual(["q"]);
  });
  it("deux fois le même prix dans la journée : chacun sa gare", () => {
    const l = [{ debut: T0, fin: T0 + H, estimes: [g(5, T0 + 30 * MIN)] }, { debut: T0 + 8 * H, fin: T0 + 9 * H, estimes: [g(5, T0 + 8.5 * H)] }];
    expect(reunis(l, [p(5, T0 + 8.5 * H + MIN, "b"), p(5, T0 + 31 * MIN, "a")]).peages.flat().every((x) => x.paye)).toBe(true);
  });
});

describe("une notification tardive et un autre prix", () => {
  const trajet = { debut: T0, fin: T0 + 2 * H, estimes: [g(12.4, T0 + 30 * MIN)] };
  it("après 45 min, un écart de prix ne fait pas deux péages", () => {
    const r = reunis([trajet], [p(13, T0 + 5 * H)]);
    expect(r.seuls).toEqual([]);
    expect(r.peages[0]).toEqual([{ nom: "Val-Songe", eur: 13, a: T0 + 30 * MIN, paye: true }]);
  });
  it("le prix exact passe avant le prix voisin", () => {
    const r = reunis([{ ...trajet, estimes: [g(12.4, T0 + 30 * MIN), g(13, T0 + 10 * MIN, "Belle-Rive")] }], [p(13, T0 + 5 * H)]);
    expect(r.peages[0].map((x) => x.paye)).toEqual([false, true]);
  });
  it("dit à quel trajet va chaque paiement", () => {
    expect(reunis([trajet], [p(12.4, T0 + 31 * MIN, "x"), p(2.3, T0 + 60 * MIN, "y"), p(4.8, T0 + 90 * H, "z")]).places).toEqual([["x", "y"]]);
  });
});

describe("le prix du litre", () => {
  it("celui du dernier plein d'avant le trajet, sinon le plus ancien connu", () => {
    const pl = [{ date: "2026-11-20", litres: 40, eur: 68 }, { date: "2026-11-02", litres: 50, eur: 80 }, { date: null, litres: 1, eur: 9 }];
    expect(prixDuLitre(pl, Date.UTC(2026, 10, 12))).toBe(1.6);
    expect(prixDuLitre(pl, Date.UTC(2026, 10, 25))).toBe(1.7);
    expect(prixDuLitre(pl, Date.UTC(2026, 9, 1))).toBe(1.6);
    expect(prixDuLitre([{ date: "2026-11-02", litres: 50, eur: 500 }], T0)).toBeNull();
  });
});

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], notify: true, phone: "tout" },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
] });
const REGLAGES = parseVoitureReglages({ v: 1, gestes: {}, carnet: { pleins: "sensor.pleins" } });
let b: Bench | undefined;
afterEach(() => { b?.close(); b = undefined; });
const banc = async () => {
  const lines: string[] = [];
  const states = async () => [{ entity_id: "sensor.pleins", state: "1", attributes: { pleins: [{ date: "2026-11-02", litres: 50, eur: 80 }] } }] as never[];
  const trajets = new TrajetsVoiture({ now: () => T0 + 24 * H });
  b = await bench(ROLES, { log: (l) => lines.push(l), ha: { states, call: async () => undefined } as never, voiture: { webhook: async () => true, trajets, reglages: () => REGLAGES } });
  return { trajets, lines, tel: await b.device("telephone", "Banc", "alice"), car: await b.device("autoradio", "Banc", "alice"), autre: await b.device("telephone", "Banc", "bruno") };
};
const part = (n: number, debut: number, more = {}) => ({ v: 1, id: uuid(n), debut, fin: debut + 2 * H, distanceM: 200_000, trace: [[45.7, 4.8], [46.7, 4.9]], ...more });

describe("les routes", () => {
  it("trajet, paiement, dépenses du mois ; à la personne seulement ; aucun montant au journal", async () => {
    const { tel, car, autre, trajets, lines } = await banc();
    expect((await tel("POST", "/voiture/trajets", part(1, T0, { peagesEur: 18.5, peagesEstime: true, peages: [{ eur: 6.1, a: T0 + 30 * MIN, nom: "Belle-Rive" }, { eur: 12.4, a: T0 + 90 * MIN }] }))).status).toBe(200);
    trajets.ajouterVoiture("alice", { start: T0 + MIN, end: T0 + 2 * H, distance_km: 200, fuel_l: 10, eco_score: 80 });
    const paye = { v: 1, id: "a".repeat(32), eur: 6.3, a: T0 + 32 * MIN };
    expect(await (await tel("POST", "/voiture/peages", paye)).json()).toEqual({ ok: true, deja: false });
    expect(await (await tel("POST", "/voiture/peages", paye)).json()).toEqual({ ok: true, deja: true });
    expect((await car("POST", "/voiture/peages", { ...paye, id: "b".repeat(32) })).status).toBe(403);
    expect((await tel("POST", "/voiture/peages", { ...paye, id: "b".repeat(32), eur: 301 })).status).toBe(400);
    await tel("POST", "/voiture/peages", { ...paye, id: "c".repeat(32), eur: 2.3, a: T0 + 10 * 24 * H });
    const { trajets: l } = await (await tel("GET", "/voiture/trajets")).json() as { trajets: Array<Record<string, unknown>> };
    expect(l[0]).toMatchObject({ peagesEur: 18.7, peagesEstime: true, litres: 10, carburantEur: 16 });
    expect(l[0].peages).toEqual([{ nom: "Belle-Rive", eur: 6.3, a: T0 + 30 * MIN, paye: true }, { nom: null, eur: 12.4, a: T0 + 90 * MIN, paye: false }]);
    const d = await (await tel("GET", "/voiture/depenses")).json() as { mois: unknown[] };
    expect(d.mois).toEqual([{ mois: "2026-11", peagesEur: 21, carburantEur: 16 }]);
    expect(await (await autre("GET", "/voiture/depenses")).json()).toEqual({ ok: true, mois: [] });
    expect(lines.join("\n")).not.toMatch(/6[.,]3|12[.,]4|Belle-Rive/);
  });
  it("effacer pour de bon emporte ses sommes payées ; reprendre un trajet les laisse", async () => {
    const { tel } = await banc();
    const peages = [{ eur: 12.4, a: T0 + 30 * MIN }];
    const mois = async () => ((await (await tel("GET", "/voiture/depenses")).json()) as { mois: Array<{ peagesEur: number }> }).mois.map((m) => m.peagesEur);
    await tel("POST", "/voiture/trajets", part(1, T0, { peagesEur: 12.4, peages }));
    await tel("POST", "/voiture/peages", { v: 1, id: "a".repeat(32), eur: 12.4, a: T0 + 31 * MIN });
    await tel("POST", "/voiture/peages", { v: 1, id: "b".repeat(32), eur: 3, a: T0 + 10 * 24 * H });
    await tel("DELETE", `/voiture/trajets/t-${uuid(1)}`);
    expect(await mois()).toEqual([15.4]);
    await tel("POST", "/voiture/trajets", part(2, T0, { peagesEur: 12.4, peages }));
    expect(await mois()).toEqual([15.4]);
    expect((await tel("DELETE", `/voiture/trajets/t-${uuid(2)}?paiements=1`)).status).toBe(200);
    expect(await mois()).toEqual([3]);
  });
  it("une ancienne part sans détail garde son total", async () => {
    const { tel } = await banc();
    await tel("POST", "/voiture/trajets", part(1, T0, { peagesEur: 18.5, peagesEstime: true }));
    const { trajets: l } = await (await tel("GET", "/voiture/trajets")).json() as { trajets: Array<Record<string, unknown>> };
    expect(l[0]).toMatchObject({ peagesEur: 18.5, peagesEstime: true, peages: [] });
  });
  it("le coût en cours passe du téléphone à l'autoradio de la même personne", async () => {
    const { tel, car, autre } = await banc();
    expect(await (await car("GET", "/voiture/cout")).json()).toMatchObject({ ok: true, trajet: null, prixLitre: 1.6 });
    expect((await tel("POST", "/voiture/cout", { v: 1, debut: T0, peages: [{ eur: 6.3, a: T0 + MIN, nom: "Belle-Rive", paye: true }] })).status).toBe(200);
    expect(await (await car("GET", "/voiture/cout")).json()).toMatchObject({ trajet: { debut: T0, peages: [{ eur: 6.3, nom: "Belle-Rive", paye: true }] } });
    expect(await (await autre("GET", "/voiture/cout")).json()).toMatchObject({ trajet: null });
    expect((await car("POST", "/voiture/cout", { v: 1, debut: T0, peages: [] })).status).toBe(403);
  });
  it("oublié après un quart d'heure sans nouvelle", () => {
    let t = 1_000; const c = new CoutEnCours(() => t);
    c.recoit("a", { v: 1, debut: 1, peages: [] }); t += COUT_MS - 1; expect(c.vue("a")).not.toBeNull(); t += 1; expect(c.vue("a")).toBeNull();
  });
});
