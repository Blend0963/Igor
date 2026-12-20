import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { ChoixMateriel, equipementDe, materielListeSchema, premiersDuJour, setsListeSchema, totauxMateriel, type ChoixSeances, type Materiel, type SetMateriel } from "./montre-bilan.js";
import type { SeanceLue } from "./montre-carnet.js";

// Le casier, partie 2 (conception du 20 décembre 2026) : un objet par place, les sets, le matériel déjà utilisé.
const J = 86_400_000;
const T0 = Date.UTC(2026, 5, 10, 8);
const TZ = "Europe/Paris";
const s = (id: string, debut: number, km: number, categorie: SeanceLue["categorie"] = "course"): SeanceLue =>
  ({ id, sport: "course", debut, dureeS: 3600, distanceM: km * 1000, categorie } as unknown as SeanceLue);
const m = (id: string, place: Materiel["place"], o: Partial<Materiel> = {}): Materiel =>
  ({ id, nom: id, sport: "course", depuis: T0 - 30 * J, kmMax: null, retire: false, place, ...o });
const RIEN: ChoixSeances = { un: new Map(), equipement: new Map(), prevus: new Map() };

const chaussuresA = m("chA", "pieds");
const chaussuresB = m("chB", "pieds", { depuis: T0 - 10 * J });
const sac = m("sac", "sac");
const batons = m("bat", "batons");
const tente = m("tente", "autre", { sport: "randonnee" as Materiel["sport"] });
const trailLong: SetMateriel = { id: "trail", nom: "Trail long", sport: "course", objets: ["chA", "sac", "bat"], parDefaut: false };

