/**
 * Les routes du mur pour la maison qui écoute (contrat du plan du 21 décembre 2026), montées sous
 * `/site/app/mur/api` avec la toile (même garde : le rôle effectif `wall`, donc la clé en place) :
 *   POST /toile/arreter                           → {ok: true} : annule la génération en cours, met `arreter` en file
 *   POST /toile/ecouter {actif}                   → {ok: true} : l'oreille prend la phrase qui suit (ou y renonce) ;
 *     409 {erreur: "sourdine" | "invite" | "sans_oreille"} quand elle ne le peut pas
 *   POST /toile/sourdine {active, duree?}         → {ok, sourdine} ; duree : "toujours" | "1h" | "demain7h"
 *   POST /toile/invite {actif: true}              → {ok, actif} ; {actif: false} → 403 {erreur: "seul_le_telephone"}
 * Les champs `sourdine`, `invite`, `seul`, `locuteur` de `GET /toile/etat` viennent de MaisonEcoute.etatMur
 * (site/toile-routes.ts, `etatMaison`).
 */
import express, { Router, type Request, type Response } from "express";
import type { Role } from "../roles.js";
import type { MaisonEcoute } from "./maison.js";
import { corpsEcouter, corpsInvite, corpsSourdine } from "./corps.js";

type AvecRole = Request & { role?: Role };
const estMur = (role: Role | undefined): boolean => !!role && (role as { wall?: boolean }).wall === true;

export function createMaisonMurRouter(o: { maison: MaisonEcoute; log?: (l: string) => void }): Router {
  const router = Router();
  const corps = express.json({ limit: "1kb" });
  // Un arrêt, une sourdine, un mode : 30 par minute au plus (un doigt qui insiste ne fait rien de plus).
  const gestes: number[] = [];
  const garde = (req: AvecRole, res: Response): boolean => {
    res.setHeader("Cache-Control", "no-store");
    if (!estMur(req.role)) {
      res.status(403).json({ error: "not allowed" });
      return false;
    }
    const t = Date.now();
    while (gestes.length && t - gestes[0] > 60_000) gestes.shift();
    if (gestes.length >= 30) {
      res.status(429).json({ error: "too soon" });
      return false;
    }
    gestes.push(t);
    return true;
  };

  router.post("/toile/arreter", corps, (req: AvecRole, res: Response) => {
    if (!garde(req, res)) return;
    o.maison.arreter("mur");
    res.json({ ok: true });
  });

  router.post("/toile/ecouter", corps, (req: AvecRole, res: Response) => {
    if (!garde(req, res)) return;
    const lu = corpsEcouter.safeParse(req.body ?? {});
    if (!lu.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const erreur = o.maison.ecouter(lu.data.actif);
    if (erreur) {
      res.status(409).json({ erreur });
      return;
    }
    res.json({ ok: true });
  });

  router.post("/toile/sourdine", corps, (req: AvecRole, res: Response) => {
    if (!garde(req, res)) return;
    const lu = corpsSourdine.safeParse(req.body ?? {});
    if (!lu.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const sourdine = o.maison.reglerSourdine(lu.data.active, lu.data.duree, "bouton");
    res.json({ ok: true, sourdine });
  });

  router.post("/toile/invite", corps, (req: AvecRole, res: Response) => {
    if (!garde(req, res)) return;
    const lu = corpsInvite.safeParse(req.body ?? {});
    if (!lu.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const r = o.maison.reglerInvite(lu.data.actif, "mur");
    if (!r.ok) {
      res.status(403).json({ erreur: r.erreur });
      return;
    }
    res.json(r);
  });

  return router;
}
