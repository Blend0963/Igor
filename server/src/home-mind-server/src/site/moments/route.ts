/**
 * `GET /site/app/moment` (contrat § 4.3) : le paquet de moments de la personne (`{v: 1, a, liste}`),
 * pour le rafraîchissement de 30 min des widgets sans connexion permanente. Seulement sur la porte
 * des applications ; même droit et même quota que la météo (`droitMeteo`, 60 par minute).
 */
import type { Router } from "express";
import type { PorteCoeur } from "../coeur-acces.js";
import { PhraseQuota } from "../../llm/phrase.js";
import { droitMeteo, METEO_PAR_MINUTE } from "../meteo/routes.js";
import type { Moments } from "./moteur.js";

export interface MomentRouteDeps {
  moments: () => Pick<Moments, "pour"> | undefined;
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  parMinute?: number;
}

export function mountMoment(router: Router, deps: MomentRouteDeps, porte: PorteCoeur): void {
  if (porte !== "app") return;
  const quota = new PhraseQuota(Date.now, deps.parMinute ?? METEO_PAR_MINUTE, Number.MAX_SAFE_INTEGER);
  router.get("/moment", async (req, res) => {
    const q = droitMeteo(req, res, porte, deps.proprietaire(), deps.log, "moments");
    if (!q) return;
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
