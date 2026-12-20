/**
 * Igor Sport (croquis 148, conception `architecture/2026-12-19-igor-sport.md` dans l'atelier) : le casier, la collection
 * des sommets, le territoire et le fantôme. Calculs purs sur les traces que la montre a mesurées ; les sommets et les
 * sentiers viennent d'igor-geo (OSM). Deux portes (montre-sport est monté par `lectures` d'app-montre.ts).
 *
 *   GET  /montre/casier       → {objets: [{id, nom, marque, place, sport, depuis, retire, km, heures, seances,
 *                                departKm, departSeances, departHeures, usurePct, palier}], sets: [{id, nom, sport, objets, parDefaut}]}
 *                                (le palier se compte en km, en heures pour une montre : < 100, ≥ 100, ≥ 500, ≥ 1 000 ;
 *                                km, heures et séances comptent le départ d'un objet déjà utilisé ; une séance compte
 *                                pour chaque objet porté : voir `equipementDe` de montre-bilan.ts)
 *   GET  /montre/collection   → {pistes: [{id, nom, sorte, niveau, couleur, seance, debut, fois}], sommets: [{id, nom, alt, lat, lon, seance, debut}],
 *                                total, saison, objectif, aTraiter, enCours}
 *     (une piste : descendue par une séance de ski ou de snowboard, la trace à moins de 40 m de 60 % de ses points ;
 *      la première descente et le nombre de séances ; jamais une remontée)
 *                                (objectif : le réglage objectifSommets, null sans lui)
 *                                Un sommet d'OSM d'altitude connue est « atteint » quand une trace passe à moins de
 *                                60 m (SOMMET_RAYON_M) ; la séance la plus ancienne garde la médaille. Quelques séances
 *                                (COLLECTION_PAR_DEMANDE) sont lues à chaque demande, les plus anciennes d'abord, et
 *                                gardées comme lues ; une case d'igor-geo encore inconnue arrête le tour (`enCours`).
 *   GET  /montre/territoire[?seance=id] → {rayonKm, celluleM, pas: [dLat, dLon], sentiers, parcourues, pct, cellules: [[i, j]],
 *                                enCours} : la part des cellules de ~150 m traversées par un sentier balisé à moins de
 *                                20 km de la maison que vos traces ont parcourues (404 « position inconnue » sans maison) ;
 *                                avec `seance`, en plus `seance: {id, nouvelles, gagnePct}`, les cellules qu'elle a
 *                                parcourues la première (400 id mal formé, 404 séance inconnue).
 *   POST /montre/fantome {points: [[lat, lon]] 2..2000}
 *                             → {fantome: null | {seance, debut, dureeS, points: [[lat, lon, s]] ≤ 300}} : votre meilleur
 *                                temps passé sur ce tracé (une séance dont la trace passe à moins de 50 m d'au moins 90 %
 *                                des points, dans le sens du tracé).
 *
 * Quotas : SPORT_PAR_MINUTE demandes par minute et par clé pour la collection, le territoire et le fantôme (429).
 * Règle de la santé : rien vers Home Assistant, le mur, la mémoire longue ; le journal n'en dit rien.
 */
import type { Request, Response, Router } from "express";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import type { CarnetMontre, SeanceLue } from "./montre-carnet.js";
import { totauxMateriel, type Casier, type ChoixSeances } from "./montre-bilan.js";
import { dateLocale } from "./montre-calculs.js";
import { ID_SEANCE } from "./montre-contrat.js";

export const SOMMET_RAYON_M = 60;
export const COLLECTION_PAR_DEMANDE = 4;
export const TERRITOIRE_RAYON_KM = 20;
export const CELLULE_M = 150;
export const FANTOME_RAYON_M = 50;
export const FANTOME_COUVERTURE = 0.9;
export const SPORT_PAR_MINUTE = 6;
const TRACE_MAX = 1_000;
const FANTOME_SEANCES = 200;
const M_PAR_DEGRE = 111_320;

export type Palier = "commun" | "rare" | "epique" | "legendaire";
type Pt = [number, number];

