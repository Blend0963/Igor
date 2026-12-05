/**
 * Qui demande, sur les pages du cœur (Mémoire, Rappels, Coûts) : une même règle pour les deux portes.
 *
 *  - « site » : le routeur des personnes (site/router.ts) a déjà posé `who` et `role` d'après le
 *    portail. Un rôle d'appareil n'est jamais une personne (403). Tout geste autre que GET exige
 *    l'en-tête `X-Igor-Site: 1` qu'une page du site pose elle-même (400 sinon).
 *  - « app » : le routeur des applications (site/app-router.ts) a vérifié la signature et posé
 *    `device` et `role`. Seul un appareil administrateur dont un propriétaire a répondu passe ; la
 *    personne est ce propriétaire. Le verrou de l'application est redemandé par l'application.
 *
 * Les corps : en JSON pour le site (lu ici), en octets pour l'application (lus avant la signature
 * par app-router.ts) ; `corpsDe` lit les deux.
 */
import type { Request, Response } from "express";
import type { Device } from "./devices.js";
import type { Identity, Role } from "./roles.js";

export type PorteCoeur = "site" | "app";

export interface Demandeur {
  /** Le nom d'utilisateur du portail (site) ou le propriétaire de l'appareil (app). */
  personne: string;
  /** Pour le journal : jamais un contenu. */
  qui: string;
  depuis: "le site" | "le téléphone";
  role: Role;
  appareil?: Device;
}

type Demande = Request & { who?: Identity; role?: Role; device?: Device };

/** Le demandeur, ou undefined quand la réponse (refus) est déjà partie. */
export function demandeur(req: Request, res: Response, porte: PorteCoeur, log: (l: string) => void): Demandeur | undefined {
  const r = req as Demande;
  if (porte === "site") {
    if (!r.who || !r.role) {
      res.status(401).json({ error: "not signed in" });
      return undefined;
    }
    if (r.role.device) {
      log(`[site] ${r.who.user} (${r.role.name}): REFUSED a page of the core (device role)`);
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return undefined;
    }
    return { personne: r.who.user, qui: r.who.user, depuis: "le site", role: r.role };
  }
  const d = r.device;
  if (!d || !r.role || !r.role.admin || !d.owner) {
    log(`[app] ${d?.id ?? "?"} (${r.role?.name ?? "?"}): REFUSED a page of the core (not an admin device with an owner)`);
    res.status(403).json({ error: "not allowed" });
    return undefined;
  }
  return { personne: d.owner, qui: `« ${d.name} » (${d.owner})`, depuis: "le téléphone", role: r.role, appareil: d };
}

/**
 * Réservé au propriétaire d'Igor (réglage `proprietaire`, K2) : 503 tant qu'il n'est pas réglé,
 * 403 pour toute autre personne.
 */
export function proprietaireSeul(d: Demandeur, proprietaire: string | undefined, res: Response, log: (l: string) => void): boolean {
  if (!proprietaire) {
    res.status(503).json({ error: "propriétaire d'Igor non réglé" });
    return false;
  }
  if (d.personne !== proprietaire) {
    log(`[coeur] ${d.qui}: REFUSED (owner only)`);
    res.status(403).json({ error: "not allowed" });
    return false;
  }
  return true;
}

/** Le corps en objet JSON (site : déjà lu ; application : des octets), ou undefined. */
export function corpsDe(req: Request): Record<string, unknown> | undefined {
  const b: unknown = req.body;
  let v: unknown = b;
  if (Buffer.isBuffer(b)) {
    if (!b.length) return {};
    try {
      v = JSON.parse(b.toString("utf8"));
    } catch {
      return undefined;
    }
  }
  if (v === undefined || v === null) return {};
  return typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

/** Un identifiant pris dans l'adresse : lettres, chiffres, tirets, soulignés (80 au plus). */
export const ID_ADRESSE = /^[A-Za-z0-9_-]{1,80}$/;

/** Sans accents ni casse : pour chercher. */
export function plie(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
