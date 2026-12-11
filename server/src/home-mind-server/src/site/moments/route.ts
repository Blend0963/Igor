/**
 * Les routes du widget vivant, sur la porte des applications seulement :
 *
 *   GET  /site/app/moment  → le paquet v2 du téléphone (`{v: 2, a, liste, meteo, cases}`, contrat de
 *        `cases.ts`), pour le rafraîchissement de 30 min des widgets sans connexion permanente. Le droit
 *        de la météo (`droitMeteo`) ET le même critère que l'envoi de l'événement : un rôle
 *        `phone: "tout"` (403 `not allowed` sinon) ; 60 par minute et 5 000 par jour par appareil.
 *   POST /site/app/resume  → `{ok: true}` : le résumé du téléphone (`resume.ts`, zod strict, corps
 *        ≤ 4 Ko, 413 au-delà) ; seulement un appareil avec propriétaire dont le rôle a `phone: "tout"`
 *        (403) ; 12 envois par minute (429 `too soon`). Gardé en mémoire 2 h ; le journal dit
 *        « résumé reçu », jamais une valeur, un prénom ni la personne.
 */
import type { Request, Router } from "express";
import type { Device } from "../devices.js";
import type { Role } from "../roles.js";
import { corpsDe, type PorteCoeur } from "../coeur-acces.js";
import { PhraseQuota } from "../../llm/phrase.js";
import { droitMeteo, AUTRES_PAR_MINUTE, PAR_JOUR } from "../meteo/routes.js";
import type { Moments } from "./moteur.js";
import { RESUME_CORPS_MAX, RESUME_PAR_MINUTE, resumeSchema } from "./resume.js";

export interface MomentRouteDeps {
  moments: () => Pick<Moments, "pour" | "recevoirResume"> | undefined;
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  parMinute?: number;
  now?: () => number;
}

type Demande = Request & { role?: Role; device?: Device };

export function mountMoment(router: Router, deps: MomentRouteDeps, porte: PorteCoeur): void {
  if (porte !== "app") return;
  const now = deps.now ?? Date.now;
  const quota = new PhraseQuota(now, deps.parMinute ?? AUTRES_PAR_MINUTE, PAR_JOUR);
  const quotaResume = new PhraseQuota(now, RESUME_PAR_MINUTE, 24 * 60 * RESUME_PAR_MINUTE);
  router.get("/moment", async (req, res) => {
    const q = droitMeteo(req, res, porte, deps.proprietaire(), deps.log, "moments");
    if (!q) return;
    if ((req as Demande).role?.phone !== "tout") {
      deps.log(`[moments] ${q.qui}: REFUSED (not a phone of Igor)`);
      return void res.status(403).json({ ok: false, error: "not allowed" });
    }
    if (!quota.take(q.cle)) return void res.status(429).json({ ok: false, error: "too soon" });
    const m = deps.moments();
    if (!m) return void res.status(503).json({ ok: false, error: "non réglé" });
    try {
      res.json(await m.pour(q.personne, (req as Demande).device?.id));
    } catch {
      res.status(503).json({ ok: false, error: "indisponible" });
    }
  });

  router.post("/resume", (req, res) => {
    const r = req as Demande;
    const d = r.device;
    if (!d || !d.owner || r.role?.phone !== "tout") {
      deps.log("[moments] résumé refusé (pas un téléphone d'Igor)");
      return void res.status(403).json({ ok: false, error: "not allowed" });
    }
    if (Buffer.isBuffer(req.body) && req.body.length > RESUME_CORPS_MAX) return void res.status(413).json({ ok: false, error: "trop gros" });
    if (!quotaResume.take(`appareil:${d.id}`)) return void res.status(429).json({ ok: false, error: "too soon" });
    const lu = resumeSchema.safeParse(corpsDe(req));
    if (!lu.success) return void res.status(400).json({ ok: false, error: "requête refusée" });
    const m = deps.moments();
    if (!m) return void res.status(503).json({ ok: false, error: "non réglé" });
    m.recevoirResume(d, lu.data);
    res.json({ ok: true });
  });
}
