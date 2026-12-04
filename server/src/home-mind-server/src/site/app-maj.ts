/**
 * Les mises à jour, pour l'application du téléphone administrateur (porte signée,
 * site/app-router.ts) :
 *
 *   GET  /maj                    l'écran entier (Igor, l'application, la maison)
 *   GET  /maj/igor/etat          le suivi d'une mise à jour d'Igor
 *   POST /maj/igor/preparer      ce qui serait installé, et un jeton à usage unique
 *   POST /maj/igor/lancer        dépose la demande pour le service de la machine
 *   GET  /maj/maison             les mises à jour de Home Assistant (update.*)
 *   POST /maj/maison/notes, /maj/maison/preparer, /maj/maison/installer
 *
 * Droit : rôle d'appareil `admin` ET appareil confirmé (`owner`), sinon 403 `not allowed`, journalisé.
 * C'est le SEUL chemin vers `update.install` : /service et les tours d'Igor le refusent.
 *
 * SOCLE (lot S0) : les signatures seules. Le corps de ce fichier appartient au lot S2,
 * qui n'écrit qu'ici et dans ses fichiers nouveaux (maj-igor.ts, maj-maison.ts, maj-veille.ts,
 * maj-journal.ts, leurs essais). Le branchement est déjà fait :
 * - app-router.ts appelle `appMajRoutes(router, { ...options.maj, messages, tell, now, log, bodyOf })`,
 *   et /me dit `updates: true` à un administrateur confirmé dès que `options.maj` existe ;
 * - index.ts appelle `majDeps(contexte)` et passe le résultat en `maj` (undefined : rien de branché).
 * `majDeps` est aussi l'endroit où démarrer la veille (`veilleMaj(...).demarre()`).
 * Les types ci-dessous suivent le contrat (§ 1.3 du plan) ; le lot S2 peut les déplacer dans
 * ses fichiers et les réexporter d'ici.
 */
import type { Request, Router } from "express";
import type { DeviceMessages } from "./device-messages.js";
import type { SiteContexte } from "./contexte.js";

export const MAJ_PHASES = ["repos", "demandee", "telechargement", "redemarrage", "verification", "retour", "fait", "echec", "panne"] as const;
export const MAJ_CODES = ["ok", "deja-a-jour", "plus-ancienne", "version-changee", "version-illisible", "image-absente", "trop-tot", "disque", "intervention", "sante", "retour-fait", "retour-echoue", "interrompue"] as const;
export const MAJ_SERVICES = ["pret", "absent", "ancien"] as const;
export const MAJ_VERSION = /^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4}$/;
export type MajPhase = (typeof MAJ_PHASES)[number];
export type MajCode = (typeof MAJ_CODES)[number];
export type MajService = (typeof MAJ_SERVICES)[number];
export type MajRetour = "aucun" | "fait" | "echoue";

/** Un refus : le statut HTTP et le mot du contrat. */
export interface Refus { ok: false; status: number; error: string }

/** Le bloc `igor` de GET /maj. */
export interface IgorVue {
  installee: string | null;
  disponible: string | null;
  verifiee_a: number | null;
  a_jour: boolean;
  service: MajService;
  etat: { id: string; phase: MajPhase; code: MajCode; de: string; vers: string; depuis: number; retour: MajRetour } | null;
  journal: Array<{ at: number; code: MajCode; de: string; vers: string; par?: string }>;
}
export interface Pret { ok: true; jeton: string; de: string; vers: string; expire_dans_s: number }
export interface Lance { ok: true; id: string; vers: string }

export interface MajIgor {
  lire(): Promise<IgorVue>;
  preparer(deviceId: string): Promise<Pret | Refus>;
  lancer(deviceId: string, jeton: string, par: string): Promise<Lance | Refus>;
}

export type MajGenre = "coeur" | "systeme" | "superviseur" | "module" | "integration" | "appareil" | "autre";
/** Une ligne de GET /maj/maison. */
export interface Ligne {
  id: string; nom: string; genre: MajGenre; installee: string | null; nouvelle: string | null;
  en_cours: boolean; progression: number | null; resume: string | null; lien: string | null;
  installable: boolean; sauvegarde: boolean; redemarre: boolean; notes: boolean; ignoree: boolean;
}
export interface PretMaison {
  ok: true; jeton: string; expire_dans_s: number;
  lignes: Array<Pick<Ligne, "id" | "nom" | "installee" | "nouvelle" | "sauvegarde" | "redemarre">>;
  refusees: Array<{ id: string; raison: "inconnue" | "à jour" | "en cours" | "non installable" }>;
}
export interface LanceMaison { ok: true; lancees: string[]; refusees: Array<{ id: string; raison: "version changée" | "en cours" | "à jour" }> }

export interface MajMaison {
  liste(): Promise<Ligne[]>;
  notes(id: string): Promise<string | undefined>;
  preparer(deviceId: string, ids: string[]): Promise<PretMaison | Refus>;
  installer(deviceId: string, jeton: string, sauvegarde: boolean): Promise<LanceMaison | Refus>;
}

/** La dernière publication de l'application : annonce seulement. */
export interface ApkAnnonce { disponible: string; publiee_a: number; lien: string }

/** Qui a lancé quoi (maj-journal.jsonl) : jamais un secret, jamais une sortie de commande. */
export interface MajJournal {
  note(ligne: { at: number; quoi: "igor" | "maison"; par: string; de?: string; vers?: string; ids?: string[] }): void;
}

export interface MajDeps {
  igor?: MajIgor;
  maison?: MajMaison;
  application?: () => Promise<ApkAnnonce | null>;
  messages?: DeviceMessages;
  /** Signale le geste au propriétaire dans Home Assistant (le `tell` d'app-router.ts). */
  tell: (message: string) => void;
  journal?: MajJournal;
  now?: () => number;
  log: (line: string) => void;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
}

/** Ce que `majDeps` prépare ; le reste (messages, tell, now, log, bodyOf) vient de la porte. */
export type MajOptions = Pick<MajDeps, "igor" | "maison" | "application" | "journal">;

/** Les dépendances des mises à jour, tirées du site tel qu'il s'assemble (index.ts) ; undefined : rien de branché. Lot S2. */
export function majDeps(_site: SiteContexte): MajOptions | undefined {
  return undefined;
}

/** Les routes des mises à jour sur la porte des applications. Lot S2. */
export function appMajRoutes(_router: Router, _deps: MajDeps): void {
  // Lot S2.
}
