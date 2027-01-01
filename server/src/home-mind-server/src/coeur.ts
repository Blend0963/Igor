/**
 * L'assemblage du cœur d'Igor (0.69) : ce que les lots P, R, F et M ont construit, relié une
 * seule fois ici pour ne pas grossir index.ts, site/router.ts et site/app-router.ts.
 *
 *  - les réglages du cœur (settings/store.ts) sont la seule source de `proprietaire`,
 *    `ha_personnes`, `maison_voix`, `couts_alerte`, `tarifs`, `prix_ocr`, `memoire_apprentissage` ;
 *  - la porte de Home Assistant (api/ha-link.ts) lit ce magasin ;
 *  - le compteur des coûts (site/couts.ts) reçoit toutes les dépenses (llm/depenses.ts), en euros ;
 *  - l'origine des faits (memory/origine.ts) est posée pour l'extracteur ;
 *  - les fils (site/fils.ts), la mémoire, les rappels et les coûts sont montés sur les deux portes
 *    du site (`/site/api`, derrière le portier ; `/site/app`, appareils signés) par `monterCoeur` ;
 *  - les notes (notes/, `notes.db`) : leurs routes sur les deux portes, et leurs outils pour Igor
 *    (llm/notes-outils.ts), qui font respecter l'accès donné note par note ;
 *  - la météo (site/meteo/ : Maison, Ici, lieux enregistrés dans `meteo-lieux.json`) sur les deux portes,
 *    et le moteur des moments du widget vivant (site/moments/), lancé par `brancherSite`.
 */
import path from "node:path";
import { Router as RouterExpress, type Router } from "express";
import type { ReglagesStore } from "./settings/store.js";
import { applySettingsToEnv } from "./settings/apply.js";
import type { HaLink } from "./api/ha-link.js";
import { mountHaLinkSiteRoutes } from "./site/ha-link-routes.js";
import { Compteur, prevenirProprietaire, type ReglagesCouts } from "./site/couts.js";
import { mountCouts, type CoutsDeps } from "./site/couts-routes.js";
import { mountJournaux } from "./journal/routes.js";
import { journalDuCoeur } from "./journal/tampon.js";
import { mountModelesIa } from "./site/modeles-ia-routes.js";
import { clientPiloteDepuisEnv } from "./ia/pilote.js";
import { jetonsDeTour, noterDepense, setPuitsDepenses, type PorteCouts } from "./llm/depenses.js";
import { OrigineFaits, setOrigineFaits } from "./memory/origine.js";
import { Fils, FilsRegistre } from "./site/fils.js";
import { mountFils } from "./site/fils-routes.js";
import { mountMemoire } from "./site/memoire-routes.js";
import type { MemoireDeps } from "./site/memoire.js";
import { mountRappels } from "./site/rappels-routes.js";
import { NotesStore } from "./notes/store.js";
import { mountNotes } from "./notes/routes.js";
import { TitreIa, type GenerateurTitreNote } from "./notes/titre-ia.js";
import { setNotesAccess } from "./llm/notes-outils.js";
import { livraisonRappels, livrerAlerteAgenda, type RappelsDeps } from "./site/rappels.js";
import { AlertesAgenda } from "./agenda/alertes.js";
import { Agenda } from "./agenda/agenda.js";
import { CalDav } from "./agenda/caldav.js";
import { Synchro, type ReglageSynchro } from "./agenda/synchro.js";
import { fuseauValide } from "./agenda/temps.js";
import { mountAgenda } from "./site/agenda-routes.js";
import { setAgendaAccess } from "./llm/agenda-outils.js";
import { setMontreRentrerAccess } from "./llm/montre-rentrer-outil.js";
import { setAutoradioDeezerAccess } from "./llm/autoradio-deezer-outil.js";
import { mountInterphone } from "./interphone/routes.js";
import { MagasinInterphone } from "./interphone/magasin.js";
import { lanceurPython, type LanceurInterphone } from "./interphone/lanceur.js";
import { reglagesCoeurSiteRouter, appReglagesCoeurRoutes } from "./site/reglages-coeur-routes.js";
import type { RunningTurns } from "./api/running-turns.js";
import type { IChatEngine, RequestUsage } from "./llm/interface.js";
import type { IConversationStore } from "./memory/types.js";
import type { IMemoryStore } from "./memory/interface.js";
import type { WorkspaceStore } from "./memory/workspace-store.js";
import type { TitleGenerator } from "./llm/thread-title.js";
import type { ModelChoices } from "./llm/model-list.js";
import type { Scheduler } from "./jobs/scheduler.js";
import type { Role } from "./site/roles.js";
import type { DeviceRegistry } from "./site/devices.js";
import type { DeviceMessages } from "./site/device-messages.js";
import type { HaGate } from "./site/router.js";
import type { IgorAutoradio } from "./site/igor-autoradio.js";
import type { GeoRelay } from "./site/geo-relay.js";
import { ApisIgor, mountApisIgor } from "./site/api-catalogue.js";
import type { HaEvents } from "./site/ha-events.js";
import type { EntityState } from "./ha/client.js";
import type { OneShot } from "./llm/one-shot.js";
import { LieuxMeteo } from "./site/meteo/lieux.js";
import { ServiceMeteo } from "./site/meteo/service.js";
import { mountMeteo } from "./site/meteo/routes.js";
import { PortefeuilleFichier } from "./site/bourse-portefeuille.js";
import { mountSortiesInfos } from "./site/sorties-infos.js";
import { ExpliqueBourse } from "./site/bourse-explique.js";
import { lireArticle } from "./sources/lecture.js";
import { mountBourse, ecrireFavorisBourse } from "./site/bourse-routes.js";
import { mountActualites } from "./site/actualites-routes.js";
import { Moments } from "./site/moments/moteur.js";
import { mountMoment } from "./site/moments/route.js";
import { AnnonceCleDegradee, mountCleDegradee, type CleDegradeeDeps } from "./site/cle-degradee.js";
import { IdsRanges, mountEchangesDegrades } from "./site/echanges-degrades.js";
import { rangeurReconnues, ReconnuesStore, type RangerReconnue } from "./musique/reconnues.js";
import { mountReconnues } from "./musique/reconnues-routes.js";
import { setReconnuesAccess } from "./llm/musiques-reconnues-outil.js";
import { mountSon } from "./son/routes.js";
import { mountAgir } from "./pieces/agir-routes.js";
import { setPiecesAcces } from "./pieces/demande.js";
import type { DeviceReach } from "./llm/device-turn.js";
import type { LireEtat } from "./site/mur-types.js";

