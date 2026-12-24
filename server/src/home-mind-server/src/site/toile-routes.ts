/**
 * Les routes de la toile du mur (plan du 12 décembre 2026, T6 et T7). Montées par le routeur du
 * mur sous `/site/app/mur/api`, après son identité, qui pose `req.role` (le rôle effectif,
 * recalculé à chaque demande selon la clé).
 *
 *   POST /toile/demander {question: 1..500, ecran?: ≤ 1 200 gardés} → { plan, moteur: {qui, libelle}, recent_id? }
 *     `moteur` : ce qui a VRAIMENT répondu (site/mur/moteur.ts) : « parole » (la parole locale), « mistral », ou « autre »
 *     (règle écrite sans modèle, autre fournisseur, ou rien de dit) ; `libelle` est le texte que le mur affiche tel quel.
 *     Le plan est au format des pièces d'Igor (site/toile-pieces.ts PlanToile, docs/pieces-igor.md).
 *     D'abord la question en attente (« la troisième », « oui », un choix nommé : 1 min, par mur,
 *     pieces/question-attente.ts) ; puis le niveau 1 (règles écrites, gratuit : minuteur, calcul,
 *     météo de la maison, carte autour de la maison…) ; sinon UN tour d'Igor (`repondre`) qui compose
 *     ses pièces pendant le tour (llm/pieces-outils.ts) : plus de second appel au modèle. Le plafond du
 *     jour compte ces tours de Mistral demandés par le mur. Rôle `wall` et clé `on` exigés (403) ; le
 *     niveau 2 exige aussi `talk`. L'en-tête `X-Igor-Pieces` dit les types que la page dessine.
 *   GET  /toile/meteo?lieu=maison|zone.<id> → { etat: ok|indisponible, lieu, meteo?, lieux } : la météo
 *     d'une pièce (le bouton « Réessayer », un autre lieu), lue par la météo d'Igor (jamais une entité
 *     `weather.*` au hasard). Rôle `wall` et clé `on`.
 *   GET  /toile/etat → { mode, plan?, recent_id?, raison, version } ; un rôle sans `wall` (le mur
 *     verrouillé) ne reçoit que { mode: "verrou" | "alarme", version }. Pas de `recent_id` = non jetable
 *     (aucun Récent gardé pour ce plan : la page n'offre pas la corbeille).
 *   POST /toile/discussion {actif} → { ok } (rôle `wall` ; ouvrir demande la clé `on`, fermer non) : ouvre ou ferme le
 *     mode discussion de l'oreille (site/mur/discussion.ts) ; 409 sans oreille, 429 au-delà de 6 par minute, 503 sans branchement. `GET /toile/etat` en rend l'état dans `discussion`.
 *   POST /toile/touche → { ok } (rôle `wall`) : un geste garde la toile 5 min.
 *   GET  /toile/compteur → { aujourdhui, plafond, estimation_centimes } (rôle `wall`).
 * Une pièce `vignette` porte dans `donnees.config` la config de la carte dans le catalogue du rôle. La voix de
 * la maison (`composerEtPublier(…, "voix")`, sans composition) garde la composition par `oneShot`.
 * Le journal ne dit jamais la question, la réponse ni l'écran.
 */
