/**
 * Lire le texte d'un article, mais seulement celui d'une adresse qu'une source d'Igor vient de rendre
 * (`actualites`, la recherche) : jamais une adresse que la personne ou le modèle invente ou colle.
 *
 *  - la liste des adresses permises vit en mémoire, 2 heures, 500 au plus (un redémarrage la vide) ;
 *  - la lecture passe par `lireSur` (site/lecture/fetch-sur.ts) : https, port 443, hôtes publics seulement,
 *    redirections revérifiées, 2 Mo, 8 s ;
 *  - le texte est celui du mode lecture du mur (site/lecture/extraire.ts), sans balise, script ni style ;
 *    6 000 caractères au plus.
 */
import { lireSur, type Resultat } from "../site/lecture/fetch-sur.js";
import { extraire } from "../site/lecture/extraire.js";

export const ARTICLE_MAX = 6000;
export const DELAI_LECTURE_MS = 8000;
const DUREE_PERMISE_MS = 2 * 3_600_000;
const PERMISES_MAX = 500;

/** Lire une adresse : celle de `lireSur`, ou un double d'essai. */
export type Lire = (url: string) => Promise<Resultat>;

const permises = new Map<string, number>();

/** L'adresse sans fragment, en https seulement ; undefined sinon. */
function cle(brut: string): string | undefined {
  if (typeof brut !== "string" || brut.length > 2000) return undefined;
  try {
    const u = new URL(brut);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    u.hash = "";
    return u.toString();
  } catch {
    return undefined;
  }
}

/** Une source vient de rendre cette adresse : elle peut être lue. */
export function autoriser(url: string, maintenant: number = Date.now()): void {
  const k = cle(url);
  if (!k) return;
  if (permises.size >= PERMISES_MAX) {
    for (const [a, fin] of permises) if (fin <= maintenant) permises.delete(a);
    while (permises.size >= PERMISES_MAX) permises.delete(permises.keys().next().value as string);
  }
  permises.delete(k);
  permises.set(k, maintenant + DUREE_PERMISE_MS);
}

export function estAutorisee(url: string, maintenant: number = Date.now()): boolean {
  const k = cle(url);
  const fin = k ? permises.get(k) : undefined;
  return fin !== undefined && fin > maintenant;
}

export function viderAutorisations(): void {
  permises.clear();
}

const lireParDefaut: Lire = (url) => lireSur(url, { genre: "html", delaiMs: DELAI_LECTURE_MS });

export type Article = { ok: true; url: string; titre: string; texte: string; tronque: boolean } | { ok: false; erreur: string };

export async function lireArticle(url: string, d: { lire?: Lire; max?: number; maintenant?: () => number } = {}): Promise<Article> {
  const k = cle(url);
  if (!k || !estAutorisee(k, (d.maintenant ?? Date.now)())) {
    return { ok: false, erreur: "This address was not returned by a news or search source in this session, so it cannot be read. Search first, then read one of the returned links." };
  }
  const r = await (d.lire ?? lireParDefaut)(k);
  if (!r.ok) return { ok: false, erreur: `The page could not be read (${r.raison}). Use the excerpt you already have.` };
  let page;
  try {
    page = extraire(r.corps.toString("utf8"), r.url);
  } catch {
    return { ok: false, erreur: "The page could not be read." };
  }
  const max = Math.min(d.max ?? ARTICLE_MAX, ARTICLE_MAX);
  const texte = page.texte.trim();
  if (texte.length < 40) return { ok: false, erreur: "The page holds no readable text (paywall, video or script-only page). Use the excerpt you already have." };
  return { ok: true, url: r.url, titre: page.titre, texte: texte.slice(0, max), tronque: texte.length > max };
}
