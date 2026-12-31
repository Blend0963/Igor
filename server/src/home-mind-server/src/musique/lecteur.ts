/**
 * Le lecteur de musique d'Igor (croquis 132) : ce qui joue, les commandes, et « Bonne nuit ».
 *
 * L'état vient de l'entité `media_player` de Music Assistant dans Home Assistant (titre, artiste, album, durée,
 * position extrapolée, volume, aléatoire, répétition), et la file de `music_assistant.get_queue`. Les commandes
 * passent par `media_player.*` ; jouer, par `music_assistant.play_media`. Une pochette n'est jamais une adresse :
 * seulement une version (`pochette`), que l'écran donne au relais du site (musique/images.ts).
 *
 * « Bonne nuit » (conception § 6.4) : un fondu sur 10 s (5 pas de volume), puis l'arrêt sur tous les lecteurs de
 * Music Assistant qui jouent, puis le volume d'avant remis (pour le prochain réveil, la musique est arrêtée).
 */
import { createHash } from "node:crypto";
import type { EtatHa } from "../pieces/resolveurs.js";
import { LECTEUR, type FileMusique, type MusicAssistant } from "./ma.js";

export interface EtatLecteur {
  lecteur: string;
  nom: string;
  etat: "lecture" | "pause" | "arret" | "indisponible";
  titre?: string;
  artiste?: string;
  album?: string;
  duree?: number;
  position?: number;
  volume?: number;
  muet?: boolean;
  aleatoire?: boolean;
  repetition?: "off" | "one" | "all";
  /** En pause depuis assez longtemps pour que Music Assistant ait rendu l'enceinte ; « Lire » reprend où l'on était. */
  repos?: true;
  /** La version de la pochette (rien quand il n'y en a pas) : jamais l'adresse. */
  pochette?: string;
  /** Le numéro Deezer du morceau, quand l'adresse du média le dit. */
  deezer?: string;
  /** « Deezer », en texte simple, quand la source l'est. */
  source?: string;
  groupe?: string[];
}

const txt = (v: unknown, n: number): string | undefined => {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "";
  return s || undefined;
};
const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Le numéro Deezer d'une adresse de média (`deezer://track/123`, `…deezer.com/track/123`). */
export function deezerDe(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const m = /deezer(?::\/\/|\.com\/(?:[a-z]{2}\/)?)(?:[a-z0-9_-]+\/)*track\/(\d{1,15})/i.exec(v);
  return m ? m[1] : undefined;
}

export const versionPochette = (adresse: string): string => createHash("sha256").update(adresse).digest("base64url").slice(0, 16);

/**
 * L'adresse à lire pour la pochette d'un lecteur (0.97.0). Music Assistant donne souvent une adresse en http sur
 * le réseau de la maison (son « imageproxy »), que le relais des images refuse (https public seulement) : elle passe
 * alors par le relais des pochettes de Home Assistant (`/api/media_player_proxy/<lecteur>`, lu avec le jeton du site).
 */
export function adressePochette(lecteur: string, image: string | undefined): string | undefined {
  if (!image) return undefined;
  if ((image.startsWith("/api/") && !image.includes("..")) || image.startsWith("https://")) return image;
  return `/api/media_player_proxy/${lecteur}?cache=${versionPochette(image)}`;
}

/** Le nom montré d'un lecteur : « VM son » (le lecteur de la machine du son) s'appelle « Salon » (comme le mur). */
export function nomAffiche(nom: string | undefined): string {
  const n = String(nom ?? "").trim();
  return /^vm[ _-]?(son|salon)$/i.test(n) ? "Salon" : n;
}

/**
 * Un seul lecteur par nom montré (0.97.0 : « Salon » paraissait deux fois, le vrai lecteur « VM son » et un autre
 * de Music Assistant). Le lecteur « VM son » l'emporte ; sinon celui qui joue ; sinon le premier.
 */
