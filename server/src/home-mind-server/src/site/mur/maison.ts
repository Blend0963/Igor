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
 *
 * « Réseau et home lab » (réparation du 13 décembre 2026, en attendant le croquis de la vraie refonte) : UNE tuile
 * par machine ou conteneur (l'appareil du registre de Home Assistant quand il est connu, sinon le préfixe commun
 * des noms), son état résumé (en marche, arrêté, mise à jour disponible) et le détail dedans ; ni événements, ni
 * horodatages, ni entités de diagnostic, de configuration ou cachées ; des nombres arrondis, l'unité lisible.
 * « Ailleurs » / « Toute la maison » perd de même ses entités techniques ou cachées.
 */
import { isTechnical, isUnspeakable } from "../../train/house-inventory.js";
import type { EtatHa } from "../../pieces/resolveurs.js";
import type { FabriqueJetons } from "./jetons-mur.js";
import { NOM_PAR_DEFAUT, nomPropre, sansAdresse } from "./noms.js";
import { plusQueLaRangee, saitFaire, type Sait } from "./capacites.js";
import { estDateIso, ilYa, type PersoMaison } from "./maison-perso.js";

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
  /** 0..100 : la luminosité d'une lumière, la position d'un volet, le volume d'un lecteur, la vitesse d'un ventilateur, la batterie d'un aspirateur. */
  niveau?: number;
  /** L'unité d'un capteur (onglet réseau). */
  unite?: string;
  /** La valeur d'un capteur écrite pour quelqu'un (« 35 Mo », « 0,4 % »). */
  valeur?: string;
  /** `device_class` de Home Assistant (pour résumer l'état d'une machine). */
  classe?: string;
  /** Le nom de l'appareil du registre de Home Assistant, quand il est connu. */
  appareil?: string;
  /** L'identifiant de cet appareil (jamais rendu au mur : sert à regrouper). */
  appareilId?: string;
  /** Ce que l'appareil sait faire (capacites.ts ; jamais rendu au mur : sert aux jetons). */
  sait?: Sait;
  /** Ce qui joue (un lecteur) : le titre, et l'artiste quand il est connu. */
  joue?: string;
  /** La feuille d'options offre plus que la rangée : `source` (un lecteur qui ne fait que changer de source) ou `reglages`. */
  options?: "source" | "reglages";
  /** Masquée (par défaut ou par la personne) : seulement rendue en mode modification, pour être remise à l'écran. */
  masque?: boolean;
  /** La couleur réelle d'une lampe allumée (#rrggbb) : rgb_color, sinon hs_color, sinon la teinte de son blanc réglable. */
  couleur?: string;
  /** Cette couleur en un mot, pour la ligne d'état : « blanc chaud », « bleu ». */
  teinte?: string;
  /** La source d'un lecteur allumé (« HDMI 1 »). */
  source?: string;
  /** Où en est le morceau d'un lecteur qui joue, en secondes (la position au moment de la réponse). */
  avancement?: { position: number; duree: number };
  /** Montrer la ligne d'état sous le nom (jamais pour une scène, un script ou un bouton, sauf choix contraire). */
  ligne?: boolean;
  /** Depuis quand, dit en clair (« il y a 2 h »), pour un état qui est une date. */
  depuis?: string;
}

/** Ce que le registre de Home Assistant dit (site/mur/registre.ts) ; absent : on regroupe par préfixe de nom. */
export interface RegistreHa {
  /** Les entités de diagnostic, de configuration, cachées ou désactivées. */
  caches: ReadonlySet<string>;
  /** entité → son appareil. */
  appareils: ReadonlyMap<string, { id: string; nom: string }>;
}

export interface PieceVue {
  id: string;
  nom: string;
  appareils: AppareilVu[];
  /** La température de la pièce (°C), quand un de ses capteurs la donne. */
  temperature?: number;
}

export interface VueMaison {
  pieces: PieceVue[];
  /** Les entités « Réseau et home lab » (en lecture). */
  reseau: AppareilVu[];
}

