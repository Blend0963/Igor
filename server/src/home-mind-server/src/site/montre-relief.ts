/**
 * Le relief d'une séance, pour la page Sport du mur (croquis 193 et 194) : le tracé de la montre posé sur le vrai terrain.
 *
 *   GET /montre/seance/:id/relief (les deux portes du carnet ; au mur : clé présente, par `/moi`)
 *     → { gps, cadre: {largeurM, tourne} | null,
 *         trace: [[x, y, km, alt | null]] ≤ TRACE_POINTS,          (x, y : de 0 à 1 dans le cadre ; alt : celle de la montre, en m)
 *         relief: {nx, ny, alt: (nx + 1) × (ny + 1) entiers, en m, rangée par rangée} | null }
 *     sans position : gps faux, rien d'autre ; `relief` nul : la source du relief (ou igor-geo) ne répond pas, le tracé reste.
 *     404 « introuvable », 429 au-delà de RELIEF_PAR_MINUTE par clé.
 *
 * Vie privée : le tracé ne sort pas du cœur, même vers igor-geo : on ne lui demande que des NUMÉROS de carreaux
 * (`GET /geo/relief?t=z/x/y`, igor_geo/areas/relief.py), qu'il prend à la source publique et garde. Le mur ne reçoit pas
 * de position, seulement des places dans le cadre. Rien au journal.
 *
 * Le cadre a la forme de la maquette (849 × 1 398) : un tracé plus large que haut est tourné d'un quart de tour (l'est en
 * haut). Un relief entier est gardé en mémoire (RELIEFS_GARDES par carnet) ; une panne ne l'est pas.
 */
import type { Request, Response, Router } from "express";
import type { CarnetMontre } from "./montre-carnet.js";
import { ID_SEANCE } from "./montre-contrat.js";
import { metres } from "./montre-sport.js";

export const COTE = 256;
export const NX = 56;
export const NY = 92;
export const TRACE_POINTS = 240;
export const CARREAUX_MAX = 12;
export const RELIEF_PAR_MINUTE = 30;
const RELIEFS_GARDES = 12;
const ZOOM_MIN = 4, ZOOM_MAX = 13;
/** La forme du cadre (hauteur pour une largeur de 1), la part que le tracé y prend, et la plus petite largeur (m). */
const FORME = 1398 / 849, PART_X = 0.72, PART_Y = 0.79, LARGEUR_MIN = 800;
/** Au-delà, le tracé part sans relief : le mur n'attend pas une source muette. */
const ATTENTE_MS = 10_000;
const M_PAR_DEGRE = 111_320;

export interface ReliefGeo {
  /** Les altitudes d'un carreau (256 × 256, du nord au sud), ou null : igor-geo ou sa source ne répond pas. */
  carreau(z: number, x: number, y: number): Promise<Int16Array | null>;
}
export interface PointParcours { lat: number; lon: number; km: number; alt: number | null }
type Flux = { t?: number[]; lat?: Array<number | null>; lon?: Array<number | null>; alt?: Array<number | null> };

const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Le parcours, en points à distance égale ; les kilomètres sont ceux de la montre (`distanceM`). null : pas de tracé. */
export function parcours(f: Flux, distanceM: number | null): PointParcours[] | null {
  const la = f.lat ?? [], lo = f.lon ?? [], al = f.alt ?? [];
  const pts: Array<{ lat: number; lon: number; d: number; alt: number | null }> = [];
  for (let i = 0; i < Math.min(la.length, lo.length); i++) {
    const a = la[i], o = lo[i];
    if (!nombre(a) || !nombre(o) || Math.abs(a) > 85 || Math.abs(o) > 180) continue;
    const p = pts[pts.length - 1], alt = al[i];
    pts.push({ lat: a, lon: o, d: p ? p.d + metres([p.lat, p.lon], [a, o]) : 0, alt: nombre(alt) ? alt : null });
  }
  const total = pts.length ? pts[pts.length - 1].d : 0;
  if (total < 1) return null;
  // La montre mesure mieux qu'une somme de points ; une distance sans rapport avec le tracé n'est pas suivie.
  const k = distanceM && distanceM > total / 2 && distanceM < total * 2 ? distanceM / total : 1;
  const out: PointParcours[] = [];
  let j = 0;
  for (let i = 0; i < TRACE_POINTS; i++) {
    const d = (total * i) / (TRACE_POINTS - 1);
    while (j < pts.length - 2 && pts[j + 1].d < d) j++;
    const a = pts[j], b = pts[j + 1], u = b.d > a.d ? Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : 0;
    const alt = a.alt !== null && b.alt !== null ? a.alt + (b.alt - a.alt) * u : u < 0.5 ? a.alt : b.alt;
    out.push({ lat: a.lat + (b.lat - a.lat) * u, lon: a.lon + (b.lon - a.lon) * u, km: (d * k) / 1000, alt });
  }
  return out;
}