describe("le casier, partie 2", () => {
  it("sans set : un objet par place, le plus récent non retiré du sport", () => {
    const e = equipementDe(s("a", T0, 10), { materiel: [chaussuresA, chaussuresB, sac, batons, tente] }, RIEN);
    expect(e.source).toBe("places");
    expect(e.objets.sort()).toEqual(["bat", "chB", "sac"]);
    const sansB = equipementDe(s("a", T0, 10), { materiel: [chaussuresA, { ...chaussuresB, retire: true }, sac] }, RIEN);
    expect(sansB.objets.sort()).toEqual(["chA", "sac"]);
  });
  it("un objet mis en service après la séance ne compte pas", () => {
    const e = equipementDe(s("a", T0 - 20 * J, 10), { materiel: [chaussuresA, chaussuresB] }, RIEN);
    expect(e.objets).toEqual(["chA"]);
  });
  it("le set par défaut du sport passe avant les places ; seulement ses objets non retirés", () => {
    const r = { materiel: [chaussuresA, chaussuresB, sac, { ...batons, retire: true }], sets: [{ ...trailLong, parDefaut: true }] };
    const e = equipementDe(s("a", T0, 10), r, RIEN);
    expect(e).toMatchObject({ source: "defaut", set: "trail" });
    expect(e.objets.sort()).toEqual(["chA", "sac"]);
    expect(equipementDe(s("v", T0, 10, "velo"), r, RIEN).source).toBe("places");
  });
  it("un set choisi pour la séance, puis des objets cochés un par un, passent avant tout", () => {
    const r = { materiel: [chaussuresA, chaussuresB, sac, batons], sets: [trailLong] };
    const choix: ChoixSeances = { ...RIEN, equipement: new Map([["a", { set: "trail", objets: null }], ["b", { set: "trail", objets: ["sac", "inconnu"] }]]) };
    expect(equipementDe(s("a", T0, 10), r, choix)).toMatchObject({ source: "set", set: "trail", objets: ["chA", "sac", "bat"] });
    expect(equipementDe(s("b", T0, 10), r, choix)).toMatchObject({ source: "objets", objets: ["sac"] });
  });
  it("l'ancien choix d'un seul objet reste valable tant qu'aucun nouveau n'est posé", () => {
    const r = { materiel: [chaussuresA, chaussuresB, sac] };
    expect(equipementDe(s("a", T0, 10), r, { ...RIEN, un: new Map([["a", "chA"]]) }).objets).toEqual(["chA"]);
    expect(equipementDe(s("a", T0, 10), r, { ...RIEN, un: new Map([["a", "disparu"]]) }).objets).toEqual([]);
  });
  it("« Je prends ce set » : la première séance de ce sport le même jour le reçoit, pas la suivante", () => {
    const seances = [s("matin", T0, 10), s("soir", T0 + 8 * 3_600_000, 5), s("velo", T0 - 3_600_000, 30, "velo")];
    const prevus = new Map([["2026-06-10|course", "trail"]]);
    const premiers = premiersDuJour(seances, prevus, TZ);
    expect([...premiers.entries()]).toEqual([["matin", "trail"]]);
    const r = { materiel: [chaussuresA, chaussuresB, sac, batons], sets: [trailLong] };
    expect(equipementDe(seances[0], r, { ...RIEN, prevus }, premiers.get("matin"))).toMatchObject({ source: "prevu", set: "trail" });
    expect(equipementDe(seances[1], r, { ...RIEN, prevus }, premiers.get("soir")).source).toBe("places");
  });
  it("chaque objet reçoit km, durée et séance ; le départ s'ajoute (matériel déjà utilisé)", () => {
    const usé = { ...sac, departKm: 120, departSeances: 15, departHeures: 20 };
    const t = totauxMateriel({ materiel: [chaussuresB, usé] }, [s("a", T0, 10), s("b", T0 + J, 5)], RIEN, TZ);
    expect(t.get("chB")).toEqual({ km: 15, s: 7200, n: 2 });
    expect(t.get("sac")).toEqual({ km: 135, s: 7200 + 20 * 3600, n: 17 });
  });
  it("schémas : départ borné, sets 10 au plus, 20 objets au plus, ids uniques, doublons d'objets retirés", () => {
    const base = { id: "x", nom: "X", sport: "course", depuis: 0, kmMax: null, retire: false };
    expect(materielListeSchema.safeParse([{ ...base, departKm: 50.5, departSeances: 3, departHeures: null }]).success).toBe(true);
    expect(materielListeSchema.safeParse([{ ...base, departKm: -1 }]).success).toBe(false);
    expect(materielListeSchema.safeParse([{ ...base, departSeances: 1.5 }]).success).toBe(false);
    const set = { id: "s", nom: "Bivouac", sport: "randonnee", objets: ["a", "a", "b"], parDefaut: false };
    const lu = setsListeSchema.safeParse([set]);
    expect(lu.success && lu.data[0].objets).toEqual(["a", "b"]);
    expect(setsListeSchema.safeParse(Array.from({ length: 11 }, (_, i) => ({ ...set, id: `s${i}` }))).success).toBe(false);
    expect(setsListeSchema.safeParse([{ ...set, objets: Array.from({ length: 21 }, (_, i) => `o${i}`) }]).success).toBe(false);
    expect(setsListeSchema.safeParse([set, set]).success).toBe(false);
    expect(setsListeSchema.safeParse([{ ...set, nom: "\u202e" }]).success).toBe(false);
  });
  it("ChoixMateriel garde l'équipement d'une séance et le set prévu d'un jour", () => {
    const db = new Database(":memory:");
    const c = new ChoixMateriel(db);
    c.poser("a", "chA");
    c.poserEquipement("a", { set: "trail", objets: null });
    c.poserEquipement("b", { set: null, objets: ["sac"] });
    c.poserPrevu("2026-06-10", "course", "trail");
    let t = c.tous();
    expect(t.un.size).toBe(0); // un nouveau choix remplace l'ancien
    expect(t.equipement.get("a")).toEqual({ set: "trail", objets: null });
    expect(t.equipement.get("b")).toEqual({ set: null, objets: ["sac"] });
    expect(t.prevus.get("2026-06-10|course")).toBe("trail");
    c.poserEquipement("a", { set: null, objets: null });
    c.poserPrevu("2026-06-10", "course", null);
    t = c.tous();
    expect(t.equipement.has("a")).toBe(false);
    expect(t.prevus.size).toBe(0);
  });
});

// ---------- par la vraie porte signée ----------
import { afterEach } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import { seance } from "./montre-test-kit.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

async function porte() {
  const lignes: string[] = [];
  const b = await bench(ROLES, { log: (l) => lignes.push(l), montre: { carnets: new Carnets({ fuseau: () => TZ }), fuseau: () => TZ } });
  ouvert = b;
  return { b, lignes, tel: await b.device("telephone", "Tél", "camille") };
}

const MAT = [
  { id: "cha", nom: "Trail A", sport: "course", depuis: 0, kmMax: 800, retire: false, place: "pieds", departKm: 100, departSeances: 10, departHeures: 12 },
  { id: "sac", nom: "Sac 12 L", sport: "course", depuis: 0, kmMax: null, retire: false, place: "sac" },
  { id: "bat", nom: "Bâtons", sport: "course", depuis: 0, kmMax: null, retire: false, place: "batons" },
];
const SETS = [{ id: "trail", nom: "Trail long", sport: "course", objets: ["cha", "sac"], parDefaut: false }];

