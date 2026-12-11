/**
 * Le catalogue des types d'activité de la montre, partagé avec l'application : `public/site/activites.json`
 * est le même fichier, octet pour octet, que la ressource `activites.json` du contrat Kotlin
 * (igor-android, `connect-contrat`) ; l'essai croisé du téléphone le vérifie. Les pages Sport et Santé
 * le lisent à `/site/activites.json` ; le serveur le lit ici (outil `lire_activites`, résumés).
 *
 *  - `types` : une clé stable, un nom français, un pictogramme (dessiné pour Igor), le mot du contrat
 *    (`SPORTS`) et un groupe (`sport`, ou `sante` pour l'aperçu santé, qui n'est pas un sport) ;
 *  - `fit` : les règles du profil FIT (sport, sous-sport, un mot du nom du profil), la première qui
 *    convient l'emporte ; aucune : le repli (« Activité ») ;
 *  - `detections` : les activités que la montre détecte seule (Move IQ, `activity_type` FIT).
 *
 * Une clé inconnue n'est jamais une erreur : elle se lit comme le repli. Si le fichier manque, un
 * catalogue réduit au repli.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CLE_ACTIVITE, SPORTS, type Sport } from "./montre-contrat.js";

export { CLE_ACTIVITE };

export interface TypeActivite { cle: string; nom: string; picto: string; sport: string; groupe: string }
interface Regle { sport: number | null; sousSport: number | null; profil: string | null; type: string }
export interface CatalogueActivites {
  version: number;
  repli: string;
  types: TypeActivite[];
  fit: Regle[];
  detections: Record<string, string>;
  pictos: Record<string, string>;
}


const REDUIT: CatalogueActivites = {
  version: 1, repli: "autre",
  types: [{ cle: "autre", nom: "Activité", picto: "activite", sport: "autre", groupe: "sport" }],
  fit: [], detections: {}, pictos: { activite: "M3 12h4l2-5 4 10 2-5h6" },
};

/** Le fichier servi aux pages, lu une fois (src/site ou dist/site : deux dossiers plus haut, `public/site`). */
export const CHEMIN_CATALOGUE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "public", "site", "activites.json");

function charger(): CatalogueActivites {
  try {
    const c = JSON.parse(readFileSync(CHEMIN_CATALOGUE, "utf8")) as CatalogueActivites;
    if (!Array.isArray(c.types) || !Array.isArray(c.fit) || typeof c.repli !== "string") return REDUIT;
    return c;
  } catch {
    return REDUIT;
  }
}

export const catalogue: CatalogueActivites = charger();
const parCle = new Map(catalogue.types.map((t) => [t.cle, t]));

/** Le type de repli (« Activité »). */
export const repli: TypeActivite = parCle.get(catalogue.repli) ?? REDUIT.types[0];

/** Le type d'une clé ; inconnue ou absente : le repli. */
export function typeActivite(cle: string | null | undefined): TypeActivite {
  return (cle != null && parCle.get(cle)) || repli;
}

/** Le type d'une séance d'après son profil FIT ; `profil` (le nom affiché par la montre) ne sert qu'à départager. */
export function deFit(sport: number | null | undefined, sousSport: number | null | undefined, profil?: string | null): string {
  const nom = profil?.toLowerCase();
  const r = catalogue.fit.find((x) =>
    (x.sport == null || x.sport === sport) && (x.sousSport == null || x.sousSport === sousSport) &&
    (x.profil == null || (nom != null && nom.includes(x.profil))));
  return r && parCle.has(r.type) ? r.type : repli.cle;
}

/** Le type d'une activité détectée par la montre (`activity_type` FIT), ou null si on ne la montre pas. */
export function deDetection(activityType: number | null | undefined): string | null {
  const t = activityType == null ? undefined : catalogue.detections[String(activityType)];
  return t && parCle.has(t) ? t : null;
}

/** Le mot du contrat (`SPORTS`) d'un type. */
export function sportDe(cle: string | null | undefined): Sport {
  const s = typeActivite(cle).sport;
  return (SPORTS as readonly string[]).includes(s) ? (s as Sport) : "autre";
}

/** Le type d'une séance d'avant le catalogue (sans `activite`) : celui de son mot du contrat. */
const DU_SPORT: Record<Sport, string> = {
  course: "course", trail: "trail", marche: "marche", randonnee: "randonnee", velo: "velo", vtt: "vtt",
  natation: "natation", salle: "musculation", autre: "autre",
};

/**
 * Le type à montrer pour une séance : celui qu'elle porte (même une clé que ce site ne connaît pas encore :
 * elle s'affichera comme le repli), sinon ses codes FIT bruts, sinon son mot du contrat.
 */
export function activiteDe(s: { activite?: string | null; sport: string; sportFit?: number | null; sousSportFit?: number | null; nomProfil?: string | null }): string {
  if (s.activite && CLE_ACTIVITE.test(s.activite)) return s.activite;
  if (s.sportFit != null) return deFit(s.sportFit, s.sousSportFit ?? null, s.nomProfil ?? null);
  return DU_SPORT[s.sport as Sport] ?? repli.cle;
}

/** Les clés du groupe « santé » (l'aperçu santé) : ni séance de sport, ni record, ni charge. */
export const CLES_SANTE: readonly string[] = catalogue.types.filter((t) => t.groupe === "sante").map((t) => t.cle);
export const estSante = (cle: string | null | undefined): boolean => cle != null && CLES_SANTE.includes(cle);