export interface Cadre {
  largeurM: number;
  tourne: boolean;
  /** La place d'une position dans le cadre, de 0 à 1 (x vers la droite, y vers le bas). */
  place(lat: number, lon: number): [number, number];
  /** L'inverse : [lat, lon]. */
  position(x: number, y: number): [number, number];
}

export function cadreDe(p: readonly PointParcours[]): Cadre {
  let s = 90, n = -90, w = 180, e = -180;
  for (const q of p) { s = Math.min(s, q.lat); n = Math.max(n, q.lat); w = Math.min(w, q.lon); e = Math.max(e, q.lon); }
  const lat0 = (s + n) / 2, lon0 = (w + e) / 2, mLon = M_PAR_DEGRE * Math.cos((lat0 * Math.PI) / 180);
  const est = (e - w) * mLon, nord = (n - s) * M_PAR_DEGRE, tourne = est > nord;
  const [l, h] = tourne ? [nord, est] : [est, nord];
  const L = Math.max(LARGEUR_MIN, l / PART_X, h / PART_Y / FORME), H = L * FORME;
  return {
    largeurM: L, tourne,
    place: (lat, lon) => {
      const x = (lon - lon0) * mLon, y = (lat0 - lat) * M_PAR_DEGRE;
      return tourne ? [y / L + 0.5, -x / H + 0.5] : [x / L + 0.5, y / H + 0.5];
    },
    position: (x, y) => {
      const a = (x - 0.5) * L, b = (y - 0.5) * H, [ve, vs] = tourne ? [-b, a] : [a, b];
      return [lat0 - vs / M_PAR_DEGRE, lon0 + ve / mLon];
    },
  };
}

/** Une position en points de carreau (Mercator du web), au zoom z. */
function enPoints(lat: number, lon: number, z: number): [number, number] {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180, n = COTE * 2 ** z;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
}

/** Les altitudes du cadre, (NX + 1) × (NY + 1) ; null s'il manque un carreau. `basTrace` : le plus bas du tracé, connu ou 0. */
export async function reliefDe(c: Cadre, geo: ReliefGeo, basTrace: number): Promise<number[] | null> {
  const [lat] = c.position(0.5, 0.5), maille = c.largeurM / NX;
  let z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.ceil(Math.log2((156_543 * Math.cos((lat * Math.PI) / 180) * 2) / maille))));
  let points: Array<[number, number]> = [], voulus = new Set<string>();
  for (; ; z--) {
    points = []; voulus = new Set();
    const n = COTE * 2 ** z;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      // Le milieu d'un point de carreau porte son altitude ; au bord du monde, le dernier point sert encore.
      const [x, y] = enPoints(...c.position(i / NX, j / NY), z);
      const p: [number, number] = [Math.max(0, Math.min(n - 1.001, x - 0.5)), Math.max(0, Math.min(n - 1.001, y - 0.5))];
      points.push(p);
      for (const a of [0, 1]) for (const b of [0, 1]) voulus.add(`${Math.floor((Math.floor(p[0]) + a) / COTE)}/${Math.floor((Math.floor(p[1]) + b) / COTE)}`);
    }
    if (voulus.size <= CARREAUX_MAX || z <= ZOOM_MIN) break;
  }
  if (voulus.size > CARREAUX_MAX) return null;
  const lus = new Map<string, Int16Array>();
  try {
    const l = await Promise.all([...voulus].map(async (k) => [k, await geo.carreau(z, ...(k.split("/").map(Number) as [number, number]))] as const));
    for (const [k, v] of l) { if (!v) return null; lus.set(k, v); }
  } catch { return null; }
  // Le fond de la mer est dans les données : il est ramené au niveau de l'eau, sauf si le tracé passe vraiment en dessous.
  const eau = Math.min(0, basTrace);
  const lire = (x: number, y: number) => Math.max(eau, lus.get(`${Math.floor(x / COTE)}/${Math.floor(y / COTE)}`)![(y % COTE) * COTE + (x % COTE)]);
  return points.map(([x, y]) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    return Math.round((lire(i, j) * (1 - u) + lire(i + 1, j) * u) * (1 - v) + (lire(i, j + 1) * (1 - u) + lire(i + 1, j + 1) * u) * v);
  });
}

