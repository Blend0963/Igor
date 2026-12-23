import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import { seance, seanceSalle } from "./montre-test-kit.js";
import { CARREAUX_MAX, cadreDe, COTE, lireCarreau, NX, NY, parcours, reliefDe, RELIEF_PAR_MINUTE, type ReliefGeo } from "./montre-relief.js";

// Le relief de la page Sport du mur (croquis 193) : un parcours inventé, un relief inventé (une pente vers l'est).
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

/** Une boucle inventée de `l` × `h` degrés autour de 45,1 / 5,7. */
const boucle = (l: number, h: number, n = 400) => ({
  t: Array.from({ length: n }, (_, i) => i * 10),
  lat: Array.from({ length: n }, (_, i): number | null => 45.1 + h * Math.sin((i / (n - 1)) * 2 * Math.PI)),
  lon: Array.from({ length: n }, (_, i): number | null => 5.7 + l * Math.cos((i / (n - 1)) * 2 * Math.PI)),
  alt: Array.from({ length: n }, (_, i): number | null => 300 + i),
});
/** Un relief qui monte d'un mètre par point de carreau vers l'est, continu d'un carreau à l'autre. */
const enPente = (x0: number) => (_z: number, x: number): Int16Array => Int16Array.from({ length: COTE * COTE }, (_, k) => (x - x0) * COTE + (k % COTE));

function faux(o: { panne?: boolean; creux?: number } = {}) {
  const appels: string[] = [];
  const geo: ReliefGeo = { carreau: async (z, x, y) => {
    appels.push(`${z}/${x}/${y}`);
    return o.panne ? null : o.creux !== undefined ? new Int16Array(COTE * COTE).fill(o.creux) : enPente(Math.floor((185.7 / 360) * 2 ** z) - 2)(z, x);
  } };
  return { geo, appels };
}

describe("le parcours", () => {
  it("240 points au plus, à distance égale ; les kilomètres suivent la distance de la montre", () => {
    const p = parcours(boucle(0.02, 0.02), 9_000)!;
    expect(p.length).toBe(240);
    expect(p[0].km).toBe(0);
    expect(p[239].km).toBeCloseTo(9, 5);
    expect(p[120].km).toBeCloseTo(9 * 120 / 239, 2);
    expect(p[0].alt).toBe(300);
    expect(p[239].alt).toBe(699);
  });
  it("les trous du GPS et de l'altimètre ne s'inventent pas : un point sans altitude reste sans", () => {
    const f = boucle(0.02, 0.02);
    for (let i = 100; i < 140; i++) { f.lat[i] = null; f.lon[i] = null; }
    for (let i = 200; i < 400; i++) f.alt[i] = null;
    const p = parcours(f, null)!;
    expect(p.every((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon))).toBe(true);
    expect(p[10].alt).not.toBeNull();
    expect(p[200].alt).toBeNull();
    expect(parcours({ ...f, alt: undefined }, null)![10].alt).toBeNull();
  });
  it("une pause (cent points au même endroit) n'écrase pas le profil", () => {
    const f = boucle(0.02, 0.02);
    for (let i = 100; i < 200; i++) { f.lat[i] = f.lat[100]; f.lon[i] = f.lon[100]; }
    const p = parcours(f, null)!;
    const pas = p.slice(1).map((x, i) => x.km - p[i].km);
    expect(Math.max(...pas) - Math.min(...pas)).toBeLessThan(1e-6);
  });
  it("sans deux positions : pas de parcours", () => {
    expect(parcours({ t: [0, 1], lat: [null, 45], lon: [null, 5] }, 100)).toBeNull();
    expect(parcours({ t: [0, 1] }, 100)).toBeNull();
    expect(parcours({ t: [0, 1], lat: [45, 45], lon: [5, 5] }, 100)).toBeNull();
  });
});

