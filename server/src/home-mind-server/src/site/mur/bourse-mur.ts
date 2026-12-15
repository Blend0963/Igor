/**
 * L'onglet « Bourse » du mur (croquis 137) : mur clé présente seulement (la garde de ecrans.ts).
 *
 *   GET /toile/bourse → { valeurs: [{ nom, symbole, cours, devise, variation_pct, ouvert, mini: number[] ≤ 48 }],
 *                         introuvables: [nom], graphique: "courbe" | "bougies", note }
 *   GET /toile/bourse/serie?nom=&periode=jour|semaine|mois|an → la série (sources/bourse-serie.ts)
 *
 * Les valeurs suivies viennent du réglage `bourse_valeurs` (8 au plus), le graphique de `bourse_graphique`.
 * 30 lectures par minute par appareil (429). Tout en panne : 502. Des cours indicatifs, jamais un conseil.
 */
import type { Request, Response, Router } from "express";
import type { Role } from "../roles.js";
import { serieBourse, estPeriodeBourse, type SerieBourse } from "../../sources/bourse-serie.js";

export const VALEURS_MAX = 8;
export const MINI_MAX = 48;
export const LECTURES_PAR_MINUTE = 30;
export const NOTE_BOURSE = "Cours indicatifs de Yahoo Finance, parfois différés. Pas un conseil.";
const PAR_DEFAUT = ["CAC 40", "S&P 500", "bitcoin"];

export interface DepsBourseMur {
  garde: (req: Request, res: Response) => { role: Role; appareil: string } | undefined;
  /** La série d'un nom (essais) ; absent : sources/bourse-serie.ts. */
  serie?: (nom: string, periode: string) => Promise<SerieBourse | { erreur: string }>;
  now?: () => number;
}

/** Les valeurs suivies, lues dans l'environnement (réglage `bourse_valeurs`, une liste séparée par des virgules). */
export function valeursSuivies(brut: string | undefined): string[] {
  if (brut === undefined) return [...PAR_DEFAUT];
  const v = [...new Set(brut.split(/[,\n]/).map((s) => s.trim()).filter((s) => s && s.length <= 40))];
  return v.slice(0, VALEURS_MAX);
}

/** Au plus n clôtures, prises à pas réguliers, la dernière toujours gardée. */
export function echantillon(valeurs: readonly number[], n = MINI_MAX): number[] {
  if (valeurs.length <= n) return [...valeurs];
  const pas = (valeurs.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => valeurs[Math.round(i * pas)]);
}

export function monterBourse(router: Router, d: DepsBourseMur): void {
  const lire = d.serie ?? ((nom, periode) => serieBourse(nom, periode));
  const now = d.now ?? Date.now;
  const lectures = new Map<string, number[]>();
  const quota = (appareil: string, res: Response): boolean => {
    const t = now();
    const l = (lectures.get(appareil) ?? []).filter((x) => t - x < 60_000);
    if (l.length >= LECTURES_PAR_MINUTE) {
      res.status(429).json({ error: "too soon" });
      return false;
    }
    l.push(t);
    lectures.set(appareil, l);
    if (lectures.size > 100) lectures.clear();
    return true;
  };

  router.get("/toile/bourse", async (req: Request, res: Response) => {
    const g = d.garde(req, res);
    if (!g || !quota(g.appareil, res)) return;
    res.setHeader("Cache-Control", "no-store");
    const noms = valeursSuivies(process.env.BOURSE_VALEURS);
    const lus = await Promise.all(noms.map(async (nom) => ({ nom, r: await lire(nom, "jour").catch(() => ({ erreur: "x" })) })));
    const valeurs = lus.flatMap(({ r }) => ("erreur" in r ? [] : [{
      nom: r.nom, symbole: r.symbole, cours: r.cours, devise: r.devise, variation_pct: r.variation_pct, ouvert: r.ouvert,
      mini: echantillon(r.points.map((p) => p.c)),
    }]));
    const introuvables = lus.filter(({ r }) => "erreur" in r).map(({ nom }) => nom);
    if (!valeurs.length && noms.length) {
      res.status(502).json({ error: "cours indisponibles" });
      return;
    }
    res.json({ valeurs, introuvables, graphique: process.env.BOURSE_GRAPHIQUE === "bougies" ? "bougies" : "courbe", note: NOTE_BOURSE });
  });

  router.get("/toile/bourse/serie", async (req: Request, res: Response) => {
    const g = d.garde(req, res);
    if (!g) return;
    const nom = typeof req.query.nom === "string" ? req.query.nom.trim() : "";
    const periode = req.query.periode;
    if (!nom || nom.length > 40 || !estPeriodeBourse(periode)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!quota(g.appareil, res)) return;
    res.setHeader("Cache-Control", "no-store");
    const r = await lire(nom, periode).catch(() => ({ erreur: "cours indisponibles" }));
    if ("erreur" in r) {
      res.status(r.erreur === "valeur inconnue" ? 404 : 502).json({ error: r.erreur });
      return;
    }
    res.json({ ...r, note: NOTE_BOURSE });
  });
}
