/**
 * La série d'une valeur pour l'onglet Bourse du mur (croquis 137) : l'API « chart » de Yahoo Finance, sans clé, comme
 * `bourse.ts` (mêmes lectures bornées par `lireSur`, même table de noms, même recherche de symbole).
 *
 *   serieBourse("CAC 40", "mois") → { nom, symbole, devise, cours, variation_pct, ouvert, periode,
 *     points: [{ t (ms), o, h, l, c }] }  (ouverture, plus haut, plus bas, clôture de chaque intervalle)
 *
 * Périodes : jour (24 h, 5 min), 3jours (3 dernières séances, 15 min), semaine (5 j, 30 min), mois (1 mois, 1 j),
 * 6mois (6 mois, 1 j), an (1 an, 1 semaine), 5ans (5 ans, 1 semaine). Un intervalle
 * dont un des quatre nombres manque est oublié. 400 points au plus. Gardée 60 s (jour) ou 10 min (les autres).
 * Variation : contre la clôture de la veille pour « jour », contre la première clôture de la période sinon.
 * Rien d'autre qu'un nom borné et des nombres ne sort. Des cours indicatifs, jamais un conseil.
 */
import { chercherSymbole, HOTE, jourDe, json, lireParDefaut, parIsin, symboleDe, type DepsBourse } from "./bourse.js";
import type { Fonds } from "./bourse-fonds.js";

export const PERIODES_BOURSE = {
  jour: { range: "1d", interval: "5m" },
  "3jours": { range: "5d", interval: "15m" },
  semaine: { range: "5d", interval: "30m" },
  mois: { range: "1mo", interval: "1d" },
  "6mois": { range: "6mo", interval: "1d" },
  an: { range: "1y", interval: "1wk" },
  "5ans": { range: "5y", interval: "1wk" },
} as const;
/** Les périodes dans l'ordre des puces, avec leur libellé (mur et application). */
export const LIBELLES_PERIODES: ReadonlyArray<[PeriodeBourse, string]> = [
  ["jour", "24 h"], ["3jours", "3 jours"], ["semaine", "1 semaine"], ["mois", "1 mois"], ["6mois", "6 mois"], ["an", "1 an"], ["5ans", "5 ans"],
];
export type PeriodeBourse = keyof typeof PERIODES_BOURSE;
export const estPeriodeBourse = (v: unknown): v is PeriodeBourse => typeof v === "string" && Object.prototype.hasOwnProperty.call(PERIODES_BOURSE, v);

export const POINTS_MAX = 400;
const GARDE_JOUR_MS = 60_000;
const GARDE_AUTRES_MS = 10 * 60_000;

export interface PointBourse { t: number; o: number; h: number; l: number; c: number }
export interface SerieBourse {
  nom: string; symbole: string; devise: string; cours: number; variation_pct: number | null; ouvert: boolean;
  periode: PeriodeBourse; points: PointBourse[];
  /** Un fonds sans cotation : le jour de sa dernière valeur publiée (AAAA-MM-JJ). */
  valeur_du?: string;
}

const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const arrondi = (n: number, d: number): number => Math.round(n * 10 ** d) / 10 ** d;
const propre = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");

const cache = new Map<string, { t: number; serie: Omit<SerieBourse, "nom"> & { nomYahoo: string } }>();
export function viderCacheSerie(): void {
  cache.clear();
}

type Brut = {
  chart?: { result?: Array<{
    meta?: Record<string, unknown>; timestamp?: unknown[];
    indicators?: { quote?: Array<{ open?: unknown[]; high?: unknown[]; low?: unknown[]; close?: unknown[] }> };
  }> | null };
};

