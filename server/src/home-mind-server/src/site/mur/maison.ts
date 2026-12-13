/**
 * L'écran « Maison » du mur (croquis 126, conception de la toile §4) : les pièces de Home Assistant, un onglet
 * par type (Lumières, Volets, Télé et son, Sécurité, Autres) et l'onglet « Réseau et home lab ».
 *
 * Deux lectures, pour ne pas fabriquer des centaines de jetons à chaque coup d'œil :
 * - `vueMaison` : les pièces et, par pièce, les appareils avec leur état (aucun jeton) ;
 * - `detailPiece` : UNE pièce (ou « reseau ») avec les jetons ⚡ de ses appareils et de ses groupes.
 *
 * Clé présente, tout est commandable (alarme, serrures, portail, garage compris) dans les bornes du rôle
 * effectif : un jeton n'est fabriqué que si l'action est permise (jetons-mur.ts), et le toucher passe par
 * `/pieces/agir`, qui revérifie tout et pose la question des actions lourdes (lourdes.ts).
 * Rien ici ne lit une adresse ou un nom de la maison : tout vient de Home Assistant.
 */
import type { EtatHa } from "../../pieces/resolveurs.js";
import type { FabriqueJetons } from "./jetons-mur.js";

export type Onglet = "lumieres" | "volets" | "tele" | "securite" | "autres" | "reseau";

export interface PieceHa {
  nom: string;
  entites: readonly string[];
}

export interface AppareilVu {
  entite: string;
  nom: string;
  domaine: string;
  etat: string;
  onglet: Onglet;
  /** 0..100 : la luminosité d'une lumière, la position d'un volet, le volume d'un lecteur. */
  niveau?: number;
  /** L'unité d'un capteur (onglet réseau). */
  unite?: string;
}

export interface PieceVue {
  id: string;
  nom: string;
  appareils: AppareilVu[];
}

export interface VueMaison {
  pieces: PieceVue[];
  /** Les entités « Réseau et home lab » (en lecture). */
  reseau: AppareilVu[];
}

/** Les domaines qu'on commande depuis le mur. */
const COMMANDABLES = new Set(["light", "switch", "fan", "cover", "media_player", "lock", "alarm_control_panel", "scene", "script", "button", "input_button", "input_boolean", "climate", "vacuum"]);
/** Les entités du réseau et du home lab : des motifs génériques sur l'identifiant, jamais un nom de la maison. */
export const MOTIF_RESEAU = /(^|[._])(opnsense|pfsense|proxmox|pve|qemu|lxc|vm_?\d*|docker|portainer|truenas|nas|wan|lan|vlan|gateway|passerelle|routeur|router|unifi|homelab|serveur|server|hyperviseur|firewall|wireguard|vpn|uptime|speedtest)([._]|\d|$)/;
export const MAX_APPAREILS = 160;
export const MAX_RESEAU = 60;
export const MAX_PIECES = 40;

const domaine = (id: string): string => id.slice(0, id.indexOf("."));

function nomDe(e: EtatHa): string {
  const n = e.attributes?.friendly_name;
  return (typeof n === "string" && n.trim() ? n.trim() : e.entity_id.slice(e.entity_id.indexOf(".") + 1).replace(/_/g, " ")).slice(0, 60);
}

function ongletDe(e: EtatHa): Onglet {
  const d = domaine(e.entity_id);
  const classe = typeof e.attributes?.device_class === "string" ? e.attributes.device_class : "";
  if (d === "light") return "lumieres";
  if (d === "cover") return /gate|garage|door/.test(classe) || /portail|garage/.test(e.entity_id) ? "securite" : "volets";
  if (d === "media_player") return "tele";
  if (d === "lock" || d === "alarm_control_panel") return "securite";
  return "autres";
}

