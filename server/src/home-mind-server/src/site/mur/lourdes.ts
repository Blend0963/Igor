/**
 * Les actions lourdes (conception de la toile, § 8) : celles qui demandent un toucher de confirmation
 * avant d'agir, quel que soit l'écran (mur clé présente, site, téléphone). Tout le reste agit au premier toucher.
 *
 *  - redémarrer ou arrêter une VM, un conteneur, le pare-feu ou l'hyperviseur ;
 *  - couper une interface ou une passerelle ;
 *  - supprimer ou désactiver une règle ;
 *  - les serrures, l'alarme, le portail et la porte du garage.
 *
 * La règle lit le domaine, le service et l'identifiant des entités (des motifs génériques, aucun nom de la
 * maison) ; elle rend la question à poser (« Redémarrer « X » ? »), ou undefined.
 *
 * Les motifs des identifiants (portail, garage, machine, réseau, règle, bouton d'arrêt) valent quel que soit le
 * domaine du service (`homeassistant.turn_off switch.vm_x` est lourd comme `switch.turn_off`). Sont lourds aussi :
 * les scripts (y compris le service nu `script.<nom>`), les scènes, le déclenchement ou la (dés)activation d'une
 * automatisation, `nives.disarm` et `nives.unlock_screen`, tout `opnsense.*` sauf ses lectures, et toute entité
 * de DEVICE_PROTECTED_ENTITIES, et tout groupe (group.* : il peut mener n'importe quoi) (relecture de sécurité de
 * la 0.88). Arrêter comprend aussi remettre à zéro, suspendre, hiberner et mettre en pause une machine.
 */
import { protegeesActuelles } from "../../llm/device-turn.js";
import { canonicalService } from "../../llm/service-aliases.js";

/** Les domaines toujours lourds. */
const DOMAINES = new Set(["lock", "alarm_control_panel", "group"]);
/** Les services qui arrêtent, redémarrent, coupent ou retirent. */
const ARRET = /(^|_)(restart|reboot|redemarr|shutdown|stop|halt|power_?off|arret|turn_off|disable|desactiv|delete|remove|supprim|reset|suspend|hibernate|hibern|veille|pause)/;
/** Des machines et ce qui les relie. */
const MACHINE = /(^|_)(vm|lxc|qemu|kvm|proxmox|pve|opnsense|pfsense|firewall|pare_?feu|docker|container|conteneur|portainer|serveur|server|nas|truenas|hyperviseur|homelab|routeur|router)(_|$)|vm_?\d+/;
const RESEAU = /(^|_)(interface|passerelle|gateway|wan|lan|vlan|wireguard|vpn|uplink)(_|$)/;
const REGLE = /(^|_)(regle|rule|filter|filtre|nat|alias)(_|$)/;
/** Un bouton qui redémarre ou arrête porte ce mot dans son nom (button.vm_101_reboot). */
const BOUTON_ARRET = /(restart|reboot|redemarr|shutdown|stop|halt|power_?off|arret|arreter|disable|desactiv|delete|supprim|remove|reset|suspend|hibernate|hibern|pause)/;
/** Les entités qui mènent un portail ou un garage. */
const PORTAIL_DOMAINES = new Set(["cover", "switch", "button", "input_boolean", "input_button", "valve"]);
/** Les services toujours lourds, sans regarder l'entité. */
const SERVICES_LOURDS = /^(scene\.(turn_on|apply|create)|script\.[a-z0-9_]+|automation\.(trigger|turn_on|turn_off|toggle)|nives\.(disarm|unlock_screen|dns_rule))$/;
/** Les lectures d'opnsense (le reste de ce domaine est lourd). */
const LECTURE = /^(get|list|read|show|query|status|fetch)(_|$)/;
const PORTAIL = /(^|_)(portail|gate|garage|porte_de_garage|garage_door)(_|$)|portail|garage/;

export interface CibleLourde {
  /** `domain.service`, en minuscules. */
  service: string;
  entites: readonly string[];
  /** Le nom donné dans Home Assistant (friendly_name), s'il est connu. */
  nom?: (id: string) => string | undefined;
  /** DEVICE_PROTECTED_ENTITIES (par défaut, la liste en vigueur) : toutes lourdes. */
  protegees?: ReadonlySet<string>;
  /**
   * Vrai seulement pour un toucher de la personne sur une tuile du mur (site/mur/service-confirme.ts) :
   * lancer une scène y agit au premier toucher (décision du 13 décembre 2026). Un tour d'Igor, une pièce
   * ou une porte signée ne le passent jamais : pour eux, une scène reste lourde.
   */
  toucher?: boolean;
}

