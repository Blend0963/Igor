/**
 * Le nom et la catégorie d'une séance (demande 9 du 10 décembre 2026) : la personne renomme une séance
 * (« Bords du lac ») et la range dans une catégorie, depuis le téléphone ou la page Sport du site. Le
 * site les garde à côté de la séance (table `etiquettes` du carnet, montre-carnet.ts) ; la séance reçue
 * de la montre n'est jamais réécrite.
 *
 *  - les catégories : une liste courte et fixe ; sans choix, celle que donne le sport de la montre ;
 *  - le nom : invisibles, contrôles et marques de sens retirés (HIDDEN, comme les textes du guidage),
 *    espaces resserrées, 60 caractères au plus (coupé, jamais au milieu d'un émoji) ; vide = aucun nom
 *    (le titre redevient celui du sport).
 *
 * Rien ici n'écrit ni ne journalise.
 */
import { z } from "zod";
import { HIDDEN } from "./phone-actions.js";

export const CATEGORIES = ["course", "velo", "randonnee", "marche", "natation", "musculation", "autre"] as const;
export type Categorie = (typeof CATEGORIES)[number];
/** Le plus long nom gardé (en caractères). */
export const NOM_MAX = 60;

/** La catégorie par défaut d'une séance, d'après le sport de la montre. */
export function categorieDuSport(sport: string): Categorie {
  switch (sport) {
    case "course": case "trail": return "course";
    case "velo": case "vtt": return "velo";
    case "randonnee": return "randonnee";
    case "marche": return "marche";
    case "natation": return "natation";
    case "salle": return "musculation";
    default: return "autre";
  }
}

/** Le nom nettoyé, ou null s'il n'en reste rien. */
export function nettoyerNom(v: string): string | null {
  const net = v.replace(/[\r\n\t]/g, " ").replace(HIDDEN, "").replace(/\s+/g, " ").trim();
  if (!net) return null;
  return [...net].slice(0, NOM_MAX).join("").trim() || null;
}

/** Un changement : chaque champ facultatif ; `null` rend la valeur par défaut. Au moins un champ. */
const etiquetteSchema = z.object({
  nom: z.string().max(400).nullable().optional(),
  categorie: z.enum(CATEGORIES).nullable().optional(),
}).strict().refine((e) => e.nom !== undefined || e.categorie !== undefined);

export interface ChangementEtiquette { nom?: string | null; categorie?: Categorie | null }

export function lireEtiquette(corps: unknown): ChangementEtiquette | undefined {
  const r = etiquetteSchema.safeParse(corps);
  if (!r.success) return undefined;
  const out: ChangementEtiquette = {};
  if (r.data.nom !== undefined) out.nom = r.data.nom === null ? null : nettoyerNom(r.data.nom);
  if (r.data.categorie !== undefined) out.categorie = r.data.categorie;
  return out;
}