export interface SommetGeo { id: string; sorte: string; nom: string; alt: number | null; lat: number; lon: number }
/** Une piste de ski d'OSM (igor-geo `/geo/pistes`) : ses lignes en [lat, lon]. */
export interface PisteGeo { id: string; nom: string; sorte: string; niveau: string; couleur: string; lignes: Pt[][] }
/** Ce qu'igor-geo rend ; null : igor-geo absent ou en panne. */
export interface SportGeo {
  sommets(bbox: [number, number, number, number]): Promise<{ lieux: SommetGeo[]; pending: boolean } | null>;
  sentiers(x: number, y: number): Promise<{ lignes: Pt[][]; pending: boolean } | null>;
  pistes?(x: number, y: number): Promise<{ pistes: PisteGeo[]; pending: boolean } | null>;
}

export function palier(valeur: number): Palier {
  return valeur >= 1000 ? "legendaire" : valeur >= 500 ? "epique" : valeur >= 100 ? "rare" : "commun";
}

const un = (n: number) => Math.round(n * 10) / 10;

/** Le casier : chaque objet avec ses km (ses heures pour une montre), départ compris, son usure et son palier. */
export function casier(r: Casier, seances: readonly SeanceLue[], choix: ChoixSeances | ReadonlyMap<string, string>, tz: string) {
  const tot = totauxMateriel(r, seances, choix, tz);
  return r.materiel.map((m) => {
    const t = tot.get(m.id)!;
    const heures = un(t.s / 3600);
    return {
      id: m.id, nom: m.nom, marque: m.marque ?? null, place: m.place ?? "autre", sport: m.sport, depuis: m.depuis, retire: m.retire,
      km: un(t.km), heures, seances: t.n,
      departKm: m.departKm ?? null, departSeances: m.departSeances ?? null, departHeures: m.departHeures ?? null,
      usurePct: m.kmMax ? un((t.km / m.kmMax) * 100) : null,
      palier: palier(m.place === "montre" ? heures : t.km),
    };
  });
}

