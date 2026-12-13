/**
 * Le régisseur minimal du mur (plan du 12 décembre 2026, T7 ; conception du mur §8, choix C5).
 *
 * Un ordre court et fixe ; la première règle qui s'applique gagne :
 *   1. une alarme active → `alarme`, même verrouillé ;
 *   2. la clé n'est pas `on` → `verrou` ;
 *   3. un plan publié il y a moins de 2 min, ou touché il y a moins de 5 min → `toile` ;
 *   4. sinon → `veille` (l'écran du moment).
 * Chaque mode dure au moins 20 s, sauf le passage à `alarme` ou à `verrou` (immédiat) et
 * l'arrivée d'un nouveau plan (ce que la personne vient de demander s'affiche tout de suite).
 * Le modèle ne décide jamais de l'ordre.
 */
import type { EtatCle } from "./mur-types.js";
/** Ce que la toile affiche : un plan publié (site/toile-pieces.ts PlanToile ; l'ancien plan plat aussi). */
export interface Plan {
  phrase: string;
  pieces: readonly unknown[];
  niveau: 1 | 2;
  raison: string;
}

export type ModeToile = "verrou" | "alarme" | "toile" | "veille";
export type SourceToile = "mur" | "voix" | "site";

export const DUREE_PLAN_MS = 2 * 60_000;
export const DUREE_TOUCHE_MS = 5 * 60_000;
export const SCENE_MIN_MS = 20_000;

export interface Dernier {
  plan: Plan;
  a: number;
  touche?: number;
}

export interface Choix {
  mode: ModeToile;
  plan?: Plan;
  raison: string;
  jusqua?: number;
}

export function choisir(s: { cle: EtatCle; alarme: boolean; dernier?: Dernier; maintenant: number }): Choix {
  if (s.alarme) return { mode: "alarme", raison: "alarme active" };
  if (s.cle !== "on") return { mode: "verrou", raison: s.cle === "off" ? "clé absente" : "clé inconnue" };
  const d = s.dernier;
  if (d) {
    const jusqua = Math.max(d.a + DUREE_PLAN_MS, d.touche !== undefined ? d.touche + DUREE_TOUCHE_MS : 0);
    if (s.maintenant < jusqua) return { mode: "toile", plan: d.plan, raison: d.touche !== undefined && d.touche > d.a ? "vous êtes en train de regarder" : "ce que vous avez demandé", jusqua };
  }
  return { mode: "veille", raison: "rien de demandé depuis 2 min" };
}

export interface EtatToile extends Choix {
  version: number;
}

/** L'état partagé de la toile : le dernier plan, les touchers, le mode affiché et sa version. */
export class TableauToile {
  private dernier?: Dernier & { source: SourceToile; numero: number };
  private numero = 0;
  private affiche?: { mode: ModeToile; depuis: number; numero: number; choix: Choix };
  private version = 0;

  constructor(private readonly now: () => number = Date.now) {}

  publier(plan: Plan, source: SourceToile): void {
    this.dernier = { plan, a: this.now(), source, numero: ++this.numero };
  }

  /**
   * Vide la toile (L7, « vide le mur ») : le dernier plan est oublié et la scène change tout de suite (pas d'attente
   * des 20 s d'une scène) ; la toile revient à l'écran du moment. Clé retirée ou alarme : rien ne change pour elles.
   */
  vider(): void {
    this.dernier = undefined;
    this.affiche = undefined;
  }

  /** Un geste sur la toile la garde 5 min ; sans effet si la toile n'est plus affichée. */
  toucher(): boolean {
    const t = this.now();
    const d = this.dernier;
    if (!d || t >= Math.max(d.a + DUREE_PLAN_MS, d.touche !== undefined ? d.touche + DUREE_TOUCHE_MS : 0)) return false;
    d.touche = t;
    return true;
  }

  /** La source du dernier plan (pour le journal). */
  sourceDuDernier(): SourceToile | undefined {
    return this.dernier?.source;
  }

  etat(cle: EtatCle, alarme: boolean): EtatToile {
    const t = this.now();
    const d = this.dernier;
    let choix = choisir({ cle, alarme, ...(d ? { dernier: { plan: d.plan, a: d.a, ...(d.touche !== undefined ? { touche: d.touche } : {}) } } : {}), maintenant: t });
    const numero = choix.mode === "toile" ? (d?.numero ?? 0) : 0;
    const a = this.affiche;
    if (a && choix.mode !== a.mode) {
      const immediat = choix.mode === "alarme" || choix.mode === "verrou" || (choix.mode === "toile" && numero !== a.numero && (d?.a ?? 0) >= a.depuis);
      if (!immediat && t - a.depuis < SCENE_MIN_MS) choix = a.choix;
    }
    const numeroAffiche = choix.mode === "toile" ? (choix === a?.choix ? a.numero : numero) : 0;
    if (!a || a.mode !== choix.mode || a.numero !== numeroAffiche) {
      this.version++;
      this.affiche = { mode: choix.mode, depuis: !a || a.mode !== choix.mode ? t : a.depuis, numero: numeroAffiche, choix };
    } else {
      // Même scène : la raison et l'échéance peuvent changer (un toucher), pas la version.
      if (choix !== a.choix) a.choix = choix;
    }
    return { ...choix, version: this.version };
  }
}
