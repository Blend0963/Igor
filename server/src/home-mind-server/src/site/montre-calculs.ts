/**
 * Les calculs de fond du carnet de la montre (lot G d'Igor Connect) : le site est la référence
 * (conception, § 8.1). Tout ici est pur (aucune base, aucune horloge cachée) et essayé dans
 * montre-calculs.test.ts. Le téléphone affiche ce que le site rend ; il ne refait que les calculs
 * d'affichage d'une séance (zones, coloration du tracé), en Kotlin.
 *
 *  - `resumeDe`       : le résumé d'une séance, calculé une fois à l'écriture (distance, allure,
 *                       aperçu du tracé, meilleurs temps sur 1, 5 et 10 km, temps par zone) ;
 *  - `records`        : par sport, la plus longue distance, la plus longue durée, le plus grand D+,
 *                       les meilleurs temps sur 1, 5 et 10 km ;
 *  - `charge`         : la charge des 7 et 28 derniers jours (minutes × poids de la zone, 1 à 5) ;
 *  - `portions`       : les tronçons communs (cellules de 50 m de la trace, un tronçon d'au moins
 *                       300 m parcouru par 2 séances ou plus) et le meilleur temps de chacun ;
 *  - `objectifs`      : les pas du jour, les kilomètres de la semaine (lundi à dimanche) ;
 *  - `semaine`        : les 7 derniers jours (pas, pouls au repos, sommeil) ;
 *  - `cinqMinutes`, `resumeJour`, `resumeNuit` : un jour réduit à des points de 5 minutes, ses
 *                       chiffres, et ceux d'une nuit ;
 *  - `fusionnerJourMontre`, `resumeSolaire` : la montre complète (0.79.0), les morceaux d'un jour
 *                       réunis (cumuls, températures, solaire, batterie, forme, VFC) et la recharge solaire.
 *
 * Jamais un diagnostic : des sommes, des moyennes, des maximums.
 */
import { localParts, zonedTime } from "../jobs/scheduler.js";
import {
  BATTERIE_MAX, SOLAIRE_MAX,
  type EtapeContrat, type FluxContrat, type FormeContrat, type NuitContrat, type PointBatterieContrat, type PointJourContrat, type PointSolaireContrat,
  type ReglagesMontre, type SeanceContrat, type Sport, type TypePhase, type VfcContrat,
} from "./montre-contrat.js";
import { activiteDe } from "./activites.js";

/** Le maximum de pouls par défaut, sans réglage ni séance des 90 derniers jours. */
export const POULS_MAX_DEFAUT = 190;
/** Un trou de plus de 30 s dans le flux ne compte pas dans le temps par zone. */
const TROU_S = 30;
const DISTANCES = ["1000", "5000", "10000"] as const;
export type Distance = (typeof DISTANCES)[number];
const APERCU_POINTS = 64;
const RAYON_TERRE = 6_371_000;
const M_PAR_DEGRE = 111_320;
/** Les portions : cellules de 50 m, au moins 300 m en commun. */
export const CELLULE_M = 50;
export const PORTION_MIN_M = 300;
const PORTIONS_MAX = 20;
const PORTIONS_SEANCES_MAX = 60;

export interface ResumeSeance {
  id: string;
  sport: Sport;
  debut: number;
  dureeS: number;
  distanceM: number | null;
  dPlus: number | null;
  dMoins: number | null;
  calories: number | null;
  poulsMoy: number | null;
  poulsMax: number | null;
  cadenceMoy: number | null;
  fitId: string | null;
  /** La séance a des positions (sinon : pas de carte, les courbes restent). */
  gps: boolean;
  /** Secondes par kilomètre, sur toute la séance. */
  allureMoyS: number | null;
  /** Le tracé en 64 points au plus, [lat, lon] (la miniature de la liste). */
  apercu: Array<[number, number]>;
  /** Les meilleurs temps (s) sur 1, 5 et 10 km ; null si la séance est plus courte. */
  meilleurs: Record<Distance, number | null>;
  /** Les secondes passées dans les zones 1 à 5. */
  zonesS: number[];
  /** Le maximum de pouls qui a servi aux zones. */
  zonesMax: number;
  /** Le type d'activité (clé du catalogue `activites.json`) ; absent d'une séance d'avant : le carnet le déduit à la lecture. */
  activite?: string;
  /** Le nom du profil de la montre (« Squash », un profil personnalisé), les codes FIT bruts : absents d'une séance d'avant. */
  nomProfil?: string | null;
  sportFit?: number | null;
  sousSportFit?: number | null;
  /** La montre complète (0.79.0) : absents d'une séance d'avant. */
  teAerobie?: number | null;
  teAnaerobie?: number | null;
  vo2max?: number | null;
  recuperationH?: number | null;
  puissanceMoy?: number | null;
  puissanceMax?: number | null;
  longueurs?: number | null;
  solaireIntensite?: number | null;
  gainBatterieS?: number | null;
  etapes?: EtapeContrat[];
}

