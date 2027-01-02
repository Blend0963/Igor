/**
 * Le branchement du mur (plan du 12 décembre 2026) : tout ce qu'index.ts monte pour lui, rassemblé
 * ici pour ne pas grossir index.ts.
 *
 * - la porte du mur, /site/app/mur (site/mur-router.ts), montée AVANT /site/app ;
 * - la toile et le régisseur (site/toile-routes.ts, site/regisseur.ts) sous sa porte ;
 * - « maison éteinte » (jobs/maison-eteinte.ts) : l'écran du mur et de la tablette ;
 * - le son de la maison (son/routes.ts) sous sa porte, clé ouverte, pour un rôle `wall` qui a `son`.
 *
 * Le rôle d'un mur peut porter `talk` (la toile répond par Igor). Sous la session du navigateur
 * (/site/app/mur), son API du site est montée sans Igor, phrase, lieu, cœur, montre ni éditeur : la
 * page ne parle à Igor que par /toile/demander. Attention : la clé de l'agent du mur ouvre aussi la
 * porte signée /site/app selon ce même rôle (comme tout appareil) ; c'est la clé, gardée en 0600 par
 * le compte de l'agent, qui la protège, pas ce montage.
 */
import type { PieceAjout } from "./disposition-routes.js";
import { brancherFavoris } from "./mur/favoris-transports.js";
import path from "node:path";
import { Router, type Express, type Request, type Response, type NextFunction } from "express";
import type { DeviceRegistry } from "./devices.js";
import type { DeviceMessages } from "./device-messages.js";
import type { DeviceReach } from "../llm/device-turn.js";
import type { OneShot } from "../llm/one-shot.js";
import { canRead, type Role } from "./roles.js";
import { catalogue, type SceneCard } from "./scene.js";
import type { Dashboard } from "./router.js";
import type { LireEtat } from "./mur-types.js";
import { etatCle } from "./mur-types.js";
import { SessionsMur } from "./mur-session.js";
import { createMurRouter } from "./mur-router.js";
import { Admission, AvantModele, TOURS_PAR_JOUR, createToileRouter, composerEtPublier, publierPassagesDits, noterPlan, alarmeActive, type ToileDeps } from "./toile-routes.js";
import { CENTIMES_PAR_COMPOSITION, PlafondToile } from "./toile.js";
import { TableauToile } from "./regisseur.js";
import { randomUUID } from "node:crypto";
import { EnCoursMur } from "./mur/en-cours.js";
import { EcranNuit } from "../jobs/ecran-nuit.js";
import { EcouteMur } from "./mur/ecoute.js";
import { EtatDiscussion } from "./mur/discussion.js";
import { moteurDuTour, type MoteurDuTour } from "./mur/moteur.js";
import { appareilDuMur, piecesVoix, reglagePassagesVoix } from "./mur/pieces-voix.js";
import { demarrerMaisonEteinte, lireRegles } from "../jobs/maison-eteinte.js";
import type { DemandePieces } from "../pieces/demande.js";
import type { Composition } from "../pieces/schema.js";
// Écrans du mur (B1) : accueil, Maison, Récents, Nuit, Explorer (site/mur/).
import { TYPES_PIECES } from "../pieces/schema.js";
import { Compositeur } from "../pieces/compositeur.js";
import { contexteDuTour } from "../pieces/demande.js";
import type { EtatHa } from "../pieces/resolveurs.js";
import { depuisComposition, pourLeRole } from "./toile-pieces.js";
import type { GeoRelay } from "./geo-relay.js";
import { memoirePerso, type PersoMaison } from "./mur/maison-perso.js";
import { memoirePlan, seulementPlacables, type Placable } from "./mur/plan.js";
import { createEcransMurRouter, type RendezVous } from "./mur/ecrans.js";
import { RecentsMur, fichierRecents } from "./mur/recents.js";
import { Transitions } from "./mur/transitions.js";
import { MemoireMur, FICHIER_PROPOSITIONS } from "./mur/memoire-mur.js";
import { lecteurReglagesMoments } from "./mur/reglages-moments.js";
import { agirSurJeton, type AgirDeps } from "../pieces/agir-routes.js";
import { JETONS } from "../pieces/actions.js";
import { chargerReseau } from "./mur/reseau.js";
import { SourcePassages, brancherPiecePassages } from "./mur/passages.js";
import { serviceConfirme } from "./mur/service-confirme.js";
import { vueMaison, type PieceHa, type RegistreHa } from "./mur/maison.js";
import type { B2 } from "./b2-branchement.js";
import { createOngletsMurRouter, estProprietaireDIgor, moiDuMur } from "./mur/onglets.js";
import { createHomelabRouter } from "./mur/homelab.js";
import { createMachinesRouter, creerMachines, type Machines } from "./mur/machines.js";
import type { HaAsk } from "./ha-ws.js";
import type { HaGate } from "./router.js";
import { brancherCoteMur } from "./mur/commande-distante.js";
import { coteMurDuBranchement } from "./mur/commande-distante-mur.js";
import { createNotificationsMurRouter, type JournalNotifications } from "./mur/notifications.js";
import { createTelephoneMurRouter, type TelephoneMurDeps } from "./mur/telephone-routes.js";
import { FICHIER_MAISON_ECOUTE, MaisonEcoute } from "./maison/maison.js";
import { createMaisonMurRouter } from "./maison/routes-mur.js";
import { ArretDemande } from "./maison/arret.js";