describe("le cadre", () => {
  it("le tracé tient dans le cadre, marges comprises, dans les deux sens", () => {
    for (const [l, h] of [[0.01, 0.05], [0.08, 0.01], [0.0001, 0.0001], [0.9, 0.7]]) {
      const p = parcours(boucle(l, h), null)!, c = cadreDe(p);
      for (const q of p) { const [x, y] = c.place(q.lat, q.lon); expect(x).toBeGreaterThan(0.1); expect(x).toBeLessThan(0.9); expect(y).toBeGreaterThan(0.1); expect(y).toBeLessThan(0.9); }
      expect(c.tourne).toBe(l * 0.7059 > h);
      expect(c.largeurM).toBeGreaterThanOrEqual(800);
    }
  });
  it("un tracé large est tourné d'un quart, sans miroir : l'est en haut, le sud à droite", () => {
    const c = cadreDe(parcours(boucle(0.08, 0.01), null)!);
    const [cx, cy] = c.place(45.1, 5.7), [ex, ey] = c.place(45.1, 5.72), [sx, sy] = c.place(45.095, 5.7);
    expect(ey).toBeLessThan(cy); expect(ex).toBeCloseTo(cx, 6);
    expect(sx).toBeGreaterThan(cx); expect(sy).toBeCloseTo(cy, 6);
    const [la, lo] = c.position(ex, ey);
    expect(la).toBeCloseTo(45.1, 9); expect(lo).toBeCloseTo(5.72, 9);
  });
});

describe("le relief", () => {
  it("quelques carreaux, chacun une fois ; la pente est celle des carreaux, sans marche entre deux", async () => {
    for (const [l, h] of [[0.02, 0.02], [0.3, 0.5], [0.0005, 0.0005], [2, 3]]) {
      const g = faux(), c = cadreDe(parcours(boucle(l, h), null)!), r = await reliefDe(c, g.geo, 0);
      expect(g.appels.length).toBeLessThanOrEqual(CARREAUX_MAX);
      expect(new Set(g.appels).size).toBe(g.appels.length);
      expect(g.appels.every((a) => Number(a.split("/")[0]) >= 4 && Number(a.split("/")[0]) <= 13)).toBe(true);
      expect(r!.length).toBe((NX + 1) * (NY + 1));
      if (c.tourne) continue;
      const pas = Array.from({ length: NX }, (_, i) => r![i + 1] - r![i]);
      expect(Math.min(...pas)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...pas) - Math.min(...pas)).toBeLessThanOrEqual(1);
    }
  });
  it("un carreau manquant : pas de relief du tout", async () => {
    const c = cadreDe(parcours(boucle(0.02, 0.02), null)!);
    let n = 0;
    expect(await reliefDe(c, { carreau: async () => (n++ ? null : new Int16Array(COTE * COTE)) }, 0)).toBeNull();
    expect(await reliefDe(c, { carreau: async () => { throw new Error("coupé"); } }, 0)).toBeNull();
  });
  it("le fond de la mer n'est pas une montagne", async () => {
    const c = cadreDe(parcours(boucle(0.02, 0.02), null)!);
    expect(new Set(await reliefDe(c, faux({ creux: -900 }).geo, 5))).toEqual(new Set([0]));
    expect(new Set(await reliefDe(c, faux({ creux: -300 }).geo, -420))).toEqual(new Set([-300]));
  });
  it("le carreau d'igor-geo est relu : taille exacte, sinon rien", () => {
    const b = Buffer.alloc(COTE * COTE * 2); b.writeInt16LE(-12, 0); b.writeInt16LE(1234, 2);
    const v = lireCarreau(200, { ok: true, alt: b.toString("base64") })!;
    expect([v[0], v[1], v.length]).toEqual([-12, 1234, COTE * COTE]);
    expect(lireCarreau(502, { ok: false })).toBeNull();
    expect(lireCarreau(200, { ok: true, alt: b.subarray(2).toString("base64") })).toBeNull();
    expect(lireCarreau(200, { ok: true, alt: 3 })).toBeNull();
    expect(lireCarreau(200, null)).toBeNull();
  });
});

