/**
 * Ce que Proxmox et Portainer disent de chaque élément, au-delà du modèle : adresse, système, mémoire totale, heure de
 * démarrage ; les serveurs ; le stockage. Pur. Les clés sont celles des intégrations `proxmoxve` et `portainer` de
 * Home Assistant, et de `proxmoxve_custom` (HACS). Une valeur que personne ne donne est absente.
 *
 * Unités de toute la page : octets, pourcentages de 0 à 100, Mbit/s, et des instants ou des durées en millisecondes.
 */
import { isIP } from "node:net";
import { nomNet } from "../app-bureau-maison.js";
import { empreinteId, type ElementModele, type EntiteHa, type Modele } from "../mur/machines-modele.js";
import { PLATEFORMES_HOMELAB, PLATEFORMES_PROXMOX } from "../mur/plateformes.js";
import { chiffre, lisible, octets, quand, trouver, type Droits } from "./commandes.js";
import type { Proxmox } from "./proxmox.js";

export type Lecteur = Pick<Droits, "s" | "reach">;
const PVE = new Set<string>(PLATEFORMES_PROXMOX), MACHINES = new Set<string>(PLATEFORMES_HOMELAB);
type Regle = readonly [readonly string[], RegExp];
export const CPU: Regle = [["node_cpu", "vm_cpu", "container_cpu", "cpu_used", "cpu_usage_total"], /^sensor\..*_(cpu_used|cpu_utilise|cpu_usage_total|utilisation_totale_du_processeur)(_\d+)?$/];
export const RECU: Regle = [["vm_netin", "container_netin", "network_in"], /^sensor\..*_(network_in|network_input|reseau_descendant)(_\d+)?$/];
export const ENVOYE: Regle = [["vm_netout", "container_netout", "network_out"], /^sensor\..*_(network_out|network_output|reseau_montant)(_\d+)?$/];
const TOTALE: Regle = [["node_max_memory", "vm_max_memory", "container_max_memory", "memory_total"], /^sensor\..*_(max_memory_usage|memory_total|memoire_totale)(_\d+)?$/];
const LIBRE: Regle = [["memory_free"], /^sensor\..*_(memory_free|memoire_libre)(_\d+)?$/], UTILISEE: Regle = [["node_memory", "vm_memory", "container_memory", "memory_used"], /^sensor\..*_(memory_used|memoire_utilisee)(_\d+)?$/];
const DEMARRE: Regle = [["uptime"], /^sensor\..*_(last_boot|dernier_demarrage|uptime)(_\d+)?$/];
const ADRESSE: Regle = [["ip_address"], /^sensor\..*_(ip_address|adresse_ip)(_\d+)?$/], VERSION: Regle = [["version"], /^sensor\..*_version$/];
const DISQUE: Regle = [["disk_used_perc"], /^sensor\..*_(disk_used_percentage|disque_utilise_en_pourcentage)(_\d+)?$/];

/** Les entités de chaque élément : Proxmox et Portainer séparément. */
export interface Entites { pve: EntiteHa[]; docker: EntiteHa[] }
export function entitesParElement(d: Lecteur, elementDe: (id: string) => ElementModele | undefined): Map<string, Entites> {
  const m = new Map<string, Entites>();
  for (const e of d.s.registres?.entites ?? []) {
    const el = MACHINES.has(e.plateforme) ? elementDe(empreinteId("h", `ha:${e.appareil}`)) : undefined;
    if (!el) continue;
    const x = m.get(el.id) ?? { pve: [], docker: [] };
    x[PVE.has(e.plateforme) ? "pve" : "docker"].push(e);
    m.set(el.id, x);
  }
  return m;
}
const lu = (d: Lecteur, l: readonly EntiteHa[], r: Regle) => lisible(d, trouver(l, r[0], r[1])?.id);
const pour100 = (x: number | undefined): number | undefined => (x === undefined ? undefined : Math.round(x * 10) / 10);
const enMarche = (e: ElementModele): boolean => e.etat === "on" || e.etat === "alerte";

function memoireTotale(d: Lecteur, l: readonly EntiteHa[]): number | undefined {
  const dite = octets(lu(d, l, TOTALE));
  if (dite) return dite;
  // Libre et utilisée donnent la totale exactement.
  const libre = octets(lu(d, l, LIBRE)), utilisee = octets(lu(d, l, UTILISEE));
  return libre !== undefined && utilisee !== undefined && libre + utilisee > 0 ? libre + utilisee : undefined;
}
function demarrage(d: Lecteur, l: readonly EntiteHa[]): number | undefined {
  // L'intégration officielle laisse Home Assistant nommer ce capteur : c'est sa classe qui le dit.
  const officiel = l.find((e) => PVE.has(e.plateforme) && lisible(d, e.id)?.attributes?.device_class === "uptime");
  return quand(officiel ? lisible(d, officiel.id) : lu(d, l, DEMARRE));
}