/** Distance en mètres d'un point à un segment (projection locale, assez juste à l'échelle d'une sortie). */
function auSegment(p: Pt, a: Pt, b: Pt): number {
  const k = Math.cos((p[0] * Math.PI) / 180) * M_PAR_DEGRE;
  const ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * M_PAR_DEGRE;
  const bx = (b[1] - p[1]) * k, by = (b[0] - p[0]) * M_PAR_DEGRE;
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

export function metres(a: Pt, b: Pt): number {
  const k = Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((a[1] - b[1]) * k, a[0] - b[0]) * M_PAR_DEGRE;
}

/** Les sommets (sorte « sommet », altitude connue) dont la trace passe à moins de `rayon` mètres. */
export function sommetsAtteints(trace: readonly Pt[], sommets: readonly SommetGeo[], rayon = SOMMET_RAYON_M): SommetGeo[] {
  const marge = rayon / M_PAR_DEGRE * 2;
  return sommets.filter((s) => {
    if (s.sorte !== "sommet" || s.alt === null) return false;
    const p: Pt = [s.lat, s.lon];
    for (let i = 0; i < trace.length; i++) {
      const a = trace[i], b = trace[Math.min(i + 1, trace.length - 1)];
      if (Math.min(a[0], b[0]) - marge > p[0] || Math.max(a[0], b[0]) + marge < p[0]) continue;
      if (auSegment(p, a, b) <= rayon) return true;
    }
    return false;
  });
}

/** Une piste est descendue quand la trace passe à moins de PISTE_RAYON_M d'au moins PISTE_PART de ses points. */
export const PISTE_RAYON_M = 40;
export const PISTE_PART = 0.6;

function pres(p: Pt, trace: readonly Pt[], rayon: number): boolean {
  const marge = (rayon / M_PAR_DEGRE) * 2;
  for (let i = 0; i < trace.length; i++) {
    const a = trace[i], b = trace[Math.min(i + 1, trace.length - 1)];
    if (Math.min(a[0], b[0]) - marge > p[0] || Math.max(a[0], b[0]) + marge < p[0]) continue;
    if (auSegment(p, a, b) <= rayon) return true;
  }
  return false;
}

/** Les pistes (jamais une remontée) que la trace a suivies sur la plus grande part de leur longueur. */
export function pistesDescendues(trace: readonly Pt[], pistes: readonly PisteGeo[], rayon = PISTE_RAYON_M): PisteGeo[] {
  if (trace.length < 2) return [];
  const la = trace.map((p) => p[0]), lo = trace.map((p) => p[1]);
  const m = (rayon / M_PAR_DEGRE) * 3;
  const [s, n, w, e] = [Math.min(...la) - m, Math.max(...la) + m, Math.min(...lo) - m * 2, Math.max(...lo) + m * 2];
  return pistes.filter((pi) => {
    if (pi.sorte === "remontee") return false;
    const pts = pi.lignes.flat();
    if (pts.length < 2 || !pts.some((p) => p[0] >= s && p[0] <= n && p[1] >= w && p[1] <= e)) return false;
    // 60 points au plus, régulièrement, pour garder le calcul court sur une longue piste.
    const ech = pts.length <= 60 ? pts : Array.from({ length: 60 }, (_, i) => pts[Math.round((i * (pts.length - 1)) / 59)]);
    return ech.filter((p) => pres(p, trace, rayon)).length >= ech.length * PISTE_PART;
  });
}

/** Les carrés de zoom 10 (x, y) que touche une trace. */
export function carresTrace(trace: readonly Pt[]): Array<[number, number]> {
  const n = 1024;
  const vus = new Set<string>();
  for (const [lat, lon] of trace) {
    const r = (lat * Math.PI) / 180;
    vus.add(`${Math.floor(((lon + 180) / 360) * n)}/${Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)}`);
  }
  return [...vus].map((k) => k.split("/").map(Number) as [number, number]);
}

/** Les boîtes de 0,5° au plus (alignées sur 0,5°) qui couvrent une trace. */
export function boites(trace: readonly Pt[]): Array<[number, number, number, number]> {
  if (!trace.length) return [];
  const la = trace.map((p) => p[0]), lo = trace.map((p) => p[1]);
  const out: Array<[number, number, number, number]> = [];
  for (let i = Math.floor(Math.min(...la) * 2); i <= Math.floor(Math.max(...la) * 2); i++) {
    for (let j = Math.floor(Math.min(...lo) * 2); j <= Math.floor(Math.max(...lo) * 2); j++) {
      const s = i / 2, w = j / 2;
      if (trace.some((p) => p[0] >= s && p[0] <= s + 0.5 && p[1] >= w && p[1] <= w + 0.5)) out.push([w, s, w + 0.5, s + 0.5]);
    }
  }
  return out;
}

/** Les points d'une trace avec leur temps (s depuis le début), sans les trous ; `max` au plus, régulièrement. */
export function traceDe(flux: { t?: number[]; lat?: Array<number | null>; lon?: Array<number | null> }, max = Infinity): Array<[number, number, number]> {
  const t = flux.t ?? [], la = flux.lat ?? [], lo = flux.lon ?? [];
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < Math.min(t.length, la.length, lo.length); i++) {
    const a = la[i], o = lo[i];
    if (typeof a === "number" && typeof o === "number" && Number.isFinite(a) && Number.isFinite(o)) pts.push([a, o, t[i]]);
  }
  if (pts.length <= max) return pts;
  const r: Array<[number, number, number]> = [];
  for (let k = 0; k < max; k++) r.push(pts[Math.round((k * (pts.length - 1)) / (max - 1))]);
  return r;
}

/** Les cellules (clés « i/j ») qu'une ligne traverse, en la suivant tous les `pasM / 3` mètres. */
export function cellulesLigne(ligne: readonly Pt[], pas: [number, number], dans?: (i: number, j: number) => boolean, out = new Set<string>()): Set<string> {
  const ajoute = (p: Pt) => {
    const i = Math.floor(p[0] / pas[0]), j = Math.floor(p[1] / pas[1]);
    if (!dans || dans(i, j)) out.add(`${i}/${j}`);
  };
  for (let k = 0; k < ligne.length; k++) {
    const a = ligne[k];
    ajoute(a);
    const b = ligne[k + 1];
    if (!b) break;
    const n = Math.min(500, Math.ceil(metres(a, b) / (CELLULE_M / 3)));
    for (let u = 1; u < n; u++) ajoute([a[0] + ((b[0] - a[0]) * u) / n, a[1] + ((b[1] - a[1]) * u) / n]);
  }
  return out;
}