export interface SeanceCalcul {
  resume: ResumeSeance;
  flux: FluxContrat;
}

// ---------- outils ----------

const arrondi = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

/** La date locale (AAAA-MM-JJ) d'un instant, dans ce fuseau. */
export function dateLocale(ms: number, tz: string): string {
  const p = localParts(new Date(ms), tz);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** L'instant (ms) de minuit local de cette date (AAAA-MM-JJ), dans ce fuseau. */
export function minuitLocal(date: string, tz: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return zonedTime(y, m, d, 0, 0, tz).getTime();
}

/**
 * Les points d'un jour restent dans [minuit local de la veille, minuit local du surlendemain] : la
 * montre en donne un peu autour de la journée, jamais des semaines plus loin.
 */
export function jourDansSesBornes(date: string, points: ReadonlyArray<{ t: number }>, tz: string): boolean {
  const [debut, fin] = bornesJour(date, tz);
  return points.every((p) => p.t >= debut && p.t <= fin);
}

/** [minuit local de la veille, minuit local du surlendemain] : là où les points d'un jour doivent tomber. */
export function bornesJour(date: string, tz: string): [number, number] {
  return [minuitLocal(decalerDate(date, -1), tz), minuitLocal(decalerDate(date, 2), tz)];
}

/** La date `n` jours après (ou avant) celle-ci. */
export function decalerDate(date: string, n: number): string {
  const t = Date.parse(`${date}T12:00:00Z`) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Le nombre de jours de `a` à `b` (b − a). */
export function ecartJours(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * RAYON_TERRE * Math.asin(Math.min(1, Math.sqrt(a)));
}

// ---------- zones ----------

/** La zone (1 à 5) d'un pouls : < 60 %, 60–70, 70–80, 80–90, ≥ 90 % du maximum (comme Zones.kt). */
export function zoneDe(bpm: number, max: number): number {
  const p = bpm / max;
  return p < 0.6 ? 1 : p < 0.7 ? 2 : p < 0.8 ? 3 : p < 0.9 ? 4 : 5;
}

/** Les secondes passées dans chaque zone (1 à 5), d'après le flux ; un trou compte 30 s au plus. */
export function tempsParZone(flux: FluxContrat, max: number): number[] {
  const out = [0, 0, 0, 0, 0];
  const { t, bpm } = flux;
  if (!bpm.length) return out;
  for (let i = 0; i + 1 < t.length; i++) {
    const b = bpm[i];
    if (b === null || b === undefined || b <= 0) continue;
    out[zoneDe(b, max) - 1] += Math.min(TROU_S, Math.max(0, t[i + 1] - t[i]));
  }
  return out;
}

/** Le maximum de pouls des zones : le réglage, sinon le plus haut des 90 derniers jours, sinon 190. */
export function poulsMaxZones(reglage: number | undefined, poulsMax90j: Array<number | null>): number {
  if (reglage) return reglage;
  const vus = poulsMax90j.filter((x): x is number => typeof x === "number" && x >= 100 && x <= 230);
  return vus.length ? Math.max(...vus) : POULS_MAX_DEFAUT;
}

// ---------- distances ----------

/** La distance cumulée (m) à chaque point : par les positions, sinon par la vitesse, sinon 0. */
export function distancesCumulees(flux: FluxContrat): number[] {
  const { t, lat, lon, vitesse } = flux;
  const out = new Array<number>(t.length).fill(0);
  if (lat.length && lon.length) {
    let prev: [number, number] | undefined;
    let d = 0;
    for (let i = 0; i < t.length; i++) {
      const la = lat[i], lo = lon[i];
      if (la !== null && lo !== null && la !== undefined && lo !== undefined) {
        if (prev) d += haversine(prev[0], prev[1], la, lo);
        prev = [la, lo];
      }
      out[i] = d;
    }
    return out;
  }
  if (vitesse.length) {
    for (let i = 1; i < t.length; i++) out[i] = out[i - 1] + (vitesse[i - 1] ?? 0) * Math.max(0, t[i] - t[i - 1]);
  }
  return out;
}

/** Les meilleurs temps (s) pour couvrir 1, 5 et 10 km ; null si la distance n'est jamais atteinte. */
export function meilleursTemps(t: number[], d: number[]): Record<Distance, number | null> {
  const out = {} as Record<Distance, number | null>;
  for (const cle of DISTANCES) {
    const D = Number(cle);
    let best: number | null = null;
    let i = 0;
    for (let j = 0; j < t.length; j++) {
      while (i + 1 < j && d[j] - d[i + 1] >= D) i++;
      if (d[j] - d[i] >= D) {
        const dt = t[j] - t[i];
        if (best === null || dt < best) best = dt;
      }
    }
    out[cle] = best;
  }
  return out;
}

/** Le tracé en `n` points au plus, [lat, lon] arrondis à 5 décimales. */
export function apercu(flux: FluxContrat, n = APERCU_POINTS): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < flux.t.length; i++) {
    const la = flux.lat[i], lo = flux.lon[i];
    if (la !== null && lo !== null && la !== undefined && lo !== undefined) pts.push([arrondi(la, 5), arrondi(lo, 5)]);
  }
  if (pts.length <= n) return pts;
  return Array.from({ length: n }, (_, k) => pts[Math.round((k * (pts.length - 1)) / (n - 1))]);
}

