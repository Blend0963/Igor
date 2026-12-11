/**
 * La table de repérage par type (conception « widget vivant v2 » du 11 décembre 2026, dans
 * l'atelier) : ce qu'Igor regarde de lui-même parmi les entités exposées à Assist, sans réglage.
 * Le réglage `widget_sources` des versions 0.80 n'existe plus : un ancien réglage enregistré est
 * ignoré sans erreur (settings/schema.ts, `RETIRES`).
 *
 * Pur : des listes et de petites fonctions de classement, lues par `reperage.ts` et `normal.ts`.
 */
import type { EntityState } from "../../ha/client.js";

/** `binary_sensor` à `on` qui valent une alerte (la veille en fait parfois une alerte de sécurité : elle gagne). */
export const CLASSES_ALERTE = new Set(["problem", "smoke", "moisture", "gas", "safety", "carbon_monoxide"]);
export const MOTS_ALERTE: Record<string, string> = {
  problem: "problème signalé", smoke: "fumée détectée", moisture: "fuite d'eau détectée", gas: "gaz détecté",
  safety: "danger signalé", carbon_monoxide: "monoxyde de carbone détecté",
};

/** Les ouvertures : `binary_sensor` de ces classes à `on`, `cover` de ces classes à `open`. */
export const CLASSES_OUVERTURE = new Set(["door", "window", "garage_door", "opening"]);
export const CLASSES_COVER_OUVERTURE = new Set(["door", "window", "garage", "gate"]);
/** « Longtemps » : 2 h (la veille dit déjà, en sécurité, une porte ou une fenêtre ouverte depuis 30 min). */
export const OUVERTURE_LONGUE_MS = 2 * 3_600_000;

/** Une pile est faible sous 15 %. */
export const PILE_FAIBLE = 15;

/** Les appareils qui finissent : lave-linge et lave-vaisselle, reconnus à leur id ou à leur nom. */
export const APPAREILS: ReadonlyArray<{ sorte: "lave-linge" | "lave-vaisselle"; nom: string; motif: RegExp }> = [
  { sorte: "lave-vaisselle", nom: "Lave-vaisselle", motif: /lave[ _-]?vaisselle|dish[ _-]?washer/i },
  { sorte: "lave-linge", nom: "Lave-linge", motif: /lave[ _-]?linge|washing[ _-]?machine|\bwasher\b|_washer|machine[ _-]?a[ _-]?laver|machine à laver/i },
];
/** Un appareil « fini » se dit pendant 2 h, ou jusqu'à ce qu'il reparte. */
export const FINI_TENUE_MS = 2 * 3_600_000;
const MARCHE = new Set([
  "on", "running", "run", "wash", "washing", "main_wash", "prewash", "rinse", "rinsing", "spin", "spinning", "drying", "dry",
  "en marche", "en cours", "marche", "lavage", "prélavage", "prelavage", "rinçage", "rincage", "essorage", "séchage", "sechage", "in_use", "active",
]);
const FINI = new Set(["off", "finished", "finish", "end", "ended", "done", "complete", "completed", "terminé", "termine", "fini", "fin", "idle", "ready", "standby", "prêt", "pret"]);

/** La phase d'un appareil d'après son état ; undefined : on ne sait pas. */
export function phaseAppareil(e: EntityState): "marche" | "fini" | undefined {
  const domaine = e.entity_id.split(".")[0];
  if (domaine !== "sensor" && domaine !== "binary_sensor" && domaine !== "select") return undefined;
  const etat = String(e.state ?? "").trim().toLowerCase();
  if (domaine === "binary_sensor") {
    const cls = classeDe(e);
    // La porte du lave-linge n'est pas son cycle.
    if ((cls && cls !== "running" && cls !== "power") || /porte|door/i.test(e.entity_id)) return undefined;
    return etat === "on" ? "marche" : etat === "off" ? "fini" : undefined;
  }
  if (/^-?\d+([.,]\d+)?$/.test(etat)) return undefined;
  if (MARCHE.has(etat)) return "marche";
  if (FINI.has(etat)) return "fini";
  return undefined;
}

export function sorteAppareil(e: EntityState): (typeof APPAREILS)[number] | undefined {
  const nom = typeof e.attributes?.friendly_name === "string" ? e.attributes.friendly_name : "";
  return APPAREILS.find((a) => a.motif.test(e.entity_id) || a.motif.test(nom));
}

/** Une entité restaurée par Home Assistant sans intégration derrière (orpheline) : jamais regardée. */
export function restauree(e: EntityState): boolean {
  return e.attributes?.restored === true;
}

export function classeDe(e: EntityState): string {
  const c = e.attributes?.device_class;
  return typeof c === "string" ? c : "";
}

/**
 * La santé n'entre jamais dans le widget : une entité dont l'id, le nom ou l'unité parle du corps
 * (pouls, sommeil, pas, poids, tension, glycémie…) est ignorée partout.
 */
const SANTE = /heart|cardi|pouls|\bbpm\b|spo2|oxyg|sleep|sommeil|steps?\b|[._]pas(_|\b)|weight|poids|\btension|blood|glyc|calori|health|sant[eé]|stress|respir|menstru|ovul|vo2|hrv|vfc/i;
const UNITES_SANTE = new Set(["bpm", "steps", "pas", "kcal", "cal", "mmhg", "mg/dl", "mmol/l", "kg", "lb", "lbs", "br/min"]);
export function sante(e: EntityState): boolean {
  const nom = typeof e.attributes?.friendly_name === "string" ? e.attributes.friendly_name : "";
  const unite = typeof e.attributes?.unit_of_measurement === "string" ? e.attributes.unit_of_measurement.toLowerCase() : "";
  return SANTE.test(e.entity_id) || SANTE.test(nom) || UNITES_SANTE.has(unite);
}

/**
 * L'appareil d'une personne (téléphone, tablette, montre) ou une mesure de sa position (distance au
 * domicile, vitesse) : jamais regardé. Le widget de chacun montre la maison, pas la batterie, le
 * lecteur ou la distance du téléphone d'un autre (seul le résumé que SON téléphone envoie compte).
 */
const PERSONNEL = /t[eé]l[eé]phone|phone|smartphone|pixel|galaxy|tablette|tablet|\bipad|(^|[._ -])(montre|watch)([._ -]|$)|proximit|distance|direction_of_travel/i;
const CLASSES_PERSONNELLES = new Set(["distance", "speed"]);
export function appareilPersonnel(e: EntityState): boolean {
  const nom = typeof e.attributes?.friendly_name === "string" ? e.attributes.friendly_name : "";
  return CLASSES_PERSONNELLES.has(classeDe(e)) || PERSONNEL.test(e.entity_id) || PERSONNEL.test(nom);
}

/** Les états d'entité dits en français dans les phrases toutes faites. */
export const ETATS_FR: Record<string, string> = {
  on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", playing: "en lecture", paused: "en pause",
  home: "présent", not_home: "absent", heat: "chauffe", cool: "refroidit", cleaning: "en nettoyage",
  locked: "verrouillé", unlocked: "déverrouillé", detected: "détecté", running: "en marche",
};

/** Un capteur qui parle d'une machine (serveur, disque…) : bornes de bon sens et sujet `homelab`. */
export const MACHINE = /cpu|gpu|nvme|disk|disque|homelab|serveur|server/i;
/** Température d'une machine au-delà de laquelle c'est une alerte, même sans historique. */
export const BORNE_MACHINE_C = 85;