export function sansDoublons<T extends { lecteur: string; nom?: string; etat?: string }>(lecteurs: readonly T[]): T[] {
  const cle = (x: T) => nomAffiche(x.nom).toLowerCase();
  const rang = (x: T) => (/^vm[ _-]?(son|salon)$/i.test(String(x.nom ?? "").trim()) ? 2 : x.etat === "lecture" ? 1 : 0);
  const garde = new Map<string, T>();
  for (const x of lecteurs) {
    const k = cle(x);
    const deja = garde.get(k);
    if (!deja || rang(x) > rang(deja)) garde.set(k, x);
  }
  const gardes = new Set(garde.values());
  return lecteurs.filter((x) => gardes.has(x));
}

/**
 * Après une demi-minute de pause, Music Assistant passe le lecteur « idle » et garde son morceau et sa place : il est
 * montré en pause ce temps-là.
 */
export const REPOS_MS = 12 * 3_600_000;

/** Une file jouée jusqu'au bout garde aussi son dernier titre, mais à zéro ou à son terme : elle est finie, pas en pause. */
function enPlace(a: Record<string, unknown>): boolean {
  const pos = nombre(a.media_position) ?? 0, duree = nombre(a.media_duration);
  return pos > 0 && !(duree && pos >= duree - 2);
}

/** Depuis quand ce lecteur ne joue plus : la plus ancienne des deux dates (un redémarrage de Home Assistant rajeunit la seconde). */
export function depuisQuand(e: EtatHa | undefined): number | undefined {
  const l = [e?.attributes?.media_position_updated_at, e?.last_changed].map((x) => (typeof x === "string" ? Date.parse(x) : NaN)).filter(Number.isFinite);
  return l.length ? Math.min(...l) : undefined;
}

/** L'état d'un lecteur, lu dans son entité (la position extrapolée à `now`). */
export function etatDuLecteur(e: EtatHa | undefined, lecteur: string, now = Date.now()): EtatLecteur {
  const a = e?.attributes ?? {};
  const nom = txt(a.friendly_name, 60) ?? lecteur.slice("media_player.".length);
  const s = e?.state;
  const depuis = s === "idle" && txt(a.media_title, 120) && enPlace(a) ? depuisQuand(e) : undefined, repos = depuis !== undefined && now - depuis < REPOS_MS;
  const etat = s === "playing" ? "lecture" : s === "paused" || repos ? "pause" : !e || s === "unavailable" || s === "unknown" ? "indisponible" : "arret";
  const out: EtatLecteur = { lecteur, nom, etat, ...(repos ? { repos } : {}) };
  if (etat === "indisponible" || etat === "arret") {
    const vol = nombre(a.volume_level);
    if (vol !== undefined) out.volume = Math.round(vol * 100);
    return out;
  }
  out.titre = txt(a.media_title, 120);
  out.artiste = txt(a.media_artist, 120);
  out.album = txt(a.media_album_name, 120);
  const duree = nombre(a.media_duration);
  if (duree && duree > 0) out.duree = Math.round(duree);
  let pos = nombre(a.media_position);
  const maj = typeof a.media_position_updated_at === "string" ? Date.parse(a.media_position_updated_at) : NaN;
  if (pos !== undefined && etat === "lecture" && Number.isFinite(maj)) pos += Math.max(0, (now - maj) / 1000);
  if (pos !== undefined) out.position = Math.round(duree ? Math.min(pos, duree) : pos);
  const vol = nombre(a.volume_level);
  if (vol !== undefined) out.volume = Math.round(vol * 100);
  if (typeof a.is_volume_muted === "boolean") out.muet = a.is_volume_muted;
  if (typeof a.shuffle === "boolean") out.aleatoire = a.shuffle;
  if (a.repeat === "one" || a.repeat === "all" || a.repeat === "off") out.repetition = a.repeat;
  if (typeof a.entity_picture === "string" && a.entity_picture) out.pochette = versionPochette(a.entity_picture);
  const dz = deezerDe(a.media_content_id);
  if (dz) out.deezer = dz;
  if (dz || /deezer/i.test(String(a.media_content_id ?? "")) || /deezer/i.test(String(a.source ?? ""))) out.source = "Deezer";
  if (Array.isArray(a.group_members)) out.groupe = (a.group_members as unknown[]).filter((x): x is string => typeof x === "string" && LECTEUR.test(x)).slice(0, 12);
  return out;
}