import express, { Router, type Request, type Response } from "express";
import type { OneShot } from "../llm/one-shot.js";
import type { Role } from "./roles.js";
import type { SceneCard } from "./scene.js";
import { etatCle, type LireEtat } from "./mur-types.js";
import type { EcouteMur } from "./mur/ecoute.js";
import type { EtatDiscussion } from "./mur/discussion.js";
import { CENTIMES_PAR_COMPOSITION, MAX_ECRAN, MAX_PHRASE, PlafondToile, RAISON_ILLISIBLE, RAISON_NIVEAU2, RAISON_PLAFOND, TOILE_SYSTEM, parsePlan, toileQuestion } from "./toile.js";
import type { SourceToile, TableauToile } from "./regisseur.js";
import { depuisComposition, depuisPlat, planPassages, pourLeRole, reconnaitreToile, remplir, texteSeulToile, type PlanToile } from "./toile-pieces.js";
import { reconnaitrePassages } from "../pieces/passages-ligne.js";
import { lireTypesAnnonces, type Composition, type TypePiece } from "../pieces/schema.js";
import { piecesAcces } from "../pieces/demande.js";
import type { ContexteResolution, EtatHa } from "../pieces/resolveurs.js";
import { lieuxMeteo, meteoDuLieu } from "../pieces/resolveurs-base.js";
import type { EnCoursMur } from "./mur/en-cours.js";
import { QuestionsEnAttente } from "../pieces/question-attente.js";
import { MOTEUR_INCONNU, MOTEUR_REGLES, type Moteur } from "./mur/moteur.js";
import { ArretDemande } from "./maison/arret.js";

export interface ToileDeps {
  oneShot: OneShot;
  /**
   * La réponse d'Igor ; `appareil` = l'identifiant du mur appairé (res.locals.murDevice), s'il est connu ;
   * `o.ecran` le résumé de ce que montre la toile, `o.types` les types de pièces que la page dessine. Rend le
   * texte, ou le texte et la composition du tour.
   */
  repondre: (question: string, role: Role, appareil?: string, o?: { ecran?: string; types?: TypePiece[] }) => Promise<string | { texte: string; composition?: Composition; moteur?: Moteur }>;
  catalogue: (role: Role) => SceneCard[];
  lisible: (role: Role, entityId: string) => boolean;
  readState: LireEtat;
  alarmes: () => string[];
  plafond: PlafondToile;
  tableau: TableauToile;
  /** B2 : les phrases de niveau 1 de la musique et du Bureau (site/b2-branchement.ts), essayées en premier. */
  niveau1?: ReadonlyArray<(question: string, o: { appareil?: string; role: Role }) => Promise<PlanToile | undefined>>;
  /** Les questions en attente, par mur (pieces/question-attente.ts). */
  questions?: QuestionsEnAttente;
  /** Le compte des tours du jour du mur (les essais) ; sinon TOURS_PAR_JOUR. */
  tours?: PlafondToile;
  /**
   * Les quotas du mur (rôle `talk`, demandes par minute, plafond du jour), partagés avec `/toile/recents/rouvrir`
   * (site/mur-branchement.ts) ; sinon ceux de `tours`, de `plafond` et de `now`, tenus par le routeur.
   */
  admission?: Admission;
  now?: () => number;
  /** Le journal : la cause d'une panne (jamais la question, la réponse ni l'écran). */
  log?: (ligne: string) => void;
  /** Écrans du mur (B1) : chaque plan publié par ce mur, pour ses Récents (site/mur/recents.ts). */
  apresPlan?: (appareil: string, question: string, plan: PlanToile) => string | undefined | void;
  /** L'id du Récent du dernier plan de chaque mur : rendu avec le plan (`recent_id`), vidé avec `enCours` quand la clé est retirée. */
  derniersRecents?: Map<string, string>;
  /** La conversation vocale (l'oreille, site/mur/ecoute.ts) : `GET /toile/etat` en rend l'état dans `vocal`. */
  vocal?: EcouteMur;
  /**
   * Le mode discussion de l'oreille (site/mur/discussion.ts, croquis 160) : `GET /toile/etat` rend l'état rapporté par
   * l'oreille dans `discussion` ; `POST /toile/discussion {actif}` pose l'ordre du mur.
   */
  discussion?: EtatDiscussion;
  /** Le plan en cours de chaque mur (site/mur/en-cours.ts) : `GET /toile/etat` en rend les pièces déjà composées. */
  enCours?: EnCoursMur;
  /** Le réglage des passages d'un mur (site/mur/passages.ts `reglerPassagesMur`), pour la règle de niveau 1. */
  reglerPassages?: (appareil: string, a: { ligne: string }) => Promise<{ phrase: string; regle: boolean }>;
  /**
   * La maison qui écoute (site/maison/maison.ts `etatMur`) : `sourdine`, `invite`, `seul`, `locuteur`, ajoutés à
   * `GET /toile/etat` pour un rôle `wall`. Un tour annulé par l'arrêt (site/maison/arret.ts) : 409 `arrete`.
   */
  etatMaison?: () => Record<string, unknown>;
}

