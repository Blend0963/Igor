/**
 * La bourse pour l'application et le widget du téléphone (croquis 138, 16 décembre 2026), sur les deux portes
 * du site, montée par `coeur.monter` :
 *
 *   GET /bourse                  → { valeurs, introuvables, favoris, graphique, periodes, plus_suivis, note }
 *                                  (la même forme que `GET /toile/bourse` du mur)
 *   GET /bourse/serie?nom=&periode=jour|3jours|semaine|mois|6mois|an|5ans → la série (sources/bourse-serie.ts)
 *   GET /bourse/chercher?q=      → { resultats: [{ valeur, nom, place, type }] ≤ 6 }
 *   GET /bourse/actus?nom=       → { actus: [{ titre, source, quand, lien }] ≤ 6 } (liens https seulement)
 *   PUT /bourse/valeurs { valeurs: [≤ 8] } → { favoris } : le propriétaire d'Igor ou un rôle administrateur ;
 *                                  écrit le réglage `bourse_valeurs` (le mur, l'application et le widget le lisent).
 *
 * Droit de lecture : celui de la météo (`droitMeteo` : un appareil avec propriétaire qui parle à Igor, ou une
 * personne au navigateur). 60 demandes par minute et 5 000 par jour par appareil ou personne (429 `too soon`).
 * Erreurs `{ok: false, error}`. Le journal ne dit jamais une recherche. Des cours indicatifs, jamais un conseil.
 */
import { json, type Request, type Response, type Router } from "express";
import { corpsDe, type PorteCoeur } from "./coeur-acces.js";
import type { Role } from "./roles.js";
import { PhraseQuota } from "../llm/phrase.js";
import { droitMeteo } from "./meteo/routes.js";
import { serieBourse, estPeriodeBourse, type SerieBourse } from "../sources/bourse-serie.js";
import { actusValeur, chercherValeurs, favorisValides, type ActuValeur, type ResultatValeur } from "../sources/bourse-recherche.js";
import { extraBourse, lireListeBourse, NOTE_BOURSE } from "./mur/bourse-mur.js";
import { applySettingsToEnv } from "../settings/apply.js";
import type { ReglagesStore } from "../settings/store.js";

export const BOURSE_PAR_MINUTE = 60;
export const BOURSE_PAR_JOUR = 5_000;

/** Écrit les favoris dans le réglage `bourse_valeurs` et les rend à l'environnement (lève si refusé). */
export function ecrireFavorisBourse(store: ReglagesStore, valeurs: string[], par: string): void {
  const r = store.modifier({ bourse_valeurs: valeurs }, par);
  if (!r.ok) throw new Error(Object.values(r.erreurs)[0] ?? "valeur refusée");
  applySettingsToEnv(store);
}

export interface BourseRoutesDeps {
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  /** Écrit les favoris ; absent : 503. */
  ecrireFavoris?: (valeurs: string[], par: string) => Promise<void> | void;
  now?: () => number;
  /** Essais : les lectures. */
  serie?: (nom: string, periode: string) => Promise<SerieBourse | { erreur: string }>;
  chercher?: (q: string) => Promise<ResultatValeur[] | { erreur: string }>;
  actus?: (nom: string) => Promise<ActuValeur[] | { erreur: string }>;
}

const erreur = (res: Response, status: number, mot: string) => void res.status(status).json({ ok: false, error: mot });
const texte = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function mountBourse(router: Router, deps: BourseRoutesDeps, porte: PorteCoeur): void {
  const quota = new PhraseQuota(deps.now ?? Date.now, BOURSE_PAR_MINUTE, BOURSE_PAR_JOUR);
  const lire = deps.serie ?? ((nom, periode) => serieBourse(nom, periode));
  if (porte === "site") router.use("/bourse", json({ limit: "2kb" }));

  const prendre = (req: Request, res: Response) => {
    const q = droitMeteo(req, res, porte, deps.proprietaire(), deps.log, "bourse");
    if (!q) return undefined;
    if (!quota.take(q.cle)) {
      erreur(res, 429, "too soon");
      return undefined;
    }
    res.setHeader("Cache-Control", "no-store");
    return q;
  };

  router.get("/bourse", async (req, res) => {
    if (!prendre(req, res)) return;
    const { favoris, valeurs, introuvables } = await lireListeBourse(lire);
    if (!valeurs.length && favoris.length) return erreur(res, 502, "cours indisponibles");
    res.json({ ok: true, valeurs, introuvables, favoris, ...extraBourse() });
  });

  router.get("/bourse/serie", async (req, res) => {
    const nom = texte(req.query.nom);
    if (!nom || nom.length > 40 || !estPeriodeBourse(req.query.periode)) return erreur(res, 400, "requête refusée");
    if (!prendre(req, res)) return;
    const r = await lire(nom, req.query.periode).catch(() => ({ erreur: "cours indisponibles" }));
    if ("erreur" in r) return erreur(res, r.erreur === "valeur inconnue" ? 404 : 502, r.erreur);
    res.json({ ok: true, ...r, note: NOTE_BOURSE });
  });

  router.get("/bourse/chercher", async (req, res) => {
    const q = texte(req.query.q);
    if (!q || q.length > 40) return erreur(res, 400, "requête refusée");
    if (!prendre(req, res)) return;
    const r = await (deps.chercher ?? ((x) => chercherValeurs(x)))(q).catch(() => ({ erreur: "recherche indisponible" }));
    if ("erreur" in r) return erreur(res, 502, r.erreur);
    res.json({ ok: true, resultats: r });
  });

  router.get("/bourse/actus", async (req, res) => {
    const nom = texte(req.query.nom);
    if (!nom || nom.length > 40) return erreur(res, 400, "requête refusée");
    if (!prendre(req, res)) return;
    const r = await (deps.actus ?? ((x) => actusValeur(x)))(nom).catch(() => ({ erreur: "actualités indisponibles" }));
    if ("erreur" in r) return erreur(res, 502, r.erreur);
    res.json({ ok: true, actus: r });
  });

  router.put("/bourse/valeurs", async (req, res) => {
    const q = prendre(req, res);
    if (!q) return;
    const role = (req as Request & { role?: Role }).role;
    if (!(role?.admin || q.personne === deps.proprietaire())) {
      deps.log(`[bourse] ${q.qui} : favoris REFUSÉS (ni propriétaire ni administrateur)`);
      return erreur(res, 403, "réservé au propriétaire d'Igor");
    }
    const favoris = favorisValides(corpsDe(req)?.valeurs);
    if (!favoris) return erreur(res, 400, "liste refusée");
    if (!deps.ecrireFavoris) return erreur(res, 503, "réglages indisponibles");
    try {
      await deps.ecrireFavoris(favoris, q.qui);
    } catch {
      return erreur(res, 500, "favoris non enregistrés");
    }
    deps.log(`[bourse] ${q.qui} : ${favoris.length} favori(s) enregistré(s)`);
    res.json({ ok: true, favoris });
  });
}
