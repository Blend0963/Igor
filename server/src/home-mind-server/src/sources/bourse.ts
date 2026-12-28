/**
 * Les cours de bourse d'Igor (chantier « IA locale », lot 1), sans clé : l'API « chart » de Yahoo Finance
 * (`https://query1.finance.yahoo.com/v8/finance/chart/<symbole>?range=1d&interval=5m`), gardée 60 secondes.
 *
 *   bourse({noms: ["CAC 40", "pétrole Brent", "LVMH", "AAPL"]}) → { cotes: [{ nom, symbole, cours, devise,
 *   variation_pct (contre la clôture précédente), ouvert (le marché est-il ouvert ?), heure }] }
 *
 * Un nom français connu (table ci-dessous) donne son symbole ; un symbole Yahoo direct (`MC.PA`, `AAPL`, `^GSPC`)
 * est accepté s'il respecte `^[A-Z0-9^.=-]{1,15}$` ; sinon le nom est cherché par `/v1/finance/search`. Les
 * lectures passent par `lireSur` (https, hôtes publics, 2 Mo, 8 s). Rien d'une réponse n'est suivi ni exécuté :
 * seuls des nombres et un nom borné en sortent. Des cotes indicatives, jamais un conseil.
 */
import { lireSur, type Resultat } from "../site/lecture/fetch-sur.js";
import { DELAI_LECTURE_MS, type Lire } from "./lecture.js";
import { fondsDe, isinDe, isinDuNom, type Fonds } from "./bourse-fonds.js";

export const CACHE_COURS_MS = 60_000;
export const NOMS_MAX = 10;
export const SYMBOLE = /^[A-Z0-9^.=-]{1,15}$/;
export const HOTE = "https://query1.finance.yahoo.com";

/** Le nom français, le symbole Yahoo. */
export const TABLE_SYMBOLES: Readonly<Record<string, string>> = {
  "CAC 40": "^FCHI", "SBF 120": "^SBF120", "Euro Stoxx 50": "^STOXX50E", "DAX": "^GDAXI", "FTSE 100": "^FTSE", "S&P 500": "^GSPC",
  "Nasdaq": "^IXIC", "Dow Jones": "^DJI", "Nikkei": "^N225", "pétrole Brent": "BZ=F", "pétrole WTI": "CL=F", "or": "GC=F",
  "argent": "SI=F", "gaz naturel": "NG=F", "cuivre": "HG=F", "euro-dollar": "EURUSD=X", "bitcoin": "BTC-EUR",
  // L'indice MSCI World n'a pas de symbole court chez Yahoo : le fonds indiciel d'iShares qui le suit (en dollars).
  "MSCI World": "URTH",
};

/** Des façons courantes de les dire, avant normalisation. */
const VARIANTES: Readonly<Record<string, string>> = {
  "cac": "CAC 40", "indice cac 40": "CAC 40", "sbf120": "SBF 120",
  "eurostoxx": "Euro Stoxx 50", "eurostoxx 50": "Euro Stoxx 50", "euro stoxx": "Euro Stoxx 50", "stoxx 50": "Euro Stoxx 50",
  "dax 40": "DAX", "dax 30": "DAX", "ftse": "FTSE 100", "footsie": "FTSE 100",
  "sp 500": "S&P 500", "sp500": "S&P 500", "standard poor 500": "S&P 500", "nasdaq composite": "Nasdaq", "nasdaq 100": "Nasdaq",
  "dow": "Dow Jones", "dow jones industrial": "Dow Jones", "nikkei 225": "Nikkei",
  "brent": "pétrole Brent", "petrole": "pétrole Brent", "petrole brut": "pétrole Brent", "baril": "pétrole Brent", "wti": "pétrole WTI",
  "petrole texas": "pétrole WTI", "once d or": "or", "gold": "or", "cours de l or": "or", "silver": "argent", "gaz": "gaz naturel",
  "copper": "cuivre", "eur usd": "euro-dollar", "eurusd": "euro-dollar", "euro dollar": "euro-dollar", "euro contre dollar": "euro-dollar",
  "btc": "bitcoin", "btc eur": "bitcoin", "world": "MSCI World", "msci": "MSCI World", "msci monde": "MSCI World",
};

