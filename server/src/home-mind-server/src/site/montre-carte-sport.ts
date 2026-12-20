/**
 * La carte Igor Sport « façon jeu » (conception du 20 décembre 2026, croquis 156, dans l'atelier) : mes séances sur la
 * carte et les courses déjà faites. Deux portes (monté par `lectures` d'app-montre.ts, comme montre-sport.ts).
 *
 *   GET /montre/seances-carte  → {seances: [{id, famille, debut, depart: [lat, lon], trace: [[lat, lon]] ≤ 300}] ≤ 500}
 *                                 les plus récentes d'abord ; seulement les séances avec positions et d'une des cinq
 *                                 familles (une natation, une séance en salle : absentes) ; 5 décimales.
 *   GET /montre/courses-faites → {faites: [{id, fois, premiere: ms, seances: [id] ≤ 50}], enCours}
 *                                 une course des tuiles (OSM, igor-geo `/geo/sport/proches`, niveau « site ») est
 *                                 « faite » par une séance de la même famille dont la trace passe à moins de 40 m de
 *                                 60 % de ses points (la règle des pistes). COURSES_PAR_DEMANDE séances non lues par
 *                                 demande, les plus anciennes d'abord ; une panne d'igor-geo arrête le tour sans marquer
 *                                 la séance lue (`enCours`).
 *
 * Quotas : SPORT_PAR_MINUTE demandes par minute et par clé, les deux routes ensemble (429).
 * Règle de la santé : les séances ne vont jamais à igor-geo (seulement des positions de départ arrondies au
 * centième pour demander les courses proches), ni à Home Assistant, au mur, à la mémoire ; le journal n'en dit rien.
 */
import type { Request, Response, Router } from "express";
import { gunzipSync } from "node:zlib";
import { activiteDe } from "./activites.js";
import type { ResumeSeance } from "./montre-calculs.js";
import type { CarnetMontre } from "./montre-carnet.js";
import { reduireTrace } from "./montre-passages.js";
import { metres, pistesDescendues, SPORT_PAR_MINUTE, traceDe, type PisteGeo } from "./montre-sport.js";

type Pt = [number, number];
export type Famille = "course" | "rando" | "velo" | "ski" | "kayak";
export const FAMILLES: readonly Famille[] = ["course", "rando", "velo", "ski", "kayak"];
export const COURSES_PAR_DEMANDE = 5;
export const SEANCES_CARTE = 500;
export const POINTS_CARTE = 300;
/** Une question à igor-geo tous les ESPACE_KM le long d'une trace (rayon de 2 km), QUESTIONS_MAX par séance. */
export const ESPACE_KM = 3;
export const QUESTIONS_MAX = 6;
const OCTETS_MAX = 64 * 1024 * 1024;
const TRACE_MAX = 2_000;

/** Un parcours d'igor-geo : son départ est près de la position demandée ; ses points en [lat, lon]. */
export interface ParcoursGeo { id: string; d: Famille; points: Pt[] }
export interface CarteSportGeo {
  /** Les parcours dont le départ est à moins de 2 km ; null : igor-geo absent ou en panne. */
  proches(lat: number, lon: number): Promise<ParcoursGeo[] | null>;
}

const PAR_ACTIVITE: Record<string, Famille> = {
  course: "course", piste: "course", trail: "course", ultra: "course", obstacles: "course",
  marche: "rando", randonnee: "rando", alpinisme: "rando", raquettes: "rando",
  velo: "velo", vtt: "velo", gravel: "velo", vae: "velo",
  ski: "ski", ski_rando: "ski", ski_fond: "ski", snowboard: "ski", snowboard_rando: "ski",
  kayak: "kayak", paddle: "kayak", aviron: "kayak",
};

/** La famille d'un type d'activité du catalogue ; null pour le reste (natation, salle, tapis…). */
export function familleDe(activite: string): Famille | null {
  return Object.prototype.hasOwnProperty.call(PAR_ACTIVITE, activite) ? PAR_ACTIVITE[activite] : null;
}

