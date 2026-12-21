/**
 * Qui parle à l'oreille de la maison (conception « mémoire commune » du 21 décembre 2026, § 3 ; plan du lot, C6).
 * L'oreille MESURE (`locuteur: {score, modele: "resnet34", duree_ms?}` dans le corps signé de `/igor/ask`) ; le cœur
 * TRANCHE ici, avec des seuils réglables sans redéployer l'oreille :
 *  - téléphone (`phone: "tout"`) et autoradio (`vehicle`) : toujours le propriétaire ; un `locuteur` est ignoré ;
 *  - oreille, réglage `reconnaissance_voix` arrêté (défaut) : « appareil », comme avant (la note n'est qu'observée) ;
 *  - oreille, réglage en marche : score ≥ seuil haut (0,45) → propriétaire (« reconnu ») ; sinon invité, « incertain »
 *    au-dessus du seuil bas (0,35), « inconnu » en dessous ; absent, mal formé, autre modèle ou parole de moins
 *    d'une seconde → invité (on ferme en cas de doute). `ordresSansNom` seulement au-dessus de 0,50.
 */
export interface ReglagesLocuteur {
  actif: boolean;
  seuilHaut: number;
  seuilBas: number;
  seuilOrdres: number;
}

export const REGLAGES_LOCUTEUR_DEFAUT: ReglagesLocuteur = { actif: false, seuilHaut: 0.45, seuilBas: 0.35, seuilOrdres: 0.5 };
export const MODELE_LOCUTEUR = "resnet34";
export const DUREE_MIN_MS = 1000;

export type EtatLocuteur = "reconnu" | "incertain" | "inconnu";
export interface Verdict {
  qui: "proprietaire" | "invite" | "appareil";
  etat?: EtatLocuteur;
  score?: number;
  /** La voix passe le seuil strict des ordres sans le nom. */
  ordresSansNom?: true;
}

/** La mesure de l'oreille si elle est bien formée, sinon undefined. */
export function lireLocuteur(v: unknown): { score: number; duree_ms?: number } | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const l = v as Record<string, unknown>;
  if (typeof l.score !== "number" || !Number.isFinite(l.score) || l.score < -1 || l.score > 1) return undefined;
  if (l.modele !== MODELE_LOCUTEUR) return undefined;
  if (l.duree_ms !== undefined && (typeof l.duree_ms !== "number" || !Number.isFinite(l.duree_ms) || l.duree_ms < 0)) return undefined;
  return { score: l.score, ...(typeof l.duree_ms === "number" ? { duree_ms: l.duree_ms } : {}) };
}

export function quiParle(role: { oreille?: boolean; phone?: string; vehicle?: boolean }, locuteur: unknown, r: ReglagesLocuteur): Verdict {
  if (role.phone === "tout" || role.vehicle === true) return { qui: "proprietaire" };
  if (role.oreille !== true) return { qui: "appareil" };
  const lu = lireLocuteur(locuteur);
  const etat: EtatLocuteur = !lu || (lu.duree_ms !== undefined && lu.duree_ms < DUREE_MIN_MS) ? "inconnu" : lu.score >= r.seuilHaut ? "reconnu" : lu.score >= r.seuilBas ? "incertain" : "inconnu";
  const score = lu ? { score: lu.score } : {};
  if (!r.actif) return { qui: "appareil", ...(lu ? { etat } : {}), ...score };
  if (etat !== "reconnu") return { qui: "invite", etat, ...score };
  return { qui: "proprietaire", etat, ...score, ...(lu!.score >= r.seuilOrdres ? { ordresSansNom: true as const } : {}) };
}