/**
 * Ce que l'API de la TOILE ne sert jamais au mur (sans casse, décodé). Clé présente, les pages du propriétaire
 * passent par un seul autre chemin, /moi (mur/onglets.ts, sa liste fermée), qui revérifie la clé ; clé retirée,
 * le verrou de la porte refuse tout avant d'arriver ici.
 */
export const FERMEES_AU_MUR = /^\/(igor|phrase|lieu|montre|editor|reglages|fils|memoire|rappels|couts|devices|notes|agenda|meteo|bourse|musique|inbox)(\/|$)/i;

/**
 * L'API du site servie au mur, derrière le verrou de sa porte (mur-router.ts) : le filtre ci-dessus, puis le
 * son de la maison (`son`, son/routes.ts, qui ne laisse passer qu'un rôle `wall` ayant `son`), puis l'API du site.
 */
export function apiDuMur(siteApi: Router, son?: Router, moi?: Router): Router {
  const api = Router();
  // « Tout ce qu'a le téléphone » (L4) : l'API du propriétaire, seulement sous /moi, rien ne retombe plus bas.
  if (moi) api.use("/moi", moi);
  // Écrans du mur (B1) : /service passe par la confirmation des actions lourdes (site/mur/service-confirme.ts).
  api.use(serviceConfirme());
  api.use((req: Request, res: Response, next: NextFunction) => {
    let chemin = req.path;
    try { chemin = decodeURIComponent(chemin); } catch { /* illisible : testé tel quel */ }
    if (FERMEES_AU_MUR.test(req.path) || FERMEES_AU_MUR.test(chemin)) { res.status(404).json({ error: "not found" }); return; }
    next();
  });
  if (son) api.use(son);
  api.use(siteApi);
  return api;
}

export const FICHIER_MAISON = "maison-eteinte.json";
const RELIRE_TABLEAUX_MS = 60_000;
const TRANSITIONS_MS = 30_000;

export interface BranchementMur {
  /** Ce qui se pose sur la maquette (« Placer », croquis 208), parmi ce que l'appareil qui demande peut lire. */
  placables: (lisible: (id: string) => boolean) => Promise<Placable[]>;
  /** Ce qui peut s'ajouter à la page Maison du téléphone ou de la tablette, par pièce (site/disposition-routes.ts). */
  piecesMaison: (lisible: (id: string) => boolean) => Promise<PieceAjout[]>;
  /** Les choix de la personne pour l'onglet Maison (masques, noms) : la fenêtre « Maison » du PC montre les mêmes. */
  perso: () => PersoMaison;
  /** Le modèle de la page Machines, partagé avec la page « Homelab » du PC (site/app-bureau-homelab.ts). */
  machines?: Machines;
  /** La toile, pour la voix (api/routes.ts) : publie la réponse d'une demande dite dans la maison. */
  voix: (question: string, reponse: string, composition?: Composition) => void;
  /** Les pièces d'une demande dite (api/routes.ts les pose sur le tour), ou undefined : clé retirée, pas de mur. */
  piecesVoix: () => Promise<DemandePieces | undefined>;
  /** La conversation vocale de l'oreille (site/mur/ecoute.ts) : chaque étape est sans effet clé retirée ou sans mur. */
  vocal: {
    /** « Igor » entendu : le mur passe en écoute. */
    ecoute: () => void;
    /** La phrase entendue : le tour commence ; rend les pièces du tour (à poser sur l'appel d'Igor), ou undefined. */
    demande: (texte: string) => Promise<DemandePieces | undefined>;
    /** La réponse : le plan est publié comme celui d'une demande écrite (source « mur »), puis le tour finit. */
    fin: (question: string, reponse: string, composition?: Composition) => Promise<void>;
    echec: () => void;
    /** « Tais-toi » entendu (0.96.0) : le mur ferme la réponse affichée. */
    taire: () => void;
    /** L'oreille entend une voix, ou dit la réponse (0.103.0) : deux booléens pour l'œil du mur. */
    voix: (v: { entend?: boolean; dit?: boolean }) => void;
  };
  /** Le mode discussion de l'oreille (site/mur/discussion.ts) : la porte des applications y reçoit les rapports de l'oreille. */
  discussion: EtatDiscussion;
  /** « les prochains arrêts de la ligne J » dit : la phrase du réglage à dire (sans modèle), ou undefined. */
  passagesVoix: (question: string) => Promise<string | undefined>;
  /** La mémoire du mur, une seule : « Réglages d'Igor › Le mur » (site/reglages-mur-routes.ts) y écrit. */
  memoire: MemoireMur;
  /** Les demandes du jour à l'IA (compositions du mur), leur plafond et leur coût estimé : « Réglages › Le mur ». */
  compteur: () => CompteurDuJour;
  /** La maison qui écoute (site/maison/maison.ts) : arrêt, ordres à l'oreille, sourdine, mode invité, locuteur. */
  maison: MaisonEcoute;
  arreter: () => void;
}

