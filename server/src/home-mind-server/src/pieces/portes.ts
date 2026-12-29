/**
 * La `DemandePieces` d'un tour, selon la porte qui l'a reçu (l'en-tête `X-Igor-Pieces` lu, les droits de
 * l'écran) : la personne du site (fil, `/site/api/igor/ask`), un appareil signé (`/site/app/igor/ask`). Le mur
 * construit la sienne dans site/mur-branchement.ts. Sans type annoncé : undefined (aucun outil de pièce).
 */
import type { Device } from "../site/devices.js";
import { canCall, canRead, type Role } from "../site/roles.js";
import type { DeviceReach } from "../llm/device-turn.js";
import type { SceneCard } from "../site/scene.js";
import { lireTypesAnnonces, type Ecran } from "./schema.js";
import type { DemandePieces } from "./demande.js";

/** Ce qu'aucun bouton ne lance (router.ts NEVER). */
const JAMAIS = /^(hassio\.|homeassistant\.(stop|restart|reload_all|reload_core_config|set_location)$|shell_command\.|python_script\.|pyscript\.|recorder\.|backup\.|system_log\.|logger\.|persistent_notification\.dismiss_all$|nives\.dns_rule$)/;

export function demandeDuSite(o: { entete: unknown; personne: string; role: Role; proprietaire?: string; cartes?: readonly SceneCard[]; resumeEcran?: string }): DemandePieces | undefined {
  const types = lireTypesAnnonces(o.entete);
  if (!types.length || o.role.device) return undefined;
  const role = o.role;
  return {
    ecran: "fil",
    types,
    acteur: { porte: "site", personne: o.personne, role: role.name },
    droits: { peutAppeler: (s, ids) => !JAMAIS.test(s) && canCall(role, s, [...ids]), son: role.son === true || (!!o.proprietaire && o.personne === o.proprietaire) },
    lisible: (id) => canRead(role, id),
    geo: role.geo,
    ...(o.cartes ? { cartes: o.cartes } : {}),
    ...(o.resumeEcran ? { resumeEcran: o.resumeEcran.slice(0, 1200) } : {}),
  };
}

export function demandeDeLAppareil(o: { entete: unknown; device: Device; role: Role; reach: DeviceReach; cartes?: readonly SceneCard[] }): DemandePieces | undefined {
  const types = lireTypesAnnonces(o.entete);
  if (!types.length || !o.device.owner) return undefined;
  const ecran: Ecran = o.role.views ? "tablette" : "telephone";
  const reach = o.reach;
  return {
    ecran,
    types,
    acteur: { porte: "app", personne: o.device.owner, role: o.role.name, appareil: o.device.id },
    droits: { peutAppeler: (s, ids) => reach.mayCall(s, ids), son: o.role.son === true },
    lisible: (id) => reach.mayRead(id),
    geo: o.role.geo,
    ...(o.cartes ? { cartes: o.cartes } : {}),
  };
}