export interface CoeurOptions {
  reglages?: ReglagesStore;
  /** La porte de Home Assistant, créée tôt (l'authentification de /api en a besoin). */
  haLink: HaLink;
  /** Le dossier des données (à côté de la base des conversations) ; sans lui, tout reste en mémoire. */
  dataDir?: string;
  llm: IChatEngine;
  memory: IMemoryStore;
  conversations: IConversationStore;
  workspace?: WorkspaceStore;
  running: RunningTurns;
  generateTitle?: TitleGenerator;
  /** Les modèles qui titrent les notes sans titre choisi (notes/titre-ia.ts) : en ligne, et celui de la maison. */
  titreNotes?: { enLigne?: GenerateurTitreNote; local?: GenerateurTitreNote };
  models?: () => Promise<ModelChoices>;
  /** Les consignes : commune (CUSTOM_PROMPT), des fils (prompt_fil), d'Igor Code (prompt_code). */
  prompts: { commune?: string; fil?: string; code?: string };
  scheduler: Scheduler;
  log?: (line: string) => void;
}

/** Ce que le site donne au cœur quand il démarre (ses appareils, ses rôles, Home Assistant). */
export interface CoeurSite {
  roles: readonly Role[];
  devices?: DeviceRegistry;
  messages?: DeviceMessages;
  autoradio?: IgorAutoradio;
  ha: HaGate;
  /** La notification habituelle (le canal de secours des rappels et de l'alerte des coûts). */
  repli: (titre: string, texte: string) => Promise<void>;
  /** L'entité de synthèse de la voix d'Igor dans Home Assistant (`tts.*`), pour les rappels « maison ». */
  ttsEntite?: string;
  /** igor-geo (la météo complète, la recherche de lieux), au niveau « site ». */
  geo?: Pick<GeoRelay, "internal" | "enabled">;
  /** Les changements d'état en direct (le widget vivant se recalcule 5 s après ceux de ses entités). */
  events?: HaEvents;
  /** Home Assistant borné par l'exposition à Assist : les entités du widget vivant et la veille. */
  haExpose?: { getState(id: string): Promise<EntityState>; getEntities(): Promise<EntityState[]> };
  /** Le modèle rapide, pour la phrase du widget vivant. */
  oneShot?: OneShot;
}

