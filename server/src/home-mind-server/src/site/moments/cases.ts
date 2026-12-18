/**
 * Le paquet `moment` v2 (contrat figé de la conception « widget vivant v2 » du 11 décembre 2026,
 * partagé avec l'application) : la météo de l'heure (`Meteo2`) et les cases sous la phrase. Pur.
 *
 *   {v: 2, a: ms, liste: [Moment v1] ≤ 5, meteo: Meteo2 | null, cases: Case[] ≤ 4}
 *   Meteo2 = {t: °C|null, condition: ≤ 30|null, lieu: "ici"|"maison",
 *             heures: [{h: 0..23, t: °C, pluie: mm ≥ 0, code: WMO|null, jour: bool}] ≤ 12, vent: km/h|null,
 *             vigilance: {couleur: "jaune"|"orange"|"rouge", texte ≤ 60}|null}
 *   Case = {id ≤ 40, type, ton, titre ≤ 24, texte ≤ 40, large: bool, apparu: ms, ouvre: texte|null,
 *           jauge?: {valeur, normal, unite ≤ 6, min, max, courbe ≤ 12}, avancement?: 0..1}
 *
 * Au plus une case `large` (la plus importante entre une jauge en écart et un média qui joue) ; une
 * case large tient deux places de la grille de quatre : avec elle, trois cases au plus.
 */
import type { Meteo } from "../meteo/contrat.js";
import { conditionMeteo } from "../meteo/mots.js";
import { cleanText } from "../device-messages.js";

export const TYPES_CASE = ["rdv", "media", "jauge", "maison", "appareil", "piles", "messages", "batterie", "vigilance"] as const;
export type TypeCase = (typeof TYPES_CASE)[number];
export const TONS = ["calme", "loisirs", "savoir", "alerte"] as const;
export type Ton = (typeof TONS)[number];
export const CASES_MAX = 4;
export const HEURES_MAX = 12;

export interface Jauge { valeur: number; normal: number; unite: string; min: number; max: number; courbe: number[] }
export interface Case {
  id: string; type: TypeCase; ton: Ton; titre: string; texte: string; large: boolean; apparu: number; ouvre: string | null;
  jauge?: Jauge; avancement?: number;
}
export interface Meteo2 {
  t: number | null;
  condition: string | null;
  lieu: "ici" | "maison";
  heures: Array<{ h: number; t: number; pluie: number; code: number | null; jour: boolean }>;
  vent: number | null;
  vigilance: { couleur: "jaune" | "orange" | "rouge"; texte: string } | null;
}

/** Une case avant le choix : son rang (plus petit d'abord) et si elle peut être large. */
export interface CaseCandidate { c: Omit<Case, "large" | "apparu">; rang: number; peutEtreLarge: boolean }

const net = (s: string, max: number) => cleanText(s.slice(0, max * 8), max, false);
const r1 = (x: number) => Math.round(x * 10) / 10;

function heureLocale(ms: number, tz: string): number {
  let s: string;
  try {
    s = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: tz }).format(ms);
  } catch {
    s = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23" }).format(ms);
  }
  const h = Number(s);
  return Number.isInteger(h) && h >= 0 && h <= 23 ? h : 0;
}

/** La météo de l'heure, d'après la météo complète d'un lieu. */
export function meteo2(m: Meteo | null, lieu: "ici" | "maison", now: number, tz: string): Meteo2 | null {
  if (!m) return null;
  const heures = m.heures
    .filter((x) => x.t >= now - 3_600_000 && typeof x.temp === "number")
    .slice(0, HEURES_MAX)
    // Le ciel de l'heure (code WMO, jour ou nuit) : la frise du widget en dessine l'icône (16 décembre).
    .map((x) => ({ h: heureLocale(x.t, tz), t: r1(x.temp as number), pluie: Math.max(0, r1(x.pluieMm ?? 0)), code: x.code ?? null, jour: x.jour !== false }));
  const v = m.vigilance;
  let vigilance: Meteo2["vigilance"] = null;
  if (v && v.couleur !== "verte") {
    const risques = v.risques.filter((x) => x.couleur !== "verte").map((x) => x.nom);
    vigilance = { couleur: v.couleur, texte: net(risques.length ? risques.join(", ") : `Vigilance ${v.couleur}`, 60) };
  }
  const cond = conditionMeteo(m.maintenant.code);
  return {
    t: typeof m.maintenant.temp === "number" ? r1(m.maintenant.temp) : null,
    condition: cond ? net(cond, 30) : null,
    lieu,
    heures,
    vent: typeof m.maintenant.ventKmh === "number" ? Math.round(m.maintenant.ventKmh) : null,
    vigilance,
  };
}

/**
 * Le choix des cases : la plus importante des cases qui peuvent être larges devient large et passe en
 * tête ; puis les autres par rang. `apparu` : l'heure où la case est apparue (gardée par l'appelant).
 */
export function choisirCases(candidates: readonly CaseCandidate[], apparu: (id: string) => number): Case[] {
  const tries = [...candidates].sort((a, b) => a.rang - b.rang || a.c.id.localeCompare(b.c.id));
  const vus = new Set<string>();
  const uniques = tries.filter((x) => (vus.has(x.c.id) ? false : (vus.add(x.c.id), true)));
  const large = uniques.find((x) => x.peutEtreLarge);
  const reste = uniques.filter((x) => x !== large);
  const choisies = large ? [large, ...reste.slice(0, CASES_MAX - 2)] : reste.slice(0, CASES_MAX);
  return choisies.map((x) => finir(x.c, x === large, apparu(x.c.id)));
}

function finir(c: Omit<Case, "large" | "apparu">, large: boolean, apparu: number): Case {
  const out: Case = {
    id: c.id.slice(0, 40), type: c.type, ton: c.ton, titre: net(c.titre, 24) || "Igor", texte: net(c.texte, 40),
    large, apparu, ouvre: c.ouvre,
  };
  if (c.type === "jauge" && c.jauge) {
    out.jauge = { ...c.jauge, unite: c.jauge.unite.slice(0, 6), courbe: c.jauge.courbe.slice(-12) };
  }
  if (c.type === "media" && typeof c.avancement === "number" && Number.isFinite(c.avancement)) {
    out.avancement = Math.min(1, Math.max(0, c.avancement));
  }
  return out;
}
