/**
 * Ce que le site a déjà en main quand il s'assemble (index.ts), donné tel quel aux
 * fabriques des lots du morceau 7 : `voitureDeps` (site/app-voiture.ts), `majDeps`
 * (site/app-maj.ts) et `lieuDeps` (llm/phrase-lieu.ts). Chaque lot y prend ce qu'il
 * lui faut et prépare le reste lui-même (ses fichiers, ses variables de `env`), de
 * sorte qu'index.ts et les routeurs n'ont pas à changer quand un lot s'écrit.
 *
 * Rien ici n'est un secret en clair : un lot qui a besoin d'une variable la lit dans
 * `env`, ne la journalise jamais et ne la rend dans aucune réponse.
 */
import type { Role } from "./roles.js";
import type { HaGate } from "./router.js";
import type { HaAsk } from "./ha-ws.js";
import type { HaEvents } from "./ha-events.js";
import type { DeviceMessages } from "./device-messages.js";
import type { DeviceRegistry } from "./devices.js";
import type { GeoRelay } from "./geo-relay.js";
import type { IMemoryStore } from "../memory/interface.js";
import type { OneShot } from "../llm/one-shot.js";
import type { PhraseQuota } from "../llm/phrase.js";

export interface SiteContexte {
  /** Les variables d'environnement (process.env) : chaque lot lit les siennes. */
  env: Record<string, string | undefined>;
  /** L'adresse de Home Assistant, vue du serveur (pour le relais du webhook de la voiture). */
  haUrl: string;
  roles: readonly Role[];
  /** La passerelle vers Home Assistant : états et services. */
  ha: HaGate;
  /** Le WebSocket de Home Assistant (les notes de version). */
  ask?: HaAsk;
  /** Les changements d'état en direct. */
  events?: HaEvents;
  /** Notifications et ordres aux appareils ; absent sans appareils appairés. */
  messages?: DeviceMessages;
  devices?: DeviceRegistry;
  /** igor-geo (départs, carburant, trajet en cours). */
  geo?: GeoRelay;
  /** La mémoire d'Igor (les goûts, pour le lieu touché). */
  memory?: IMemoryStore;
  /** Un appel au modèle sans outil, nommé pour le journal ; undefined sans modèle. */
  oneShot: (label: string) => OneShot | undefined;
  /** Le quota de la phrase d'Igor, partagé par les portes. */
  phraseQuota: PhraseQuota;
  /** Le dossier des données du site (à côté de devices.json) ; absent sans stockage sur disque. */
  dataDir?: string;
  /** Le fuseau de la maison. */
  timeZone?: () => Promise<string>;
  log: (line: string) => void;
}
