/**
 * The applications' own door (/site/app): the only part of the site reached
 * from outside WITHOUT the portal. A paired device (site/devices.ts) signs
 * every request with a key that never leaves it; the signature is all that
 * stands here, so it is checked before anything is done.
 *
 *   POST /pair               { code, publicKey } → { deviceId, fingerprint } (not signed: the code is the proof)
 *   GET  /me                 the device, its role (refused until the owner confirmed it: that is how it waits)
 *   GET  /states             what the role reads
 *   POST /service            { service, entity_id, data }: a closed list of kinds (deviceMayCall)
 *   POST /alarme/desarmer    { code }: Home Assistant checks the code; three wrong ones lock the device
 *   POST /igor/ask           { text } → { answer, actions }: Igor, in a turn marked « device » (llm/device-turn.ts)
 *   GET  /bureau/conversation      → { messages } : la conversation générale, mur et oreille compris (site/app-bureau-conversation.ts)
 *   POST /bureau/igor/arreter {}   → { arretes } : le PC arrête sa question en cours dans la conversation générale
 *   POST /igor/tts           { text } → audio/mpeg : la voix d'Igor pour l'application (même droit que /igor/ask, quota propre)
 *   POST /igor/phrase        { question?, contexte, format } → { ok, text }: quelques mots sur des données du web, sans outil (llm/phrase.ts)
 *   GET  /evenements         SSE: `etat` / `relire` (the house), `message` / `ordre` / `position` (site/device-messages.ts)
 *   POST /recu, /position, /etat   what the device tells back (site/app-messages.ts)
 *   POST /reponse, /declencheur, /telephone, /telecommande   the phone (site/app-phone.ts)
 *   POST /guidage            la trame de guidage du téléphone, pour l'autoradio du même propriétaire (site/app-guidage.ts)
 *                            (et l'événement `igor` : les notifications du téléphone, filtrées, vers son autoradio, site/igor-autoradio.ts)
 *   /appareils/*             the devices' page, for an admin device (site/app-devices.ts)
 *   GET/POST /reglages/cles  the keys of the services (igor-geo), for an admin device (site/settings-keys.ts)
 *   /voiture/*               la voiture, pour un rôle `vehicle` (site/app-voiture.ts)
 *   /maj/*                   les mises à jour, pour un appareil administrateur confirmé (site/app-maj.ts)
 *   POST /igor/lieu          quelques mots sur un lieu touché (site/app-lieu.ts, llm/phrase-lieu.ts)
 *   POST /igor/musique       « c'est quoi cette chanson ? » : un extrait → { phrase } (site/app-musique.ts, musique/)
 *   /bureau/*                le PC : retrouver le téléphone de son propriétaire, l'état du bureau, la concentration,
 *                            pour un rôle `bureau` (site/app-bureau.ts)
 *   /montre/*                la montre : le carnet de santé et de sport du propriétaire, pour un rôle `phone: "tout"` (site/app-montre.ts)
 *   GET|PUT|DELETE /cle-degradee   la clé Mistral du mode dégradé : lue par le téléphone et l'autoradio,
 *                            changée par le téléphone (site/cle-degradee.ts, montée par coeur.ts)
 *   POST /degrade/echanges   les échanges du mode dégradé, versés dans le fil de l'appareil au retour
 *                            du site (site/echanges-degrades.ts, montée par coeur.ts)
 *
 * This router never reads the portal's headers (Remote-User…): whoever writes
 * them here is nobody. It is not part of the people's router and shares no
 * route with it.
 */

import { z } from "zod";
import { RESTE_MAX_S, type EtatDiscussion } from "./mur/discussion.js";
import { ATTENTE_MAX_S, type OrdresOreille } from "./maison/ordres-oreille.js";
import type { MaisonEcoute } from "./maison/maison.js";
import { ArretDemande, estArret } from "./maison/arret.js";
import { PHRASE_SOURDINE, demandeDeSourdine } from "./maison/phrases.js";

/**
 * Ce que la maison qui écoute ajoute à un tour d'appareil (askFromDevice) : le signal de l'arrêt, le tour d'invité
 * (outils sûrs, aucun fait : llm/tool-policy.ts) et sa conversation scellée (memory/memory-scope.ts).
 */
export interface TourMaison {
  signal?: AbortSignal;
  invite?: boolean;
  conversationId?: string;
  /** C7 : un tour DIT du propriétaire (téléphone, autoradio, voix reconnue à la maison) : la mémoire commune. */
  commune?: boolean;
}
import { questionLourde } from "./mur/lourdes.js";
import { demandeDeLAppareil } from "../pieces/portes.js";
import type { DemandePieces } from "../pieces/demande.js";
import { estProprietaireDIgor } from "./mur/onglets.js";
import { ecrivainPlan, PLAN_CORPS_MAX, planVu, VOIX_IGOR, type MemoirePlan, type Placable } from "./mur/plan.js";
import { recevoirFavoris } from "./mur/favoris-transports.js";
import type { Composition } from "../pieces/schema.js";
import { demandeDeSilence } from "../llm/silence.js";
import { raw, Router, type NextFunction, type Request, type Response } from "express";
import { deviceMayCall, isDeviceService, isDeviceTarget, type Device, type DeviceRegistry } from "./devices.js";
import { appareilPersonnel, canCall, canRead, type Role } from "./roles.js";
import { ID, NEVER, SECRET_ATTRIBUTES, TARGET_KEYS, type Dashboard, type HaGate } from "./router.js";
import { entitiesShown, favoriteAsked, favoritesShown, viewsOf } from "./shown.js";
import type { HaEvents } from "./ha-events.js";
import { editorRoutes, type EditorOptions } from "./editor-routes.js";
import { dispositionRoutes, type PieceAjout } from "./disposition-routes.js";
import { AppareilsVus } from "./appareils-vus.js";
import { catalogue, parsePick, sceneQuestion, SCENE_SYSTEM } from "./scene.js";
import type { DeviceReach } from "../llm/device-turn.js";
import type { DeviceMessages } from "./device-messages.js";
import { appMessageRoutes } from "./app-messages.js";
import { appPhoneRoutes } from "./app-phone.js";
import { appGuidageRoutes } from "./app-guidage.js";
import { GUIDAGE_MAX_OCTETS, GuidageRelais } from "./guidage-relais.js";
import { TRACE_MAX_OCTETS, TracesGuidage } from "./guidage-trace.js";
import { leLongAutoradio, brancherVoitureTelephone } from "../llm/voiture-outils.js";
import { IgorAutoradio } from "./igor-autoradio.js";
import { appDeviceRoutes } from "./app-devices.js";
import { ANSWER_MAX_BYTES, type PhoneBridge } from "./phone-bridge.js";
import { forwardTo, GEO_MAX_BODY, geoPath, type GeoRelay } from "./geo-relay.js";
import { alarmeInterrupteur, avecAlarme, desarmerait } from "../llm/alarme-interrupteur.js";
import { appReadRoutes } from "./app-read.js";
import { appSourceRoutes } from "./app-sources.js";
import { appSettingsRoutes, KEYS_MAX_BODY } from "./settings-keys.js";
import type { HaAsk } from "./ha-ws.js";
import { answerPhrase, PhraseQuota, type Phrase } from "../llm/phrase.js";
import { appVoitureRoutes, type VoitureOptions } from "./app-voiture.js";
import { Pompe } from "./voiture-pompe.js";
import { VoitureMarche } from "./voiture-marche.js";
import { appVoitureTrajetsRoutes } from "./app-voiture-trajets.js";
import { appVoitureSanteRoutes, RELEVE_CORPS_MAX } from "./app-voiture-sante.js";
import { brancherMoments } from "../llm/voiture-moment.js";
import { TRAJETS_CORPS_MAX } from "./voiture-trajets.js";
import { ResumeTrajet } from "./trajet-resume.js";
import { AutoradioEnLigne } from "./autoradio-en-ligne.js";
import { appMajRoutes, type MajOptions } from "./app-maj.js";
import { appLieuRoutes, LIEU_BODY_LIMIT } from "./app-lieu.js";
import type { PhraseLieu } from "../llm/phrase-lieu.js";
import { appMusiqueRoutes, MUSIQUE_CORPS_MAX } from "./app-musique.js";
import type { Musique } from "../musique/service.js";
import { ASK_BODY_LIMIT, readAskImages } from "./app-ask-image.js";
import { REGLAGES_COEUR_MAX_BODY } from "./reglages-coeur-routes.js";
import { RESUME_CORPS_MAX } from "./moments/resume.js";
import { FILS_MAX_BODY } from "./fils-routes.js";
import { FILE_MUSIQUE_MAX } from "../musique/partout.js";
import { ECHANGES_MAX_BODY } from "./echanges-degrades.js";
import { MEMOIRE_CORPS_MAX } from "./memoire-routes.js";
import { RAPPELS_CORPS_MAX } from "./rappels-routes.js";
import { NOTES_CORPS_MAX } from "../notes/routes.js";
import { AGENDA_CORPS_MAX } from "./agenda-routes.js";
import { COUTS_CORPS_MAX } from "./couts-routes.js";
import { appMontreRoutes, MONTRE_MAX_BODY, type MontreOptions } from "./app-montre.js";
import { CHEMIN_PHOTO, PHOTO_MAX_OCTETS } from "./montre-photos.js";
import { appSttDirectRoutes, STT_DIRECT_MAX_BODY } from "./app-stt-direct.js";
import type { DicteesDirectes } from "../stt/direct.js";
import { clientBehindProxy, signedHeadersPresent, verifySigned, type Signed } from "./app-signature.js";
import { etatCle, roleEffectif, type LireEtat } from "./key-gate.js";
import { appBureauRoutes, type Bureau } from "./app-bureau.js";
import { appBureauMaisonRoutes } from "./app-bureau-maison.js";
import { appBureauFondRoutes } from "./app-bureau-fond.js";
import { appBureauExplorerRoutes } from "./app-bureau-explorer.js";
import { appBureauMaisonVueRoutes } from "./app-bureau-maison-vue.js";
import { appBureauMaisonGestesRoutes } from "./app-bureau-maison-gestes.js";
import { alarmeChoisie, appBureauSecuriteRoutes, cameraMasquee, masqueChoisi, type ReglagesSecurite } from "./app-bureau-securite.js";
import type { PersoMaison } from "./mur/maison-perso.js";
import { appBureauHomelabRoutes } from "./app-bureau-homelab.js";
import type { OneShot } from "../llm/one-shot.js";
import { AIDE_CORPS_MAX } from "./homelab/aide.js";
import type { Machines } from "./mur/machines.js";
import { appBureauConversationRoutes } from "./app-bureau-conversation.js";
import { appBureauVoixRoutes, VOIX_MAX_OCTETS } from "./app-bureau-voix.js";

