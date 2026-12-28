/**
 * Les intégrations de Home Assistant dont le Homelab et la page Machines lisent le registre.
 * Celle de Proxmox existe sous deux noms : `proxmoxve`, et `proxmoxve_custom` (la version de HACS).
 */
export const PLATEFORMES_PROXMOX = ["proxmoxve", "proxmoxve_custom"] as const;
/** Jamais d'autre entité que celles d'une carte du Homelab. */
export const PLATEFORMES_HOMELAB = [...PLATEFORMES_PROXMOX, "portainer"] as const;
