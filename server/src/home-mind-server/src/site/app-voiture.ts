/**
 * La voiture, pour l'application de l'autoradio (porte signée, site/app-router.ts) :
 *
 *   POST /voiture/mesures   le direct, relayé au webhook de Home Assistant
 *   POST /voiture/file      ce qui ne doit pas se perdre (trajet, défauts, effacement, geste)
 *   GET  /voiture/carnet    le carnet, lu dans Home Assistant
 *   ordre « obd »           envoyé à l'autoradio quand le bouton d'effacement est pressé
 *
 * Droit : un rôle d'appareil avec `vehicle: true`, sinon 403.
 *
 * SOCLE (lot S0) : les signatures seules. Le corps de ce fichier appartient au lot S1,
 * qui n'écrit qu'ici et dans ses fichiers nouveaux (voiture-relais.ts, voiture-carnet.ts,
 * leurs essais). Le branchement est déjà fait :
 * - app-router.ts appelle `appVoitureRoutes(router, { ...options.voiture, ha, events, messages, now, log, bodyOf })` ;
 * - index.ts appelle `voitureDeps(contexte)` et passe le résultat en `voiture`.
 * Le corps brut de la requête est `req.body` (un Buffer, 16 Ko au plus à la porte) : le lot
 * y mesure ses 12 Ko. `req.device` et `req.role` sont posés par la porte (voir app-devices.ts).
 */
import type { Request, Router } from "express";
import type { HaGate } from "./router.js";
import type { HaEvents } from "./ha-events.js";
import type { DeviceMessages } from "./device-messages.js";
import type { SiteContexte } from "./contexte.js";

/** Les gestes du carnet (liste fermée du contrat). */
export const VOITURE_GESTES = ["plein", "vidange", "filtre-gasoil", "filtre-air", "distribution", "controle", "reprendre"] as const;
export type VoitureGeste = (typeof VOITURE_GESTES)[number];

/** `voiture.json` (propre à la maison, jamais dans ce dépôt) une fois lu. Forme provisoire : le lot S1 la précise. */
export interface VoitureReglages {
  v: 1;
  /** Le bouton de Home Assistant dont la pression demande l'effacement des défauts. */
  effacer_bouton?: string;
  /** Geste → bouton de Home Assistant (input_button.* seulement). */
  gestes: Partial<Record<VoitureGeste, string>>;
  carnet?: {
    km?: string;
    echeances: Array<{ nom: string; reste_km: string | null; reste_jours: string | null }>;
    carburant_mois?: string;
    pleins?: string;
    dernier_trajet?: string;
  };
}

export interface VoitureDeps {
  ha: Pick<HaGate, "states" | "call">;
  events?: HaEvents;
  messages?: DeviceMessages;
  /** Poste au webhook de Home Assistant ; false s'il ne répond pas. */
  webhook?: (body: unknown) => Promise<boolean>;
  /** voiture.json, relu s'il change. */
  reglages?: () => VoitureReglages | undefined;
  /** Où garder les identifiants déjà traités (voiture-file.json). */
  dossier?: string;
  now?: () => number;
  log: (line: string) => void;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
}

/** Ce que `voitureDeps` prépare ; le reste (ha, events, messages, now, log, bodyOf) vient de la porte. */
export type VoitureOptions = Pick<VoitureDeps, "webhook" | "reglages" | "dossier">;

/** Les dépendances de la voiture, tirées du site tel qu'il s'assemble (index.ts). Lot S1. */
export function voitureDeps(_site: SiteContexte): VoitureOptions {
  return {};
}

/** Les routes de la voiture sur la porte des applications. Lot S1. */
export function appVoitureRoutes(_router: Router, _deps: VoitureDeps): void {
  // Lot S1.
}
