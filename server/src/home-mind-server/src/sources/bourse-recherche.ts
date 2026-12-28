/**
 * Choisir ses valeurs de bourse (croquis 138, 16 décembre 2026) : une recherche par nom, simple, sans symbole à
 * connaître, la liste des « plus suivies » et les dernières nouvelles d'une valeur. Sans clé : la recherche de
 * Yahoo Finance (`/v1/finance/search`), lue par `lireSur` comme les cours (sources/bourse.ts).
 *
 *   chercherValeurs("air liq") → [{ valeur: "AI.PA", nom: "Air Liquide", place: "Paris", type: "action" }] (6 au plus)
 *   actusValeur("CAC 40")      → [{ titre, source, quand, lien }] (6 au plus, liens https seulement)
 *   favorisValides([...])      → la liste à garder (8 au plus, sans doublon), ou undefined si elle est refusée
 *
 * `valeur` est ce que l'on garde dans le réglage `bourse_valeurs` : le nom français de la table (« CAC 40 »), sinon
 * le symbole exact (« AI.PA »), pour retrouver toujours la même cotation. Rien d'une réponse n'est suivi ni exécuté.
 */
import { HOTE, json, lireParDefaut, normaliser, parIsin, SYMBOLE, symboleDe, TABLE_SYMBOLES, type DepsBourse } from "./bourse.js";
import { isinDe } from "./bourse-fonds.js";

export const RESULTATS_MAX = 6;
export const ACTUS_MAX = 6;
export const FAVORIS_MAX = 8;
export const RECHERCHE_MAX = 40;
const GARDE_ACTUS_MS = 15 * 60_000;
const GARDE_RECHERCHE_MS = 10 * 60_000;

/** Les valeurs proposées d'une touche, dans cet ordre. */
export const PLUS_SUIVIS = [
  "CAC 40", "S&P 500", "Nasdaq", "MSCI World", "Euro Stoxx 50", "DAX", "Dow Jones", "Nikkei", "FTSE 100",
  "or", "pétrole Brent", "bitcoin", "euro-dollar",
] as const;

export interface ResultatValeur { valeur: string; nom: string; place: string; type: string }
export interface ActuValeur { titre: string; source: string; quand: string | null; lien: string }

const TYPES: Readonly<Record<string, string>> = {
  EQUITY: "action", INDEX: "indice", ETF: "fonds indiciel", MUTUALFUND: "fonds", FUTURE: "matière première",
  CURRENCY: "devise", CRYPTOCURRENCY: "crypto-monnaie",
};
const TYPES_TABLE: Readonly<Record<string, string>> = {
  "or": "matière première", "argent": "matière première", "cuivre": "matière première", "gaz naturel": "matière première",
  "pétrole Brent": "matière première", "pétrole WTI": "matière première", "euro-dollar": "devise", "bitcoin": "crypto-monnaie",
  "MSCI World": "fonds indiciel",
};
const propre = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");
const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

const recherches = new Map<string, { t: number; r: ResultatValeur[] }>();
const actus = new Map<string, { t: number; r: ActuValeur[] }>();
export function viderCacheRecherche(): void {
  recherches.clear();
  actus.clear();
}

/** Les noms de la table dont chaque mot tapé commence un mot (sans accents ni majuscules), dans l'ordre de la table. */
function dansLaTable(q: string): ResultatValeur[] {
  const mots = normaliser(q).split(" ").filter(Boolean);
  if (!mots.length) return [];
  return Object.keys(TABLE_SYMBOLES)
    .filter((nom) => {
      const siens = normaliser(nom).split(" ");
      return mots.every((m) => siens.some((x) => x.startsWith(m))) || symboleDe(q)?.nom === nom;
    })
    .map((nom) => ({ valeur: nom, nom, place: "", type: TYPES_TABLE[nom] ?? "indice" }));
}