export interface AppOptions {
  roles: readonly Role[];
  /** Les conversations gardées : lues par le PC administrateur seulement (site/app-bureau-conversation.ts). */
  conversations?: Pick<import("../memory/types.js").IConversationStore, "getConversationHistory">;
  /** Le PC, appareil d'Igor (site/app-bureau.ts) : /bureau/*, pour un rôle `bureau`. */
  bureau?: Bureau;
  /** Les choix du mur pour l'onglet Maison (mur/maison-perso.ts) : la fenêtre « Maison » du PC montre les mêmes ambiances et les mêmes tuiles. */
  persoMaison?: () => PersoMaison;
  /** The reverse proxy's addresses: nobody else is answered. */
  trustedProxies: readonly string[];
  devices: DeviceRegistry;
  ha: HaGate;
  /** The site's public name, as devices sign it. Never taken from the request. */
  host: string;
  /**
   * Igor asked by a device, with the memories of who confirmed it. `reach` is
   * what Igor may do in this turn: undefined for an administrator (an
   * unbounded turn, like the owner's), else the device's own reach, which
   * whoever gives this MUST pass on as the turn's `fromDevice`. `sante`: the device is its owner's
   * personal one (`appareilPersonnel`: the `phone: "tout"` phone, the administrator PC), so the turn may read the owner's watch log (`santePour`, llm/sante-outils.ts).
   */
  askFromDevice?: (owner: string, deviceId: string, reach: DeviceReach | undefined, text: string, images?: string[], spoken?: boolean, sante?: boolean, son?: boolean, pieces?: DemandePieces, auFil?: (texte: string) => void, extra?: TourMaison) => Promise<{ answer: string; actions?: Array<{ kind: string; label: string }>; composition?: Composition; modele?: "local" | "en_ligne"; repli?: boolean; aiguille?: boolean }>;
  /**
   * L'oreille d'Igor et le mur (site/mur/ecoute.ts) : réservé au rôle `oreille`. Sans lui, `/igor/ecoute` répond 503
   * et un tour de l'oreille n'est pas rattaché au mur.
   */
  /**
   * L'appel entrant dans la maison (site/appel/) : une phrase de l'oreille pendant la sonnerie (liste fermée) ou
   * pendant l'appel (réponse vide) reçoit la réponse d'Igor sans modèle ; `undefined` : le tour habituel.
   */
  appel?: { entendre: (texte: string) => string | undefined; muet: () => boolean };
  /**
   * Le mode discussion de l'oreille (site/mur/discussion.ts) : `POST /igor/discussion`, réservé au rôle `oreille`.
   * Sans lui, 503.
   */
  discussion?: EtatDiscussion;
  /**
   * Les autres ordres du cœur à l'oreille (site/maison/ordres-oreille.ts : arrêt, sourdine, invité) : rendus dans
   * `ordres` par `POST /igor/discussion`, qui gagne l'attente longue `?attendre=<s>` (25 au plus).
   */
  ordresOreille?: OrdresOreille;
  /**
   * Le lot « la maison qui écoute » (site/maison/routes-app.ts) : /igor/arreter, /igor/sourdine, /igor/invite,
   * /igor/maison, monté après la signature.
   */
  maison?: (router: Router, bodyOf: (req: Request) => Record<string, unknown> | undefined) => void;
  /** La sourdine et le mode invité (site/maison/maison.ts `etatTelephone`), rendus aussi par /me à un appareil administrateur. */
  etatMaison?: () => Record<string, unknown>;
  /**
   * La maison qui écoute (site/maison/maison.ts) pour les tours de l'oreille : « désactive-toi », l'arrêt d'un tour en
   * cours, la note du locuteur, le mode invité, les ordres sans le nom (`sans_nom`).
   */
  maisonEcoute?: MaisonEcoute;
  vocal?: {
    ecoute: () => void;
    demande: (texte: string) => Promise<DemandePieces | undefined>;
    fin: (question: string, reponse: string, composition?: Composition) => Promise<void>;
    echec: () => void;
    /** « Tais-toi » entendu par l'oreille (0.96.0) : le mur ferme la réponse affichée. */
    taire?: () => void;
    /** Ce que l'oreille entend et dit (0.103.0), pour l'œil du mur. */
    voix?: (v: { entend?: boolean; dit?: boolean }) => void;
  };
  /**
   * La phrase d'Igor (llm/phrase.ts) : un appel au modèle sans outil, sans conversation,
   * avec son quota propre. Même droit que /igor/ask ; sans elle, /igor/phrase répond 503.
   */
  phrase?: { say: Phrase; quota: PhraseQuota };
  /**
   * La voix d'Igor (la synthèse du serveur) : le texte dit en MP3. Même droit que
   * /igor/ask ; sans elle (TTS_PROVIDER none), /igor/tts répond 503.
   */
  speak?: (text: string) => Promise<Buffer>;
  /** A short judgement of the model: which cards of the dashboards answer (site/scene.ts). */
  judge?: (system: string, question: string) => Promise<string | undefined>;
  /** The editor of dashboards (site/editor-routes.ts): for an admin device whose role may edit. */
  editor?: EditorOptions;
  /** Home Assistant's changes as they happen (site/ha-events.ts): the applications' streams. */
  events?: HaEvents;
  /** Notifications, orders, positions and states of the devices (site/device-messages.ts). */
  messages?: DeviceMessages;
  /** Igor and the phone (site/phone-bridge.ts): /reponse, /declencheur, /telephone, /telecommande. */
  phone?: PhoneBridge;
  /** How often a stream checks its device is still allowed, and says it is alive (tests shorten them). */
  streamCheckMs?: number;
  heartbeatMs?: number;
  /** Words from a recording (the site's own transcription). */
  transcribe?: (audio: Buffer, mime: string) => Promise<string>;
  /** La dictée en direct (stt/direct.ts) ; absente : 503 `non_reglee`, l'appareil envoie l'enregistrement entier. */
  sttDirect?: DicteesDirectes;
  /** The drawing of an icon ("mdi:home"), or undefined. */
  icon?: (name: string) => string | undefined;
  /** The dashboards as they are now (a role with `views` reads and drives what they show). */
  dashboards?: () => Promise<ReadonlyMap<string, Dashboard>>;
  /** What no device that is not an administrator ever drives (DEVICE_PROTECTED_ENTITIES). */
  protectedEntities?: ReadonlySet<string>;
  /** igor-geo, the map (site/geo-relay.ts): /geo/* for a role whose `geo` is not « none ». */
  geo?: GeoRelay;
  /** Home Assistant's WebSocket: the cards' history, statistics and registry (site/app-read.ts). */
  ask?: HaAsk;
  /** La voiture (site/app-voiture.ts) : ce que `voitureDeps` a préparé (le relais, les réglages). */
  voiture?: VoitureOptions;
  /**
   * Les mises à jour (site/app-maj.ts) : ce que `majDeps` a préparé. Sans elles, /me dit
   * `updates: false` et l'application ne montre pas l'écran.
   */
  maj?: MajOptions;
  /** Quelques mots sur un lieu touché (llm/phrase-lieu.ts) ; sans elle, /igor/lieu n'existe pas. */
  lieu?: PhraseLieu;
  /** L'alarme et la caméra choisies dans les Réglages d'Igor (site/app-bureau-securite.ts). */
  securite?: ReglagesSecurite;
  /** La reconnaissance musicale (musique/service.ts) ; sans elle, /igor/musique répond 503 `non_reglee`. */
  musique?: Musique;
  /**
   * Les routes du cœur (coeur.ts) pour un appareil signé : /reglages/coeur, /reglages/ha, /fils,
   * /memoire, /rappels, /couts. `bodyOf` donne le corps (lu en octets avant la signature) ; `lecteurs`, les
   * `media_player` que montrent les vues du rôle, hors entités protégées (jouer une musique reconnue).
   */
  coeur?: (router: Router, bodyOf: (req: Request) => Record<string, unknown> | undefined, lecteurs: (role: Role) => Promise<Set<string>>, reachOf: (role: Role) => Promise<DeviceReach>) => void;
  /** Igor sur la route (site/igor-autoradio.ts), partagé avec les rappels ; sans lui, le routeur crée le sien. */
  autoradio?: IgorAutoradio;
  /** La montre (site/app-montre.ts) : ce que `montreDeps` a préparé ; sans elle, /montre/* répond 503 `non réglé`. */
  montre?: MontreOptions;
  /** L'état d'une entité de Home Assistant (la clé du mur, key-gate.ts) ; absent : clé « inconnu », un rôle `key_locked` est verrouillé. */
  readState?: LireEtat;
  /** Le plan de la maison (mur/plan.ts) ; sans lui, l'application ne montre pas de maquette. */
  plan?: MemoirePlan;
  /** Le propriétaire d'Igor (réglage `proprietaire`) : son téléphone seul déplace ce qui est sur la maquette. */
  proprietaire?: () => string | undefined;
  /** Les appareils de la Maison qui se posent sur la maquette, tels que le mur les nomme, parmi ceux qui sont lisibles. */
  placables?: (lisible: (id: string) => boolean) => Promise<Placable[]>;
  /** Ce qui peut s'ajouter à la page Maison, par pièce, et quand chaque appareil a été vu la première fois (croquis 249). */
  piecesMaison?: (lisible: (id: string) => boolean) => Promise<PieceAjout[]>;
  appareilsVus?: AppareilsVus;
  /** Le modèle de la page Machines du mur : la page « Homelab » du PC (site/app-bureau-homelab.ts). */
  machines?: () => Machines | undefined;
  /** La page « Homelab » : ses fichiers privés, et le modèle sans outil de « Demander à Igor » (site/homelab/aide.ts). */
  homelab?: { dataDir?: string; aide?: OneShot; cleLien?: () => string | undefined; dormir?: (ms: number) => Promise<void> };
  now?: () => number;
  log?: (line: string) => void;
}