describe("routes du casier, partie 2", () => {
  it("casier : départ compté, un objet par place, sets rendus", async () => {
    const { tel } = await porte();
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    expect((await tel("POST", "/montre/reglages", { materiel: MAT, sets: SETS })).status).toBe(200);
    const c = await (await tel("GET", "/montre/casier")).json() as Lu;
    expect(c.sets).toEqual(SETS);
    expect(c.objets.find((o: Lu) => o.id === "cha")).toMatchObject({ km: 105.4, seances: 11, heures: 12.5, departKm: 100 });
    expect(c.objets.find((o: Lu) => o.id === "bat")).toMatchObject({ km: 5.4, seances: 1 });
  });
  it("équipement d'une séance : lu, choisi par set, coché, remis par défaut ; refus", async () => {
    const { tel, lignes } = await porte();
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    await tel("POST", "/montre/reglages", { materiel: MAT, sets: SETS });
    expect(await (await tel("GET", "/montre/seance/s-1/equipement")).json()).toMatchObject({ source: "places", set: null });
    expect(await (await tel("POST", "/montre/seance/s-1/equipement", { set: "trail" })).json()).toEqual({ ok: true, set: "trail", objets: ["cha", "sac"], source: "set" });
    expect(await (await tel("POST", "/montre/seance/s-1/equipement", { objets: ["bat"] })).json()).toMatchObject({ objets: ["bat"], source: "objets" });
    const c = await (await tel("GET", "/montre/casier")).json() as Lu;
    expect(c.objets.find((o: Lu) => o.id === "cha").seances).toBe(10);
    expect(await (await tel("POST", "/montre/seance/s-1/equipement", { set: null, objets: null })).json()).toMatchObject({ source: "places" });
    expect((await tel("POST", "/montre/seance/s-1/equipement", { set: "inconnu" })).status).toBe(400);
    expect((await tel("POST", "/montre/seance/s-1/equipement", { objets: ["inconnu"] })).status).toBe(400);
    expect((await tel("POST", "/montre/seance/s-1/equipement", { set: "trail", autre: 1 })).status).toBe(400);
    expect((await tel("POST", "/montre/seance/s-9/equipement", { set: "trail" })).status).toBe(404);
    expect(lignes.join("\n")).not.toMatch(/trail|Trail|cha\b|sac/);
  });
  it("« Je prends ce set » : borné dans le temps, reçu par la première séance du jour", async () => {
    const { b, tel } = await porte();
    await tel("POST", "/montre/reglages", { materiel: MAT, sets: SETS });
    // L'horloge du banc : 2 000 000 000 000 ms (18 mai 2033).
    expect((await tel("POST", "/montre/set-prevu", { jour: "2033-05-20", sport: "course", set: "trail" })).status).toBe(200);
    expect((await tel("POST", "/montre/set-prevu", { jour: "2033-09-01", sport: "course", set: "trail" })).status).toBe(400);
    expect((await tel("POST", "/montre/set-prevu", { jour: "2033-05-20", sport: "course", set: "inconnu" })).status).toBe(400);
    expect(await (await tel("GET", "/montre/set-prevu?jour=2033-05-20&sport=course")).json()).toEqual({ set: "trail" });
    const matin = Date.UTC(2033, 4, 20, 7);
    await tel("POST", "/montre/seance", seance({ id: "s-2", debut: matin, tours: [] }));
    await tel("POST", "/montre/seance", seance({ id: "s-3", debut: matin + 5 * 3_600_000, tours: [] }));
    expect(await (await tel("GET", "/montre/seance/s-2/equipement")).json()).toMatchObject({ source: "prevu", set: "trail" });
    expect(await (await tel("GET", "/montre/seance/s-3/equipement")).json()).toMatchObject({ source: "places" });
    expect(await (await tel("POST", "/montre/set-prevu", { jour: "2033-05-20", sport: "course", set: null })).json()).toEqual({ ok: true, set: null });
    void b;
  });
  it("une tablette n'y touche pas", async () => {
    const { b } = await porte();
    const tab = await b.device("tablette", "Tab", "camille");
    expect((await tab("GET", "/montre/set-prevu?jour=2033-05-20&sport=course")).status).toBe(403);
    expect((await tab("POST", "/montre/set-prevu", { jour: "2033-05-20", sport: "course", set: null })).status).toBe(403);
  });
});
