import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import { seance, trace } from "./montre-test-kit.js";
import { carresAutour, casier, fantome, palier, lirePistesGeo, pistesDescendues, sommetsAtteints, traceDe, type PisteGeo, type SportGeo } from "./montre-sport.js";
import type { Materiel } from "./montre-bilan.js";
import type { SeanceLue } from "./montre-carnet.js";

// Igor Sport (croquis 148) : casier, collection, territoire, fantôme. Sommets, sentiers et traces inventés.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

const SOMMET = { id: "n1", sorte: "sommet", nom: "Pic d'Essai", alt: 1200, lat: 45.12, lon: 5.7003 };
const LOIN = { id: "n2", sorte: "sommet", nom: "Trop loin", alt: 1500, lat: 45.12, lon: 5.702 };
const COL = { id: "n3", sorte: "col", nom: "Col", alt: 900, lat: 45.13, lon: 5.7 };

const ligneNord = (lon: number, de: number, a: number) => Array.from({ length: 11 }, (_, i) => [de + ((a - de) * i) / 10, lon] as [number, number]);
const PISTE = { id: "w1", nom: "La Verte d'essai", sorte: "alpin", niveau: "novice", couleur: "#2FBF5B", lignes: [ligneNord(5.7, 45.11, 45.13)] };
const REMONTEE = { id: "w2", nom: "Télésiège", sorte: "remontee", niveau: "", couleur: "#000", lignes: [ligneNord(5.7, 45.11, 45.13)] };
const PISTE_LOIN = { id: "w3", nom: "La Rouge d'à côté", sorte: "alpin", niveau: "intermediate", couleur: "#F0353C", lignes: [ligneNord(5.702, 45.11, 45.13)] };

function faux(o: { attente?: boolean } = {}) {
  const appels: string[] = [];
  const geo: SportGeo = {
    sommets: async (b) => { appels.push(`s:${b.join(",")}`); return { lieux: o.attente ? [] : [SOMMET, LOIN, COL], pending: !!o.attente }; },
    sentiers: async (x, y) => {
      appels.push(`t:${x}/${y}`);
      const [hx, hy] = carresAutour({ lat: 45.1, lon: 5.7 }, 0)[0];
      const lignes = x === hx && y === hy ? [Array.from({ length: 8 }, (_, i) => [45.09 + i * 0.01, 5.7] as [number, number])] : [];
      return { lignes, pending: false };
    },
    pistes: async (x, y) => { appels.push(`p:${x}/${y}`); return { pistes: o.attente ? [] : [PISTE, REMONTEE, PISTE_LOIN], pending: !!o.attente }; },
  };
  return { geo, appels };
}

async function banc(geo?: SportGeo) {
  const lignes: string[] = [];
  const carnets = new Carnets({ fuseau: () => "Europe/Paris" });
  const b = await bench(ROLES, { log: (l) => lignes.push(l), montre: { carnets, fuseau: () => "Europe/Paris", ...(geo ? { sport: geo } : {}), maison: async () => ({ lat: 45.1, lon: 5.7 }) } });
  ouvert = b;
  return { b, lignes };
}

