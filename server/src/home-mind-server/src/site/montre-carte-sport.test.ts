import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import { seance, seanceSalle, trace } from "./montre-test-kit.js";
import { coursesFaites, familleDe, lireProchesGeo, type CarteSportGeo, type ParcoursGeo } from "./montre-carte-sport.js";

// La carte Igor Sport « façon jeu » (croquis 156) : mes séances sur la carte et les courses faites. Tout inventé.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

const ligneNord = (lon: number, de: number, a: number, n = 30) => Array.from({ length: n }, (_, i) => [de + ((a - de) * i) / (n - 1), lon] as [number, number]);
// La trace des essais part de 45,1 / 5,7 vers le nord à 3 m/s (1 800 s : ~5,4 km, jusqu'à ~45,1485).
const COURSE: ParcoursGeo = { id: "osm-r1", d: "course", points: ligneNord(5.7, 45.1, 45.13) };
const LOIN: ParcoursGeo = { id: "osm-r2", d: "course", points: ligneNord(5.71, 45.1, 45.13) };
const BOUT: ParcoursGeo = { id: "osm-r3", d: "course", points: ligneNord(5.7, 45.14, 45.2) };

function faux(o: { panne?: boolean } = {}) {
  const appels: string[] = [];
  const geo: CarteSportGeo = {
    proches: async (lat, lon) => { appels.push(`${lat.toFixed(3)},${lon.toFixed(3)}`); return o.panne ? null : [COURSE, LOIN, BOUT]; },
  };
  return { geo, appels };
}

async function banc(geo?: CarteSportGeo) {
  const carnets = new Carnets({ fuseau: () => "Europe/Paris" });
  const b = await bench(ROLES, { log: () => {}, montre: { carnets, fuseau: () => "Europe/Paris", ...(geo ? { carteSport: geo } : {}) } });
  ouvert = b;
  return b;
}

describe("calculs de la carte Igor Sport", () => {
  it("famille", () => {
    expect(["trail", "course", "ultra", "piste", "obstacles"].map(familleDe)).toEqual(Array(5).fill("course"));
    expect(["marche", "randonnee", "alpinisme", "raquettes"].map(familleDe)).toEqual(Array(4).fill("rando"));
    expect(["velo", "vtt", "gravel", "vae"].map(familleDe)).toEqual(Array(4).fill("velo"));
    expect(["ski", "ski_rando", "ski_fond", "snowboard", "snowboard_rando"].map(familleDe)).toEqual(Array(5).fill("ski"));
    expect(["kayak", "paddle", "aviron"].map(familleDe)).toEqual(Array(3).fill("kayak"));
    expect(["natation", "course_tapis", "velo_salle", "musculation", "autre", ""].map(familleDe)).toEqual(Array(6).fill(null));
  });
  it("une course suivie sur la plus grande part est faite ; pas une autre famille, pas une course seulement croisée", () => {
    const t = ligneNord(5.7, 45.1, 45.15, 200);
    expect(coursesFaites(t, [COURSE, LOIN, BOUT], "course")).toEqual(["osm-r1"]);
    expect(coursesFaites(t, [COURSE], "velo")).toEqual([]);
    expect(coursesFaites([], [COURSE], "course")).toEqual([]);
  });
  it("la réponse d'igor-geo est relue champ par champ", () => {
    const r = lireProchesGeo(200, { ok: true, parcours: [
      { id: "osm-r1", d: "course", points: [[45.1, 5.7], [45.2, 5.7]] },
      { id: "../x", d: "course", points: [[45.1, 5.7], [45.2, 5.7]] },
      { id: "osm-r2", d: "natation", points: [[45.1, 5.7], [45.2, 5.7]] },
      { id: "osm-r3", d: "velo", points: [[45.1, "x"], [91, 5.7]] },
    ] });
    expect(r?.map((p) => p.id)).toEqual(["osm-r1"]);
    expect(lireProchesGeo(503, {})).toBeNull();
    expect(lireProchesGeo(200, { ok: false })).toBeNull();
  });
});