/** Les domaines qu'on commande depuis le mur. */
export const COMMANDABLES = new Set(["light", "switch", "fan", "cover", "media_player", "lock", "alarm_control_panel", "scene", "script", "button", "input_button", "input_boolean", "climate", "vacuum", "humidifier"]);
/** Ce que l'onglet Maison montre : les appareils de la maison, les scènes et les ambiances (scripts et boutons d'ambiance). Ni capteur, ni bouton technique. */
export const AFFICHES = new Set(["light", "switch", "fan", "cover", "climate", "media_player", "lock", "alarm_control_panel", "vacuum", "humidifier", "scene", "script", "input_button"]);
/** Les groupes par type des entités sans pièce, au nom clair. */
export const GROUPES_TYPE: ReadonlyArray<readonly [string, string, readonly string[]]> = [
  ["scenes", "Scènes", ["scene"]], ["ambiances", "Ambiances", ["script", "input_button"]], ["lumieres", "Lumières", ["light"]],
  ["prises", "Prises", ["switch"]], ["volets", "Volets", ["cover"]], ["media", "Médias", ["media_player"]],
  ["climat", "Climat", ["climate", "fan", "humidifier"]], ["securite", "Sécurité", ["lock", "alarm_control_panel"]], ["aspirateurs", "Aspirateurs", ["vacuum"]],
];
/** Les entités du réseau et du home lab : des motifs génériques sur l'identifiant, jamais un nom de la maison. */
export const MOTIF_RESEAU = /(^|[._])(opnsense|pfsense|proxmox|pve|qemu|lxc|vm_?\d*|docker|portainer|truenas|nas|wan|lan|vlan|gateway|passerelle|routeur|router|unifi|homelab|serveur|server|hyperviseur|firewall|wireguard|vpn|uptime|speedtest)([._]|\d|$)/;
export const MAX_APPAREILS = 160;
/** Entités du réseau lues au plus, puis machines et lignes de détail montrées au plus. */
export const MAX_RESEAU = 400;
export const MAX_MACHINES = 40;
export const MAX_DETAILS = 10;
export const MAX_PIECES = 40;

const domaine = (id: string): string => id.slice(0, id.indexOf("."));

/** Le nom montré : le `friendly_name`, jamais une adresse ni un nom d'hôte (site/mur/noms.ts). */
const nomDe = nomPropre;
/** Le nom tel que Home Assistant le donne (pour juger si l'entité est « dicible », jamais pour l'afficher). */
const nomBrutDe = (e: EtatHa): string => {
  const n = e.attributes?.friendly_name;
  return (typeof n === "string" && n.trim() ? n.trim() : e.entity_id.slice(e.entity_id.indexOf(".") + 1).replace(/_/g, " ")).slice(0, 60);
};

const hex2 = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
const nombres = (v: unknown, n: number): number[] | undefined => (Array.isArray(v) && v.length >= n && v.slice(0, n).every((x) => typeof x === "number" && Number.isFinite(x)) ? (v.slice(0, n) as number[]) : undefined);

