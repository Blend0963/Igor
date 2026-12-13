/**
 * Ce que sait faire un appareil de Home Assistant, lu dans `supported_features` et ses attributs (`source_list`,
 * `preset_modes`, `supported_color_modes`…), comme la tablette et le téléphone (igor-android, commun `Looks.kt`
 * `optionsFor` / `tapOf`) et la feuille d'options du site (`public/site/site-more.js`).
 *
 * Une seule règle pour les boutons de la Maison du mur (maison.ts `jetonsAppareil`) et pour sa feuille d'options
 * (options.ts) : on n'invente aucun bouton. Une console sans contrôle n'a que son état ; un vidéoprojecteur qui ne
 * sait que changer de source n'a que la source. Un `supported_features` absent vaut 0 (rien de plus que l'état).
 *
 * Les bits sont ceux de Home Assistant (MediaPlayerEntityFeature, FanEntityFeature, CoverEntityFeature,
 * VacuumEntityFeature, ClimateEntityFeature, AlarmControlPanelEntityFeature).
 */
import type { EtatHa } from "../../pieces/resolveurs.js";

export const MEDIA = { PAUSE: 1, VOLUME_SET: 4, PRECEDENT: 16, SUIVANT: 32, ALLUMER: 128, ETEINDRE: 256, VOLUME_PAS: 1024, SOURCE: 2048, STOP: 4096, LECTURE: 16384 } as const;
export const VENTILO = { VITESSE: 1, OSCILLATION: 2, PRESET: 8, ETEINDRE: 16, ALLUMER: 32 } as const;
export const VOLET = { OUVRIR: 1, FERMER: 2, POSITION: 4, STOP: 8 } as const;
export const ASPI = { PAUSE: 4, STOP: 8, BASE: 16, PUISSANCE: 32, LOCALISER: 512, DEMARRER: 8192 } as const;
export const CLIM = { CONSIGNE: 1, PRESET: 16, ETEINDRE: 128, ALLUMER: 256 } as const;
export const ALARME = { MAISON: 1, ABSENT: 2, NUIT: 4 } as const;

/** Au plus tant de choix dans une liste (sources, préréglages, effets…), comme le téléphone. */
export const CHOIX_MAX = 12;
const COULEURS = new Set(["hs", "rgb", "rgbw", "rgbww", "xy"]);

export interface Sait {
  allumer: boolean;
  eteindre: boolean;
  /** Lecture ou pause (media_player.media_play_pause). */
  lecture: boolean;
  precedent: boolean;
  suivant: boolean;
  /** Plus fort / moins fort. */
  volumePas: boolean;
  /** Un niveau de volume (0..1) qu'on règle au curseur. */
  volumeNiveau: boolean;
  sources: string[];
  /** Une lumière qui varie. */
  intensite: boolean;
  /** Le blanc chaud ou froid d'une lumière, en kelvins. */
  blanc?: { min: number; max: number };
  couleur: boolean;
  effets: string[];
  vitesse: boolean;
  presets: string[];
  oscillation: boolean;
  ouvrir: boolean;
  fermer: boolean;
  stop: boolean;
  position: boolean;
  demarrer: boolean;
  pause: boolean;
  base: boolean;
  localiser: boolean;
  puissances: string[];
  consigne?: { min: number; max: number; pas: number };
  modesClim: string[];
  armerAbsent: boolean;
  armerMaison: boolean;
  armerNuit: boolean;
}

const domaine = (id: string): string => id.slice(0, id.indexOf("."));

/** `supported_features` : un entier positif, sinon 0. */
export function fonctions(attrs: Record<string, unknown> | undefined): number {
  const f = attrs?.supported_features;
  return typeof f === "number" && Number.isInteger(f) && f > 0 ? f : 0;
}

/** Une liste de textes courts d'un attribut (12 au plus, 60 caractères, sans caractère de contrôle). */
export function textes(v: unknown, max = CHOIX_MAX): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    if (out.length >= max) break;
    if (typeof x !== "string") continue;
    const t = x.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (t && t.length <= 60 && !out.includes(t)) out.push(t);
  }
  return out;
}

const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

const RIEN: Sait = {
  allumer: false, eteindre: false, lecture: false, precedent: false, suivant: false, volumePas: false, volumeNiveau: false, sources: [],
  intensite: false, couleur: false, effets: [], vitesse: false, presets: [], oscillation: false,
  ouvrir: false, fermer: false, stop: false, position: false, demarrer: false, pause: false, base: false, localiser: false, puissances: [],
  modesClim: [], armerAbsent: false, armerMaison: false, armerNuit: false,
};

