/**
 * Le résumé d'un trajet, envoyé aux téléphones d'Igor du propriétaire de la voiture
 * (chantier du 17 décembre 2026) : « 12,4 km en 18 min · environ 0,9 L de gazole (7,4 L/100) ».
 *
 * Un trajet fini arrive par la file de l'autoradio (`POST /site/app/voiture/file`, `kind: trajet`,
 * relayé à Home Assistant). Le résumé n'est pas envoyé tout de suite : la voiture doit rester arrêtée
 * `RESUME_DELAI_MS` (5 min). Si le moteur repart entre-temps (« reprendre le trajet »), le résumé
 * attend ; le morceau suivant s'ajoute au premier, et un seul résumé des deux part quand la voiture
 * reste enfin arrêtée. Le carburant est l'estimation de l'autoradio (sans la correction que Home
 * Assistant apprend des pleins, appliquée ici par `correction`) : d'où « environ ».
 *
 * En mémoire seulement ; le journal dit « résumé de trajet envoyé », jamais une valeur.
 */

export const RESUME_DELAI_MS = 5 * 60_000;
/** Un trajet de moins de 100 m (la voiture déplacée dans l'allée) ne fait pas de résumé. */
const DISTANCE_MIN_KM = 0.1;
/** Au-delà, les morceaux en attente sont oubliés (un arrêt de plusieurs heures n'est plus une reprise). */
const ATTENTE_MAX_MS = 8 * 3_600_000;

export type Trajet = Record<string, number | boolean | null>;

export interface ResumeTrajetOptions {
  /** Les identifiants des téléphones d'Igor actifs de ce propriétaire. */
  telephones(owner: string): string[];
  notify(to: string, title: string, text: string): number | undefined;
  /** La voiture de ce propriétaire tourne-t-elle (site/voiture-marche.ts) ? */
  enMarche(owner: string): boolean;
  /** Le téléphone a-t-il déjà dit ce trajet (sa propre fin de trajet, croquis 147) ? Alors rien n'est envoyé. */
  dejaDit?: (owner: string, debut: number, fin: number) => boolean;
  /** La correction de la consommation (site/voiture-releves.ts) ; 1 sans elle. */
  correction?: (owner: string) => number;
  log?: (ligne: string) => void;
  now?: () => number;
}

function nombre(t: Trajet, k: string): number | null {
  const v = t[k];
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

const virgule = (n: number, d: number) => n.toFixed(d).replace(".", ",");

function duree(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
}

/** Le texte du résumé de ces morceaux ; vide si le trajet ne vaut pas d'être dit. */
export function texteResume(morceaux: Trajet[], correction = 1): string {
  let km = 0, min = 0, litres = 0, carburant = true;
  for (const t of morceaux) {
    km += nombre(t, "distance_km") ?? 0;
    min += nombre(t, "duration_min") ?? nombre(t, "driving_min") ?? 0;
    const l = nombre(t, "fuel_l");
    if (l === null) carburant = false; else litres += l * correction;
  }
  if (km < DISTANCE_MIN_KM) return "";
  let texte = `${virgule(km, 1)} km en ${duree(min)}`;
  if (carburant && litres > 0) texte += ` · environ ${virgule(litres, 1)} L de gazole (${virgule((100 * litres) / km, 1)} L/100)`;
  return texte;
}

interface Attente { morceaux: Map<number, Trajet>; depuis: number; minuteur?: ReturnType<typeof setTimeout> }

export class ResumeTrajet {
  private attentes = new Map<string, Attente>();
  private readonly now: () => number;

  constructor(private readonly o: ResumeTrajetOptions) {
    this.now = o.now ?? Date.now;
  }

  /** Un trajet fini de la voiture de ce propriétaire (déjà accepté par la file). */
  trajet(owner: string | undefined, t: Trajet): void {
    if (!owner || typeof t.id !== "number") return;
    const a = this.attentes.get(owner) ?? { morceaux: new Map<number, Trajet>(), depuis: this.now() };
    a.morceaux.set(t.id, t);
    this.attentes.set(owner, a);
    this.armer(owner, a);
  }

  private armer(owner: string, a: Attente): void {
    if (a.minuteur) clearTimeout(a.minuteur);
    a.minuteur = setTimeout(() => this.echeance(owner), RESUME_DELAI_MS);
    a.minuteur.unref?.();
  }

  private echeance(owner: string): void {
    const a = this.attentes.get(owner);
    if (!a) return;
    if (this.o.enMarche(owner) && this.now() - a.depuis < ATTENTE_MAX_MS) { this.armer(owner, a); return; }
    this.attentes.delete(owner);
    const morceaux = [...a.morceaux.values()];
    const debuts = morceaux.map((t) => nombre(t, "start")).filter((x): x is number => x !== null);
    const fins = morceaux.map((t) => nombre(t, "end")).filter((x): x is number => x !== null);
    if (this.o.dejaDit && debuts.length && fins.length && this.o.dejaDit(owner, Math.min(...debuts), Math.max(...fins))) {
      this.o.log?.("[voiture] résumé de trajet non envoyé : le téléphone l'a déjà dit");
      return;
    }
    const texte = texteResume(morceaux, this.o.correction?.(owner) ?? 1);
    if (!texte) return;
    let n = 0;
    for (const id of this.o.telephones(owner)) n += this.o.notify(id, "Trajet terminé", texte) ?? 0;
    if (n) this.o.log?.(`[voiture] résumé de trajet envoyé (${n} téléphone${n > 1 ? "s" : ""})`);
  }
}
