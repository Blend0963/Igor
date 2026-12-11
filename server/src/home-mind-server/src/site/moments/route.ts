/**
 * `GET /site/app/moment` (contrat § 4.3) : le paquet de moments de la personne (`{v: 1, a, liste}`),
 * pour le rafraîchissement de 30 min des widgets sans connexion permanente. Seulement sur la porte
 * des applications ; le droit de la météo (`droitMeteo`) ET le même critère que l'envoi de l'événement :
 * un rôle `phone: "tout"` (403 `not allowed` sinon) ; 60 par minute et 5 000 par jour par appareil.
 */
import type { Request, Router } from "express";
import type { Role } from "../roles.js";
import type { PorteCoeur } from "../coeur-acces.js";
import { PhraseQuota } from "../../llm/phrase.js";
import { droitMeteo, AUTRES_PAR_MINUTE, PAR_JOUR } from "../meteo/routes.js";
import type { Moments } from "./moteur.js";

export interface MomentRouteDeps {
  moments: () => Pick<Moments, "pour"> | undefined;
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  parMinute?: number;
}

export function mountMoment(router: Router, deps: MomentRouteDeps, porte: PorteCoeur): void {
  if (porte !== "app") return;
  const quota = new PhraseQuota(Date.now, deps.parMinute ?? AUTRES_PAR_MINUTE, PAR_JOUR);
  router.get("/moment", async (req, res) => {
    const q = droitMeteo(req, res, porte, deps.proprietaire(), deps.log, "moments");
    if (!q) return;
    if ((req as Request & { role?: Role }).role?.phone !== "tout") {
      deps.log(`[moments] ${q.qui}: REFUSED (not a phone of Igor)`);
      return void res.status(403).json({ ok: false, error: "not allowed" });
    }
    if (!quota.take(q.cle)) return void res.status(429).json({ ok: false, error: "too soon" });
    const m = deps.moments();
    if (!m) return void res.status(503).json({ ok: false, error: "non réglé" });
    try {
      res.json(await m.pour(q.personne));
    } catch {
      res.status(503).json({ ok: false, error: "indisponible" });
    }
  });
}