async function serieDe(symbole: string, periode: PeriodeBourse, d: DepsBourse, now: number): Promise<(Omit<SerieBourse, "nom"> & { nomYahoo: string }) | undefined> {
  const cle = `${symbole}|${periode}`;
  const hit = cache.get(cle);
  if (hit && now - hit.t < (periode === "jour" ? GARDE_JOUR_MS : GARDE_AUTRES_MS)) return hit.serie;
  const p = PERIODES_BOURSE[periode];
  const brut = await json(d.lire ?? lireParDefaut, `${HOTE}/v8/finance/chart/${encodeURIComponent(symbole)}?range=${p.range}&interval=${p.interval}`) as Brut;
  const r = brut?.chart?.result?.[0];
  const meta = r?.meta;
  if (!meta) return undefined;
  const ts = Array.isArray(r.timestamp) ? r.timestamp : [];
  const q = r.indicators?.quote?.[0] ?? {};
  const col = (c: unknown[] | undefined) => (Array.isArray(c) ? c : []);
  const [o, h, l, c] = [col(q.open), col(q.high), col(q.low), col(q.close)];
  const points: PointBourse[] = [];
  for (let i = 0; i < ts.length && i < 5000; i++) {
    const t = nombre(ts[i]), po = nombre(o[i]), ph = nombre(h[i]), pl = nombre(l[i]), pc = nombre(c[i]);
    if (t === undefined || po === undefined || ph === undefined || pl === undefined || pc === undefined) continue;
    points.push({ t: t * 1000, o: arrondi(po, 4), h: arrondi(Math.max(ph, po, pc), 4), l: arrondi(Math.min(pl, po, pc), 4), c: arrondi(pc, 4) });
  }
  const gardes = (periode === "3jours" ? troisDernieresSeances(points) : points).slice(-POINTS_MAX);
  const cours = nombre(meta.regularMarketPrice) ?? gardes[gardes.length - 1]?.c;
  if (cours === undefined) return undefined;
  const base = periode === "jour" ? (nombre(meta.previousClose) ?? nombre(meta.chartPreviousClose)) : gardes[0]?.c;
  const variation = base !== undefined && base !== 0 ? arrondi(((cours - base) / base) * 100, 2) : null;
  const ouvert = typeof meta.marketState === "string" ? meta.marketState.toUpperCase() === "REGULAR" : (() => {
    const rp = (meta.currentTradingPeriod as { regular?: { start?: unknown; end?: unknown } } | undefined)?.regular;
    const debut = nombre(rp?.start), fin = nombre(rp?.end);
    return debut !== undefined && fin !== undefined && now / 1000 >= debut && now / 1000 < fin;
  })();
  const serie = {
    symbole, devise: propre(meta.currency, 8) || "?", cours: arrondi(cours, 4), variation_pct: variation, ouvert, periode, points: gardes,
    nomYahoo: propre(meta.shortName, 60) || propre(meta.longName, 60) || symbole,
  };
  if (cache.size > 200) cache.clear();
  cache.set(cle, { t: now, serie });
  return serie;
}

/** « 3 jours » : les points des trois dernières séances (jours UTC distincts) d'une lecture sur 5 jours. */
export function troisDernieresSeances(points: PointBourse[]): PointBourse[] {
  const jours = [...new Set(points.map((p) => Math.floor(p.t / 86_400_000)))];
  const depuis = jours.length > 3 ? jours[jours.length - 3] : -Infinity;
  return points.filter((p) => Math.floor(p.t / 86_400_000) >= depuis);
}

const JOUR_MS = 86_400_000;
const DUREES: Readonly<Record<PeriodeBourse, number>> = { jour: JOUR_MS, "3jours": 3 * JOUR_MS, semaine: 7 * JOUR_MS, mois: 30 * JOUR_MS, "6mois": 182 * JOUR_MS, an: 365 * JOUR_MS, "5ans": 1826 * JOUR_MS };
/**
 * La série d'un fonds : sa dernière valeur vaut depuis le jour où elle est arrêtée, à plat jusqu'à maintenant ; rien n'est
 * dessiné avant. Sa variation est nulle sur une période qu'elle couvre entière, inconnue (null) sinon.
 */
export function serieFonds(f: Fonds, periode: PeriodeBourse, now: number): SerieBourse {
  const debut = now - DUREES[periode], couvre = f.date <= debut;
  const point = (t: number): PointBourse => ({ t, o: f.cours, h: f.cours, l: f.cours, c: f.cours });
  return {
    nom: f.nom, symbole: f.isin, devise: f.devise, cours: f.cours, variation_pct: couvre ? 0 : null, ouvert: false, periode,
    points: [point(couvre ? debut : f.date), point(now)], valeur_du: jourDe(f.date),
  };
}

/** La série d'un nom (table, symbole direct, sinon recherche), ou une erreur en français. Ne lève jamais. */
export async function serieBourse(entree: unknown, periode: unknown, d: DepsBourse = {}): Promise<SerieBourse | { erreur: string }> {
  if (typeof entree !== "string" || !entree.trim() || entree.length > 80) return { erreur: "nom invalide" };
  if (!estPeriodeBourse(periode)) return { erreur: "période invalide" };
  const nom = entree.trim();
  const now = (d.maintenant ?? Date.now)();
  try {
    const code = await parIsin(nom, d);
    if (code && "fonds" in code) return serieFonds(code.fonds, periode, now);
    const direct = code ? { symbole: code.symbole, nom: undefined } : symboleDe(nom);
    let symbole = direct?.symbole;
    let serie = symbole ? await serieDe(symbole, periode, d, now) : undefined;
    if (!serie && (!direct || !direct.nom)) {
      symbole = await chercherSymbole(nom, d);
      serie = symbole ? await serieDe(symbole, periode, d, now) : undefined;
    }
    if (!serie) return { erreur: "valeur inconnue" };
    const { nomYahoo, ...reste } = serie;
    return { nom: direct?.nom ?? nomYahoo, ...reste };
  } catch {
    return { erreur: "cours indisponibles" };
  }
}