export const MAX_QUESTION = 500;
/** Ce que le mur affiche quand le tour d'Igor ne rend ni texte ni pièce. */
export const PHRASE_VIDE = "Igor n'a rien répondu. Réessayez dans un instant.";
const cause = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 160);
/** Demandes de niveau 2 (une réponse d'Igor chacune) par minute. */
export const DEMANDES_PAR_MINUTE = 10;
/** Tours d'Igor demandés depuis le mur, par jour (comme le quota de /igor/ask d'un appareil). */
export const TOURS_PAR_JOUR = 300;
const MAX_TOKENS_TOILE = 600;

/**
 * Les quotas d'une demande du mur qui coûte quelque chose (un tour d'Igor, ou un appel à igor-geo) : le rôle doit
 * pouvoir parler (`talk`), 10 demandes par minute au plus, puis les plafonds du jour. Un seul jeu de compteurs pour
 * tout le mur : les trajets et les passages de niveau 1, « Rouvrir », et les tours d'Igor y passent ensemble.
 */
export class Admission {
  private readonly demandes: number[] = [];

  /** Les plafonds sont lus à chaque demande (les essais les remplacent en route). */
  constructor(private readonly tours: () => PlafondToile, private readonly plafond: () => PlafondToile, private readonly now: () => number) {}

  /** Prend une demande : undefined si elle est admise, sinon le statut et le corps de la réponse. */
  prendre(role: Role): { status: 403 | 429; corps: { error: string } } | undefined {
    if (!role.talk) return { status: 403, corps: { error: "not allowed" } };
    const t = this.now();
    while (this.demandes.length && t - this.demandes[0] >= 60_000) this.demandes.shift();
    if (this.demandes.length >= DEMANDES_PAR_MINUTE) return { status: 429, corps: { error: "too many" } };
    // Le compte des tours du routeur d'abord (M-3) ; le plafond partagé (avec le résumé, la recherche) ne compte qu'un tour qui part : s'il refuse, le tour du jour pris est rendu (M-b).
    if (!this.tours().prendre()) return { status: 429, corps: { error: "plafond" } };
    if (!this.plafond().prendre()) {
      this.tours().rendre();
      return { status: 429, corps: { error: "plafond" } };
    }
    this.demandes.push(t);
    return undefined;
  }

  /** Un tour refusé avant le modèle ne compte pas : il est rendu aux deux plafonds. */
  rendre(): void {
    this.tours().rendre();
    this.plafond().rendre();
  }
}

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

/** Les champs de la maison qui écoute, ou rien (une panne n'empêche jamais l'état de la toile). */
function maisonDuMur(d: ToileDeps): Record<string, unknown> {
  try {
    return d.etatMaison?.() ?? {};
  } catch {
    return {};
  }
}

