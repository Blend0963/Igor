/**
 * L'appairage de Home Assistant, côté propriétaire (contrat K1) :
 *
 *   POST   <préfixe>/reglages/ha/code  → { code: "XXXX-XXXX", expire: <ms> }  (10 min, un seul vivant)
 *   GET    <préfixe>/reglages/ha       → { lie, lieA?, vuA? }
 *   DELETE <préfixe>/reglages/ha       → { lie: false }  (l'empreinte est effacée)
 *
 * Deux portes, les mêmes fonctions :
 *  - `porte: "site"` (routeur des personnes, derrière le portier, site/router.ts) : le droit de
 *    la page « Appareils » (la page `appareils`, un rôle qui n'est pas un appareil) ET, quand le
 *    réglage `proprietaire` existe, être ce compte-là ; une écriture porte `X-Igor-Site: 1` ;
 *  - `porte: "app"` (après la signature, site/app-router.ts) : un appareil dont le rôle a `admin`
 *    ET, quand `proprietaire` est réglé, dont le propriétaire est celui-là. Le verrou de
 *    l'application est redemandé par l'application elle-même (le serveur ne le voit pas).
 *
 * Sans `proprietaire` réglé (premier réglage), le droit de la page ou de l'administrateur suffit :
 * autrement personne ne pourrait lier Home Assistant avant d'avoir tout réglé.
 * Le code n'est rendu qu'à celui qui l'a demandé ; il n'est jamais écrit au journal.
 */
import type { NextFunction, Request, Response, Router } from "express";
import type { HaLink } from "../api/ha-link.js";
import type { SettingsReader } from "../memory/person.js";

export interface HaLinkSiteDeps {
  link: HaLink;
  getSetting: SettingsReader;
  porte: "site" | "app";
  log?: (line: string) => void;
}

type Asked = Request & {
  who?: { user: string };
  role?: { name?: string; pages?: string[]; device?: boolean; admin?: boolean };
  device?: { id: string; name?: string; owner?: string };
};

function ownerSetting(getSetting: SettingsReader): string | undefined {
  try {
    const v = typeof getSetting === "function" ? getSetting("proprietaire") : getSetting.get("proprietaire");
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function mountHaLinkSiteRoutes(router: Router, deps: HaLinkSiteDeps): void {
  const log = deps.log ?? ((line: string) => console.log(line));
  const prefix = deps.porte === "site" ? "[site]" : "[app]";

  /** Qui demande, ou undefined (et la réponse est déjà partie). */
  const allowed = (req: Asked, res: Response): string | undefined => {
    const owner = ownerSetting(deps.getSetting);
    let who: string | undefined;
    if (deps.porte === "site") {
      const role = req.role;
      const user = req.who?.user;
      if (user && role && !role.device && (role.pages ?? []).includes("appareils") && (!owner || user === owner)) who = user;
    } else {
      const d = req.device;
      if (d && req.role?.admin && (!owner || d.owner === owner)) who = `${d.owner ?? "?"} (appareil ${d.id})`;
    }
    if (!who) {
      log(`${prefix} ${req.who?.user ?? req.device?.id ?? "?"} (${req.role?.name ?? "?"}): REFUSED the Home Assistant link`);
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    if (deps.porte === "site" && req.method !== "GET" && req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return undefined;
    }
    return who;
  };

  router.post("/reglages/ha/code", (req: Asked, res: Response) => {
    const who = allowed(req, res);
    if (!who) return;
    res.setHeader("Cache-Control", "no-store");
    res.json(deps.link.newCode(who));
  });
  router.get("/reglages/ha", (req: Asked, res: Response, _next: NextFunction) => {
    if (!allowed(req, res)) return;
    res.setHeader("Cache-Control", "no-store");
    res.json(deps.link.status());
  });
  router.delete("/reglages/ha", (req: Asked, res: Response) => {
    const who = allowed(req, res);
    if (!who) return;
    deps.link.unlink(who);
    res.json({ lie: false });
  });
}
