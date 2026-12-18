/**
 * Les routes de la page « Journaux » (sur les deux portes du site, montées par `coeur.monter`) :
 *
 *   GET /journaux                 → {categories: [{nom, n, derniere, alertes}]}
 *   GET /journaux/:categorie      → {lignes: [{a, niveau, texte}]}  (les 100 dernières)
 *   GET /journaux/:categorie/texte → text/plain en pièce jointe « igor-<categorie>.txt »
 *
 * Réservé au propriétaire d'Igor (comme les Coûts) ; catégorie `^[a-z][a-z0-9-]{0,19}$` (400 sinon) ;
 * `Cache-Control: no-store`.
 */
import type { Request, Response, Router } from "express";
import { demandeur, proprietaireSeul, type PorteCoeur } from "../site/coeur-acces.js";
import type { TamponJournal } from "./tampon.js";

export interface JournauxDeps {
  tampon: Pick<TamponJournal, "categories" | "lignes">;
  proprietaire: () => string | undefined;
  log: (l: string) => void;
}

const CATEGORIE = /^[a-z][a-z0-9-]{0,19}$/;
const NIVEAUX: Record<string, string> = { info: "INFO ", warn: "AVERT", error: "ERREUR" };

export function mountJournaux(router: Router, deps: JournauxDeps, porte: PorteCoeur): void {
  const proprio = (req: Request, res: Response): boolean => {
    const d = demandeur(req, res, porte, deps.log);
    if (!d || !proprietaireSeul(d, deps.proprietaire(), res, deps.log)) return false;
    res.setHeader("Cache-Control", "no-store");
    return true;
  };
  const categorie = (req: Request, res: Response): string | undefined => {
    const c = String(req.params.categorie ?? "");
    if (!CATEGORIE.test(c)) { res.status(400).json({ error: "catégorie invalide" }); return undefined; }
    return c;
  };

  router.get("/journaux", (req, res) => {
    if (!proprio(req, res)) return;
    res.json({ categories: deps.tampon.categories() });
  });
  router.get("/journaux/:categorie", (req, res) => {
    if (!proprio(req, res)) return;
    const c = categorie(req, res);
    if (c) res.json({ lignes: deps.tampon.lignes(c) });
  });
  router.get("/journaux/:categorie/texte", (req, res) => {
    if (!proprio(req, res)) return;
    const c = categorie(req, res);
    if (!c) return;
    const texte = deps.tampon.lignes(c).map((l) => `${new Date(l.a).toISOString()} ${NIVEAUX[l.niveau] ?? "INFO "} ${l.texte}`).join("\n");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="igor-${c}.txt"`);
    res.send(texte + "\n");
  });
}
