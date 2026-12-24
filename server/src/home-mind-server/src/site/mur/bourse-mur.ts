/**
 * L'onglet « Bourse » du mur (croquis 137, puis 138) : mur clé présente seulement (la garde de ecrans.ts).
 *
 *   GET /toile/bourse → { valeurs: [{ nom, symbole, cours, devise, variation_pct, ouvert, mini: number[] ≤ 48,
 *                         valeur_du? (un fonds : le jour de sa valeur) }],
 *                         introuvables: [nom], favoris: [valeur gardée], graphique: "courbe" | "bougies",
 *                         periodes: [[clé, libellé]], plus_suivis: [nom], note }
 *   GET /toile/bourse/serie?nom=&periode=jour|3jours|semaine|mois|6mois|an|5ans → la série (sources/bourse-serie.ts)
 *   GET /toile/bourse/chercher?q= → { resultats: [{ valeur, nom, place, type }] } (sources/bourse-recherche.ts)
 *   PUT /toile/bourse/valeurs { valeurs: [≤ 8] } → { favoris } : mur du propriétaire d'Igor seulement (403 sinon),
 *       écrit le réglage `bourse_valeurs` (le même pour le mur, l'application et le widget).
 *
 * Les valeurs suivies viennent du réglage `bourse_valeurs` (8 au plus), le graphique de `bourse_graphique`.
 * 30 lectures par minute par appareil (429). Tout en panne : 502. Des cours indicatifs, jamais un conseil.
 */
import type { Request, Response, Router } from "express";
import type { Role } from "../roles.js";
import express from "express";
import { serieBourse, estPeriodeBourse, LIBELLES_PERIODES, type SerieBourse } from "../../sources/bourse-serie.js";
import { chercherValeurs, favorisValides, PLUS_SUIVIS, type ResultatValeur } from "../../sources/bourse-recherche.js";

export const VALEURS_MAX = 8;
export const MINI_MAX = 48;
// La courbe du portefeuille lit une série par ligne (huit au plus) à chaque période ; les séries sont gardées par le cœur.
export const LECTURES_PAR_MINUTE = 90;
export const NOTE_BOURSE = "Cours indicatifs de Yahoo Finance, parfois différés ; fonds non cotés : Boursorama. Pas un conseil.";
const PAR_DEFAUT = ["CAC 40", "S&P 500", "bitcoin"];

export interface DepsBourseMur {
  garde: (req: Request, res: Response) => { role: Role; appareil: string } | undefined;
  /** La série d'un nom (essais) ; absent : sources/bourse-serie.ts. */
  serie?: (nom: string, periode: string) => Promise<SerieBourse | { erreur: string }>;
  /** La recherche (essais) ; absent : sources/bourse-recherche.ts. */
  chercher?: (q: string) => Promise<ResultatValeur[] | { erreur: string }>;
  /** Écrit les favoris dans le réglage `bourse_valeurs` ; absent : 503. */
  ecrireFavoris?: (valeurs: string[], par: string) => Promise<void>;
  /** Le mur du propriétaire d'Igor (seul à changer les favoris). */
  proprietaireDIgor?: (appareil: string) => boolean;
  now?: () => number;
}

type Lecteur = (nom: string, periode: string) => Promise<SerieBourse | { erreur: string }>;
export type LigneListe = { nom: string; symbole: string; cours: number; devise: string; variation_pct: number | null; ouvert: boolean; mini: number[]; valeur_du?: string };

/** La liste des favoris avec leur cours du jour et leur petite courbe (mur et application). */
export async function lireListeBourse(lire: Lecteur): Promise<{ favoris: string[]; valeurs: LigneListe[]; introuvables: string[] }> {
  const favoris = valeursSuivies(process.env.BOURSE_VALEURS);
  const lus = await Promise.all(favoris.map(async (nom) => ({ nom, r: await lire(nom, "jour").catch(() => ({ erreur: "x" })) })));
  const valeurs = lus.flatMap(({ r }) => ("erreur" in r ? [] : [{
    nom: r.nom, symbole: r.symbole, cours: r.cours, devise: r.devise, variation_pct: r.variation_pct, ouvert: r.ouvert,
    mini: echantillon(r.points.map((p) => p.c)), ...(r.valeur_du ? { valeur_du: r.valeur_du } : {}),
  }]));
  return { favoris, valeurs, introuvables: lus.filter(({ r }) => "erreur" in r).map(({ nom }) => nom) };
}

/** Ce que l'écran Bourse affiche en plus de la liste (mur et application). */
export const extraBourse = () => ({
  graphique: process.env.BOURSE_GRAPHIQUE === "bougies" ? "bougies" : "courbe",
  periodes: LIBELLES_PERIODES, plus_suivis: PLUS_SUIVIS, note: NOTE_BOURSE,
});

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
    const { favoris, valeurs, introuvables } = await lireListeBourse(lire);
    if (!valeurs.length && favoris.length) {
      res.status(502).json({ error: "cours indisponibles" });
      return;
    }
    res.json({ valeurs, introuvables, favoris, ...extraBourse() });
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

  router.get("/toile/bourse/chercher", async (req: Request, res: Response) => {
    const g = d.garde(req, res);
    if (!g) return;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q || q.length > 40) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!quota(g.appareil, res)) return;
    res.setHeader("Cache-Control", "no-store");
    const r = await (d.chercher ?? ((x) => chercherValeurs(x)))(q).catch(() => ({ erreur: "recherche indisponible" }));
    if ("erreur" in r) {
      res.status(502).json({ error: r.erreur });
      return;
    }
    res.json({ resultats: r });
  });

  router.put("/toile/bourse/valeurs", express.json({ limit: "2kb" }), async (req: Request, res: Response) => {
    const g = d.garde(req, res);
    if (!g) return;
    if (!d.proprietaireDIgor?.(g.appareil)) {
      res.status(403).json({ error: "réservé au propriétaire d'Igor" });
      return;
    }
    const favoris = favorisValides((req.body as { valeurs?: unknown } | undefined)?.valeurs);
    if (!favoris) {
      res.status(400).json({ error: "liste refusée" });
      return;
    }
    if (!d.ecrireFavoris) {
      res.status(503).json({ error: "réglages indisponibles" });
      return;
    }
    if (!quota(g.appareil, res)) return;
    try {
      await d.ecrireFavoris(favoris, `mur ${g.appareil.slice(0, 8)}`);
    } catch {
      res.status(500).json({ error: "favoris non enregistrés" });
      return;
    }
    res.json({ favoris });
  });
}
