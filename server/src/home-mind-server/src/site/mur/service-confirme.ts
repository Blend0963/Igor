/**
 * L'ancienne route `/service` de l'API du site, servie au mur (cartes Lovelace dessinées par la toile) : elle passe
 * par la même confirmation que les boutons ⚡ (lourdes.ts). Une action lourde (alarme, serrure, portail, garage,
 * arrêt d'une machine…) sans `confirme: true` répond 409 `{ok: false, confirmer: "…?"}` ; la page (site-hass.js)
 * montre la question et renvoie la même demande avec `confirme: true`. Le reste du chemin (droits du rôle,
 * X-Igor-Site, entités protégées) est celui de site/router.ts, inchangé.
 */
import { json, Router, type Request, type Response, type NextFunction } from "express";
import { questionLourde } from "./lourdes.js";

export function serviceConfirme(): Router {
  const r = Router();
  r.post("/service", json({ limit: "16kb" }), (req: Request, res: Response, next: NextFunction) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      next();
      return;
    }
    const confirme = body.confirme === true;
    delete body.confirme;
    const service = typeof body.service === "string" ? body.service : "";
    const ids = (Array.isArray(body.entity_id) ? body.entity_id : body.entity_id === undefined ? [] : [body.entity_id]).filter((e): e is string => typeof e === "string");
    const question = service.includes(".") ? questionLourde({ service, entites: ids }) : undefined;
    if (question && !confirme) {
      res.status(409).json({ ok: false, confirmer: question });
      return;
    }
    next();
  });
  return r;
}
