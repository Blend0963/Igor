/**
 * L'actualité financière de la Bourse (croquis 246, 1er janvier 2027) : les titres des marchés et ceux d'une valeur.
 * Yahoo n'a aucune nouvelle pour les actions de Paris ni pour le bitcoin ; les pages publiques de Boursorama (Reuters,
 * AFP, Zonebourse) en ont. Ce sont des pages web, pas une API : si leur forme change, la liste est vide, jamais fausse.
 *
 *   nouvellesMarches()        → la page « marchés », du plus récent (20 au plus)
 *   nouvellesValeur("AIR.PA") → la page de l'action, sinon Yahoo, sinon les titres des marchés qui parlent d'elle
 *
 * `quand` : l'instant (ISO), quand la page donne l'heure ; sinon `jour` (AAAA-MM-JJ), jamais une heure inventée.
 * Gardé 10 minutes ; une panne rend la dernière liste connue (6 heures au plus). Les liens rendus deviennent lisibles
 * (`autoriser`, sources/lecture.ts). Rien d'autre qu'un symbole ne part.
 */
import { lireSur } from "../site/lecture/fetch-sur.js";
import { chercherSymbole, symboleDe, type DepsBourse } from "./bourse.js";
import { actusValeur, type ActuValeur } from "./bourse-recherche.js";
import { autoriser, DELAI_LECTURE_MS, type Lire } from "./lecture.js";

export const NOUVELLES_MAX = 20;
/** Une valeur : assez pour couvrir un mois. */
export const NOUVELLES_VALEUR_MAX = 40;
const GARDE_MS = 10 * 60_000;
const SECOURS_MS = 6 * 3_600_000;
const REESSAI_MS = 60_000;
const SITE = "https://www.boursorama.com";
export const ARTICLE_BOURSORAMA = /^https:\/\/www\.boursorama\.com\/bourse\/actualites\/[a-z0-9-]{1,250}-[0-9a-f]{32}$/;

export interface Nouvelle extends ActuValeur { jour?: string; extrait?: string }
export interface DepsActus { lirePage?: Lire; yahoo?: DepsBourse; maintenant?: () => number }

const ENTITES: Readonly<Record<string, string>> = { amp: "&", quot: '"', apos: "'", nbsp: " ", lt: "<", gt: ">", eacute: "é", egrave: "è", agrave: "à", ecirc: "ê", ccedil: "ç", laquo: "«", raquo: "»", rsquo: "’", hellip: "…", euro: "€" };
/** Le texte d'un morceau de page : sans balise, entités lues, sans signe de contrôle ni chevron. */
export function texteDe(html: string, max: number): string {
  return html.replace(/<[^>]*>/g, " ")
    .replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z]{2,8}));/gi, (m, d, x, n) => {
      const c = d ? Number(d) : x ? parseInt(x, 16) : undefined;
      if (c !== undefined) return c > 0 && c < 0x110000 && !(c >= 0xd800 && c < 0xe000) ? String.fromCodePoint(c) : " ";
      return ENTITES[String(n).toLowerCase()] ?? m;
    })
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const aParis = (t: number) => {
  const p = Object.fromEntries(PARIS.formatToParts(t).map((x) => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, mur: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) };
};
export const jourParis = (t: number): string => aParis(t).jour;
/** L'instant d'une heure lue à l'horloge de Paris ; undefined si la date n'existe pas. */
export function instantParis(jour: string, h: number, min: number): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour);
  if (!m || h > 23 || min > 59) return undefined;
  const mur = Date.UTC(+m[1], +m[2] - 1, +m[3], h, min);
  if (new Date(mur).toISOString().slice(0, 10) !== jour) return undefined;
  let t = mur;
  for (let i = 0; i < 2; i++) t += mur - aParis(t).mur;
  return t;
}

const MOIS = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"];
const JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
/** « 11:20 », « jeu. » ou « 31 déc. 2026 », comme l'écrit la liste des marchés. */
export function dateDeListe(brut: string, now: number): { quand: string | null; jour?: string } {
  const s = brut.trim().toLowerCase();
  const auj = jourParis(now);
  const h = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (h) {
    const t = instantParis(auj, +h[1], +h[2]);
    // Une heure pas encore passée : la page date de la veille, l'heure ne dit plus son jour.
    return t !== undefined && t <= now + 5 * 60_000 ? { quand: new Date(t).toISOString(), jour: auj } : { quand: null };
  }
  const j = JOURS.indexOf(s.replace(/\.$/, ""));
  if (j >= 0) {
    const midi = Date.parse(`${auj}T12:00:00Z`);
    for (let i = 1; i <= 7; i++) {
      const d = new Date(midi - i * 86_400_000);
      if (d.getUTCDay() === j) return { quand: null, jour: d.toISOString().slice(0, 10) };
    }
  }
  const d = /^(\d{1,2}) ([a-zéû]+)\.? (\d{4})$/.exec(s);
  const mois = d ? MOIS.findIndex((m) => d[2].startsWith(m)) : -1;
  if (d && mois >= 0) return { quand: null, jour: `${d[3]}-${String(mois + 1).padStart(2, "0")}-${d[1].padStart(2, "0")}` };
  return { quand: null };
}