/** Le résumé d'une séance, calculé à son écriture. */
export function resumeDe(s: SeanceContrat, zonesMax: number): ResumeSeance {
  const d = distancesCumulees(s.flux);
  const fluxM = d.length ? d[d.length - 1] : 0;
  const distanceM = s.distanceM ?? (fluxM > 0 ? arrondi(fluxM) : null);
  const ap = apercu(s.flux);
  return {
    id: s.id, sport: s.sport, debut: s.debut, dureeS: s.dureeS, distanceM,
    dPlus: s.dPlus, dMoins: s.dMoins, calories: s.calories, poulsMoy: s.poulsMoy, poulsMax: s.poulsMax, cadenceMoy: s.cadenceMoy,
    fitId: s.fitId, gps: ap.length > 0,
    allureMoyS: distanceM && distanceM > 0 && s.dureeS > 0 ? arrondi(s.dureeS / (distanceM / 1000)) : null,
    apercu: ap, meilleurs: meilleursTemps(s.flux.t, d), zonesS: tempsParZone(s.flux, zonesMax), zonesMax,
    activite: activiteDe(s), nomProfil: s.nomProfil, sportFit: s.sportFit, sousSportFit: s.sousSportFit,
    teAerobie: s.teAerobie, teAnaerobie: s.teAnaerobie, vo2max: s.vo2max, recuperationH: s.recuperationH,
    puissanceMoy: s.puissanceMoy, puissanceMax: s.puissanceMax, longueurs: s.longueurs,
    solaireIntensite: s.solaireIntensite, gainBatterieS: s.gainBatterieS, etapes: s.etapes,
  };
}

// ---------- records ----------

export interface Record_ { valeur: number; seance: string }
export interface RecordsSport {
  sport: Sport;
  distanceM: Record_ | null;
  dureeS: Record_ | null;
  dPlus: Record_ | null;
  temps: Record<Distance, Record_ | null>;
}

