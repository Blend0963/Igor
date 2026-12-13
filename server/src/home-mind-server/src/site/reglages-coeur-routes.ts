/**
 * « Réglages d'Igor », le cœur (contrat K2) : les routes du magasin settings/store.ts.
 *
 * Navigateur (routeur des personnes, derrière le portail ; monté sous /reglages/coeur AVANT
 * le routeur des clés /reglages, qui répond 404 à tout le reste) :
 *   GET    /site/api/reglages/coeur                 { valeurs, secrets, schema, secretsSchema, historique, redemarrageAttendu }
 *   PUT    /site/api/reglages/coeur                 { <clé>: <valeur> } → { valeurs, redemarrageAttendu } | 400 { erreurs }
 *   PUT    /site/api/reglages/coeur/secrets/:cle    { valeur } → { cle, etat, redemarrageAttendu }
 *   DELETE /site/api/reglages/coeur/secrets/:cle    → { cle, etat: "vide", redemarrageAttendu }
 *   POST   /site/api/reglages/coeur/revenir         { index } → { valeurs, redemarrageAttendu }
 *   POST   /site/api/reglages/coeur/redemarrer      → 202, puis l'arrêt propre (Docker relance)
 * Toute écriture demande X-Igor-Site: 1. Droit : la page « appareils », un rôle qui n'est pas
 * un appareil, et, une fois le réglage `proprietaire` posé, ce seul utilisateur.
 *
 * Appareil signé (site/app-router.ts) : les mêmes sous /site/app/reglages/coeur, pour un rôle
 * `admin`, et, une fois `proprietaire` posé, un appareil dont `owner` est le propriétaire.
 * La porte des applications refuse « _ » dans l'adresse : un secret s'y écrit « cle-modele ».
 *
 * Les secrets sont écrits seulement : aucune réponse, aucune ligne du journal, aucune
 * notification ne porte une valeur. Chaque changement est noté et signalé dans Home Assistant.
 */
import { json, Router, type NextFunction, type Request, type Response } from "express";
import type { HaGate } from "./router.js";
import type { Identity, Role } from "./roles.js";
import type { Device } from "./devices.js";
import type { ReglagesStore } from "../settings/store.js";
import { schemaPublic, secret, secretsPublics } from "../settings/schema.js";

/** Le plus grand corps accepté : trois consignes de 8 000 caractères et le reste. */
export const REGLAGES_COEUR_MAX_BODY = 64 * 1024;

export interface ReglagesCoeurDeps {
  store?: ReglagesStore;
  ha?: Pick<HaGate, "call">;
  log: (line: string) => void;
  /** L'arrêt propre du serveur (Docker le relance) ; sans lui, /redemarrer répond 503. */
  arreter?: () => void;
  /** Rejoue les réglages dans process.env après une écriture (ce qui se lit à chaud prend effet). */
  appliquer?: () => void;
  /**
   * Après tout changement enregistré (réglage ou secret) : le site prévient les appareils si la
   * clé du mode dégradé qu'ils reçoivent a changé (site/cle-degradee.ts). Jamais de valeur passée.
   */
  apresChangement?: () => void;
}

type Answer = { status: number; body: unknown };
const indisponible: Answer = { status: 503, body: { error: "réglages indisponibles" } };

/** Qui écrit, d'où : « camille depuis le site », « « Téléphone » (camille) depuis le téléphone ». */
interface Auteur { par: string; prefix: string; moi?: string }

function prevenir(deps: ReglagesCoeurDeps, prefix: string, message: string): void {
  if (!deps.ha) return;
  void deps.ha.call("persistent_notification", "create", [], { title: "Igor · réglages", message })
    .catch(() => deps.log(`${prefix} Home Assistant n'a pas pu être prévenu (réglages du cœur)`));
}

export function lireReglages(store: ReglagesStore): Answer {
  return {
    status: 200,
    body: {
      valeurs: store.valeurs(),
      secrets: store.secrets(),
      schema: schemaPublic(),
      secretsSchema: secretsPublics(),
      historique: store.historique(),
      redemarrageAttendu: store.redemarrageAttendu(),
    },
  };
}