/** Les courses de la même famille que la trace a suivies sur la plus grande part (règle des pistes). */
export function coursesFaites(trace: readonly Pt[], parcours: readonly ParcoursGeo[], famille: Famille): string[] {
  const memes = parcours.filter((p) => p.d === famille);
  const comme: PisteGeo[] = memes.map((p) => ({ id: p.id, nom: "", sorte: "course", niveau: "", couleur: "", lignes: [p.points] }));
  return pistesDescendues(trace, comme).map((p) => p.id);
}

/** Les points de la trace où demander les courses proches : le départ, puis tous les ESPACE_KM. */
export function pointsDeQuestion(trace: readonly Pt[]): Pt[] {
  if (!trace.length) return [];
  const out: Pt[] = [trace[0]];
  let dernier = trace[0];
  for (const p of trace) {
    if (out.length >= QUESTIONS_MAX) break;
    if (metres(dernier, p) >= ESPACE_KM * 1000) { out.push(p); dernier = p; }
  }
  return out;
}

const ID = /^osm-r\d{1,15}$/;
/** La réponse d'igor-geo relue champ par champ ; null si elle n'est pas lisible. */
export function lireProchesGeo(status: number, body: unknown): ParcoursGeo[] | null {
  if (status !== 200 || !body || typeof body !== "object" || (body as { ok?: unknown }).ok !== true) return null;
  const l = (body as { parcours?: unknown }).parcours;
  if (!Array.isArray(l)) return null;
  const out: ParcoursGeo[] = [];
  for (const x of l.slice(0, 50)) {
    const o = x as { id?: unknown; d?: unknown; points?: unknown };
    if (typeof o?.id !== "string" || !ID.test(o.id) || !FAMILLES.includes(o.d as Famille) || !Array.isArray(o.points)) continue;
    const pts = (o.points as unknown[]).slice(0, 500).filter((q): q is Pt => Array.isArray(q)
      && typeof q[0] === "number" && typeof q[1] === "number" && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180);
    if (pts.length < 2 || pts.length !== Math.min(500, (o.points as unknown[]).length)) continue;
    out.push({ id: o.id, d: o.d as Famille, points: pts });
  }
  return out;
}

// ---------- le carnet ----------

function tables(c: CarnetMontre): void {
  c.base.exec(`CREATE TABLE IF NOT EXISTS courses_faites (course TEXT NOT NULL, seance TEXT NOT NULL, debut INTEGER, PRIMARY KEY (course, seance));
    CREATE TABLE IF NOT EXISTS courses_lues (seance TEXT PRIMARY KEY);`);
}

const AVEC_POSITIONS = "SELECT id, debut, resume_json FROM seances WHERE lat_min IS NOT NULL";
const famille = (resume: string): Famille | null => familleDe(activiteDe(JSON.parse(resume) as ResumeSeance));

function fluxDe(c: CarnetMontre, id: string): { t?: number[]; lat?: Array<number | null>; lon?: Array<number | null> } {
  const r = c.base.prepare("SELECT flux_gz FROM seances WHERE id = ?").get(id) as { flux_gz: Buffer } | undefined;
  return r ? JSON.parse(gunzipSync(r.flux_gz).toString("utf8")) : {};
}