/** Kelvins → couleur d'un blanc (approximation courante de Tanner Helland), de 1500 à 9000 K. */
export function kelvinVersHex(k: number): string {
  const t = Math.max(1500, Math.min(9000, k)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
}

/** hs_color (teinte 0-360, saturation 0-100) → #rrggbb à pleine luminosité. */
function hsVersHex(h: number, s: number): string {
  const c = s / 100, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = 1 - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${hex2((r + m) * 255)}${hex2((g + m) * 255)}${hex2((b + m) * 255)}`;
}

/** La couleur d'une lampe allumée, ou undefined (la tuile garde alors son jaune). */
export function couleurLampe(e: EtatHa): string | undefined {
  if (domaine(e.entity_id) !== "light" || e.state !== "on") return undefined;
  const a = e.attributes ?? {};
  const rgb = nombres(a.rgb_color, 3);
  if (rgb && rgb.every((x) => x >= 0 && x <= 255)) return `#${hex2(rgb[0])}${hex2(rgb[1])}${hex2(rgb[2])}`;
  const hs = nombres(a.hs_color, 2);
  if (hs) return hsVersHex(((hs[0] % 360) + 360) % 360, Math.max(0, Math.min(100, hs[1])));
  const k = typeof a.color_temp_kelvin === "number" ? a.color_temp_kelvin : undefined;
  if (k !== undefined && Number.isFinite(k) && (a.color_mode === "color_temp" || a.color_mode === undefined)) return kelvinVersHex(k);
  return undefined;
}

/** La couleur d'une lampe allumée en un mot : un blanc par sa température, une couleur par sa teinte ; undefined sinon. */
export function teinteLampe(e: EtatHa): string | undefined {
  if (domaine(e.entity_id) !== "light" || e.state !== "on") return undefined;
  const a = e.attributes ?? {};
  const k = typeof a.color_temp_kelvin === "number" && Number.isFinite(a.color_temp_kelvin) ? a.color_temp_kelvin : undefined;
  if (k !== undefined && (a.color_mode === "color_temp" || a.color_mode === undefined)) return k < 3500 ? "blanc chaud" : k < 5000 ? "blanc neutre" : "blanc froid";
  const c = couleurLampe(e);
  if (!c) return undefined;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (max === 0) return undefined;
  if (d / max < 0.2) return b > r ? "blanc froid" : r > b ? "blanc chaud" : "blanc";
  const t = (60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360;
  return t < 15 ? "rouge" : t < 42 ? "orange" : t < 68 ? "jaune" : t < 165 ? "vert" : t < 195 ? "turquoise" : t < 255 ? "bleu" : t < 290 ? "violet" : t < 345 ? "rose" : "rouge";
}

/** Où en est le morceau qui joue : seulement quand le lecteur donne sa position ET sa durée. */
function avancementDe(e: EtatHa, maintenant = Date.now()): { position: number; duree: number } | undefined {
  if (domaine(e.entity_id) !== "media_player" || e.state !== "playing") return undefined;
  const a = e.attributes ?? {}, n = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const duree = n(a.media_duration), depart = n(a.media_position);
  if (!duree || duree <= 0 || depart === undefined) return undefined;
  const maj = typeof a.media_position_updated_at === "string" ? Date.parse(a.media_position_updated_at) : NaN;
  const position = depart + (Number.isFinite(maj) ? Math.max(0, (maintenant - maj) / 1000) : 0);
  return { position: Math.round(Math.max(0, Math.min(duree, position))), duree: Math.round(duree) };
}

function ongletDe(e: EtatHa): Onglet {
  const d = domaine(e.entity_id);
  const classe = typeof e.attributes?.device_class === "string" ? e.attributes.device_class : "";
  if (d === "light" || d === "scene") return "lumieres";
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
  else if (d === "fan") v = a.percentage;
  else if (d === "vacuum") v = a.battery_level;
  return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : undefined;
}

const UNITES: Record<string, string> = { B: "o", kB: "ko", KB: "ko", MB: "Mo", GB: "Go", TB: "To", KiB: "Kio", MiB: "Mio", GiB: "Gio", TiB: "Tio", "MB/s": "Mo/s", "kB/s": "ko/s", "GB/s": "Go/s" };

/** Un nombre de capteur écrit pour quelqu'un : arrondi, virgule décimale, unité française. undefined si ce n'est pas un nombre. */
export function valeurLisible(etat: string, unite: string | undefined): string | undefined {
  if (!/^-?\d+(\.\d+)?$/.test(etat.trim())) return undefined;
  const v = Number(etat);
  if (!Number.isFinite(v)) return undefined;
  const a = Math.abs(v);
  const r = a >= 20 ? Math.round(v) : a >= 1 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;
  const [ent, dec] = String(Math.abs(r)).split(".");
  const n = (r < 0 ? "−" : "") + ent.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (dec ? "," + dec : "");
  const u = unite ? UNITES[unite] ?? unite : "";
  return u ? `${n} ${u}` : n;
}

function vu(e: EtatHa, onglet?: Onglet, registre?: RegistreHa): AppareilVu {
  const n = niveauDe(e);
  const u = e.attributes?.unit_of_measurement;
  const unite = typeof u === "string" && u.length <= 8 ? u : undefined;
  const classe = e.attributes?.device_class;
  const valeur = valeurLisible(String(e.state), unite);
  const app = registre?.appareils.get(e.entity_id);
  const d = domaine(e.entity_id);
  const sait = COMMANDABLES.has(d) ? saitFaire(e) : undefined;
  const options = sait ? plusQueLaRangee(d, sait) : undefined;
  const joue = d === "media_player" ? ceQuiJoue(e) : undefined;
  const couleur = couleurLampe(e), teinte = teinteLampe(e), avancement = avancementDe(e);
  const src = d === "media_player" && !["off", "standby", "unavailable", "unknown"].includes(String(e.state)) && typeof e.attributes?.source === "string" ? e.attributes.source.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 40) : "";
  return {
    ...(couleur ? { couleur } : {}),
    ...(teinte ? { teinte } : {}),
    ...(src ? { source: src } : {}),
    ...(avancement ? { avancement } : {}),
    entite: e.entity_id, nom: nomDe(e), domaine: domaine(e.entity_id), etat: String(e.state).slice(0, 40), onglet: onglet ?? ongletDe(e),
    ...(n !== undefined ? { niveau: n } : {}),
    ...(unite ? { unite } : {}),
    ...(valeur ? { valeur } : {}),
    ...(typeof classe === "string" && classe.length <= 24 ? { classe } : {}),
    ...(app ? { appareil: sansAdresse(app.nom) || NOM_PAR_DEFAUT, appareilId: app.id } : {}),
    ...(sait ? { sait } : {}),
    ...(options ? { options } : {}),
    ...(joue ? { joue } : {}),
  };
}

/** « Titre · Artiste » d'un lecteur allumé, 80 caractères, sans caractère de contrôle ; undefined sinon. */
function ceQuiJoue(e: EtatHa): string | undefined {
  if (["off", "standby", "unavailable", "unknown"].includes(String(e.state))) return undefined;
  const t = (v: unknown): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "");
  const titre = t(e.attributes?.media_title) || t(e.attributes?.app_name);
  if (!titre) return undefined;
  const artiste = t(e.attributes?.media_artist);
  return (artiste ? `${titre} · ${artiste}` : titre).slice(0, 80);
}