/** La recherche : d'abord la table d'Igor, puis Yahoo ; 6 résultats au plus, sans doublon. Ne lève jamais. */
export async function chercherValeurs(entree: unknown, d: DepsBourse = {}): Promise<ResultatValeur[] | { erreur: string }> {
  const q = typeof entree === "string" ? entree.trim() : "";
  if (!q || q.length > RECHERCHE_MAX) return { erreur: "recherche invalide" };
  const now = (d.maintenant ?? Date.now)();
  const cle = normaliser(q) || q.toLowerCase();
  const hit = recherches.get(cle);
  if (hit && now - hit.t < GARDE_RECHERCHE_MS) return hit.r;
  const r = dansLaTable(q);
  const vus = new Set(r.map((x) => TABLE_SYMBOLES[x.valeur]));
  try {
    const brut = await json(d.lire ?? lireParDefaut, `${HOTE}/v1/finance/search?q=${encodeURIComponent(q).replace(/'/g, "%27")}&quotesCount=10&newsCount=0&lang=fr-FR&region=FR`) as { quotes?: unknown[] };
    for (const x of Array.isArray(brut?.quotes) ? brut.quotes : []) {
      const o = x as Record<string, unknown>;
      const symbole = typeof o?.symbol === "string" ? o.symbol : "";
      if (!SYMBOLE.test(symbole) || vus.has(symbole)) continue;
      const type = TYPES[String(o.quoteType ?? "").toUpperCase()];
      if (!type) continue;
      vus.add(symbole);
      r.push({ valeur: symbole, nom: propre(o.shortname, 60) || propre(o.longname, 60) || symbole, place: propre(o.exchDisp, 30), type });
    }
  } catch {
    if (!r.length && !isinDe(q)) return { erreur: "recherche indisponible" };
  }
  // Un code ISIN que Yahoo n'a pas : un fonds non coté, trouvé par sa page publique.
  // Un code ISIN que Yahoo nomme sans en donner le cours : le fonds prend sa place.
  const code = isinDe(q);
  const isin = r.length ? undefined : code;
  const trouve = code ? await parIsin(code, d) : undefined;
  const f = trouve && "fonds" in trouve ? trouve.fonds : undefined;
  if (f) {
    r.length = 0;
    const j = new Date(f.date).toISOString().slice(0, 10).split("-").reverse().join("/");
    r.push({ valeur: f.isin, nom: f.nom, place: `${f.cours.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} ${f.devise === "EUR" ? "€" : f.devise} au ${j}`, type: "fonds" });
  }
  // Un code sans réponse n'est pas gardé : la prochaine recherche redemande.
  if (isin && !f) return [];
  const fin = r.slice(0, RESULTATS_MAX);
  if (recherches.size > 200) recherches.clear();
  recherches.set(cle, { t: now, r: fin });
  return fin;
}

/** Les dernières nouvelles d'une valeur (la recherche de Yahoo par son symbole). Liens https seulement. */
export async function actusValeur(entree: unknown, d: DepsBourse = {}): Promise<ActuValeur[] | { erreur: string }> {
  const nom = typeof entree === "string" ? entree.trim() : "";
  if (!nom || nom.length > RECHERCHE_MAX) return { erreur: "nom invalide" };
  const symbole = symboleDe(nom)?.symbole;
  const q = symbole ?? nom;
  const now = (d.maintenant ?? Date.now)();
  const hit = actus.get(q);
  if (hit && now - hit.t < GARDE_ACTUS_MS) return hit.r;
  try {
    const brut = await json(d.lire ?? lireParDefaut, `${HOTE}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=${ACTUS_MAX + 4}&lang=fr-FR&region=FR`) as { news?: unknown[] };
    const r: ActuValeur[] = [];
    for (const x of Array.isArray(brut?.news) ? brut.news : []) {
      const o = x as Record<string, unknown>;
      const titre = propre(o?.title, 200);
      const lien = typeof o?.link === "string" && o.link.length <= 600 ? o.link : "";
      let sur = false;
      try { sur = new URL(lien).protocol === "https:"; } catch { sur = false; }
      if (!titre || !sur) continue;
      const t = nombre(o.providerPublishTime);
      r.push({ titre, source: propre(o.publisher, 40), quand: t !== undefined ? new Date(t * 1000).toISOString() : null, lien });
      if (r.length >= ACTUS_MAX) break;
    }
    if (actus.size > 200) actus.clear();
    actus.set(q, { t: now, r });
    return r;
  } catch {
    return { erreur: "actualités indisponibles" };
  }
}

/** La liste de favoris à garder : des textes courts, sans doublon (à la normalisation près), 8 au plus. */
export function favorisValides(v: unknown): string[] | undefined {
  if (!Array.isArray(v) || v.length > FAVORIS_MAX) return undefined;
  const garde: string[] = [];
  const vus = new Set<string>();
  for (const x of v) {
    if (typeof x !== "string") return undefined;
    const s = x.trim();
    if (!s || s.length > RECHERCHE_MAX || /[\u0000-\u001f\u007f<>,]/.test(s)) return undefined;
    const cle = normaliser(s) || s;
    if (vus.has(cle)) continue;
    vus.add(cle);
    garde.push(s);
  }
  return garde;
}
