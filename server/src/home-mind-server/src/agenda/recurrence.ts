/**
 * Les occurrences d'une série (RRULE, RFC 5545), calculées à la lecture pour une fenêtre, jamais
 * gardées une à une. Compris : FREQ DAILY | WEEKLY | MONTHLY | YEARLY, INTERVAL, COUNT, UNTIL,
 * BYDAY (jours, et rang dans le mois : 2TU, -1FR), BYMONTHDAY, BYMONTH (annuel), WKST ignoré.
 * Tout autre élément (BYSETPOS, BYHOUR, HOURLY…) : la règle est refusée, et la série ne montre
 * que sa première date plutôt que des dates inventées.
 *
 * Le calcul se fait en heure murale du fuseau de l'événement : 17:00 reste 17:00 en été.
 */
import { ajouterJours, joursDuMois, jourSemaine, lireLocale, versLocal, versUtc, type Locale } from "./temps.js";
import { utcIcs } from "./ical.js";

const JOURS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;

export interface Regle {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  intervalle: number;
  count?: number;
  until?: number;
  /** Jours 1 (lundi) à 7, avec un rang facultatif dans le mois (−5..5, 0 = tous). */
  byday?: Array<{ jour: number; rang: number }>;
  bymonthday?: number[];
  bymonth?: number[];
}

const PERMIS = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "WKST"]);

/** La règle lue, ou undefined si elle contient ce que l'agenda ne sait pas calculer. */
/** La plus longue règle lue (les jours et rangs dédoublonnés tiennent largement dedans). */
const REGLE_MAX = 500;

export function lireRegle(texte: string, tz = "UTC"): Regle | undefined {
  // Une vraie règle tient en quelques dizaines de caractères ; une démesurée vient d'un calendrier hostile.
  if (texte.length > REGLE_MAX) return undefined;
  const champs = new Map<string, string>();
  for (const morceau of texte.trim().split(";")) {
    const [k, v] = morceau.split("=");
    if (!k || v === undefined || !PERMIS.has(k.toUpperCase())) return undefined;
    champs.set(k.toUpperCase(), v.toUpperCase());
  }
  const freq = champs.get("FREQ");
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") return undefined;
  const r: Regle = { freq, intervalle: 1 };
  if (champs.has("INTERVAL")) {
    const n = Number(champs.get("INTERVAL"));
    if (!Number.isInteger(n) || n < 1 || n > 1000) return undefined;
    r.intervalle = n;
  }
  if (champs.has("COUNT")) {
    const n = Number(champs.get("COUNT"));
    if (!Number.isInteger(n) || n < 1) return undefined;
    r.count = Math.min(n, 10_000);
  }
  if (champs.has("UNTIL")) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(champs.get("UNTIL")!);
    if (!m) return undefined;
    r.until = m[7] ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
      : versUtc({ a: +m[1], m: +m[2], j: +m[3], h: m[4] ? +m[4] : 23, mi: m[5] ? +m[5] : 59 }, tz) + (m[4] ? 0 : 59_000);
  }
  if (champs.has("BYDAY")) {
    const jours: Array<{ jour: number; rang: number }> = [];
    for (const j of champs.get("BYDAY")!.split(",")) {
      const m = /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(j);
      if (!m) return undefined;
      const rang = m[1] ? Number(m[1]) : 0;
      if (Math.abs(rang) > 5 || (rang !== 0 && freq !== "MONTHLY" && freq !== "YEARLY")) return undefined;
      const jour = JOURS.indexOf(m[2] as (typeof JOURS)[number]) + 1;
      if (!jours.some((x) => x.jour === jour && x.rang === rang)) jours.push({ jour, rang });
    }
    r.byday = jours;
  }
  if (champs.has("BYMONTHDAY")) {
    const j = champs.get("BYMONTHDAY")!.split(",").map(Number);
    if (j.some((x) => !Number.isInteger(x) || x === 0 || Math.abs(x) > 31)) return undefined;
    r.bymonthday = [...new Set(j)];
  }
  if (champs.has("BYMONTH")) {
    const m = champs.get("BYMONTH")!.split(",").map(Number);
    if (m.some((x) => !Number.isInteger(x) || x < 1 || x > 12)) return undefined;
    r.bymonth = [...new Set(m)];
  }
  return r;
}

export interface Serie {
  debut: number;
  rrule?: string;
  exdates: number[];
  tz: string;
  journee?: boolean;
  /** La durée d'une occurrence (pour celles qui ont commencé avant la fenêtre). */
  duree?: number;
}

/** Les jours d'un mois qui répondent à la règle (dans l'ordre). */
function joursDuMoisPour(r: Regle, a: number, m: number, jourDebut: number): number[] {
  const n = joursDuMois(a, m);
  const out = new Set<number>();
  if (r.byday) {
    for (const { jour, rang } of r.byday) {
      const tous: number[] = [];
      for (let j = 1; j <= n; j++) if (jourSemaine({ a, m, j }) === jour) tous.push(j);
      if (rang === 0) tous.forEach((j) => out.add(j));
      else {
        const j = rang > 0 ? tous[rang - 1] : tous[tous.length + rang];
        if (j) out.add(j);
      }
    }
  }
  if (r.bymonthday) for (const d of r.bymonthday) { const j = d > 0 ? d : n + d + 1; if (j >= 1 && j <= n) out.add(j); }
  if (!r.byday && !r.bymonthday && jourDebut <= n) out.add(jourDebut);
  return [...out].sort((x, y) => x - y);
}

/** Le plus d'occurrences examinées pour une lecture : une série sans fin ne bloque jamais. */
const PAS_MAX = 20_000;

/**
 * Les débuts des occurrences qui touchent [de, a[ (une occurrence de durée `duree` qui commence
 * avant `de` et finit après compte), dates exclues retirées, triés.
 */
