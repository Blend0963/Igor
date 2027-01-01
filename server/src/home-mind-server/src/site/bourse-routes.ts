/**
 * La bourse pour l'application et le widget du téléphone (croquis 138, 16 décembre 2026), sur les deux portes
 * du site, montée par `coeur.monter` :
 *
 *   GET /bourse                  → { valeurs, introuvables, favoris, graphique, periodes, plus_suivis, note }
 *                                  (la même forme que `GET /toile/bourse` du mur)
 *   GET /bourse/serie?nom=&periode=jour|3jours|semaine|mois|6mois|an|5ans → la série (sources/bourse-serie.ts)
 *   GET /bourse/chercher?q=      → { resultats: [{ valeur, nom, place, type }] ≤ 6 }
 *   GET /bourse/actus?nom=       → { actus: [{ titre, source, quand, lien }] ≤ 6 } (liens https seulement)
 *   GET /bourse/marches          → { actus: [{ titre, source, quand, jour?, lien }] ≤ 8 } (sources/bourse-actus.ts)
 *   GET /bourse/explique         → { explication: { texte, quand, articles, sources } | null, mots: { nom: mot } }
 *   GET /bourse/explique?nom=&periode= → { explication | null, actus: [{ n?, titre, source, quand, jour?, lien }] ≤ 8 } ;
 *                                  `n` : le numéro à poser sur la courbe (site/bourse-explique.ts)
 *   GET /bourse/article?lien=    → { essentiel, comprendre, valeurs: [nom] } ; un lien rendu par Igor seulement
 *   PUT /bourse/valeurs { valeurs: [≤ 8] } → { favoris } : le propriétaire d'Igor ou un rôle administrateur ;
 *                                  écrit le réglage `bourse_valeurs` (le mur, l'application et le widget le lisent).
 *   GET /bourse/portefeuille     → { portefeuille } (site/bourse-portefeuille.ts, croquis 145 E) : parts × prix unitaire
 *   PUT /bourse/portefeuille { lignes: [{ valeur, parts, prixUnitaire }] ≤ 8 } → { portefeuille }
 *                                  Les deux : propriétaire d'Igor ou rôle administrateur (403 sinon, journalisé sans
 *                                  valeur) ; seulement des valeurs suivies ; jamais rendu par `GET /bourse`.
 *
 * Droit de lecture : celui de la météo (`droitMeteo` : un appareil avec propriétaire qui parle à Igor, ou une
 * personne au navigateur), sauf le PC borné (rôle `bureau` sans `admin`) : 403, comme pour les autres pages d'Igor. 60 demandes par minute et 5 000 par jour par appareil ou personne (429 `too soon`).
 * Erreurs `{ok: false, error}`. Le journal ne dit jamais une recherche. Des cours indicatifs, jamais un conseil.
 */
import { json, type Request, type Response, type Router } from "express";
import { corpsDe, type PorteCoeur } from "./coeur-acces.js";
import type { Role } from "./roles.js";
import { PhraseQuota } from "../llm/phrase.js";
import { droitMeteo } from "./meteo/routes.js";
import { serieBourse, estPeriodeBourse, type PeriodeBourse, type SerieBourse } from "../sources/bourse-serie.js";
import { ACTUS_MAX, chercherValeurs, favorisValides, type ResultatValeur } from "../sources/bourse-recherche.js";
import { ARTICLE_BOURSORAMA, nouvellesMarches, nouvellesValeur, type Nouvelle } from "../sources/bourse-actus.js";
import { autoriser, estAutorisee } from "../sources/lecture.js";
import type { ExpliqueBourse } from "./bourse-explique.js";
import { extraBourse, lireListeBourse, NOTE_BOURSE, valeursSuivies } from "./mur/bourse-mur.js";
import { calculerPortefeuille, portefeuilleValide, type CoursValeur, type LignePortefeuille } from "./bourse-portefeuille.js";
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
  /** Le portefeuille du propriétaire (fichier) ; absent : 503. */
  portefeuille?: { lire: () => LignePortefeuille[]; ecrire: (l: LignePortefeuille[]) => void };
  /** Essais : les lectures. */
  serie?: (nom: string, periode: string) => Promise<SerieBourse | { erreur: string }>;
  chercher?: (q: string) => Promise<ResultatValeur[] | { erreur: string }>;
  actus?: (nom: string) => Promise<Nouvelle[] | { erreur: string }>;
  marches?: () => Promise<Nouvelle[]>;
  /** Igor qui explique : un seul pour les deux portes (réponses et quota communs) ; absent : les titres seuls. */
  explique?: ExpliqueBourse;
}

