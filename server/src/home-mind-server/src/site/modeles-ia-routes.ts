/**
 * La page « Modèles d'IA » (lot 2, contrat du 15 décembre 2026), pour le navigateur (`/site/api/modeles-ia`,
 * aussi servie au mur par sa porte du propriétaire) et pour les applications (`/site/app/modeles-ia`,
 * appareil administrateur signé). Lire : toute personne du site, un appareil administrateur avec un
 * propriétaire ; écrire : le propriétaire d'Igor seulement.
 *
 *   GET  /modeles-ia                  → { mode, roles, effectifs, briques: [...], pilote }
 *   PUT  /modeles-ia                  { mode?, roles?: { voix?, fils?, code?, recherche? } } → même forme
 *   POST /modeles-ia/brique/<nom>     { actif: bool } → même forme (nom dans la liste blanche d'ia/pilote.ts)
 *
 * `pilote: false` et `briques: []` quand igor-pilote n'est pas réglé ou ne répond pas. La clé du pilote ne
 * passe jamais par ici (ia/pilote.ts la lit côté serveur).
 */
import { json, type Request, type Response, type Router } from "express";
import { z } from "zod";
import { corpsDe, demandeur, proprietaireSeul, type Demandeur, type PorteCoeur } from "./coeur-acces.js";
import { CHOIX_ROLES, lireModeles, MODES_IA, roleEffectif, ROLES_IA, type LireReglage } from "../ia/modeles-ia.js";
import { BRIQUES_PILOTE, estBrique, LIBELLES_BRIQUES, type Pilote } from "../ia/pilote.js";

export const MODELES_IA_CORPS_MAX = 4 * 1024;

export interface ModelesIaDeps {
  lire: LireReglage;
  /** Écrit des réglages du magasin (vérifiés par settings/schema.ts) ; lève une erreur si refusé. */
  ecrire: (changes: Record<string, unknown>, par: string) => Promise<void>;
  /** Le client du pilote, relu à chaque demande ; undefined quand il n'est pas réglé. */
  pilote: () => Pilote | undefined;
  proprietaire: () => string | undefined;
  log: (line: string) => void;
}

const ou = (valeurs: readonly string[]) => z.enum(valeurs as [string, ...string[]]);
const putSchema = z
  .object({
    mode: ou(MODES_IA).optional(),
    roles: z
      .object({
        voix: ou(CHOIX_ROLES.voix).optional(),
        fils: ou(CHOIX_ROLES.fils).optional(),
        code: ou(CHOIX_ROLES.code).optional(),
        recherche: ou(CHOIX_ROLES.recherche).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
const briqueSchema = z.object({ actif: z.boolean() }).strict();

export function mountModelesIa(router: Router, deps: ModelesIaDeps, porte: PorteCoeur): void {
  const log = deps.log;
  if (porte === "site") router.use("/modeles-ia", json({ limit: MODELES_IA_CORPS_MAX }));

  const proprio = (req: Request, res: Response): Demandeur | undefined => {
    const d = demandeur(req, res, porte, log);
    if (!d || !proprietaireSeul(d, deps.proprietaire(), res, log)) return undefined;
    return d;
  };

  async function vue(): Promise<Record<string, unknown>> {
    const { mode, roles } = lireModeles(deps.lire);
    const effectifs = Object.fromEntries(ROLES_IA.map((r) => [r, roleEffectif(deps.lire, r)]));
    const client = deps.pilote();
    let briques: Array<Record<string, unknown>> = [];
    let pilote = false;
    if (client) {
      try {
        const etat = await client.etat();
        briques = BRIQUES_PILOTE.map((nom) => ({ nom, libelle: LIBELLES_BRIQUES[nom], ...etat[nom] }));
        pilote = true;
      } catch {
        briques = [];
      }
    }
    return { mode, roles, effectifs, briques, pilote };
  }

  router.get("/modeles-ia", async (req, res) => {
    if (!demandeur(req, res, porte, log)) return;
    res.json(await vue());
  });

  router.put("/modeles-ia", async (req, res) => {
    const d = proprio(req, res);
    if (!d) return;
    const lu = putSchema.safeParse(corpsDe(req));
    if (!lu.success) {
      res.status(400).json({ error: "valeur inconnue" });
      return;
    }
    const changes: Record<string, unknown> = {};
    if (lu.data.mode) changes.ia_mode = lu.data.mode;
    for (const [r, v] of Object.entries(lu.data.roles ?? {})) if (v) changes[`ia_role_${r}`] = v;
    if (Object.keys(changes).length) {
      try {
        await deps.ecrire(changes, d.qui);
      } catch {
        res.status(400).json({ error: "valeur refusée" });
        return;
      }
      log(`[modeles-ia] ${d.qui} (${d.depuis}) : ${Object.entries(changes).map(([k, v]) => `${k}=${String(v)}`).join(", ")}`);
    }
    res.json(await vue());
  });

  router.post("/modeles-ia/brique/:nom", async (req, res) => {
    const d = proprio(req, res);
    if (!d) return;
    const nom = req.params.nom;
    const lu = briqueSchema.safeParse(corpsDe(req));
    if (!estBrique(nom) || !lu.success) {
      res.status(400).json({ error: "brique ou valeur inconnue" });
      return;
    }
    const client = deps.pilote();
    if (!client) {
      res.status(503).json({ error: "pilote de vm-ia non réglé" });
      return;
    }
    try {
      await client.brique(nom, lu.data.actif);
    } catch {
      res.status(502).json({ error: "vm-ia ne répond pas" });
      return;
    }
    log(`[modeles-ia] ${d.qui} (${d.depuis}) : brique ${nom} ${lu.data.actif ? "activée" : "désactivée"}`);
    res.json(await vue());
  });
}