describe("routes de la carte Igor Sport (porte des applications)", () => {
  it("courses faites : fois et première séance ; seulement les séances de la bonne famille", async () => {
    const g = faux();
    const b = await banc(g.geo);
    const tel = await b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-2", activite: "trail", debut: 1_796_100_000_000 }));
    await tel("POST", "/montre/seance", seance({ id: "s-1", activite: "course", debut: 1_796_000_000_000 }));
    await tel("POST", "/montre/seance", seance({ id: "s-3", sport: "velo", activite: "velo", debut: 1_796_200_000_000 }));
    const r = await (await tel("GET", "/montre/courses-faites")).json() as Lu;
    expect(r).toEqual({ faites: [{ id: "osm-r1", fois: 2, premiere: 1_796_000_000_000, seances: ["s-1", "s-2"] }], enCours: false });
    const n = g.appels.length;
    expect(n).toBeGreaterThanOrEqual(3);
    // relue : plus aucun appel à igor-geo
    await tel("GET", "/montre/courses-faites");
    expect(g.appels.length).toBe(n);
    // une séance effacée ne compte plus
    expect((await tel("DELETE", "/montre/seance/s-1")).status).toBe(200);
    const r2 = await (await tel("GET", "/montre/courses-faites")).json() as Lu;
    expect(r2.faites).toEqual([{ id: "osm-r1", fois: 1, premiere: 1_796_100_000_000, seances: ["s-2"] }]);
  });

  it("igor-geo en panne : enCours vrai, rien de marqué lu", async () => {
    const g = faux({ panne: true });
    const b = await banc(g.geo);
    const tel = await b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1", activite: "course" }));
    expect(await (await tel("GET", "/montre/courses-faites")).json()).toEqual({ faites: [], enCours: true });
    expect(await (await tel("GET", "/montre/courses-faites")).json()).toEqual({ faites: [], enCours: true });
    expect(g.appels.length).toBe(2); // une seule question par tour : la panne arrête le tour
  });

  it("sans igor-geo : enCours vrai", async () => {
    const b = await banc();
    const tel = await b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1", activite: "course" }));
    expect(await (await tel("GET", "/montre/courses-faites")).json()).toEqual({ faites: [], enCours: true });
  });

  it("seances-carte : départ et trace réduite ; ni séance sans positions, ni natation", async () => {
    const b = await banc();
    const tel = await b.device("telephone", "Tél", "camille");
    await tel("POST", "/montre/seance", seance({ id: "s-1", activite: "trail", debut: 1_796_000_000_000 }));
    await tel("POST", "/montre/seance", seance({ id: "s-2", sport: "natation", activite: "eau_libre", debut: 1_796_100_000_000 }));
    await tel("POST", "/montre/seance", seanceSalle({ id: "s-3", activite: "course" }));
    await tel("POST", "/montre/seance", seance({ id: "s-4", sport: "velo", activite: "vtt", debut: 1_796_200_000_000 }, trace({ secondes: 600, lat0: 45.123456789 })));
    const r = await (await tel("GET", "/montre/seances-carte")).json() as Lu;
    expect(r.seances.map((s: Lu) => [s.id, s.famille])).toEqual([["s-4", "velo"], ["s-1", "course"]]);
    expect(r.seances[0].depart).toEqual([45.12346, 5.7]);
    expect(r.seances[1].trace.length).toBeLessThanOrEqual(300);
    expect(r.seances[1].debut).toBe(1_796_000_000_000);
  });

  it("seulement le téléphone de la personne", async () => {
    const b = await banc(faux().geo);
    const tab = await b.device("tablette", "Tab", "camille");
    expect((await tab("GET", "/montre/courses-faites")).status).toBe(403);
    expect((await tab("GET", "/montre/seances-carte")).status).toBe(403);
  });

  it("quota : 429 au-delà de SPORT_PAR_MINUTE", async () => {
    const b = await banc(faux().geo);
    const tel = await b.device("telephone", "Tél", "camille");
    const s = [];
    for (let i = 0; i < 8; i++) s.push((await tel("GET", "/montre/courses-faites")).status);
    expect(s).toContain(429);
  });
});