export function pasCellule(latMaison: number): [number, number] {
  return [CELLULE_M / M_PAR_DEGRE, CELLULE_M / (M_PAR_DEGRE * Math.cos((latMaison * Math.PI) / 180))];
}

/** Les carrés de zoom 10 (x, y) qui couvrent le cercle de `km` autour de la maison. */
export function carresAutour(maison: { lat: number; lon: number }, km = TERRITOIRE_RAYON_KM): Array<[number, number]> {
  const dLat = (km * 1000) / M_PAR_DEGRE, dLon = dLat / Math.cos((maison.lat * Math.PI) / 180);
  const n = 1024;
  const tx = (lon: number) => Math.floor(((lon + 180) / 360) * n);
  const ty = (lat: number) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n); };
  const out: Array<[number, number]> = [];
  for (let x = tx(maison.lon - dLon); x <= tx(maison.lon + dLon); x++) for (let y = ty(maison.lat + dLat); y <= ty(maison.lat - dLat); y++) out.push([x, y]);
  return out;
}

/**
 * Le fantôme : parmi les traces, celle qui passe à moins de FANTOME_RAYON_M d'au moins 90 % des points, dans leur
 * ordre, en le moins de temps. Rend le temps et ses points horodatés (s depuis le premier point du tracé).
 */
export function fantome(points: readonly Pt[], traces: ReadonlyArray<{ id: string; debut: number; pts: Array<[number, number, number]> }>) {
  let best: { seance: string; debut: number; dureeS: number; points: Array<[number, number, number]> } | null = null;
  const pasG = FANTOME_RAYON_M / M_PAR_DEGRE;
  for (const tr of traces) {
    if (tr.pts.length < 2) continue;
    const k = Math.cos((tr.pts[0][0] * Math.PI) / 180);
    const grille = new Map<string, number[]>();
    tr.pts.forEach((p, i) => {
      const c = `${Math.floor(p[0] / pasG)}/${Math.floor((p[1] * k) / pasG)}`;
      (grille.get(c) ?? grille.set(c, []).get(c)!).push(i);
    });
    let vus = 0, premier = -1, dernier = -1, ordre = true;
    for (const p of points) {
      const ci = Math.floor(p[0] / pasG), cj = Math.floor((p[1] * k) / pasG);
      let meilleur = -1, dMin = Infinity;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        for (const i of grille.get(`${ci + di}/${cj + dj}`) ?? []) {
          const d = metres(p, [tr.pts[i][0], tr.pts[i][1]]);
          if (d <= FANTOME_RAYON_M && d < dMin) { dMin = d; meilleur = i; }
        }
      }
      if (meilleur < 0) continue;
      vus++;
      if (premier < 0) premier = meilleur;
      else if (meilleur + 3 < dernier) ordre = false;
      dernier = Math.max(dernier, meilleur);
    }
    if (!ordre || vus < FANTOME_COUVERTURE * points.length || dernier <= premier) continue;
    const dureeS = tr.pts[dernier][2] - tr.pts[premier][2];
    if (dureeS <= 0 || (best && dureeS >= best.dureeS)) continue;
    const morceau = tr.pts.slice(premier, dernier + 1);
    const t0 = morceau[0][2];
    const reduit = morceau.length <= 300 ? morceau : Array.from({ length: 300 }, (_, i) => morceau[Math.round((i * (morceau.length - 1)) / 299)]);
    best = { seance: tr.id, debut: tr.debut, dureeS, points: reduit.map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5, p[2] - t0] as [number, number, number]) };
  }
  return best;
}

// ---------- le carnet ----------

function tables(c: CarnetMontre): void {
  c.base.exec(`CREATE TABLE IF NOT EXISTS sport_sommets (id TEXT PRIMARY KEY, nom TEXT, alt INTEGER, lat REAL, lon REAL, seance TEXT, debut INTEGER);
    CREATE TABLE IF NOT EXISTS sport_lues (seance TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS sport_pistes (piste TEXT NOT NULL, seance TEXT NOT NULL, debut INTEGER, nom TEXT, sorte TEXT, niveau TEXT, couleur TEXT, PRIMARY KEY (piste, seance));
    CREATE TABLE IF NOT EXISTS sport_pistes_lues (seance TEXT PRIMARY KEY);`);
}