/** Ce que le mur reçoit d'un appareil : sans l'identifiant du registre ni les capacités brutes. */
export function pourLeMur<T extends AppareilVu>(a: T): Omit<T, "appareilId" | "sait"> {
  const { appareilId, sait, ...reste } = a;
  return reste;
}

const HORODATAGE = /^\d{4}-\d\d-\d\d[T ]\d\d:/;
/** Ce que le registre cache, et ce que personne ne peut dire (un identifiant de machine dans le nom). */
const cachee = (e: EtatHa, registre?: RegistreHa): boolean => !!registre?.caches.has(e.entity_id) || isUnspeakable(e.entity_id, nomBrutDe(e));
/** Une entité du réseau qu'on montre : ni événement, ni horodatage, ni diagnostic ou configuration, ni cachée. */
function montrableReseau(e: EtatHa, registre?: RegistreHa): boolean {
  if (domaine(e.entity_id) === "event" || e.attributes?.device_class === "timestamp" || HORODATAGE.test(String(e.state))) return false;
  return !cachee(e, registre);
}
/** Hors d'une pièce : ni technique (voyant, redémarrage, mise à jour…), ni cachée. */
const technique = (e: EtatHa, registre?: RegistreHa): boolean =>
  cachee(e, registre) || isTechnical({ entity_id: e.entity_id, state: String(e.state), attributes: e.attributes ?? {}, last_changed: "", last_updated: "" });

/** L'identifiant d'une pièce dans l'URL : ses lettres simples (stable tant que le nom l'est). */
export function idPiece(nom: string): string {
  const s = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return s || "piece";
}

export function estReseau(id: string): boolean {
  return MOTIF_RESEAU.test(id.toLowerCase());
}