describe("calculs d'Igor Sport", () => {
  it("paliers", () => {
    expect([palier(0), palier(99.9), palier(100), palier(500), palier(1000)]).toEqual(["commun", "commun", "rare", "epique", "legendaire"]);
  });
  it("casier : km, heures pour une montre, usure, palier", () => {
    const mat: Materiel[] = [
      { id: "c", nom: "Chaussures", sport: "course", depuis: 0, kmMax: 800, retire: false, marque: "Marque", place: "pieds" },
      { id: "w", nom: "Montre", sport: "course", depuis: 0, kmMax: null, retire: false, place: "montre" },
    ];
    const s = (id: string, km: number) => ({ id, debut: 1000, dureeS: 360_000, distanceM: km * 1000, categorie: "course" } as unknown as SeanceLue);
    // « a » : un objet par place (chaussures et montre) ; « b » : la montre seule, choisie (ancien choix d'un objet).
    const r = casier({ materiel: mat }, [s("a", 120), s("b", 30)], new Map([["b", "w"]]), "Europe/Paris");
    expect(r[0]).toMatchObject({ km: 120, palier: "rare", usurePct: 15, marque: "Marque", place: "pieds", seances: 1 });
    expect(r[1]).toMatchObject({ km: 150, heures: 200, seances: 2, palier: "rare", marque: null, departKm: null });
  });
  it("un sommet à moins de 60 m d'un segment est atteint, pas un col ni un sommet loin", () => {
    const t = traceDe(trace({ secondes: 1800 })).map((p) => [p[0], p[1]] as [number, number]);
    const rares = [t[0], t[t.length - 1]]; // un seul segment : la distance au segment, pas aux points
    expect(sommetsAtteints(rares, [SOMMET, LOIN, COL]).map((x) => x.id)).toEqual(["n1"]);
  });
  it("une piste est descendue quand la trace en suit la plus grande part ; jamais une remontée", () => {
    const t = ligneNord(5.7, 45.1, 45.15);
    expect(pistesDescendues(t, [PISTE, REMONTEE, PISTE_LOIN] as PisteGeo[]).map((p) => p.id)).toEqual(["w1"]);
    // la trace ne fait qu'en croiser le bas : pas descendue
    expect(pistesDescendues(ligneNord(5.7, 45.1, 45.112), [PISTE] as PisteGeo[])).toEqual([]);
  });

  it("la réponse d'igor-geo pour les pistes est relue champ par champ", () => {
    const f = (props: Record<string, unknown>, coords: unknown = [[[5.7, 45.1], [5.7, 45.2]]]) => ({ type: "Feature", geometry: { type: "MultiLineString", coordinates: coords }, properties: props });
    const r = lirePistesGeo(200, { geojson: { features: [
      f({ id: "w1", sorte: "alpin", niveau: "easy", couleur: "#2F7BFF", nom: "Bleue" }),
      f({ id: "../x", sorte: "alpin" }), f({ id: "w2", sorte: "<b>" }), f({ id: "w3", sorte: "alpin", couleur: "url(x)" }), f({ id: "w4", sorte: "alpin" }, [[[5.7, 45.1]]]),
    ] }, pending: true });
    expect(r?.pending).toBe(true);
    expect(r?.pistes.map((p) => [p.id, p.couleur])).toEqual([["w1", "#2F7BFF"], ["w3", "#888888"]]);
    expect(r?.pistes[0].lignes[0][0]).toEqual([45.1, 5.7]);
    expect(lirePistesGeo(500, {})).toBeNull();
  });

  it("le fantôme : la plus rapide de deux sorties sur le même tracé, et rien dans l'autre sens", () => {
    const lent = traceDe(trace({ secondes: 1800, vitesse: 3 }));
    const vite = traceDe(trace({ secondes: 1800, vitesse: 4 }));
    const points = Array.from({ length: 40 }, (_, i) => [45.101 + i * 0.001, 5.7] as [number, number]);
    const f = fantome(points, [{ id: "lent", debut: 1, pts: lent }, { id: "vite", debut: 2, pts: vite }])!;
    expect(f.seance).toBe("vite");
    expect(Math.abs(f.dureeS - (39 * 0.001 * 111_320) / 4)).toBeLessThan(5);
    expect(f.points[0][2]).toBe(0);
    expect(f.points.length).toBeLessThanOrEqual(300);
    expect(fantome([...points].reverse(), [{ id: "vite", debut: 2, pts: vite }])).toBeNull();
    expect(fantome(points.map(([a]) => [a, 5.8] as [number, number]), [{ id: "vite", debut: 2, pts: vite }])).toBeNull();
  });
});