/** Minuscules, sans accents ni ponctuation (le « & » devient « et » écarté), articles retirés. */
export function normaliser(s: string): string {
  let n = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " ").replace(/['’`]/g, " ").replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/[^a-z0-9]+/g, " ").trim();
  for (let i = 0; i < 4; i++) {
    const avant = n;
    n = n.replace(/^(le|la|les|l|du|de|des|d|un|une|cours|indice)\s+/, "").trim();
    if (n === avant) break;
  }
  return n;
}

const PAR_NOM = new Map<string, string>();
for (const nom of Object.keys(TABLE_SYMBOLES)) PAR_NOM.set(normaliser(nom), nom);
for (const [v, nom] of Object.entries(VARIANTES)) PAR_NOM.set(normaliser(v), nom);
// « S&P 500 » devient « p 500 » une fois le & ôté : on garde aussi cette forme.
PAR_NOM.set("s p 500", "S&P 500");
PAR_NOM.set("s p500", "S&P 500");

/** Le symbole d'un nom de la table ou d'un symbole direct ; undefined si ni l'un ni l'autre. */
export function symboleDe(entree: string): { symbole: string; nom: string | undefined } | undefined {
  const brut = typeof entree === "string" ? entree.trim() : "";
  if (!brut) return undefined;
  const connu = PAR_NOM.get(normaliser(brut));
  if (connu) return { symbole: TABLE_SYMBOLES[connu], nom: connu };
  if (SYMBOLE.test(brut)) return { symbole: brut, nom: undefined };
  return undefined;
}

export interface Cote {
  nom: string; symbole: string; cours: number; devise: string; variation_pct: number | null; ouvert: boolean; heure: string | null;
  /** Un fonds : le jour de sa dernière valeur publiée (AAAA-MM-JJ). */
  valeur_du?: string;
}
export type LigneBourse = Cote | { nom: string; erreur: string };

export interface DepsBourse {
  lire?: Lire; maintenant?: () => number;
  /** Les pages d'un fonds (essais) ; absent : Boursorama. */
  lirePage?: Lire;
}

/**
 * Un code ISIN (ou le nom d'un fonds déjà lu) : le symbole de Yahoo s'il en donne vraiment un cours, sinon le fonds
 * lui-même (sources/bourse-fonds.ts) : Yahoo connaît parfois le code d'un fonds non coté sans en avoir la valeur. undefined : ce n'est pas un code, ou personne ne le connaît.
 */
export async function parIsin(entree: string, d: DepsBourse): Promise<{ symbole: string } | { fonds: Fonds } | undefined> {
  const deja = isinDuNom(entree.trim());
  const isin = deja ?? isinDe(entree);
  if (!isin) return undefined;
  const symbole = deja ? undefined : await symboleIsin(isin, d).catch(() => undefined);
  if (symbole && await coteDe(symbole, d, (d.maintenant ?? Date.now)()).catch(() => undefined)) return { symbole };
  const fonds = await fondsDe(isin, { ...(d.lirePage ? { lire: d.lirePage } : {}), ...(d.maintenant ? { maintenant: d.maintenant } : {}) });
  return fonds ? { fonds } : symbole ? { symbole } : undefined;
}
export const jourDe = (t: number): string => new Date(t).toISOString().slice(0, 10);
const isins = new Map<string, { t: number; symbole: string | undefined }>();
/** Le symbole d'un code, gardé un jour : un fonds suivi ne redemande pas Yahoo à chaque lecture. */
async function symboleIsin(isin: string, d: DepsBourse): Promise<string | undefined> {
  const now = (d.maintenant ?? Date.now)();
  const hit = isins.get(isin);
  if (hit && now - hit.t < 24 * 3_600_000) return hit.symbole;
  const symbole = await chercherSymbole(isin, d);
  if (isins.size > 200) isins.clear();
  isins.set(isin, { t: now, symbole });
  return symbole;
}

export const lireParDefaut: Lire = (url) => lireSur(url, { genre: "json", delaiMs: DELAI_LECTURE_MS });
const cache = new Map<string, { t: number; cote: Omit<Cote, "nom"> & { nomYahoo: string } }>();
export function viderCacheBourse(): void {
  isins.clear();
  cache.clear();
}

const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const arrondi = (n: number, d: number): number => Math.round(n * 10 ** d) / 10 ** d;
const propre = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Une panne de Yahoo se dit au journal (0.94.2 : avant, rien), au plus une ligne par minute, la raison seule. */
let derniereLigne = 0;
export function noterPanneBourse(raison: string, now = Date.now(), ecrire: (l: string) => void = (l) => console.warn(l)): boolean {
  if (now - derniereLigne < 60_000) return false;
  derniereLigne = now;
  ecrire(`[bourse] Yahoo Finance ne répond pas : ${raison}`);
  return true;
}

export async function json(lire: Lire, url: string): Promise<unknown> {
  const r: Resultat = await lire(url);
  if (!r.ok) {
    noterPanneBourse(r.raison);
    throw new Error(r.raison);
  }
  return JSON.parse(r.corps.toString("utf8"));
}

/** La cote d'un symbole, ou undefined s'il est inconnu de Yahoo (ou si Yahoo ne répond pas : lève alors). */
async function coteDe(symbole: string, d: DepsBourse, now: number): Promise<(Omit<Cote, "nom"> & { nomYahoo: string }) | undefined> {
  const hit = cache.get(symbole);
  if (hit && now - hit.t < CACHE_COURS_MS) return hit.cote;
  const brut = await json(d.lire ?? lireParDefaut, `${HOTE}/v8/finance/chart/${encodeURIComponent(symbole)}?range=1d&interval=5m`) as {
    chart?: { result?: Array<{ meta?: Record<string, unknown>; indicators?: { quote?: Array<{ close?: unknown[] }> } }> | null };
  };
  const r = brut?.chart?.result?.[0];
  const meta = r?.meta;
  if (!meta) return undefined;
  const fermetures = (r.indicators?.quote?.[0]?.close ?? []).filter((x): x is number => nombre(x) !== undefined);
  const cours = nombre(meta.regularMarketPrice) ?? fermetures[fermetures.length - 1];
  if (cours === undefined) return undefined;
  const veille = nombre(meta.previousClose) ?? nombre(meta.chartPreviousClose);
  const variation = veille !== undefined && veille !== 0 ? arrondi(((cours - veille) / veille) * 100, 2) : null;
  const t = nombre(meta.regularMarketTime);
  const periode = (meta.currentTradingPeriod as { regular?: { start?: unknown; end?: unknown } } | undefined)?.regular;
  const debut = nombre(periode?.start), fin = nombre(periode?.end);
  const maintenantS = now / 1000;
  const ouvert = typeof meta.marketState === "string"
    ? meta.marketState.toUpperCase() === "REGULAR"
    : debut !== undefined && fin !== undefined ? maintenantS >= debut && maintenantS < fin : t !== undefined && maintenantS - t < 20 * 60;
  const cote = {
    symbole, cours: arrondi(cours, 4), devise: propre(meta.currency, 8) || "?", variation_pct: variation, ouvert,
    heure: t !== undefined ? new Date(t * 1000).toISOString() : null,
    nomYahoo: propre(meta.shortName, 60) || propre(meta.longName, 60) || symbole,
  };
  if (cache.size > 100) cache.clear();
  cache.set(symbole, { t: now, cote });
  return cote;
}

/** Le symbole d'un nom de société, par la recherche de Yahoo ; undefined si rien de sûr. */
export async function chercherSymbole(nom: string, d: DepsBourse): Promise<string | undefined> {
  const brut = await json(d.lire ?? lireParDefaut, `${HOTE}/v1/finance/search?q=${encodeURIComponent(nom).replace(/'/g, "%27")}&quotesCount=6&newsCount=0`) as { quotes?: Array<{ symbol?: unknown }> };
  for (const q of Array.isArray(brut?.quotes) ? brut.quotes : []) {
    if (typeof q?.symbol === "string" && SYMBOLE.test(q.symbol)) return q.symbol;
  }
  return undefined;
}

const NOTE = "Indicative market data from Yahoo Finance (possibly delayed), not financial advice. Say whether the market is open (ouvert) and give the change in % against the previous close. Never present it as a recommendation. A line with valeur_du is a fund valued only from time to time: say the date of that value, and never that a market is open or closed.";

export async function bourse(noms: unknown, d: DepsBourse = {}): Promise<{ cotes: LigneBourse[]; note: string } | { error: string }> {
  if (!Array.isArray(noms) || !noms.length || noms.length > NOMS_MAX || noms.some((n) => typeof n !== "string" || !n.trim() || n.length > 80)) {
    return { error: `Give 1 to ${NOMS_MAX} names (index, commodity, company or Yahoo symbol such as « CAC 40 », « pétrole Brent », « MC.PA »).` };
  }
  const now = (d.maintenant ?? Date.now)();
  const vus = new Set<string>();
  const lignes = await Promise.all((noms as string[]).map(async (entree): Promise<LigneBourse | undefined> => {
    const nom = entree.trim();
    try {
      const code = await parIsin(nom, d);
      if (code && "fonds" in code) {
        const f = code.fonds;
        if (vus.has(f.isin)) return undefined;
        vus.add(f.isin);
        return { nom: f.nom, symbole: f.isin, cours: f.cours, devise: f.devise, variation_pct: null, ouvert: false, heure: null, valeur_du: jourDe(f.date) };
      }
      const direct = code ? { symbole: code.symbole, nom: undefined } : symboleDe(nom);
      let symbole = direct?.symbole;
      let cote = symbole ? await coteDe(symbole, d, now) : undefined;
      // Un « symbole » qui n'en est pas un (ENGIE, ORANGE) : on cherche le nom.
      if (!cote && (!direct || !direct.nom)) {
        symbole = await chercherSymbole(nom, d);
        cote = symbole ? await coteDe(symbole, d, now) : undefined;
      }
      if (!cote || !symbole) return { nom, erreur: "Unknown name or symbol: nothing was found for it. Do not guess a price." };
      if (vus.has(symbole)) return undefined;
      vus.add(symbole);
      const { nomYahoo, ...reste } = cote;
      return { nom: direct?.nom ?? nomYahoo, ...reste };
    } catch {
      return { nom, erreur: "Market data unavailable right now. Say so; do not guess a price." };
    }
  }));
  return { cotes: lignes.filter((l): l is LigneBourse => l !== undefined), note: NOTE };
}
