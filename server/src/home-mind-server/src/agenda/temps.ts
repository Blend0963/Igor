/**
 * L'heure de la maison, pour l'agenda : passer d'une heure murale (« jeudi 15:00 à Paris ») à un
 * instant et retour, sans bibliothèque, par Intl. Une heure murale reste la même de part et
 * d'autre d'un changement d'heure ; une heure qui n'existe pas (le trou du printemps) glisse sur
 * l'heure d'après.
 */

/** Une heure murale : année, mois (1-12), jour, heure, minute. */
export interface Locale {
  a: number;
  m: number;
  j: number;
  h: number;
  mi: number;
}

const formats = new Map<string, Intl.DateTimeFormat>();
function format(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    formats.set(tz, f);
  }
  return f;
}

/** Le fuseau est-il connu d'Intl ? */
export function fuseauValide(tz: string): boolean {
  try {
    format(tz);
    return true;
  } catch {
    return false;
  }
}

/** L'heure murale d'un instant dans un fuseau. */
export function versLocal(ms: number, tz: string): Locale & { s: number } {
  const p: Record<string, number> = {};
  for (const part of format(tz).formatToParts(new Date(ms))) if (part.type !== "literal") p[part.type] = Number(part.value);
  return { a: p.year, m: p.month, j: p.day, h: p.hour === 24 ? 0 : p.hour, mi: p.minute, s: p.second };
}

const commeUtc = (l: Locale, s = 0) => Date.UTC(l.a, l.m - 1, l.j, l.h, l.mi, s);

/** L'écart du fuseau avec UTC à cet instant, en ms. */
function ecart(ms: number, tz: string): number {
  const l = versLocal(ms, tz);
  return commeUtc(l, l.s) - Math.floor(ms / 1000) * 1000;
}

/** L'instant d'une heure murale dans un fuseau. */
export function versUtc(l: Locale, tz: string): number {
  const mur = commeUtc(l);
  let t = mur - ecart(mur, tz);
  t = mur - ecart(t, tz);
  // Le trou du printemps : l'heure demandée n'existe pas ; on garde l'instant qui tombe après.
  const relu = versLocal(t, tz);
  if (commeUtc(relu) < mur) t += mur - commeUtc(relu);
  return t;
}

/** Le jour de la semaine, 1 = lundi … 7 = dimanche. */
export function jourSemaine(l: Pick<Locale, "a" | "m" | "j">): number {
  const d = new Date(Date.UTC(l.a, l.m - 1, l.j)).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Ajoute n jours (négatif : retire) à une heure murale. */
export function ajouterJours(l: Locale, n: number): Locale {
  const d = new Date(Date.UTC(l.a, l.m - 1, l.j + n));
  return { a: d.getUTCFullYear(), m: d.getUTCMonth() + 1, j: d.getUTCDate(), h: l.h, mi: l.mi };
}

/** Le nombre de jours du mois. */
export function joursDuMois(a: number, m: number): number {
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}

const LOCALE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;

/** « YYYY-MM-DDTHH:MM » ou « YYYY-MM-DD » (minuit), ou undefined si la date n'existe pas. */
export function lireLocale(texte: string): Locale | undefined {
  const r = LOCALE.exec(texte.trim());
  if (!r) return undefined;
  const l = { a: +r[1], m: +r[2], j: +r[3], h: r[4] ? +r[4] : 0, mi: r[5] ? +r[5] : 0 };
  if (l.m < 1 || l.m > 12 || l.j < 1 || l.j > joursDuMois(l.a, l.m) || l.h > 23 || l.mi > 59) return undefined;
  return l;
}

const deux = (n: number) => String(n).padStart(2, "0");
export const ecrireJour = (l: Pick<Locale, "a" | "m" | "j">): string => `${l.a}-${deux(l.m)}-${deux(l.j)}`;
export const ecrireLocale = (l: Locale): string => `${ecrireJour(l)}T${deux(l.h)}:${deux(l.mi)}`;

/** L'heure murale d'un instant, écrite « YYYY-MM-DDTHH:MM ». */
export const instantEnTexte = (ms: number, tz: string): string => ecrireLocale(versLocal(ms, tz));
