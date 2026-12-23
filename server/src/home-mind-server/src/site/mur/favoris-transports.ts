/**
 * Les transports favoris du téléphone (l'étoile de la fiche des passages d'Explorer), pour les « Prochains passages »
 * du mur (demande du 23 décembre 2026 : « mes favoris toujours au-dessus, le plus proche en premier »).
 *
 * Le téléphone du propriétaire envoie sa liste entière (POST /site/app/transports/favoris) au démarrage et à chaque
 * étoile touchée ; la dernière reçue remplace la précédente. Une seule liste : le mur est à la maison, pas à quelqu'un.
 * Ce sont des arrêts publics, jamais la position du téléphone. Le journal n'en dit que le nombre.
 */
export const FAVORIS_MAX = 12;

export interface FavoriTransport {
  arret: string;
  lat: number;
  lon: number;
  ligne: string;
  direction: string;
  mode?: string;
  couleur?: string;
  texte?: string;
  /** Le mode avec lequel la fiche a demandé les passages : igor-geo répond alors la même chose. */
  demande?: string;
}

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/ {2,}/g, " ").trim().slice(0, n) : "");
const borne = (x: unknown, max: number): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= max;
const couleur = (x: unknown): string | undefined => {
  const c = typeof x === "string" ? x.replace(/^#/, "") : "";
  return /^[0-9a-fA-F]{6}$/.test(c) ? `#${c}` : undefined;
};

/** Sans casse, sans accents, sans ponctuation : deux directions comparables (la même règle que le téléphone). */
export const norme = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** « Gare du Nord » et « Gare du Nord (quai 2) » : le même sens. */
export function memeSens(a: string, b: string): boolean {
  const x = norme(a), y = norme(b);
  return !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `));
}

/** Une liste relue champ par champ : les entrées douteuses sont écartées ; undefined si ce n'est pas une liste. */
export function lireFavoris(x: unknown): FavoriTransport[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const vus = new Set<string>(), l: FavoriTransport[] = [];
  for (const f of x.slice(0, 50)) {
    if (!objet(f) || !borne(f.lat, 90) || !borne(f.lon, 180)) continue;
    const ligne = texte(f.ligne, 20), direction = texte(f.direction, 80);
    if (!ligne || !direction) continue;
    const cle = [f.lat.toFixed(4), f.lon.toFixed(4), ligne.toUpperCase(), norme(direction)].join("|");
    if (vus.has(cle)) continue;
    vus.add(cle);
    const mode = texte(f.mode, 16), demande = typeof f.demande === "string" && /^[a-z_]{1,20}$/.test(f.demande) ? f.demande : undefined;
    const c = couleur(f.couleur), t = couleur(f.couleurTexte ?? f.texte);
    l.push({ arret: texte(f.arret, 80) || "Arrêt", lat: f.lat, lon: f.lon, ligne, direction, ...(mode ? { mode } : {}), ...(c ? { couleur: c } : {}), ...(c && t ? { texte: t } : {}), ...(demande ? { demande } : {}) });
    if (l.length === FAVORIS_MAX) break;
  }
  return l;
}

let recevoir: ((l: FavoriTransport[]) => void) | undefined;
/** Branche le mur (mur-branchement.ts) : sans lui, la route répond 404 et le téléphone n'insiste pas. */
export function brancherFavoris(f: ((l: FavoriTransport[]) => void) | undefined): void {
  recevoir = f;
}
/** La liste envoyée par le téléphone : `ok`, `illisible`, ou `absent` (pas de mur ici). */
export function recevoirFavoris(corps: unknown): "ok" | "illisible" | "absent" {
  if (!recevoir) return "absent";
  const l = lireFavoris(objet(corps) ? corps.favoris : undefined);
  if (!l) return "illisible";
  recevoir(l);
  return "ok";
}