/** La réponse d'igor-geo relue : la taille exacte, sinon rien. */
export function lireCarreau(status: number, body: unknown): Int16Array | null {
  const b = body as { ok?: unknown; alt?: unknown } | null | undefined;
  if (status !== 200 || !b || typeof b !== "object" || b.ok !== true || typeof b.alt !== "string") return null;
  const o = Buffer.from(b.alt, "base64");
  if (o.length !== COTE * COTE * 2) return null;
  return Int16Array.from({ length: COTE * COTE }, (_, i) => o.readInt16LE(i * 2));
}

// ---------- la route ----------

export interface ReliefPorte {
  carnet: (req: Request, res: Response) => CarnetMontre | undefined;
  now: () => number;
  cle: (req: Request) => string;
  geo?: ReliefGeo;
}
interface ReponseRelief { gps: boolean; cadre: { largeurM: number; tourne: boolean } | null; trace: Array<[number, number, number, number | null]>; relief: { nx: number; ny: number; alt: number[] } | null }

const rond = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

export async function reliefSeance(c: CarnetMontre, id: string, geo: ReliefGeo | undefined, attenteMs = ATTENTE_MS): Promise<ReponseRelief | undefined> {
  const s = c.lireSeance(id);
  if (!s) return undefined;
  const p = s.gps ? parcours(s.flux, s.distanceM) : null;
  if (!p) return { gps: false, cadre: null, trace: [], relief: null };
  const cadre = cadreDe(p);
  let alt: number[] | null = null;
  if (geo) {
    let minuterie: NodeJS.Timeout | undefined;
    const trop = new Promise<null>((ok) => { minuterie = setTimeout(() => ok(null), attenteMs); });
    alt = await Promise.race([reliefDe(cadre, geo, Math.min(0, ...p.map((x) => x.alt ?? 0))), trop]);
    clearTimeout(minuterie);
  }
  return {
    gps: true, cadre: { largeurM: Math.round(cadre.largeurM), tourne: cadre.tourne },
    trace: p.map((x) => { const [a, b] = cadre.place(x.lat, x.lon); return [rond(a, 4), rond(b, 4), rond(x.km, 3), x.alt === null ? null : Math.round(x.alt)]; }),
    relief: alt ? { nx: NX, ny: NY, alt } : null,
  };
}

export function reliefRoute(router: Router, p: ReliefPorte): void {
  const vus = new Map<string, number[]>();
  const permis = (cle: string): boolean => {
    const t = p.now();
    if (vus.size > 1000) for (const [k, v] of vus) if (!v.some((x) => t - x < 60_000)) vus.delete(k);
    const l = (vus.get(cle) ?? []).filter((x) => t - x < 60_000);
    vus.set(cle, l);
    if (l.length >= RELIEF_PAR_MINUTE) return false;
    l.push(t);
    return true;
  };
  const gardes = new WeakMap<CarnetMontre, Map<string, ReponseRelief>>();

  router.get("/montre/seance/:id/relief", async (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const absente = () => void res.status(404).json({ ok: false, error: "introuvable" });
    if (!ID_SEANCE.test(id) || !c.base.prepare("SELECT 1 FROM seances WHERE id = ?").get(id)) return absente();
    if (!permis(p.cle(req))) return void res.status(429).json({ ok: false, error: "too soon" });
    const g = gardes.get(c) ?? gardes.set(c, new Map()).get(c)!;
    const r = g.get(id) ?? await reliefSeance(c, id, p.geo);
    if (!r) return absente();
    // Gardé seulement entier : une panne sera redemandée. Le moins récemment vu part le premier.
    g.delete(id);
    if (r.relief) g.set(id, r);
    if (g.size > RELIEFS_GARDES) g.delete(g.keys().next().value!);
    res.setHeader("Cache-Control", "private, no-store");
    res.json(r);
  });
}
