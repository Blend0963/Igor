/**
 * Which tools a turn may use, beyond its conversation style.
 *
 * Two rules, enforced twice (the tool list sent to the model, and the handler
 * itself, so a model that names a tool it was not offered gets nothing):
 *
 * - CONFIG_EDITS decides how far Igor may change the configuration: "off"
 *   (read only), "automations" (the automation tools, the default) or "yaml"
 *   (also write_config_file).
 * - An UNATTENDED turn (a scheduled task, the morning briefing, an AI Task
 *   request from Home Assistant: nobody is there to answer) never gets a tool
 *   whose safety rests on a person confirming, nor one that makes Igor act
 *   again later or send things out on its own. Before 0.9.3 such a turn could
 *   preview a change in one run and "confirm" it in the next.
 */

import { isDeviceTool } from "./device-turn.js";

export type ConfigEdits = "off" | "automations" | "yaml";

const AUTOMATION_WRITE_TOOLS = new Set(["create_automation", "update_automation", "delete_automation"]);

/** Tools that only make sense with a person there to confirm, or that act again later. */
const NEEDS_A_PERSON = new Set([
  ...AUTOMATION_WRITE_TOOLS,
  // Les pièces d'Igor (llm/pieces-outils.ts) : il faut un écran et quelqu'un devant.
  "montrer", "demander_choix", "proposer", "remplir_formulaire",
  "write_config_file",
  "forget_memory",
  "schedule_task",
  "cancel_scheduled_task",
  "notify_when",
  "use_connector",
  "run_on_sandbox",
  // The phone: a call, a text, an answer to a notification (llm/phone-tools.ts).
  "phone_appeler",
  "phone_sms",
  "phone_notifications",
  // Le son de la maison (llm/son-outil.ts) : seulement quand quelqu'un le demande.
  "regler_son",
  // Les passages du mur (llm/mur-outils.ts) : une demande du mur, quelqu'un devant.
  "regler_passages_mur",
  // Commander le mur d'ailleurs (llm/mur-outils.ts) : le propriétaire, là, qui le demande.
  "mur_afficher",
  // Le mode discussion de l'oreille (llm/discussion-outil.ts) : quelqu'un qui parle, là.
  "mode_discussion",
]);

let configEdits: ConfigEdits = "automations";

export function setConfigEdits(value: ConfigEdits): void {
  configEdits = value;
}

export function getConfigEdits(): ConfigEdits {
  return configEdits;
}

/** Tools only a "code" thread may use; a classic Igor thread never gets them. */
const CODE_ONLY_TOOLS = new Set(["run_on_sandbox", "run_code", "use_connector", "write_config_file"]);

export interface TurnPolicy {
  unattended?: boolean;
  /** false = classic Igor thread: no code/sandbox tools. undefined = not a panel thread. */
  codeMode?: boolean;
  /** A thread without long-term memory (thread_memory "off"): nothing to forget. */
  noMemory?: boolean;
  /** Asked by a paired device: only the short list of a device turn's tools (llm/device-turn.ts). */
  fromDevice?: boolean;
  /** Asked by a paired device that can listen to the music around it (llm/musique-outil.ts). */
  ecouteMusique?: boolean;
  /**
   * The turn of a person who may read their own watch's health log (llm/sante-outils.ts): their
   * `phone: "tout"` phone, or their own thread on the site. Never Assist, EAR, a wall, a tablet, a car, a task.
   */
  sante?: boolean;
  /**
   * The turn of a person whose notes Igor may reach (llm/notes-outils.ts): their own thread on the site,
   * or their `phone: "tout"` phone. Never Assist, EAR, a wall, a tablet, a car, a task.
   */
  notes?: boolean;
  /**
   * The turn of a person whose calendar Igor may reach (llm/agenda-outils.ts): the same audience as the notes
   * (their own thread on the site, their `phone: "tout"` phone), plus a scheduled task, which only reads.
   * Never Assist or EAR: the house's voice is filed under the owner, whoever speaks.
   */
  agenda?: boolean;
  /**
   * The turn of a person whose phones Igor may send « rentrer » (llm/montre-rentrer-outil.ts): the same
   * audience as the notes (`notesPour`). Never Assist, EAR, a wall, a tablet, a car, a task.
   */
  rentrer?: boolean;
  /**
   * The turn may set the house's sound (llm/son-outil.ts): a device whose EFFECTIVE role has `son`, a site
   * person whose role has `son` or who is Igor's owner, Assist and EAR (the house's own voice), the owner's panel.
   */
  son?: boolean;
  /**
   * A device turn whose phone may guide the car (llm/voiture-outils.ts): a head unit (`vehicle`) or a person's own
   * `phone: "tout"`, with an owner. Never a tablet nor a wall.
   */
  voiture?: boolean;
  /**
   * La voix de la maison (llm/discussion-outil.ts) : l'appareil de rôle `oreille`, ou Assist dit. Seulement alors
   * `mode_discussion` est offert.
   */
  discussion?: boolean;
  /**
   * Le mode invité (site/maison/invite.ts) ou une voix non reconnue à la maison (memory/qui-parle.ts) : seulement les
   * outils sûrs de la maison (INVITE_TOOLS), aucune donnée personnelle, aucune mémoire.
   */
  invite?: boolean;
}

