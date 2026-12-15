/**
 * L'encart « Actualités » de l'accueil du mur (chantier « IA locale », lot 1) : GET /toile/actualites, mur clé présente
 * seulement (la garde de ecrans.ts). Un onglet par thème des flux réglés (`actualites_flux` : par défaut les dépêches
 * de l'AFP, France Info et le sport), 6 titres au plus chacun, du plus récent au plus ancien, relevés par le cœur
 * (sources/actualites.ts : cache de 15 minutes, dernière lecture gardée en cas de panne).
 *
 *   → { themes: [{ id, nom, titres: [{ titre, quand (ISO | null), source }] }] }
 *
 * Aucun lien ne va au mur : il montre des titres, il n'ouvre rien. Tout en panne : 502.
 */
import type { Request, Response, Router } from "express";
import type { Role } from "../roles.js";
import { actualites as lireActualites, lireReglageFlux, type ResultatActualites } from "../../sources/actualites.js";

export const TITRES_PAR_THEME = 6;
const NOMS: Record<string, string> = { afp: "AFP", general: "France Info", sport: "Sport" };

export const nomDuTheme = (id: string): string => NOMS[id] ?? (id.charAt(0).toUpperCase() + id.slice(1));

export interface DepsActualitesMur {
  garde: (req: Request, res: Response) => { role: Role; appareil: string } | undefined;
  /** Les titres d'un thème (essais) ; absent : sources/actualites.ts. */
  actualites?: (o: { theme: string; nombre: number }) => Promise<ResultatActualites>;
}

export function monterActualites(router: Router, d: DepsActualitesMur): void {
  const lire = d.actualites ?? ((o) => lireActualites(o));
  router.get("/toile/actualites", async (req: Request, res: Response) => {
    if (!d.garde(req, res)) return;
    res.setHeader("Cache-Control", "no-store");
    const ids = [...new Set(lireReglageFlux(process.env.ACTUALITES_FLUX).flux.map((f) => f.theme))];
    const lus = await Promise.all(ids.map(async (id) => ({ id, r: await lire({ theme: id, nombre: TITRES_PAR_THEME }).catch(() => ({ error: "x" }) as ResultatActualites) })));
    const themes = lus.flatMap(({ id, r }) => ("titres" in r && r.titres.length
      ? [{ id, nom: nomDuTheme(id), titres: r.titres.slice(0, TITRES_PAR_THEME).map((t) => ({ titre: t.titre, quand: t.quand, source: t.source })) }]
      : []));
    if (!themes.length) {
      res.status(502).json({ error: "actualités indisponibles" });
      return;
    }
    res.json({ themes });
  });
}