function niveauDe(e: EtatHa): number | undefined {
  const a = e.attributes ?? {};
  const d = domaine(e.entity_id);
  let v: unknown;
  if (d === "light" && typeof a.brightness === "number") v = Math.round((a.brightness / 255) * 100);
  else if (d === "cover") v = a.current_position;
  else if (d === "media_player" && typeof a.volume_level === "number") v = Math.round(a.volume_level * 100);
  return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : undefined;
}

function vu(e: EtatHa, onglet?: Onglet): AppareilVu {
  const n = niveauDe(e);
  const u = e.attributes?.unit_of_measurement;
  return {
    entite: e.entity_id, nom: nomDe(e), domaine: domaine(e.entity_id), etat: String(e.state).slice(0, 40), onglet: onglet ?? ongletDe(e),
    ...(n !== undefined ? { niveau: n } : {}),
    ...(typeof u === "string" && u.length <= 8 ? { unite: u } : {}),
  };
}

/** L'identifiant d'une pièce dans l'URL : ses lettres simples (stable tant que le nom l'est). */
export function idPiece(nom: string): string {
  const s = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return s || "piece";
}

export function estReseau(id: string): boolean {
  return MOTIF_RESEAU.test(id.toLowerCase());
}

/** Les pièces de Home Assistant avec leurs appareils commandables et lisibles ; repli « Toute la maison ». */
export function vueMaison(etats: readonly EtatHa[], pieces: readonly PieceHa[], lisible: (id: string) => boolean): VueMaison {
  const parId = new Map(etats.map((e) => [e.entity_id, e]));
  const garde = (id: string): EtatHa | undefined => {
    const e = parId.get(id);
    return e && COMMANDABLES.has(domaine(id)) && !estReseau(id) && lisible(id) ? e : undefined;
  };
  const vues: PieceVue[] = [];
  const vus = new Set<string>();
  let total = 0;
  const ids = new Set<string>();
  for (const p of pieces.slice(0, MAX_PIECES)) {
    const appareils: AppareilVu[] = [];
    for (const id of p.entites) {
      if (total >= MAX_APPAREILS || vus.has(id)) continue;
      const e = garde(id);
      if (!e) continue;
      vus.add(id); total++;
      appareils.push(vu(e));
    }
    if (!appareils.length) continue;
    let id = idPiece(p.nom);
    while (ids.has(id)) id += "-2";
    ids.add(id);
    vues.push({ id, nom: p.nom.slice(0, 40), appareils });
  }
  // Ce qui n'est rangé dans aucune pièce (ou aucune pièce connue) : « Toute la maison » / « Ailleurs ».
  const reste: AppareilVu[] = [];
  for (const e of etats) {
    if (total >= MAX_APPAREILS) break;
    if (vus.has(e.entity_id) || !garde(e.entity_id)) continue;
    if (e.entity_id.startsWith("binary_sensor.igor_cle")) continue;
    vus.add(e.entity_id); total++;
    reste.push(vu(e));
  }
  if (reste.length) vues.push({ id: vues.length ? "ailleurs" : "maison", nom: vues.length ? "Ailleurs" : "Toute la maison", appareils: reste });
  const reseau = etats.filter((e) => estReseau(e.entity_id) && lisible(e.entity_id)).slice(0, MAX_RESEAU).map((e) => vu(e, "reseau"));
  return { pieces: vues, reseau };
}

export interface Commandes {
  [nom: string]: string;
}