export type Lecteur = (cle: string) => unknown;

export class Coeur {
  readonly getSetting: Lecteur;
  /** L'interphone : son identité et son réglage sur le disque ; absent sans dossier de données. */
  private readonly interphone?: MagasinInterphone;
  private readonly lanceurInterphone: LanceurInterphone = lanceurPython();
  readonly haLink: HaLink;
  readonly compteur: Compteur;
  readonly fils: Fils;
  /** Les notes (notes/store.ts) ; undefined si le fichier n'a pas pu s'ouvrir. */
  readonly notes?: NotesStore;
  /** Les musiques reconnues (musique/reconnues.ts) : `reconnues.db`, ou en mémoire. */
  readonly reconnues?: ReconnuesStore;
  /** Le rangement d'une musique trouvée, pour musique/service.ts (créé dans index.ts) : magasin puis événement `reconnues`. */
  readonly rangerReconnue: RangerReconnue;
  /** L'agenda d'Igor (agenda/agenda.ts) : un par maison, des calendriers par personne. */
  readonly agenda: Agenda;
  /** La synchronisation de l'agenda avec Nextcloud (CalDAV) ; lancée par `demarrerAgenda()`. */
  readonly synchro: Synchro;
  private readonly log: (line: string) => void;
  private fuseauMaison?: string;
  private prevenir?: (titre: string, texte: string) => void;
  private memoireDeps?: MemoireDeps;
  private rappelsDeps?: RappelsDeps;
  /** Les alertes de l'agenda envoyées par Igor (agenda/alertes.ts), par le chemin des rappels. */
  readonly alertesAgenda: AlertesAgenda;
  private coutsDeps?: CoutsDeps;
  /** Les lieux enregistrés de la météo, par personne (site/meteo/lieux.ts). */
  readonly lieuxMeteo: LieuxMeteo;
  /** Le portefeuille de la Bourse du propriétaire (croquis 145 E) ; sans dossier de données, absent. */
  readonly portefeuille: PortefeuilleFichier | undefined;
  /** Le modèle rapide sans outil (donné par le site) : les infos des sorties. */
  private oneShotSite: OneShot | undefined;
  /** « Ce qui fait bouger » (croquis 246) : les articles seulement, jamais le portefeuille. */
  private readonly expliqueBourse = new ExpliqueBourse({
    oneShot: () => this.oneShotSite, log: (l) => this.log(l),
    lireTexte: async (lien) => { const a = await lireArticle(lien); return a.ok ? a.texte : undefined; },
  });
  private meteo?: ServiceMeteo;
  /** Le moteur des moments du widget vivant (site/moments/), lancé par `brancherSite`. */
  moments?: Moments;
  private readonly origines: OrigineFaits;
  /** Ce que le site a donné (appareils, rôles, messages) : la clé du mode dégradé en a besoin. */
  private site?: CoeurSite;
  /** La clé Mistral du mode dégradé (site/cle-degradee.ts) : qui la reçoit, et l'annonce de ses changements. */
  private readonly cleDegradee: CleDegradeeDeps;
  readonly annonceCleDegradee: AnnonceCleDegradee;
  /** Les échanges du mode dégradé déjà rangés (site/echanges-degrades.ts). */
  private readonly idsDegrades: IdsRanges;

