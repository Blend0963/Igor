/**
 * Les routes de la toile du mur (plan du 12 décembre 2026, T6 et T7). Montées par le routeur du
 * mur sous `/site/app/mur/api`, après son identité, qui pose `req.role` (le rôle effectif,
 * recalculé à chaque demande selon la clé).
 *
 *   POST /toile/demander {question: 1..500, ecran?: ≤ 1 200 gardés} → { plan }
 *     niveau 1 (règles écrites, gratuit) ; sinon la réponse d'Igor (`repondre`), puis, sous le
 *     plafond du jour, une composition par le modèle (`oneShot`, 600 jetons) ; au-delà, un
 *     texte avec la réponse seule (`raison: "plafond du jour atteint"`). Le plan est publié sur
 *     la toile. Rôle `wall` et clé `on` exigés (403) ; le niveau 2 exige aussi `talk`.
 *   GET  /toile/etat → { mode, plan?, raison, version } ; un rôle sans `wall` (le mur
 *     verrouillé) ne reçoit que { mode: "verrou" | "alarme", version }.
 *   POST /toile/touche → { ok } (rôle `wall`) : un geste garde la toile 5 min.
 *   GET  /toile/compteur → { aujourdhui, plafond, estimation_centimes } (rôle `wall`).
 * Une pièce `carte` porte en plus `config`, la config de la carte dans le catalogue du rôle.
 * Le journal ne dit jamais la question, la réponse ni l'écran.
 */
import express, { Router, type Request, type Response } from "express";
import type { OneShot } from "../llm/one-shot.js";
import type { Role } from "./roles.js";
import type { SceneCard } from "./scene.js";
import { etatCle, type LireEtat } from "./mur-types.js";
import { CENTIMES_PAR_COMPOSITION, MAX_CORPS, MAX_ECRAN, MAX_PHRASE, PlafondToile, RAISON_ILLISIBLE, RAISON_PLAFOND, TOILE_SYSTEM, parsePlan, reconnaitre, toileQuestion, type Plan } from "./toile.js";
import type { SourceToile, TableauToile } from "./regisseur.js";

export interface ToileDeps {
  oneShot: OneShot;
  /** La réponse d'Igor ; `appareil` = l'identifiant du mur appairé (res.locals.murDevice), s'il est connu. */
  repondre: (question: string, role: Role, appareil?: string) => Promise<string>;
  catalogue: (role: Role) => SceneCard[];
  lisible: (role: Role, entityId: string) => boolean;
  readState: LireEtat;
  alarmes: () => string[];
  plafond: PlafondToile;
  tableau: TableauToile;
  now?: () => number;
}

export const MAX_QUESTION = 500;
/** Demandes de niveau 2 (une réponse d'Igor chacune) par minute. */
export const DEMANDES_PAR_MINUTE = 10;
/** Tours d'Igor demandés depuis le mur, par jour (comme le quota de /igor/ask d'un appareil). */
export const TOURS_PAR_JOUR = 300;
const MAX_TOKENS_TOILE = 600;

type AvecRole = Request & { role?: Role };

const estMur = (role: Role | undefined): role is Role => !!role && (role as { wall?: boolean }).wall === true;

/** Les caméras que le rôle lit, tirées des cartes de son catalogue. */
function camerasLisibles(d: ToileDeps, role: Role, cartes: readonly SceneCard[]): string[] {
  const vues = new Set<string>();
  const marcher = (v: unknown, prof: number): void => {
    if (prof > 6 || vues.size > 20) return;
    if (typeof v === "string") {
      if (/^camera\.[a-z0-9_]+$/.test(v)) vues.add(v);
    } else if (Array.isArray(v)) v.forEach((x) => marcher(x, prof + 1));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => marcher(x, prof + 1));
  };
  cartes.forEach((c) => marcher(c.config, 0));
  return [...vues].filter((id) => d.lisible(role, id));
}

function alarmeActive(d: ToileDeps): boolean {
  let ids: string[] = [];
  try {
    ids = d.alarmes();
  } catch {
    return false;
  }
  return ids.some((id) => {
    try {
      const s = d.readState(id)?.state;
      return s === "on" || s === "triggered";
    } catch {
      return false;
    }
  });
}

function texteSeul(reponse: string, raison: string): Plan {
  const corps = reponse.trim().slice(0, MAX_CORPS);
  return { phrase: reponse.trim().slice(0, MAX_PHRASE), pieces: corps ? [{ type: "texte", corps }] : [], niveau: 2, raison };
}

/**
 * Compose la toile pour une question et la réponse d'Igor, puis la publie. Utilisée par la route
 * et par le branchement voix (la conversation de Home Assistant). Le niveau 1 ne consomme pas le
 * plafond ; au-delà du plafond, la réponse seule.
 */
