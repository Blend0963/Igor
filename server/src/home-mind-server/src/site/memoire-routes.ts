/**
 * Les routes de la page « Mémoire » (contrat K4), pour le navigateur (`/site/api/memoire`, derrière
 * le portail) et pour l'application (`/site/app/memoire`, appareil administrateur signé). Les deux
 * appellent les mêmes fonctions (site/memoire.ts). Propriétaire d'Igor seulement : 403 pour toute
 * autre personne, 503 tant que le réglage `proprietaire` est vide.
 *
 *   GET    /memoire?q=&categorie=           { faits, filsSeuls, oublies, apprentissage }
 *   POST   /memoire                         { texte, categorie } → { id }
 *   PATCH  /memoire/:id                     { texte?, categorie? } → { id } (le nouvel identifiant)
 *   DELETE /memoire/:id?message=1           → { ok, messageEfface }
 *   POST   /memoire/oublies/:id/rendre      → { id }
 *   POST   /memoire/effacement              → { jeton, nombre, expire }
 *   POST   /memoire/effacement/confirmer    { jeton, mot: "EFFACER" } → { efface }
 *   GET    /memoire/export                  le JSON des faits, en pièce jointe
 *
 * Les deux routes d'effacement répondent 403 à un rôle `bureau` (le PC, administrateur compris).
 */
import { json, type NextFunction, type Request, type Response, type Router } from "express";
import { corpsDe, demandeur, ID_ADRESSE, proprietaireSeul, type Demandeur, type PorteCoeur } from "./coeur-acces.js";
import { Memoire, type MemoireDeps, type Resultat } from "./memoire.js";

/** Un corps de la page Mémoire : un fait de 500 caractères au plus. */
export const MEMOIRE_CORPS_MAX = 8 * 1024;

/** Une seule Mémoire par jeu de dépendances : les deux portes partagent les jetons de « tout effacer ». */
const instances = new WeakMap<MemoireDeps, Memoire>();

export function mountMemoire(router: Router, d: MemoireDeps, porte: PorteCoeur): Memoire {
  const memoire = instances.get(d) ?? new Memoire(d);
  instances.set(d, memoire);
  const log = d.log;

  if (porte === "site") router.use("/memoire", json({ limit: MEMOIRE_CORPS_MAX }));

  /** Le propriétaire, ou undefined (la réponse est partie). */
  const proprio = (req: Request, res: Response): Demandeur | undefined => {
    const qui = demandeur(req, res, porte, log);
    if (!qui || !proprietaireSeul(qui, d.proprietaire(), res, log)) return undefined;
    return qui;
  };
  /**
   * « Tout effacer » ne s'ouvre pas depuis un PC, même administrateur (relecture de sécurité du 26 décembre 2026) :
   * sa clé est un fichier de la session, pas le coffre d'un téléphone. Il reste au site et au téléphone.
   */
  const proprioHorsPc = (req: Request, res: Response): Demandeur | undefined => {
    const qui = proprio(req, res);
    if (qui?.role.bureau) {
      log(`[memoire] ${qui.qui}: REFUSED (tout effacer : pas depuis un PC)`);
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return qui;
  };
  const rendre = <T>(res: Response, r: Resultat<T>) => (r.ok ? res.json(r.valeur) : res.status(r.status).json({ error: r.error }));
  const corps = (req: Request, res: Response) => {
    const b = corpsDe(req);
    if (!b) res.status(400).json({ error: "requête illisible" });
    return b;
  };
  const idDe = (req: Request, res: Response): string | undefined => {
    const id = String(req.params.id ?? "");
    if (ID_ADRESSE.test(id)) return id;
    res.status(404).json({ error: "fait inconnu" });
    return undefined;
  };
  const indisponible = (res: Response) => res.status(502).json({ error: "mémoire indisponible" });

  router.get("/memoire", async (req, res) => {
    const qui = proprio(req, res);
    if (!qui) return;
    try {
      const q = typeof req.query.q === "string" ? req.query.q.slice(0, 200) : undefined;
      const categorie = typeof req.query.categorie === "string" ? req.query.categorie : undefined;
      res.json(await memoire.lister(qui.personne, q, categorie));
    } catch {
      indisponible(res);
    }
  });

  router.get("/memoire/export", async (req, res) => {
    const qui = proprio(req, res);
    if (!qui) return;
    try {
      const contenu = await memoire.exporter(qui.personne);
      log(`[memoire] export par ${qui.qui}`);
      res.setHeader("Content-Disposition", 'attachment; filename="memoire-igor.json"');
      res.json(contenu);
    } catch {
      indisponible(res);
    }
  });

  router.post("/memoire", async (req, res) => {
    const qui = proprio(req, res);
    const b = qui && corps(req, res);
    if (!qui || !b) return;
    try {
      rendre(res, await memoire.ajouter(qui.personne, porte === "site" ? "site" : "telephone", b, qui.qui));
    } catch {
      indisponible(res);
    }
  });

  router.post("/memoire/effacement", async (req, res) => {
    const qui = proprioHorsPc(req, res);
    if (!qui) return;
    try {
      res.json(await memoire.demanderEffacement(qui.personne));
    } catch {
      indisponible(res);
    }
  });

  router.post("/memoire/effacement/confirmer", async (req, res) => {
    const qui = proprioHorsPc(req, res);
    const b = qui && corps(req, res);
    if (!qui || !b) return;
    try {
      rendre(res, await memoire.confirmerEffacement(qui.personne, b, qui.qui));
    } catch {
      indisponible(res);
    }
  });

  router.post("/memoire/oublies/:id/rendre", async (req, res) => {
    const qui = proprio(req, res);
    const id = qui && idDe(req, res);
    if (!qui || !id) return;
    try {
      rendre(res, await memoire.rendre(qui.personne, id, qui.qui));
    } catch {
      indisponible(res);
    }
  });

  router.patch("/memoire/:id", async (req, res) => {
    const qui = proprio(req, res);
    const id = qui && idDe(req, res);
    const b = id && corps(req, res);
    if (!qui || !id || !b) return;
    try {
      rendre(res, await memoire.corriger(qui.personne, id, b, qui.qui));
    } catch {
      indisponible(res);
    }
  });

  router.delete("/memoire/:id", async (req, res) => {
    const qui = proprio(req, res);
    const id = qui && idDe(req, res);
    if (!qui || !id) return;
    try {
      rendre(res, await memoire.effacer(qui.personne, id, req.query.message === "1", qui.qui));
    } catch {
      indisponible(res);
    }
  });

  // Un corps trop gros ou illisible : jamais la pile, jamais le corps.
  router.use("/memoire", (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "trop gros" : "requête illisible" });
  });
  return memoire;
}