/**
 * Ce qu'un tour d'invité garde : lire et commander la maison (call_service limité aux domaines de INVITE_DOMAINES
 * par le gestionnaire), le web et les sources publiques, les pièces de l'écran. Ni agenda, ni notes, ni santé, ni
 * messages, ni téléphone, ni voiture, ni position, ni trajets depuis la maison, ni mémoire, ni tâche planifiée.
 */
export const INVITE_TOOLS: ReadonlySet<string> = new Set([
  "call_service", "get_state", "get_entities", "search_entities", "get_history", "get_statistics",
  "web_search", "actualites", "bourse", "lire_article",
  "montrer", "demander_choix", "proposer", "remplir_formulaire",
  "mode_discussion",
]);
/** Les domaines qu'un invité commande (croquis 167, M6) : lumières, volets, musique, ventilateur, scènes. */
export const INVITE_DOMAINES: ReadonlySet<string> = new Set(["light", "cover", "media_player", "fan", "scene"]);
/** Ce qu'un invité peut LIRE (relecture du lot maison) : ce qu'il commande, plus le chauffage et la météo. Jamais l'alarme, les serrures, les personnes ni leur position. */
export const INVITE_LECTURE: ReadonlySet<string> = new Set([...INVITE_DOMAINES, "climate", "weather"]);
/** Vrai si un invité peut lire cette entité (par son domaine). */
export function inviteLit(entityId: unknown): boolean {
  return typeof entityId === "string" && INVITE_LECTURE.has(entityId.trim().toLowerCase().split(".")[0] ?? "");
}

/** The car's tools (llm/home-tools.ts, llm/voiture-outils.ts). */
const CAR_TOOLS = new Set(["car_navigate", "car_trip_status", "car_find_nearby", "car_add_stop", "car_note_symptom"]);

/** The notes (llm/notes-outils.ts): only for the person asking, in their own conversation. */
const NOTES_TOOLS = new Set(["notes_chercher", "notes_lire", "notes_creer", "notes_ajouter", "liste_ajouter", "liste_cocher"]);
/** Tous les outils de l'agenda (llm/agenda-outils.ts). */
const AGENDA_TOOLS = new Set(["agenda_lire", "agenda_chercher", "agenda_ajouter", "agenda_deplacer", "agenda_modifier", "agenda_supprimer"]);
/** Les outils de l'agenda qui écrivent (llm/agenda-outils.ts). */
const AGENDA_ECRITURE = new Set(["agenda_ajouter", "agenda_deplacer", "agenda_modifier", "agenda_supprimer"]);

/** The watch's health log (llm/sante-outils.ts): read only for the person asking, in their own conversation. */
const SANTE_TOOLS = new Set(["lire_sante", "lire_activites"]);