export async function composerEtPublier(d: ToileDeps, question: string, reponse: string, source: SourceToile, role: Role, ecran?: string): Promise<Plan> {
  const cartes = d.catalogue(role);
  let plan = reconnaitre(question, camerasLisibles(d, role, cartes));
  if (plan) {
    if (reponse.trim()) plan = { ...plan, phrase: reponse.trim().slice(0, MAX_PHRASE) };
  } else if (d.plafond.prendre()) {
    const texte = await d.oneShot(TOILE_SYSTEM, toileQuestion(question, reponse, (ecran ?? "").slice(0, MAX_ECRAN), cartes), MAX_TOKENS_TOILE).catch(() => undefined);
    const lu = parsePlan(texte, { cartes, lisible: (id) => d.lisible(role, id) });
    if (!lu) plan = texteSeul(reponse, RAISON_ILLISIBLE);
    else {
      plan = lu;
      if (!plan.phrase) plan = { ...plan, phrase: reponse.trim().slice(0, MAX_PHRASE) };
      // Rien à montrer, et une réponse plus longue que la phrase : la réponse en texte.
      if (!plan.pieces.length && reponse.trim().length > plan.phrase.length) plan = { ...plan, pieces: [{ type: "texte", corps: reponse.trim().slice(0, MAX_CORPS) }] };
    }
  } else {
    plan = texteSeul(reponse, RAISON_PLAFOND);
  }
  d.tableau.publier(plan, source);
  return plan;
}

/** Le plan tel qu'il part à un rôle : chaque carte avec sa config, une carte disparue retirée. */
function pourLeRole(plan: Plan, cartes: readonly SceneCard[]): Plan & { pieces: Array<Record<string, unknown>> } {
  const pieces: Array<Record<string, unknown>> = [];
  for (const p of plan.pieces) {
    if (p.type !== "carte") pieces.push(p);
    else {
      const c = cartes.find((x) => x.id === p.id);
      if (c) pieces.push({ ...p, config: c.config });
    }
  }
  return { ...plan, pieces } as Plan & { pieces: Array<Record<string, unknown>> };
}

export function createToileRouter(d: ToileDeps): Router {
  const router = Router();
  const now = d.now ?? Date.now;
  const corps = express.json({ limit: "8kb" });
  const demandes: number[] = [];
  const toursDuJour = new PlafondToile(TOURS_PAR_JOUR, now);

  router.use("/toile", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  router.post("/toile/demander", corps, async (req: AvecRole, res: Response) => {
    const role = req.role;
    if (!estMur(role) || etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const body = (req.body ?? {}) as { question?: unknown; ecran?: unknown };
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question || (body.question as string).length > MAX_QUESTION || (body.ecran !== undefined && typeof body.ecran !== "string")) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const ecran = typeof body.ecran === "string" ? body.ecran.slice(0, MAX_ECRAN) : undefined;
    const cartes = d.catalogue(role);
    const simple = reconnaitre(question, camerasLisibles(d, role, cartes));
    if (simple) {
      d.tableau.publier(simple, "mur");
      res.json({ plan: pourLeRole(simple, cartes) });
      return;
    }
    if (!role.talk) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    // Plafond du jour atteint : plus de tour d'Igor non plus (pas seulement plus de composition).
    if (d.plafond.compte() >= d.plafond.parJour || !toursDuJour.prendre()) {
      res.status(429).json({ error: "plafond" });
      return;
    }
    const t = now();
    while (demandes.length && t - demandes[0] >= 60_000) demandes.shift();
    if (demandes.length >= DEMANDES_PAR_MINUTE) {
      res.status(429).json({ error: "too many" });
      return;
    }
    demandes.push(t);
    let reponse: string;
    try {
      reponse = await d.repondre(question, role, typeof res.locals.murDevice === "string" ? res.locals.murDevice : undefined);
    } catch {
      res.status(502).json({ error: "igor unavailable" });
      return;
    }
    const plan = await composerEtPublier(d, question, reponse, "mur", role, ecran);
    res.json({ plan: pourLeRole(plan, d.catalogue(role)) });
  });

  router.get("/toile/etat", (req: AvecRole, res: Response) => {
    const role = req.role;
    if (!role) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const alarme = alarmeActive(d);
    const e = d.tableau.etat(etatCle(d.readState), alarme);
    if (!estMur(role)) {
      res.json({ mode: alarme ? "alarme" : "verrou", version: e.version });
      return;
    }
    res.json({ mode: e.mode, ...(e.plan && e.mode === "toile" ? { plan: pourLeRole(e.plan, d.catalogue(role)) } : {}), raison: e.raison, version: e.version });
  });

  router.post("/toile/touche", (req: AvecRole, res: Response) => {
    if (!estMur(req.role)) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    res.json({ ok: d.tableau.toucher() });
  });

  router.get("/toile/compteur", (req: AvecRole, res: Response) => {
    if (!estMur(req.role)) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const n = d.plafond.compte();
    res.json({ aujourdhui: n, plafond: d.plafond.parJour, estimation_centimes: Math.round(n * CENTIMES_PAR_COMPOSITION * 10) / 10 });
  });

  return router;
}
