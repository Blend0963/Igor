/** Le meilleur résultat d'une recherche, tous genres confondus (croquis 240) : celui dont le nom répond le mieux aux mots tapés. */
import type { ElementMusique, ResultatsRecherche } from "./ma.js";

/** Des mots comparables : sans accent, sans ponctuation, en minuscules. */
export const mots = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, " et ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function note(q: string, e: ElementMusique): number {
  const nom = mots(e.nom);
  if (!nom) return 0;
  if (nom === q) return 4;
  if (`${nom} `.startsWith(`${q} `)) return 3;
  // « nationale 12 camille untel » : le titre et l'artiste.
  if (e.artiste && ` ${q} `.includes(` ${nom} `) && q.replace(nom, " ").split(" ").every((m) => mots(e.artiste!).includes(m))) return 3;
  return q.split(" ").every((m) => ` ${nom}`.includes(` ${m}`)) ? 2 : 0;
}

export function premierDe(recherche: string, r: ResultatsRecherche): ElementMusique | undefined {
  const q = mots(recherche);
  let mieux: ElementMusique | undefined, haut = 0;
  // À note égale, l'ordre des genres puis celui de Music Assistant ; au-delà de trois, un homonyme obscur.
  if (q) for (const liste of [r.artistes, r.titres, r.albums, r.playlists, r.podcasts, r.radios]) for (const e of liste.slice(0, 3)) {
    const n = note(q, e);
    if (n > haut) { haut = n; mieux = e; }
  }
  if (mieux) return mieux;
  // Une faute de frappe : le service a compris quand même. L'artiste si le premier titre est de lui.
  const [a, t] = [r.artistes[0], r.titres[0]];
  return a && (!t || mots(t.artiste ?? "").includes(mots(a.nom))) ? a : t ?? r.albums[0] ?? r.playlists[0] ?? r.podcasts[0] ?? r.radios[0];
}