/** Le premier article d'un bloc : son adresse entière et son titre. */
function titreDe(bloc: string): { lien: string; titre: string } | undefined {
  const a = /<a\s[^>]*href="(\/bourse\/actualites\/[a-z0-9-]{1,250}-[0-9a-f]{32})"[^>]*>([\s\S]{1,800}?)<\/a>/.exec(bloc);
  if (!a) return undefined;
  const titre = texteDe(a[2], 200);
  return titre ? { lien: SITE + a[1], titre } : undefined;
}
const sourceDe = (bloc: string): string => texteDe((/<strong class="c-source__name[^"]*"[^>]*>([\s\S]{1,400}?)<\/strong>/.exec(bloc)?.[1] ?? "").replace(/<span[\s\S]*?<\/span>/g, " "), 40);
const blocs = (html: string, classe: string): string[] => html.split(`<li class="${classe}`).slice(1, 101).map((b) => b.slice(0, Math.max(0, b.indexOf("</li>"))));

function sansDouble(l: Nouvelle[], max: number): Nouvelle[] {
  const vus = new Set<string>();
  return l.filter((n) => {
    const t = n.titre.toLowerCase();
    if (vus.has(n.lien) || vus.has(t)) return false;
    vus.add(n.lien); vus.add(t);
    return true;
  }).slice(0, max);
}

export function lireMarches(html: string, now: number): Nouvelle[] {
  return sansDouble(blocs(html, "c-list-news__line").flatMap((b) => {
    const t = titreDe(b);
    if (!t) return [];
    return [{ ...t, source: sourceDe(b), ...dateDeListe(texteDe(/c-list-news__date[^>]*>([^<]{0,40})</.exec(b)?.[1] ?? "", 40), now) }];
  }), 80);
}

export function lireValeur(html: string, now: number): Nouvelle[] {
  return sansDouble(blocs(html, "c-list-details-news__line").flatMap((b) => {
    const t = titreDe(b);
    if (!t) return [];
    const [d, h] = [...b.matchAll(/c-source__time">([^<]{1,20})</g)].map((m) => m[1].trim());
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d ?? ""), hm = /^(\d{1,2}):(\d{2})$/.exec(h ?? "");
    const jour = m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
    const i = jour && hm ? instantParis(jour, +hm[1], +hm[2]) : undefined;
    if (i !== undefined && i > now + 3_600_000) return [];
    const extrait = texteDe((/c-list-details-news__content"[^>]*>([\s\S]{1,3000}?)<\/p>/.exec(b)?.[1] ?? "").replace(/<a\b[\s\S]*?<\/a>/g, " "), 400);
    return [{ ...t, source: sourceDe(b), quand: i !== undefined ? new Date(i).toISOString() : null, ...(jour ? { jour } : {}), ...(extrait ? { extrait } : {}) }];
  }), NOUVELLES_VALEUR_MAX);
}

/** Le code de la page d'actualités d'une action chez Boursorama ; undefined : pas une action de ces places. */
export function codeBoursorama(symbole: string): string | undefined {
  if (/^[A-Z]{1,5}$/.test(symbole)) return symbole;
  const m = /^([A-Z0-9]{1,8})\.(PA|DE|AS)$/.exec(symbole);
  return m ? { PA: "1rP", DE: "1z", AS: "1rA" }[m[2] as "PA" | "DE" | "AS"] + m[1] : undefined;
}

/** Les mots qui disent qu'un titre des marchés parle de cette valeur, quand aucune page ne lui est consacrée. */
const PARLE_DE: Readonly<Record<string, RegExp>> = {
  "BTC-EUR": /bitcoin|cryptomonnaie|crypto-monnaie/i, "BTC-USD": /bitcoin|cryptomonnaie|crypto-monnaie/i, "ETH-EUR": /ethereum|cryptomonnaie|crypto-monnaie/i, "ETH-USD": /ethereum|cryptomonnaie|crypto-monnaie/i,
  "BZ=F": /p[ée]trole|brent|\bopep\b/i, "CL=F": /p[ée]trole|\bwti\b|\bopep\b/i, "NG=F": /\bgaz\b/i, "GC=F": /\bl'or\b|\bonce d'or\b|m[ée]taux pr[ée]cieux/i, "SI=F": /m[ée]taux pr[ée]cieux|\bl'argent m[ée]tal\b/i, "HG=F": /\bcuivre\b/i,
  "EURUSD=X": /eur\/usd|euro.{0,40}dollar|dollar.{0,40}euro/i, "URTH": /bourses mondiales|wall street/i, "^STOXX50E": /bourses europ[ée]ennes|l'europe/i, "^FCHI": /cac 40|bourse de paris/i, "^SBF120": /cac 40|bourse de paris|sbf 120/i,
  "^GSPC": /wall street|s&p/i, "^IXIC": /wall street|nasdaq/i, "^DJI": /wall street|dow jones/i,
};
const PAGES: Readonly<Record<string, string>> = { "BTC-EUR": "devises", "BTC-USD": "devises", "ETH-EUR": "devises", "ETH-USD": "devises", "EURUSD=X": "devises", "BZ=F": "matieres-premieres", "CL=F": "matieres-premieres", "NG=F": "matieres-premieres", "GC=F": "matieres-premieres", "SI=F": "matieres-premieres", "HG=F": "matieres-premieres" };

const pages = new Map<string, { t: number; essai: number; l: Nouvelle[] }>();
const enCours = new Map<string, Promise<Nouvelle[]>>();
/** Les pages qui viennent d'échouer : pas relues avant une minute, même sans liste connue. */
const echecs = new Map<string, number>();
export function viderCacheActus(): void {
  pages.clear();
  enCours.clear();
  echecs.clear();
}
const lireParDefaut: Lire = (url) => lireSur(url, { genre: "html", delaiMs: DELAI_LECTURE_MS });

/** Une page, lue une seule fois à la fois. Lève quand elle n'a pas pu l'être et qu'aucune liste récente n'est connue. */
async function page(chemin: string, lit: (html: string, now: number) => Nouvelle[], d: DepsActus): Promise<Nouvelle[]> {
  const now = (d.maintenant ?? Date.now)();
  const hit = pages.get(chemin);
  if (hit && (now - hit.t < GARDE_MS || now - hit.essai < REESSAI_MS)) return hit.l;
  const deja = enCours.get(chemin);
  if (deja) return deja;
  const rate = echecs.get(chemin);
  if (rate !== undefined && now - rate < REESSAI_MS) throw new Error("page illisible il y a un instant");
  const lecture = (async () => {
    try {
      const r = await (d.lirePage ?? lireParDefaut)(SITE + chemin);
      if (!r.ok) throw new Error(r.raison);
      // Un code inconnu est renvoyé vers la page générale : ses titres ne sont pas ceux de la valeur.
      const l = new URL(r.url).pathname === chemin ? lit(r.corps.toString("utf8"), now) : [];
      if (pages.size > 100) pages.clear();
      echecs.delete(chemin);
      pages.set(chemin, { t: now, essai: now, l });
      return l;
    } catch (e) {
      console.warn(`[bourse] des actualités n'ont pas pu être lues : ${(e as Error).message}`);
      if (hit && now - hit.t < SECOURS_MS) {
        hit.essai = now;
        return hit.l;
      }
      if (echecs.size > 100) echecs.clear();
      echecs.set(chemin, now);
      throw e;
    }
  })().finally(() => { enCours.delete(chemin); });
  enCours.set(chemin, lecture);
  return lecture;
}

/** Les premières seulement peuvent être montrées ou lues : les liens des actualités et de la recherche gardent leur place. */
const LISIBLES_MAX = 15;
const rendre = (l: Nouvelle[], now: number): Nouvelle[] => {
  for (const n of l.slice(0, LISIBLES_MAX)) autoriser(n.lien, now);
  return l;
};

/** Les titres des marchés, du plus récent ; lève si la page n'a pas pu être lue. */
export async function nouvellesMarches(d: DepsActus = {}): Promise<Nouvelle[]> {
  return rendre((await page("/bourse/actualites/marches/", lireMarches, d)).slice(0, NOUVELLES_MAX), (d.maintenant ?? Date.now)());
}

/** Les nouvelles d'une valeur, du plus récent. Ne lève jamais. */
export async function nouvellesValeur(entree: string, d: DepsActus = {}): Promise<Nouvelle[] | { erreur: string }> {
  const now = (d.maintenant ?? Date.now)();
  const yahoo: DepsBourse = { ...(d.maintenant ? { maintenant: d.maintenant } : {}), ...d.yahoo };
  const symbole = symboleDe(entree)?.symbole ?? (await chercherSymbole(entree, yahoo).catch(() => undefined));
  const code = symbole ? codeBoursorama(symbole) : undefined;
  let panne = false;
  if (code) {
    const l = await page(`/cours/actualites/${code}/`, lireValeur, d).catch(() => { panne = true; return []; });
    if (l.length) return rendre(l, now);
  }
  const y = await actusValeur(symbole ?? entree, yahoo);
  if (Array.isArray(y) && y.length) return rendre(y, now);
  if (!Array.isArray(y)) panne = true;
  const mots = symbole ? PARLE_DE[symbole] : undefined;
  if (mots) {
    const listes = await Promise.all([...new Set([PAGES[symbole!] ?? "marches", "marches"])].map((p) => page(`/bourse/actualites/${p}/`, lireMarches, d).catch(() => { panne = true; return []; })));
    const l = sansDouble(listes.flat().filter((n) => mots.test(n.titre)), NOUVELLES_VALEUR_MAX);
    if (l.length) return rendre(l, now);
  }
  return panne ? { erreur: "actualités indisponibles" } : [];
}
