/**
 * POST /api/phrase : la phrase d'Igor pour l'intégration Home Assistant
 * (la carte Igor Explorer dans Home Assistant passe par /api/nives/phrase,
 * qui vient ici avec le jeton de l'API). Même contrat que /site/api/igor/phrase
 * et /site/app/igor/phrase (llm/phrase.ts) : un appel au modèle sans outil,
 * sans conversation ni mémoire. `user` (facultatif, l'utilisateur de Home
 * Assistant) ne sert qu'au quota.
 */

import { Router, type Request, type Response } from "express";
import { answerPhrase, type Phrase, type PhraseQuota } from "../llm/phrase.js";

export function createPhraseRouter(say: Phrase | undefined, quota: PhraseQuota, log: (line: string) => void = (l) => console.log(l)): Router {
  const router = Router();
  router.post("/phrase", async (req: Request, res: Response) => {
    if (!say) {
      res.status(503).json({ ok: false, error: "igor unavailable" });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    const user = typeof body?.user === "string" && /^[A-Za-z0-9_.@-]{1,64}$/.test(body.user) ? body.user : "ha";
    const said = await answerPhrase(say, quota, `ha:${user}`, body);
    log(`[phrase] home assistant (${user}): ${said.status}`);
    res.status(said.status).json(said.body);
  });
  return router;
}