  constructor(private readonly o: CoeurOptions) {
    this.log = o.log ?? ((line) => console.log(line));
    this.cleDegradee = {
      store: o.reglages,
      // La clé principale telle qu'Igor s'en sert : le magasin (posé dans l'environnement), sinon igor.env.
      clePrincipale: () => process.env.MISTRAL_API_KEY,
      roles: () => this.site?.roles ?? [],
      devices: () => this.site?.devices,
      messages: () => this.site?.messages,
      log: this.log,
    };
    this.annonceCleDegradee = new AnnonceCleDegradee(this.cleDegradee);
    const store = o.reglages;
    this.getSetting = (cle) => store?.valeur(cle);
    const dans = (fichier: string) => (o.dataDir ? path.join(o.dataDir, fichier) : undefined);
    this.idsDegrades = new IdsRanges(dans("echanges-degrades.json"));
    if (o.dataDir) this.interphone = new MagasinInterphone(o.dataDir);

    this.haLink = o.haLink;

    // Le fuseau de la maison (Home Assistant) : lu une fois, le système en attendant.
    void o.scheduler.timeZone().then((tz) => { this.fuseauMaison = tz; }).catch(() => undefined);
    this.compteur = new Compteur({
      chemin: dans("couts.db"),
      reglages: this.reglagesCouts(),
      fuseau: () => this.fuseauMaison ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC",
      prevenir: (titre, texte) => this.prevenir?.(titre, texte),
      log: this.log,
    });
    setPuitsDepenses((d) => this.compteur.noter(d));
    this.origines = new OrigineFaits(dans("memoire-origine.db") ?? ":memory:");
    setOrigineFaits(this.origines);

    // Les notes : un fichier à elles ; la corbeille de plus de 30 jours est vidée chaque jour.
    try {
      this.notes = new NotesStore({ chemin: dans("notes.db") });
      this.notes.purger();
      setInterval(() => { try { this.notes?.purger(); } catch { /* réessayé demain */ } }, 24 * 3600 * 1000).unref();
      // Le titre d'Igor : après une création ou un changement de texte, sans attente (notes/titre-ia.ts).
      const titres = new TitreIa({ store: this.notes, ...o.titreNotes, log: this.log });
      this.notes.quandTexteChange = (n) => { void titres.planifier(n); };
    } catch (e) {
      this.log(`[notes] magasin indisponible : ${e instanceof Error ? e.message : "?"}`);
    }
    setNotesAccess(this.notes ? { store: this.notes } : undefined);
    // Les musiques reconnues : un fichier à elles (mode 600) ; ce qui a plus de 2 ans est effacé chaque jour.
    try {
      this.reconnues = new ReconnuesStore({ chemin: dans("reconnues.db") });
      this.reconnues.purger();
      setInterval(() => { try { this.reconnues?.purger(); } catch { /* réessayé demain */ } }, 24 * 3600 * 1000).unref();
    } catch (e) {
      this.log(`[musique] carnet des reconnues indisponible : ${e instanceof Error ? e.message : "?"}`);
    }
    setReconnuesAccess(this.reconnues ? { store: this.reconnues, fuseau: () => this.fuseau() } : undefined);
    this.rangerReconnue = rangeurReconnues({
      store: () => this.reconnues,
      annoncer: (personne, a) => { this.site?.messages?.reconnues(personne, a); },
      log: this.log,
    });
    this.lieuxMeteo = new LieuxMeteo({ fichier: dans("meteo-lieux.json"), log: this.log });
    const fichierPf = dans("bourse-portefeuille.json");
    this.portefeuille = fichierPf ? new PortefeuilleFichier(fichierPf) : undefined;
    this.agenda = new Agenda({ chemin: dans("agenda.db") ?? ":memory:", fuseau: () => this.fuseau() });
    setAgendaAccess({ agenda: this.agenda, fuseau: () => this.fuseau() });
    this.synchro = new Synchro({ agenda: this.agenda, reglage: () => this.reglageNextcloud(), log: this.log });
    this.agenda.quandAEnvoyer = () => this.synchro.bientot();
    // Tant que le site n'a pas branché ses appareils, rien ne part (réessayé au tour suivant, dans le rattrapage).
    this.alertesAgenda = new AlertesAgenda({
      agenda: this.agenda,
      livrer: (personne, alerte) => (this.rappelsDeps ? livrerAlerteAgenda(this.rappelsDeps, personne, alerte) : false),
      log: this.log,
    });

    this.fils = new Fils({
      conversations: o.conversations,
      llm: o.llm,
      memory: o.memory,
      running: o.running,
      registre: new FilsRegistre({ file: dans("fils.json") }),
      workspace: o.workspace,
      generateTitle: o.generateTitle,
      models: o.models,
      // Un fil : la consigne commune puis celle des fils ; Igor Code : la sienne (sinon celle d'origine, CODE_PROMPT).
      persona: (mode) => (mode === "code" ? o.prompts.code : [o.prompts.commune, o.prompts.fil].map((p) => p?.trim()).filter(Boolean).join("\n\n")),
      // Le modèle par défaut des fils et d'Igor Code (réglages lus à chaud) ; vide : le modèle principal.
      modeleDe: (mode) => (mode === "code" ? process.env.CODE_MODEL : process.env.THREAD_MODEL),
      proprietaire: () => this.proprietaire(),
      log: this.log,
    });
  }

