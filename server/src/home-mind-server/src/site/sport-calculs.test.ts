import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { seance, trace } from "./montre-test-kit.js";

// Les calculs purs de la carte Sport du site (public/site/sport-calculs.js), chargés comme dans la page.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const SOURCE = readFileSync(join(__dirname, "../../public/site/sport-calculs.js"), "utf8");
function charger(): Lu {
  const window: Lu = {};
  runInNewContext(SOURCE, { window });
  return window.SportCalculs;
}
const S = charger();
/** Une séance préparée : la course de banc (5,4 km vers le nord, 3 m/s). */
function prete(over: Record<string, unknown> = {}, flux?: Record<string, unknown>): Lu {
  return S.preparer(JSON.parse(JSON.stringify(seance({ gps: true, ...over }, flux ?? trace({ secondes: 1800 })))));
}
function stockage(): Lu {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe("la couleur du tracé", () => {
  it("par défaut selon le sport : allure (course, marche), pouls (vélo), altitude (randonnée), vitesse (le reste)", () => {
    expect(["course", "trail", "marche", "velo", "vtt", "randonnee", "natation", "autre"].map(S.mesureParDefaut))
      .toEqual(["allure", "allure", "allure", "pouls", "pouls", "altitude", "vitesse", "vitesse"]);
  });
  it("le choix fait à la main est retenu par sport ; une valeur inconnue est ignorée", () => {
    const st = stockage();
    expect(S.mesureRetenue("velo", st)).toBe("pouls");
    S.retenir("velo", "pente", st);
    expect(S.mesureRetenue("velo", st)).toBe("pente");
    expect(S.mesureRetenue("course", st)).toBe("allure");
    S.retenir("course", "<script>", st);
    st.m.set("igor.sport.couleur.marche", "n'importe quoi");
    expect(S.mesureRetenue("course", st)).toBe("allure");
    expect(S.mesureRetenue("marche", st)).toBe("allure");
    // Sans stockage (navigation privée) : le défaut.
    expect(S.mesureRetenue("velo", { getItem: () => { throw new Error("refusé"); } })).toBe("pouls");
  });
  it("les six mesures ; classes de 0 à 4, -1 sans valeur ; l'allure rapide est forte", () => {
    const s = prete();
    expect(S.MESURES.map((m: string[]) => m[0])).toEqual(["allure", "pouls", "altitude", "vitesse", "puissance", "pente"]);
    expect(S.disponible(s, "puissance")).toBe(false);
    expect(S.disponible(s, "pouls")).toBe(true);
    const cl = S.classeur(s, "pouls");
    const classes = new Set(s._idx.map((i: number) => cl(i)));
    for (const c of classes) expect(c).toBeGreaterThanOrEqual(0);
    expect(Math.max(...(classes as Set<number>))).toBe(4);
    expect(S.classeur(s, "puissance")(10)).toBe(-1);
    expect(S.valeurs(s, "allure")[100]).toBeLessThan(0);
    expect(S.valeurs(s, "vitesse")[100]).toBeCloseTo(10.8, 1);
    const arr = S.arrets(s, s._idx, cl);
    expect(arr[0]).toBe(0);
    for (let k = 2; k < arr.length; k += 2) expect(arr[k]).toBeGreaterThan(arr[k - 2]);
  });
});

describe("bornes et portions", () => {
  it("une borne par kilomètre jusqu'à 30 km, puis tous les 5 km", () => {
    const s = prete();
    expect(S.bornes(s).map((b: Lu) => b.km)).toEqual([1, 2, 3, 4, 5]);
    expect(Math.abs(s._d[S.bornes(s)[0].i] - 1000)).toBeLessThan(5);
    expect(S.pasBornes(30_000)).toBe(1000);
    expect(S.pasBornes(80_000)).toBe(5000);
    expect(S.pasBornes(200_000)).toBe(10000);
  });
  it("chaque kilomètre : temps et allure", () => {
    const s = prete();
    const km = S.portionsKm(s);
    expect(km).toHaveLength(5);
    // 3 m/s : 333 s par kilomètre.
    expect(km[0].allureS).toBeCloseTo(333.3, 0);
    expect(km[1].km).toBe(2);
  });
  it("les montées de plus de 30 m, une petite redescente ne les coupe pas", () => {
    const n = 1201;
    const f = trace({ secondes: n - 1 });
    // Plat, puis +50 m avec une redescente de 5 m, puis une descente, puis +20 m (pas une montée).
    f.alt = Array.from({ length: n }, (_, i) => i < 200 ? 300 : i < 400 ? 300 + (i - 200) * 0.15 : i < 420 ? 330 - (i - 400) * 0.25 : i < 600 ? 325 + (i - 420) * 0.139 : i < 800 ? 350 - (i - 600) * 0.2 : 310 + Math.min(20, (i - 800) * 0.1));
    const s = prete({}, f);
    const m = S.montees(s);
    expect(m).toHaveLength(1);
    expect(m[0].gain).toBeGreaterThanOrEqual(45);
    expect(m[0].de).toBeGreaterThan(180);
    expect(m[0].de).toBeLessThan(215);
    expect(m[0].a).toBeGreaterThan(590);
    expect(S.montees(prete({}, { ...f, alt: [] }))).toEqual([]);
  });
});

describe("la place d'une photo", () => {
  it("à sa position, sinon à l'heure de la prise sur le tracé, sinon nulle part", () => {
    const s = prete();
    const pos = S.placerPhoto({ id: "a", lat: 45.11, lon: 5.7, t: null }, s);
    expect(pos).toMatchObject({ lat: 45.11, lon: 5.7, parHeure: false });
    expect(pos.i).toBeGreaterThan(0);
    const h = S.placerPhoto({ id: "b", lat: null, lon: null, t: s.debut + 600_000 }, s);
    expect(h).toMatchObject({ i: 600, parHeure: true });
    expect(h.lat).toBe(s.flux.lat[600]);
    expect(S.placerPhoto({ id: "c", lat: null, lon: null, t: s.debut + 86_400_000 }, s)).toBeNull();
    expect(S.placerPhoto({ id: "d", lat: null, lon: null, t: null }, s)).toBeNull();
  });
});

describe("la page Sport reste dans les règles d'Igor", () => {
  const dir = join(__dirname, "../../public/site");
  const js = ["sport.js", "sport-carte.js", "sport-calculs.js"].map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
  it("aucun innerHTML, aucune carte d'un autre fournisseur, le jeton par /site/geo/mapbox seulement", () => {
    expect(js).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
    expect(js).not.toMatch(/google|strava|garmin|pk\.[a-z0-9]{20,}/i);
    expect(js).toMatch(/\/site\/geo\/mapbox/);
  });
  it("le relief, les photos et les passages passent par les routes du contrat", () => {
    expect(js).toMatch(/mapbox-terrain-dem-v1/);
    expect(js).toMatch(/\/montre\/seance\/" \+ encodeURIComponent\(s\.id\) \+ "\/photos"/);
    expect(js).toMatch(/\/montre\/passages\?sport=/);
  });
});
