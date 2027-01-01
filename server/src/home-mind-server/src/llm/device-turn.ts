/**
 * A turn of Igor asked by a paired device (a phone, a head unit: site/devices.ts).
 *
 * A person on the site passed the portal and its security key; a device only
 * proved it is the device, and a phone can be stolen unlocked. The model is
 * taken as won over: it may call any tool with any arguments. So such a turn
 * works from what is ALLOWED, never from a list of what is refused (Home
 * Assistant has too many domains, generic services and ways back to Igor):
 *
 * - a short list of tools; everything else is withheld and refused;
 * - call_service only as the device's own role could call it by its own door
 *   (site/devices.ts deviceMayCall): Igor never does more for a device than
 *   the device may do itself. No script, no automation; a scene only when
 *   the device could set each of its members itself (sceneRefusal);
 * - reading only what the role reads;
 * - nothing kept for later: no task, no reminder (its words would be read
 *   again by a later run that has no device mark), no memory written (the
 *   engines skip the extraction for these turns).
 *
 * The alarm of a house is not always an alarm_control_panel (it can be a plain
 * input_boolean): the owner names such things in DEVICE_PROTECTED_ENTITIES,
 * and no device turn touches them, whatever the role says.
 */
import { avecAlarme } from "./alarme-interrupteur.js";

const ID = /^[a-z_]+\.[a-z0-9_]+$/;

/** What the device's role lets it do, given by who knows the role (the site). */
export interface DeviceReach {
  mayCall(service: string, entityIds: readonly string[]): boolean;
  mayRead(entityId: string): boolean;
  /**
   * Le mur, clé présente (site/app-router.ts deviceReach) : DEVICE_PROTECTED_ENTITIES ne s'applique pas, le rôle
   * effectif du mur dit seul ce qu'il peut (conception de la toile, § 4). Jamais pour un autre appareil.
   */
  sansProtegees?: boolean;
}

/** The only tools of a device turn. */
const DEVICE_TOOLS = new Set([
  // Les outils de la voiture (croquis 157) : seulement pour un autoradio ou le téléphone de la personne (TurnPolicy.voiture,
  // llm/tool-policy.ts) ; ils passent alors par le téléphone du même propriétaire (llm/voiture-outils.ts).
  "car_navigate", "car_trip_status", "car_find_nearby", "car_add_stop", "car_note_symptom",
  "call_service", "get_state", "get_entities", "search_entities", "get_history", "get_statistics", "web_search",
  // Les sources publiques d'Igor (sources/outils.ts) : titres, cours, texte d'un article rendu par l'une d'elles ; rien dans la maison.
  "actualites", "bourse", "lire_article",
  // Les déplacements lus (sources/deplacements.ts) : durées et horaires depuis la maison, lecture seule.
  "trajet", "horaires",
  // Asks the device itself to listen; nothing in the house is read or changed (llm/musique-outil.ts).
  "ecouter_musique",
  // Le son de la maison (llm/son-outil.ts) : l'API de la machine du son, rien d'autre dans la maison.
  "regler_son",
  // Les pièces d'Igor (llm/pieces-outils.ts) : elles ne touchent à rien ; un bouton ⚡ est revérifié au toucher.
  "montrer", "demander_choix", "proposer", "remplir_formulaire",
  // Les passages du mur (llm/mur-outils.ts) : le réglage de CE mur, rien d'autre dans la maison.
  "regler_passages_mur",
  // Commander le mur (llm/mur-outils.ts, L7) : le propriétaire seulement, depuis son téléphone personnel ; chez lui, clé en place.
  "mur_afficher",
  // Le mode discussion (llm/discussion-outil.ts) : l'appareil de l'oreille seulement (TurnPolicy.discussion).
  "mode_discussion",
]);
const WIDE_TARGETS = ["area_id", "device_id", "label_id", "floor_id"];

const NOT_HERE = "NOTHING was done. This request comes from a paired device (a phone, a car), and this is refused from a device, whatever is answered next. Say so plainly: it is done on the site, behind the security key, or at home. Do not try another way.";

