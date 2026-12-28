/**
 * La valeur d'un fonds par son code ISIN (24 décembre 2026) : les fonds non cotés que Yahoo Finance n'a pas (fonds
 * d'investissement vendus par une banque ou un assureur, dont la valeur ne paraît que tous les mois ou trimestres).
 * Sans clé : deux pages publiques de Boursorama, la recherche (nom, valeur, lien) puis la page du fonds (la date).
 *
 *   fondsDe("FR…") → { isin, nom, devise, cours, date (ms, minuit UTC du jour de la valeur) }, ou undefined
 *
 * Lu une fois par jour au plus ; si le site ne répond pas, la dernière valeur connue reste, avec sa date, même après un
 * redémarrage (`ouvrirFonds` : un petit fichier, ces valeurs publiques et rien d'autre). Seul le code part. Une page qui ne porte pas ce code, sa valeur et sa date n'est pas crue : rien n'est deviné.
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { lireSur } from "../site/lecture/fetch-sur.js";
import { DELAI_LECTURE_MS, type Lire } from "./lecture.js";

export const GARDE_FONDS_MS = 24 * 3_600_000;
/** Après un échec ou un code inconnu, on ne redemande pas avant dix minutes ; une seule tant qu'aucune valeur n'est connue. */
export const REESSAI_FONDS_MS = 10 * 60_000;
export const REESSAI_VIDE_MS = 60_000;
const SITE = "https://www.boursorama.com";

export interface Fonds { isin: string; nom: string; devise: string; cours: number; date: number }

const cache = new Map<string, { jusqua: number; fonds: Fonds | undefined }>();
/** Une seule lecture à la fois par code : la liste, la courbe et le portefeuille le demandent ensemble. */
const enCours = new Map<string, Promise<Fonds | undefined>>();
export function viderCacheFonds(): void {
  enCours.clear();
  cache.clear();
}

let fichier: string | undefined;
/** Au démarrage : relit les dernières valeurs connues. Elles sont redemandées au premier besoin, et ne servent qu'en panne. */
export function ouvrirFonds(chemin: string | undefined): void {
  fichier = chemin;
  if (!chemin) return;
  let lu: unknown;
  try {
    lu = JSON.parse(readFileSync(chemin, "utf8"));
  } catch {
    return; // absent ou abîmé : on repart de rien
  }
  for (const x of Array.isArray(lu) ? lu.slice(0, 100) as Array<Partial<Fonds> | null> : []) {
    const isin = isinDe(x?.isin);
    if (!x || !isin || typeof x.nom !== "string" || !x.nom || typeof x.devise !== "string") continue;
    if (!Number.isFinite(x.cours) || !(x.cours! > 0) || !Number.isFinite(x.date) || !(x.date! > 0)) continue;
    cache.set(isin, { jusqua: 0, fonds: { isin, nom: x.nom.slice(0, 60), devise: x.devise.slice(0, 8), cours: x.cours!, date: x.date! } });
  }
}
function garderFonds(): void {
  if (!fichier) return;
  try {
    writeFileSync(`${fichier}.nouveau`, JSON.stringify([...cache.values()].flatMap((x) => (x.fonds ? [x.fonds] : []))), { mode: 0o600 });
    renameSync(`${fichier}.nouveau`, fichier);
  } catch (e) {
    console.warn(`[bourse] la valeur d'un fonds n'a pas pu être gardée : ${(e as Error).message}`);
  }
}

/** Le code ISIN écrit (espaces et minuscules admis), si sa clé de contrôle est juste ; undefined sinon. */
export function isinDe(entree: unknown): string | undefined {
  const s = typeof entree === "string" ? entree.replace(/\s+/g, "").toUpperCase() : "";
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(s)) return undefined;
  const chiffres = [...s].map((c) => parseInt(c, 36).toString()).join("");
  let somme = 0;
  for (let i = 0; i < chiffres.length; i++) {
    const n = Number(chiffres[chiffres.length - 1 - i]) * (i % 2 ? 2 : 1);
    somme += n > 9 ? n - 9 : n;
  }
  return somme % 10 === 0 ? s : undefined;
}

