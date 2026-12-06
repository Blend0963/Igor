/**
 * POST /api/musique : la reconnaissance musicale pour Home Assistant (l'oreille EAR passe par
 * la vue nives /api/nives/musique, qui vient ici avec le jeton de Home Assistant). Même contrat
 * que /site/app/igor/musique (musique/service.ts) ; `user` (facultatif, l'utilisateur de Home
 * Assistant) ne sert qu'au quota (`ha:<user>`) et n'est pas passé au contrat.
 */
import { Router, type Request, type Response } from "express";
import type { Musique } from "../musique/service.js";

const USER = /^[A-Za-z0-9_.@-]{1,64}$/;

export function createMusiqueRouter(musique: Musique, _log: (line: string) => void = (l) => console.log(l)): Router {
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
    const r = await musique.identifie(`ha:${user}`, corps, `home assistant (${user})`);
    res.status(r.status).json(r.body);
  });
  return router;
}
