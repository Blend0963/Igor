/**
 * Les routes des écrans du mur (équipe B1 : accueil, Maison, Récents, Nuit, Explorer), sous la porte du mur
 * (`/site/app/mur/api/…`). Montées dans `api` de mur-router.ts, donc atteintes même verrouillé : chaque route
 * vérifie elle-même le rôle `wall` et la clé (`binary_sensor.igor_cle` à "on"), sinon 403.
 *
 *   GET  /toile/accueil            agenda du jour, « En ce moment » (moments, autres), lumières allumées, épingles, nuit
 *   GET  /toile/maison             les pièces et leurs appareils (états, sans jeton)
 *   GET  /toile/maison/:piece      une pièce (ou « reseau ») avec ses jetons ⚡
 *   GET, PUT /toile/plan           le plan de la maison et la place des appareils, pour la maquette (plan.ts)
 *   GET  /toile/passages           les passages réglés pour ce mur, sinon ceux de l'arrêt le plus proche de la maison
 *   POST /toile/passages/annuler   remet le réglage d'avant (404 s'il n'y en a pas)
 *   GET  /toile/mots               la liste de mots français du clavier (texte brut, un mot par ligne, mise en cache)
 *   GET  /toile/recents            les Récents de ce mur
 *   POST /toile/recents/rouvrir    {id} → {plan} (données relues, jetons neufs, aucun appel à Mistral)
 *   POST /toile/recents/epingle    {id, oui}
 *   POST /toile/recents/oublier    {id}
 *   POST /toile/recents/jeter      {recent_id|plan_id, piece?} : une fenêtre part à la corbeille ; le Récent de ce mur est oublié un jour plus tard (404 s'il est inconnu)
 *   GET  /toile/options?e=<entité> la feuille d'options d'un appareil (appui long ; jetons, dont « avec valeur »)
 *   GET  /toile/fiche?ref=<jeton> la fiche d'une tuile (jeton opaque de 10 min, lié à ce mur) → {piece}
 *   POST /toile/moment/repondre   {id, choix: oui|non|plus_tard} → {ok, ouvrir?} : la réponse à un moment ou à une proposition
 *   POST /toile/envoyer            {lat, lon, nom?, mode?} → l'ordre `destination` aux téléphones du propriétaire du mur
 *   POST /toile/trajet, /toile/lieu   l'Explorer du mur : le trajet en quatre modes, l'avis d'Igor (explorer-routes.ts)
 *   POST /toile/ecran/veille       {} → « Éteindre l'écran » : l'ordre `ecran: veille` à ce mur seul (clé non exigée)
 *   *    /geo/*                    igor-geo pour la carte du mur, au niveau `geo` du rôle (jamais de jeton au navigateur)
 *
 * Aucune réponse ne porte une commande : seulement des jetons opaques (jetons-mur.ts), revérifiés au toucher par
 * `/pieces/agir`, qui pose la question des actions lourdes. Le journal ne dit ni position, ni titre, ni question.
 */
import express, { raw, Router, type Request, type Response } from "express";
import type { Role } from "../roles.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import type { EtatHa } from "../../pieces/resolveurs.js";
import type { DroitsAction } from "../../pieces/agir.js";
import type { ReglesMaison } from "../../jobs/maison-eteinte.js";
import type { PlanToile } from "../toile-pieces.js";
import { forwardTo, GEO_MAX_BODY, type GeoRelay } from "../geo-relay.js";
import { FICHES, fabriqueJetons, jetonFiche, type JetonsFiche } from "./jetons-mur.js";
import { ficheDe, voisinesDe } from "./fiche.js";
import { monterOptions } from "./options-route.js";
import { monterChiffres } from "./chiffres.js";
import { monterActualites } from "./actualites-mur.js";
import { monterBourse } from "./bourse-mur.js";
import type { SerieBourse } from "../../sources/bourse-serie.js";
import type { ResultatActualites } from "../../sources/actualites.js";
import { nouvelIdPiece, DUREE_BOUTONS_MS } from "../../pieces/compositeur.js";
import { JETON, pieceIgorSchema } from "../../pieces/schema.js";
import { memoirePerso, validerPerso, type MemoirePerso } from "./maison-perso.js";
import { memoirePlan, monterPlan, type MemoirePlan } from "./plan.js";
import { trouverReveils, vueReveil } from "./reveil.js";
import { detailPiece, lumieresAllumees, pourLeMur, vueMaison, type PieceHa, type RegistreHa } from "./maison.js";
import { readFileSync } from "node:fs";
import { maisonNoire, heureLocale, NUIT_DEBUT_H, NUIT_FIN_H } from "./nuit.js";
import type { ReponseAgir, Toucheur } from "../../pieces/agir-routes.js";
import { candidatsDuMur, minuteursDe, musiqueDe, MOMENTS_MAX, PLUS_TARD_ALERTE_MS, PLUS_TARD_MS, type Candidat, type EntreeMoments, type ReglagesMoments } from "./en-ce-moment.js";
import { proposer, rendezVousProche, type Geste, type PropositionFaite } from "./propositions.js";
import { MemoireMur } from "./memoire-mur.js";
import { Transitions } from "./transitions.js";
import { PhraseQuota } from "../../llm/phrase.js";
import { AGIR_PAR_JOUR, AGIR_PAR_MINUTE } from "../../pieces/agir-routes.js";
import { VIDES } from "./reglages-moments.js";
import type { SourcePassages } from "./passages.js";