function flux(c: CarnetMontre, id: string): { t?: number[]; lat?: Array<number | null>; lon?: Array<number | null> } {
  const r = c.base.prepare("SELECT flux_gz FROM seances WHERE id = ?").get(id) as { flux_gz: Buffer } | undefined;
  return r ? JSON.parse(gunzipSync(r.flux_gz).toString("utf8")) : {};
}

/** Lit quelques séances de plus pour la collection ; false si igor-geo n'a pas tout (la suite à la prochaine demande). */
export async function avancerCollection(c: CarnetMontre, geo: SportGeo | undefined, n = COLLECTION_PAR_DEMANDE): Promise<boolean> {
  tables(c);
  // Une séance effacée rend ses médailles : ses sommets seront retrouvés par une autre séance, relue.
  const perdus = c.base.prepare("SELECT COUNT(*) AS n FROM sport_sommets WHERE seance NOT IN (SELECT id FROM seances)").get() as { n: number };
  if (perdus.n) c.base.exec("DELETE FROM sport_sommets WHERE seance NOT IN (SELECT id FROM seances); DELETE FROM sport_lues;");
  const a = c.base.prepare("SELECT id, debut FROM seances WHERE lat_min IS NOT NULL AND id NOT IN (SELECT seance FROM sport_lues) ORDER BY debut ASC LIMIT ?").all(n) as Array<{ id: string; debut: number }>;
  if (!a.length) return true;
  if (!geo) return false;
  const garder = c.base.prepare(`INSERT INTO sport_sommets (id, nom, alt, lat, lon, seance, debut) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET seance = excluded.seance, debut = excluded.debut WHERE excluded.debut < sport_sommets.debut`);
  const lue = c.base.prepare("INSERT OR IGNORE INTO sport_lues (seance) VALUES (?)");
  for (const s of a) {
    const trace = traceDe(flux(c, s.id), TRACE_MAX).map((p) => [p[0], p[1]] as Pt);
    const sommets: SommetGeo[] = [];
    for (const b of boites(trace)) {
      const r = await geo.sommets(b);
      if (!r || r.pending) return false;
      sommets.push(...r.lieux);
    }
    const vus = new Set<string>();
    for (const x of sommetsAtteints(trace, sommets)) {
      if (vus.has(x.id)) continue;
      vus.add(x.id);
      garder.run(x.id, x.nom, x.alt, x.lat, x.lon, s.id, s.debut);
    }
    lue.run(s.id);
  }
  return true;
}

/** Les séances de ski et de snowboard (type d'activité du catalogue). */
const SKI = "(COALESCE(json_extract(resume_json, '$.activite'), '') LIKE 'ski%' OR COALESCE(json_extract(resume_json, '$.activite'), '') LIKE 'snowboard%')";

