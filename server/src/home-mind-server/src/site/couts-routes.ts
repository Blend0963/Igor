/**
 * Les routes de la page « Coûts » (contrat K6), pour le navigateur (`/site/api/couts`) et pour
 * l'application (`/site/app/couts`, appareil administrateur signé). Propriétaire d'Igor seulement.
 *
 *   GET /couts?mois=YYYY-MM     le mois (par défaut, celui en cours)
 *   PUT /couts/alerte           { eur: <nombre> | null }
 *   GET /couts/tarifs           les tarifs utilisés (euros par million de jetons)
 *   PUT /couts/tarifs           { tarifs: { <modèle>: [entrée, sortie] | null } } ou { tarifs: [ { modele, entree, sortie } ] }
 */
import { json, type NextFunction, type Request, type Response, type Router } from "express";
import { z } from "zod";
import { corpsDe, demandeur, proprietaireSeul, type Demandeur, type PorteCoeur } from "./coeur-acces.js";
import { MODELE_NOM, type Compteur, type ReglagesCouts } from "./couts.js";
import { localParts } from "../jobs/scheduler.js";

export const COUTS_CORPS_MAX = 16 * 1024;

export interface CoutsDeps {
  compteur: Compteur;
  reglages: ReglagesCouts;
  proprietaire: () => string | undefined;
  fuseau?: () => string;
  log: (line: string) => void;
}

const prix = z.number().finite().min(0).max(1000);
const alerteSchema = z.object({ eur: z.number().finite().positive().max(100_000).nullable() }).strict();
/**
 * Deux formes, la même chose : l'objet `{ <modèle>: [entrée, sortie] | null }` (la page du site) ou
 * la liste `[{ modele, entree, sortie }]` (l'application, la forme de la réponse du GET).
 */
const ligneTarif = z.object({ modele: z.string().regex(MODELE_NOM), entree: prix, sortie: prix }).strict();
const tarifsSchema = z
  .object({
    tarifs: z.union([
      z.record(z.string().regex(MODELE_NOM), z.tuple([prix, prix]).nullable()).refine((t) => Object.keys(t).length <= 50),
      z.array(ligneTarif).max(50).transform((l) => Object.fromEntries(l.map((x) => [x.modele, [x.entree, x.sortie] as [number, number]]))),
    ]),
  })
  .strict();

export function mountCouts(router: Router, deps: CoutsDeps, porte: PorteCoeur): void {
  const log = deps.log;
  if (porte === "site") router.use("/couts", json({ limit: COUTS_CORPS_MAX }));
  const proprio = (req: Request, res: Response): Demandeur | undefined => {
    const d = demandeur(req, res, porte, log);
    if (!d || !proprietaireSeul(d, deps.proprietaire(), res, log)) return undefined;
    return d;
  };
  const corps = (req: Request, res: Response) => {
    const b = corpsDe(req);
    if (!b) res.status(400).json({ error: "requête illisible" });
    return b;
  };
  const moisCourant = () => {
    const p = localParts(new Date(), deps.fuseau?.() || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    return `${p.y}-${String(p.m).padStart(2, "0")}`;
  };

  router.get("/couts", (req, res) => {
    if (!proprio(req, res)) return;
    const mois = typeof req.query.mois === "string" ? req.query.mois : moisCourant();
    try {
      res.json(deps.compteur.mois(mois));
    } catch {
      res.status(400).json({ error: "mois attendu : AAAA-MM" });
    }
  });

  router.get("/couts/tarifs", (req, res) => {
    if (!proprio(req, res)) return;
    res.json(deps.compteur.tarifs());
  });

  router.put("/couts/alerte", async (req, res) => {
    const d = proprio(req, res);
    const b = d && corps(req, res);
    if (!d || !b) return;
    const lu = alerteSchema.safeParse(b);
    if (!lu.success) {
      res.status(400).json({ error: "un montant en euros (positif) ou null" });
      return;
    }
    try {
      await deps.compteur.changerAlerte(lu.data.eur, d.qui);
      res.json({ alerte: lu.data.eur });
    } catch {
      res.status(502).json({ error: "le réglage n'a pas été enregistré" });
    }
  });

  router.put("/couts/tarifs", async (req, res) => {
    const d = proprio(req, res);
    const b = d && corps(req, res);
    if (!d || !b) return;
    const lu = tarifsSchema.safeParse(b);
    if (!lu.success) {
      res.status(400).json({ error: "tarifs : { modèle: [entrée, sortie] } en euros par million de jetons" });
      return;
    }
    try {
      await deps.compteur.changerTarifs(lu.data.tarifs as Record<string, [number, number] | null>, d.qui);
      res.json(deps.compteur.tarifs());
    } catch {
      res.status(502).json({ error: "le réglage n'a pas été enregistré" });
    }
  });

  router.use("/couts", (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "trop gros" : "requête illisible" });
  });
}