/** Les pièces de Home Assistant avec leurs appareils commandables et lisibles ; repli « Toute la maison ». */
export interface OptionsVue { perso?: PersoMaison; /** Rendre aussi les tuiles masquées (mode modification). */ modifier?: boolean; maintenant?: number }
const SANS_LIGNE = new Set(["scene", "script", "input_button"]);
/** Les choix appliqués à une tuile : nom, masque (par défaut : ambiances et prises sans pièce), ligne d'état. */
function personnaliser(a: AppareilVu, sansPiece: boolean, o: OptionsVue): AppareilVu {
  const c = o.perso?.[a.entite];
  const parDefaut = a.domaine === "script" || a.domaine === "input_button" || (a.domaine === "switch" && sansPiece);
  const ligne = c?.ligne ?? !SANS_LIGNE.has(a.domaine);
  const brut = a.etat;
  const depuis = estDateIso(brut) ? ilYa(brut, o.maintenant ?? Date.now()) : undefined;
  return {
    ...a, nom: c?.nom ?? a.nom, ligne, masque: c?.masque ?? parDefaut,
    // Jamais une date brute au mur : l'état d'une scène est la date de son dernier lancement.
    ...(estDateIso(brut) ? { etat: "idle", ...(depuis ? { depuis } : {}) } : {}),
  };
}

export function vueMaison(etats: readonly EtatHa[], pieces: readonly PieceHa[], lisible: (id: string) => boolean, registre?: RegistreHa, opt: OptionsVue = {}): VueMaison {
  const parId = new Map(etats.map((e) => [e.entity_id, e]));
  const garde = (id: string): EtatHa | undefined => {
    const e = parId.get(id);
    if (!e || !AFFICHES.has(domaine(id)) || estReseau(id) || !lisible(id)) return undefined;
    // Un script ou un bouton technique (ou caché) n'est pas une ambiance.
    if ((domaine(id) === "script" || domaine(id) === "input_button") && technique(e, registre)) return undefined;
    return e;
  };
  const plafond = opt.modifier ? MAX_APPAREILS + 300 : MAX_APPAREILS;
  const vues: PieceVue[] = [];
  const vus = new Set<string>();
  let total = 0;
  const ids = new Set<string>();
  for (const p of pieces.slice(0, MAX_PIECES)) {
    const appareils: AppareilVu[] = [];
    for (const id of p.entites) {
      if (total >= plafond || vus.has(id)) continue;
      const e = garde(id);
      if (!e) continue;
      const a = personnaliser(vu(e), false, opt);
      if (a.masque && !opt.modifier) continue;
      vus.add(id); total++;
      appareils.push(a);
    }
    if (!appareils.length) continue;
    let id = idPiece(p.nom);
    while (ids.has(id)) id += "-2";
    ids.add(id);
    // La température de la pièce : son premier capteur en °C que le rôle lit (le même choix que les chiffres de l'accueil).
    const t = p.entites.map((i) => parId.get(i)).find((e) => e && lisible(e.entity_id) && e.attributes?.device_class === "temperature" && /°C/.test(String(e.attributes?.unit_of_measurement ?? "")) && /^-?\d+(\.\d+)?$/.test(String(e.state)));
    vues.push({ id, nom: p.nom.slice(0, 40), appareils, ...(t ? { temperature: Math.round(Number(t.state) * 10) / 10 } : {}) });
  }
  // Ce qui n'est rangé dans aucune pièce (ou aucune pièce connue) : « Toute la maison » / « Ailleurs ».
  const reste: AppareilVu[] = [];
  for (const e of etats) {
    if (total >= plafond) break;
    if (vus.has(e.entity_id) || !garde(e.entity_id)) continue;
    if (e.entity_id.startsWith("binary_sensor.igor_cle") || technique(e, registre)) continue;
    const a = personnaliser(vu(e, undefined, registre), true, opt);
    if (a.masque && !opt.modifier) continue;
    vus.add(e.entity_id); total++;
    reste.push(a);
  }
  // Rangés par appareil, puis par nom : ce qui va ensemble se suit.
  reste.sort((a, b) => (a.appareil ?? a.nom).localeCompare(b.appareil ?? b.nom, "fr") || a.nom.localeCompare(b.nom, "fr"));
  // Sans pièce : des groupes par type au nom clair (plus de fourre-tout « Ailleurs »).
  for (const [gid, nom, doms] of GROUPES_TYPE) {
    const appareils = reste.filter((a) => doms.includes(a.domaine));
    if (!appareils.length) continue;
    let id = gid;
    while (ids.has(id)) id += "-2";
    ids.add(id);
    vues.push({ id, nom, appareils });
  }
  const reseau = etats.filter((e) => estReseau(e.entity_id) && lisible(e.entity_id) && montrableReseau(e, registre)).slice(0, MAX_RESEAU).map((e) => vu(e, "reseau", registre));
  return { pieces: vues, reseau };
}