export const COMMANDES = ["lecture", "pause", "basculer", "suivant", "precedent", "volume", "plus", "moins", "muet", "aleatoire", "repetition", "arreter", "position"] as const;
export type Commande = (typeof COMMANDES)[number];

/** Le service de Home Assistant d'une commande, et ses données ; undefined si la commande est mal formée. */
export function serviceDeCommande(c: Commande, etat: EtatLecteur, valeur?: unknown): { service: string; data: Record<string, unknown> } | undefined {
  const vol = etat.volume ?? 30;
  switch (c) {
    case "lecture": return { service: "media_play", data: {} };
    case "pause": return { service: "media_pause", data: {} };
    case "basculer": return { service: "media_play_pause", data: {} };
    case "suivant": return { service: "media_next_track", data: {} };
    case "precedent": return { service: "media_previous_track", data: {} };
    case "arreter": return { service: "media_stop", data: {} };
    case "plus": return { service: "volume_set", data: { volume_level: Math.min(100, vol + 5) / 100 } };
    case "moins": return { service: "volume_set", data: { volume_level: Math.max(0, vol - 5) / 100 } };
    case "volume": {
      const n = typeof valeur === "number" && Number.isFinite(valeur) ? Math.round(valeur) : NaN;
      return n >= 0 && n <= 100 ? { service: "volume_set", data: { volume_level: n / 100 } } : undefined;
    }
    case "position": {
      const n = typeof valeur === "number" && Number.isFinite(valeur) ? Math.round(valeur) : NaN;
      return etat.duree && n >= 0 && n <= etat.duree ? { service: "media_seek", data: { seek_position: n } } : undefined;
    }
    case "muet": return { service: "volume_mute", data: { is_volume_muted: !etat.muet } };
    case "aleatoire": return { service: "shuffle_set", data: { shuffle: !etat.aleatoire } };
    case "repetition": {
      const suite = etat.repetition === "off" || !etat.repetition ? "all" : etat.repetition === "all" ? "one" : "off";
      return { service: "repeat_set", data: { repeat: suite } };
    }
  }
}

/** L'état que la commande doit produire (le titre, la pochette, la position restent ceux d'avant). */
export function attendu(e: EtatLecteur, c: Commande, data: Record<string, unknown>): EtatLecteur {
  switch (c) {
    case "lecture": return { ...e, etat: "lecture", repos: undefined };
    case "pause": case "arreter": return { ...e, etat: c === "pause" ? "pause" : "arret" };
    case "basculer": return e.etat === "indisponible" || e.etat === "arret" ? e : { ...e, etat: e.etat === "lecture" ? "pause" : "lecture", repos: undefined };
    case "plus": case "moins": case "volume": return typeof data.volume_level === "number" ? { ...e, volume: Math.round(data.volume_level * 100) } : e;
    case "position": return typeof data.seek_position === "number" ? { ...e, position: data.seek_position } : e;
    case "muet": return { ...e, muet: !e.muet };
    case "aleatoire": return { ...e, aleatoire: !e.aleatoire };
    case "repetition": return typeof data.repeat === "string" ? { ...e, repetition: data.repeat as "off" | "one" | "all" } : e;
    default: return e;
  }
}

export interface Lecture {
  etat: EtatLecteur;
  file?: FileMusique;
}

export const FONDU_PAS = 5;
export const FONDU_MS = 10_000;