/** Par sport : la plus longue distance, la plus longue durée, le plus grand D+, les meilleurs temps. */
export function records(seances: ResumeSeance[]): RecordsSport[] {
  const parSport = new Map<Sport, RecordsSport>();
  const plus = (cur: Record_ | null, v: number | null, id: string, mieux: (a: number, b: number) => boolean) =>
    v === null || v === undefined || v <= 0 ? cur : !cur || mieux(v, cur.valeur) ? { valeur: v, seance: id } : cur;
  for (const s of seances) {
    const r = parSport.get(s.sport) ?? { sport: s.sport, distanceM: null, dureeS: null, dPlus: null, temps: { "1000": null, "5000": null, "10000": null } };
    r.distanceM = plus(r.distanceM, s.distanceM, s.id, (a, b) => a > b);
    r.dureeS = plus(r.dureeS, s.dureeS, s.id, (a, b) => a > b);
    r.dPlus = plus(r.dPlus, s.dPlus, s.id, (a, b) => a > b);
    for (const k of DISTANCES) r.temps[k] = plus(r.temps[k], s.meilleurs?.[k] ?? null, s.id, (a, b) => a < b);
    parSport.set(s.sport, r);
  }
  return [...parSport.values()];
}

// ---------- charge ----------

/** La charge d'une séance : minutes × poids de la zone ; sans pouls, son pouls moyen, sinon la zone 1. */
export function chargeSeance(s: ResumeSeance): number {
  const parZones = (s.zonesS ?? []).reduce((acc, sec, i) => acc + (sec / 60) * (i + 1), 0);
  if (parZones > 0) return parZones;
  const z = s.poulsMoy ? zoneDe(s.poulsMoy, s.zonesMax || POULS_MAX_DEFAUT) : 1;
  return (s.dureeS / 60) * z;
}

/** La charge des 7 et 28 jours qui finissent au jour `jour` (compris), et leur rapport (7 j / moyenne d'une semaine sur 28 j). */
export function charge(seances: ResumeSeance[], jour: string, tz: string): { j7: number; j28: number; ratio: number | null } {
  let j7 = 0, j28 = 0;
  for (const s of seances) {
    const age = ecartJours(dateLocale(s.debut, tz), jour);
    if (age < 0 || age >= 28) continue;
    const c = chargeSeance(s);
    j28 += c;
    if (age < 7) j7 += c;
  }
  return { j7: Math.round(j7), j28: Math.round(j28), ratio: j28 > 0 ? arrondi(j7 / (j28 / 4), 2) : null };
}

// ---------- portions ----------

interface Pt { cx: number; cy: number; i: number; t: number; d: number; lat: number; lon: number }
interface Trace { id: string; pts: Pt[]; cases: Set<string>; boite: [number, number, number, number] }

const cle = (cx: number, cy: number) => `${cx}:${cy}`;
const pres = (cases: Set<string>, cx: number, cy: number) => {
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (cases.has(cle(cx + dx, cy + dy))) return true;
  return false;
};
const cheb = (a: { cx: number; cy: number }, b: { cx: number; cy: number }) => Math.max(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy));