/**
 * Les entités des machines du home lab que ce rôle lit, pour le schéma et la mosaïque : celles du réseau
 * (Proxmox, Portainer, OPNsense…) et les `device_tracker` posés par un routeur (jamais un téléphone : ceux qui
 * ont une position GPS), sans les entités cachées ni de diagnostic.
 */
export function appareilsReseau(etats: readonly EtatHa[], lisible: (id: string) => boolean, registre?: RegistreHa): AppareilVu[] {
  const out: AppareilVu[] = [];
  for (const e of etats) {
    if (out.length >= MAX_RESEAU) break;
    if (!lisible(e.entity_id) || !montrableReseau(e, registre)) continue;
    const suiveur = domaine(e.entity_id) === "device_tracker" && e.attributes?.source_type !== "gps" && typeof e.attributes?.latitude !== "number";
    if (estReseau(e.entity_id) || suiveur) out.push(vu(e, "reseau", registre));
  }
  return out;
}

export interface Commandes {
  [nom: string]: string;
}

/**
 * Les jetons d'un appareil, selon son domaine, son état et CE QU'IL SAIT FAIRE (`supported_features`, capacites.ts) :
 * aucun bouton inventé. Une console sans contrôle n'en a aucun ; un projecteur qui ne sait que changer de source n'a
 * qu'allumer ou éteindre (la source est dans la feuille d'options, options.ts).
 */