/** Kinds no device but an administrator ever drives, even when a view shows them. */
const NEVER_SHOWN_DOMAINS = new Set(["lock", "alarm_control_panel"]);

/**
 * What a device reads and drives, from its role (one rule for /states,
 * /service, the stream and Igor's turns):
 * - admin: what the role lists, like the owner on the site, never NEVER
 *   (the PC like the phone, its lock included: decision of 29 December 2026);
 * - views: only the entities its views show (`shown`), by the ordinary
 *   services and scenes, never a lock, the alarm, or a protected entity;
 *   without the dashboards (`shown` undefined), nothing;
 * - else: the closed list of deviceMayCall (the car).
 */
export function deviceReach(role: Role, shown: Set<string> | undefined, protectedEntities: ReadonlySet<string> = new Set()): DeviceReach {
  // Le mur, clé présente (un rôle `wall` n'est le rôle effectif qu'avec la clé, site/key-gate.ts) : ce que son rôle
  // liste (`call`, `read`), jamais NEVER, sans la règle des vues ni DEVICE_PROTECTED_ENTITIES : la serrure et
  // l'alarme passent, avec la confirmation des actions lourdes (site/mur/lourdes.ts). Conception de la toile, § 4.
  if (role.wall && role.device && !role.admin) {
    return { mayCall: (service, ids) => !NEVER.test(service) && canCall(role, service, ids), mayRead: (id) => canRead(role, id), sansProtegees: true };
  }
  if (role.admin) {
    return { mayCall: (service, ids) => !NEVER.test(service) && canCall(role, service, ids), mayRead: (id) => canRead(role, id) };
  }
  if (role.views) {
    const may = (id: string) => !!shown?.has(id) && !protectedEntities.has(id) && !NEVER_SHOWN_DOMAINS.has(id.slice(0, id.indexOf(".")));
    return {
      mayCall: (service, ids) =>
        // A scene, a helper button: they may start anything, so only those the owner placed in the view.
        ids.length > 0 && (isDeviceService(service) || service === "scene.turn_on" || service === "input_button.press") && isDeviceTarget(ids) &&
        ids.every((id) => may(id) && id.slice(0, id.indexOf(".")) === service.slice(0, service.indexOf("."))),
      mayRead: (id) => !!shown?.has(id),
    };
  }
  return { mayCall: (service, ids) => !NEVER.test(service) && deviceMayCall(role, service, ids), mayRead: (id) => canRead(role, id) };
}

const BODY_LIMIT = 16 * 1024;
/** 4 000 caractères de contexte et 500 de question, en UTF-8 et échappés en JSON. */
const PHRASE_BODY_LIMIT = 32 * 1024;
const VOICE_LIMIT = 8 * 1024 * 1024;
/** Un texte à dire : 600 caractères au plus, en UTF-8 et échappés en JSON. */
const TTS_BODY_LIMIT = 4 * 1024;
const TTS_MAX_CHARS = 600;
/** La voix par appareil : une carte en guidage dit beaucoup de phrases courtes. */
/** Ce que la voix dit au plus d'une réponse qui a des pièces à l'écran. */
const VOIX_MAX = 900;
const TTS_PER_MINUTE = 60;
const TTS_PER_DAY = 1500;
/** Ce qui ne se dit pas : les caractères de contrôle (retours à la ligne compris), remplacés par une espace. */
const CONTROL = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g;

/** Le texte à dire, nettoyé : undefined s'il n'est pas une phrase de 1 à 600 caractères. */
export function spokenText(text: unknown): string | undefined {
  if (typeof text !== "string") return undefined;
  const clean = text.replace(CONTROL, " ").replace(/ {2,}/g, " ").trim();
  return clean && [...clean].length <= TTS_MAX_CHARS ? clean : undefined;
}
const STREAMS_PER_DEVICE = 3;
const NO_DISARM = /^(nives\.|alarm_control_panel\.alarm_disarm$)/;
const DISARM_TRIES = 3;
/** Questions to Igor per device and per minute: each one costs a model's answer. */
const ASKS_PER_MINUTE = 12;
const ASKS_PER_DAY = 300;

