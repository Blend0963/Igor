/**
 * « Réglages d'Igor », la section « Le mur » : ce que le mur propose, et le compteur du jour.
 *
 *   GET /site/api/reglages/mur  → { sujets_coupes: string[], compteur: boolean }
 *   PUT /site/api/reglages/mur  { sujets_coupes, compteur } → la même forme, relue
 *
 * Lu et écrit par `MemoireMur` (site/mur/memoire-mur.ts), l'instance du cœur partagée avec le mur. Droit :
 * celui de la page « Appareils », un rôle qui n'est pas un appareil (donc jamais le rôle `wall`), et, une fois le
 * réglage `proprietaire` posé, ce seul utilisateur. Toute écriture demande X-Igor-Site: 1. Le corps est validé
 * strictement : deux champs exactement, des sujets connus sans doublon. Aucune valeur n'est journalisée.
 */
import { json, Router, type NextFunction, type Request, type Response } from "express";
import type { Identity, Role } from "./roles.js";
import { SUJETS_PROPOSITIONS, type MemoireMur } from "./mur/memoire-mur.js";

export const REGLAGES_MUR_MAX_BODY = 4 * 1024;

export interface ReglagesMurDeps {
  /** La mémoire du mur, quand le mur est branché (elle naît après le routeur du site). */
  memoire: () => MemoireMur | undefined;
  proprietaire?: () => string | undefined;
  log: (line: string) => void;
}

type Asked = Request & { who?: Identity; role?: Role };
type Lecture = { sujets_coupes: string[]; compteur: boolean };

const lire = (m: MemoireMur): Lecture => ({
  sujets_coupes: SUJETS_PROPOSITIONS.filter((s) => m.sujetsCoupes.has(s)),
  compteur: m.compteurVisible,
});

/** Le corps relu strictement, ou la raison du refus. */
export function lireCorps(corps: unknown): { ok: true; valeur: Lecture } | { ok: false; erreur: string } {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { ok: false, erreur: "un objet { sujets_coupes, compteur } est attendu" };
  const c = corps as Record<string, unknown>;
  if (Object.keys(c).some((k) => k !== "sujets_coupes" && k !== "compteur")) return { ok: false, erreur: "champ inconnu" };
  if (typeof c.compteur !== "boolean") return { ok: false, erreur: "compteur : vrai ou faux attendu" };
  const l = c.sujets_coupes;
  if (!Array.isArray(l) || l.length > SUJETS_PROPOSITIONS.length) return { ok: false, erreur: "sujets_coupes : une liste de sujets attendue" };
  const connus = new Set<string>(SUJETS_PROPOSITIONS);
  const vus = new Set<string>();
  for (const s of l) {
    if (typeof s !== "string" || !connus.has(s)) return { ok: false, erreur: "sujet inconnu" };
    vus.add(s);
  }
  if (vus.size !== l.length) return { ok: false, erreur: "sujet répété" };
  return { ok: true, valeur: { sujets_coupes: SUJETS_PROPOSITIONS.filter((s) => vus.has(s)), compteur: c.compteur } };
}

export function reglagesMurRouter(deps: ReglagesMurDeps): Router {
  const router = Router();
  router.use((req: Asked, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    const role = req.role;
    const user = req.who?.user;
    const proprio = deps.proprietaire?.();
    if (!user || !role || !role.pages.includes("appareils") || role.device || (typeof proprio === "string" && proprio !== user)) {
      deps.log(`[site] ${user ?? "?"} (${role?.name ?? "?"}): REFUSED the wall settings`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return;
    }
    next();
  });
  router.use(json({ limit: REGLAGES_MUR_MAX_BODY }));
  router.get("/", (_req, res) => {
    const m = deps.memoire();
    if (!m) { res.status(503).json({ error: "le mur n'est pas branché" }); return; }
    res.json(lire(m));
  });
  router.put("/", (req: Asked, res) => {
    const m = deps.memoire();
    if (!m) { res.status(503).json({ error: "le mur n'est pas branché" }); return; }
    const r = lireCorps(req.body);
    if (!r.ok) { res.status(400).json({ error: r.erreur }); return; }
    // Seulement ce qui change : rétablir un sujet efface aussi le silence de ses « Non ».
    const avant = lire(m);
    for (const s of SUJETS_PROPOSITIONS) {
      const voulu = r.valeur.sujets_coupes.includes(s);
      if (voulu !== avant.sujets_coupes.includes(s)) m.coupeSujet(s, voulu);
    }
    if (r.valeur.compteur !== avant.compteur) m.compteurVisible = r.valeur.compteur;
    deps.log(`[site] ${req.who!.user} a réglé les propositions du mur`);
    res.json(lire(m));
  });
  router.use((_req: Request, res: Response) => { res.status(404).json({ error: "not found" }); });
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "trop gros" : "requête illisible" });
  });
  return router;
}