export interface Mesures { adresse?: string; systeme?: string; memoireTotale?: number; depuis?: number }
export function mesuresDe(d: Lecteur, e: ElementModele, x: Entites | undefined): Mesures {
  if (!x) return {};
  const ip = e.adresse ? undefined : nomNet(lu(d, x.pve, ADRESSE)?.state, 45), estNoeud = noeud(x);
  const dit = (cle: string): string => nomNet(lisible(d, x.docker.find((y) => y.cle === cle)?.id)?.state, 40);
  const version = estNoeud ? nomNet(lu(d, x.pve, VERSION)?.state, 20) : "", os = [dit("operating_system"), dit("operating_system_version")].filter(Boolean).join(" ");
  const systeme = version ? `Proxmox VE ${version}` : os ? os.charAt(0).toUpperCase() + os.slice(1) : undefined;
  const limite = octets(lisible(d, x.docker.find((y) => y.cle === (e.type === "ct" ? "memory_limit" : "memory_total"))?.id));
  const total = memoireTotale(d, x.pve) ?? (limite || undefined);
  const depuis = enMarche(e) ? demarrage(d, x.pve) ?? quand(lisible(d, x.docker.find((y) => y.cle === "container_started_at")?.id)) : undefined;
  return { ...(ip && isIP(ip) ? { adresse: ip } : {}), ...(systeme ? { systeme } : {}), ...(total !== undefined ? { memoireTotale: total } : {}), ...(depuis !== undefined ? { depuis } : {}) };
}

/** Ce qui n'existe que sur un serveur Proxmox. */
const noeud = (x: Entites): boolean => x.pve.some((e) => e.cle?.startsWith("node_") || e.cle === "io_wait" || /^sensor\.node_/.test(e.id));
export interface Serveur { id: string; nom: string; cpu?: number; memoire?: number; memoireTotale?: number; disque?: number; depuis?: number }
export function serveursDe(d: Lecteur, m: Modele, par: ReadonlyMap<string, Entites>): Serveur[] {
  return m.elements.flatMap((e) => {
    const x = par.get(e.id);
    if ((e.origine?.type ?? e.type) !== "hote" || !x?.pve.length) return [];
    const { memoireTotale: total, depuis } = mesuresDe(d, e, x), marche = enMarche(e);
    const part = chiffre(lu(d, x.pve, DISQUE)), utilise = octets(lisible(d, x.pve.find((y) => y.cle === "node_disk")?.id)), max = octets(lisible(d, x.pve.find((y) => y.cle === "node_max_disk")?.id));
    const disque = pour100(part ?? (utilise !== undefined && max ? (utilise / max) * 100 : undefined)), cpu = pour100(e.cpu), memoire = pour100(e.memoire);
    return [{ id: e.id, nom: e.nom, ...(cpu !== undefined ? { cpu } : {}), ...(memoire !== undefined ? { memoire } : {}), ...(total !== undefined ? { memoireTotale: total } : {}), ...(marche && disque !== undefined && disque <= 100 ? { disque } : {}), ...(depuis !== undefined ? { depuis } : {}) }];
  });
}

/**
 * Le stockage de tous les serveurs. Home Assistant donne la place prise par chaque stockage, pas ce qu'il contient :
 * une part par stockage, `genre: "autre"` et son nom, plutôt qu'un partage inventé entre machines et sauvegardes.
 */
export interface Stockage { utilise: number; total: number; parts: { genre: "machines" | "sauvegardes" | "iso" | "autre"; octets: number; nom: string }[] }
export function stockageDe(proxmox: readonly Proxmox[]): Stockage | null {
  const partages = new Set<string>(), r: Stockage = { utilise: 0, total: 0, parts: [] };
  for (const x of proxmox.flatMap((p) => p.stockages)) {
    // Un stockage partagé est vu par chaque serveur : il ne compte qu'une fois.
    if (x.partage) { if (partages.has(x.nom)) continue; partages.add(x.nom); }
    r.utilise += x.utilise; r.total += x.total; r.parts.push({ genre: "autre", octets: x.utilise, nom: x.nom });
  }
  r.parts.sort((a, b) => b.octets - a.octets);
  return r.parts.length ? r : null;
}
