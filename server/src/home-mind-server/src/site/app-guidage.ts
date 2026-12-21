/**
 * La route du guidage sur la porte des appareils (site/app-router.ts), une fois la signature
 * vérifiée. Les règles sont dans site/guidage-relais.ts.
 *
 *   POST /guidage   la trame du téléphone (8 Ko au plus, 413 au-delà) → { ok: true, recu: n }
 *                   n : le nombre d'autoradios du même propriétaire dont le flux est ouvert ;
 *                   0 : personne n'affiche ni ne parle, le téléphone guide lui-même.
 *                   403 `not allowed` (pas un téléphone d'Igor), 400 `bad request` (trame mal formée),
 *                   429 `too soon` (plus d'une par seconde), 409 `conflict` (un autre téléphone du
 *                   même propriétaire guide depuis moins de 20 s)
 *
 * Le journal ne garde que les refus de rôle : jamais rien de la trame.
 */

import type { Request, Response, Router } from "express";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { GuidageRelais, Publie } from "./guidage-relais.js";
import type { TracesGuidage } from "./guidage-trace.js";

export interface AppGuidageOptions {
  guidage?: GuidageRelais;
  /** La route du téléphone (site/guidage-trace.ts), en mémoire seulement. */
  traces?: TracesGuidage;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
}

const STATUS: Record<Exclude<Publie["etat"], "ok">, number> = { "not allowed": 403, "bad request": 400, "too soon": 429, conflict: 409 };

export function appGuidageRoutes(router: Router, options: AppGuidageOptions): void {
  // La route du téléphone (croquis 157, site/guidage-trace.ts) : avant /guidage, qui est la trame.
  const traceDe = (req: Request, res: Response): { device: Device; owner: string } | undefined => {
    if (!options.traces) { res.status(404).json({ error: "not found" }); return undefined; }
    const { device, role } = req as Request & { device: Device; role: Role };
    if (role.phone !== "tout" || !device.owner) {
      options.log(`[app] ${device.id} (${role.name}): REFUSED the route (not a phone of Igor with an owner)`);
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return { device, owner: device.owner };
  };
  router.post("/guidage/trace", (req: Request, res: Response) => {
    const qui = traceDe(req, res);
    if (!qui) return;
    if (!options.traces!.poser(qui.owner, qui.device.id, options.bodyOf(req))) { res.status(400).json({ error: "bad request" }); return; }
    res.json({ ok: true });
  });
  router.delete("/guidage/trace", (req: Request, res: Response) => {
    const qui = traceDe(req, res);
    if (!qui) return;
    options.traces!.oublier(qui.owner, qui.device.id);
    res.json({ ok: true });
  });

  router.post("/guidage", (req: Request, res: Response) => {
    if (!options.guidage) { res.status(404).json({ error: "not found" }); return; }
    const { device, role } = req as Request & { device: Device; role: Role };
    // Le rôle d'abord, avant de lire quoi que ce soit du corps.
    if (role.phone !== "tout") {
      options.log(`[app] ${device.id} (${role.name}): REFUSED the guidance (not a phone of Igor)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const publie = options.guidage.publier(device.id, options.bodyOf(req));
    if (publie.etat === "ok") res.json({ ok: true, recu: publie.recu });
    else res.status(STATUS[publie.etat]).json({ error: publie.etat });
  });
}
