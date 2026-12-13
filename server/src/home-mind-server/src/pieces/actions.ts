/**
 * Les jetons d'action des boutons ⚡ (conception de la toile, § 3.4). Un bouton ne porte jamais une
 * commande : il porte un jeton opaque de 128 bits que le serveur a fabriqué et qu'il garde en mémoire avec
 * l'action : l'appareil ou la personne, le rôle, l'outil et ses arguments, une expiration (2 min) et un
 * usage (unique, ou répétable pour un volume). « Annuler » (tout rallumer) est un jeton de 30 s qui garde
 * les états d'avant. Au toucher, la route (`pieces/agir-routes.ts`) revérifie tout avant d'agir.
 * Rien n'est écrit sur disque : un redémarrage du site rend tous les jetons caducs.
 */
import { randomBytes } from "node:crypto";

export const DUREE_JETON_MS = 2 * 60_000;
export const DUREE_ANNULER_MS = 30_000;
/** Au plus tant de jetons vivants ; au-delà, les plus anciens partent. */
export const JETONS_MAX = 5_000;

export type Porte = "site" | "app" | "mur";

/** Qui a reçu le bouton : la porte, l'appareil (app, mur) ou la personne (site), le rôle au moment de la proposition. */
export interface Acteur {
  porte: Porte;
  personne: string;
  role: string;
  appareil?: string;
}

/** Un état à remettre par « Annuler » (on/off, ouvert/fermé). */
export interface EtatAvant {
  entite: string;
  etat: string;
}

export interface ActionGardee {
  jeton: string;
  acteur: Acteur;
  libelle: string;
  /** `call_service`, `regler_son`, `annuler`, ou un outil enregistré (`enregistrerActionPiece`). */
  outil: string;
  arguments: Record<string, unknown>;
  expire: number;
  usage: "unique" | "repetable";
}

export class JetonsAction {
  private readonly actions = new Map<string, ActionGardee>();

  constructor(private readonly now: () => number = Date.now) {}

  private balayer(): void {
    const t = this.now();
    for (const [k, a] of this.actions) if (a.expire <= t) this.actions.delete(k);
    while (this.actions.size >= JETONS_MAX) {
      const premier = this.actions.keys().next().value;
      if (premier === undefined) break;
      this.actions.delete(premier);
    }
  }

  /** Fabrique un jeton ; il vit `duree` ms (2 min par défaut). */
  creer(a: { acteur: Acteur; libelle: string; outil: string; arguments: Record<string, unknown>; usage?: "unique" | "repetable"; duree?: number }): string {
    this.balayer();
    const jeton = randomBytes(16).toString("base64url");
    this.actions.set(jeton, {
      jeton, acteur: { ...a.acteur }, libelle: a.libelle, outil: a.outil,
      // Une copie : ce que le modèle a écrit ne change plus après la proposition.
      arguments: JSON.parse(JSON.stringify(a.arguments ?? {})) as Record<string, unknown>,
      expire: this.now() + (a.duree ?? DUREE_JETON_MS),
      usage: a.usage ?? "unique",
    });
    return jeton;
  }

  /** L'action d'un jeton encore vivant, sans la consommer ; undefined sinon. */
  lire(jeton: unknown): ActionGardee | undefined {
    if (typeof jeton !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(jeton)) return undefined;
    const a = this.actions.get(jeton);
    if (!a) return undefined;
    if (a.expire <= this.now()) {
      this.actions.delete(jeton);
      return undefined;
    }
    return a;
  }

  /** Consomme un jeton à usage unique (un répétable reste). */
  consommer(jeton: string): void {
    const a = this.actions.get(jeton);
    if (a && a.usage === "unique") this.actions.delete(jeton);
  }

  oublier(jeton: string): void {
    this.actions.delete(jeton);
  }

  get taille(): number {
    return this.actions.size;
  }
}

/** Le magasin du site : une seule instance pour les trois portes et les tours d'Igor. */
export const JETONS = new JetonsAction();

/** Vrai quand l'acteur du jeton est bien celui qui touche (même porte, même appareil ou même personne). */
export function memeActeur(garde: Acteur, ici: Acteur): boolean {
  if (garde.porte !== ici.porte) return false;
  if (garde.porte === "site") return garde.personne === ici.personne;
  return !!garde.appareil && garde.appareil === ici.appareil;
}