export function modifierReglages(deps: ReglagesCoeurDeps, changes: unknown, qui: Auteur): Answer {
  const store = deps.store;
  if (!store) return indisponible;
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return { status: 400, body: { erreurs: { _: "un objet { clé: valeur } est attendu" } } };
  // Le propriétaire ne se retire pas l'accès lui-même.
  const p = (changes as Record<string, unknown>).proprietaire;
  if (qui.moi !== undefined && typeof p === "string" && p.trim() && p.trim() !== qui.moi) {
    return { status: 400, body: { erreurs: { proprietaire: "vous vous retireriez l'accès à ces réglages : seul le propriétaire les ouvre" } } };
  }
  const r = store.modifier(changes, qui.par);
  if (!r.ok) return { status: 400, body: { erreurs: r.erreurs } };
  if (r.cles.length) {
    // Les noms des réglages, jamais leurs valeurs.
    deps.log(`${qui.prefix} réglages du cœur modifiés par ${qui.par} : ${r.cles.join(", ")}`);
    prevenir(deps, qui.prefix, `Les réglages du cœur d'Igor ont été modifiés par ${qui.par} : ${r.cles.join(", ")}.`);
    deps.appliquer?.();
    deps.apresChangement?.();
  }
  return { status: 200, body: { valeurs: store.valeurs(), redemarrageAttendu: store.redemarrageAttendu() } };
}

export function revenirReglages(deps: ReglagesCoeurDeps, body: unknown, qui: Auteur): Answer {
  const store = deps.store;
  if (!store) return indisponible;
  const index = body && typeof body === "object" ? (body as { index?: unknown }).index : undefined;
  const r = store.revenir(index, qui.par);
  if (!r.ok) return { status: 400, body: { erreurs: r.erreurs } };
  if (r.cles.length) {
    deps.log(`${qui.prefix} réglages du cœur remis à un état d'avant par ${qui.par} : ${r.cles.join(", ")}`);
    prevenir(deps, qui.prefix, `Les réglages du cœur d'Igor ont été remis à un état d'avant par ${qui.par}.`);
    deps.appliquer?.();
    deps.apresChangement?.();
  }
  return { status: 200, body: { valeurs: store.valeurs(), redemarrageAttendu: store.redemarrageAttendu() } };
}

/** « cle-modele » (adresse de l'application) ou « cle_modele ». */
const nomSecret = (brut: string) => brut.replace(/-/g, "_");

export function changerSecret(deps: ReglagesCoeurDeps, brut: string, valeur: unknown, effacer: boolean, qui: Auteur): Answer {
  const store = deps.store;
  if (!store) return indisponible;
  const cle = nomSecret(brut);
  const def = secret(cle);
  if (!def) return { status: 404, body: { error: "secret inconnu" } };
  const r = effacer ? store.effacerSecret(cle, qui.par) : store.ecrireSecret(cle, valeur, qui.par);
  if (!r.ok) return { status: 400, body: { erreur: r.erreur } };
  // Le nom de la clé, qui, d'où : jamais la valeur.
  deps.log(`${qui.prefix} clé ${def.titre} ${effacer ? "effacée" : "remplacée"} par ${qui.par}`);
  prevenir(deps, qui.prefix, `La clé ${def.titre} a été ${effacer ? "effacée" : "remplacée"} par ${qui.par}.`);
  deps.appliquer?.();
  deps.apresChangement?.();
  return { status: 200, body: { cle, etat: store.secrets()[cle], redemarrageAttendu: store.redemarrageAttendu() } };
}

function redemarrer(deps: ReglagesCoeurDeps, res: Response, qui: Auteur): void {
  if (!deps.arreter) {
    res.status(503).json({ error: "redémarrage indisponible" });
    return;
  }
  deps.log(`${qui.prefix} redémarrage demandé par ${qui.par}`);
  const arreter = deps.arreter;
  // La réponse part d'abord ; l'arrêt ensuite.
  res.on("finish", () => setImmediate(arreter));
  res.status(202).json({ ok: true });
}

type Asked = Request & { who?: Identity; role?: Role; deMur?: boolean };