/** Le nom donné au téléphone quand le mur envoie un lieu sans nom (une pièce de la conversation). */
const NOM_PAR_DEFAUT = "Lieu choisi sur le mur";
import { piecesVivantes, type RecentsMur, type Recent } from "./recents.js";
import { monterExplorerMur } from "./explorer-routes.js";
import { MODES_DESTINATION, type ModeDestination } from "../device-messages.js";
import type { PhraseLieu } from "../../llm/phrase-lieu.js";

export interface PorteeMur {
  lisible: (id: string) => boolean;
  droits: DroitsAction;
}

export interface RendezVous {
  titre: string;
  debut: number;
  journee: boolean;
  /** La fin et la couleur du calendrier, quand la source les connaît (la durée et le trait de couleur du mur). */
  fin?: number;
  couleur?: string;
}

export interface DepsEcrans {
  readState: LireEtat;
  etats: () => Promise<readonly EtatHa[]>;
  /** La série d'une valeur pour l'onglet Bourse (essais) ; absent : sources/bourse-serie.ts. */
  serieBourse?: (nom: string, periode: string) => Promise<SerieBourse | { erreur: string }>;
  /** Les titres d'un thème pour l'encart « Actualités » (essais) ; absent : sources/actualites.ts. */
  actualites?: (o: { theme: string; nombre: number }) => Promise<ResultatActualites>;
  /** L'historique pour « La maison en chiffres » (essais) ; absent : celui des pièces d'Igor (piecesAcces). */
  historiqueChiffres?: (id: string, de: number, a: number) => Promise<{ a: number; etat: string }[]>;
  /** Les pièces de Home Assistant (TopologyScanner) ; vide : « Toute la maison ». */
  pieces: () => readonly PieceHa[];
  /** Le registre de Home Assistant (site/mur/registre.ts) : entités cachées, appareils ; absent ou en panne : undefined. */
  registre?: () => RegistreHa | undefined;
  /** Ce que ce rôle (effectif, clé présente) lit et commande. */
  portee: (role: Role) => Promise<PorteeMur>;
  /** Les choix de la Maison (mur_maison_perso) ; sans lui, en mémoire. */
  perso?: MemoirePerso;
  /** Le plan de la maison (mur_plan.json) ; sans lui, pas de maquette. */
  plan?: MemoirePlan;
  /** Le mode invité et l'alarme : le plan ne s'enregistre pas alors. */
  invite?: () => boolean;
  alarme?: () => boolean;
  /** Le propriétaire de CET appareil est celui d'Igor (même condition que les pages du propriétaire, onglets.ts). */
  proprietaireDIgor?: (appareil: string) => boolean;
  /** Écrit les favoris de la bourse (réglage `bourse_valeurs`). */
  ecrireFavoris?: (valeurs: string[], par: string) => Promise<void>;
  /** Le propriétaire du mur (Device.owner), pour l'agenda et « Envoyer au téléphone ». */
  proprietaire: (appareil: string) => string | undefined;
  /** L'agenda du jour de cette personne (heure de la maison). */
  agenda?: (personne: string, de: number, a: number) => readonly RendezVous[];
  passages?: SourcePassages;
  regles?: () => ReglesMaison | undefined;
  eteinteDepuis?: () => number | undefined;
  fuseau: () => string;
  recents: RecentsMur;
  /** Recompose ce plan pour ce mur (résolveurs avec jetons) et le publie ; undefined si plus rien ne se résout. */
  rouvrir: (role: Role, appareil: string, r: Recent) => Promise<PlanToile | undefined>;
  /** L'id du Récent que `rouvrir` vient de garder pour ce mur (rendu avec le plan), si le cœur le connaît. */
  recentId?: (appareil: string) => string | undefined;
  /** « Au téléphone » : l'ordre `destination` aux téléphones `phone: "tout"` de cette personne ; leur nombre. */
  envoyerDestination?: (personne: string, d: { value: ModeDestination; nom: string; lat: number; lon: number }) => number;
  /** « L'avis d'Igor » sur un lieu touché dans l'Explorer (llm/phrase-lieu.ts) ; absent : 503. */
  lieu?: PhraseLieu;
  /**
   * « Éteindre l'écran » : l'ordre `ecran: veille` à cet appareil seul, puis l'accusé de réception de l'agent du mur
   * (au plus 5 s) : « accuse » (l'agent l'a reçu), « sans_accuse » (rien en 5 s : agent absent ou coupé),
   * « injoignable » (appareil inconnu ou retiré, l'ordre n'est pas parti).
   */
  eteindreEcran?: (appareil: string) => Promise<"accuse" | "sans_accuse" | "injoignable">;
  geo?: GeoRelay;
  /**
   * Les quotas du mur (ceux de `POST /toile/demander`, site/toile-routes.ts `Admission`) : « Rouvrir » un Récent qui
   * contient un itinéraire rappelle igor-geo et y passe avant tout appel. Sans lui, pas de quota (les essais).
   */
  admission?: { prendre: (role: Role) => { status: 403 | 429; corps: { error: string } } | undefined };
  /** Les jetons de fiche des tuiles (par défaut ceux du site, jetons-mur.ts). */
  fiches?: JetonsFiche;
  /** La table des transitions (depuis quand chaque entité est dans son état), tenue par le branchement. */
  transitions?: Transitions;
  /** Les « Plus tard », « Non » et réglages des propositions (`mur-propositions.json`) ; sans elle, en mémoire. */
  memoire?: MemoireMur;
  /** `mur-moments.json` (sonnettes, alertes, fins) ; sans lui, aucune sonnette et les alertes par défaut. */
  reglagesMoments?: () => ReglagesMoments;
  /** La phrase de tête du moment de cette personne (site/moments/moteur.ts `phraseMur`), gardée côté cœur : pas d'appel au modèle par lecture. */
  phraseMoment?: (personne: string | undefined) => Promise<{ phrase: string; mot: string | null } | undefined>;
  /** Le fichier de mots français du clavier du mur (liste de fréquence libre, public/site/mur-mots-fr.txt) ; absent : 404. */
  motsFr?: string;
  /** Le toucher d'un bouton ⚡ par le chemin de `POST /pieces/agir` (jeton revérifié, second toucher des actions lourdes). */
  agir?: (t: Toucheur, corps: { jeton: string }) => Promise<ReponseAgir>;
  now?: () => number;
  log?: (l: string) => void;
}