export function jetonsAppareil(a: AppareilVu, f: FabriqueJetons): Commandes {
  const j: Commandes = {};
  const s = a.sait ?? saitFaire({ entity_id: a.entite, state: a.etat });
  const pose = (nom: string, libelle: string, service: string, data?: Record<string, unknown>): void => {
    const t = f.service(`${libelle} ${a.nom}`, service, [a.entite], { repetable: true, ...(data ? { data } : {}), ...(service === "scene.turn_on" ? { toucher: true } : {}) });
    if (t) j[nom] = t;
  };
  const eteint = a.etat === "off" || a.etat === "standby";
  switch (a.domaine) {
    case "light":
      pose("basculer", "Basculer", "light.toggle");
      if (s.intensite) for (const n of [30, 60, 100]) pose(`n${n}`, `${n} %`, "light.turn_on", { brightness_pct: n });
      break;
    case "switch": case "input_boolean":
      pose("basculer", "Basculer", `${a.domaine}.toggle`);
      break;
    case "fan":
      if (s.allumer && s.eteindre) pose("basculer", "Basculer", "fan.toggle");
      else if (s.allumer && a.etat !== "on") pose("allumer", "Allumer", "fan.turn_on");
      else if (s.eteindre && a.etat === "on") pose("eteindre", "Éteindre", "fan.turn_off");
      break;
    case "cover":
      if (s.ouvrir) pose("ouvrir", "Ouvrir", "cover.open_cover");
      if (s.fermer) pose("fermer", "Fermer", "cover.close_cover");
      if (s.stop) pose("stop", "Arrêter", "cover.stop_cover");
      break;
    case "media_player":
      if (eteint) { if (s.allumer) pose("allumer", "Allumer", "media_player.turn_on"); }
      else if (s.eteindre) pose("eteindre", "Éteindre", "media_player.turn_off");
      if (!eteint && s.lecture) pose("lecture", "Lecture ou pause", "media_player.media_play_pause");
      if (!eteint && s.volumePas) {
        pose("plus", "Plus fort", "media_player.volume_up");
        pose("moins", "Moins fort", "media_player.volume_down");
      }
      break;
    case "lock":
      pose("verrouiller", "Verrouiller", "lock.lock");
      pose("deverrouiller", "Déverrouiller", "lock.unlock");
      break;
    case "alarm_control_panel":
      if (s.armerAbsent) pose("armer", "Armer", "alarm_control_panel.alarm_arm_away");
      if (s.armerMaison) pose("armerMaison", "Armer (présence)", "alarm_control_panel.alarm_arm_home");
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
      if (a.etat === "cleaning") { if (s.pause) pose("pause", "Mettre en pause", "vacuum.pause"); }
      else if (s.demarrer) pose("demarrer", "Lancer", "vacuum.start");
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
  /** « Réseau et home lab » : une tuile par machine ou conteneur, et la ligne de synthèse. */
  machines?: MachineVue[];
  synthese?: string;
}

export interface MachineVue {
  id: string;
  nom: string;
  etat: "marche" | "arret" | "inconnu";
  /** Une mise à jour attend. */
  maj: boolean;
  /** « En marche », « Arrêté · mise à jour disponible », ou la valeur d'un capteur seul. */
  resume: string;
  conteneur: boolean;
  details: (AppareilVu & { jetons: Commandes; libelle: string })[];
}

const MOTS_GENERIQUES = /^(docker|proxmox|pve|vm|lxc|qemu|ct|conteneur|container|node|n[oœ]ud|serveur|server|hôte|host)$/i;
const CONTENEUR = /(^|[._ ])(docker|portainer|lxc|container|conteneur)([._ ]|\d|$)/i;
const EN_MARCHE = new Set(["on", "running", "online", "up", "started", "healthy", "connected", "home", "ok"]);
const ARRETE = new Set(["off", "stopped", "exited", "offline", "down", "dead", "paused", "not_home", "disconnected", "created"]);
const LIBELLE_ETAT = /^(état|etat|statut|status|state|conteneur|container)?$/i;

/** Le préfixe d'un nom qui désigne la machine : ses mots génériques (« Docker », « VM ») et le premier qui ne l'est pas. */
function prefixeMachine(nom: string): string {
  const mots = nom.split(/\s+/).filter(Boolean);
  const pris: string[] = [];
  for (const m of mots) {
    pris.push(m);
    if (!MOTS_GENERIQUES.test(m) || pris.length >= 4) break;
  }
  return pris.join(" ");
}

const LIBELLES_DOMAINE: Record<string, string> = { update: "Mise à jour", switch: "Interrupteur", button: "Bouton" };

/** Les entités du réseau rangées par machine : l'appareil du registre, sinon le préfixe commun des noms. */
export function machinesReseau(appareils: readonly (AppareilVu & { jetons: Commandes })[], limite: number = MAX_MACHINES): MachineVue[] {
  const prefixes = new Map<string, number>();
  for (const a of appareils) if (!a.appareilId) { const p = prefixeMachine(a.nom).toLowerCase(); prefixes.set(p, (prefixes.get(p) ?? 0) + 1); }
  const groupes = new Map<string, { nom: string; membres: (AppareilVu & { jetons: Commandes })[] }>();
  for (const a of appareils) {
    let cle: string, nom: string;
    if (a.appareilId) { cle = `a:${a.appareilId}`; nom = a.appareil ?? a.nom; }
    else {
      const p = prefixeMachine(a.nom);
      // Un préfixe que personne d'autre ne porte n'est pas une machine : l'entité garde son nom entier.
      nom = (prefixes.get(p.toLowerCase()) ?? 0) > 1 ? p : a.nom;
      cle = `n:${nom.toLowerCase()}`;
    }
    const g = groupes.get(cle) ?? { nom, membres: [] };
    g.membres.push(a);
    groupes.set(cle, g);
  }
  const machines: MachineVue[] = [];
  for (const [cle, g] of groupes) {
    const details = g.membres.map((a) => {
      let libelle = a.nom.toLowerCase().startsWith(g.nom.toLowerCase()) ? a.nom.slice(g.nom.length).trim() : a.nom;
      if (!libelle) libelle = LIBELLES_DOMAINE[a.domaine] ?? "État";
      return { ...a, libelle: libelle.charAt(0).toUpperCase() + libelle.slice(1) };
    });
    const maj = details.some((x) => x.domaine === "update" && x.etat === "on");
    // L'entité qui dit si la machine tourne : un capteur binaire « running » ou sans autre nom, un interrupteur
    // du même nom, un capteur de statut en toutes lettres.
    const temoin = details.find((x) => x.domaine === "binary_sensor" && (x.classe === "running" || x.classe === "connectivity" || x.classe === "power" || LIBELLE_ETAT.test(x.libelle === "État" ? "" : x.libelle)))
      ?? details.find((x) => x.domaine === "sensor" && !x.valeur && (EN_MARCHE.has(x.etat.toLowerCase()) || ARRETE.has(x.etat.toLowerCase())))
      ?? details.find((x) => (x.domaine === "switch" || x.domaine === "device_tracker") && LIBELLE_ETAT.test(x.libelle === "Interrupteur" ? "" : x.libelle));
    const e = temoin?.etat.toLowerCase() ?? "";
    const etat: MachineVue["etat"] = EN_MARCHE.has(e) ? "marche" : ARRETE.has(e) ? "arret" : "inconnu";
    const mesure = details.find((x) => x.valeur);
    const dit = etat === "marche" ? "En marche" : etat === "arret" ? "Arrêté" : mesure ? (details.length > 1 ? `${mesure.libelle} ${mesure.valeur}` : mesure.valeur!) : "";
    const resume = maj ? (dit ? `${dit} · mise à jour disponible` : "Mise à jour disponible") : dit;
    machines.push({
      id: idPiece(cle.slice(2)), nom: g.nom.slice(0, 60), etat, maj, resume,
      conteneur: CONTENEUR.test(g.nom) || g.membres.some((a) => CONTENEUR.test(a.entite)),
      details: details.slice(0, MAX_DETAILS),
    });
  }
  // Ce qui demande un regard d'abord : les arrêtés, puis les mises à jour, puis par nom.
  const rang = (m: MachineVue): number => (m.etat === "arret" ? 0 : m.maj ? 1 : 2);
  return machines.sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, "fr")).slice(0, limite);
}

