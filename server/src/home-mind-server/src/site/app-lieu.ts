/**
 * Le lieu touché sur la carte : quelques mots d'Igor, s'il a quelque chose à dire.
 *
 *   POST /site/app/igor/lieu   (appareils, porte signée)        → appLieuRoutes
 *   POST /site/api/igor/lieu   (navigateur, derrière le portail) → siteLieuRoutes
 *
 * Même droit que /igor/phrase sur chaque porte (un rôle qui parle ; pour un appareil,
 * quelqu'un qui en répond ; pour le navigateur, l'en-tête X-Igor-Site), même quota.
 * Le travail est dans llm/phrase-lieu.ts ; ici, seulement qui demande et la réponse HTTP.
 *
 * SOCLE (lot S0) : les signatures seules. Le corps de ce fichier appartient au lot S3,
 * qui n'écrit qu'ici, dans llm/phrase-lieu.ts et dans ses essais. Le branchement est déjà fait :
 * - app-router.ts lit le corps de /igor/lieu jusqu'à `LIEU_BODY_LIMIT` puis appelle
 *   `appLieuRoutes(router, { lieu: options.lieu, log, bodyOf })` ; `req.device` et `req.role`
 *   sont posés par la porte (voir app-devices.ts) ;
 * - router.ts appelle `siteLieuRoutes(router, { lieu: options.lieu, log })` AVANT toute lecture
 *   du corps : la route pose elle-même `json({ limit })` ; `req.who` et `req.role` sont posés
 *   par le routeur (voir devices-admin.ts).
 * Tant que le lot n'est pas écrit, l'adresse répond 404, comme sur un site ancien.
 */
import type { Request, Router } from "express";
import type { PhraseLieu } from "../llm/phrase-lieu.js";

/** Le corps de /site/app/igor/lieu, en octets, au plus (la porte le lit avant la signature). */
export const LIEU_BODY_LIMIT = 16 * 1024;

export interface AppLieuDeps {
  /** Sans elle (pas de modèle), la route répond 503. */
  lieu?: PhraseLieu;
  log: (line: string) => void;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
}

export interface SiteLieuDeps {
  lieu?: PhraseLieu;
  log: (line: string) => void;
}

/** POST /igor/lieu sur la porte des applications. Lot S3. */
export function appLieuRoutes(_router: Router, _deps: AppLieuDeps): void {
  // Lot S3.
}

/** POST /igor/lieu sur le routeur du navigateur. Lot S3. */
export function siteLieuRoutes(_router: Router, _deps: SiteLieuDeps): void {
  // Lot S3.
}