/** The protected list, and what of it could not be read: a list half understood protects nothing. */
export function parseProtected(list: string | undefined): { entities: ReadonlySet<string>; rejected: string[] } {
  const entries = (list ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return { entities: new Set(entries.filter((e) => ID.test(e))), rejected: entries.filter((e) => !ID.test(e)) };
}

/** La liste protégée en vigueur, posée par llm/tool-handler.ts (setProtectedEntities), lue par llm/pieces-outils.ts. */
let protegeesEnVigueur: ReadonlySet<string> = parseProtected(process.env.DEVICE_PROTECTED_ENTITIES).entities;
export function setProtegeesEnVigueur(s: ReadonlySet<string>): void {
  protegeesEnVigueur = s;
}
export const protegeesActuelles = (): ReadonlySet<string> => avecAlarme(protegeesEnVigueur);

function ids(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : value === undefined || value === null ? [] : [value];
  return list.map((e) => String(e).trim().toLowerCase()).filter(Boolean);
}

/** Is this tool one of a device turn's, whatever its arguments? (The list sent to the model.) */
export function isDeviceTool(name: string): boolean {
  return DEVICE_TOOLS.has(name);
}

/** Why this tool call is refused in a device turn, or undefined. */
export function deviceToolRefusal(name: string, input: Record<string, unknown>, reach: DeviceReach, protectedEntities: ReadonlySet<string>): string | undefined {
  if (!DEVICE_TOOLS.has(name)) return NOT_HERE;
  if (name === "call_service") return deviceCallRefusal(input, reach, protectedEntities);
  if (name === "get_state" || name === "get_history") {
    const asked = ids(input.entity_id);
    if (asked.length === 0 || asked.some((e) => !ID.test(e) || !reach.mayRead(e))) return NOT_HERE;
  }
  if (name === "get_statistics") {
    const asked = ids(input.entity_ids);
    if (asked.length === 0 || asked.some((e) => !ID.test(e) || !reach.mayRead(e))) return NOT_HERE;
  }
  return undefined;
}

/** Why this call_service is refused in a device turn, or undefined. */
export function deviceCallRefusal(input: Record<string, unknown>, reach: DeviceReach, protectedEntities: ReadonlySet<string>): string | undefined {
  const domain = String(input.domain ?? "").trim().toLowerCase();
  const service = String(input.service ?? "").trim().toLowerCase();
  if (!/^[a-z_]+$/.test(domain) || !/^[a-z0-9_]+$/.test(service)) return NOT_HERE;
  if (input.data !== undefined && input.data !== null && (typeof input.data !== "object" || Array.isArray(input.data))) return NOT_HERE;
  const data = (input.data ?? {}) as Record<string, unknown>;
  // Everything named must be at the one place the role is asked about: nothing aimed through the data.
  if ("entity_id" in data || "target" in data || "entities" in data || "snapshot_entities" in data || WIDE_TARGETS.some((k) => k in data)) return NOT_HERE;
  // Les mises à jour ont leur seul chemin (site/app-maj.ts) : jamais par un tour d'Igor.
  if (domain === "update") return NOT_HERE;
  const named = ids(input.entity_id);
  if (named.some((e) => e.startsWith("update."))) return NOT_HERE;
  if (named.length === 0 || named.some((e) => !ID.test(e) || (!reach.sansProtegees && protectedEntities.has(e)))) return NOT_HERE;
  return reach.mayCall(`${domain}.${service}`, named) ? undefined : NOT_HERE;
}

/**
 * Une scène depuis un appareil (0.96.1, décision de l'utilisateur du 16 décembre 2026) : `scene.turn_on` seulement,
 * et seulement quand l'appareil pourrait régler LUI-MÊME chaque chose que la scène règle (lue chez Home Assistant,
 * `attributes.entity_id`) : un genre que la porte des applications permet (SERVICES_SCENE, jamais un script, une
 * autre scène, un lecteur, une serrure ou l'alarme), dans son rôle, hors de la liste protégée, et pour CHAQUE service
 * qui produit un état que la scène peut remettre (allumer ET éteindre, ouvrir ET fermer, mode du chauffage…). Igor ne
 * fait donc jamais plus par une scène que l'appareil ne pourrait faire chose par chose ; une action lourde
 * (site/mur/lourdes.ts : portail, garage, machine…) parmi elles renvoie au chemin ordinaire (bouton ⚡ ou refus). `scene.apply`, `scene.create`, les scripts et les
 * automatisations restent refusés. Une scène illisible, vide ou trop grande : refusée.
 */
// Un lecteur n'y est pas : remettre son état peut relancer une lecture (`play_media`, exclu des appareils).
const ON_OFF = ["turn_on", "turn_off"];
export const SERVICES_SCENE: Readonly<Record<string, readonly string[]>> = {
  light: ON_OFF, switch: ON_OFF, input_boolean: ON_OFF, fan: [...ON_OFF, "set_percentage", "set_preset_mode"], humidifier: [...ON_OFF, "set_humidity", "set_mode"],
  cover: ["open_cover", "close_cover", "set_cover_position", "set_cover_tilt_position"],
  climate: [...ON_OFF, "set_temperature", "set_hvac_mode", "set_preset_mode", "set_fan_mode"],
  input_select: ["select_option"], select: ["select_option"], input_number: ["set_value"], vacuum: ["start", "stop", "pause", "return_to_base"],
};

/** Chaque (service, entité) qu'une scène peut produire, pour le contrôle des actions lourdes ; membres déjà acceptés par sceneRefusal. */
export function appelsDeScene(membres: ReadonlyArray<readonly unknown[] | undefined>): { service: string; entite: string }[] {
  const out: { service: string; entite: string }[] = [];
  for (const m of membres) for (const brut of m ?? []) {
    if (typeof brut !== "string") continue;
    const e = brut.trim().toLowerCase(), d = e.slice(0, e.indexOf("."));
    for (const s of SERVICES_SCENE[d] ?? []) out.push({ service: `${d}.${s}`, entite: e });
  }
  return out;
}
export const SCENES_MAX = 5;
export const MEMBRES_MAX = 60;

/** Les scènes d'un `scene.turn_on` d'appareil bien formé, ou undefined (ce n'en est pas un). */
export function scenesDemandees(input: Record<string, unknown>): string[] | undefined {
  const domain = String(input.domain ?? "").trim().toLowerCase();
  const service = String(input.service ?? "").trim().toLowerCase();
  if (domain !== "scene" || service !== "turn_on") return undefined;
  if (input.data !== undefined && input.data !== null) {
    if (typeof input.data !== "object" || Array.isArray(input.data)) return undefined;
    const cles = Object.keys(input.data);
    const t = (input.data as Record<string, unknown>).transition;
    if (cles.some((k) => k !== "transition") || (t !== undefined && (typeof t !== "number" || !(t >= 0 && t <= 300)))) return undefined;
  }
  const named = ids(input.entity_id).map((e) => e.trim().toLowerCase());
  if (named.length === 0 || named.length > SCENES_MAX || named.some((e) => !ID.test(e) || !e.startsWith("scene."))) return undefined;
  return [...new Set(named)];
}

/** Pourquoi ces scènes sont refusées à l'appareil, ou undefined. `membres[i]` : ce que règle `scenes[i]` (undefined : illisible). */
export function sceneRefusal(scenes: readonly string[], membres: ReadonlyArray<readonly unknown[] | undefined>, reach: DeviceReach, protectedEntities: ReadonlySet<string>): string | undefined {
  if (scenes.length === 0 || scenes.length !== membres.length) return NOT_HERE;
  for (let i = 0; i < scenes.length; i++) {
    if (!reach.sansProtegees && protectedEntities.has(scenes[i])) return NOT_HERE;
    const m = membres[i];
    if (!m || m.length === 0 || m.length > MEMBRES_MAX) return NOT_HERE;
    for (const brut of m) {
      if (typeof brut !== "string") return NOT_HERE;
      const e = brut.trim().toLowerCase();
      if (!ID.test(e) || (!reach.sansProtegees && protectedEntities.has(e))) return NOT_HERE;
      const d = e.slice(0, e.indexOf("."));
      if (!Object.hasOwn(SERVICES_SCENE, d) || SERVICES_SCENE[d].some((s) => !reach.mayCall(`${d}.${s}`, [e]))) return NOT_HERE;
    }
  }
  return undefined;
}

const UPDATE_REFUSAL = "NOTHING was done. Home Assistant updates (update.*) are never installed, skipped or automated by Igor, whatever is answered next. Say so plainly: updates are done on the screen « Mises à jour », with a confirmation. Do not try another way.";
const UPDATE_SERVICE = /^update\.(install|skip|clear_skipped)$/;

/** Un service de mise à jour quelque part dans une configuration d'automatisation (`service` ou `action`, à toute profondeur). */
function appelleUpdate(v: unknown, profondeur = 0): boolean {
  if (!v || typeof v !== "object") return false;
  // Trop profond pour être lu : refusé plutôt que deviné.
  if (profondeur > 40) return true;
  if (Array.isArray(v)) return v.some((x) => appelleUpdate(x, profondeur + 1));
  return Object.entries(v as Record<string, unknown>).some(([k, x]) =>
    (k === "service" || k === "action") && typeof x === "string" ? UPDATE_SERVICE.test(x.trim().toLowerCase()) : appelleUpdate(x, profondeur + 1));
}

/**
 * Les mises à jour de Home Assistant (update.*) ne s'installent jamais par un tour d'Igor, d'où
 * qu'il vienne (appareil, navigateur, tâche planifiée, Assist) : le seul chemin est l'écran
 * « Mises à jour » (site/app-maj.ts), avec confirmation et journal. Ni par call_service, ni par
 * une automatisation qu'Igor écrirait pour le faire plus tard. Rend le refus, ou undefined.
 */
export function updateRefusal(name: string, input: Record<string, unknown>): string | undefined {
  if (name === "create_automation" || name === "update_automation") return appelleUpdate(input) ? UPDATE_REFUSAL : undefined;
  if (name !== "call_service") return undefined;
  const domain = String(input.domain ?? "").trim().toLowerCase();
  const service = String(input.service ?? "").trim().toLowerCase();
  const data = input.data && typeof input.data === "object" && !Array.isArray(input.data) ? (input.data as Record<string, unknown>) : {};
  const target = data.target && typeof data.target === "object" && !Array.isArray(data.target) ? (data.target as Record<string, unknown>) : {};
  const named = [...ids(input.entity_id), ...ids(data.entity_id), ...ids(target.entity_id)];
  return domain === "update" || service.startsWith("update.") || named.some((e) => e.startsWith("update.")) ? UPDATE_REFUSAL : undefined;
}

/** The call as it is sent once allowed: exactly what was checked, not the model's own spelling of it. */
export function normalizedCall(input: Record<string, unknown>): Record<string, unknown> {
  return { ...input, domain: String(input.domain ?? "").trim().toLowerCase(), service: String(input.service ?? "").trim().toLowerCase(), entity_id: ids(input.entity_id), data: input.data ?? {} };
}

/** A tool's result with every listed thing the role does not read taken out (get_entities, search_entities). */
export function onlyReadable(result: unknown, reach: DeviceReach): unknown {
  if (Array.isArray(result)) {
    return result
      .filter((item) => !(item && typeof item === "object" && typeof (item as { entity_id?: unknown }).entity_id === "string" && !reach.mayRead((item as { entity_id: string }).entity_id)))
      .map((item) => onlyReadable(item, reach));
  }
  if (result && typeof result === "object") return Object.fromEntries(Object.entries(result).map(([k, v]) => [k, onlyReadable(v, reach)]));
  return result;
}