/** « 14 conteneurs en marche · 1 mise à jour » : ce qu'il faut savoir sans rien ouvrir. */
export function syntheseReseau(machines: readonly MachineVue[]): string {
  const s = (n: number, un: string, plusieurs: string): string => `${n} ${n > 1 ? plusieurs : un}`;
  const marche = machines.filter((m) => m.etat === "marche");
  const c = marche.filter((m) => m.conteneur).length, autres = marche.length - c;
  const arret = machines.filter((m) => m.etat === "arret").length, maj = machines.filter((m) => m.maj).length;
  const parts = [
    ...(c ? [s(c, "conteneur en marche", "conteneurs en marche")] : []),
    ...(autres ? [s(autres, "machine en marche", "machines en marche")] : []),
    ...(arret ? [s(arret, "arrêté", "arrêtés")] : []),
    ...(maj ? [s(maj, "mise à jour", "mises à jour")] : []),
  ];
  return parts.length ? parts.join(" · ") : s(machines.length, "élément", "éléments");
}

/** Une pièce (ou « reseau ») avec ses jetons ; undefined si l'identifiant n'est pas connu. */
export function detailPiece(v: VueMaison, id: string, f: FabriqueJetons): DetailPiece | undefined {
  const p = id === "reseau" ? { id: "reseau", nom: "Réseau et home lab", appareils: v.reseau } : v.pieces.find((x) => x.id === id);
  if (!p) return undefined;
  // L'identifiant de l'appareil du registre ne quitte pas le serveur.
  const appareils = p.appareils.map((a) => ({ ...pourLeMur(a), jetons: a.masque ? {} : jetonsAppareil(a, f) }));
  if (id === "reseau") {
    const machines = machinesReseau(p.appareils.map((a) => ({ ...a, jetons: jetonsAppareil(a, f) }))).map((m) => ({ ...m, details: m.details.map((x) => pourLeMur(x)) }));
    return { id: p.id, nom: p.nom, appareils: appareils.slice(0, 60), groupes: {}, machines, synthese: syntheseReseau(machines) };
  }
  const groupes: Commandes = {};
  const lumieres = p.appareils.filter((a) => a.domaine === "light" && !a.masque).map((a) => a.entite).slice(0, 20);
  const volets = p.appareils.filter((a) => a.domaine === "cover" && a.onglet === "volets" && !a.masque).map((a) => a.entite).slice(0, 20);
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