/** Les appareils du propriétaire qui jouent eux-mêmes la musique (musique/enceinte/) ; le reste est la maison. */
export const GENRES_ENCEINTE = ["telephone", "voiture", "pc"] as const;
export type GenreEnceinte = (typeof GENRES_ENCEINTE)[number];
/** Leur nom chez Music Assistant : « Bonne nuit » ou une voix à la maison n'y touchent pas. */
export const NOMS_ENCEINTE: Readonly<Record<GenreEnceinte, string>> = { telephone: "Téléphone", voiture: "Autoradio", pc: "PC" };
const horsMaison = (e: EtatHa): boolean => (Object.values(NOMS_ENCEINTE) as unknown[]).includes(e.attributes?.friendly_name);

export class Lecteur {
  constructor(private readonly ma: MusicAssistant, private readonly attendre: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)), private readonly now: () => number = Date.now) {}

  /** Le lecteur par défaut : le réglé, sinon le premier de Music Assistant, sinon undefined. */
  async parDefaut(): Promise<string | undefined> {
    const r = this.ma.reglage.lecteur;
    if (r) return r;
    return (await this.ma.lecteurs().catch(() => [])).filter((e) => !horsMaison(e))[0]?.entity_id;
  }

  async lire(lecteur: string, avecFile = true): Promise<Lecture> {
    const etat = etatDuLecteur(await this.ma.etat(lecteur), lecteur, this.now());
    if (!avecFile || etat.etat === "indisponible" || etat.etat === "arret") return { etat };
    const file = await this.ma.file(lecteur);
    return { etat, ...(file ? { file } : {}) };
  }

  /**
   * Une commande. 0.90.1 : la réponse est optimiste. Avant, on relisait TOUS les états de la maison après l'appel (et la
   * lecture tombait sur le cache de 1,5 s : l'ancien état revenait, « Pause » semblait ne rien faire) ; trois allers-retours
   * vers Home Assistant par geste, d'où le grand décalage et la panne annoncée quand l'un d'eux tardait. Maintenant : une
   * lecture (le cache du site suffit), l'appel, et l'état attendu rendu tout de suite ; l'écran relit ensuite.
   */
  async commande(lecteur: string, c: Commande, valeur?: unknown): Promise<EtatLecteur> {
    const etat = etatDuLecteur(await this.ma.etat(lecteur), lecteur, this.now());
    const s = serviceDeCommande(c, etat, valeur);
    if (!s) throw new Error("commande mal formée");
    await this.ma.service("media_player", s.service, [lecteur], s.data);
    return attendu(etat, c, s.data);
  }

  /** Les lecteurs de Music Assistant qui jouent maintenant dans la maison ; [partout] : les appareils aussi. */
  async quiJoue(partout = false): Promise<EtatLecteur[]> {
    return (await this.ma.lecteurs()).filter((e) => partout || !horsMaison(e)).map((e) => etatDuLecteur(e, e.entity_id, this.now())).filter((e) => e.etat === "lecture");
  }

  /** « Bonne nuit » : fondu sur 10 s puis arrêt (ou pause) partout dans la maison ; rend les lecteurs arrêtés. */
  async bonneNuit(fin: "media_stop" | "media_pause" = "media_stop"): Promise<string[]> {
    const joue = await this.quiJoue();
    if (!joue.length) return [];
    const ids = joue.map((j) => j.lecteur);
    for (let i = 1; i <= FONDU_PAS; i++) {
      await this.attendre(FONDU_MS / FONDU_PAS);
      await Promise.all(joue.map((j) => this.ma.service("media_player", "volume_set", [j.lecteur], { volume_level: Math.round(((j.volume ?? 30) * (FONDU_PAS - i)) / FONDU_PAS) / 100 }).catch(() => {})));
    }
    await this.ma.service("media_player", fin, ids).catch(() => this.ma.service("media_player", "media_pause", ids));
    // Le volume d'avant, pour la prochaine fois (rien ne joue plus).
    await Promise.all(joue.map((j) => (j.volume === undefined ? Promise.resolve() : this.ma.service("media_player", "volume_set", [j.lecteur], { volume_level: j.volume / 100 }).catch(() => {}))));
    return ids;
  }
}