describe("routes d'Igor Sport (porte des applications)", () => {
  it("casier avec marque et place ; un matériel d'avant reste valable", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    const avant = { id: "m0", nom: "Vieux", sport: "course", depuis: 0, kmMax: null, retire: false };
    const neuf = { id: "m1", nom: "Trail", sport: "course", depuis: 1, kmMax: 600, retire: false, marque: "Marque\u202e Inventée", place: "pieds" };
    expect((await tel("POST", "/montre/reglages", { materiel: [avant, neuf] })).status).toBe(200);
    expect((await tel("POST", "/montre/reglages", { materiel: [{ ...neuf, place: "toit" }] })).status).toBe(400);
    const c = await (await tel("GET", "/montre/casier")).json() as Lu;
    const m1 = c.objets.find((o: Lu) => o.id === "m1");
    expect(m1).toMatchObject({ marque: "Marque Inventée", place: "pieds", km: 5.4, palier: "commun" });
    expect(c.objets.find((o: Lu) => o.id === "m0").place).toBe("autre");
  });

  it("collection : médaille à la plus ancienne séance, igor-geo en attente : enCours", async () => {
    const g = faux();
    const x = await banc(g.geo);
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-2", debut: 1_796_100_000_000 }));
    await tel("POST", "/montre/seance", seance({ id: "s-1", debut: 1_796_000_000_000 }));
    const r = await (await tel("GET", "/montre/collection")).json() as Lu;
    expect(r.enCours).toBe(false);
    expect(r.sommets).toEqual([{ id: "n1", nom: "Pic d'Essai", alt: 1200, lat: 45.12, lon: 5.7003, seance: "s-1", debut: 1_796_000_000_000 }]);
    expect(r.total).toBe(1);
    expect(r.aTraiter).toBe(0);
    expect(r.objectif).toBeNull();
    // L'objectif de la saison (« 23 / 50 sommets ») : un réglage, rendu avec la collection ; null le retire.
    expect((await tel("POST", "/montre/reglages", { objectifSommets: 50 })).status).toBe(200);
    expect(((await (await tel("GET", "/montre/collection")).json()) as Lu).objectif).toBe(50);
    expect((await tel("POST", "/montre/reglages", { objectifSommets: 0 })).status).toBe(400);
    await tel("POST", "/montre/reglages", { objectifSommets: null });
    expect(((await (await tel("GET", "/montre/collection")).json()) as Lu).objectif).toBeNull();
    // la séance de la médaille effacée : la médaille passe à l'autre
    await tel("DELETE", "/montre/seance/s-1");
    const r2 = await (await tel("GET", "/montre/collection")).json() as Lu;
    expect(r2.sommets[0].seance).toBe("s-2");
    expect(x.lignes.join("\n")).not.toContain("Pic d'Essai");
  });

  it("collection : les pistes descendues par les séances de ski, et seulement elles", async () => {
    const g = faux();
    const x = await banc(g.geo);
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1", sport: "autre", activite: "ski", debut: 1_796_000_000_000 }));
    await tel("POST", "/montre/seance", seance({ id: "s-2", sport: "autre", activite: "ski", debut: 1_796_100_000_000 }));
    await tel("POST", "/montre/seance", seance({ id: "s-3", debut: 1_796_200_000_000 }));
    const r = await (await tel("GET", "/montre/collection")).json() as Lu;
    expect(r.enCours).toBe(false);
    expect(r.pistes).toEqual([{ id: "w1", nom: "La Verte d'essai", sorte: "alpin", niveau: "novice", couleur: "#2FBF5B", seance: "s-1", debut: 1_796_000_000_000, fois: 2 }]);
    // la course à pied du même endroit n'a rien demandé pour les pistes
    expect(g.appels.filter((a) => a.startsWith("p:")).length).toBe(2 * new Set(g.appels.filter((a) => a.startsWith("p:"))).size);
    await tel("DELETE", "/montre/seance/s-1");
    const r2 = await (await tel("GET", "/montre/collection")).json() as Lu;
    expect(r2.pistes[0]).toMatchObject({ seance: "s-2", fois: 1 });
    expect(x.lignes.join("\n")).not.toContain("Verte");
  });

  it("collection sans igor-geo ou en attente : rien de perdu, enCours", async () => {
    const x = await banc(faux({ attente: true }).geo);
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    const r = await (await tel("GET", "/montre/collection")).json() as Lu;
    expect(r).toMatchObject({ enCours: true, total: 0, aTraiter: 1 });
  });

  it("territoire : part des sentiers proches parcourue", async () => {
    const x = await banc(faux().geo);
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    const r = await (await tel("GET", "/montre/territoire")).json() as Lu;
    expect(r.sentiers).toBeGreaterThan(40);
    expect(r.parcourues).toBeGreaterThan(20);
    expect(r.parcourues).toBeLessThan(r.sentiers);
    expect(r.pct).toBeGreaterThan(30);
    expect(r.cellules.length).toBe(r.parcourues);
    expect(r.enCours).toBe(false);
  });

  it("territoire d'une séance : les cellules qu'elle a parcourues la première", async () => {
    const x = await banc(faux().geo);
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    await tel("POST", "/montre/seance", seance({ id: "s-2", debut: 1_796_100_000_000 }));
    const r1 = await (await tel("GET", "/montre/territoire?seance=s-1")).json() as Lu;
    expect(r1.seance.id).toBe("s-1");
    expect(r1.seance.nouvelles).toBe(r1.parcourues);
    expect(r1.seance.gagnePct).toBe(r1.pct);
    const r2 = await (await tel("GET", "/montre/territoire?seance=s-2")).json() as Lu;
    expect(r2.seance).toEqual({ id: "s-2", nouvelles: 0, gagnePct: 0 });
    // inconnue : 404 ; mal formée : 400
    expect((await tel("GET", "/montre/territoire?seance=zz")).status).toBe(404);
    expect((await tel("GET", "/montre/territoire?seance=A%2F")).status).toBe(400);
  });

  it("fantôme : forme stricte, réponse, quota", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1" }));
    expect((await tel("POST", "/montre/fantome", { points: [[45.1, 5.7]] })).status).toBe(400);
    expect((await tel("POST", "/montre/fantome", { points: [[45.1, 5.7], [45.11, 5.7]], autre: 1 })).status).toBe(400);
    const points = Array.from({ length: 20 }, (_, i) => [45.101 + i * 0.001, 5.7]);
    const f = await (await tel("POST", "/montre/fantome", { points })).json() as Lu;
    expect(f.fantome.seance).toBe("s-1");
    let dernier = 200;
    for (let i = 0; i < 8; i++) dernier = (await tel("POST", "/montre/fantome", { points })).status;
    expect(dernier).toBe(429);
  });

  it("tablette : 403", async () => {
    const x = await banc();
    const tab = await x.b.device("tablette", "T", "camille");
    expect((await tab("GET", "/montre/casier")).status).toBe(403);
    expect((await tab("GET", "/montre/territoire")).status).toBe(403);
  });
});