/** Les jetons d'un appareil, selon son domaine et son état. */
export function jetonsAppareil(a: AppareilVu, f: FabriqueJetons): Commandes {
  const j: Commandes = {};
  const pose = (nom: string, libelle: string, service: string, data?: Record<string, unknown>): void => {
    const t = f.service(`${libelle} ${a.nom}`, service, [a.entite], { repetable: true, ...(data ? { data } : {}) });
    if (t) j[nom] = t;
  };
  switch (a.domaine) {
    case "light":
      pose("basculer", "Basculer", "light.toggle");
      for (const n of [30, 60, 100]) pose(`n${n}`, `${n} %`, "light.turn_on", { brightness_pct: n });
      break;
    case "switch": case "fan": case "input_boolean":
      pose("basculer", "Basculer", `${a.domaine}.toggle`);
      break;
    case "cover":
      pose("ouvrir", "Ouvrir", "cover.open_cover");
      pose("fermer", "Fermer", "cover.close_cover");
      pose("stop", "Arrêter", "cover.stop_cover");
      break;
    case "media_player":
      pose("basculer", a.etat === "off" ? "Allumer" : "Éteindre", a.etat === "off" ? "media_player.turn_on" : "media_player.turn_off");
      pose("lecture", "Lecture ou pause", "media_player.media_play_pause");
      pose("plus", "Plus fort", "media_player.volume_up");
      pose("moins", "Moins fort", "media_player.volume_down");
      break;
    case "lock":
      pose("verrouiller", "Verrouiller", "lock.lock");
      pose("deverrouiller", "Déverrouiller", "lock.unlock");
      break;
    case "alarm_control_panel":
      pose("armer", "Armer", "alarm_control_panel.alarm_arm_away");
      pose("desarmer", "Désarmer", "alarm_control_panel.alarm_disarm");
      break;
    case "scene":
      pose("activer", "Activer", "scene.turn_on");
      break;
    case "script":
      pose("activer", "Lancer", "script.turn_on");
      break;
    case "button": case "input_button":
      pose("appuyer", "Appuyer sur", `${a.domaine}.press`);
      break;
    case "vacuum":
      pose("basculer", "Lancer ou arrêter", "vacuum.start_pause");
      break;
    default:
      break;
  }
  return j;
}

export interface DetailPiece {
  id: string;
  nom: string;
  appareils: (AppareilVu & { jetons: Commandes })[];
  /** Les gestes de groupe de la pièce : toutes ses lumières, tous ses volets. */
  groupes: Commandes;
}

/** Une pièce (ou « reseau ») avec ses jetons ; undefined si l'identifiant n'est pas connu. */
export function detailPiece(v: VueMaison, id: string, f: FabriqueJetons): DetailPiece | undefined {
  const p = id === "reseau" ? { id: "reseau", nom: "Réseau et home lab", appareils: v.reseau } : v.pieces.find((x) => x.id === id);
  if (!p) return undefined;
  const appareils = p.appareils.map((a) => ({ ...a, jetons: jetonsAppareil(a, f) }));
  const groupes: Commandes = {};
  const lumieres = p.appareils.filter((a) => a.domaine === "light").map((a) => a.entite).slice(0, 20);
  const volets = p.appareils.filter((a) => a.domaine === "cover" && a.onglet === "volets").map((a) => a.entite).slice(0, 20);
  const g = (nom: string, libelle: string, service: string, ids: string[], data?: Record<string, unknown>): void => {
    if (!ids.length) return;
    const t = f.service(libelle, service, ids, { repetable: true, ...(data ? { data } : {}) });
    if (t) groupes[nom] = t;
  };
  g("lumieresEteindre", `Éteindre les lumières · ${p.nom}`, "light.turn_off", lumieres);
  g("lumieresTrente", `Lumières à 30 % · ${p.nom}`, "light.turn_on", lumieres, { brightness_pct: 30 });
  g("lumieresAllumer", `Allumer les lumières · ${p.nom}`, "light.turn_on", lumieres);
  g("voletsOuvrir", `Ouvrir les volets · ${p.nom}`, "cover.open_cover", volets);
  g("voletsFermer", `Fermer les volets · ${p.nom}`, "cover.close_cover", volets);
  return { id: p.id, nom: p.nom, appareils, groupes };
}

/** Les lumières allumées et lisibles (pour « Tout éteindre » de l'accueil), 20 au plus. */
export function lumieresAllumees(etats: readonly EtatHa[], lisible: (id: string) => boolean): EtatHa[] {
  return etats.filter((e) => domaine(e.entity_id) === "light" && e.state === "on" && lisible(e.entity_id)).slice(0, 20);
}

export { nomDe };