/** Why a tool is not available in this turn, or undefined when it is. */
export function toolRefusal(name: string, turn: TurnPolicy = {}): string | undefined {
  if (turn.invite && !INVITE_TOOLS.has(name)) {
    return "Mode invité, ou voix non reconnue : rien de personnel ici (agenda, notes, santé, messages, téléphone, position, mémoire), seulement les lumières, les volets, la musique et les scènes. NOTHING was done: say so plainly and briefly.";
  }
  if (name === "write_config_file" && configEdits !== "yaml") {
    return "Writing configuration files is turned off in the add-on options (config_edits). Tell the user the exact lines to change instead.";
  }
  if (AUTOMATION_WRITE_TOOLS.has(name) && configEdits === "off") {
    return "Changing automations is turned off in the add-on options (config_edits). Tell the user what to change instead.";
  }
  if (turn.noMemory && name === "forget_memory") {
    return "This chat thread has no long-term memory: memories are kept and forgotten by voice (Assist).";
  }
  // Les commandes sur la machine de code : seulement un fil en mode Code (codeMode === true). Une porte qui
  // ne dit rien (Assist, l'ancienne API, une tâche) ne les reçoit pas, même si le modèle les nomme.
  if (turn.codeMode === false && CODE_ONLY_TOOLS.has(name)) {
    return "This is a classic Igor thread (mode Igor): code and sandbox tools are only available in mode Code.";
  }
  if (name === "run_on_sandbox" && turn.codeMode !== true) {
    return "Commands on the code machine are only available in a thread in mode Code.";
  }
  if (CAR_TOOLS.has(name) && (turn.fromDevice || name === "car_note_symptom") && !turn.voiture) {
    return "The car's guidance is only for a head unit or the driver's own phone: not available from this device.";
  }
  if (name === "ecouter_musique" && !turn.ecouteMusique) {
    return "Only a paired device (a phone, a car) can listen to the music around it: this tool is not available here.";
  }
  if (SANTE_TOOLS.has(name) && (!turn.sante || turn.unattended || turn.fromDevice)) {
    return "The watch's health log is only read for the person asking, from their own phone or their own thread on the site: not available here.";
  }
  // B2 : Deezer sur l'autoradio de la personne (llm/autoradio-deezer-outil.ts), même public que « rentrer ».
  if (name === "autoradio_deezer" && (!turn.rentrer || turn.unattended || turn.fromDevice)) {
    return "The car's music is only for the person asking, from their own phone or their own thread on the site: not available here.";
  }
  // Le PC (llm/pc-outils.ts) : lire son état, le verrouiller ; même public que « rentrer ».
  if ((name === "pc_etat" || name === "pc_verrouiller") && (!turn.rentrer || turn.unattended || turn.fromDevice)) {
    return "The person's computer is only reachable for the person asking, from their own phone or their own thread on the site: not available here.";
  }
  if (name === "montre_rentrer" && (!turn.rentrer || turn.unattended || turn.fromDevice)) {
    return "Going home with the watch is only for the person asking, from their own phone or their own thread on the site: not available here.";
  }
  // Les musiques reconnues (llm/musiques-reconnues-outil.ts) : lecture seule, au même public que les notes.
  if (name === "musiques_reconnues" && (!turn.notes || turn.unattended || turn.fromDevice)) {
    return "Recognised songs are only reachable for the person asking, from their own phone or their own thread on the site: not available here.";
  }
  if (NOTES_TOOLS.has(name) && (!turn.notes || turn.unattended || turn.fromDevice)) {
    return "Notes are only reachable for the person asking, from their own phone or their own thread on the site: not available here.";
  }
  // L'agenda (llm/agenda-outils.ts) : la personne du tour seulement ; une tâche planifiée le lit, n'y écrit jamais.
  if (AGENDA_TOOLS.has(name) && !turn.agenda && !turn.unattended) {
    return "The calendar is only reachable for the person asking, from their own phone or their own thread on the site: not available here.";
  }
  if (turn.unattended && AGENDA_ECRITURE.has(name)) {
    return "Nobody is here to decide: the calendar is only read in this run. Report what should be changed instead.";
  }
  // Le son de la maison (llm/son-outil.ts) : le même droit que les routes /son.
  if (name === "regler_son" && !turn.son) {
    return "This turn has no right to set the house's sound (the role lacks `son`): nothing was changed. Say so plainly.";
  }
  if (name === "mode_discussion" && !turn.discussion) {
    return "Discussion mode is only for the house's own voice (its microphone): not available here.";
  }
  if (turn.fromDevice && !isDeviceTool(name)) {
    return "This request comes from a paired device: this tool is not available to a device.";
  }
  if (turn.unattended && NEEDS_A_PERSON.has(name)) {
    return "This run has nobody to confirm with (a scheduled task or an automatic request), so this tool is not available. Report what should be done instead; the user can ask for it in a conversation.";
  }
  return undefined;
}

export function filterTools<T extends { name: string }>(tools: T[], turn: TurnPolicy = {}): T[] {
  return tools.filter((t) => !toolRefusal(t.name, turn));
}
