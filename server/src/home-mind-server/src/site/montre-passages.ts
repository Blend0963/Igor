/**
 * « Tous mes passages » (carte Sport, croquis 95 ; conception « finir la montre » du 11 décembre 2026, §3) :
 * les traces des séances d'un même type, pour une carte de chaleur.
 *
 *   GET /montre/passages?sport=<clé d'activité>&jours=<1..3650>   (deux portes ; jours : 365 par défaut)
 *     → { traces: [[[lat, lon], …], …] }   les plus récentes d'abord, PASSAGES_SEANCES au plus,
 *                                          PASSAGES_POINTS points au plus chacune, à 5 décimales
 *     400 « requête refusée » (clé hors du motif du catalogue, jours hors bornes)
 *
 * Seules les séances qui ont des positions sont lues (la boîte de leur trace, montre-carnet.ts), et leur
 * flux n'est décompressé que pour celles du type demandé, une fois (cache borné par carnet, PASSAGES_OCTETS au plus
 * par demande) ; PASSAGES_PAR_MINUTE demandes valables par minute et par clé (429). Les passages suivent la règle de la santé ; le
 * journal n'en dit rien.
 */
import type { Request, Response, Router } from "express";
import { gunzipSync } from "node:zlib";
import type { CarnetMontre } from "./montre-carnet.js";
import { CLE_ACTIVITE } from "./montre-contrat.js";
import { activiteDe } from "./activites.js";
import type { ResumeSeance } from "./montre-calculs.js";

export const PASSAGES_SEANCES = 200;
export const PASSAGES_POINTS = 300;
const JOURS = /^\d{1,4}$/;
const JOUR_MS = 86_400_000;

type Point = [number, number];
const cinq = (x: number) => Math.round(x * 1e5) / 1e5;

/** Les points d'une trace, réduits à `max` au plus, pris à intervalles réguliers (le premier et le dernier gardés). */
export function reduireTrace(lat: Array<number | null>, lon: Array<number | null>, max = PASSAGES_POINTS): Point[] {
  const pts: Point[] = [];
  const n = Math.min(lat.length, lon.length);
  for (let i = 0; i < n; i++) {
    const a = lat[i], o = lon[i];
    if (typeof a === "number" && typeof o === "number" && Number.isFinite(a) && Number.isFinite(o)) pts.push([cinq(a), cinq(o)]);
  }
  if (pts.length <= max) return pts;
  const r: Point[] = [];
  for (let k = 0; k < max; k++) r.push(pts[Math.round((k * (pts.length - 1)) / (max - 1))]);
  return r;
}

/** Les traces réduites déjà lues, par carnet : une trace n'est décompressée qu'une fois (clé : id et taille du flux). */
const dejaLues = new WeakMap<CarnetMontre, Map<string, Point[]>>();
export const PASSAGES_CACHE = 2_000;
/** Au plus tant d'octets décompressés par demande : au-delà, les traces suivantes attendent la demande d'après. */
export const PASSAGES_OCTETS = 32 * 1024 * 1024;

/** Les traces des séances du type `sport` commencées depuis `depuis` (ms), les plus récentes d'abord. */
export function lirePassages(c: CarnetMontre, sport: string, depuis: number, decompresser: (b: Buffer) => Buffer = gunzipSync): Point[][] {
  const lignes = c.base.prepare("SELECT id, resume_json, length(flux_gz) AS n FROM seances WHERE lat_min IS NOT NULL AND debut >= ? ORDER BY debut DESC").iterate(depuis) as Iterable<{ id: string; resume_json: string; n: number }>;
  const choisies: Array<{ id: string; n: number }> = [];
  for (const l of lignes) {
    if (activiteDe(JSON.parse(l.resume_json) as ResumeSeance) !== sport) continue;
    choisies.push({ id: l.id, n: l.n });
    if (choisies.length >= PASSAGES_SEANCES) break;
  }
  let cache = dejaLues.get(c);
  if (!cache) dejaLues.set(c, (cache = new Map()));
  const flux = c.base.prepare("SELECT flux_gz FROM seances WHERE id = ?");
  const traces: Point[][] = [];
  let octets = 0;
  for (const { id, n } of choisies) {
    const cle = `${id}:${n}`;
    let t = cache.get(cle);
    if (t) {
      cache.delete(cle);
    } else {
      if (octets >= PASSAGES_OCTETS) continue;
      const brut = decompresser((flux.get(id) as { flux_gz: Buffer }).flux_gz);
      octets += brut.length;
      const f = JSON.parse(brut.toString("utf8")) as { lat?: Array<number | null>; lon?: Array<number | null> };
      t = reduireTrace(f.lat ?? [], f.lon ?? []);
    }
    cache.set(cle, t);
    if (cache.size > PASSAGES_CACHE) cache.delete(cache.keys().next().value as string);
    if (t.length >= 2) traces.push(t);
  }
  return traces;
}

/** « Tous mes passages » : quelques demandes par minute et par personne ou appareil (429 au-delà). */
export const PASSAGES_PAR_MINUTE = 6;

export function passagesRoute(router: Router, p: { carnet: (req: Request, res: Response) => CarnetMontre | undefined; now: () => number; cle: (req: Request) => string }): void {
  const vus = new Map<string, number[]>();
  const permis = (cle: string): boolean => {
    const t = p.now();
    const l = (vus.get(cle) ?? []).filter((x) => t - x < 60_000);
    if (vus.size > 1000) for (const [k, v] of vus) if (!v.some((x) => t - x < 60_000)) vus.delete(k);
    if (l.length >= PASSAGES_PAR_MINUTE) { vus.set(cle, l); return false; }
    l.push(t);
    vus.set(cle, l);
    return true;
  };
  router.get("/montre/passages", (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    const sport = req.query.sport, jj = req.query.jours;
    const jours = jj === undefined ? 365 : typeof jj === "string" && JOURS.test(jj) ? Number(jj) : NaN;
    if (typeof sport !== "string" || !CLE_ACTIVITE.test(sport) || !(jours >= 1 && jours <= 3650)) {
      return void res.status(400).json({ ok: false, error: "requête refusée" });
    }
    if (!permis(p.cle(req))) return void res.status(429).json({ ok: false, error: "too soon" });
    res.json({ traces: lirePassages(c, sport, p.now() - jours * JOUR_MS) });
  });
}
