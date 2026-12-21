/**
 * La sourdine d'Igor (croquis 167 ; plan du lot « la maison qui écoute », C3) : le micro de l'oreille fermé à la
 * source. Trois causes :
 *  - « bouton » : le bouton micro du mur ou du téléphone (`POST /toile/sourdine`, `POST /site/app/igor/sourdine`),
 *    avec une durée : « toujours » (jusqu'au prochain appui), « 1h », « demain7h » (le prochain 7 h à l'heure de la
 *    maison) ;
 *  - « voix » : « Igor, désactive-toi », « mets-toi en sourdine » (aucun réveil à la voix : le micro est fermé) ;
 *  - « cle » : 5 min après le retrait de la clé de la maison (`binary_sensor.igor_cle`), levée au retour de la clé
 *    SEULEMENT si c'est la clé qui l'avait mise. Une clé illisible (inconnu, indisponible) ne compte pas comme retirée.
 * Rien n'est déchargé sur la machine des modèles : un état et une minuterie, ici.
 */
export type CauseSourdine = "bouton" | "voix" | "cle";
export type DureeSourdine = "toujours" | "1h" | "demain7h";
export const DUREES_SOURDINE: readonly DureeSourdine[] = ["toujours", "1h", "demain7h"];

export interface EtatSourdine {
  active: true;
  /** Fin prévue (ms), ou null : jusqu'au prochain geste. */
  jusqu_a: number | null;
  cause: CauseSourdine;
}

export const CLE_SOURDINE_MS = 5 * 60_000;
const CAUSES: readonly string[] = ["bouton", "voix", "cle"];

/** Le décalage (ms) de ce fuseau à cet instant : heure locale - UTC. */
function decalage(t: number, fuseau: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: fuseau, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return local - Math.floor(t / 1000) * 1000;
}

/** Le prochain 7 h (heure de la maison) après `t`. */
export function prochain7h(t: number, fuseau = "Europe/Paris"): number {
  let tz = fuseau;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { tz = "UTC"; }
  const local = new Date(t + decalage(t, tz));
  for (let j = 0; j <= 2; j++) {
    const mur = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + j, 7);
    const vrai = mur - decalage(mur - decalage(mur, tz), tz);
    if (vrai > t) return vrai;
  }
  return t + 24 * 3_600_000;
}

export interface SourdineOptions {
  now?: () => number;
  fuseau?: () => string;
  /** Appelé à chaque changement (l'ordre à l'oreille, la notification au téléphone, l'écriture sur disque). */
  surChangement?: (etat: EtatSourdine | null) => void;
  /** L'état gardé (redémarrage du cœur). */
  depart?: EtatSourdine | null;
}

export class Sourdine {
  private etat: EtatSourdine | null = null;
  private cleAbsenteDepuis?: number;
  /** La clé a déjà mis la sourdine pendant cette absence (levée à la main : elle ne la remet pas). */
  private cleAppliquee = false;
  private readonly now: () => number;

  constructor(private readonly o: SourdineOptions = {}) {
    this.now = o.now ?? Date.now;
    const d = o.depart;
    if (d && d.active === true && CAUSES.includes(d.cause) && (d.jusqu_a === null || (typeof d.jusqu_a === "number" && Number.isFinite(d.jusqu_a)))) {
      this.etat = { active: true, jusqu_a: d.jusqu_a, cause: d.cause };
    }
  }

  /** L'état, fin passée comprise (sans l'annoncer : le tic s'en charge). */
  lire(): EtatSourdine | null {
    if (this.etat && this.etat.jusqu_a !== null && this.now() >= this.etat.jusqu_a) return null;
    return this.etat ? { ...this.etat } : null;
  }

  exporter(): EtatSourdine | null {
    return this.etat ? { ...this.etat } : null;
  }

  regler(active: boolean, a: { cause: CauseSourdine; duree?: DureeSourdine }): EtatSourdine | null {
    const avant = this.lire();
    let jusqu_a: number | null = null;
    if (a.duree === "1h") jusqu_a = this.now() + 3_600_000;
    else if (a.duree === "demain7h") jusqu_a = prochain7h(this.now(), this.o.fuseau?.() || "Europe/Paris");
    this.etat = active ? { active: true, jusqu_a, cause: a.cause } : null;
    if (JSON.stringify(avant) !== JSON.stringify(this.etat)) this.annoncer();
    return this.lire();
  }

  /** Toutes les quelques secondes : la fin d'une sourdine à durée, et la règle de la clé. */
  tic(cle: "on" | "off" | "inconnu"): void {
    const t = this.now();
    if (this.etat && this.etat.jusqu_a !== null && t >= this.etat.jusqu_a) {
      this.etat = null;
      this.annoncer();
    }
    if (cle === "off") {
      if (this.cleAbsenteDepuis === undefined) this.cleAbsenteDepuis = t;
      if (!this.cleAppliquee && t - this.cleAbsenteDepuis >= CLE_SOURDINE_MS) {
        this.cleAppliquee = true;
        if (!this.etat) {
          this.etat = { active: true, jusqu_a: null, cause: "cle" };
          this.annoncer();
        }
      }
    } else if (cle === "on") {
      this.cleAbsenteDepuis = undefined;
      this.cleAppliquee = false;
      if (this.etat?.cause === "cle") {
        this.etat = null;
        this.annoncer();
      }
    }
  }

  private annoncer(): void {
    try {
      this.o.surChangement?.(this.lire());
    } catch {
      // Un écouteur en panne ne change pas l'état.
    }
  }
}