/** Lit quelques séances de plus ; false si igor-geo n'a pas répondu (la suite à la prochaine demande). */
export async function avancerCourses(c: CarnetMontre, geo: CarteSportGeo | undefined, n = COURSES_PAR_DEMANDE): Promise<boolean> {
  tables(c);
  c.base.exec("DELETE FROM courses_faites WHERE seance NOT IN (SELECT id FROM seances); DELETE FROM courses_lues WHERE seance NOT IN (SELECT id FROM seances);");
  const a = c.base.prepare(`${AVEC_POSITIONS} AND id NOT IN (SELECT seance FROM courses_lues) ORDER BY debut ASC LIMIT ?`).all(n) as Array<{ id: string; debut: number; resume_json: string }>;
  const garder = c.base.prepare("INSERT OR IGNORE INTO courses_faites (course, seance, debut) VALUES (?, ?, ?)");
  const lue = c.base.prepare("INSERT OR IGNORE INTO courses_lues (seance) VALUES (?)");
  for (const s of a) {
    const f = famille(s.resume_json);
    if (!f) { lue.run(s.id); continue; }
    if (!geo) return false;
    const trace = traceDe(fluxDe(c, s.id), TRACE_MAX).map((p) => [p[0], p[1]] as Pt);
    const vus = new Map<string, ParcoursGeo>();
    for (const [lat, lon] of pointsDeQuestion(trace)) {
      const r = await geo.proches(Math.round(lat * 100) / 100, Math.round(lon * 100) / 100);
      if (!r) return false;
      for (const p of r) vus.set(p.id, p);
    }
    for (const id of coursesFaites(trace, [...vus.values()], f)) garder.run(id, s.id, s.debut);
    lue.run(s.id);
  }
  return true;
}

/** Séances nommées par course faite (l'application ne pose pas leur départ : l'anneau or de la course le dit). */
export const SEANCES_PAR_COURSE = 50;

export function lireCoursesFaites(c: CarnetMontre): Array<{ id: string; fois: number; premiere: number; seances: string[] }> {
  tables(c);
  const l = c.base.prepare("SELECT course AS id, COUNT(*) AS fois, MIN(debut) AS premiere FROM courses_faites GROUP BY course ORDER BY premiere ASC").all() as Array<{ id: string; fois: number; premiere: number }>;
  const s = c.base.prepare("SELECT seance FROM courses_faites WHERE course = ? ORDER BY debut ASC, seance ASC LIMIT ?");
  return l.map((f) => ({ ...f, seances: (s.all(f.id, SEANCES_PAR_COURSE) as Array<{ seance: string }>).map((x) => x.seance) }));
}

export function seancesCarte(c: CarnetMontre): Array<{ id: string; famille: Famille; debut: number; depart: Pt; trace: Pt[] }> {
  const out: Array<{ id: string; famille: Famille; debut: number; depart: Pt; trace: Pt[] }> = [];
  let octets = 0;
  const flux = c.base.prepare("SELECT flux_gz FROM seances WHERE id = ?");
  for (const s of c.base.prepare(`${AVEC_POSITIONS} ORDER BY debut DESC`).iterate() as Iterable<{ id: string; debut: number; resume_json: string }>) {
    if (out.length >= SEANCES_CARTE || octets >= OCTETS_MAX) break;
    const f = famille(s.resume_json);
    if (!f) continue;
    const brut = gunzipSync((flux.get(s.id) as { flux_gz: Buffer }).flux_gz);
    octets += brut.length;
    const x = JSON.parse(brut.toString("utf8")) as { lat?: Array<number | null>; lon?: Array<number | null> };
    const trace = reduireTrace(x.lat ?? [], x.lon ?? [], POINTS_CARTE);
    if (trace.length < 2) continue;
    out.push({ id: s.id, famille: f, debut: s.debut, depart: trace[0], trace });
  }
  return out;
}

// ---------- les routes ----------

export interface CarteSportPorte {
  carnet: (req: Request, res: Response) => CarnetMontre | undefined;
  now: () => number;
  cle: (req: Request) => string;
  geo?: CarteSportGeo;
}

export function carteSportRoutes(router: Router, p: CarteSportPorte): void {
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
  const trop = (res: Response) => void res.status(429).json({ ok: false, error: "too soon" });

  router.get("/montre/courses-faites", async (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    if (!permis(p.cle(req))) return trop(res);
    let fini = false;
    try { fini = await avancerCourses(c, p.geo); } catch { fini = false; }
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ faites: lireCoursesFaites(c), enCours: !fini });
  });

  router.get("/montre/seances-carte", (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    if (!permis(p.cle(req))) return trop(res);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ seances: seancesCarte(c) });
  });
}
