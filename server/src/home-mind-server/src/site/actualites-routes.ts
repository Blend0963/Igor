/**
 * Les actualités générales pour l'onglet « Actualités » de l'application (16 décembre 2026 : deux onglets distincts,
 * « Bourse » et « Actualités »), sur les deux portes du site, montées par `coeur.monter` :
 *
 *   GET /actualites → { ok, themes: [{ id, nom, titres: [{ titre, quand (ISO | null), source, lien (https | null) }] }] }
 *
 * Les mêmes flux que l'encart du mur (`actualites_flux` : par défaut l'AFP, France Info et L'Équipe), mais avec le
 * lien de chaque titre, que l'application ouvre dans le navigateur (le mur, lui, n'ouvre rien). Droit de lecture :
 * celui de la météo et de la bourse ; 60 demandes par minute et 5 000 par jour. Tout en panne : 502.
 */
import type { Request, Response, Router } from "express";
import type { PorteCoeur } from "./coeur-acces.js";
import { PhraseQuota } from "../llm/phrase.js";
import { droitMeteo } from "./meteo/routes.js";
import { actualites as lireActualites, lireReglageFlux, type ResultatActualites } from "../sources/actualites.js";
import { nomDuTheme } from "./mur/actualites-mur.js";

export const TITRES_APP = 12;
export const ACTUALITES_PAR_MINUTE = 60;
export const ACTUALITES_PAR_JOUR = 5_000;

export interface ActualitesRoutesDeps {
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  now?: () => number;
  /** Essais : les titres d'un thème. */
  actualites?: (o: { theme: string; nombre: number }) => Promise<ResultatActualites>;
}

const lienHttps = (l: string): string | null => (/^https:\/\/[^\s]+$/i.test(l) ? l : null);

export function mountActualites(router: Router, deps: ActualitesRoutesDeps, porte: PorteCoeur): void {
  const quota = new PhraseQuota(deps.now ?? Date.now, ACTUALITES_PAR_MINUTE, ACTUALITES_PAR_JOUR);
  const lire = deps.actualites ?? ((o) => lireActualites(o));
  router.get("/actualites", async (req: Request, res: Response) => {
    const q = droitMeteo(req, res, porte, deps.proprietaire(), deps.log, "actualites");
    if (!q) return;
    if (!quota.take(q.cle)) return void res.status(429).json({ ok: false, error: "too soon" });
    res.setHeader("Cache-Control", "no-store");
    const ids = [...new Set(lireReglageFlux(process.env.ACTUALITES_FLUX).flux.map((f) => f.theme))];
    const lus = await Promise.all(ids.map(async (id) => ({ id, r: await lire({ theme: id, nombre: TITRES_APP }).catch(() => ({ error: "x" }) as ResultatActualites) })));
    const themes = lus.flatMap(({ id, r }) => ("titres" in r && r.titres.length
      ? [{ id, nom: nomDuTheme(id), titres: r.titres.slice(0, TITRES_APP).map((t) => ({ titre: t.titre, quand: t.quand, source: t.source, lien: lienHttps(t.lien) })) }]
      : []));
    if (!themes.length) return void res.status(502).json({ ok: false, error: "actualités indisponibles" });
    res.json({ ok: true, themes });
  });
}
