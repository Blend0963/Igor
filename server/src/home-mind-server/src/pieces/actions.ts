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
/**
 * Au plus tant de jetons vivants par appareil (ou par personne sur le site) : au-delà, les plus anciens de CET appareil
 * partent, avant le plafond global. Une page « Maison » en fabrique jusqu'à 640 (160 appareils, 4 boutons) : le plafond
 * les laisse passer ; il empêche seulement un appareil bavard de faire expulser les jetons des autres.
 */
export const JETONS_PAR_APPAREIL = 1_000;

/** Qui compte pour le plafond par appareil : l'appareil, sinon la porte et la personne. */
const cleActeur = (a: Acteur): string => a.appareil ?? `${a.porte}:${a.personne}`;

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
  /** Un toucher est en cours (réservé avant tout `await`) : un second toucher simultané est refusé. */
  enCours?: boolean;
  /** Posé par le mur pour le toucher d'une tuile de scène (jetons-mur.ts) : seul ce jeton lance la scène sans question. */
  toucher?: boolean;
  /** La question d'une action lourde posée pour ce jeton : son nonce, à rendre avec `confirme: true`. */
  nonce?: { valeur: string; expire: number };
}

export const DUREE_NONCE_MS = 30_000;

export class JetonsAction {
  private readonly actions = new Map<string, ActionGardee>();

  constructor(private readonly now: () => number = Date.now) {}

  private balayer(cle: string): void {
    const t = this.now();
    for (const [k, a] of this.actions) if (a.expire <= t) this.actions.delete(k);
    // Le plafond de cet appareil d'abord : il ne fait partir que ses propres jetons, les plus anciens.
    let siens = 0;
    for (const a of this.actions.values()) if (cleActeur(a.acteur) === cle) siens++;
    for (const [k, a] of this.actions) {
      if (siens < JETONS_PAR_APPAREIL) break;
      if (cleActeur(a.acteur) !== cle) continue;
      this.actions.delete(k);
      siens--;
    }
    while (this.actions.size >= JETONS_MAX) {
      const premier = this.actions.keys().next().value;
      if (premier === undefined) break;
      this.actions.delete(premier);
    }
  }

  /** Fabrique un jeton ; il vit `duree` ms (2 min par défaut). */
  creer(a: { acteur: Acteur; libelle: string; outil: string; arguments: Record<string, unknown>; usage?: "unique" | "repetable"; duree?: number; toucher?: boolean }): string {
    this.balayer(cleActeur(a.acteur));
    const jeton = randomBytes(16).toString("base64url");
    this.actions.set(jeton, {
      jeton, acteur: { ...a.acteur }, libelle: a.libelle, outil: a.outil,
      // Une copie : ce que le modèle a écrit ne change plus après la proposition.
      arguments: JSON.parse(JSON.stringify(a.arguments ?? {})) as Record<string, unknown>,
      expire: this.now() + (a.duree ?? DUREE_JETON_MS),
      usage: a.usage ?? "unique",
      ...(a.toucher ? { toucher: true } : {}),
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

  /**
   * Réserve un jeton vivant pour un toucher, sans rien attendre (à appeler juste après `lire`) : undefined si un
   * autre toucher l'a déjà réservé. Un répétable n'est jamais réservé. `liberer` le rend, `consommer` l'efface.
   */
  reserver(jeton: string): ActionGardee | undefined {
    const a = this.lire(jeton);
    if (!a) return undefined;
    if (a.usage === "repetable") return a;
    if (a.enCours) return undefined;
    a.enCours = true;
    return a;
  }

  liberer(jeton: string): void {
    const a = this.actions.get(jeton);
    if (a) a.enCours = false;
  }

  /** Pose le nonce de la question d'une action lourde (30 s), lié à ce jeton ; le précédent ne vaut plus. */
  poserNonce(jeton: string): string | undefined {
    const a = this.actions.get(jeton);
    if (!a) return undefined;
    const valeur = randomBytes(16).toString("base64url");
    a.nonce = { valeur, expire: this.now() + DUREE_NONCE_MS };
    return valeur;
  }

  /** Vrai quand `nonce` est celui, vivant, de la question posée pour ce jeton ; il ne sert qu'une fois. */
  nonceValide(jeton: string, nonce: unknown): boolean {
    const a = this.actions.get(jeton);
    const n = a?.nonce;
    if (!a || !n || typeof nonce !== "string") return false;
    a.nonce = undefined;
    return n.expire > this.now() && n.valeur === nonce;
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