function verbe(service: string): string {
  const s = service.slice(service.indexOf(".") + 1);
  if (/restart|reboot|redemarr/.test(s)) return "Redémarrer";
  if (/delete|remove|supprim/.test(s)) return "Supprimer";
  if (/disable|desactiv/.test(s)) return "Désactiver";
  if (/shutdown|halt|power_?off|arret|stop/.test(s)) return "Arrêter";
  if (/reset/.test(s)) return "Remettre à zéro";
  if (/suspend|hibern|pause/.test(s)) return "Suspendre";
  if (s === "turn_off") return "Couper";
  if (s === "unlock" || s === "open") return "Ouvrir";
  if (s === "lock") return "Verrouiller";
  if (s.startsWith("alarm_disarm")) return "Désarmer";
  if (s.startsWith("alarm_arm")) return "Armer";
  if (/open_cover|toggle/.test(s)) return "Ouvrir ou fermer";
  if (/close_cover/.test(s)) return "Fermer";
  if (s === "press") return "Appuyer sur";
  if (service.startsWith("scene.") || service.startsWith("script.") || s === "trigger") return "Lancer";
  if (s === "turn_on") return "Allumer";
  return "Faire";
}

/** La question de confirmation pour cette action, ou undefined (elle agit au premier toucher). */
export function questionLourde(c: CibleLourde): string | undefined {
  // Le nom tel que Home Assistant le recevra : minuscules et alias (« switch.Off » → switch.turn_off).
  const brut = c.service.trim().toLowerCase();
  const domaine = brut.slice(0, brut.indexOf("."));
  const nom = String(canonicalService(domaine, brut.slice(brut.indexOf(".") + 1)));
  const service = `${domaine}.${nom}`;
  const ids = c.entites.map((e) => e.trim().toLowerCase());
  const objets = ids.map((e) => e.slice(e.indexOf(".") + 1));
  const protegees = c.protegees ?? protegeesActuelles();
  const domaineDe = (e: string) => e.slice(0, e.indexOf("."));
  let lourd = false;
  if (DOMAINES.has(domaine) || ids.some((e) => DOMAINES.has(domaineDe(e)))) lourd = true;
  // DEVICE_PROTECTED_ENTITIES : ce que le propriétaire a désigné (l'alarme quand elle n'est pas un alarm_control_panel…).
  else if (ids.some((e) => protegees.has(e))) lourd = true;
  // Scripts, scènes, automatisations, désarmement et déverrouillage de nives : ils peuvent tout lancer.
  // Sauf une scène lancée par le toucher de la personne sur une tuile du mur (décision du 13 décembre 2026).
  else if (c.toucher === true && service === "scene.turn_on" && ids.length > 0 && ids.every((e) => domaineDe(e) === "scene")) lourd = false;
  else if (SERVICES_LOURDS.test(service) || ids.some((e) => domaineDe(e) === "script" || domaineDe(e) === "scene" || domaineDe(e) === "automation")) lourd = true;
  // opnsense : tout, sauf ses lectures.
  else if (domaine === "opnsense" && !LECTURE.test(nom)) lourd = true;
  // Portail et garage : toute commande d'une entité qui les mène, quel que soit le domaine du service.
  // (Seulement les entités qui commandent : une lampe du garage reste ordinaire.)
  else if (ids.some((e) => PORTAIL_DOMAINES.has(domaineDe(e)) && PORTAIL.test(e.slice(e.indexOf(".") + 1)))) lourd = true;
  // Un bouton dont le nom dit redémarrer, arrêter, désactiver ou supprimer (quel que soit le service qui l'appuie).
  else if (ids.some((e) => domaineDe(e) === "button" && BOUTON_ARRET.test(e.slice(e.indexOf(".") + 1)))) lourd = true;
  // Arrêter, couper, basculer, désactiver ou supprimer une machine, une interface, une passerelle ou une règle.
  else if ((ARRET.test(nom) || nom === "toggle") && objets.some((o) => MACHINE.test(o) || RESEAU.test(o) || REGLE.test(o))) lourd = true;
  // Un service d'une intégration de machines (proxmoxve, opnsense, docker…) qui arrête ou retire.
  else if (/proxmox|opnsense|pfsense|docker|portainer|truenas|unraid/.test(domaine) && ARRET.test(nom)) lourd = true;
  if (!lourd) return undefined;
  const qui = ids.map((id) => c.nom?.(id) ?? id).slice(0, 3).map((n) => `« ${n} »`).join(", ");
  return `${verbe(service)} ${qui || "cela"} ?`;
}
