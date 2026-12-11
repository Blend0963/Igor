/**
 * POST /api/musique : la reconnaissance musicale pour Home Assistant (l'oreille EAR passe par
 * la vue nives /api/nives/musique, qui vient ici avec le jeton de Home Assistant). Même contrat
 * que /site/app/igor/musique (musique/service.ts) ; `user` (facultatif, l'utilisateur de Home
 * Assistant) ne sert qu'au quota (`ha:<user>`) et n'est pas passé au contrat.
 *
 * Une musique trouvée est rangée chez le propriétaire d'Igor (`proprietaire`), appareil « maison » (la voix
 * de la maison est rangée chez lui, comme Assist) ; sans propriétaire réglé, rien n'est rangé. La réponse
 * reste celle d'avant : jamais `reconnue` (la voix de la maison répond comme aujourd'hui).
 */
import { Router, type Request, type Response } from "express";
import type { Musique } from "../musique/service.js";

const USER = /^[A-Za-z0-9_.@-]{1,64}$/;

export function createMusiqueRouter(musique: Musique, _log: (line: string) => void = (l) => console.log(l), o: { proprietaire?: () => string | undefined } = {}): Router {
  const router = Router();
  router.post("/musique", async (req: Request, res: Response) => {
    let corps: unknown = req.body;
    let user = "ha";
    if (corps && typeof corps === "object" && !Array.isArray(corps) && Object.prototype.hasOwnProperty.call(corps, "user")) {
      const { user: u, ...reste } = corps as Record<string, unknown>;
      if (typeof u === "string" && USER.test(u)) user = u;
      corps = reste;
    }
    // Le journal est celui du service : qui, le statut, la durée ; jamais le titre.
    const proprietaire = o.proprietaire?.();
    const r = await musique.identifie(`ha:${user}`, corps, `home assistant (${user})`, proprietaire ? { personne: proprietaire, appareil: "maison" } : undefined);
    const { reconnue: _rangee, ...corpsRendu } = r.body as Record<string, unknown>;
    res.status(r.status).json(corpsRendu);
  });
  return router;
}