async function banc(relief?: ReliefGeo) {
  const carnets = new Carnets({ fuseau: () => "Europe/Paris" });
  const b = await bench(ROLES, { log: () => {}, montre: { carnets, fuseau: () => "Europe/Paris", ...(relief ? { relief } : {}) } });
  ouvert = b;
  const tel = await b.device("telephone", "Tél", "camille");
  await tel("POST", "/montre/seance", seance({ id: "s-1", activite: "randonnee" }));
  await tel("POST", "/montre/seance", seanceSalle({ id: "s-2" }));
  return { b, tel };
}

describe("GET /montre/seance/:id/relief", () => {
  it("le tracé dans le cadre et le relief ; ensuite gardé, sans rien redemander", async () => {
    const g = faux(), { tel } = await banc(g.geo);
    const r = await tel("GET", "/montre/seance/s-1/relief"), j = await r.json() as Lu;
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(j.gps).toBe(true);
    expect(j.trace.length).toBe(240);
    expect(j.trace.every((p: number[]) => p.length === 4 && p[0] > 0 && p[0] < 1 && p[1] > 0 && p[1] < 1)).toBe(true);
    expect(j.relief).toMatchObject({ nx: NX, ny: NY });
    expect(j.relief.alt.length).toBe((NX + 1) * (NY + 1));
    // Aucune position ne part au mur : seulement des places dans le cadre.
    expect(Object.keys(j).sort()).toEqual(["cadre", "gps", "relief", "trace"]);
    expect(Object.keys(j.cadre).sort()).toEqual(["largeurM", "tourne"]);
    const n = g.appels.length;
    expect(await (await tel("GET", "/montre/seance/s-1/relief")).json()).toEqual(j);
    expect(g.appels.length).toBe(n);
  });
  it("relief injoignable, ou sans igor-geo : le tracé reste ; il est redemandé la fois d'après", async () => {
    const o = { panne: true }, g = faux(o), { tel } = await banc(g.geo);
    const j = await (await tel("GET", "/montre/seance/s-1/relief")).json() as Lu;
    expect(j.relief).toBeNull(); expect(j.trace.length).toBe(240);
    o.panne = false;
    expect((await (await tel("GET", "/montre/seance/s-1/relief")).json() as Lu).relief).not.toBeNull();
    ouvert?.close();
    const sans = await banc();
    expect((await (await sans.tel("GET", "/montre/seance/s-1/relief")).json() as Lu)).toMatchObject({ gps: true, relief: null });
  });
  it("une séance sans position : ni tracé ni relief, rien n'est demandé", async () => {
    const g = faux(), { tel } = await banc(g.geo);
    expect(await (await tel("GET", "/montre/seance/s-2/relief")).json()).toEqual({ gps: false, cadre: null, trace: [], relief: null });
    expect(g.appels).toEqual([]);
  });
  it("les portes du carnet : inconnue 404, un autre propriétaire 404, un appareil sans droit 403, trop de demandes 429 ; effacée, elle n'est plus servie", async () => {
    const { b, tel } = await banc(faux().geo);
    expect((await tel("GET", "/montre/seance/s-9/relief")).status).toBe(404);
    expect((await tel("GET", "/montre/seance/..%2Fx/relief")).status).toBe(404);
    expect((await (await b.device("telephone", "Autre", "alex"))("GET", "/montre/seance/s-1/relief")).status).toBe(404);
    expect((await (await b.device("tablette", "Tab", "camille"))("GET", "/montre/seance/s-1/relief")).status).toBe(403);
    expect((await tel("GET", "/montre/seance/s-1/relief")).status).toBe(200);
    await tel("DELETE", "/montre/seance/s-1");
    expect((await tel("GET", "/montre/seance/s-1/relief")).status).toBe(404);
    let dernier = 0;
    for (let i = 0; i <= RELIEF_PAR_MINUTE; i++) dernier = (await tel("GET", "/montre/seance/s-2/relief")).status;
    expect(dernier).toBe(429);
  });
});
