/**
 * Le carnet de la voiture, lu dans Home Assistant et rendu en JSON neutre
 * (`GET /site/app/voiture/carnet`, site/app-voiture.ts).
 *
 * Quelles entités lire : `voiture.json` le dit (site/voiture-relais.ts). Une référence est
 * `domaine.nom` (son état) ou `domaine.nom#attribut` (un de ses attributs). Tout ce qui ne se
 * lit pas (entité absente, « unknown », texte au lieu d'un nombre) vaut `null` : jamais une
 * erreur, jamais une valeur inventée. Aucun nom d'entité ne sort d'ici.
 *
 * Lecture des listes, tolérante :
 *  - pleins : une liste de `{ date, litres, eur | total }` (sans `#attribut` : l'attribut `pleins`) ;
 *  - mois : l'attribut `mois` de l'entité du coût du mois, une liste de `{ mois: "AAAA-MM", eur }` ;
 *  - dernier trajet : un objet `{ fin, distance_km, duree_min, litres, eur | cout }`, ou le dernier
 *    d'une liste (sans `#attribut` : l'attribut `trajets`, sinon les attributs de l'entité).
 * Les listes sont rendues du plus récent au plus ancien.
 */
import type { SiteState } from "./router.js";
import { VOITURE_GESTES, type VoitureGeste, type VoitureReglages, type VoitureVehicule } from "./app-voiture.js";

export const ECHEANCES_MAX = 12;
export const MOIS_MAX = 12;
export const PLEINS_MAX = 10;
/** « Bientôt » : il reste 1 000 km ou 30 jours au plus. */
export const BIENTOT_KM = 1000;
export const BIENTOT_JOURS = 30;

export type EtatEcheance = "ok" | "bientot" | "depasse";
export interface Echeance { nom: string; reste_km: number | null; reste_jours: number | null; etat: EtatEcheance }
export interface Plein { date: string | null; litres: number | null; eur: number | null }
export interface MoisCarburant { mois: string; eur: number | null }
export interface DernierTrajet { fin: number | null; distance_km: number | null; duree_min: number | null; litres: number | null; eur: number | null }
export interface Carnet {
  km: number | null;
  echeances: Echeance[];
  carburant: { mois_eur: number | null; mois: MoisCarburant[]; pleins: Plein[] };
  dernier_trajet: DernierTrajet | null;
  /** Les gestes réglés que le carnet propose (« reprendre » n'en est pas un : c'est la reprise d'un trajet). */
  gestes: VoitureGeste[];
  /** Le véhicule de voiture.json (nom, chiffres d'usine), tel quel ; null s'il n'est pas donné. */
  vehicule: VoitureVehicule | null;
  /** L'autoradio peut-il recaler le kilométrage (`recaler_km` réglé) ; jamais le nom de l'entité. */
  recalage: boolean;
  /** Le plein se saisit (voiture.json a « plein_script ») : la tuile « Plein fait » ouvre le pavé (croquis 147). */
  plein: boolean;
}

const LIMITE = 1e9;

/** Un nombre fini et vraisemblable, ou null. Un texte n'est un nombre que s'il n'est que cela. */
function nombre(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && /^\s*-?\d+([.,]\d+)?\s*$/.test(value) ? Number(value.replace(",", ".")) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= LIMITE ? n : null;
}

function objet(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

/** Une heure en millisecondes : un nombre (des secondes s'il est petit), ou une date ISO. */
function heure(value: unknown): number | null {
  const chiffres = typeof value === "string" && /^\s*\d+([.,]\d+)?\s*$/.test(value);
  if (typeof value === "string" && !chiffres) {
    const t = value.length <= 40 ? Date.parse(value) : NaN;
    return Number.isFinite(t) ? t : null;
  }
  const n = typeof value === "number" ? value : chiffres ? Number((value as string).replace(",", ".")) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 1e13) return null;
  return Math.round(n < 1e11 ? n * 1000 : n);
}

/** Ce qu'une référence désigne : l'état, ou l'attribut nommé après « # ». */
function lire(states: ReadonlyMap<string, SiteState>, ref: string | null | undefined, parDefaut?: string): unknown {
  if (!ref) return undefined;
  const [id, attribut] = ref.split("#");
  const state = states.get(id);
  if (!state) return undefined;
  if (attribut) return state.attributes?.[attribut];
  return parDefaut ? state.attributes?.[parDefaut] : state.state;
}

function etat(km: number | null, jours: number | null): EtatEcheance {
  if ((km !== null && km < 0) || (jours !== null && jours < 0)) return "depasse";
  if ((km !== null && km <= BIENTOT_KM) || (jours !== null && jours <= BIENTOT_JOURS)) return "bientot";
  return "ok";
}

function plein(value: unknown): Plein | undefined {
  const o = objet(value);
  if (!o) return undefined;
  const jour = typeof o.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(o.date) ? o.date.slice(0, 10) : null;
  return { date: jour, litres: nombre(o.litres), eur: nombre(o.eur) ?? nombre(o.total) };
}