type AvecRole = Request & { role?: Role };
const estMur = (role: Role | undefined): role is Role => !!role && (role as { wall?: boolean }).wall === true;
const ID = /^[0-9a-f-]{36}$/;
/** `GET /toile/accueil?tous=1` : tous les moments candidats, 20 au plus. */
const MOMENTS_TOUS_MAX = 20;

/** Minuit et minuit suivant à l'heure de la maison (approché par le décalage du fuseau à `now`). */
export function journee(now: number, fuseau: string): { de: number; a: number } {
  let decalage = 0;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: fuseau, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
    decalage = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(now / 1000) * 1000;
  } catch { /* fuseau inconnu : UTC */ }
  const local = now + decalage;
  const de = Math.floor(local / 86_400_000) * 86_400_000 - decalage;
  return { de, a: de + 86_400_000 };
}

export function createEcransMurRouter(d: DepsEcrans): Router {
  const router = Router();
  const now = d.now ?? Date.now;
  const log = d.log ?? (() => {});
  const corps = express.json({ limit: "2kb" });

  router.use(["/toile/accueil", "/toile/maison", "/toile/passages", "/toile/passages/annuler", "/toile/recents", "/toile/envoyer", "/toile/ecran", "/toile/fiche", "/toile/moment", "/toile/phrase", "/toile/actualites", "/toile/bourse"], (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  /** Le mur, clé présente, et son appareil ; sinon 403 (et undefined). */
  const garde = (req: AvecRole, res: Response): { role: Role; appareil: string } | undefined => {
    const role = req.role;
    const appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : "";
    if (!estMur(role) || !appareil || etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return { role, appareil };
  };
  const memoire = d.memoire ?? new MemoireMur();
  const transitions = d.transitions ?? new Transitions();
  const reglagesMoments = d.reglagesMoments ?? (() => VIDES);
  const jetonsPour = (role: Role, appareil: string, p: PorteeMur) => fabriqueJetons({ porte: "mur", personne: "maison", role: role.name, appareil }, p.droits);

  // La feuille d'options d'un appareil (appui long dans la Maison, options-route.ts).
  monterOptions(router, { garde, portee: d.portee, etats: d.etats, jetonsPour: async (role, appareil) => jetonsPour(role, appareil, await d.portee(role)), now, log });
  // « La maison en chiffres » de l'accueil (chiffres.ts) : lecture seule.
  monterChiffres(router, { garde, portee: d.portee, etats: d.etats, pieces: d.pieces, ...(d.historiqueChiffres ? { historique: d.historiqueChiffres } : {}), now });

  // L'encart « Actualités » de l'accueil (actualites-mur.ts) : des titres, aucun lien.
  monterActualites(router, { garde, ...(d.actualites ? { actualites: d.actualites } : {}) });
  // L'onglet « Bourse » (bourse-mur.ts, croquis 137) : des cours indicatifs, aucun lien.
  monterBourse(router, {
    garde, now, ...(d.serieBourse ? { serie: d.serieBourse } : {}),
    ...(d.ecrireFavoris ? { ecrireFavoris: d.ecrireFavoris } : {}), ...(d.proprietaireDIgor ? { proprietaireDIgor: d.proprietaireDIgor } : {}),
  });

  // Le plan de la maison et la place des appareils (plan.ts), pour la maquette.
  monterPlan(router, {
    appareils: async (g) => {
      const p = await d.portee(g.role), f = jetonsPour(g.role, g.appareil, p);
      const v = vueMaison(await d.etats(), d.pieces(), p.lisible, d.registre?.(), { perso: perso.lire(), modifier: false, maintenant: now() });
      return v.pieces.flatMap((x) => (detailPiece(v, x.id, f)?.appareils ?? []).map((a) => ({ ...a, piece: x.nom })));
    },
    garde, lisible: async (role) => (await d.portee(role)).lisible, memoire: d.plan ?? memoirePlan(undefined), now, log,
    ...(d.proprietaireDIgor ? { proprietaireDIgor: d.proprietaireDIgor } : {}), ...(d.invite ? { invite: d.invite } : {}), ...(d.alarme ? { alarme: d.alarme } : {}),
  });

  const perso = d.perso ?? memoirePerso(undefined);
  const ecritures = new Map<string, number[]>();
  const modifier = (req: AvecRole): boolean => req.query.modifier === "1";

  router.get("/toile/maison/perso", (req: AvecRole, res: Response) => {
    if (!garde(req, res)) return;
    res.json({ perso: perso.lire() });
  });
  // Seulement le propriétaire d'Igor, clé présente ; 20 par minute et par mur.
  router.put("/toile/maison/perso", express.json({ limit: "96kb" }), (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (!d.proprietaireDIgor?.(g.appareil)) { res.status(403).json({ error: "réservé au propriétaire d'Igor" }); return; }
    const t = now(), recents = (ecritures.get(g.appareil) ?? []).filter((x) => t - x < 60_000);
    if (recents.length >= 20) { res.status(429).json({ error: "trop de demandes" }); return; }
    recents.push(t); ecritures.set(g.appareil, recents);
    const v = validerPerso((req.body as { perso?: unknown } | undefined)?.perso);
    if (!v) { res.status(400).json({ error: "bad request" }); return; }
    try { perso.ecrire(v); } catch { res.status(500).json({ error: "écriture impossible" }); return; }
    log(`[mur] ${g.appareil}: Maison personnalisée (${Object.keys(v).length} tuiles)`);
    res.json({ perso: v });
  });

  router.get("/toile/maison", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    try {
      const p = await d.portee(g.role);
      const v = vueMaison(await d.etats(), d.pieces(), p.lisible, d.registre?.(), { perso: perso.lire(), modifier: modifier(req), maintenant: now() });
      res.json({ pieces: v.pieces.map((x) => ({ ...x, appareils: x.appareils.map((a) => pourLeMur(a)) })), reseau: v.reseau.length > 0 });
    } catch {
      res.status(502).json({ error: "maison injoignable" });
    }
  });

  router.get("/toile/maison/:piece", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const id = String(req.params.piece ?? "");
    if (!/^[a-z0-9-]{1,48}$/.test(id)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    try {
      const p = await d.portee(g.role);
      const v = vueMaison(await d.etats(), d.pieces(), p.lisible, d.registre?.(), { perso: perso.lire(), modifier: modifier(req), maintenant: now() });
      const detail = detailPiece(v, id, jetonsPour(g.role, g.appareil, p));
      if (!detail) {
        res.status(404).json({ error: "pièce inconnue" });
        return;
      }
      res.json(detail);
    } catch {
      res.status(502).json({ error: "maison injoignable" });
    }
  });

  router.get("/toile/fiche", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const fiche = (d.fiches ?? FICHES).lire(typeof req.query.ref === "string" && JETON.test(req.query.ref) ? req.query.ref : undefined, g.appareil);
    if (!fiche) {
      res.status(404).json({ error: "fiche inconnue" });
      return;
    }
    try {
      const p = await d.portee(g.role);
      const etats = await d.etats();
      const e = etats.find((x) => x.entity_id === fiche.entite);
      // Le rôle peut avoir changé depuis la tuile : l'entité est relue au toucher.
      if (!e || !p.lisible(e.entity_id)) {
        res.status(404).json({ error: "fiche inconnue" });
        return;
      }
      const donnees = ficheDe(e, voisinesDe(e.entity_id, etats, p.lisible, d.registre?.()), p.lisible);
      const f = jetonsPour(g.role, g.appareil, p);
      // Jamais un bouton sans jeton : une action que ce rôle n'a pas le droit de faire n'est pas offerte.
      const boutons = donnees.boutons
        .map((b) => ({ b, jeton: f.service(b.libelle, b.service, b.entites, { repetable: true }) }))
        .filter((x): x is { b: typeof x.b; jeton: string } => !!x.jeton)
        .map(({ b, jeton }) => ({ libelle: b.libelle, jeton, ...(b.lourd ? { lourd: true } : {}) }));
      const t = (d.now ?? Date.now)();
      const piece = pieceIgorSchema.safeParse({
        id: nouvelIdPiece(), type: "fiche", sorte: "native", titre: donnees.titre,
        ref: { jeton: req.query.ref },
        donnees: { titre: donnees.titre, ...(donnees.etat ? { etat: donnees.etat } : {}), lignes: donnees.lignes, boutons },
        ...(boutons.length ? { vit_jusqua: t + DUREE_BOUTONS_MS } : {}),
      });
      if (!piece.success) {
        res.status(502).json({ error: "fiche illisible" });
        return;
      }
      res.json({ piece: piece.data });
    } catch {
      res.status(502).json({ error: "maison injoignable" });
    }
  });

  router.get("/toile/passages", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    // Le réglage de CE mur (sa ligne, son arrêt), sinon l'arrêt le plus proche. « aucun » : la page cache la carte.
    res.json(d.passages ? await d.passages.proches(g.appareil) : { etat: "indisponible", departs: [] });
  });

  // « Annuler » sous « Réglé… » : remet le réglage d'avant de ce mur (rôle `wall`, clé présente).
  router.post("/toile/passages/annuler", corps, (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (Object.keys((req.body ?? {}) as object).length) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!memoire.annulerPassages(g.appareil)) {
      res.status(404).json({ error: "rien à annuler" });
      return;
    }
    log("[mur] réglage des passages annulé");
    res.json({ ok: true });
  });

  /**
   * L'agenda du jour du propriétaire de ce mur (titre, heure, fin et couleur du calendrier) et le premier rendez-vous
   * du lendemain ; `panne` quand il est illisible.
   */
  const agendaDuJour = (appareil: string, t: number): { agenda: RendezVous[]; demain?: RendezVous; panne: boolean } => {
    const personne = d.proprietaire(appareil);
    if (!personne || !d.agenda) return { agenda: [], panne: false };
    const j = journee(t, d.fuseau());
    // Midi du lendemain : juste même quand la journée fait 23 ou 25 h (changement d'heure).
    const lendemain = journee(j.a + 12 * 3_600_000, d.fuseau());
    const vue = (o: RendezVous): RendezVous => ({
      titre: o.titre.slice(0, 60), debut: o.debut, journee: o.journee,
      ...(typeof o.fin === "number" && o.fin > o.debut && !o.journee ? { fin: o.fin } : {}),
      ...(/^#[0-9a-f]{6}$/i.test(o.couleur ?? "") ? { couleur: o.couleur } : {}),
    });
    try {
      const agenda = d.agenda(personne, j.de, j.a).filter((o) => o.journee || o.debut >= t - 3_600_000).slice(0, 5).map(vue);
      // Seulement ce qui commence demain : un rendez-vous de plusieurs jours est déjà dans la journée.
      const suivant = d.agenda(personne, lendemain.de, lendemain.a).find((o) => o.debut >= lendemain.de && o.debut < lendemain.a);
      return { agenda, ...(suivant ? { demain: vue(suivant) } : {}), panne: false };
    } catch {
      return { agenda: [], panne: true };
    }
  };

  /** « En ce moment » et la proposition d'Igor, recalculés à chaque lecture avec ce que CE rôle lit (clé présente). */
  const calculerMoments = async (appareil: string, p: PorteeMur, etats: readonly EtatHa[], agenda: { titre: string; debut: number; journee: boolean }[], t: number): Promise<{ candidats: Candidat[]; proposition?: PropositionFaite }> => {
    transitions.noter(etats, t);
    const h = heureLocale(t, d.fuseau());
    const nuit = h >= NUIT_DEBUT_H || h < NUIT_FIN_H;
    const base: Omit<EntreeMoments, "proposition"> = {
      etats, lisible: p.lisible, transitions, agenda,
      minuteurs: minuteursDe(etats, p.lisible, t),
      epingles: d.recents.epingles(appareil).map((r) => ({ id: r.id, titre: r.question || r.phrase })),
      reglages: reglagesMoments(), memoire, alarmes: d.regles?.()?.alarmes ?? [], now: t,
      ...(() => { const m = musiqueDe(etats, p.lisible); return m ? { musique: m } : {}; })(),
    };
    // Les passages ne sont lus que s'il y a un rendez-vous proche : jamais un appel à igor-geo pour rien.
    let passages = false;
    if (!nuit && d.passages && rendezVousProche(agenda, t)) passages = ((await d.passages.proches(appareil).catch(() => undefined))?.departs.length ?? 0) > 0;
    const registre = d.registre?.();
    const proposition = proposer({ ...base, nuit, passages, ...(registre ? { registre } : {}) });
    return { candidats: candidatsDuMur({ ...base, ...(proposition ? { proposition: proposition.moment } : {}) }), ...(proposition ? { proposition } : {}) };
  };

  router.get("/toile/accueil", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const t = now();
    let etats: readonly EtatHa[] = [];
    let p: PorteeMur;
    try {
      p = await d.portee(g.role);
      etats = await d.etats();
    } catch {
      res.status(502).json({ error: "maison injoignable" });
      return;
    }
    const f = jetonsPour(g.role, g.appareil, p);
    const allumees = lumieresAllumees(etats, p.lisible);
    const toutEteindre = allumees.length ? f.service("Tout éteindre", "light.turn_off", allumees.map((e) => e.entity_id)) : undefined;
    // L'agenda du jour du propriétaire du mur : heure et titre seulement, 5 au plus, clé présente.
    const personne = d.proprietaire(g.appareil);
    const lu = agendaDuJour(g.appareil, t);
    const agenda = lu.agenda;
    // Une panne n'est pas « rien à l'agenda » : le mur le dit (`pannes`).
    const pannes: string[] = [];
    if (lu.panne) {
      pannes.push("agenda");
      log("[mur] agenda illisible");
    }
    const { candidats } = await calculerMoments(g.appareil, p, etats, agenda, t);
    // `?tous=1` : le panneau « et N autres » demande tous les moments (20 au plus) ; mêmes règles d'accès.
    const plafond = req.query.tous === "1" ? MOMENTS_TOUS_MAX : MOMENTS_MAX;
    // Le réveil (Alarm Clocks) : seulement s'il y en a un au registre, lisible par ce mur.
    const [rev, ...autresRev] = trouverReveils(d.registre?.(), p.lisible);
    const reveil = rev ? vueReveil(rev, etats, f, p.lisible, autresRev) : undefined;
    const noir = maisonNoire({ eteinteDepuis: d.eteinteDepuis?.(), delaiS: d.regles?.()?.delai_s, now: t });
    res.json({
      a: t,
      agenda,
      ...(lu.demain ? { demain: lu.demain } : {}),
      allumes: { n: allumees.length, ...(toutEteindre ? { jeton: toutEteindre } : {}) },
      epingles: d.recents.epingles(g.appareil).map((r) => ({ ...r, pieces: piecesVivantes(r) })).map(({ id, question, phrase, pieces }) => ({ id, question, phrase, pieces: pieces.map((x) => ({ type: x.type, ...(x.titre ? { titre: x.titre } : {}) })) })),
      envoyer: !!(d.envoyerDestination && personne),
      moments: candidats.slice(0, plafond).map((c) => c.moment),
      autres: Math.max(0, candidats.length - plafond),
      noir,
      ...(reveil && (reveil.jeton || reveil.sonne) ? { reveil } : {}),
      ...(pannes.length ? { pannes } : {}),
    });
  });

  // La phrase d'Igor en haut de l'accueil : celle du widget du téléphone (« phrase du moment »), relue par le mur
  // toutes les 10 min. Le moteur la garde 20 min : aucun appel au modèle ici. Absente : 204 (le mur se tait).
  // La liste de mots français de la correction du clavier : servie à part (jamais dans igor-wall.js), gardée en cache
  // par le navigateur du mur ; texte brut, un mot par ligne, mêmes règles d'accès que le reste du mur.
  let motsCache: string | undefined;
  router.get("/toile/mots", (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    try {
      if (!d.motsFr) { res.status(404).end(); return; }
      motsCache ??= readFileSync(d.motsFr, "utf8");
      res.set("Cache-Control", "private, max-age=86400").type("text/plain; charset=utf-8").send(motsCache);
    } catch {
      res.status(404).end();
    }
  });

  router.get("/toile/phrase", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    try {
      const p = d.phraseMoment ? await d.phraseMoment(d.proprietaire(g.appareil)) : undefined;
      const phrase = typeof p?.phrase === "string" ? p.phrase.replace(/\s+/g, " ").trim().slice(0, 300) : "";
      if (!phrase) { res.status(204).end(); return; }
      const mot = typeof p?.mot === "string" && p.mot && phrase.includes(p.mot) ? p.mot : null;
      res.json({ phrase, mot });
    } catch {
      res.status(204).end();
    }
  });

  const CHOIX = new Set(["oui", "non", "plus_tard"]);
  // Le même quota que /pieces/agir (30 par minute et par mur), et un « Oui » à la fois par moment : deux
  // touchers simultanés n'agissent qu'une fois (le second reçoit 409).
  const quota = new PhraseQuota(now, AGIR_PAR_MINUTE, AGIR_PAR_JOUR);
  const enCours = new Set<string>();
  // Les gestes qui n'appellent ni le modèle ni Home Assistant mais mettent un ordre en file ou une notification
  // chez le propriétaire : 10 par minute et par mur (M3, M4).
  const quotaVeille = new PhraseQuota(now, 10, 500);
  const quotaEnvoi = new PhraseQuota(now, 10, 200);
  const NON_MASQUE_MS = 24 * 3_600_000;

  // Oui, Non, Plus tard : « Oui » n'appelle jamais le modèle ; chaque règle a son geste. Le moment est recalculé
  // pour CE rôle (une entité devenue illisible n'est plus un moment : 404), et une action repasse par le chemin de
  // /pieces/agir (jeton revérifié, second toucher des actions lourdes).
  router.post("/toile/moment/repondre", corps, async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const b = req.body as Record<string, unknown> | null | undefined;
    const id = b?.id, choix = b?.choix;
    if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).some((k) => k !== "id" && k !== "choix")
      || typeof id !== "string" || id.length < 1 || id.length > 100 || typeof choix !== "string" || !CHOIX.has(choix)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!quota.take(`moment:${g.appareil}`)) {
      res.status(429).json({ error: "too soon" });
      return;
    }
    const verrou = `${g.appareil}|${id}`;
    if (enCours.has(verrou)) {
      res.status(409).json({ error: "déjà en cours" });
      return;
    }
    enCours.add(verrou);
    try {
      await repondre(g, id, choix, res);
    } finally {
      enCours.delete(verrou);
    }
  });

  const repondre = async (g: { role: Role; appareil: string }, id: string, choix: string, res: Response): Promise<void> => {
    const t = now();
    let p: PorteeMur, etats: readonly EtatHa[];
    try {
      p = await d.portee(g.role);
      etats = await d.etats();
    } catch {
      res.status(502).json({ error: "maison injoignable" });
      return;
    }
    const { candidats, proposition } = await calculerMoments(g.appareil, p, etats, agendaDuJour(g.appareil, t).agenda, t);
    const c = candidats.find((x) => x.moment.id === id);
    if (!c) {
      res.status(404).json({ error: "moment inconnu" });
      return;
    }
    const genre = c.moment.genre;
    log(`[mur] moment ${genre} : ${choix}`);
    // Une alerte (fumée, gaz, eau, alarme) ne se met jamais de côté plus de 10 minutes : un mur n'a pas à la taire
    // une heure pour toute la maison.
    const delai = genre === "alerte" ? PLUS_TARD_ALERTE_MS : PLUS_TARD_MS;
    if (choix === "plus_tard") {
      memoire.plusTard(id, t + delai);
      res.json({ ok: true });
      return;
    }
    if (choix === "non") {
      if (genre === "proposition" && proposition) {
        memoire.non(proposition.sujet, t);
        memoire.plusTard(id, t + NON_MASQUE_MS);
      } else if (genre === "epingle") d.recents.epingler(g.appareil, id.slice("epingle-".length), false);
      else memoire.plusTard(id, t + delai);
      res.json({ ok: true });
      return;
    }
    // « Oui » : le geste de la règle, ou la fiche de l'entité regardée, ou rien.
    const geste: Geste | undefined = genre === "proposition" ? proposition?.oui : c.entite ? { fiche: c.entite } : undefined;
    // Une fiche ou un écran ouvert : la proposition est servie. Une action : seulement quand elle a réussi (ci-dessous).
    if (genre === "proposition" && geste && !("service" in geste)) memoire.plusTard(id, t + PLUS_TARD_MS);
    const fiche = (entite: string): void => {
      if (!p.lisible(entite)) {
        res.status(404).json({ error: "moment inconnu" });
        return;
      }
      res.json({ ok: true, ouvrir: { ecran: "fiche", ref: jetonFiche(g.appareil, entite, d.fiches ?? FICHES) } });
    };
    if (!geste) {
      res.json({ ok: true });
      return;
    }
    if ("ouvrir" in geste) {
      res.json({ ok: true, ouvrir: { ecran: geste.ouvrir.ecran } });
      return;
    }
    if ("fiche" in geste) return fiche(geste.fiche);
    // Une action : un jeton lié à ce mur, seulement si ce rôle peut la faire ; sinon la fiche, jamais une action à l'aveugle.
    const jeton = d.agir ? jetonsPour(g.role, g.appareil, p).service(geste.libelle, geste.service, geste.entites) : undefined;
    if (!jeton || !d.agir) return fiche(geste.repli);
    const r = await d.agir({ acteur: { porte: "mur", personne: "maison", role: g.role.name, appareil: g.appareil }, qui: `mur ${g.appareil}`, droits: p.droits, lisible: p.lisible }, { jeton });
    if (typeof r.body.confirmer === "string") {
      // Le second toucher : la page renvoie ce jeton et ce nonce à /pieces/agir.
      res.json({ ok: false, confirmer: r.body.confirmer, ...(typeof r.body.nonce === "string" ? { nonce: r.body.nonce } : {}), jeton });
      return;
    }
    if (genre === "proposition" && r.status === 200 && r.body.ok === true) memoire.plusTard(id, t + PLUS_TARD_MS);
    res.status(r.status).json(r.body);
  };

  router.get("/toile/recents", (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    res.json({ recents: d.recents.liste(g.appareil).map((r) => ({ ...r, pieces: piecesVivantes(r) })).map(({ id, a, question, phrase, pieces, epingle, oublier_a }) => ({ id, a, question, phrase, epingle, ...(oublier_a !== undefined ? { oublier_a } : {}), pieces: pieces.map((x) => ({ type: x.type, ...(x.titre ? { titre: x.titre } : {}) })) })) });
  });

  const lireId = (req: Request): string | undefined => {
    const id = (req.body as { id?: unknown } | undefined)?.id;
    return typeof id === "string" && ID.test(id) ? id : undefined;
  };

  router.post("/toile/recents/rouvrir", corps, async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const id = lireId(req);
    const r = id ? d.recents.lire(g.appareil, id) : undefined;
    if (!id || !r) {
      res.status(id ? 404 : 400).json({ error: id ? "inconnu" : "bad request" });
      return;
    }
    const pieces = piecesVivantes(r);
    // Un itinéraire rouvert rappelle igor-geo (recherche, HERE) : les mêmes quotas qu'une demande du mur.
    if (pieces.some((p) => p.type === "explorer" && !!(p.ref as { itineraire?: unknown }).itineraire)) {
      const refus = d.admission?.prendre(g.role);
      if (refus) {
        res.status(refus.status).json(refus.corps);
        return;
      }
    }
    const plan = await d.rouvrir(g.role, g.appareil, { ...r, pieces }).catch(() => undefined);
    if (!plan) {
      res.status(410).json({ error: "plus disponible" });
      return;
    }
    const recent_id = d.recentId?.(g.appareil);
    res.json({ plan, ...(recent_id ? { recent_id } : {}) });
  });

  router.post("/toile/recents/epingle", corps, (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const id = lireId(req);
    const oui = (req.body as { oui?: unknown } | undefined)?.oui;
    if (!id || typeof oui !== "boolean") {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!d.recents.epingler(g.appareil, id, oui)) {
      res.status(d.recents.lire(g.appareil, id) ? 409 : 404).json({ error: d.recents.lire(g.appareil, id) ? "trop d'épingles" : "inconnu" });
      return;
    }
    res.json({ ok: true });
  });

  router.post("/toile/recents/oublier", corps, (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const id = lireId(req);
    if (!id) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    res.status(d.recents.oublier(g.appareil, id) ? 200 : 404).json({ ok: true });
  });

  // La corbeille : `recent_id` (ou son alias `plan_id`) est l'id d'un Récent de CE mur, rendu avec le plan publié ; `piece`
  // (0 à 2), la fenêtre jetée si le plan en a plusieurs. Un id inconnu est 404 : jamais un élément que la page décrirait.
  router.post("/toile/recents/jeter", corps, (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const b = req.body as unknown;
    const o = b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : undefined;
    const cles = o ? Object.keys(o) : [];
    const idCles = cles.filter((k) => k === "recent_id" || k === "plan_id");
    const id = o && idCles.length === 1 ? o[idCles[0]] : undefined;
    const piece = o?.piece;
    if (!o || cles.some((k) => !["recent_id", "plan_id", "piece"].includes(k)) || typeof id !== "string" || id.length < 1 || id.length > 100
      || (piece !== undefined && !(Number.isInteger(piece) && (piece as number) >= 0 && (piece as number) <= 2))) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!d.recents.jeterElement(g.appareil, id, now(), piece as number | undefined)) {
      res.status(404).json({ error: "inconnu" });
      return;
    }
    res.json({ ok: true });
  });

  // « Au téléphone » : le lieu et le mode choisis partent en ordre `destination` (contrat L3 ↔ application) ;
  // l'application ouvre Explorer sur ce lieu, rien ne se lance sans l'utilisateur. 0 téléphone : la page le dit.
  router.post("/toile/envoyer", corps, (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const b = (req.body ?? {}) as { lat?: unknown; lon?: unknown; nom?: unknown; mode?: unknown };
    const ok = (x: unknown, m: number): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= m;
    const mode = b.mode === undefined ? "transit" : b.mode;
    if (typeof b !== "object" || Array.isArray(b) || !ok(b.lat, 90) || !ok(b.lon, 180) || (b.nom !== undefined && (typeof b.nom !== "string" || b.nom.length > 480))
      || !(MODES_DESTINATION as readonly unknown[]).includes(mode) || Object.keys(b).some((k) => !["lat", "lon", "nom", "mode"].includes(k))) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const personne = d.proprietaire(g.appareil);
    if (!personne || !d.envoyerDestination) {
      res.status(404).json({ error: "aucun téléphone" });
      return;
    }
    if (!quotaEnvoi.take(g.appareil)) {
      res.status(429).json({ error: "trop de demandes" });
      return;
    }
    // Une pièce de la conversation peut envoyer un lieu sans nom : le téléphone en reçoit un par défaut.
    const nom = typeof b.nom === "string" && b.nom.trim() ? b.nom : NOM_PAR_DEFAUT;
    const n = d.envoyerDestination(personne, { value: mode as ModeDestination, nom, lat: b.lat, lon: b.lon });
    log(`[mur] trajet envoyé au téléphone (${n})`);
    res.json({ ok: true, telephones: n });
  });

  // « Éteindre l'écran » : sans la clé (un geste sans danger, sur ce mur seul : jamais un autre appareil).
  router.post("/toile/ecran/veille", corps, async (req: AvecRole, res: Response) => {
    // Clé retirée, le rôle effectif est le rôle verrouillé (jamais `wall`) : la porte du mur n'a posé
    // `murDevice` et `murVerrouille` qu'après avoir vérifié que le rôle de BASE de l'appareil est un mur.
    const appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : "";
    if (!appareil || !(estMur(req.role) || res.locals.murVerrouille === true)) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (Object.keys((req.body ?? {}) as object).length) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    if (!quotaVeille.take(appareil)) {
      res.status(429).json({ error: "trop de demandes" });
      return;
    }
    let accuse: "accuse" | "sans_accuse" | "injoignable" = "injoignable";
    try {
      if (d.eteindreEcran) accuse = await d.eteindreEcran(appareil);
    } catch {
      accuse = "injoignable";
    }
    if (accuse === "injoignable") {
      res.status(503).json({ error: "écran injoignable" });
      return;
    }
    // L'ordre est parti mais l'agent du mur ne l'a pas accusé : le bouton le dit, au lieu de se taire.
    if (accuse === "sans_accuse") {
      log("[mur] écran : ordre de veille sans accusé de l'agent du mur");
      res.status(504).json({ error: "sans accusé" });
      return;
    }
    log("[mur] écran mis en veille au toucher (accusé par l'agent)");
    res.json({ ok: true, accuse: true });
  });

  monterExplorerMur(router, garde, { etats: d.etats, ...(d.geo ? { geo: d.geo } : {}), ...(d.admission ? { admission: d.admission } : {}), ...(d.lieu ? { lieu: d.lieu } : {}), log });

  // igor-geo pour la carte du mur : le cookie du mur n'atteint pas /site/geo/.
  router.use("/geo", raw({ type: () => true, limit: GEO_MAX_BODY }), (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const niveau = (g.role as { geo?: string }).geo;
    if (!d.geo?.enabled || !niveau || niveau === "none") {
      res.status(!d.geo?.enabled ? 503 : 403).json({ error: !d.geo?.enabled ? "carte indisponible" : "accès à la carte refusé pour ce rôle" });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.get("x-igor-site") !== "1") {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    forwardTo(d.geo, req, res, "/site/app/mur/api/geo/", niveau as "carte" | "tout", `device:${g.appareil}|${g.role.name}`);
  });

  return router;
}
