/**
 * « C'est quoi cette chanson ? » pour les appareils signés (téléphone, autoradio) :
 *
 *   POST /site/app/igor/musique   { v: 1, format: "m4a" | "wav", audio: <base64> } → { ok, phrase, deezer?, reconnue?: {id} } | { ok: false, erreur, phrase }
 *
 * Une musique trouvée est rangée dans les musiques reconnues du propriétaire (musique/reconnues.ts),
 * `appareil` « voiture » pour un rôle `vehicle`, sinon « telephone » ; `reconnue` dit alors son id.
 *
 * Même droit que /igor/stt : un rôle qui parle (`talk`) et un appareil dont quelqu'un répond
 * (`owner`), sinon 403 `refuse`. Sans service (musique absente) : 503 `non_reglee`. Le reste du
 * contrat, les quotas (clé `device:<id>`) et le journal sont ceux de musique/service.ts.
 *
 * Le branchement : app-router.ts lit le corps de /igor/musique jusqu'à `MUSIQUE_CORPS_MAX`
 * (avant la limite commune de 16 Ko) ; au-delà, son attrape-tout répond 413.
 */
import type { Request, Response, Router } from "express";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import { erreurMusique, type Musique } from "../musique/service.js";

/** 600 000 octets d'audio en base64 (800 000 caractères), plus le reste du JSON. */
export const MUSIQUE_CORPS_MAX = 900 * 1024;

export interface AppMusiqueDeps {
  /** Sans elle, la route répond 503 `non_reglee`. */
  musique?: Musique;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
}

type Signed = Request & { device?: Device; role?: Role };

export function appMusiqueRoutes(router: Router, deps: AppMusiqueDeps): void {
  router.post("/igor/musique", async (req: Signed, res: Response) => {
    const d = req.device!;
    const role = req.role!;
    if (!role.talk || !d.owner) {
      deps.log(`[musique] ${d.id} (${role.name}) : refusée`);
      res.status(403).json(erreurMusique("refuse"));
      return;
    }
    if (!deps.musique) {
      res.status(503).json(erreurMusique("non_reglee"));
      return;
    }
    // Une musique trouvée est rangée chez le propriétaire de l'appareil : « voiture » pour un rôle `vehicle`.
    const r = await deps.musique.identifie(`device:${d.id}`, deps.bodyOf(req), `${d.id} (${role.name})`, { personne: d.owner, appareil: role.vehicle ? "voiture" : "telephone" });
    res.status(r.status).json(r.body);
  });
}
