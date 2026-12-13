/**
 * « Réglages d'Igor », la section « Le mur » : ce que le mur propose, et le compteur du jour.
 *
 *   GET /site/api/reglages/mur  → { sujets_coupes: string[], compteur: boolean, silences: { sujet: jusqu'à_ms },
 *                                  du_jour?: { aujourdhui, plafond, estimation_centimes } } (lecture seule)
 *   PUT /site/api/reglages/mur  { sujets_coupes, compteur, reactiver?: string[] } → la même forme, relue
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
  /** Les chiffres du jour des demandes du mur à l'IA (mur-branchement.ts), quand le mur est branché. */
  compteur?: () => { aujourdhui: number; plafond: number; estimation_centimes: number } | undefined;
  log: (line: string) => void;
}

type Asked = Request & { who?: Identity; role?: Role };
type Corps = { sujets_coupes: string[]; compteur: boolean; reactiver: string[] };
type DuJour = { aujourdhui: number; plafond: number; estimation_centimes: number };
type Lecture = { sujets_coupes: string[]; compteur: boolean; silences: Record<string, number>; du_jour?: DuJour };

const lire = (m: MemoireMur, c?: () => DuJour | undefined): Lecture => {
  const j = c?.();
  return {
    sujets_coupes: SUJETS_PROPOSITIONS.filter((s) => m.sujetsCoupes.has(s)),
    compteur: m.compteurVisible,
    silences: m.silences(),
    ...(j ? { du_jour: { aujourdhui: j.aujourdhui, plafond: j.plafond, estimation_centimes: j.estimation_centimes } } : {}),
  };
};

/** Le corps relu strictement, ou la raison du refus. */
export function lireCorps(corps: unknown): { ok: true; valeur: Corps } | { ok: false; erreur: string } {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { ok: false, erreur: "un objet { sujets_coupes, compteur } est attendu" };
  const c = corps as Record<string, unknown>;
  if (Object.keys(c).some((k) => k !== "sujets_coupes" && k !== "compteur" && k !== "reactiver")) return { ok: false, erreur: "champ inconnu" };
  if (typeof c.compteur !== "boolean") return { ok: false, erreur: "compteur : vrai ou faux attendu" };
  const connus = new Set<string>(SUJETS_PROPOSITIONS);
  const liste = (v: unknown, nom: string): { ok: true; v: Set<string> } | { ok: false; erreur: string } => {
    if (!Array.isArray(v) || v.length > SUJETS_PROPOSITIONS.length) return { ok: false, erreur: `${nom} : une liste de sujets attendue` };
    const vus = new Set<string>();
    for (const x of v) {
      if (typeof x !== "string" || !connus.has(x)) return { ok: false, erreur: "sujet inconnu" };
      vus.add(x);
    }
    return vus.size !== v.length ? { ok: false, erreur: "sujet répété" } : { ok: true, v: vus };
  };
  const a = liste(c.sujets_coupes, "sujets_coupes");
  if (!a.ok) return a;
  const b = c.reactiver === undefined ? { ok: true as const, v: new Set<string>() } : liste(c.reactiver, "reactiver");
  if (!b.ok) return b;
  return { ok: true, valeur: { sujets_coupes: SUJETS_PROPOSITIONS.filter((s) => a.v.has(s)), compteur: c.compteur, reactiver: SUJETS_PROPOSITIONS.filter((s) => b.v.has(s)) } };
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
    res.json(lire(m, deps.compteur));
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
    for (const s of r.valeur.reactiver) m.reactiver(s);
    if (r.valeur.compteur !== avant.compteur) m.compteurVisible = r.valeur.compteur;
    deps.log(`[site] ${req.who!.user} a réglé les propositions du mur`);
    res.json(lire(m, deps.compteur));
  });
  router.use((_req: Request, res: Response) => { res.status(404).json({ error: "not found" }); });
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "trop gros" : "requête illisible" });
  });
  return router;
}