/** Rapproche quelques séances de ski de plus des pistes d'OSM ; false si igor-geo n'a pas tout. */
export async function avancerPistes(c: CarnetMontre, geo: SportGeo | undefined, n = COLLECTION_PAR_DEMANDE): Promise<boolean> {
  tables(c);
  c.base.exec("DELETE FROM sport_pistes WHERE seance NOT IN (SELECT id FROM seances); DELETE FROM sport_pistes_lues WHERE seance NOT IN (SELECT id FROM seances);");
  const a = c.base.prepare(`SELECT id, debut FROM seances WHERE lat_min IS NOT NULL AND ${SKI} AND id NOT IN (SELECT seance FROM sport_pistes_lues) ORDER BY debut ASC LIMIT ?`).all(n) as Array<{ id: string; debut: number }>;
  if (!a.length) return true;
  if (!geo?.pistes) return false;
  const garder = c.base.prepare("INSERT OR REPLACE INTO sport_pistes (piste, seance, debut, nom, sorte, niveau, couleur) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const lue = c.base.prepare("INSERT OR IGNORE INTO sport_pistes_lues (seance) VALUES (?)");
  for (const s of a) {
    const trace = traceDe(flux(c, s.id), TRACE_MAX).map((p) => [p[0], p[1]] as Pt);
    const pistes = new Map<string, PisteGeo>();
    for (const [x, y] of carresTrace(trace)) {
      const r = await geo.pistes(x, y);
      if (!r || r.pending) return false;
      for (const pi of r.pistes) pistes.set(pi.id, pi);
    }
    for (const pi of pistesDescendues(trace, [...pistes.values()])) garder.run(pi.id, s.id, s.debut, pi.nom, pi.sorte, pi.niveau, pi.couleur);
    lue.run(s.id);
  }
  return true;
}

export function collection(c: CarnetMontre, annee: string, tz: string) {
  tables(c);
  const sommets = c.base.prepare("SELECT id, nom, alt, lat, lon, seance, debut FROM sport_sommets ORDER BY alt DESC").all() as Array<{ id: string; nom: string; alt: number; lat: number; lon: number; seance: string; debut: number }>;
  const reste = c.base.prepare("SELECT COUNT(*) AS n FROM seances WHERE lat_min IS NOT NULL AND id NOT IN (SELECT seance FROM sport_lues)").get() as { n: number };
  // Une piste par ligne : sa première descente (la plus ancienne séance) et le nombre de séances qui l'ont descendue.
  const pistes = (c.base.prepare(`SELECT piste AS id, nom, sorte, niveau, couleur, seance, debut, fois FROM (
      SELECT p.*, COUNT(*) OVER (PARTITION BY piste) AS fois, ROW_NUMBER() OVER (PARTITION BY piste ORDER BY debut ASC, seance ASC) AS rang FROM sport_pistes p
    ) WHERE rang = 1 ORDER BY debut DESC LIMIT 500`).all() as Array<Record<string, unknown>>)
    .map((x) => ({ id: x.id, nom: x.nom ?? "", sorte: x.sorte, niveau: x.niveau ?? "", couleur: x.couleur, seance: x.seance, debut: x.debut, fois: x.fois }));
  return {
    pistes,
    sommets, total: sommets.length, saison: sommets.filter((x) => dateLocale(x.debut, tz).startsWith(`${annee}-`)).length, aTraiter: reste.n,
    objectif: c.lireReglages().objectifSommets ?? null,
  };
}

/** Le territoire autour de la maison ; `enCours` quand igor-geo n'a pas encore tous les sentiers. */
export async function territoire(c: CarnetMontre, maison: { lat: number; lon: number }, geo: SportGeo | undefined, seance?: string) {
  const pas = pasCellule(maison.lat);
  const rayon = TERRITOIRE_RAYON_KM * 1000;
  const ci = maison.lat / pas[0], cj = maison.lon / pas[1];
  const dans = (i: number, j: number) => Math.hypot((i + 0.5 - ci) * CELLULE_M, (j + 0.5 - cj) * CELLULE_M) <= rayon;
  const sentiers = new Set<string>();
  let enCours = !geo;
  for (const [x, y] of geo ? carresAutour(maison) : []) {
    const r = await geo!.sentiers(x, y);
    if (!r || r.pending) enCours = true;
    for (const l of r?.lignes ?? []) cellulesLigne(l, pas, dans, sentiers);
  }
  const d = (rayon / M_PAR_DEGRE) * 1.5, dl = d / Math.cos((maison.lat * Math.PI) / 180);
  const ids = c.base.prepare("SELECT id, debut FROM seances WHERE lat_min IS NOT NULL AND lat_min <= ? AND lat_max >= ? AND lon_min <= ? AND lon_max >= ? ORDER BY debut DESC LIMIT 2000")
    .all(maison.lat + d, maison.lat - d, maison.lon + dl, maison.lon - dl) as Array<{ id: string; debut: number }>;
  // De la plus ancienne à la plus récente : une cellule revient à la première séance qui l'a parcourue.
  ids.sort((a, b) => a.debut - b.debut || (a.id < b.id ? -1 : 1));
  const parcourues = new Set<string>();
  let nouvelles: number | null = null;
  for (const { id } of ids) {
    const avant = parcourues.size;
    cellulesLigne(traceDe(flux(c, id), 5_000).map((p) => [p[0], p[1]] as Pt), pas, (i, j) => sentiers.has(`${i}/${j}`), parcourues);
    if (id === seance) nouvelles = parcourues.size - avant;
  }
  const cellules = [...parcourues].slice(0, 20_000).map((k) => k.split("/").map(Number) as [number, number]);
  const part = (n: number) => sentiers.size ? Math.round((n / sentiers.size) * 1000) / 10 : 0;
  return {
    rayonKm: TERRITOIRE_RAYON_KM, celluleM: CELLULE_M, pas, sentiers: sentiers.size, parcourues: parcourues.size,
    pct: part(parcourues.size), cellules, enCours,
    // La séance demandée : hors des 20 km (ou sans tracé), elle n'a rien gagné.
    ...(seance ? { seance: { id: seance, nouvelles: nouvelles ?? 0, gagnePct: part(nouvelles ?? 0) } } : {}),
  };
}

const pointsSchema = z.object({ points: z.array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])).min(2).max(2000) }).strict();