export interface CompteurDuJour { aujourdhui: number; plafond: number; estimation_centimes: number }

/** Le délai de l'accusé de réception de l'agent du mur pour l'ordre « éteindre l'écran » (le bouton ⏻). */
export const ACCUSE_ECRAN_MS = 5_000;

export function brancherMur(o: {
  app: Express;
  roles: readonly Role[];
  devices: DeviceRegistry;
  messages?: DeviceMessages;
  /**
   * Le téléphone du propriétaire (site/phone-bridge.ts) : ses notifications pour la cloche, son appel, ses contacts
   * et ses gestes pour la page Téléphone du mur (mur/telephone-routes.ts).
   */
  telephone?: TelephoneMurDeps["telephone"] & { messagesDe(owner: string): { nonLus: number; liste: { id: string; app: string; de: string; texte: string; a: number; repondre: boolean }[] } | undefined };
  /** L'appel entrant dans la maison (site/appel/) : ce qu'en fait Igor, pour le bandeau du mur. */
  appel?: TelephoneMurDeps["appel"];
  readState: LireEtat;
  host: string;
  trustedProxies: readonly string[];
  siteApi: Router;
  /** Le son de la maison (son/routes.ts, porte « site ») : atteint clé ouverte, si le rôle du mur a `son`. */
  son?: Router;
  /**
   * L'API du site pour le propriétaire du mur (router.ts `siteApiRoutes` avec le cœur et la montre, base
   * /site/app/mur/api/moi), servie clé présente seulement, par mur/onglets.ts `moiDuMur` ; avec elle, les
   * pages du site sous /site/app/mur/onglets. Absente : rien de neuf n'est monté.
   */
  moi?: Router;
  /** Le propriétaire d'Igor (réglage `proprietaire`) : sans lui, Réglages, Mémoire, Coûts et Fils restent fermés au mur. */
  proprietaire?: () => string | undefined;
  /** Les boutons ⚡ des pièces (pieces/agir-routes.ts, porte « mur ») : montés avant le verrou, clé revérifiée. */
  pieces?: Router;
  publicDir: string;
  cardsFile: string;
  dataDir?: string;
  dashboards: () => Promise<ReadonlyMap<string, Dashboard>>;
  oneShot: OneShot | undefined;
  /** Un tour d'Igor depuis un appareil (le même que /site/app/igor/ask). */
  askFromDevice?: (owner: string, deviceId: string, reach: DeviceReach | undefined, text: string, son?: boolean, pieces?: DemandePieces, extra?: { signal?: AbortSignal; invite?: boolean; conversationId?: string }) => Promise<{ answer: string; actions?: ReadonlyArray<{ kind: string; label: string }>; composition?: Composition } & MoteurDuTour>;
  reachOf: (role: Role) => Promise<DeviceReach>;
  /** B2 (site/b2-branchement.ts) : la musique, le navigateur, le Bureau et le pont du mur, leur niveau 1. */
  b2?: Pick<B2, "routeurMur" | "niveau1">;
  /** L'écran Homelab (site/mur/homelab.ts) : les lectures du réseau et les registres de Home Assistant, clé présente seulement. */
  homelab?: { ha: Pick<HaGate, "call">; ask?: HaAsk };
  /** Le journal des notifications du mur, partagé avec les mises à jour (croquis 136) ; sinon le sien. */
  journalNotifications?: JournalNotifications;
  /** D'autres routes du mur (sous `/site/app/mur/api`) : les mises à jour (site/mur/maj-mur.ts). */
  routeursMur?: Router[];
  log?: (line: string) => void;
  /** La maison qui écoute : les réglages du cœur (`reconnaissance_voix`, seuils…), le fuseau, le prénom montré. */
  maisonEcoute?: { reglage: (cle: string) => unknown; fuseau?: () => string; nomProprietaire?: () => string | undefined };
  /** Écrans du mur (B1, site/mur/ecrans.ts) : les sources de l'accueil, de Maison, de Nuit et de l'Explorer. */
  ecrans?: {
    etats: () => Promise<readonly EtatHa[]>;
    pieces: () => readonly PieceHa[];
    /** Le registre de Home Assistant (site/mur/registre.ts), pour ranger « Réseau et home lab » par appareil. */
    registre?: () => RegistreHa | undefined;
    agenda?: (personne: string, de: number, a: number) => readonly RendezVous[];
    fuseau: () => string;
    geo?: GeoRelay;
    /** La phrase de tête du moment (site/moments/moteur.ts `phraseMur`), pour la phrase d'Igor de l'accueil. */
    phrase?: (personne: string | undefined) => Promise<{ phrase: string; mot: string | null } | undefined>;
    /** Home Assistant pour le « Oui » d'un moment (le même chemin que /pieces/agir) ; sans lui, « Oui » ouvre la fiche. */
    ha?: AgirDeps["ha"];
    /** « L'avis d'Igor » sur un lieu touché dans l'Explorer du mur (llm/phrase-lieu.ts, lot L3). */
    lieu?: import("../llm/phrase-lieu.js").PhraseLieu;
    /** Écrit les favoris de la bourse (réglage `bourse_valeurs`, croquis 138). */
    ecrireFavoris?: (valeurs: string[], par: string) => Promise<void>;
  };
}): BranchementMur {
  const log = o.log ?? (() => {});
  let regles: ReturnType<typeof lireRegles> | undefined;
  try {
    regles = o.dataDir ? lireRegles(path.join(o.dataDir, FICHIER_MAISON), log) : undefined;
  } catch {
    log("Mur : maison-eteinte.json illisible, « maison éteinte » est désactivée");
  }

  // Le catalogue des cartes, relu chaque minute (la toile le lit sans attendre).
  let tableaux: ReadonlyMap<string, Dashboard> = new Map();
  const relire = (): void => {
    o.dashboards().then((d) => { tableaux = d; }).catch(() => {});
  };
  relire();
  const minuterie = setInterval(relire, RELIRE_TABLEAUX_MS);
  minuterie.unref?.();

  // Le plan en cours de chaque mur : vidé à toute publication.
  const enCours = new EnCoursMur();
  const vocal = new EcouteMur();
  const discussion = new EtatDiscussion();
  // La maison qui écoute (plan du 21 décembre 2026) : sur le même canal que la discussion.
  const maisonEcoute = new MaisonEcoute({
    discussion,
    readState: o.readState,
    ...(o.maisonEcoute ? { reglage: o.maisonEcoute.reglage, ...(o.maisonEcoute.fuseau ? { fuseau: o.maisonEcoute.fuseau } : {}), ...(o.maisonEcoute.nomProprietaire ? { nomProprietaire: o.maisonEcoute.nomProprietaire } : {}) } : {}),
    ...(o.messages ? { notifier: (type: "alarme" | "sourdine" | "invite", titre: string, texte: string, extra: Record<string, unknown>) => {
      const p = o.proprietaire?.();
      if (p) o.messages!.notifierMaison(p, type, titre, texte, extra);
    } } : {}),
    taire: () => { if (etatCle(o.readState) === "on") vocal.taire(); },
    ecoute: { redemander: () => vocal.redemander(), annuler: () => vocal.annuler() },
    ...(o.dataDir ? { fichier: path.join(o.dataDir, FICHIER_MAISON_ECOUTE) } : {}),
    log,
  });
  // L'id du Récent du dernier plan de chaque mur : la page le reçoit avec le plan et s'en sert pour jeter une fenêtre.
  const derniersRecents = new Map<string, string>();
  const tableau = new TableauToile();
  /** Les pièces d'un tour (ou d'un Récent rouvert) pour CE mur : ses droits clé présente, ses jetons. */
  const demandeDuMur = (role: Role, appareil: string, reach: DeviceReach, types: DemandePieces["types"], ecran?: string, demande?: string): DemandePieces => ({
    ecran: "mur",
    types,
    acteur: { porte: "mur", personne: "maison", role: role.name, appareil },
    droits: { peutAppeler: (s, ids) => reach.mayCall(s, ids), son: role.son === true },
    lisible: (id) => reach.mayRead(id),
    geo: role.geo,
    cartes: catalogue(tableaux, role.dashboards),
    // Le schéma complet du réseau (nives.net_map) pour la pièce `schema` : seulement un rôle de mur (clé en place).
    ...(o.homelab && (role as { wall?: boolean }).wall === true ? { reseauComplet: () => o.homelab!.ha.call("nives", "net_map", [], {}, true) } : {}),
    // Le réseau par VLAN (`reseau.json` de l'atelier, lu côté serveur) et le registre de Home Assistant.
    ...(o.dataDir ? { reseau: () => chargerReseau(o.dataDir!) } : {}),
    ...(o.ecrans?.registre ? { registre: o.ecrans.registre } : {}),
    ...(ecran ? { resumeEcran: ecran } : {}),
    // Le plan en cours : chaque pièce gardée est annoncée au mur, sous l'id de CETTE demande.
    ...(demande ? { surPiece: (p) => enCours.ajouter(appareil, demande, p) } : {}),
  });
  // Écrans du mur (B1) : accueil, Maison, Récents, Nuit, Explorer (site/mur/ecrans.ts).
  let maisonEteinte: { eteinteDepuis(): number | undefined } | undefined;
  const memoire = new MemoireMur(o.dataDir ? path.join(o.dataDir, FICHIER_PROPOSITIONS) : undefined, log);
  const ecrans = o.ecrans;
  const passages = ecrans ? new SourcePassages({ ...(ecrans.geo ? { geo: ecrans.geo } : {}), etats: ecrans.etats, memoire, log }) : undefined;
  if (passages) brancherPiecePassages(passages);
  // Les favoris du téléphone (POST /site/app/transports/favoris) : gardés, et montrés au-dessus des passages.
  brancherFavoris(passages ? (l) => { memoire.reglerFavoris(l); passages.oublier(); } : undefined);
  const recents = new RecentsMur({ ...(o.dataDir ? { fichier: fichierRecents(o.dataDir) } : {}), log });
  // Les quotas du mur, un seul jeu pour la toile et « Rouvrir » (un trajet rouvert rappelle igor-geo).
  const plafondToile = new PlafondToile();
  const toursDuJour = new PlafondToile(TOURS_PAR_JOUR);
  const admission = new Admission(() => toursDuJour, () => plafondToile, Date.now);
  const deps: ToileDeps = {
    oneShot: o.oneShot ?? (async () => undefined),
    repondre: async (question, role, appareil, extra) => {
      const d = appareil ? o.devices.list().find((x) => x.id === appareil) : undefined;
      // Sans tour possible, une erreur dite (journalisée par la toile, 502 au mur) plutôt qu'une réponse vide.
      if (!o.askFromDevice) throw new AvantModele("Igor n'est pas branché à ce mur");
      if (!d || !d.owner) throw new AvantModele("ce mur n'a pas de propriétaire");
      if (!role.talk) throw new AvantModele("ce rôle ne parle pas à Igor");
      // `role` est le rôle effectif (selon la clé) : son droit `son` décide de l'outil du son.
      const reach = await o.reachOf(role);
      // Les pièces du tour (llm/pieces-outils.ts) : celles que la page dessine, les droits du mur clé présente,
      // les boutons ⚡ pour CE mur (revérifiés au toucher, pieces/agir-routes.ts).
      const demande = randomUUID();
      const pieces: DemandePieces | undefined = extra?.types?.length ? demandeDuMur(role, d.id, reach, extra.types, extra.ecran, demande) : undefined;
      if (pieces) enCours.commencer(d.id, demande);
      // Le plan en cours est fini par la toile (toile-routes.ts) : après la publication, ou l'échec du tour.
      // Stop (POST /toile/arreter) annule ce tour (site/maison/arret.ts) ; en mode invité, rien de personnel.
      const suivi = maisonEcoute.tours.commencer(d.id);
      let r: Awaited<ReturnType<NonNullable<typeof o.askFromDevice>>>;
      try {
        r = await o.askFromDevice(d.owner, d.id, reach, question, role.son, pieces, maisonEcoute.optionsTourMur(d.id, suivi.signal));
      } finally {
        suivi.finir();
      }
      if (suivi.signal.aborted && suivi.signal.reason instanceof ArretDemande) throw new ArretDemande();
      // Ce que le tour a vraiment utilisé (parole locale, Mistral, repli et sa raison), pour le libellé du mur.
      return { texte: texteDuTour(r.answer, r.actions), ...(r.composition ? { composition: r.composition } : {}), moteur: moteurDuTour(r) };
    },
    catalogue: (role): SceneCard[] => catalogue(tableaux, role.dashboards),
    lisible: (role, id) => canRead(role, id),
    readState: o.readState,
    alarmes: () => regles?.alarmes ?? [],
    plafond: plafondToile,
    admission,
    tableau,
    enCours,
    vocal,
    discussion,
    log,
    apresPlan: (appareil, question, plan) => recents.ajouter(appareil, question, plan)?.id,
    derniersRecents,
    ...(o.b2 ? { niveau1: o.b2.niveau1 } : {}),
    ...(passages ? { reglerPassages: (appareil: string, a: { ligne: string }) => passages.regler(appareil, a) } : {}),
    etatMaison: () => maisonEcoute.etatMur(),
  };

  // La table des transitions (depuis quand chaque entité est dans son état) : à chaque lecture de l'accueil, et toutes les 30 s.
  const transitions = new Transitions();
  const noterTransitions = (): void => {
    if (!ecrans) return;
    ecrans.etats().then((e) => transitions.noter(e, Date.now())).catch(() => {});
  };
  noterTransitions();
  const minuterieTransitions = setInterval(noterTransitions, TRANSITIONS_MS);
  minuterieTransitions.unref?.();
  const persoMaison = memoirePerso(o.dataDir);
  const routeurEcrans = ecrans
    ? createEcransMurRouter({
        transitions,
        memoire,
        reglagesMoments: lecteurReglagesMoments(o.dataDir),
        perso: persoMaison,
        plan: memoirePlan(o.dataDir),
        invite: () => maisonEcoute.invite.actif(),
        alarme: () => alarmeActive(deps),
        ...(ecrans.ecrireFavoris ? { ecrireFavoris: ecrans.ecrireFavoris } : {}),
        proprietaireDIgor: (appareil) => estProprietaireDIgor(o.devices.list().find((x) => x.id === appareil && x.state === "active")?.owner, o.proprietaire?.()),
        ...(ecrans.phrase ? { phraseMoment: ecrans.phrase } : {}),
        motsFr: path.join(o.publicDir, "site", "mur-mots-fr.txt"),
        ...(ecrans.ha ? { agir: (t, corps) => agirSurJeton({ ha: ecrans.ha!, log }, JETONS, t, corps) } : {}),
        readState: o.readState,
        etats: ecrans.etats,
        pieces: ecrans.pieces,
        ...(ecrans.registre ? { registre: ecrans.registre } : {}),
        portee: async (role) => {
          const reach = await o.reachOf(role);
          return { lisible: (id) => reach.mayRead(id), droits: { peutAppeler: (s, ids) => reach.mayCall(s, ids), son: role.son === true } };
        },
        // Un mur est un écran de la maison : il n'a souvent pas de personne à lui. Sans elle, c'est le propriétaire d'Igor
        // (réglage `proprietaire`) : sans ce repli, « Au téléphone » répondait « aucun téléphone » (404) sans rien envoyer.
        proprietaire: (appareil) => o.devices.list().find((x) => x.id === appareil && x.state === "active")?.owner || o.proprietaire?.() || undefined,
        ...(ecrans.agenda ? { agenda: ecrans.agenda } : {}),
        passages,
        regles: () => regles,
        eteinteDepuis: () => maisonEteinte?.eteinteDepuis(),
        fuseau: ecrans.fuseau,
        recents,
        admission,
        recentId: (appareil) => derniersRecents.get(appareil),
        rouvrir: async (role, appareil, r) => {
          // Le plan gardé, les données relues et des jetons neufs : aucun appel au modèle.
          const reach = await o.reachOf(role);
          const c = new Compositeur({ ecran: "mur", types: [...TYPES_PIECES], contexte: contexteDuTour(demandeDuMur(role, appareil, reach, [...TYPES_PIECES]), {}) });
          for (const p of r.pieces) await c.montrer({ type: p.type, ref: p.ref });
          const composition = await c.finir(r.phrase);
          if (!composition?.pieces.length) return undefined;
          const plan = depuisComposition(composition, r.phrase, "rouvert depuis les Récents");
          tableau.publier(plan, "mur");
          noterPlan(deps, appareil, r.question, plan);
          return pourLeRole(plan, catalogue(tableaux, role.dashboards));
        },
        ...(o.messages ? { envoyerDestination: (personne: string, dest: Parameters<DeviceMessages["destination"]>[1]) => o.messages!.destination(personne, dest) } : {}), ...(ecrans.lieu ? { lieu: ecrans.lieu } : {}),
        // L'ordre part à cet appareil seul, puis on attend l'accusé de l'agent du mur (5 s) : sans lui, le bouton le dit.
        ...(o.messages ? { eteindreEcran: async (appareil: string) => {
          const suivi = o.messages!.ordreSuivi(appareil, { kind: "ecran", value: "veille" }, ACCUSE_ECRAN_MS);
          return suivi ? await suivi.resultat : "injoignable" as const;
        } } : {}),
        ...(ecrans.geo ? { geo: ecrans.geo } : {}),
        log,
      })
    : undefined;

  const sourcesMachines = o.homelab && ecrans
    ? { ...o.homelab, etats: ecrans.etats, log, ...(o.dataDir ? { dataDir: o.dataDir, reseau: () => chargerReseau(o.dataDir!) } : {}) }
    : undefined;
  const machines = sourcesMachines ? creerMachines(sourcesMachines) : undefined;

  o.app.use("/site/app/mur", createMurRouter({
    registry: o.devices,
    sessions: new SessionsMur(),
    roles: o.roles,
    readState: o.readState,
    host: o.host,
    trustedProxies: o.trustedProxies,
    siteApi: apiDuMur(o.siteApi, o.son, o.moi
      ? moiDuMur({
          api: o.moi,
          proprietaire: o.proprietaire ?? (() => undefined),
          proprietaireDe: (appareil) => {
            const d = o.devices.list().find((x) => x.id === appareil && x.state === "active");
            return d?.owner ? { owner: d.owner, name: d.name } : undefined;
          },
          log,
        })
      : undefined),
    ...(o.moi ? { onglets: createOngletsMurRouter({ dossier: path.join(o.publicDir, "site"), log }) } : {}),
    page: path.join(o.publicDir, "site", "mur-toile.html"),
    cartes: o.cardsFile,
    api: [createToileRouter(deps), createMaisonMurRouter({ maison: maisonEcoute, log }), ...(routeurEcrans ? [routeurEcrans] : []),
      ...(o.homelab ? [createHomelabRouter({ ...o.homelab, readState: o.readState, monde: path.join(path.dirname(o.cardsFile), "igor-world.json"), log })] : []),
      /* La page Machines (mur/machines.ts, croquis 197) : l'architecture et ses corrections, clé présente seulement. */
      ...(sourcesMachines && machines ? [createMachinesRouter({
        ...sourcesMachines, machines, readState: o.readState, invite: () => maisonEcoute.invite.actif(), alarme: () => alarmeActive(deps),
        proprietaireDIgor: (appareil) => estProprietaireDIgor(o.devices.list().find((x) => x.id === appareil && x.state === "active")?.owner, o.proprietaire?.()),
      })] : []),
      ...(o.pieces ? [o.pieces] : []), ...(o.b2 ? [o.b2.routeurMur(deps.plafond)] : []),
      /* L8 : la cloche du mur (mur/notifications.ts), clé présente seulement. */ createNotificationsMurRouter({ ...(o.homelab ? { ha: o.homelab.ha, ...(o.homelab.ask ? { ask: o.homelab.ask } : {}) } : {}), ...(o.messages ? { messages: o.messages } : {}), ...(o.telephone ? { telephone: o.telephone } : {}), devices: o.devices, readState: o.readState, ...(o.journalNotifications ? { journal: o.journalNotifications } : {}), log }),
      ...(o.routeursMur ?? []),
      /* Le téléphone du propriétaire au mur (mur/telephone-routes.ts), clé présente seulement. */
      ...(o.telephone ? [createTelephoneMurRouter({ telephone: o.telephone, ...(o.appel ? { appel: o.appel } : {}), devices: o.devices, readState: o.readState, log })] : [])],
    log,
  }));

  const maison = regles && o.messages
    ? demarrerMaisonEteinte({
        fichier: path.join(o.dataDir!, FICHIER_MAISON),
        readState: o.readState,
        order: (to, ordre) => o.messages!.order(to, ordre),
        log,
      })
    : undefined;
  maisonEteinte = maison;
  if (!o.messages) log("Mur : pas de messages aux appareils, « maison éteinte » est désactivée");
  // Écrans rallumés la nuit : l'oreille rallume le mur, « allume la tablette » la tablette ; 2 min plus tard, off (jobs/ecran-nuit.ts).
  const ecranNuit = o.messages
    ? new EcranNuit({
        eteinte: () => maison?.ecransEteints() ?? false,
        ordre: (role, valeur) => (o.messages!.order(role, { kind: "ecran", value: valeur }) ?? 0) > 0,
        log,
      })
    : undefined;

  // Le rôle du mur : celui qui porte `wall` (le premier) ; la voix n'est publiée que clé présente.
  const roleMur = o.roles.find((r) => (r as { wall?: boolean }).wall === true && r.device);
  // L7 : commander le mur d'ailleurs (site/mur/commande-distante.ts) : sa toile, ses quotas, l'ordre `ecran`, ses pièces.
  brancherCoteMur(coteMurDuBranchement({ ...(ecranNuit ? { tablette: (v: "on" | "off") => ecranNuit.tablette(v) } : {}), roleMur, devices: o.devices, messages: o.messages, readState: o.readState, reachOf: o.reachOf, deps, demandeDuMur, admission, log }));
  // Les pièces d'une demande dite : celles de CE mur (rôle `wall`, premier appareil actif), clé présente seulement.
  const piecesDuMur = () => piecesVoix({
      ...(roleMur ? { roleMur: roleMur.name } : {}),
      cle: etatCle(o.readState),
      appareils: o.devices.list(),
      construire: async (appareil) => {
        const reach = await o.reachOf(roleMur!);
        const demande = randomUUID();
        enCours.commencer(appareil, demande);
        return { ...demandeDuMur(roleMur!, appareil, reach, [...TYPES_PIECES], undefined, demande), fin: () => enCours.finirSi(appareil, demande) };
      },
    });
  return {
    perso: () => persoMaison.lire(),
    ...(machines ? { machines } : {}),
    // Les mêmes appareils, sous les mêmes noms, que « Placer » au mur.
    placables: async (lisible) => (ecrans
      ? seulementPlacables(vueMaison(await ecrans.etats(), ecrans.pieces(), lisible, ecrans.registre?.(), { perso: persoMaison.lire(), modifier: false }).pieces.flatMap((x) => x.appareils))
          .map(({ entite, nom, domaine }) => ({ entite, nom, domaine }))
      : []),
    piecesMaison: async (lisible) => {
      if (!ecrans) return [];
      const pieces = ecrans.pieces(), vraies = new Set(pieces.map((p) => p.nom.slice(0, 40)));
      // `modifier` : ce qui est masqué au mur aussi, pour pouvoir le retrouver ici.
      return vueMaison(await ecrans.etats(), pieces, lisible, ecrans.registre?.(), { perso: persoMaison.lire(), modifier: true }).pieces
        .map((p) => ({ nom: p.nom, vraie: vraies.has(p.nom), appareils: p.appareils.map((a) => ({ entite: a.entite, nom: a.nom, ...(a.masque ? { discret: true } : {}) })) }));
    },
    voix: (question, reponse, composition) => {
      if (!roleMur || etatCle(o.readState) !== "on") return;
      const mur = appareilDuMur(o.devices.list(), roleMur.name);
      void composerEtPublier(deps, question, reponse, "voix", roleMur, undefined, composition)
        // La réponse dite entre aussi dans les Récents de ce mur : ses fenêtres peuvent être jetées.
        .then((plan) => { if (mur) noterPlan(deps, mur, question, plan); })
        .catch(() => {})
        .finally(() => { if (mur) enCours.finir(mur); });
    },
    discussion,
    vocal: {
      ecoute: () => { ecranNuit?.ecoute(); if (roleMur && etatCle(o.readState) === "on") vocal.ecouter(); },
      taire: () => { if (roleMur && etatCle(o.readState) === "on") vocal.taire(); },
      // Clé retirée ou sans mur : rien ne s'allume, mais une fin (« faux ») est toujours retenue.
      voix: (v) => {
        const ouvert = !!roleMur && etatCle(o.readState) === "on";
        const garde = { ...(v.entend !== undefined && (ouvert || !v.entend) ? { entend: v.entend } : {}), ...(v.dit !== undefined && (ouvert || !v.dit) ? { dit: v.dit } : {}) };
        if (Object.keys(garde).length) vocal.signaler(garde);
      },
      demande: async (texte) => {
        ecranNuit?.ecoute();
        if (!roleMur || etatCle(o.readState) !== "on") return undefined;
        vocal.demander(texte);
        return piecesDuMur();
      },
      fin: async (question, reponse, composition) => {
        const mur = roleMur ? appareilDuMur(o.devices.list(), roleMur.name) : undefined;
        try {
          if (!roleMur || !mur || etatCle(o.readState) !== "on") return;
          const plan = await composerEtPublier(deps, question, reponse, "mur", roleMur, undefined, composition);
          noterPlan(deps, mur, question, plan);
          vocal.finir();
        } catch {
          vocal.echec();
        } finally {
          if (mur) enCours.finir(mur);
        }
      },
      echec: () => {
        vocal.echec();
        const mur = roleMur ? appareilDuMur(o.devices.list(), roleMur.name) : undefined;
        if (mur) enCours.finir(mur);
      },
    },
    // « les prochains arrêts de la ligne J » dit : règle CE mur avant le modèle, publie l'écran, rend la phrase à dire.
    passagesVoix: async (question) => {
      if (!roleMur || !passages) return undefined;
      const r = await reglagePassagesVoix({ roleMur: roleMur.name, cle: etatCle(o.readState), appareils: o.devices.list(), question, regler: (a, d) => passages.regler(a, d) });
      if (!r) return undefined;
      const mur = appareilDuMur(o.devices.list(), roleMur.name);
      // Un échec de la publication ne retient pas la phrase : elle est dite quand même. Le journal ne dit rien de la maison.
      if (mur) await publierPassagesDits(deps, roleMur, mur, { ...r, question }).catch(() => { log("[mur] publication des passages dits en échec"); });
      return r.phrase;
    },
    piecesVoix: piecesDuMur,
    memoire,
    maison: maisonEcoute,
    compteur: () => {
      const n = plafondToile.compte();
      return { aujourdhui: n, plafond: plafondToile.parJour, estimation_centimes: Math.round(n * CENTIMES_PAR_COMPOSITION * 10) / 10 };
    },
    arreter: () => {
      maisonEcoute.arreterMinuterie();
      clearInterval(minuterie);
      clearInterval(minuterieTransitions);
      maison?.arreter();
    },
  };
}

/**
 * Le texte d'un tour pour le mur. Un ordre bien fait se tait (la voix entraînée, le modèle local) : sans texte,
 * le mur montre l'encart des actions faites (« Lumière du salon · allumée »), pas une erreur. Ni texte ni action :
 * vide (la toile dit alors qu'Igor n'a rien répondu).
 */
export function texteDuTour(answer: string | undefined, actions?: ReadonlyArray<{ kind: string; label: string }>): string {
  const texte = (answer ?? "").trim();
  if (texte) return answer ?? "";
  const puces = (actions ?? []).filter((a) => a.kind !== "musique" && a.label.trim()).map((a) => a.label.trim());
  return puces.join(" · ");
}