export const ACTUS_AFFICHEES = 8;
/** Au-delà d'un mois, les dernières nouvelles n'expliquent plus la courbe : rien n'est affirmé. */
const PERIODES_EXPLIQUEES: readonly string[] = ["jour", "3jours", "semaine", "mois"];
const montree = ({ titre, source, quand, jour, lien }: Nouvelle): Nouvelle => ({ titre, source, quand, ...(jour ? { jour } : {}), lien });

const erreur = (res: Response, status: number, mot: string) => void res.status(status).json({ ok: false, error: mot });
const texte = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function mountBourse(router: Router, deps: BourseRoutesDeps, porte: PorteCoeur): void {
  const quota = new PhraseQuota(deps.now ?? Date.now, BOURSE_PAR_MINUTE, BOURSE_PAR_JOUR);
  const lire = deps.serie ?? ((nom, periode) => serieBourse(nom, periode));
  const marches = deps.marches ?? (() => nouvellesMarches());
  const actus = (nom: string) => (deps.actus ?? ((x) => nouvellesValeur(x)))(nom).catch(() => ({ erreur: "actualités indisponibles" }));
  const explique = deps.explique;
  if (porte === "site") router.use("/bourse", json({ limit: "2kb" }));

  const prendre = (req: Request, res: Response) => {
    const q = droitMeteo(req, res, porte, deps.proprietaire(), deps.log, "bourse");
    if (!q) return undefined;
    // Le PC borné (`bureau` sans `admin`) n'a aucune page d'Igor : la Bourse dirait les valeurs que le propriétaire suit.
    const role = (req as Request & { role?: Role }).role;
    if (role?.bureau && !role.admin) {
      erreur(res, 403, "réservé au PC administrateur");
      return undefined;
    }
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
    const r = await actus(nom);
    if ("erreur" in r) return erreur(res, 502, r.erreur);
    res.json({ ok: true, actus: r.slice(0, ACTUS_MAX).map(montree) });
  });

  router.get("/bourse/marches", async (req, res) => {
    if (!prendre(req, res)) return;
    const l = await marches().catch(() => undefined);
    if (!l) return erreur(res, 502, "actualités indisponibles");
    res.json({ ok: true, actus: l.slice(0, ACTUS_AFFICHEES).map(montree) });
  });

  router.get("/bourse/explique", async (req, res) => {
    const nom = texte(req.query.nom), periode = req.query.periode;
    if (req.query.nom !== undefined && (!nom || nom.length > 40 || !estPeriodeBourse(periode))) return erreur(res, 400, "requête refusée");
    if (!prendre(req, res)) return;
    if (!nom) {
      const [l, liste] = await Promise.all([marches().catch((): Nouvelle[] => []), lireListeBourse(lire)]);
      const valeurs = await Promise.all(liste.valeurs.map(async (v) => {
        const a = await actus(v.symbole);
        return { nom: v.nom, variation: v.variation_pct, titres: "erreur" in a ? [] : a };
      }));
      const r = await explique?.marches(l, [...valeurs, ...liste.introuvables.map((nom) => ({ nom, variation: null, titres: [] }))], liste.favoris);
      return void res.json({ ok: true, explication: r?.explication ?? null, mots: r?.mots ?? {} });
    }
    const [s, a] = await Promise.all([lire(nom, periode as string).catch(() => ({ erreur: "cours indisponibles" })), actus(nom)]);
    if ("erreur" in a) return erreur(res, 502, a.erreur);
    const debut = "erreur" in s ? undefined : s.points[0]?.t;
    // Une nouvelle tombée avant l'ouverture explique la séance : douze heures de marge.
    const dedans = debut === undefined || !PERIODES_EXPLIQUEES.includes(periode as string) ? [] : a.filter((n) => (n.quand ? Date.parse(n.quand) : n.jour ? Date.parse(`${n.jour}T20:00:00Z`) : -Infinity) >= debut - 12 * 3_600_000);
    const r = "erreur" in s ? undefined : await explique?.valeur(s.symbole, s, periode as PeriodeBourse, dedans);
    const reperes = a.filter((n) => r?.reperes.includes(n.lien)).sort((x, y) => Date.parse(x.quand ?? "") - Date.parse(y.quand ?? ""));
    const suite = a.filter((n) => !reperes.includes(n)).slice(0, ACTUS_AFFICHEES - reperes.length);
    res.json({ ok: true, explication: r?.explication ?? null, actus: [...reperes.map((n, i) => ({ n: i + 1, ...montree(n) })), ...suite.map(montree)] });
  });

  router.get("/bourse/article", async (req, res) => {
    const lien = texte(req.query.lien);
    if (!lien || lien.length > 600) return erreur(res, 400, "requête refusée");
    if (!prendre(req, res)) return;
    // Un article de Boursorama se reconnaît à sa forme : il reste lisible après un redémarrage d'Igor.
    if (ARTICLE_BOURSORAMA.test(lien)) autoriser(lien);
    else if (!estAutorisee(lien)) return erreur(res, 404, "article inconnu");
    const { valeurs, introuvables, favoris } = await lireListeBourse(lire);
    const r = await explique?.article(lien, [...valeurs.map((v) => v.nom), ...introuvables], favoris);
    if (!r) return erreur(res, 502, "résumé indisponible");
    res.json({ ok: true, ...r });
  });

  /** Le propriétaire d'Igor ou un administrateur ; sinon 403, journalisé sans valeur. */
  const reserve = (req: Request, res: Response, quoi: string) => {
    const q = prendre(req, res);
    if (!q) return undefined;
    const role = (req as Request & { role?: Role }).role;
    if (!(role?.admin || q.personne === deps.proprietaire())) {
      deps.log(`[bourse] ${q.qui} : ${quoi} REFUSÉ(S) (ni propriétaire ni administrateur)`);
      erreur(res, 403, "réservé au propriétaire d'Igor");
      return undefined;
    }
    return q;
  };

  const calculer = async (lignes: LignePortefeuille[]) => {
    const cours = new Map<string, CoursValeur>();
    await Promise.all(lignes.map(async (l) => {
      const r = await lire(l.valeur, "jour").catch(() => ({ erreur: "x" }));
      if (!("erreur" in r)) cours.set(l.valeur, { cours: r.cours, devise: r.devise, variation: r.variation_pct ?? null });
    }));
    return calculerPortefeuille(lignes, cours);
  };

  router.get("/bourse/portefeuille", async (req, res) => {
    if (!reserve(req, res, "portefeuille")) return;
    if (!deps.portefeuille) return erreur(res, 503, "portefeuille indisponible");
    const suivies = valeursSuivies(process.env.BOURSE_VALEURS);
    const lignes = deps.portefeuille.lire().filter((l) => suivies.includes(l.valeur));
    res.json({ ok: true, portefeuille: await calculer(lignes) });
  });

  router.put("/bourse/portefeuille", async (req, res) => {
    const q = reserve(req, res, "portefeuille");
    if (!q) return;
    if (!deps.portefeuille) return erreur(res, 503, "portefeuille indisponible");
    const lignes = portefeuilleValide(corpsDe(req)?.lignes, valeursSuivies(process.env.BOURSE_VALEURS));
    if (!lignes) return erreur(res, 400, "portefeuille refusé");
    try {
      deps.portefeuille.ecrire(lignes);
    } catch {
      return erreur(res, 500, "portefeuille non enregistré");
    }
    deps.log(`[bourse] ${q.qui} : portefeuille enregistré`);
    res.json({ ok: true, portefeuille: await calculer(lignes) });
  });

  router.put("/bourse/valeurs", async (req, res) => {
    const q = reserve(req, res, "favoris");
    if (!q) return;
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
