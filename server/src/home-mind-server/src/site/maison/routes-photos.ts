/**
 * Les photos de l'alarme par adresse signée éphémère (site/maison/alarme.ts) : `GET /site/app/alarme-photo/<nom>?e=&s=`,
 * monté AVANT la porte signée des applications (l'image d'une notification se charge sans signature d'appareil :
 * l'adresse est la preuve, valable 1 h). Toute autre forme : 404, sans rien dire.
 */
import { Router, type Request, type Response } from "express";
import type { PhotosSignees } from "./alarme.js";

export function createPhotosAlarmeRouter(photos: PhotosSignees): Router {
  const router = Router();
  router.get("/:nom", (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, private");
    const e = typeof req.query.e === "string" ? req.query.e : "";
    const s = typeof req.query.s === "string" ? req.query.s : "";
    const image = photos.lire(String(req.params.nom), e, s);
    if (!image) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(image);
  });
  return router;
}
