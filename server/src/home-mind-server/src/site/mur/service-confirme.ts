/**
 * L'ancienne route `/service` de l'API du site, servie au mur (cartes Lovelace dessinées par la toile) : elle passe
 * par la même confirmation que les boutons ⚡ (lourdes.ts). Une action lourde (alarme, serrure, portail, garage,
 * arrêt d'une machine…) sans `confirme: true` répond 409 `{ok: false, confirmer: "…?"}` ; la page (site-hass.js)
 * montre la question et renvoie la même demande avec `confirme: true` et le `nonce` de la réponse (30 s, à usage
 * unique, lié à cette demande précise et à ce mur) : sans lui, la question est reposée. Le reste du chemin (droits du rôle,
 * X-Igor-Site, entités protégées) est celui de site/router.ts, inchangé.
 */
import { json, Router, type Request, type Response, type NextFunction } from "express";
import { createHash, randomBytes } from "node:crypto";
import { questionLourde } from "./lourdes.js";

export const DUREE_NONCE_MS = 30_000;
const NONCES_MAX = 500;

export function serviceConfirme(now: () => number = Date.now): Router {
  const r = Router();
  // nonce → l'empreinte de la demande confirmée (mur, service, entités, données) et son expiration.
  const nonces = new Map<string, { empreinte: string; expire: number }>();
  const empreinte = (mur: string, corps: Record<string, unknown>) =>
    createHash("sha256").update(JSON.stringify([mur, corps.service, corps.entity_id ?? null, corps.data ?? null])).digest("base64url");
  r.post("/service", json({ limit: "16kb" }), (req: Request, res: Response, next: NextFunction) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      next();
      return;
    }
    const confirme = body.confirme === true;
    const nonceRecu = body.nonce;
    delete body.confirme;
    delete body.nonce;
    const mur = String(res.locals?.murDevice ?? "?");
    const service = typeof body.service === "string" ? body.service : "";
    const ids = (Array.isArray(body.entity_id) ? body.entity_id : body.entity_id === undefined ? [] : [body.entity_id]).filter((e): e is string => typeof e === "string");
    const question = service.includes(".") ? questionLourde({ service, entites: ids, toucher: true }) : undefined;
    if (question) {
      const t = now();
      for (const [k, v] of nonces) if (v.expire <= t) nonces.delete(k);
      const lu = typeof nonceRecu === "string" ? nonces.get(nonceRecu) : undefined;
      if (typeof nonceRecu === "string") nonces.delete(nonceRecu);
      if (!(confirme && lu && lu.expire > t && lu.empreinte === empreinte(mur, body))) {
        while (nonces.size >= NONCES_MAX) nonces.delete(nonces.keys().next().value as string);
        const nonce = randomBytes(16).toString("base64url");
        nonces.set(nonce, { empreinte: empreinte(mur, body), expire: t + DUREE_NONCE_MS });
        res.status(409).json({ ok: false, confirmer: question, nonce });
        return;
      }
    }
    next();
  });
  return r;
}