  /** Le fuseau de la maison : le réglage `fuseau`, sinon Home Assistant, sinon la machine. */
  fuseau(): string {
    const v = this.getSetting("fuseau");
    if (typeof v === "string" && fuseauValide(v.trim())) return v.trim();
    return this.fuseauMaison ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  }

  /** La personne dont le compte Nextcloud est réglé (`agenda_personne`, sinon le propriétaire). */
  personneNextcloud(): string | undefined {
    const v = this.getSetting("agenda_personne");
    return typeof v === "string" && v.trim() ? v.trim() : this.proprietaire();
  }

  /**
   * Le client CalDAV d'après les réglages, relus à chaque tour : https seulement (le réglage le
   * vérifie déjà) ; le mot de passe d'application est lu dans les secrets au moment de l'appel.
   */
  private reglageNextcloud(): ReglageSynchro | undefined {
    const url = this.getSetting("agenda_nextcloud_url");
    const utilisateur = this.getSetting("agenda_nextcloud_utilisateur");
    const personne = this.personneNextcloud();
    if (typeof url !== "string" || !/^https:\/\//.test(url) || typeof utilisateur !== "string" || !utilisateur.trim() || !personne) return undefined;
    try {
      return { dav: new CalDav({ base: url, utilisateur: utilisateur.trim(), motDePasse: () => this.o.reglages?.lireSecret("agenda_nextcloud_mdp") }), personne };
    } catch {
      return undefined;
    }
  }

  /** Lance la synchronisation de l'agenda (toutes les `agenda_sync_minutes` minutes) et ses alertes (toutes les 30 s). */
  demarrerAgenda(): void {
    this.synchro.demarrer(() => Number(this.getSetting("agenda_sync_minutes")) || 5);
    this.alertesAgenda.demarrer();
  }

  /** Le propriétaire d'Igor (réglage `proprietaire`), ou undefined tant qu'il n'est pas réglé. */
  proprietaire(): string | undefined {
    const v = this.getSetting("proprietaire");
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  }

  /**
   * Ce que les Coûts lisent et écrivent du magasin (une seule vérité, en euros) : `tarifs` y est
   * gardé en JSON `{"modèle": [entrée, sortie]}` (la forme de settings/schema.ts, et de
   * MODEL_PRICES lu par llm/prices.ts) ; une table vide revient au défaut.
   */
  private reglagesCouts(): ReglagesCouts {
    const store = this.o.reglages;
    return {
      lire: (cle) => store?.valeur(cle),
      ecrire: async (valeurs, par) => {
        if (!store) throw new Error("réglages indisponibles");
        const changes: Record<string, unknown> = { ...valeurs };
        if ("tarifs" in changes && changes.tarifs && typeof changes.tarifs === "object") {
          changes.tarifs = Object.keys(changes.tarifs as object).length ? JSON.stringify(changes.tarifs) : null;
        }
        const r = store.modifier(changes, par);
        if (!r.ok) throw new Error(Object.values(r.erreurs)[0] ?? "valeur refusée");
        applySettingsToEnv(store);
      },
    };
  }

  /** Une réponse d'Igor hors des routes de /api (site, appareils) : comptée sur la page Coûts. */
  compterTour(porte: PorteCouts, personne: string, usage: RequestUsage | undefined): void {
    if (!usage?.calls) return;
    noterDepense({ sorte: "conversation", porte, personne, ...jetonsDeTour(usage) });
  }

  /** Branche ce qui a besoin des appareils du site (rappels, alerte des coûts). */
  brancherSite(s: CoeurSite): void {
    this.oneShotSite = s.oneShot;
    this.site = s;
    const appareils = { list: () => s.devices?.list() ?? [] };
    // « Rentrer » (llm/montre-rentrer-outil.ts) : l'ordre aux téléphones `phone: "tout"` de la personne du tour.
    const messages = s.messages;
    setMontreRentrerAccess(messages ? { envoyer: (personne, mode) => messages.rentrer(personne, mode) } : undefined);
    // B2 : Deezer sur l'autoradio de la personne du tour (llm/autoradio-deezer-outil.ts).
    setAutoradioDeezerAccess(messages ? { envoyer: (personne, geste, texte) => messages.deezer(personne, geste, texte) } : undefined);
    this.prevenir = prevenirProprietaire({ proprietaire: () => this.proprietaire(), appareils, roles: s.roles, messages: s.messages, repli: s.repli });
    const maisonVoix = () => {
      const v = this.getSetting("maison_voix");
      return typeof v === "string" && v ? v : undefined;
    };
    this.rappelsDeps = {
      scheduler: this.o.scheduler, proprietaire: () => this.proprietaire(), appareils, roles: s.roles,
      messages: s.messages, autoradio: s.autoradio, ha: s.ha, maisonVoix, ttsEntite: () => s.ttsEntite,
      repli: s.repli, notes: () => this.notes, log: this.log,
    };
    this.o.scheduler.setTaskDelivery(livraisonRappels(this.rappelsDeps));
    this.memoireDeps = {
      memoire: this.o.memory,
      origines: this.origines,
      conversations: this.o.conversations,
      proprietaire: () => this.proprietaire(),
      apprentissage: () => (this.getSetting("memoire_apprentissage") === "auto" ? "auto" : "explicit"),
      log: this.log,
    };
    this.coutsDeps = {
      compteur: this.compteur, reglages: this.reglagesCouts(), proprietaire: () => this.proprietaire(),
      fuseau: () => this.fuseauMaison ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC", log: this.log,
    };
    // La météo (site/meteo/) et le widget vivant (site/moments/).
    const meteo = new ServiceMeteo({ geo: s.geo, etats: () => s.ha.states() });
    this.meteo = meteo;
    // Les pièces d'Igor (pieces/demande.ts) : les états de la maison et la météo d'Igor pour leurs résolveurs.
    setPiecesAcces({
      etats: () => s.ha.states(), meteo: () => meteo,
      // igor-geo, pour l'itinéraire de la pièce `explorer` (le relais « site » : aucune clé n'en sort).
      ...(s.geo ? { geo: s.geo } : {}),
      // Les changements d'état d'une entité (pièce `chronologie`), lus défensivement : [[{state, last_changed}, …]].
      historique: async (id, de, a) => {
        if (!s.ha.history) throw new Error("pas d'historique");
        // 7 jours au plus, et les 500 relevés les plus récents (pieces/resolveurs-formes.ts) : le plafond vaut aussi ici.
        const debut = Math.max(de, a - 7 * 86_400_000);
        const brut = await s.ha.history(new Date(debut).toISOString(), [id]);
        const lignes: unknown[] = Array.isArray(brut) && Array.isArray(brut[0]) ? brut[0].slice(-500) : [];
        return lignes.flatMap((l) => {
          const h = l as { state?: unknown; last_changed?: unknown };
          const t = typeof h.last_changed === "string" ? Date.parse(h.last_changed) : NaN;
          return typeof h.state === "string" && Number.isFinite(t) && t <= a ? [{ a: t, etat: h.state }] : [];
        });
      },
    });
    if (s.devices && s.messages && !this.moments) {
      this.moments = new Moments({
        roles: s.roles, devices: s.devices, messages: s.messages,
        ha: s.haExpose, events: s.events,
        meteoMaison: async () => (meteo.pret ? (await meteo.deLaMaison()).meteo : null),
        meteoIci: async (p) => (meteo.pret ? meteo.pour(p) : null),
        fichierNormal: this.o.dataDir ? path.join(this.o.dataDir, "moments-normal.json") : undefined,
        agenda: this.agenda, fuseau: () => this.fuseau(), oneShot: s.oneShot, log: this.log,
      });
      this.moments.demarrer();
    }
  }

  /** Les boutons ⚡ des pièces pour la porte du mur (`/site/app/mur/api/pieces/agir`, avant son verrou : clé revérifiée). */
  routeurPiecesDuMur(o: { ha: Pick<HaGate, "call" | "states">; readState: LireEtat; reachOf: (role: Role) => Promise<DeviceReach> }): Router {
    const r = RouterExpress();
    mountAgir(r, { ha: o.ha, readState: o.readState, reachOf: o.reachOf, proprietaire: () => this.proprietaire(), log: this.log }, "mur");
    return r;
  }

  /** Le son de la maison pour la porte du mur (`/site/app/mur/api/son…`, porte « site », rôle `wall` avec `son`). */
  routeurSonDuMur(): Router {
    const r = RouterExpress();
    mountSon(r, { proprietaire: () => this.proprietaire(), log: this.log }, "site");
    return r;
  }

  /**
   * Les routes du cœur sur une porte du site, à monter AVANT `/reglages` (settings-keys.ts) :
   * `/reglages/coeur`, `/reglages/ha`, `/fils`, `/memoire`, `/rappels`, `/couts`, `/notes`, `/meteo`,
   * `/moment` (porte des applications seulement), `/agenda`, `/son` (le son de la maison, son/routes.ts).
   * Pour l'application, le corps brut est déjà lu (app-router.ts) : `bodyOf` le donne en objet.
   */
  monter(router: Router, porte: "site" | "app", opts: { ha?: Pick<HaGate, "call"> & Partial<Pick<HaGate, "states">>; arreter?: () => void; bodyOf?: (req: import("express").Request) => Record<string, unknown> | undefined; lecteurs?: (role: Role) => Promise<Set<string>>; reachOf?: (role: Role) => Promise<DeviceReach> }): void {
    const store = this.o.reglages;
    const appliquer = store ? () => applySettingsToEnv(store) : undefined;
    const apresChangement = () => { this.annonceCleDegradee.annoncer(); };
    const reglages = { store, ha: opts.ha, log: this.log, arreter: opts.arreter, appliquer, apresChangement };
    if (porte === "site") router.use("/reglages/coeur", reglagesCoeurSiteRouter(reglages));
    else {
      appReglagesCoeurRoutes(router, { ...reglages, bodyOf: opts.bodyOf ?? (() => undefined) });
      // La clé Mistral du mode dégradé, pour le téléphone et l'autoradio (porte des applications seulement).
      mountCleDegradee(router, { ...this.cleDegradee, reglages, annonce: this.annonceCleDegradee, bodyOf: opts.bodyOf ?? (() => undefined) });
      // Les échanges du mode dégradé, versés au retour du site dans le fil de l'appareil.
      mountEchangesDegrades(router, { conversations: this.o.conversations, ids: this.idsDegrades, bodyOf: opts.bodyOf ?? (() => undefined), log: this.log });
      // « Les API d'Igor » (croquis 146) : igor-geo et Home Assistant lus au moment de la demande (le site est branché après).
      const site = () => this.site;
      const apis = new ApisIgor({
        geo: {
          get enabled() { return site()?.geo?.enabled === true; },
          internal: (...a: Parameters<GeoRelay["internal"]>) => site()!.geo!.internal(...a),
        },
        ha: { states: async () => (await (opts.ha?.states ? opts.ha.states() : site()?.ha.states())) ?? [] },
        log: this.log,
      });
      mountApisIgor(router, apis, { proprietaire: () => this.proprietaire(), log: this.log });
    }
    mountHaLinkSiteRoutes(router, { link: this.haLink, getSetting: this.getSetting, porte, log: this.log });
    mountFils(router, this.fils, porte, this.log, () => this.proprietaire());
    if (this.memoireDeps) mountMemoire(router, this.memoireDeps, porte);
    if (this.rappelsDeps) mountRappels(router, this.rappelsDeps, porte);
    if (this.coutsDeps) mountCouts(router, this.coutsDeps, porte);
    // La page « Journaux » : les 100 dernières lignes de chaque catégorie, propriétaire seulement.
    mountJournaux(router, { tampon: journalDuCoeur, proprietaire: () => this.proprietaire(), log: this.log }, porte);
    // La page « Modèles d'IA » (site/modeles-ia-routes.ts) : le mode, les rôles, les briques d'igor-pilote.
    mountModelesIa(router, {
      lire: (cle) => store?.valeur(cle),
      ecrire: async (changes, par) => {
        if (!store) throw new Error("réglages indisponibles");
        const r = store.modifier(changes, par);
        if (!r.ok) throw new Error(Object.values(r.erreurs)[0] ?? "valeur refusée");
        applySettingsToEnv(store);
      },
      pilote: () => clientPiloteDepuisEnv(),
      proprietaire: () => this.proprietaire(),
      log: this.log,
    }, porte);
    mountNotes(router, { store: () => this.notes, proprietaire: () => this.proprietaire(), log: this.log }, porte);
    // Jouer une musique reconnue sur un lecteur de la maison : porte des applications seulement.
    const jouer = porte === "app" && opts.ha && opts.lecteurs ? { ha: opts.ha, lecteurs: opts.lecteurs } : undefined;
    mountReconnues(router, { store: () => this.reconnues, proprietaire: () => this.proprietaire(), log: this.log, ...(jouer ? { jouer } : {}) }, porte);
    mountMeteo(router, { service: () => this.meteo, lieux: this.lieuxMeteo, proprietaire: () => this.proprietaire(), log: this.log }, porte);
    // La bourse de l'application et du widget (croquis 138) : les mêmes favoris que le mur.
    mountBourse(router, {
      proprietaire: () => this.proprietaire(), log: this.log, explique: this.expliqueBourse,
      ...(store ? { ecrireFavoris: (valeurs: string[], par: string) => ecrireFavorisBourse(store, valeurs, par) } : {}),
      ...(this.portefeuille ? { portefeuille: this.portefeuille } : {}),
    }, porte);
    // Les infos d'une sortie (croquis 145 D) : bivouac et prix lus dans la recherche web, par un appel sans outil.
    mountSortiesInfos(router, { proprietaire: () => this.proprietaire(), log: this.log, oneShot: () => this.oneShotSite }, porte);
    // L'onglet « Actualités » de l'application (16 décembre) : les flux du mur, avec leurs liens.
    mountActualites(router, { proprietaire: () => this.proprietaire(), log: this.log }, porte);
    mountMoment(router, { moments: () => this.moments, proprietaire: () => this.proprietaire(), log: this.log }, porte);
    mountSon(router, { proprietaire: () => this.proprietaire(), log: this.log }, porte);
    // L'interphone : ouvrir la porte, par le programme interphone/ (jamais par un outil du modèle).
    mountInterphone(router, { ...(this.interphone ? { magasin: this.interphone } : {}), lanceur: this.lanceurInterphone, proprietaire: () => this.proprietaire(), log: this.log }, porte);
    // Les boutons ⚡ des pièces d'Igor (pieces/agir-routes.ts).
    if (opts.ha) mountAgir(router, { ha: opts.ha, ...(opts.reachOf ? { reachOf: opts.reachOf } : {}), proprietaire: () => this.proprietaire(), log: this.log, ...(porte === "app" && opts.bodyOf ? { bodyOf: opts.bodyOf } : {}) }, porte);
    mountAgenda(router, {
      agenda: this.agenda, proprietaire: () => this.proprietaire(), log: this.log,
      synchro: { etat: () => this.synchro.etat(), tourner: () => this.synchro.tourner(), personne: () => (this.reglageNextcloud() ? this.personneNextcloud() : undefined) },
    }, porte);
  }
}