export function createAppRouter(options: AppOptions): Router {
  const log = options.log ?? ((line: string) => console.log(line));
  const now = options.now ?? (() => Date.now());
  // The owner is told on Home Assistant's own board; a failure to tell changes nothing to the answer.
  const tell = (message: string) => {
    void options.ha.call("persistent_notification", "create", [], { title: "Igor · appareils", message }).catch(() => log("[app] the owner could not be notified"));
  };
  const router = Router();
  router.use((req: Signed, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    const client = clientBehindProxy(req, options.trustedProxies);
    if (!client) {
      res.status(404).end();
      return;
    }
    req.ip_ = client;
    // Only plain addresses exist here. Anything else (« .. », « % », a doubled slash) is a path
    // meant for another part of the server: the proxy refuses it too, this is the second lock.
    // The map's paths (tiles: digits and dots) have their own, as strict, check (geoPath).
    if (req.originalUrl.startsWith("/site/app/geo/") ? !geoPath(req.originalUrl, "/site/app/geo/") : !/^\/site\/app\/[a-z0-9/_-]+(\?.*)?$/.test(req.originalUrl)) {
      res.status(404).end();
      return;
    }
    next();
  });

  // Avant de lire le moindre corps (jusqu'à 12 Mo pour /fils, 11 Mo pour /igor/ask) : une demande
  // sans les quatre en-têtes de signature bien formés, ou d'un appareil inconnu ou pas encore
  // confirmé, est refusée tout de suite, connexion fermée. Une vérification légère (ni clé ni
  // corps) ; la vraie reste plus bas. Même réponse que la vraie (« refused ») : rien n'est révélé.
  // L'appairage (POST /pair) n'est pas signé : il passe, avec sa petite limite.
  const headersPresent = signedHeadersPresent(options.devices);
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === "POST" && req.path === "/pair") return next();
    headersPresent(req, res, next);
  });

  // The body's bytes (inflated when sent compressed, still within the limit): the signature covers their hash.
  // A recording to transcribe is the one larger body (8 MB); read first, it is not read again below.
  // The phone's answers (/reponse) have their own limit, 64 KB: a list of notifications or messages.
  // La dictée en direct (morceaux de PCM, 64 Ko) d'abord : sa limite passe avant celle d'un enregistrement entier.
  // La voix du PC (site/app-bureau-voix.ts) : un WAV de 2 Mo au plus, refusé au-delà avant d'être lu.
  router.use("/bureau/voix", raw({ type: () => true, limit: VOIX_MAX_OCTETS }));
  router.use("/igor/stt/direct", raw({ type: () => true, limit: STT_DIRECT_MAX_BODY }));
  router.use("/igor/stt", raw({ type: () => true, limit: VOICE_LIMIT }));
  router.use("/geo", raw({ type: () => true, limit: GEO_MAX_BODY }));
  router.use("/reponse", raw({ type: () => true, limit: ANSWER_MAX_BYTES }));
  // L'état du téléphone porte jusqu'à 30 messages (site/phone-messages.ts) : la même limite qu'une réponse.
  router.use("/telephone", raw({ type: () => true, limit: ANSWER_MAX_BYTES }));
  router.use("/igor/phrase", raw({ type: () => true, limit: PHRASE_BODY_LIMIT }));
  router.use("/igor/tts", raw({ type: () => true, limit: TTS_BODY_LIMIT }));
  // Le cœur : ses corps, avant la limite de /reglages (les clés) et la limite commune.
  router.use("/reglages/coeur", raw({ type: () => true, limit: REGLAGES_COEUR_MAX_BODY }));
  // La suite de la file rangée (musique/partout.ts) : jusqu'à deux cents titres.
  router.use("/musique/partout/file", raw({ type: () => true, limit: FILE_MUSIQUE_MAX }));
  router.use("/fils", raw({ type: () => true, limit: FILS_MAX_BODY }));
  // Les échanges du mode dégradé (site/echanges-degrades.ts) : 64 Ko, au-dessus de la limite commune.
  router.use("/degrade", raw({ type: () => true, limit: ECHANGES_MAX_BODY }));
  router.use("/igor/ask", raw({ type: () => true, limit: ASK_BODY_LIMIT }));
  router.use("/memoire", raw({ type: () => true, limit: MEMOIRE_CORPS_MAX }));
  router.use("/rappels", raw({ type: () => true, limit: RAPPELS_CORPS_MAX }));
  router.use("/notes", raw({ type: () => true, limit: NOTES_CORPS_MAX }));
  router.use("/agenda", raw({ type: () => true, limit: AGENDA_CORPS_MAX }));
  router.use("/couts", raw({ type: () => true, limit: COUTS_CORPS_MAX }));
  router.use("/resume", raw({ type: () => true, limit: RESUME_CORPS_MAX }));
  router.use("/reglages", raw({ type: () => true, limit: KEYS_MAX_BODY }));
  router.use("/igor/lieu", raw({ type: () => true, limit: LIEU_BODY_LIMIT }));
  router.use("/igor/musique", raw({ type: () => true, limit: MUSIQUE_CORPS_MAX }));
  // Le carnet des trajets : un tracé de 2 000 points, au-dessus de la limite commune.
  router.use("/voiture/trajets", raw({ type: () => true, limit: TRAJETS_CORPS_MAX }));
  // Le relevé d'un trajet (croquis 245) : une ligne par seconde, compressé.
  router.use("/voiture/releves", raw({ type: () => true, limit: RELEVE_CORPS_MAX }));
  // La route du téléphone (400 points) d'abord : la trame, elle, reste à 8 Ko.
  router.use("/guidage/trace", raw({ type: () => true, limit: TRACE_MAX_OCTETS }));
  router.use("/guidage", raw({ type: () => true, limit: GUIDAGE_MAX_OCTETS }));
  // Une photo de sortie (3 Mo) avant la limite de la montre (4 Mo).
  router.use(CHEMIN_PHOTO, raw({ type: () => true, limit: PHOTO_MAX_OCTETS }));
  router.use("/toile/plan", raw({ type: () => true, limit: PLAN_CORPS_MAX }));
  router.use("/montre", raw({ type: () => true, limit: MONTRE_MAX_BODY }));
  router.use("/bureau/homelab/aide", raw({ type: () => true, limit: AIDE_CORPS_MAX }));
  router.use(raw({ type: () => true, limit: BODY_LIMIT }));
  const bytes = (req: Request): Buffer => (Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
  const object = (req: Request): Record<string, unknown> | undefined => {
    try {
      const parsed: unknown = JSON.parse(bytes(req).toString("utf8"));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  };

  router.post("/pair", (req: Signed, res: Response) => {
    const body = object(req);
    if (!body || typeof body.code !== "string" || typeof body.publicKey !== "string" || body.code.length > 32) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const claimed = options.devices.claim(body.code, body.publicKey, req.ip_!);
    if (claimed.ok) {
      log(`[app] ${req.ip_}: device ${claimed.deviceId} claimed a code, waits for the owner`);
      res.json({ deviceId: claimed.deviceId, fingerprint: claimed.fingerprint });
      return;
    }
    log(`[app] ${req.ip_}: pairing refused (${claimed.error})`);
    if (claimed.error === "too many attempts") res.status(429).json({ error: claimed.error });
    else if (claimed.error === "bad key") res.status(400).json({ error: "bad request" });
    else res.status(403).json({ error: "refused" });
  });

  // Une application dont la plateforme n'envoie pas PATCH (HttpURLConnection) l'envoie en POST avec
  // « X-HTTP-Method-Override » ; elle SIGNE la méthode voulue. La méthode est donc remise AVANT la
  // vérification : la signature porte sur elle, un en-tête changé en route ne passe pas. Seulement
  // POST → PATCH ou DELETE ; jamais l'inverse, jamais vers GET (un GET ne doit rien changer).
  router.use((req: Signed, res: Response, next: NextFunction) => {
    const override = req.headers["x-http-method-override"];
    if (override === undefined) return next();
    if (req.method !== "POST" || (override !== "PATCH" && override !== "DELETE")) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    req.method = override;
    next();
  });

  // From here on, nothing is done for who did not sign. The role follows the key at every request (key-gate.ts).
  router.use(verifySigned({ devices: options.devices, roles: options.roles, host: options.host, readState: options.readState, log }));
  // La maison qui écoute (site/maison/routes-app.ts) : invité, sourdine, état, arrêt de l'oreille.
  options.maison?.(router, object);

  router.get("/me", (req: Signed, res: Response) => {
    const d = req.device!;
    const r = req.role!;
    res.json({
      id: d.id, name: d.name, role: r.name, disarm: r.disarm, talk: r.talk && !!options.askFromDevice && !!d.owner, locked: (d.wrongDisarm ?? 0) >= DISARM_TRIES, serverTime: now(),
      admin: r.admin, views: r.views ?? null, dashboards: r.dashboards, home: r.home ?? null, edit: r.admin && !!options.editor?.writer ? r.edit : [],
      // La voiture (l'autoradio) ; l'écran « Mises à jour » : administrateur, confirmé, et le site les a branchées.
      vehicle: r.vehicle, updates: r.admin && !!d.owner && !!options.maj,
      // La tablette (contrat du son, § 2) : le rôle de l'appairage, et vrai quand le rôle actuel vient de la clé retirée.
      roleAppaire: d.role, verrouillee: r.name !== d.role,
      // La maison qui écoute : `sourdine` et `invite`, pour le téléphone du propriétaire.
      ...(r.admin && d.owner && options.etatMaison ? options.etatMaison() : {}),
    });
  });

  const noDashboards: ReadonlyMap<string, Dashboard> = new Map();
  const dashboards = () => (options.dashboards ? options.dashboards().catch(() => noDashboards) : Promise.resolve(noDashboards));

  router.get("/tableaux", async (req: Signed, res: Response) => {
    const all = await dashboards();
    res.json(req.role!.dashboards.filter((n) => all.has(n)).map((n) => ({ url_path: n, title: all.get(n)!.title ?? n })));
  });

  // A dashboard as the role sees it, with the drawing of every icon it names: the application carries none.
  router.get("/tableau/:nom", async (req: Signed, res: Response) => {
    const name = String(req.params.nom);
    const dashboard = req.role!.dashboards.includes(name) ? (await dashboards()).get(name) : undefined;
    if (!dashboard) {
      res.status(404).json({ error: "not found" });
      return;
    }
    const views = viewsOf(dashboard, req.role!);
    const icons: Record<string, string> = {};
    const walk = (node: unknown): void => {
      if (typeof node === "string") {
        if (/^mdi:[a-z0-9-]{1,64}$/.test(node) && !(node in icons)) {
          const path = options.icon?.(node);
          if (path) icons[node] = path;
        }
      } else if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === "object") Object.values(node).forEach(walk);
    };
    walk(views);
    res.json({ title: dashboard.title ?? name, views, icons });
  });

  /** The device's reach, with what its views show read now (a failure to read them shows nothing). */
  const reachOf = async (role: Role): Promise<DeviceReach> => {
    let shown: Set<string> | undefined;
    if (role.views) shown = options.dashboards ? await options.dashboards().then((d) => entitiesShown(d, role)).catch(() => undefined) : undefined;
    return deviceReach(role, shown, options.protectedEntities);
  };

  /** L'alarme des Réglages quand elle n'est qu'un interrupteur : l'éteindre demande le code. */
  const interrupteurAlarme = (): string | undefined => alarmeInterrupteur(alarmeChoisie(options.securite).armee ?? "");

  /** The favourites its views offer, read now (a failure to read them offers none). */
  const favoritesOf = async (role: Role): Promise<Set<string>> =>
    options.dashboards ? await options.dashboards().then((d) => favoritesShown(d, role)).catch(() => new Set<string>()) : new Set<string>();

  router.get("/states", async (req: Signed, res: Response) => {
    try {
      const reach = await reachOf(req.role!);
      const all = await options.ha.states();
      res.json(
        all
          .filter((s) => reach.mayRead(s.entity_id))
          .map((s) => ({ ...s, attributes: Object.fromEntries(Object.entries(s.attributes ?? {}).filter(([k]) => !SECRET_ATTRIBUTES.includes(k))) })),
      );
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  // Le plan de la maison pour la maquette de l'application, et « Placer » (croquis 208). Il décrit un logement : jamais à la
  // voiture, à un rôle sans tableau de la maison, ni à un appareil dont personne ne répond. Le modifier : le téléphone du
  // propriétaire d'Igor, et lui seul (l'alarme et le mode invité ferment le mur, que tout le monde touche, pas ce téléphone).
  // Le PC administrateur (fenêtre « Maison », 27 décembre 2026) le lit aussi sans tableau : un rôle `bureau` n'en porte pas. Le PC borné, non.
  const voitLePlan = (req: Signed): boolean => !!req.device!.owner && !req.role!.vehicle && (req.role!.dashboards.length > 0 || (req.role!.bureau && appareilPersonnel(req.role!)));
  const placeLePlan = (req: Signed): boolean => voitLePlan(req) && appareilPersonnel(req.role!) && estProprietaireDIgor(req.device!.owner, options.proprietaire?.());
  const lisibleOuVoix = async (role: Role): Promise<(id: string) => boolean> => {
    const reach = await reachOf(role);
    return (id) => (id === VOIX_IGOR.entite ? role.talk : reach.mayRead(id));
  };
  const ecrirePlan = options.plan ? ecrivainPlan(options.plan, now) : undefined;
  router.get("/toile/plan", async (req: Signed, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!voitLePlan(req)) return void res.status(403).json({ error: "not allowed" });
    const lu = options.plan?.lire();
    if (!lu) return void res.json({ plan: null, modifiable: false });
    res.json({ plan: planVu(lu.plan, await lisibleOuVoix(req.role!)), rev: lu.rev, modifiable: placeLePlan(req) });
  });
  router.get("/toile/plan/appareils", async (req: Signed, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!placeLePlan(req)) return void res.status(403).json({ error: "not allowed" });
    try {
      const lisible = await lisibleOuVoix(req.role!);
      const { entite, nom } = VOIX_IGOR;
      res.json({ appareils: [...((await options.placables?.(lisible)) ?? []), ...(lisible(entite) ? [{ entite, nom, domaine: VOIX_IGOR.domaine }] : [])] });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });
  router.put("/toile/plan", async (req: Signed, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!placeLePlan(req)) return void res.status(403).json({ error: "not allowed" });
    if (!ecrirePlan) return void res.status(404).json({ error: "pas de plan" });
    const r = await ecrirePlan(req.device!.id, object(req), () => lisibleOuVoix(req.role!));
    if (r.status === 200) log(`Site app: ${req.device!.id}: plan enregistré (${r.places} appareils placés)`);
    res.status(r.status).json(r.corps);
  });

  router.post("/service", async (req: Signed, res: Response) => {
    const body = object(req) ?? {};
    const service = typeof body.service === "string" ? body.service : "";
    const asked = body.entity_id === undefined || body.entity_id === null ? [] : Array.isArray(body.entity_id) ? body.entity_id : [body.entity_id];
    const entities = asked.filter((e): e is string => typeof e === "string");
    const data = body.data === undefined ? {} : body.data;
    const wellFormed =
      ID.test(service) && entities.length <= 50 && entities.length === asked.length && entities.every((e) => ID.test(e)) &&
      typeof data === "object" && data !== null && !Array.isArray(data) && !TARGET_KEYS.some((k) => k in (data as object));
    if (!wellFormed) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const who = `${req.device!.id} (${req.role!.name})`;
    // Disarming has one way for a device, counted (/alarme/desarmer): never by the ordinary way, whatever the role.
    // A favourite of a music card in the device's views: started as written there, on that card's player.
    const favorite = favoriteAsked(service, entities, data as Record<string, unknown>);
    const isFavorite = favorite !== undefined && !options.protectedEntities?.has(entities[0]) && (await favoritesOf(req.role!)).has(favorite);
    // Les mises à jour ont leur seul chemin (/maj, site/app-maj.ts) : jamais par ici, quel que soit le rôle.
    const isUpdate = service.startsWith("update.") || entities.some((e) => e.startsWith("update."));
    // Le mur : la confirmation des actions lourdes n'existe que dans sa session (site/mur/service-confirme.ts,
    // pieces/agir-routes.ts) ; à cette porte signée, une action lourde est refusée, `confirme` ou non.
    const lourdAuMur = !!req.role!.wall && questionLourde({ service, entites: entities, protegees: avecAlarme(options.protectedEntities, interrupteurAlarme()) }) !== undefined;
    // L'alarme choisie dans les Réglages peut n'être qu'un interrupteur : l'éteindre, c'est désarmer. Par ici, on ne fait que l'allumer.
    // Ni directement, ni par un groupe, une scène ou des données qui la nomment (llm/alarme-interrupteur.ts) ; illisible : refusé.
    const desarme = await desarmerait({ service, ids: entities, data }, () => options.ha.states(), interrupteurAlarme()).catch(() => true);
    if (isUpdate || lourdAuMur || desarme || NO_DISARM.test(service) || (!isFavorite && !(await reachOf(req.role!)).mayCall(service, entities))) {
      log(`[app] ${who}: REFUSED ${service} on ${entities.join(",") || "(no entity)"}`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const [domain, name] = service.split(".");
    try {
      await options.ha.call(domain, name, entities, data as Record<string, unknown>);
      log(`[app] ${who}: ${service} on ${entities.join(",")}`);
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  // The one way a device takes the alarm off. The code is typed each time,
  // travels in a signed request, and is checked by Home Assistant alone
  // (nives.disarm): it is never kept nor written here.
  router.post("/alarme/desarmer", async (req: Signed, res: Response) => {
    const d = req.device!;
    if (!req.role!.disarm) {
      log(`[app] ${d.id} (${req.role!.name}): REFUSED disarm (role without the right)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const code = object(req)?.code;
    if (typeof code !== "string" || !/^\d{4,12}$/.test(code)) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    // Counted before Home Assistant is asked: many tries at once are still three.
    if (!options.devices.beginDisarm(d.id)) {
      log(`[app] ${d.id} (${req.role!.name}): disarm LOCKED, the owner must give it back`);
      res.status(423).json({ error: "locked" });
      return;
    }
    let answer: unknown;
    try {
      answer = await options.ha.call("nives", "disarm", [], { code }, true);
    } catch {
      // The try stays counted: whether Home Assistant checked the code is unknown.
      log(`[app] ${d.id} (${req.role!.name}): disarm not answered by Home Assistant (try counted)`);
      res.status(502).json({ error: "home assistant unavailable" });
      return;
    }
    const said = answer && typeof answer === "object" ? (answer as { ok?: unknown; locked?: unknown; unconfigured?: unknown }) : {};
    if (said.ok !== true && (said.locked === true || said.unconfigured === true)) {
      // Home Assistant did not look at the code: this was not a try at it.
      options.devices.cancelDisarm(d.id);
      log(`[app] ${d.id} (${req.role!.name}): disarm not checked by Home Assistant (${said.locked === true ? "closed by its own guard" : "nothing configured"})`);
      if (said.locked === true) res.status(429).json({ error: "busy" });
      else res.status(503).json({ error: "not configured" });
      return;
    }
    const right = said.ok === true;
    options.devices.endDisarm(d.id, right);
    if (right) {
      log(`[app] ${d.id} (${req.role!.name}): disarm DONE from ${req.ip_}`);
      tell(`L'alarme a été désarmée depuis « ${d.name} ».`);
      res.json({ ok: true });
      return;
    }
    const used = options.devices.list().find((x) => x.id === d.id)?.wrongDisarm ?? DISARM_TRIES;
    log(`[app] ${d.id} (${req.role!.name}): disarm WRONG code from ${req.ip_}`);
    if (used >= DISARM_TRIES) tell(`Trois codes faux depuis « ${d.name} » : le désarmement y est bloqué. Vous le rétablissez sur la page « Appareils » du site.`);
    res.status(403).json({ error: "wrong code", left: Math.max(0, DISARM_TRIES - used) });
  });

  // L'oreille a entendu « Igor » : le mur passe en écoute. Rien d'autre ; 30 par minute au plus, par appareil.
  const ecoutes = new Map<string, number[]>();
  router.post("/igor/ecoute", (req: Signed, res: Response) => {
    const d = req.device!;
    if (!req.role!.oreille || !req.role!.talk || !d.owner) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (!options.vocal) {
      res.status(503).json({ error: "not configured" });
      return;
    }
    const t = now();
    const recentes = (ecoutes.get(d.id) ?? []).filter((at) => t - at < 60_000);
    if (recentes.length >= 30) {
      res.status(429).json({ error: "too many" });
      return;
    }
    ecoutes.set(d.id, [...recentes, t]);
    // Pendant un appel en cours, Igor n'écoute pas : le mur ne passe pas en écoute.
    if (!options.appel?.muet()) options.vocal.ecoute();
    res.json({ ok: true });
  });

  // Les deux signaux de l'oreille pour l'œil du mur (0.103.0, site/mur/ecoute.ts) : `entend` (une voix est détectée
  // pendant qu'elle attend un ordre) et `dit` (la réponse sort des enceintes). Des booléens, jamais le son ni un
  // niveau. Rôle `oreille` seulement ; 240 par minute au plus, par appareil.
  const signauxVoix = new Map<string, number[]>();
  const voixSchema = z.object({ entend: z.boolean().optional(), dit: z.boolean().optional() }).strict()
    .refine((v) => v.entend !== undefined || v.dit !== undefined);
  router.post("/igor/voix", (req: Signed, res: Response) => {
    const d = req.device!;
    if (!req.role!.oreille || !req.role!.talk || !d.owner) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (!options.vocal?.voix) {
      res.status(503).json({ error: "not configured" });
      return;
    }
    const lu = voixSchema.safeParse(object(req));
    if (!lu.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const t = now();
    const recents = (signauxVoix.get(d.id) ?? []).filter((at) => t - at < 60_000);
    if (recents.length >= 240) {
      res.status(429).json({ error: "too many" });
      return;
    }
    signauxVoix.set(d.id, [...recents, t]);
    // Pendant un appel, Igor n'écoute pas : rien ne s'allume au mur. Une fin (« faux ») passe toujours : l'oreille ne
    // la redit pas, et « Igor répond » resterait à tort.
    const muet = options.appel?.muet() === true;
    const v = { ...(lu.data.entend !== undefined && !(muet && lu.data.entend) ? { entend: lu.data.entend } : {}), ...(lu.data.dit !== undefined && !(muet && lu.data.dit) ? { dit: lu.data.dit } : {}) };
    if (Object.keys(v).length) options.vocal.voix(v);
    res.json({ ok: true });
  });

  // Le mode discussion (site/mur/discussion.ts) : l'oreille rapporte son état (toutes les 2 s environ) et reçoit
  // l'ordre en attente (d'Igor ou du mur). Rôle `oreille` seulement ; 60 par minute au plus, par appareil.
  const rapportsDiscussion = new Map<string, number[]>();
  const rapportSchema = z.object({
    actif: z.boolean(),
    reste_s: z.number().finite().min(0).max(RESTE_MAX_S),
    fin: z.enum(["voix", "silence", "mur"]).optional(),
    vu: z.number().int().min(0).optional(),
  }).strict();
  router.post("/igor/discussion", async (req: Signed, res: Response) => {
    const d = req.device!;
    if (!req.role!.oreille || !req.role!.talk || !d.owner) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (!options.discussion) {
      res.status(503).json({ error: "not configured" });
      return;
    }
    const lu = rapportSchema.safeParse(object(req));
    if (!lu.success) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    const t = now();
    const recents = (rapportsDiscussion.get(d.id) ?? []).filter((at) => t - at < 60_000);
    if (recents.length >= 60) {
      res.status(429).json({ error: "too many" });
      return;
    }
    // L'attente longue (`?attendre=<s>`, 0 à 25) : la réponse part dès qu'un ordre est en file, au plus tard au délai.
    const brut = req.query.attendre;
    let attendre = 0;
    if (brut !== undefined) {
      if (typeof brut !== "string" || !/^\d{1,2}$/.test(brut) || Number(brut) > ATTENTE_MAX_S) {
        res.status(400).json({ error: "bad request" });
        return;
      }
      attendre = Number(brut);
    }
    rapportsDiscussion.set(d.id, [...recents, t]);
    const vu = lu.data.vu;
    const discussion = options.discussion;
    // L'oreille revient après une absence (elle a pu redémarrer, micro rouvert) : l'état gardé lui est reposé.
    if (options.ordresOreille && !discussion.presente()) options.ordresOreille.retour();
    let ordre = discussion.rapporter({ actif: lu.data.actif, resteS: lu.data.reste_s, ...(lu.data.fin ? { fin: lu.data.fin } : {}), ...(vu !== undefined ? { vu } : {}) });
    let ordres = options.ordresOreille?.prendre(vu ?? 0) ?? [];
    if (!ordre && !ordres.length && attendre > 0 && options.ordresOreille) {
      const abandon = new AbortController();
      res.on("close", () => abandon.abort());
      ordres = await options.ordresOreille.attendre(vu ?? 0, attendre * 1000, abandon.signal);
      if (abandon.signal.aborted && res.writableEnded === false && req.socket.destroyed) return;
      // L'oreille a attendu en ligne : elle reste présente pour le mur.
      discussion.vivant();
      ordre = discussion.ordreEnAttente(vu);
    }
    res.json({ ordre, ...(ordres.length ? { ordres } : {}) });
  });

  const asked = new Map<string, number[]>();
  // Le PC (rôle `bureau`) : ses tours en cours, pour que son bouton « Arrêter » les arrête vraiment. À part des tours du mur
  // et de l'oreille : un « stop » dit à la maison n'arrête pas une question écrite au PC, ni l'inverse.
  const toursDuPc = new Map<string, Set<AbortController>>();
  router.post("/bureau/igor/arreter", (req: Signed, res: Response) => {
    if (!req.role!.bureau || !req.role!.talk || !req.device!.owner) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const enCours = [...(toursDuPc.get(req.device!.id) ?? [])];
    for (const c of enCours) c.abort(new ArretDemande());
    res.json({ arretes: enCours.length });
  });
  router.post("/igor/ask", async (req: Signed, res: Response) => {
    const d = req.device!;
    if (!req.role!.talk || !options.askFromDevice || !d.owner) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    // La mesure du temps (lot 2) : la durée totale du tour côté serveur, renvoyée avec qui a répondu.
    const debut = now();
    const text = object(req)?.text;
    if (typeof text !== "string" || !text.trim() || text.length > 2000) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    // L'appel entrant (site/appel/) : la réponse à la sonnerie, ou le silence pendant l'appel, sans modèle.
    const dansAppel = req.role!.oreille === true ? options.appel?.entendre(text) : undefined;
    if (dansAppel !== undefined) {
      log(`[app] ${d.id} (${req.role!.name}): answered by the call in progress`);
      res.json({ answer: dansAppel, actions: [], scene: [] });
      return;
    }
    const maison = req.role!.oreille === true ? options.maisonEcoute : undefined;
    // « Igor, désactive-toi » (croquis 167, S4) : la sourdine à la voix, sans modèle ; l'oreille ferme son micro.
    if (maison && demandeDeSourdine(text)) {
      maison.reglerSourdine(true, undefined, "voix");
      log(`[app] ${d.id} (${req.role!.name}): muted by voice`);
      res.json({ answer: PHRASE_SOURDINE, actions: [], scene: [], modele: "local", ms: Math.max(0, now() - debut) });
      return;
    }
    // Qui parle (memory/qui-parle.ts) : la note est toujours journalisée ; elle ne compte que réglage en marche.
    const verdict = maison ? maison.noterLocuteur(d.id, object(req)?.locuteur) : undefined;
    // Les ordres sans le nom (croquis 167, M4) : revérifiés ici, réglages, seuil strict, ni invité ni sourdine.
    if (maison && object(req)?.sans_nom === true) {
      const permis = maison.reglagesLocuteur().actif && maison.ordresSansNom() && verdict?.ordresSansNom === true && !maison.invite.actif() && !maison.sourdine.lire();
      if (!permis) {
        log(`[app] ${d.id} (${req.role!.name}): a sentence without the name was ignored`);
        res.json({ answer: "", actions: [], scene: [], ignore: true, ms: Math.max(0, now() - debut) });
        return;
      }
    }
    // « Tais-toi », « chut », « stop » entendu par l'oreille (0.96.0, llm/silence.ts) : aucun modèle, aucune page ouverte
    // au mur ; la réponse qu'il montrait se ferme. Rien n'est dit.
    if (req.role!.oreille === true && options.vocal && demandeDeSilence(text)) {
      maison?.arreter("oreille");
      options.vocal.taire?.();
      log(`[app] ${d.id} (${req.role!.name}): asked Igor to be quiet`);
      const corps = { answer: "", actions: [], scene: [], modele: "local" as const, ms: Math.max(0, now() - debut) };
      if (object(req)?.flux === true) {
        ouvrirFlux(res, undefined, true);
        res.end(JSON.stringify({ fin: corps }) + "\n");
      } else res.json(corps);
      return;
    }
    // Des images jointes (K3) : 4 au plus, 8 Mo en tout, jpeg, png ou webp (site/app-ask-image.ts).
    const imgs = readAskImages(object(req));
    if (!imgs.ok) {
      res.status(imgs.status).json({ error: imgs.error });
      return;
    }
    const t = now();
    const all = (asked.get(d.id) ?? []).filter((at) => t - at < 86_400_000);
    if (all.length >= ASKS_PER_DAY || all.filter((at) => t - at < 60_000).length >= ASKS_PER_MINUTE) {
      res.status(429).json({ error: "too many questions" });
      return;
    }
    asked.set(d.id, [...all, t]);
    try {
      const reach = req.role!.admin ? undefined : await reachOf(req.role!);
      // « voix: true » : l'assistant vocal du téléphone ; un autoradio (rôle `vehicle`) parle toujours. La
      // réponse prend alors le style de la voix de la maison (phrases courtes, aucune mise en forme). Seul le
      // booléen vrai compte ; toute autre valeur : le style écrit d'un fil.
      const oreille = req.role!.oreille === true && !!options.vocal;
      const spoken = object(req)?.voix === true || req.role!.vehicle === true || oreille;
      // Les pièces d'Igor (llm/pieces-outils.ts) : seulement pour un écran qui annonce ce qu'il dessine (X-Igor-Pieces),
      // que le tour soit écrit ou dit à la voix (la tablette et le téléphone montrent les pièces sous la réponse vocale).
      // L'oreille : le tour est rattaché au mur (la page d'une demande écrite, avec ses pièces au fil du tour).
      const piecesMur = oreille ? await options.vocal!.demande(text.trim()).catch(() => undefined) : undefined;
      const pieces = piecesMur ?? (req.headers["x-igor-pieces"]
        ? demandeDeLAppareil({ entete: req.headers["x-igor-pieces"], device: d, role: req.role!, reach: reach ?? (await reachOf(req.role!)), cartes: catalogue(await dashboards(), req.role!.dashboards) })
        : undefined);
      // « flux: true » (0.96.0, l'oreille) : le texte part au fil de l'écriture, une ligne JSON par morceau
      // ({"texte"}), puis {"fin": <la réponse habituelle>}. La voix dit la première phrase sans attendre la suite.
      // Avec des pièces, la voix s'arrête à VOIX_MAX caractères (une minute environ), l'écran montre le reste. 300 avant le
      // 23 décembre 2026 : l'oreille est toujours liée au mur, et Igor se taisait au milieu de ses réponses.
      const flux = object(req)?.flux === true;
      const auFil = flux
        ? (texte: string) => {
            if (!texte) return;
            if (!res.headersSent) ouvrirFlux(res, pieces ? VOIX_MAX : undefined, oreille);
            res.write(JSON.stringify({ texte }) + "\n");
          }
        : undefined;
      let said: Awaited<ReturnType<NonNullable<typeof options.askFromDevice>>>;
      // L'oreille : un tour qu'un mot d'arrêt ou Stop au mur annule (site/maison/arret.ts) ; un tour d'invité en mode
      // invité, ou quand la voix n'est pas reconnue (réglage `reconnaissance_voix` en marche), dans sa session scellée.
      let suivi = maison?.tours.commencer(d.id);
      if (!suivi && req.role!.bureau) {
        const c = new AbortController();
        const siens = toursDuPc.get(d.id) ?? new Set<AbortController>();
        toursDuPc.set(d.id, siens.add(c));
        suivi = { signal: c.signal, finir: () => { siens.delete(c); if (!siens.size && toursDuPc.get(d.id) === siens) toursDuPc.delete(d.id); } };
      }
      const invite = !!maison && (maison.invite.actif() || verdict?.qui === "invite");
      // C7 (conception « mémoire commune ») : un tour du propriétaire, son appareil personnel (roles.ts `appareilPersonnel` :
      // son téléphone, son PC administrateur ; dit ou écrit dans la conversation
      // Igor de l'application : « c'est la même mémoire »), son autoradio, ou sa voix reconnue à la maison, parle dans la
      // mémoire commune (mado-user). Les fils nommés passent par site/fils.ts et gardent la leur.
      const commune = !invite && (appareilPersonnel(req.role!) || req.role!.vehicle === true || (req.role!.oreille === true && verdict?.qui === "proprietaire"));
      const extra: TourMaison | undefined = maison || commune || suivi ? { ...(suivi ? { signal: suivi.signal } : {}), ...(invite ? { invite: true, conversationId: maison!.sessions.pour(d.id) } : {}), ...(commune ? { commune: true } : {}) } : undefined;
      try {
        said = await options.askFromDevice(d.owner, d.id, reach, text.trim(), imgs.images.length ? imgs.images : undefined, spoken, appareilPersonnel(req.role!), req.role!.son, pieces, auFil, extra);
      } catch (e) {
        if (oreille) options.vocal!.echec();
        if (estArret(suivi?.signal)) {
          log(`[app] ${d.id} (${req.role!.name}): turn stopped`);
          if (res.headersSent) res.end(JSON.stringify({ fin: { answer: "", actions: [], scene: [], arrete: true } }) + "\n");
          else res.json({ answer: "", actions: [], scene: [], arrete: true });
          return;
        }
        throw e;
      } finally {
        suivi?.finir();
      }
      // Arrêté pendant le tour : ce qui a été écrit n'est pas dit.
      if (estArret(suivi?.signal)) {
        if (oreille) options.vocal!.echec();
        log(`[app] ${d.id} (${req.role!.name}): turn stopped`);
        if (res.headersSent) res.end(JSON.stringify({ fin: { answer: "", actions: [], scene: [], arrete: true } }) + "\n");
        else res.json({ answer: "", actions: [], scene: [], arrete: true });
        return;
      }
      if (oreille) void options.vocal!.fin(text.trim(), said.answer, said.composition);
      // This line keeps only that something was asked (the engine's own journal, on the server, has the words).
      log(`[app] ${d.id} (${req.role!.name}): asked Igor${said.actions?.length ? `, ${said.actions.length} action(s)` : ""}`);
      // The screen is given, among the cards of the role's own dashboards, those that answer (as on the site).
      let scene: unknown[] = [];
      if (options.judge && said.answer) {
        const cards = catalogue(await dashboards(), req.role!.dashboards);
        if (cards.length) scene = parsePick(await options.judge(SCENE_SYSTEM, sceneQuestion(text.trim(), said.answer, cards)).catch(() => undefined), cards).map((c) => c.config);
      }
      // Un tour dit à la voix avec une composition : la voix ne lit que sa phrase (sans mise en forme, 300 caractères
      // au plus) ; les pièces montrent le reste.
      const answer = spoken && said.composition?.phrase ? said.composition.phrase : said.answer;
      const corps = { answer, actions: said.actions ?? [], scene, ...(said.composition ? { composition: said.composition } : {}), modele: said.modele ?? "en_ligne", ms: Math.max(0, now() - debut), ...(said.repli ? { repli: true } : {}), ...(said.aiguille ? { aiguille: true } : {}) };
      if (flux) {
        if (!res.headersSent) ouvrirFlux(res, pieces ? VOIX_MAX : undefined, oreille);
        res.end(JSON.stringify({ fin: corps }) + "\n");
      } else res.json(corps);
    } catch {
      // Déjà en flux : le statut est parti, l'erreur est la dernière ligne.
      if (res.headersSent) res.end(JSON.stringify({ erreur: "igor unavailable" }) + "\n");
      else res.status(502).json({ error: "igor unavailable" });
    }
  });

  // Ce que l'application demande sur des données du web (la fiche d'un lieu…) : jamais
  // un tour d'Igor, aucun outil, rien dans la conversation de l'appareil (llm/phrase.ts).
  // Même droit que /igor/ask : un rôle qui parle, un appareil dont quelqu'un répond.
  router.post("/igor/phrase", async (req: Signed, res: Response) => {
    const d = req.device!;
    if (!req.role!.talk || !d.owner) {
      res.status(403).json({ ok: false, error: "not allowed" });
      return;
    }
    if (!options.phrase) {
      res.status(503).json({ ok: false, error: "igor unavailable" });
      return;
    }
    const said = await answerPhrase(options.phrase.say, options.phrase.quota, `device:${d.id}`, object(req));
    // Ni la question ni le contexte dans le journal.
    log(`[app] ${d.id} (${req.role!.name}): phrase ${said.status}`);
    res.status(said.status).json(said.body);
  });

  // Les transports favoris du téléphone du propriétaire, pour les « Prochains passages » du mur (mur/favoris-transports.ts).
  router.post("/transports/favoris", (req: Signed, res: Response) => {
    const d = req.device!;
    if (req.role!.phone !== "tout" || !d.owner) return void res.status(403).json({ error: "not allowed" });
    const r = recevoirFavoris(object(req));
    if (r !== "ok") return void res.status(r === "absent" ? 404 : 400).json({ error: r === "absent" ? "no wall" : "bad request" });
    log(`[app] ${d.id} (${req.role!.name}): favourite stops received`);
    res.json({ ok: true });
  });

  // La voix d'Igor pour l'application (le guidage de la carte, « Essayer la voix ») : le
  // texte dit par la synthèse du serveur, en MP3. Même droit que /igor/ask ; un quota
  // propre, par appareil. Aucun tour d'Igor, aucun outil, rien dans la conversation.
  const spoken = new PhraseQuota(now, TTS_PER_MINUTE, TTS_PER_DAY);
  router.post("/igor/tts", async (req: Signed, res: Response) => {
    const d = req.device!;
    // Le journal ne garde jamais le texte : seulement l'issue.
    const end = (status: number, error: string) => {
      log(`[app] ${d.id} (${req.role!.name}): tts ${status}`);
      res.status(status).json({ error });
    };
    if (!req.role!.talk || !d.owner) return end(403, "not allowed");
    if (!options.speak) return end(503, "tts unavailable");
    const text = spokenText(object(req)?.text);
    if (!text) return end(400, "bad request");
    if (!spoken.take(d.id)) return end(429, "too many");
    let audio: Buffer;
    try {
      audio = await options.speak(text);
    } catch {
      return end(502, "igor unavailable");
    }
    log(`[app] ${d.id} (${req.role!.name}): tts 200`);
    res.setHeader("Content-Type", "audio/mpeg");
    res.send(audio);
  });

  // The changes of state, as they happen, of what the device reads: the application reacts at once
  // instead of reading everything again. Checked every minute: a device removed is cut off.
  const streams = new Map<string, number>();
  router.get("/evenements", async (req: Signed, res: Response) => {
    const d = req.device!;
    if (!options.events && !options.messages) {
      res.status(404).json({ error: "not found" });
      return;
    }
    if ((streams.get(d.id) ?? 0) >= STREAMS_PER_DEVICE) {
      res.status(429).json({ error: "too many streams" });
      return;
    }
    streams.set(d.id, (streams.get(d.id) ?? 0) + 1);
    // Everything is let go once, whenever the stream ends: hung up while opening, removed, or closed.
    let closed = false;
    let stop = () => {};
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let check: ReturnType<typeof setInterval> | undefined;
    const close = () => {
      if (closed) return;
      closed = true;
      stop();
      clearInterval(heartbeat);
      clearInterval(check);
      streams.set(d.id, (streams.get(d.id) ?? 1) - 1);
      if (!res.writableEnded) res.end();
    };
    res.on("close", close);
    let reach = await reachOf(req.role!);
    if (closed || req.socket.destroyed) return close();
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    res.write(": ouvert\n\n");
    // What waits is written and the live feed taken in the same turn: nothing slips between them.
    const messages = options.messages;
    guidage?.annonce(d.id, req.headers["x-igor-route"]);
    const send = (o: { event: string; data: unknown }) => res.write(`event: ${o.event}\ndata: ${JSON.stringify(o.data)}\n\n`);
    if (messages) messages.pending(d.id).forEach(send);
    const unsubscribe = messages ? messages.subscribe(d.id, send) : () => {};
    const unlisten = !options.events ? () => {} : options.events.subscribe(
      (s) => {
        if (!reach.mayRead(s.entity_id)) return;
        const attributes = Object.fromEntries(Object.entries(s.attributes ?? {}).filter(([k]) => !SECRET_ATTRIBUTES.includes(k)));
        res.write(`event: etat\ndata: ${JSON.stringify({ entity_id: s.entity_id, state: s.state, attributes })}\n\n`);
      },
      // Home Assistant came back: what changed meanwhile is lost, the application reads everything again.
      () => res.write("event: relire\ndata: {}\n\n"),
    );
    stop = () => { unsubscribe(); unlisten(); };
    heartbeat = setInterval(() => res.write(": \n\n"), options.heartbeatMs ?? 25_000);
    check = setInterval(async () => {
      try {
        const still = options.devices.list().find((x) => x.id === d.id);
        const role = still?.state === "active" ? options.roles.find((r) => r.device && r.name === still.role) : undefined;
        if (!role) return close();
        reach = await reachOf(roleEffectif(role, options.roles, etatCle(options.readState ?? (() => undefined))));
      } catch {
        close();
      }
    }, options.streamCheckMs ?? 60_000);
  });

  // The application's voice: recorded on the phone, signed like the rest, transcribed here as for the site.
  router.post("/igor/stt", async (req: Signed, res: Response) => {
    if (!req.role!.talk || !options.transcribe || !req.device!.owner) {
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const mime = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    const audio = bytes(req);
    if (!/^audio\/[a-z0-9.+-]{1,40}$/.test(mime) || audio.length === 0) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    try {
      res.json({ text: await options.transcribe(audio, mime) });
    } catch {
      res.status(502).json({ error: "transcription unavailable" });
    }
  });

  appSttDirectRoutes(router, { ...(options.sttDirect ? { direct: options.sttDirect } : {}), bodyOf: (req) => object(req), bytesOf: bytes });

  appReadRoutes(router, { ha: options.ha, ask: options.ask, dashboards: options.dashboards, reach: reachOf, bodyOf: (req) => object(req), log, now, masquee: (id, etats) => cameraMasquee(options.securite, id, etats) });
  // Les sources affichées d'un lecteur, sur ses tuiles (site/app-sources.ts) : pour tout appareil qui le commande.
  appSourceRoutes(router, { ha: options.ha, dashboards: options.dashboards, editor: options.editor, reach: reachOf, bodyOf: (req) => object(req), log, now });

  // Le guidage du téléphone vers l'autoradio (site/guidage-relais.ts) : en mémoire seulement.
  const guidage = options.messages && options.phone
    ? new GuidageRelais({ roles: options.roles, devices: options.devices, messages: options.messages, phone: options.phone, now, log })
    : undefined;
  // La route du téléphone, et les outils de la voiture qui passent par lui (croquis 157, llm/voiture-outils.ts).
  const phoneDansLaVoiture = (id: string) => options.phone?.triggers(id).voiture?.actif === true;
  const traces = options.phone ? new TracesGuidage({ dansLaVoiture: phoneDansLaVoiture, now }) : undefined;
  if (traces) options.messages?.onForget?.((id) => traces.oublierAppareil(id));
  if (options.phone && options.messages && guidage && traces) {
    const phone = options.phone, messages = options.messages, geo = options.geo;
    brancherVoitureTelephone({
      telephone: (owner) => phone.phoneOf(owner),
      dansLaVoiture: phoneDansLaVoiture,
      demander: (id, action, args) => phone.ask(id, action, args),
      trace: (owner) => traces.pour(owner),
      trame: (owner) => guidage.derniere(owner),
      position: (id) => {
        const p = messages.positions().find((x) => x.device === id);
        return p && now() - p.receivedAt < 10 * 60_000 ? { lat: p.lat, lon: p.lon, speed: p.speed } : undefined;
      },
      geo: async (nom, body) => {
        if (!geo?.enabled) throw new Error("carte indisponible");
        const r = await geo.internal("POST", `/geo/call/${nom}`, "site:voiture", body, { maxAnswer: 512 * 1024 });
        if (r.status !== 200) throw new Error(`igor-geo ${r.status}`);
        return r.body;
      },
      heure: (ms) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      now,
    });
  }

  appMessageRoutes(router, {
    messages: options.messages, bodyOf: (req) => object(req), log, now,
    // The position also goes to igor-geo (parked car, trips): not waited for, never failing the device.
    ...(options.geo?.enabled ? {
      onPosition: (d: Device, p: { lat: number; lon: number; at: number; speed: number | null }) => {
        const fix = { lat: p.lat, lon: p.lon, at: p.at, ...(p.speed !== null ? { speed: p.speed } : {}) };
        options.geo!.position({ device: d.id, role: d.role, ...fix });
        // Où est la voiture : l'autoradio ne sait pas donner sa position. Tant que le téléphone de son
        // propriétaire est dans la voiture, sa position vaut celle de la voiture : redite sous le rôle
        // de l'autoradio (une fois par rôle), pour la météo de la voiture et la voiture garée.
        const dits = new Set<string>();
        for (const voiture of guidage?.voitures(d.id) ?? []) {
          if (voiture.role === d.role || dits.has(voiture.role)) continue;
          dits.add(voiture.role);
          options.geo!.position({ device: voiture.id, role: voiture.role, ...fix });
        }
      },
    } : {}),
  });

  appPhoneRoutes(router, { phone: options.phone, bodyOf: (req) => object(req), log, now });
  appBureauRoutes(router, { bureau: options.bureau, bodyOf: (req) => object(req), log });
  // L'interrupteur de l'alarme et le masque de la caméra : à l'onglet « Sécurité » seulement, jamais des tuiles.
  const reserveesSecurite = (): ReadonlySet<string> => new Set([interrupteurAlarme(), masqueChoisi(options.securite)].filter((x): x is string => !!x));
  // La maison et la voix du PC : après le refus de rôle posé par appBureauRoutes.
  const outilsMaison = appBureauMaisonRoutes(router, { bureau: options.bureau, ha: options.ha, ask: options.ask, reach: reachOf, protegees: options.protectedEntities, reservees: reserveesSecurite, bodyOf: (req) => object(req), log, now });
  // La fenêtre « Maison » : au PC administrateur seulement (vue, ambiances, tout éteindre, armer l'alarme, la serrure).
  const fenetreMaison = {
    outils: outilsMaison, ha: options.ha, reach: reachOf, protegees: options.protectedEntities, perso: options.persoMaison,
    bloque: (id: string) => (options.devices.list().find((d) => d.id === id)?.wrongDisarm ?? 0) >= DISARM_TRIES,
    alarme: () => alarmeChoisie(options.securite),
  };
  appBureauMaisonVueRoutes(router, fenetreMaison);
  appBureauFondRoutes(router, { ha: options.ha, geo: options.geo, outils: fenetreMaison.outils, now });
  appBureauExplorerRoutes(router, {
    geo: options.geo, ha: options.ha, outils: fenetreMaison.outils, bodyOf: (req) => object(req),
    ...(options.messages ? { destination: (owner, d) => options.messages!.destination(owner, d) } : {}),
  });
  appBureauMaisonGestesRoutes(router, { ...fenetreMaison, bodyOf: (req) => object(req), log });
  appBureauSecuriteRoutes(router, { ...fenetreMaison, reglages: options.securite, bodyOf: (req) => object(req), log, now });
  appBureauHomelabRoutes(router, { outils: fenetreMaison.outils, machines: options.machines, ha: options.ha, ask: options.ask, reach: reachOf, interdites: () => new Set([...(options.protectedEntities ?? []), ...reserveesSecurite()]), bodyOf: (req) => object(req), log, now, proprietaire: options.proprietaire, ...options.homelab });
  appBureauConversationRoutes(router, { conversations: options.conversations, devices: options.devices, roles: options.roles, log });
  appBureauVoixRoutes(router, { bureau: options.bureau, transcribe: options.transcribe, bytesOf: bytes, log });
  appGuidageRoutes(router, { guidage, ...(traces ? { traces, leLong: leLongAutoradio } : {}), bodyOf: (req) => object(req), log });
  // Le cœur avant /reglages/cles : /reglages/coeur, /reglages/ha, puis les fils, la mémoire, les rappels, les coûts.
  // Les lecteurs que montrent les vues du rôle (site/shown.ts), jamais une entité protégée : une lecture ratée n'en montre aucun.
  const lecteursOf = async (role: Role): Promise<Set<string>> => {
    const montres = entitiesShown(await dashboards(), role);
    return new Set([...montres].filter((e) => e.startsWith("media_player.") && !options.protectedEntities?.has(e)));
  };
  options.coeur?.(router, (req) => object(req), lecteursOf, reachOf);
  appSettingsRoutes(router, { relay: options.geo, ha: options.ha, log, bodyOf: (req) => object(req) });
  appDeviceRoutes(router, { devices: options.devices, roles: options.roles, messages: options.messages, bodyOf: (req) => object(req), log, tell });

  // Le morceau 7 : chaque lot écrit ses routes dans son propre fichier.
  // « La voiture est en marche », pour le téléphone du même propriétaire (site/voiture-marche.ts) : en mémoire seulement.
  const marche = options.messages ? new VoitureMarche({ roles: options.roles, devices: options.devices, messages: options.messages, now }) : undefined;
  // « L'autoradio est en ligne » (son flux ouvert), pour le téléphone du même propriétaire (site/autoradio-en-ligne.ts).
  if (options.messages) new AutoradioEnLigne({ roles: options.roles, devices: options.devices, messages: options.messages, now, log });
  // Igor sur la route (site/igor-autoradio.ts) : ce qui part vers le téléphone d'un propriétaire part
  // aussi, filtré, vers son autoradio (événement `igor`), en mémoire seulement.
  if (options.messages) {
    const igor = options.autoradio ?? new IgorAutoradio({ roles: options.roles, devices: options.devices, messages: options.messages, now, log });
    options.messages.onNotification((devices, note) => { igor.depuisNotification(devices, note); });
  }
  // Le résumé d'un trajet fini, aux téléphones d'Igor du propriétaire, quand la voiture reste arrêtée 5 min.
  const messagesTrajet = options.messages;
  const resume = messagesTrajet ? new ResumeTrajet({
    telephones: (owner) => options.devices.list()
      .filter((x) => x.state === "active" && x.owner === owner && options.roles.find((r) => r.device && r.name === x.role)?.phone === "tout")
      .map((x) => x.id),
    notify: (to, title, text) => messagesTrajet.notify(to, title, text),
    enMarche: (owner) => marche?.etat(owner)?.marche === true,
    dejaDit: (owner, debut, fin) => options.voiture?.trajets?.recouvreTelephone(owner, debut, fin) ?? false,
    correction: (owner) => options.voiture?.releves?.correction(owner, undefined).valeur ?? 1,
    log,
    now,
  }) : undefined;
  const pompe = new Pompe(now);
  appVoitureRoutes(router, { ...options.voiture, pompe, ha: options.ha, events: options.events, messages: options.messages, marche, resume, now, log, bodyOf: (req) => object(req) });
  appVoitureTrajetsRoutes(router, { trajets: options.voiture?.trajets, releves: options.voiture?.releves, pompe, ha: options.ha, reglages: options.voiture?.reglages, dossier: options.voiture?.dossier, now, log, bodyOf: (req) => object(req) });
  const releves = options.voiture?.releves;
  appVoitureSanteRoutes(router, { trajets: options.voiture?.trajets, releves, ha: options.ha, reglages: options.voiture?.reglages, now, log, bodyOf: (req) => object(req) });
  if (releves) brancherMoments({ noter: (owner, texte) => { releves.noter(owner, texte); options.messages?.moment(owner, texte); } });
  appMajRoutes(router, { ...options.maj, messages: options.messages, tell, now, log, bodyOf: (req) => object(req) });
  appLieuRoutes(router, { lieu: options.lieu, log, bodyOf: (req) => object(req) });
  appMusiqueRoutes(router, { musique: options.musique, log, bodyOf: (req) => object(req) });
  appMontreRoutes(router, { montre: options.montre, now, log, bodyOf: (req) => object(req), bytesOf: bytes });

  // The map: igor-geo, at the level of the device's role.
  router.use("/geo", (req: Signed, res: Response) => {
    const role = req.role!;
    if (!options.geo || !options.geo.enabled) {
      res.status(503).json({ error: "carte indisponible" });
      return;
    }
    if (role.geo === "none") {
      log(`[app] ${req.device!.id} (${role.name}): REFUSED the map`);
      res.status(403).json({ error: "accès à la carte refusé pour ce rôle" });
      return;
    }
    // The owner only for a personal device (the phone, `phone: "tout"`, or the administrator PC): the person's saved places
    // are the same on the site and on it. A wall or a head unit, even at level « tout » and confirmed
    // by an administrator, keeps its own (`device:<id>`): it is not that person.
    const personal = appareilPersonnel(role) ? req.device!.owner : undefined;
    forwardTo(options.geo, req, res, "/site/app/geo/", role.geo, `device:${req.device!.id}|${role.name}`, personal);
  });

  // La page Maison, modifiée depuis le téléphone du propriétaire d'Igor (site/disposition-routes.ts).
  dispositionRoutes(router, {
    roles: options.roles, editor: options.editor, pieces: options.piecesMaison, vus: options.appareilsVus ?? new AppareilsVus(),
    protegees: options.protectedEntities,
    permis: (req) => {
      const { role, device } = req as Signed;
      return role?.admin && appareilPersonnel(role) && estProprietaireDIgor(device?.owner, options.proprietaire?.()) ? role : undefined;
    },
    lisible: async (role) => (await reachOf(role)).mayRead,
    corps: (req) => object(req), qui: (req) => `${(req as Signed).device!.id} (${(req as Signed).role!.name})`, log,
  });

  editorRoutes(router, {
    editor: options.editor,
    mayEdit: (req, name) => !!(req as Signed).role?.admin && (req as Signed).role!.edit.includes(name),
    bodyOf: (req) => object(req),
    who: (req) => `${(req as Signed).device!.id} (${(req as Signed).role!.name})`,
    siteHeader: false,
    log,
  });

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not found" });
  });
  // A body too large, or anything unexpected: never a stack, never the body.
  router.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    // La dictée en direct a ses mots fermés (contrat de l'application) : « trop » pour un morceau trop gros.
    const mot413 = req.path.startsWith("/igor/stt/direct/") ? "trop" : "too large";
    res.status(status).json({ error: status === 413 ? mot413 : "bad request" });
  });
  return router;
}

/** La réponse de /igor/ask en flux : des lignes JSON, sans tampon intermédiaire (0.96.0). */
function ouvrirFlux(res: Response, phraseMax?: number, oreille = false): void {
  res.status(200);
  // L'oreille de la maison : peut-on couper la parole à Igor (réglage couper_parole, lu à chaud) ? Elle s'y tient
  // pour la réponse qui suit.
  if (oreille) res.setHeader("X-Igor-Couper-Parole", process.env.IGOR_COUPER_PAROLE === "true" ? "1" : "0");
  // Un tour avec des pièces : la voix n'en dit que les premiers caractères (VOIX_MAX).
  if (phraseMax) res.setHeader("X-Igor-Phrase-Max", String(phraseMax));
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
}