export function traceFantomes(c: CarnetMontre, points: readonly Pt[]) {
  const la = points.map((p) => p[0]), lo = points.map((p) => p[1]);
  const m = 0.001;
  const ids = c.base.prepare("SELECT id, debut FROM seances WHERE lat_min IS NOT NULL AND lat_min <= ? AND lat_max >= ? AND lon_min <= ? AND lon_max >= ? ORDER BY debut DESC LIMIT ?")
    .all(Math.min(...la) + m, Math.max(...la) - m, Math.min(...lo) + m, Math.max(...lo) - m, FANTOME_SEANCES) as Array<{ id: string; debut: number }>;
  return ids.map((s) => ({ id: s.id, debut: s.debut, pts: traceDe(flux(c, s.id), 20_000) }));
}

// ---------- les routes ----------

export interface SportPorte {
  carnet: (req: Request, res: Response) => CarnetMontre | undefined;
  now: () => number;
  cle: (req: Request) => string;
  corps: (req: Request) => unknown;
  fuseau: () => string;
  choix: (c: CarnetMontre) => ChoixSeances;
  geo?: SportGeo;
  maison?: () => Promise<{ lat: number; lon: number } | undefined>;
}

export function sportRoutes(router: Router, p: SportPorte): void {
  const vus = new Map<string, number[]>();
  const permis = (cle: string): boolean => {
    const t = p.now();
    const l = (vus.get(cle) ?? []).filter((x) => t - x < 60_000);
    if (vus.size > 1000) for (const [k, v] of vus) if (!v.some((x) => t - x < 60_000)) vus.delete(k);
    if (l.length >= SPORT_PAR_MINUTE) { vus.set(cle, l); return false; }
    l.push(t);
    vus.set(cle, l);
    return true;
  };
  const erreur = (res: Response, s: number, mot: string) => void res.status(s).json({ ok: false, error: mot });

  router.get("/montre/casier", (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    res.setHeader("Cache-Control", "private, no-store");
    const r = c.lireReglages();
    res.json({ objets: casier({ materiel: r.materiel ?? [], sets: r.sets ?? [] }, c.lireSeances(p.now() + 86_400_000, 20_000), p.choix(c), p.fuseau()), sets: r.sets ?? [] });
  });

  router.get("/montre/collection", async (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    if (!permis(p.cle(req))) return erreur(res, 429, "too soon");
    let fini = false;
    try { fini = await avancerCollection(c, p.geo); } catch { fini = false; }
    try { fini = (await avancerPistes(c, p.geo)) && fini; } catch { fini = false; }
    const tz = p.fuseau();
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ ...collection(c, dateLocale(p.now(), tz).slice(0, 4), tz), enCours: !fini });
  });

  router.get("/montre/territoire", async (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    if (!permis(p.cle(req))) return erreur(res, 429, "too soon");
    let maison: { lat: number; lon: number } | undefined;
    try { maison = await p.maison?.(); } catch { maison = undefined; }
    if (!maison) return erreur(res, 404, "position inconnue");
    const seance = typeof req.query.seance === "string" ? req.query.seance : undefined;
    if (seance !== undefined && !ID_SEANCE.test(seance)) return erreur(res, 400, "requête refusée");
    if (seance !== undefined && !c.lireSeance(seance)) return erreur(res, 404, "introuvable");
    res.setHeader("Cache-Control", "private, no-store");
    res.json(await territoire(c, maison, p.geo, seance));
  });

  router.post("/montre/fantome", (req, res) => {
    const r = pointsSchema.safeParse(p.corps(req));
    if (!r.success) return erreur(res, 400, "requête refusée");
    const c = p.carnet(req, res);
    if (!c) return;
    if (!permis(p.cle(req))) return erreur(res, 429, "too soon");
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ fantome: fantome(r.data.points, traceFantomes(c, r.data.points)) });
  });
}