export function alarmeActive(d: Pick<ToileDeps, "alarmes" | "readState">): boolean {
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

/** Le contexte des résolveurs pour un rôle du mur (niveau 1 : aucun bouton ⚡, aucun jeton). */
function contexteMur(d: ToileDeps, role: Role, cartes: readonly SceneCard[], appareil?: string): ContexteResolution {
  const a = piecesAcces();
  return {
    ecran: "mur",
    lisible: (id) => d.lisible(role, id),
    etats: a.etats ?? (async () => [] as EtatHa[]),
    ...(a.meteo ? { meteo: a.meteo } : {}),
    ...(a.geo ? { geo: a.geo } : {}),
    geoNiveau: role.geo,
    ...(a.entitesDeLaPiece ? { entitesDeLaPiece: a.entitesDeLaPiece } : {}),
    cartes,
    ...(appareil ? { appareil } : {}),
    now: d.now ?? Date.now,
  };
}

/**
 * « les prochains arrêts de la ligne J » (niveau 1, sans modèle) : règle les passages de CE mur, comme l'outil
 * `regler_passages_mur`, et rend le plan (l'écran passages, ou la phrase). Rien sans appareil du mur connu.
 */
async function planDesPassages(d: ToileDeps, question: string, appareil: string | undefined): Promise<PlanToile | undefined> {
  if (!appareil || !d.reglerPassages) return undefined;
  const demande = reconnaitrePassages(question);
  if (!demande) return undefined;
  const r = await d.reglerPassages(appareil, demande).catch((e: unknown) => {
    d.log?.(`[toile] réglage des passages en échec : ${cause(e)}`);
    return undefined;
  });
  return r ? planPassages(r.phrase, r.regle) : undefined;
}

/**
 * Publie sur la toile le plan d'un réglage de passages dit à la voix (site/mur/pieces-voix.ts `reglagePassagesVoix`) :
 * l'écran passages, ou la phrase si rien n'est gardé.
 */
export async function publierPassagesDits(d: ToileDeps, role: Role, appareil: string, r: { phrase: string; regle: boolean; question?: string }): Promise<void> {
  const plein = await remplir(planPassages(r.phrase, r.regle), contexteMur(d, role, d.catalogue(role), appareil));
  d.tableau.publier(plein, "voix");
  noterPlan(d, appareil, r.question ?? "", plein);
}

/**
 * Garde le plan publié par ce mur dans ses Récents (`apresPlan`) et retient l'id du Récent pour `GET /toile/etat` :
 * la page s'en sert pour jeter une fenêtre à la corbeille. Sans Récent gardé, pas d'id (l'ancien est oublié).
 */
export function noterPlan(d: ToileDeps, appareil: string, question: string, plan: PlanToile): string | undefined {
  let id: string | undefined;
  try {
    const r = d.apresPlan?.(appareil, question, plan);
    id = typeof r === "string" && r ? r : undefined;
  } catch {
    id = undefined;
  }
  if (id) d.derniersRecents?.set(appareil, id);
  else d.derniersRecents?.delete(appareil);
  return id;
}

/** Un refus du tour AVANT tout appel au modèle (mur sans propriétaire, rôle muet, Igor non branché) : rendu aux plafonds. */
export class AvantModele extends Error {}

/**
 * Compose la toile pour une question et la réponse d'Igor, puis la publie. `composition` : les pièces que le
 * tour d'Igor a composées (le mur). Sans composition : la voix de la maison compose encore par `oneShot`, sous
 * le plafond ; le mur montre la réponse en texte. Le niveau 1 ne consomme pas le plafond.
 */
export async function composerEtPublier(d: ToileDeps, question: string, reponse: string, source: SourceToile, role: Role, ecran?: string, composition?: Composition): Promise<PlanToile> {
  const cartes = d.catalogue(role);
  let plan = reconnaitreToile(question, camerasLisibles(d, role, cartes));
  if (plan) {
    if (reponse.trim()) plan = { ...plan, phrase: reponse.trim().slice(0, MAX_PHRASE) };
  } else if (composition) {
    plan = depuisComposition(composition, reponse, RAISON_NIVEAU2);
    if (!plan.pieces.length && reponse.trim().length > plan.phrase.length) plan = texteSeulToile(reponse, RAISON_NIVEAU2, plan.phrase);
  } else if (source !== "voix") {
    // Le tour d'Igor n'a rien composé : sa réponse, en texte si elle dépasse la phrase.
    plan = texteSeulToile(reponse, RAISON_NIVEAU2);
    if (plan.pieces.length && reponse.trim().length <= MAX_PHRASE) plan = { ...plan, pieces: [] };
  } else if (d.plafond.prendre()) {
    const texte = await d.oneShot(TOILE_SYSTEM, toileQuestion(question, reponse, (ecran ?? "").slice(0, MAX_ECRAN), cartes), MAX_TOKENS_TOILE).catch(() => undefined);
    const lu = parsePlan(texte, { cartes, lisible: (id) => d.lisible(role, id) });
    if (!lu) plan = texteSeulToile(reponse, RAISON_ILLISIBLE);
    else {
      plan = depuisPlat(lu);
      if (!plan.phrase) plan = { ...plan, phrase: reponse.trim().slice(0, MAX_PHRASE) };
      if (!plan.pieces.length && reponse.trim().length > plan.phrase.length) plan = texteSeulToile(reponse, plan.raison, plan.phrase);
    }
  } else {
    plan = texteSeulToile(reponse, RAISON_PLAFOND);
  }
  plan = await remplir(plan, contexteMur(d, role, cartes));
  d.tableau.publier(plan, source);
  return plan;
}

export function createToileRouter(d: ToileDeps): Router {
  const router = Router();
  const now = d.now ?? Date.now;
  const corps = express.json({ limit: "8kb" });
  const toursParDefaut = new PlafondToile(TOURS_PAR_JOUR, now);
  const admission = d.admission ?? new Admission(() => d.tours ?? toursParDefaut, () => d.plafond, now);
  const questions = d.questions ?? new QuestionsEnAttente(now);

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
    const appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : undefined;
    const types = lireTypesAnnonces(req.headers["x-igor-pieces"]);
    // La réponse à la question en attente d'Igor (« la troisième », « oui ») : un tour d'Igor, la question rappelée.
    // Lue sans être consommée : elle ne l'est qu'une fois le tour accepté (un 429 la laisse en attente, M-3). Elle
    // passe avant le niveau 1 (le « Lequel ? » de la musique compris, M-5).
    const reponseAttendue = appareil ? questions.repondre(appareil, question, { garder: true }) : undefined;
    // B2 : la musique et le Bureau (niveau 1, sans modèle), avant le reste ; leurs plans vont aux Récents.
    for (const n1 of reponseAttendue ? [] : d.niveau1 ?? []) {
      const p = await n1(question, { ...(appareil ? { appareil } : {}), role }).catch((e: unknown) => {
        d.log?.(`[toile] niveau 1 en échec : ${cause(e)}`);
        return undefined;
      });
      if (!p) continue;
      const plein = await remplir(p, contexteMur(d, role, cartes));
      d.tableau.publier(plein, "mur");
      const recent_id = appareil ? noterPlan(d, appareil, question, plein) : undefined;
      res.json({ plan: pourLeRole(plein, cartes), moteur: MOTEUR_REGLES, ...(recent_id ? { recent_id } : {}) });
      return;
    }
    // Le niveau 1 qui sort de la maison (le réglage des passages, un trajet) appelle igor-geo : il passe sous les mêmes
    // quotas qu'une demande ordinaire (talk, 10 par minute, plafond du jour) AVANT tout appel (I-1). Pris une seule fois.
    let admis = false;
    const admettre = (): boolean => {
      if (admis) return true;
      const refus = admission.prendre(role);
      if (refus) {
        res.status(refus.status).json(refus.corps);
        return false;
      }
      admis = true;
      return true;
    };
    if (!reponseAttendue && appareil && d.reglerPassages && reconnaitrePassages(question)) {
      if (!admettre()) return;
      const reglage = await planDesPassages(d, question, appareil);
      if (reglage) {
        const plein = await remplir(reglage, contexteMur(d, role, cartes, appareil));
        d.tableau.publier(plein, "mur");
        const recent_id = appareil ? noterPlan(d, appareil, question, plein) : undefined;
        res.json({ plan: pourLeRole(plein, cartes), moteur: MOTEUR_REGLES, ...(recent_id ? { recent_id } : {}) });
        return;
      }
    }
    const simple = reponseAttendue ? undefined : reconnaitreToile(question, camerasLisibles(d, role, cartes));
    if (simple) {
      if (simple.pieces.some((p) => p.type === "explorer" && p.ref.itineraire) && !admettre()) return;
      const plein = await remplir(simple, contexteMur(d, role, cartes));
      d.tableau.publier(plein, "mur");
      const recent_id = appareil ? noterPlan(d, appareil, question, plein) : undefined;
      res.json({ plan: pourLeRole(plein, cartes), moteur: MOTEUR_REGLES, ...(recent_id ? { recent_id } : {}) });
      return;
    }
    if (!admettre()) return;
    // Le plan en cours de ce mur finit avec son tour : après la publication, ou après un échec.
    const fini = (): void => { if (appareil) d.enCours?.finir(appareil); };
    // Le tour est accepté : la question en attente est consommée maintenant.
    if (reponseAttendue && appareil) questions.oublier(appareil);
    let reponse: string;
    let composition: Composition | undefined;
    let moteur: Moteur = MOTEUR_INCONNU;
    try {
      const r = await d.repondre(reponseAttendue ?? question, role, appareil, { ...(ecran ? { ecran } : {}), types });
      reponse = typeof r === "string" ? r : r.texte;
      composition = typeof r === "string" ? undefined : r.composition;
      if (typeof r !== "string" && r.moteur) moteur = r.moteur;
    } catch (e) {
      // Stop (POST /toile/arreter) : la génération est annulée, rien n'est publié ; le mur a déjà fermé sa zone.
      if (e instanceof ArretDemande) {
        fini();
        d.log?.("[toile] tour d'Igor arrêté");
        res.status(409).json({ error: "arrete" });
        return;
      }
      // Un tour refusé avant le modèle ne compte pas : il est rendu aux deux plafonds. Un tour qui a échoué
      // après des appels au modèle (délai, boucle d'outils) a déjà coûté : il reste compté.
      if (e instanceof AvantModele) {
        admission.rendre();
      }
      fini();
      d.log?.(`[toile] tour d'Igor en échec : ${cause(e)}`);
      res.status(502).json({ error: "igor unavailable" });
      return;
    }
    // Ni texte ni pièce : rien à montrer. Le mur le dit (le modèle a répondu : le tour reste compté).
    if (!reponse.trim() && !composition?.pieces.length) {
      fini();
      d.log?.("[toile] tour d'Igor sans réponse");
      res.status(502).json({ error: "vide", phrase: PHRASE_VIDE });
      return;
    }
    let plan: PlanToile;
    try {
      plan = await composerEtPublier(d, reponseAttendue ?? question, reponse, "mur", role, ecran, composition);
    } finally {
      fini();
    }
    const recent_id = appareil ? noterPlan(d, appareil, reponseAttendue ?? question, plan) : undefined;
    // Une pièce question posée : la phrase suivante de ce mur, pendant 1 min, peut y répondre.
    const q = plan.question ? plan.pieces.find((p) => p.id === plan.question) : undefined;
    if (appareil && q) {
      const choix = Array.isArray(q.ref.choix) ? (q.ref.choix as Array<{ texte?: unknown }>).map((c) => String(c.texte ?? "")).filter(Boolean) : [];
      questions.poser(appareil, { question: String(q.ref.question ?? ""), choix });
    }
    res.json({ plan: pourLeRole(plan, d.catalogue(role)), moteur, ...(recent_id ? { recent_id } : {}) });
  });

  router.get("/toile/meteo", async (req: AvecRole, res: Response) => {
    const role = req.role;
    if (!estMur(role) || etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const lieu = typeof req.query.lieu === "string" ? req.query.lieu : "maison";
    if (lieu !== "maison" && !/^zone\.[a-z0-9_]{1,60}$/.test(lieu)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const ctx = contexteMur(d, role, []);
    const lu = await meteoDuLieu(ctx, lieu);
    if (!lu) {
      res.status(404).json({ error: "lieu inconnu" });
      return;
    }
    const lieux = lieuxMeteo(await ctx.etats().catch(() => [] as EtatHa[]));
    res.json({ ...lu, lieux });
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
    // Le plan en cours : seulement clé présente (sinon le verrou et rien d'autre), pour CE mur.
    const appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : undefined;
    const cleOn = etatCle(d.readState) === "on";
    // Clé retirée : la table est vidée aussi, un ancien plan ne revient pas à la clé reposée.
    if (!cleOn && appareil) {
      d.enCours?.finir(appareil);
      d.derniersRecents?.delete(appareil);
    }
    const suivi = !alarme && cleOn && appareil ? d.enCours?.lire(appareil) : undefined;
    const enCours = suivi
      ? { demande: suivi.demande, pieces: pourLeRole({ v: 1, phrase: "", pieces: suivi.pieces, suite: [], niveau: 2, raison: "" }, d.catalogue(role)).pieces }
      : undefined;
    const vocal = !alarme && cleOn ? d.vocal?.lire() : undefined;
    const discussion = !alarme && cleOn ? d.discussion?.lire() : undefined;
    // Ce que l'oreille entend et dit (0.103.0) : deux booléens, absents d'une oreille qui ne les envoie pas.
    const voix = !alarme && cleOn ? d.vocal?.voix() : undefined;
    const recentId = e.plan && e.mode === "toile" && cleOn && appareil ? d.derniersRecents?.get(appareil) : undefined;
    // La source du plan (« voix » : la réponse a été dite, le mur n'en montre que les pièces ; jamais la phrase).
    const source = e.plan && e.mode === "toile" ? d.tableau.sourceDuDernier() : undefined;
    res.json({ mode: e.mode, ...(e.plan && e.mode === "toile" ? { plan: { ...pourLeRole(e.plan as PlanToile, d.catalogue(role)), ...(source ? { source } : {}) } } : {}), ...(recentId ? { recent_id: recentId } : {}), ...(enCours ? { en_cours: enCours } : {}), ...(vocal ? { vocal } : {}), ...(discussion ? { discussion } : {}), ...(voix ? { voix } : {}), ...maisonDuMur(d), raison: e.raison, version: e.version });
  });

  // Le mode discussion (croquis 160) : l'appui long sur « Demander à Igor » l'ouvre, « Finir la discussion » le ferme.
  // Le mur ne fait que poser l'ordre ; ce qu'il montre ensuite est l'état rapporté par l'oreille. Rôle `wall`, clé `on`.
  // Clé retirée : le mur ne peut plus ouvrir, mais peut toujours fermer (une discussion ouverte avant ne doit pas
  // rester sans bouton). 6 ordres par minute au plus : chacun fait parler l'oreille.
  const ordresMur: number[] = [];
  router.post("/toile/discussion", corps, (req: AvecRole, res: Response) => {
    if (!estMur(req.role)) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (!d.discussion) {
      res.status(503).json({ error: "not configured" });
      return;
    }
    const actif = (req.body as { actif?: unknown } | undefined)?.actif;
    if (typeof actif !== "boolean" || Object.keys(req.body as object).length !== 1) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (actif && etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const maintenant = Date.now();
    while (ordresMur.length && maintenant - ordresMur[0] > 60_000) ordresMur.shift();
    if (ordresMur.length >= 6) {
      res.status(429).json({ error: "too soon" });
      return;
    }
    ordresMur.push(maintenant);
    // Sans oreille, rien à ouvrir : le mur garde le geste d'un toucher.
    if (!d.discussion.presente()) {
      res.status(409).json({ error: "no ear" });
      return;
    }
    d.discussion.demander(actif, "mur");
    d.log?.(`[mur] discussion ${actif ? "ouverte" : "fermée"} au mur`);
    res.json({ ok: true });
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