export function occurrences(s: Serie, de: number, a: number): number[] {
  const duree = Math.max(0, s.duree ?? 0);
  const dedans = (t: number) => t < a && (t + duree > de || t >= de);
  const r = s.rrule ? lireRegle(s.rrule, s.tz) : undefined;
  if (!r) return dedans(s.debut) ? [s.debut] : [];
  const exclues = new Set(s.exdates);
  const l0 = versLocal(s.debut, s.tz);
  const base: Locale = { a: l0.a, m: l0.m, j: l0.j, h: l0.h, mi: l0.mi };
  const out: number[] = [];
  let compte = 0, pas = 0;
  const prendre = (l: Locale): boolean => {
    const t = versUtc(l, s.tz);
    if (t < s.debut) return true;
    if (r.until !== undefined && t > r.until) return false;
    compte++;
    if (r.count !== undefined && compte > r.count) return false;
    if (!exclues.has(t) && dedans(t)) out.push(t);
    return t < a;
  };
  const debutFenetre = de - duree - 86_400_000;
  if (r.freq === "DAILY") {
    for (let l = base; pas++ < PAS_MAX; l = ajouterJours(l, r.intervalle)) {
      // Avancer vite jusqu'à la fenêtre quand rien ne se compte.
      if (r.count === undefined && versUtc(l, s.tz) < debutFenetre) {
        const sauts = Math.floor((debutFenetre - versUtc(l, s.tz)) / (86_400_000 * r.intervalle));
        if (sauts > 1) { l = ajouterJours(l, (sauts - 1) * r.intervalle); continue; }
      }
      if (r.bymonth && !r.bymonth.includes(l.m)) continue;
      if (!prendre(l)) break;
    }
  } else if (r.freq === "WEEKLY") {
    const jours = [...new Set(r.byday?.map((d) => d.jour) ?? [jourSemaine(base)])].sort((x, y) => x - y);
    let lundi = ajouterJours(base, 1 - jourSemaine(base));
    for (; pas++ < PAS_MAX; lundi = ajouterJours(lundi, 7 * r.intervalle)) {
      if (r.count === undefined && versUtc(lundi, s.tz) < debutFenetre - 7 * 86_400_000) {
        const sauts = Math.floor((debutFenetre - versUtc(lundi, s.tz)) / (7 * 86_400_000 * r.intervalle));
        if (sauts > 1) { lundi = ajouterJours(lundi, (sauts - 1) * 7 * r.intervalle); continue; }
      }
      let continuer = true;
      for (const j of jours) if (!(continuer = prendre(ajouterJours(lundi, j - 1)))) break;
      if (!continuer) break;
    }
  } else {
    const annuel = r.freq === "YEARLY";
    let a0 = base.a, m0 = base.m;
    // Avancer vite jusqu'à l'année d'avant la fenêtre quand rien ne se compte (une série de 1900 lue en 2026).
    const anneeFenetre = versLocal(Math.max(debutFenetre, s.debut), s.tz).a - 1;
    if (r.count === undefined && a0 < anneeFenetre) {
      const ecart = annuel ? anneeFenetre - a0 : (anneeFenetre - a0) * 12;
      const sauts = Math.floor(ecart / r.intervalle) * r.intervalle;
      if (annuel) a0 += sauts;
      else { m0 += sauts; a0 += Math.floor((m0 - 1) / 12); m0 = ((m0 - 1) % 12) + 1; }
    }
    for (; pas++ < PAS_MAX;) {
      const mois = annuel ? (r.bymonth ?? [base.m]) : [m0];
      let continuer = true;
      for (const m of mois.sort((x, y) => x - y)) {
        if (!annuel && r.bymonth && !r.bymonth.includes(m)) continue;
        const regleMois = annuel && !r.byday && !r.bymonthday ? { ...r, bymonthday: [base.j] } : r;
        for (const j of joursDuMoisPour(regleMois, a0, m, base.j)) if (!(continuer = prendre({ a: a0, m, j, h: base.h, mi: base.mi }))) break;
        if (!continuer) break;
      }
      if (!continuer) break;
      if (annuel) a0 += r.intervalle;
      else { m0 += r.intervalle; while (m0 > 12) { m0 -= 12; a0++; } }
      if (a0 > 9999) break;
    }
  }
  return out;
}

export interface RepetitionSimple {
  frequence: "jour" | "semaine" | "mois" | "annee";
  /** Semaine : les jours 1 (lundi) à 7 ; défaut, celui du début. */
  jours?: number[];
  fois?: number;
  /** Dernier jour, « YYYY-MM-DD » (inclus). */
  jusqua?: string;
}

/** La RRULE d'une répétition simple (ce que proposent Igor et l'écran). */
export function regleSimple(r: RepetitionSimple, debut: number, tz: string): string {
  const freq = { jour: "DAILY", semaine: "WEEKLY", mois: "MONTHLY", annee: "YEARLY" }[r.frequence];
  const parts = [`FREQ=${freq}`];
  if (r.frequence === "semaine") {
    const jours = r.jours?.length ? [...new Set(r.jours)].filter((j) => j >= 1 && j <= 7).sort() : [jourSemaine(versLocal(debut, tz))];
    parts.push(`BYDAY=${jours.map((j) => JOURS[j - 1]).join(",")}`);
  }
  if (r.fois) parts.push(`COUNT=${Math.max(1, Math.min(1000, Math.round(r.fois)))}`);
  else if (r.jusqua) {
    const l = lireLocale(r.jusqua);
    if (l) parts.push(`UNTIL=${utcIcs(versUtc({ ...l, h: 23, mi: 59 }, tz) + 59_000)}`);
  }
  return parts.join(";");
}