/** Les réponses d'igor-geo relues champ par champ. */
export function lireSommetsGeo(status: number, body: unknown): { lieux: SommetGeo[]; pending: boolean } | null {
  if (status !== 200 || !body || typeof body !== "object") return null;
  const b = body as { lieux?: unknown; pending?: unknown };
  const lieux = (Array.isArray(b.lieux) ? b.lieux : []).flatMap((x): SommetGeo[] => {
    const o = x as Record<string, unknown>;
    if (!o || typeof o.id !== "string" || typeof o.lat !== "number" || typeof o.lon !== "number" || typeof o.sorte !== "string") return [];
    return [{ id: o.id.slice(0, 24), sorte: o.sorte, nom: typeof o.nom === "string" ? o.nom.slice(0, 60) : "", alt: typeof o.alt === "number" && Number.isFinite(o.alt) ? Math.round(o.alt) : null, lat: o.lat, lon: o.lon }];
  });
  return { lieux, pending: b.pending === true };
}

export function lireSentiersGeo(status: number, body: unknown): { lignes: Pt[][]; pending: boolean } | null {
  if (status !== 200 || !body || typeof body !== "object") return null;
  const b = body as { geojson?: { features?: unknown }; pending?: unknown; outside?: unknown };
  const lignes: Pt[][] = [];
  for (const f of Array.isArray(b.geojson?.features) ? b.geojson!.features as unknown[] : []) {
    const coords = (f as { geometry?: { coordinates?: unknown } })?.geometry?.coordinates;
    for (const l of Array.isArray(coords) ? coords : []) {
      if (!Array.isArray(l)) continue;
      const pts = l.filter((q): q is [number, number] => Array.isArray(q) && typeof q[0] === "number" && typeof q[1] === "number").map((q) => [q[1], q[0]] as Pt);
      if (pts.length > 1) lignes.push(pts);
    }
  }
  return { lignes, pending: b.pending === true };
}

const COULEUR = /^#[0-9A-Fa-f]{3,8}$/;
const MOT = /^[a-z_]{0,20}$/;

/** `/geo/pistes?t=10/x/y` (GeoJSON en [lon, lat]) relu champ par champ ; les lignes passent en [lat, lon]. */
export function lirePistesGeo(status: number, body: unknown): { pistes: PisteGeo[]; pending: boolean } | null {
  if (status !== 200 || !body || typeof body !== "object") return null;
  const b = body as { geojson?: { features?: unknown }; pending?: unknown };
  const pistes: PisteGeo[] = [];
  for (const f of Array.isArray(b.geojson?.features) ? (b.geojson!.features as unknown[]).slice(0, 5_000) : []) {
    const pr = (f as { properties?: Record<string, unknown> })?.properties ?? {};
    const coords = (f as { geometry?: { coordinates?: unknown } })?.geometry?.coordinates;
    if (typeof pr.id !== "string" || !/^[wr]\d{1,15}$/.test(pr.id) || typeof pr.sorte !== "string" || !MOT.test(pr.sorte)) continue;
    const lignes: Pt[][] = [];
    for (const l of Array.isArray(coords) ? coords.slice(0, 200) : []) {
      if (!Array.isArray(l)) continue;
      const pts = l.slice(0, 2_000).filter((q): q is [number, number] => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).map((q) => [q[1], q[0]] as Pt);
      if (pts.length > 1) lignes.push(pts);
    }
    if (!lignes.length) continue;
    pistes.push({
      id: pr.id, sorte: pr.sorte, nom: typeof pr.nom === "string" ? pr.nom.slice(0, 60) : "",
      niveau: typeof pr.niveau === "string" && MOT.test(pr.niveau) ? pr.niveau : "",
      couleur: typeof pr.couleur === "string" && COULEUR.test(pr.couleur) ? pr.couleur : "#888888", lignes,
    });
  }
  return { pistes, pending: b.pending === true };
}