/** Les routes du navigateur, à monter sous /reglages/coeur dans site/router.ts (avant /reglages). */
export function reglagesCoeurSiteRouter(deps: ReglagesCoeurDeps): Router {
  const router = Router();
  router.use((req: Asked, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    const role = req.role;
    const user = req.who?.user;
    const proprio = deps.store?.valeur("proprietaire");
    if (!user || !role || !role.pages.includes("appareils") || role.device || (typeof proprio === "string" && proprio !== user) || (req.deMur === true && typeof proprio !== "string")) {
      deps.log(`[site] ${user ?? "?"} (${role?.name ?? "?"}): REFUSED the core settings`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return;
    }
    next();
  });
  router.use(json({ limit: REGLAGES_COEUR_MAX_BODY }));
  const qui = (req: Asked): Auteur => ({ par: `${req.who!.user} depuis ${req.deMur === true ? "le mur" : "le site"}`, prefix: "[site]", moi: req.who!.user });
  const send = (res: Response, a: Answer) => res.status(a.status).json(a.body);

  router.get("/", (_req, res) => send(res, deps.store ? lireReglages(deps.store) : indisponible));
  router.put("/", (req: Asked, res) => send(res, modifierReglages(deps, req.body, qui(req))));
  router.put("/secrets/:cle", (req: Asked, res) => send(res, changerSecret(deps, String(req.params.cle), (req.body as { valeur?: unknown } | undefined)?.valeur, false, qui(req))));
  router.delete("/secrets/:cle", (req: Asked, res) => send(res, changerSecret(deps, String(req.params.cle), undefined, true, qui(req))));
  router.post("/revenir", (req: Asked, res) => send(res, revenirReglages(deps, req.body, qui(req))));
  router.post("/redemarrer", (req: Asked, res) => redemarrer(deps, res, qui(req)));
  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not found" });
  });
  // Un corps trop gros ou illisible : jamais la pile, jamais le corps.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "trop gros" : "requête illisible" });
  });
  return router;
}

/**
 * Les routes de l'application (site/app-router.ts, après la signature). Le corps brut doit
 * être lu avec la limite REGLAGES_COEUR_MAX_BODY sous /reglages/coeur, avant celle de /reglages.
 */
export function appReglagesCoeurRoutes(router: Router, deps: ReglagesCoeurDeps & { bodyOf: (req: Request) => Record<string, unknown> | undefined }): void {
  type Signed = Request & { device?: Device; role?: Role };
  const admin = (req: Signed, res: Response): Auteur | undefined => {
    res.setHeader("Cache-Control", "no-store");
    const d = req.device;
    const proprio = deps.store?.valeur("proprietaire");
    if (req.role?.admin && d && (typeof proprio !== "string" || d.owner === proprio)) {
      return { par: `« ${d.name} »${d.owner ? ` (${d.owner})` : ""} depuis le téléphone`, prefix: `[app] ${d.id}:`, moi: d.owner ?? "" };
    }
    deps.log(`[app] ${d?.id ?? "?"} (${req.role?.name ?? "?"}): REFUSED the core settings`);
    res.status(403).json({ error: "not allowed" });
    return undefined;
  };
  const send = (res: Response, a: Answer) => res.status(a.status).json(a.body);
  router.get("/reglages/coeur", (req: Signed, res) => {
    if (!admin(req, res)) return;
    send(res, deps.store ? lireReglages(deps.store) : indisponible);
  });
  router.put("/reglages/coeur", (req: Signed, res) => {
    const qui = admin(req, res);
    if (qui) send(res, modifierReglages(deps, deps.bodyOf(req), qui));
  });
  router.put("/reglages/coeur/secrets/:cle", (req: Signed, res) => {
    const qui = admin(req, res);
    if (qui) send(res, changerSecret(deps, String(req.params.cle), deps.bodyOf(req)?.valeur, false, qui));
  });
  router.delete("/reglages/coeur/secrets/:cle", (req: Signed, res) => {
    const qui = admin(req, res);
    if (qui) send(res, changerSecret(deps, String(req.params.cle), undefined, true, qui));
  });
  router.post("/reglages/coeur/revenir", (req: Signed, res) => {
    const qui = admin(req, res);
    if (qui) send(res, revenirReglages(deps, deps.bodyOf(req), qui));
  });
  router.post("/reglages/coeur/redemarrer", (req: Signed, res) => {
    const qui = admin(req, res);
    if (qui) redemarrer(deps, res, qui);
  });
}
