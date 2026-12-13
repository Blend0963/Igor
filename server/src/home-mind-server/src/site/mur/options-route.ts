/**
 * `GET /toile/options?e=<entité>` (porte du mur, `/site/app/mur/api/…`) : la feuille d'options d'un appareil de la
 * Maison (appui long), voir options.ts. Mur clé présente seulement (la garde de ecrans.ts : rôle `wall`, appareil,
 * `binary_sensor.igor_cle` à "on" ; sinon 403) ; l'entité doit être lisible par le rôle effectif et d'un domaine
 * commandable (404 sinon, la même réponse qu'une entité inconnue) ; 60 feuilles par minute et par mur (429).
 * Réponse `{options: OptionsAppareil}` : aucune commande, seulement des jetons liés à ce mur (2 minutes).
 */
import type { Request, Response, Router } from "express";
import type { Role } from "../roles.js";
import type { EtatHa } from "../../pieces/resolveurs.js";
import { PhraseQuota } from "../../llm/phrase.js";
import { ENTITE } from "../../pieces/schema.js";
import type { FabriqueJetons } from "./jetons-mur.js";
import { COMMANDABLES } from "./maison.js";
import { optionsAppareil } from "./options.js";

export const OPTIONS_PAR_MINUTE = 60;
export const OPTIONS_PAR_JOUR = 5000;

export interface DepsOptions {
  garde: (req: Request, res: Response) => { role: Role; appareil: string } | undefined;
  portee: (role: Role) => Promise<{ lisible: (id: string) => boolean }>;
  etats: () => Promise<readonly EtatHa[]>;
  jetonsPour: (role: Role, appareil: string) => Promise<FabriqueJetons>;
  now?: () => number;
  log?: (l: string) => void;
}

export function monterOptions(router: Router, d: DepsOptions): void {
  const quota = new PhraseQuota(d.now ?? Date.now, OPTIONS_PAR_MINUTE, OPTIONS_PAR_JOUR);
  router.get("/toile/options", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const g = d.garde(req, res);
    if (!g) return;
    const e = typeof req.query.e === "string" ? req.query.e : "";
    if (!ENTITE.test(e) || !COMMANDABLES.has(e.slice(0, e.indexOf(".")))) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!quota.take(g.appareil)) {
      res.status(429).json({ error: "too soon" });
      return;
    }
    try {
      const p = await d.portee(g.role);
      const etats = await d.etats();
      const etat = p.lisible(e) ? etats.find((x) => x.entity_id === e) : undefined;
      if (!etat) {
        res.status(404).json({ error: "appareil inconnu" });
        return;
      }
      const autres = (id: string): EtatHa | undefined => (p.lisible(id) ? etats.find((x) => x.entity_id === id) : undefined);
      res.json({ options: optionsAppareil(etat, await d.jetonsPour(g.role, g.appareil), autres) });
    } catch {
      d.log?.("[mur] options : maison injoignable");
      res.status(502).json({ error: "maison injoignable" });
    }
  });
}