/** Ce que l'appareil sait faire, d'après Home Assistant. */
export function saitFaire(e: EtatHa): Sait {
  const a = e.attributes ?? {};
  const f = fonctions(a);
  const a1 = (bit: number): boolean => (f & bit) !== 0;
  const s: Sait = { ...RIEN, sources: [], effets: [], presets: [], puissances: [], modesClim: [] };
  switch (domaine(e.entity_id)) {
    case "light": {
      s.allumer = s.eteindre = true;
      const modes = textes(a.supported_color_modes, 8);
      // Comme le téléphone : sans modes connus, la lumière varie ; « onoff » seul, elle ne fait qu'allumer.
      s.intensite = !(modes.length === 1 && modes[0] === "onoff");
      if (modes.includes("color_temp")) {
        const lo = Math.round(Math.min(12000, Math.max(1000, nombre(a.min_color_temp_kelvin) ?? 2000)));
        const hi = Math.round(Math.min(12000, Math.max(lo + 1, nombre(a.max_color_temp_kelvin) ?? 6500)));
        if (hi > lo) s.blanc = { min: lo, max: hi };
      }
      s.couleur = modes.some((m) => COULEURS.has(m));
      if (a1(4)) s.effets = textes(a.effect_list);
      break;
    }
    case "switch": case "input_boolean":
      s.allumer = s.eteindre = true;
      break;
    case "fan":
      s.allumer = a1(VENTILO.ALLUMER);
      s.eteindre = a1(VENTILO.ETEINDRE);
      s.vitesse = a1(VENTILO.VITESSE);
      if (a1(VENTILO.PRESET)) s.presets = textes(a.preset_modes);
      s.oscillation = a1(VENTILO.OSCILLATION) && typeof a.oscillating === "boolean";
      break;
    case "cover":
      s.ouvrir = a1(VOLET.OUVRIR);
      s.fermer = a1(VOLET.FERMER);
      s.stop = a1(VOLET.STOP);
      s.position = a1(VOLET.POSITION);
      break;
    case "media_player":
      s.allumer = a1(MEDIA.ALLUMER);
      s.eteindre = a1(MEDIA.ETEINDRE);
      s.lecture = a1(MEDIA.PAUSE) || a1(MEDIA.LECTURE);
      s.precedent = a1(MEDIA.PRECEDENT);
      s.suivant = a1(MEDIA.SUIVANT);
      s.volumePas = a1(MEDIA.VOLUME_SET) || a1(MEDIA.VOLUME_PAS);
      s.volumeNiveau = a1(MEDIA.VOLUME_SET) && nombre(a.volume_level) !== undefined;
      if (a1(MEDIA.SOURCE)) s.sources = textes(a.source_list);
      break;
    case "vacuum":
      s.demarrer = a1(ASPI.DEMARRER);
      s.pause = a1(ASPI.PAUSE);
      s.base = a1(ASPI.BASE);
      s.localiser = a1(ASPI.LOCALISER);
      if (a1(ASPI.PUISSANCE)) s.puissances = textes(a.fan_speed_list);
      break;
    case "climate": {
      if (a1(CLIM.CONSIGNE) && nombre(a.temperature) !== undefined) {
        const lo = Math.max(0, nombre(a.min_temp) ?? 7);
        const hi = Math.min(40, Math.max(lo + 1, nombre(a.max_temp) ?? 35));
        const pas = Math.min(5, Math.max(0.1, nombre(a.target_temp_step) ?? 0.5));
        if (hi > lo) s.consigne = { min: lo, max: hi, pas };
      }
      if (a1(CLIM.PRESET)) s.presets = textes(a.preset_modes);
      s.modesClim = textes(a.hvac_modes);
      break;
    }
    case "alarm_control_panel":
      s.armerAbsent = a1(ALARME.ABSENT);
      s.armerMaison = a1(ALARME.MAISON);
      s.armerNuit = a1(ALARME.NUIT);
      break;
    default:
      break;
  }
  return s;
}

/**
 * Ce que la feuille d'options montre de plus que la rangée de la Maison : `source` pour un lecteur qui ne sait
 * que changer de source, `reglages` pour le reste, undefined quand la feuille n'a rien à offrir de plus.
 */
export function plusQueLaRangee(dom: string, s: Sait): "source" | "reglages" | undefined {
  const autres = (dom === "light" && (s.intensite || !!s.blanc || s.couleur || s.effets.length > 0))
    || (dom === "fan" && (s.vitesse || s.presets.length > 0 || s.oscillation))
    || (dom === "cover" && s.position)
    || (dom === "media_player" && (s.precedent || s.suivant || s.volumeNiveau))
    || (dom === "vacuum" && (s.base || s.localiser || s.puissances.length > 0))
    || (dom === "climate" && (!!s.consigne || s.presets.length > 0 || s.modesClim.length > 0));
  if (autres) return "reglages";
  if (dom === "media_player" && s.sources.length) return "source";
  return undefined;
}