/** Le code d'un fonds déjà lu, par son nom : les écrans redemandent parfois une valeur par le nom qu'ils affichent. */
export function isinDuNom(nom: string): string | undefined {
  for (const [isin, x] of cache) if (x.fonds && x.fonds.nom === nom) return isin;
  return undefined;
}

const texte = (html: string): string => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();

/** Ce que dit la recherche : un seul fonds, son nom, sa valeur ; undefined si l'un manque. */
export function lireRecherche(html: string): { page: string; nom: string; cours: number; devise: string } | undefined {
  const pages = new Set([...html.matchAll(/href="(\/bourse\/opcvm\/cours\/[A-Za-z0-9]{4,20}\/)"/g)].map((m) => m[1]));
  if (pages.size !== 1) return undefined;
  const [page] = pages;
  const bloc = html.slice(html.indexOf(page), html.indexOf(page) + 3000);
  const nom = texte(/class="search__item-title[^"]*"[^>]*>([^<]{1,200})</.exec(bloc)?.[1] ?? "").slice(0, 60);
  const prix = /^([\d ]{1,15}(?:,\d{1,6})?) (€|\$US|\$|£|CHF)$/.exec(texte(/class="last"[^>]*>([^<]{1,40})</.exec(bloc)?.[1] ?? ""));
  const cours = prix ? Number(prix[1].replace(/ /g, "").replace(",", ".")) : NaN;
  if (!nom || !(cours > 0)) return undefined;
  return { page, nom, cours, devise: ({ "€": "EUR", "$US": "USD", "$": "USD", "£": "GBP" } as Record<string, string>)[prix![2]] ?? prix![2] };
}

/** La date de la valeur (« dernier cours connu au 30/06/2026 »), si la page est bien celle de ce code. */
export function lireDate(html: string, isin: string): number | undefined {
  if (!texte(/class="c-faceplate__isin"[^>]*>([^<]{1,200})</.exec(html)?.[1] ?? "").startsWith(isin)) return undefined;
  const m = /dernier\s+cours\s+connu\s+au\s+(\d{2})\/(\d{2})\/(\d{4})/.exec(html);
  if (!m) return undefined;
  const t = Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return new Date(t).getUTCDate() === Number(m[1]) ? t : undefined;
}

const lireParDefaut: Lire = (url) => lireSur(url, { genre: "html", delaiMs: DELAI_LECTURE_MS });

/** Le fonds de ce code ; undefined s'il est inconnu ou si rien n'a pu être lu. Ne lève jamais. */
export async function fondsDe(isin: string, d: { lire?: Lire; maintenant?: () => number } = {}): Promise<Fonds | undefined> {
  const now = (d.maintenant ?? Date.now)();
  const hit = cache.get(isin);
  if (hit && now < hit.jusqua) return hit.fonds;
  const deja = enCours.get(isin);
  if (deja) return deja;
  const lecture = lireFonds(isin, now, d.lire ?? lireParDefaut, hit?.fonds).finally(() => { if (enCours.get(isin) === lecture) enCours.delete(isin); });
  enCours.set(isin, lecture);
  return lecture;
}

async function lireFonds(isin: string, now: number, lire: Lire, connu: Fonds | undefined): Promise<Fonds | undefined> {
  const page = async (chemin: string): Promise<string> => {
    const r = await lire(SITE + chemin);
    if (!r.ok) throw new Error(r.raison);
    return r.corps.toString("utf8");
  };
  let fonds: Fonds | undefined;
  try {
    const t = lireRecherche(await page(`/recherche/ajax?query=${isin}`));
    const date = t ? lireDate(await page(t.page), isin) : undefined;
    if (t && date !== undefined && date <= now) fonds = { isin, nom: t.nom, devise: t.devise, cours: t.cours, date };
    else console.warn("[bourse] la page d'un fonds a répondu, mais sans valeur ou sans date lisible");
  } catch (e) {
    console.warn(`[bourse] la valeur d'un fonds n'a pas pu être lue : ${(e as Error).message}`);
  }
  if (cache.size > 100) cache.clear();
  cache.set(isin, { jusqua: now + (fonds ? GARDE_FONDS_MS : connu ? REESSAI_FONDS_MS : REESSAI_VIDE_MS), fonds: fonds ?? connu });
  if (fonds) garderFonds();
  return fonds ?? connu;
}