/** La trace d'une séance en cellules de 50 m (cellules consécutives identiques fusionnées). */
function traceDe(s: SeanceCalcul): Trace | undefined {
  const { flux } = s;
  if (!flux.lat.length || !flux.lon.length) return undefined;
  const d = distancesCumulees(flux);
  const pts: Pt[] = [];
  for (let i = 0; i < flux.t.length; i++) {
    const la = flux.lat[i], lo = flux.lon[i];
    if (la === null || lo === null || la === undefined || lo === undefined) continue;
    // Le même cosinus pour tous les passages d'une région (au degré près) : les cellules se superposent.
    const cx = Math.floor((lo * M_PAR_DEGRE * Math.cos((Math.round(la) * Math.PI) / 180)) / CELLULE_M);
    const cy = Math.floor((la * M_PAR_DEGRE) / CELLULE_M);
    const prev = pts[pts.length - 1];
    if (prev && prev.cx === cx && prev.cy === cy) continue;
    pts.push({ cx, cy, i, t: flux.t[i], d: d[i], lat: la, lon: lo });
  }
  if (pts.length < 2) return undefined;
  const xs = pts.map((p) => p.cx), ys = pts.map((p) => p.cy);
  return { id: s.resume.id, pts, cases: new Set(pts.map((p) => cle(p.cx, p.cy))), boite: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

const croise = (a: Trace, b: Trace) => a.boite[0] <= b.boite[2] + 1 && b.boite[0] <= a.boite[2] + 1 && a.boite[1] <= b.boite[3] + 1 && b.boite[1] <= a.boite[3] + 1;

export interface Passage {
  seance: string;
  tempsS: number;
  /** Les indices du flux de cette séance où la portion commence et finit (de < a). */
  de: number;
  a: number;
}
export interface Portion {
  id: string;
  longueurM: number;
  debut: [number, number];
  fin: [number, number];
  passages: Passage[];
  meilleur: Passage;
}

/** Les tronçons de `a` d'au moins 300 m que `b` parcourt aussi (deux cellules manquées de suite tolérées). */
function communs(a: Trace, b: Trace): Pt[][] {
  const out: Pt[][] = [];
  let debut = -1, dernier = -1, manques = 0;
  const ferme = () => {
    if (debut >= 0 && dernier > debut && a.pts[dernier].d - a.pts[debut].d >= PORTION_MIN_M) out.push(a.pts.slice(debut, dernier + 1));
    debut = -1; dernier = -1; manques = 0;
  };
  for (let k = 0; k < a.pts.length; k++) {
    const p = a.pts[k];
    if (pres(b.cases, p.cx, p.cy)) {
      if (debut < 0) debut = k;
      dernier = k;
      manques = 0;
    } else if (debut >= 0 && ++manques > 2) ferme();
  }
  ferme();
  return out;
}

/** Le passage d'une trace sur une portion (dans un sens ou dans l'autre), le plus court ; undefined si elle ne la parcourt pas. */
function passage(tr: Trace, cellules: Pt[], fluxT: (i: number) => number): Passage | undefined {
  const couvertes = cellules.filter((c) => pres(tr.cases, c.cx, c.cy)).length;
  if (couvertes < 0.8 * cellules.length) return undefined;
  const debut = cellules[0], fin = cellules[cellules.length - 1];
  const pres1 = (c: Pt) => tr.pts.filter((p) => cheb(p, c) <= 1);
  const A = pres1(debut), B = pres1(fin);
  // Le passage doit couvrir à peu près la longueur de la portion : sur une boucle (départ et arrivée
  // au même endroit), deux points voisins sont près du début ET de la fin, à quelques secondes d'écart.
  const longueur = fin.d - debut.d;
  let best: Passage | undefined;
  for (const [X, Y] of [[A, B], [B, A]] as const) {
    for (const x of X) for (const y of Y) {
      if (y.i <= x.i) continue;
      const parcouru = y.d - x.d;
      if (parcouru < 0.8 * longueur || parcouru > 1.5 * longueur) continue;
      const dt = fluxT(y.i) - fluxT(x.i);
      if (!best || dt < best.tempsS) best = { seance: tr.id, tempsS: dt, de: x.i, a: y.i };
    }
  }
  return best;
}

/**
 * Les portions : les tronçons d'au moins 300 m parcourus par deux séances ou plus, avec chaque passage
 * et le meilleur temps. Avec `pour`, seulement celles que cette séance parcourt. Au plus 20, les plus
 * parcourues d'abord ; les 60 séances avec positions les plus récentes au plus.
 */
export function portions(seances: SeanceCalcul[], pour?: string): Portion[] {
  const avecGps = seances.filter((s) => s.resume.gps).sort((x, y) => y.resume.debut - x.resume.debut).slice(0, PORTIONS_SEANCES_MAX);
  const ref = pour ? seances.find((s) => s.resume.id === pour) : undefined;
  if (ref && !avecGps.includes(ref)) avecGps.unshift(ref);
  const traces = avecGps.map((s) => ({ s, tr: traceDe(s) })).filter((x): x is { s: SeanceCalcul; tr: Trace } => !!x.tr);
  const temps = new Map(traces.map(({ s, tr }) => [tr.id, (i: number) => s.flux.t[i]]));
  const candidats: Pt[][] = [];
  for (let i = 0; i < traces.length; i++) {
    if (pour && traces[i].tr.id !== pour) continue;
    for (let j = pour ? 0 : i + 1; j < traces.length; j++) {
      if (j === i) continue;
      const a = traces[i].tr, b = traces[j].tr;
      if (croise(a, b)) candidats.push(...communs(a, b));
    }
  }
  const out: Array<Portion & { __d: Pt; __f: Pt }> = [];
  for (const cellules of candidats) {
    const d0 = cellules[0], d1 = cellules[cellules.length - 1];
    if (out.some((p) => (cheb(p.__d, d0) <= 2 && cheb(p.__f, d1) <= 2) || (cheb(p.__d, d1) <= 2 && cheb(p.__f, d0) <= 2))) continue;
    const passages = traces.map(({ tr }) => passage(tr, cellules, temps.get(tr.id)!)).filter((p): p is Passage => !!p && p.tempsS > 0);
    if (passages.length < 2) continue;
    if (pour && !passages.some((p) => p.seance === pour)) continue;
    const meilleur = passages.reduce((m, p) => (p.tempsS < m.tempsS ? p : m));
    out.push({
      id: `p_${d0.cx}_${d0.cy}_${d1.cx}_${d1.cy}`.replace(/-/g, "m"),
      longueurM: Math.round(d1.d - d0.d),
      debut: [arrondi(d0.lat, 5), arrondi(d0.lon, 5)],
      fin: [arrondi(d1.lat, 5), arrondi(d1.lon, 5)],
      passages, meilleur, __d: d0, __f: d1,
    });
  }
  return out
    .sort((x, y) => y.passages.length - x.passages.length || y.longueurM - x.longueurM)
    .slice(0, PORTIONS_MAX)
    .map(({ __d: _d, __f: _f, ...p }) => p);
}

// ---------- objectifs et semaine ----------

export interface Objectifs {
  pas: { objectif: number; fait: number; date: string } | null;
  kmSemaine: { objectif: number; fait: number; debut: string } | null;
}

/** Les pas du jour `date` et les kilomètres de sa semaine (du lundi à ce jour), contre les objectifs. */
export function objectifs(reglages: Partial<ReglagesMontre>, seances: ResumeSeance[], jours: Array<{ date: string; pas?: number | null }>, date: string, tz: string): Objectifs {
  const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
  const debut = decalerDate(date, -((wd + 6) % 7));
  const km = seances
    .filter((s) => { const d = dateLocale(s.debut, tz); return d >= debut && d <= date; })
    .reduce((acc, s) => acc + (s.distanceM ?? 0), 0) / 1000;
  return {
    pas: reglages.objectifPas ? { objectif: reglages.objectifPas, fait: jours.find((j) => j.date === date)?.pas ?? 0, date } : null,
    kmSemaine: reglages.objectifKmSemaine ? { objectif: reglages.objectifKmSemaine, fait: arrondi(km, 1), debut } : null,
  };
}

export interface JourSemaine { date: string; pas: number | null; repos: number | null; sommeilMin: number | null }

/** Les 7 jours qui finissent à `a` : pas, pouls au repos, sommeil de la nuit qui finit ce jour-là. */
export function semaine(jours: Array<{ date: string; pas?: number | null; repos?: number | null }>, nuits: Array<{ fin: number; dureeMin: number }>, a: string, tz: string): JourSemaine[] {
  return Array.from({ length: 7 }, (_, k) => {
    const date = decalerDate(a, k - 6);
    const j = jours.find((x) => x.date === date);
    const n = nuits.filter((x) => dateLocale(x.fin, tz) === date);
    return { date, pas: j?.pas ?? null, repos: j?.repos ?? null, sommeilMin: n.length ? n.reduce((s, x) => s + x.dureeMin, 0) : null };
  });
}

// ---------- jours et nuits ----------

export interface PointCinq {
  t: number;
  bpm: number | null;
  stress: number | null;
  energie: number | null;
  spo2: number | null;
  respiration: number | null;
  pas: number | null;
}

const CINQ_MIN = 300_000;

/** Les points d'un jour réduits à un par 5 minutes : moyennes (pouls, stress, SpO2, respiration), dernière énergie, cumul des pas. */
export function cinqMinutes(points: PointJourContrat[]): PointCinq[] {
  const seaux = new Map<number, PointJourContrat[]>();
  for (const p of [...points].sort((a, b) => a.t - b.t)) {
    const k = Math.floor(p.t / CINQ_MIN) * CINQ_MIN;
    seaux.set(k, [...(seaux.get(k) ?? []), p]);
  }
  const moy = (xs: Array<number | null>, d = 0) => {
    const v = xs.filter((x): x is number => typeof x === "number" && x >= 0);
    return v.length ? arrondi(v.reduce((a, b) => a + b, 0) / v.length, d) : null;
  };
  const dernier = (xs: Array<number | null>) => [...xs].reverse().find((x): x is number => typeof x === "number") ?? null;
  return [...seaux.entries()].sort((a, b) => a[0] - b[0]).map(([t, ps]) => {
    const pas = ps.map((p) => p.pas).filter((x): x is number => typeof x === "number");
    return {
      t, bpm: moy(ps.map((p) => p.bpm)), stress: moy(ps.map((p) => p.stress)), energie: dernier(ps.map((p) => p.energie)),
      spo2: moy(ps.map((p) => p.spo2)), respiration: moy(ps.map((p) => p.respiration), 1), pas: pas.length ? Math.max(...pas) : null,
    };
  });
}

/** Fusionne deux listes de points de 5 minutes : pour un même créneau, une valeur nouvelle remplace l'ancienne. */
export function fusionnerCinq(ancien: PointCinq[], nouveau: PointCinq[]): PointCinq[] {
  const m = new Map(ancien.map((p) => [p.t, { ...p }]));
  for (const p of nouveau) {
    const o = m.get(p.t);
    if (!o) { m.set(p.t, { ...p }); continue; }
    for (const k of ["bpm", "stress", "energie", "spo2", "respiration", "pas"] as const) if (p[k] !== null) o[k] = p[k];
  }
  return [...m.values()].sort((a, b) => a.t - b.t);
}

export interface ResumeJour {
  date: string;
  repos: number | null;
  pas: number | null;
  calories: number | null;
  bpmMin: number | null;
  bpmMax: number | null;
  bpmMoy: number | null;
  stressMoy: number | null;
  energieMin: number | null;
  energieMax: number | null;
  energieFin: number | null;
  spo2Min: number | null;
  spo2Moy: number | null;
  respirationMoy: number | null;
}

/** Les chiffres d'un jour, d'après ses points de 5 minutes. */
export function resumeJour(date: string, points: PointCinq[], f: { repos: number | null; pas: number | null; calories: number | null }): ResumeJour {
  const v = (k: keyof PointCinq) => points.map((p) => p[k]).filter((x): x is number => typeof x === "number");
  const min = (xs: number[]) => (xs.length ? Math.min(...xs) : null);
  const max = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
  const moy = (xs: number[], d = 0) => (xs.length ? arrondi(xs.reduce((a, b) => a + b, 0) / xs.length, d) : null);
  const pasPoints = max(v("pas"));
  return {
    date, repos: f.repos, calories: f.calories,
    pas: f.pas !== null || pasPoints !== null ? Math.max(f.pas ?? 0, pasPoints ?? 0) : null,
    bpmMin: min(v("bpm")), bpmMax: max(v("bpm")), bpmMoy: moy(v("bpm")), stressMoy: moy(v("stress")),
    energieMin: min(v("energie")), energieMax: max(v("energie")), energieFin: v("energie").length ? v("energie")[v("energie").length - 1] : null,
    spo2Min: min(v("spo2")), spo2Moy: moy(v("spo2")), respirationMoy: moy(v("respiration"), 1),
  };
}

export interface ResumeNuit {
  id: string;
  debut: number;
  fin: number;
  score: number | null;
  dureeMin: number;
  profondMin: number;
  legerMin: number;
  paradoxalMin: number;
  eveilMin: number;
  phases: Array<{ debut: number; fin: number; type: TypePhase }>;
}

/** Une nuit et ses minutes par phase. */
export function resumeNuit(n: NuitContrat): ResumeNuit {
  const min = (type: TypePhase) => Math.round(n.phases.filter((p) => p.type === type).reduce((s, p) => s + (p.fin - p.debut), 0) / 60_000);
  return {
    id: n.id, debut: n.debut, fin: n.fin, score: n.score, dureeMin: Math.round((n.fin - n.debut) / 60_000),
    profondMin: min("Profond"), legerMin: min("Leger"), paradoxalMin: min("Paradoxal"), eveilMin: min("Eveil"),
    phases: n.phases.map((p) => ({ debut: p.debut, fin: p.fin, type: p.type })),
  };
}

// ---------- la montre complète : les morceaux d'un jour ----------

/** Ce qu'un jour garde en plus de ses points (la montre complète, 0.79.0) ; null : jamais reçu. */
export interface JourMontre {
  distanceM: number | null;
  montee: number | null;
  descente: number | null;
  minutesModerees: number | null;
  minutesSoutenues: number | null;
  tempMin: number | null;
  tempMax: number | null;
  solaire: PointSolaireContrat[];
  batterie: PointBatterieContrat[];
  forme: FormeContrat | null;
  vfc: VfcContrat | null;
}

const CUMULS = ["distanceM", "montee", "descente", "minutesModerees", "minutesSoutenues"] as const;

function parT<T extends { t: number }>(a: T[], b: T[], max: number): T[] {
  const m = new Map<number, T>();
  for (const p of [...a, ...b]) m.set(p.t, p);
  return [...m.values()].sort((x, y) => x.t - y.t).slice(-max);
}

/** Champ par champ, le dernier non nul l'emporte ; rien de connu : null. */
function dernierNonNul<T extends object>(a: T | null | undefined, b: T | null | undefined): T | null {
  if (!a && !b) return null;
  const out = { ...(a ?? b) } as Record<string, unknown>;
  for (const [k, v] of Object.entries(b ?? {})) if (v !== null && v !== undefined) out[k] = v;
  for (const k of Object.keys(a ?? {})) if (out[k] === undefined) out[k] = null;
  return Object.values(out).some((v) => v !== null) ? (out as T) : null;
}

/**
 * Deux morceaux d'un jour réunis : un champ absent garde l'ancienne valeur ; les cumuls prennent le plus
 * grand, `tempMin` le plus petit et `tempMax` le plus grand ; `solaire` et `batterie` sont fusionnés par
 * `t` (le nouveau l'emporte), triés, et plafonnés (les plus récents restent) ; `forme` et `vfc` : le
 * dernier non nul l'emporte, champ par champ.
 */
export function fusionnerJourMontre(ancien: Partial<JourMontre> | undefined, nouveau: JourMontre): JourMontre {
  const a = ancien ?? {};
  const choisir = (x: number | null | undefined, y: number | null | undefined, f: (p: number, q: number) => number) =>
    x != null && y != null ? f(x, y) : y ?? x ?? null;
  const out = {} as JourMontre;
  for (const k of CUMULS) out[k] = choisir(a[k], nouveau[k], Math.max);
  out.tempMin = choisir(a.tempMin, nouveau.tempMin, Math.min);
  out.tempMax = choisir(a.tempMax, nouveau.tempMax, Math.max);
  out.solaire = parT(a.solaire ?? [], nouveau.solaire, SOLAIRE_MAX);
  out.batterie = parT(a.batterie ?? [], nouveau.batterie, BATTERIE_MAX);
  out.forme = dernierNonNul(a.forme, nouveau.forme);
  out.vfc = dernierNonNul(a.vfc, nouveau.vfc);
  return out;
}

/** La recharge solaire d'une liste de points : l'intensité moyenne (%) et la somme des secondes gagnées. */
export function resumeSolaire(points: PointSolaireContrat[]): { intensiteMoy: number | null; gainS: number | null } {
  if (!points.length) return { intensiteMoy: null, gainS: null };
  const gains = points.map((p) => p.gainS).filter((g): g is number => typeof g === "number");
  return {
    intensiteMoy: arrondi(points.reduce((s, p) => s + p.intensite, 0) / points.length, 1),
    gainS: gains.length ? gains.reduce((s, g) => s + g, 0) : null,
  };
}
