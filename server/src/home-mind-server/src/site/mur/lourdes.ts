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
 */

/** Les domaines toujours lourds. */
const DOMAINES = new Set(["lock", "alarm_control_panel"]);
/** Les services qui arrêtent, redémarrent, coupent ou retirent. */
const ARRET = /(^|_)(restart|reboot|redemarr|shutdown|stop|halt|power_?off|arret|turn_off|disable|desactiv|delete|remove|supprim)/;
/** Des machines et ce qui les relie. */
const MACHINE = /(^|_)(vm|lxc|qemu|kvm|proxmox|pve|opnsense|pfsense|firewall|pare_?feu|docker|container|conteneur|portainer|serveur|server|nas|truenas|hyperviseur|homelab|routeur|router)(_|$)|vm_?\d+/;
const RESEAU = /(^|_)(interface|passerelle|gateway|wan|lan|vlan|wireguard|vpn|uplink)(_|$)/;
const REGLE = /(^|_)(regle|rule|filter|filtre|nat|alias)(_|$)/;
/** Un bouton qui redémarre ou arrête porte ce mot dans son nom (button.vm_101_reboot). */
const BOUTON_ARRET = /(restart|reboot|redemarr|shutdown|stop|halt|power_?off|arret|arreter)/;
const PORTAIL = /(^|_)(portail|gate|garage|porte_de_garage|garage_door)(_|$)|portail|garage/;

export interface CibleLourde {
  /** `domain.service`, en minuscules. */
  service: string;
  entites: readonly string[];
  /** Le nom donné dans Home Assistant (friendly_name), s'il est connu. */
  nom?: (id: string) => string | undefined;
}

function verbe(service: string): string {
  const s = service.slice(service.indexOf(".") + 1);
  if (/restart|reboot|redemarr/.test(s)) return "Redémarrer";
  if (/delete|remove|supprim/.test(s)) return "Supprimer";
  if (/disable|desactiv/.test(s)) return "Désactiver";
  if (/shutdown|halt|power_?off|arret|stop/.test(s)) return "Arrêter";
  if (s === "turn_off") return "Couper";
  if (s === "unlock" || s === "open") return "Ouvrir";
  if (s === "lock") return "Verrouiller";
  if (s.startsWith("alarm_disarm")) return "Désarmer";
  if (s.startsWith("alarm_arm")) return "Armer";
  if (/open_cover|toggle/.test(s)) return "Ouvrir ou fermer";
  if (/close_cover/.test(s)) return "Fermer";
  if (s === "press") return "Appuyer sur";
  return "Faire";
}

/** La question de confirmation pour cette action, ou undefined (elle agit au premier toucher). */
export function questionLourde(c: CibleLourde): string | undefined {
  const service = c.service.trim().toLowerCase();
  const domaine = service.slice(0, service.indexOf("."));
  const nom = service.slice(service.indexOf(".") + 1);
  const ids = c.entites.map((e) => e.trim().toLowerCase());
  const objets = ids.map((e) => e.slice(e.indexOf(".") + 1));
  let lourd = false;
  if (DOMAINES.has(domaine) || ids.some((e) => DOMAINES.has(e.slice(0, e.indexOf("."))))) lourd = true;
  // Portail et garage : toute commande de la couverture ou de l'interrupteur qui les mène.
  else if ((domaine === "cover" || domaine === "switch" || domaine === "button") && objets.some((o) => PORTAIL.test(o))) lourd = true;
  // Un bouton qui redémarre ou arrête une machine (ou dont le nom le dit).
  else if (domaine === "button" && objets.some((o) => BOUTON_ARRET.test(o))) lourd = true;
  // Arrêter, couper, désactiver ou supprimer une machine, une interface, une passerelle ou une règle.
  else if (ARRET.test(nom) && objets.some((o) => MACHINE.test(o) || RESEAU.test(o) || REGLE.test(o))) lourd = true;
  // Un service d'une intégration de machines (proxmoxve, opnsense, docker…) qui arrête ou retire.
  else if (/proxmox|opnsense|pfsense|docker|portainer|truenas|unraid/.test(domaine) && ARRET.test(nom)) lourd = true;
  if (!lourd) return undefined;
  const qui = ids.map((id) => c.nom?.(id) ?? id).slice(0, 3).map((n) => `« ${n} »`).join(", ");
  return `${verbe(service)} ${qui || "cela"} ?`;
}