function mois(value: unknown): MoisCarburant | undefined {
  const o = objet(value);
  return o && typeof o.mois === "string" && /^\d{4}-\d{2}$/.test(o.mois) ? { mois: o.mois, eur: nombre(o.eur) } : undefined;
}

function trajet(value: unknown): DernierTrajet | null {
  const o = objet(value);
  if (!o) return null;
  const t: DernierTrajet = {
    fin: heure(o.fin),
    distance_km: nombre(o.distance_km),
    duree_min: nombre(o.duree_min),
    litres: nombre(o.litres),
    eur: nombre(o.eur) ?? nombre(o.cout),
  };
  return Object.values(t).some((v) => v !== null) ? t : null;
}

/** Les pleins que la maison connaît (tous ceux qu'elle garde). */
export function pleinsConnus(states: SiteState[], r: VoitureReglages): Plein[] {
  const l = lire(new Map(states.map((s) => [s.entity_id, s])), r.carnet?.pleins, "pleins");
  return Array.isArray(l) ? l.flatMap((p) => plein(p) ?? []) : [];
}

/** Le prix du litre au dernier plein d'avant cette heure, sinon au plus ancien connu ; null : aucun prix plausible. */
export function prixDuLitre(pleins: Plein[], a: number): number | null {
  const l = pleins.flatMap((p) => {
    const prix = p.eur !== null && p.litres ? p.eur / p.litres : NaN;
    return p.date && prix >= 0.5 && prix <= 4 ? [{ date: p.date, prix }] : [];
  }).sort((x, y) => (x.date < y.date ? -1 : 1));
  const jour = new Date(a).toISOString().slice(0, 10);
  const p = l.filter((x) => x.date <= jour).pop() ?? l[0];
  return p ? Math.round(p.prix * 1000) / 1000 : null;
}

/** Les litres qu'il faudrait pour remplir : brûlés depuis le dernier plein, corrigés ; 0 juste après un plein ; null : inconnu ou invraisemblable. */
export function litresEstimes(states: SiteState[], r: VoitureReglages): number | null {
  const c = r.carnet;
  if (!c?.litres_depuis_plein) return null;
  const par = new Map(states.map((s) => [s.entity_id, s]));
  const brut = nombre(lire(par, c.litres_depuis_plein));
  const k = nombre(lire(par, c.correction_conso)) ?? 1;
  const l = brut === null ? NaN : brut * (k > 0.3 && k < 3 ? k : 1);
  return l >= 0 && l <= 100 ? Math.round(l * 10) / 10 : null;
}

/** La correction de la consommation que la maison a apprise des pleins ; null : aucune, ou invraisemblable ; undefined : illisible pour l'instant (Home Assistant redémarre). */
export function correctionPleins(states: SiteState[], r: VoitureReglages): number | null | undefined {
  const brut = lire(new Map(states.map((s) => [s.entity_id, s])), r.carnet?.correction_conso);
  if (r.carnet?.correction_conso && (brut === undefined || brut === "unknown" || brut === "unavailable")) return undefined;
  const k = nombre(brut);
  return k !== null && k > 0.3 && k < 3 ? k : null;
}

/** Le compteur, tel que le carnet le montre. */
export const kilometres = (states: SiteState[], r: VoitureReglages): number | null =>
  nombre(lire(new Map(states.map((s) => [s.entity_id, s])), r.carnet?.km));

/** Le carnet tel que Home Assistant le donne maintenant ; tout champ illisible vaut null. */
export function lireCarnet(states: SiteState[], r: VoitureReglages): Carnet {
  const par = new Map(states.map((s) => [s.entity_id, s]));
  const c = r.carnet;
  const echeances = (c?.echeances ?? []).slice(0, ECHEANCES_MAX).map((e): Echeance => {
    const km = nombre(lire(par, e.reste_km));
    const jours = nombre(lire(par, e.reste_jours));
    return { nom: e.nom, reste_km: km, reste_jours: jours, etat: etat(km, jours) };
  });
  const liste = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const listeMois = liste(c?.carburant_mois ? par.get(c.carburant_mois.split("#")[0])?.attributes?.mois : undefined);
  const dernier = lire(par, c?.dernier_trajet, "trajets");
  const trajets = Array.isArray(dernier) ? dernier[dernier.length - 1] : dernier ?? (c?.dernier_trajet && !c.dernier_trajet.includes("#") ? par.get(c.dernier_trajet)?.attributes : undefined);
  return {
    km: nombre(lire(par, c?.km)),
    echeances,
    carburant: {
      mois_eur: nombre(lire(par, c?.carburant_mois)),
      mois: listeMois.flatMap((m) => mois(m) ?? []).slice(-MOIS_MAX).reverse(),
      pleins: liste(lire(par, c?.pleins, "pleins")).flatMap((p) => plein(p) ?? []).slice(-PLEINS_MAX).reverse(),
    },
    dernier_trajet: trajet(trajets),
    gestes: VOITURE_GESTES.filter((g) => g !== "reprendre" && !!r.gestes[g]),
    vehicule: r.vehicule && Object.keys(r.vehicule).length ? r.vehicule : null,
    recalage: !!r.recaler_km,
    plein: !!r.plein_script,
  };
}
