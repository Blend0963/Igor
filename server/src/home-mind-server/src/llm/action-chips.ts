import type { EntityState } from "../ha/client.js";

/**
 * What a turn really did in the house, shown in the panel as small chips
 * above the answer ("Salon · éteint", "Rappel · samedi 18 octobre 07:00").
 *
 * They are built from the tool calls that succeeded, never from the model's
 * words: a reply that says "c'est éteint" without acting shows no chip.
 */
export interface ActionChip {
  /**
   * on: something is now on/open; off: off/closed/locked; set: anything else; reminder; automation;
   * musique: the asking device must listen to the music and recognise it (llm/musique-outil.ts).
   */
  kind: "on" | "off" | "set" | "reminder" | "automation" | "musique";
  label: string;
}

/** Most chips one turn shows; a scene turning off thirty lights stays readable. */
export const MAX_CHIPS = 12;

const STATE_WORDS: Record<string, [string, ActionChip["kind"]]> = {
  on: ["allumé", "on"],
  off: ["éteint", "off"],
  open: ["ouvert", "on"],
  opening: ["s'ouvre", "on"],
  closed: ["fermé", "off"],
  closing: ["se ferme", "off"],
  locked: ["verrouillé", "off"],
  unlocked: ["déverrouillé", "on"],
  playing: ["en lecture", "on"],
  paused: ["en pause", "off"],
  idle: ["à l'arrêt", "off"],
  cleaning: ["nettoie", "on"],
  docked: ["à sa base", "off"],
  returning: ["rentre", "set"],
  heat: ["chauffe", "on"],
  cool: ["refroidit", "on"],
  auto: ["auto", "set"],
};

/** The name given in Home Assistant: in the attributes, or as `name` once trimmed for the model (compact-state.ts). */
function nameOf(state: EntityState, names?: (id: string) => string | undefined): string {
  const name = state.attributes?.friendly_name ?? (state as { name?: unknown }).name;
  if (typeof name === "string" && name.trim()) return name.trim();
  return names?.(state.entity_id) ?? state.entity_id;
}

/** A service said in words, when Home Assistant reports no state to read. */
const SERVICE_WORDS: Record<string, [string, ActionChip["kind"]]> = {
  turn_on: ["allumé", "on"],
  turn_off: ["éteint", "off"],
  toggle: ["basculé", "set"],
  open_cover: ["ouvert", "on"],
  close_cover: ["fermé", "off"],
  stop_cover: ["arrêté", "set"],
  set_cover_position: ["position réglée", "set"],
  media_play: ["lecture", "on"],
  media_pause: ["en pause", "off"],
  media_play_pause: ["lecture / pause", "set"],
  volume_set: ["volume réglé", "set"],
  select_source: ["source changée", "set"],
  set_temperature: ["consigne réglée", "set"],
  set_hvac_mode: ["mode réglé", "set"],
  set_percentage: ["vitesse réglée", "set"],
  start: ["démarré", "on"],
  pause: ["en pause", "off"],
  return_to_base: ["rentre", "set"],
  lock: ["verrouillé", "off"],
  unlock: ["déverrouillé", "on"],
  press: ["appuyé", "set"],
};

function stateChip(state: EntityState, names?: (id: string) => string | undefined): ActionChip {
  const known = STATE_WORDS[state.state];
  if (known) return { kind: known[1], label: `${nameOf(state, names)} · ${known[0]}` };
  const unit = state.attributes?.unit_of_measurement;
  const value = typeof unit === "string" && unit ? `${state.state} ${unit}` : state.state;
  return { kind: "set", label: `${nameOf(state, names)} · ${value}` };
}

/** An id without its kind, readable: « script.cafe » → « cafe ». */
const bare = (id: string) => (id.includes(".") ? id.slice(id.indexOf(".") + 1) : id).replace(/_/g, " ");

function targets(entityId: unknown, data: unknown): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string") v.split(",").forEach((s) => s.trim() && out.push(s.trim()));
    else if (Array.isArray(v)) v.forEach(add);
  };
  add(entityId);
  if (data && typeof data === "object") add((data as Record<string, unknown>).entity_id);
  return out;
}

/**
 * Chips for a successful call_service. Home Assistant answers with the states
 * the call changed; the ones the call aimed at are shown first. When it
 * reports nothing (a script, a state that changes a moment later), the call
 * itself is shown.
 */
export function chipsFromServiceCall(input: Record<string, unknown>, result: unknown, names?: (id: string) => string | undefined): ActionChip[] {
  const states = Array.isArray(result)
    ? (result as EntityState[])
    : result && typeof result === "object" && Array.isArray((result as { changed_states?: unknown }).changed_states)
      ? ((result as { changed_states: EntityState[] }).changed_states)
      : [];
  const aimed = targets(input.entity_id, input.data);
  const valid = states.filter((s) => s && typeof s.entity_id === "string" && typeof s.state === "string");
  const relevant = aimed.length && !aimed.includes("all")
    ? valid.filter((s) => aimed.includes(s.entity_id))
    : valid.filter((s) => s.entity_id.startsWith(`${String(input.domain)}.`));
  if (relevant.length) return relevant.slice(0, MAX_CHIPS).map((s) => stateChip(s, names));
  // Nothing reported (a script, a state that changes a moment later): what was aimed at, by its name, and the service in words.
  const service = String(input.service ?? "");
  const [word, kind] = SERVICE_WORDS[service] ?? [service === "turn_on" ? "lancé" : service.replace(/_/g, " "), "set" as const];
  const said = input.domain === "script" || input.domain === "scene" ? (service === "turn_on" ? "lancé" : word) : word;
  const sayKind = input.domain === "script" || input.domain === "scene" ? "set" : kind;
  if (!aimed.length) return [{ kind: sayKind, label: `${String(input.domain ?? "")} · ${said}` }];
  return aimed.slice(0, MAX_CHIPS).map((id) => ({ kind: sayKind, label: `${names?.(id) ?? bare(id)} · ${said}` }));
}

/** Chips for the other tools that change something, from their result. */
export function chipsFromTool(toolName: string, input: Record<string, unknown>, result: unknown): ActionChip[] {
  if (!result || typeof result !== "object") return [];
  const r = result as Record<string, unknown>;
  if (r.error || r.success !== true) return [];
  switch (toolName) {
    case "schedule_task": {
      const when = typeof r.when === "string" ? r.when : typeof r.next_run === "string" ? r.next_run : "";
      const label = r.kind === "task" ? "Tâche" : "Rappel";
      return [{ kind: "reminder", label: when ? `${label} · ${when}` : label }];
    }
    case "notify_when":
      return [{ kind: "reminder", label: `Alerte · ${typeof r.watching === "string" ? r.watching : String(input.entity_id ?? "")}` }];
    case "create_automation":
    case "update_automation":
    case "delete_automation": {
      if (r.confirmation_required || r.preview) return [];
      const verb = toolName === "create_automation" ? "créée" : toolName === "update_automation" ? "modifiée" : "supprimée";
      const name = typeof input.alias === "string" ? input.alias : typeof input.entity_id === "string" ? input.entity_id : "";
      return [{ kind: "automation", label: name ? `${name} · ${verb}` : `Automatisation ${verb}` }];
    }
    default:
      return [];
  }
}

/** Adds chips to the turn's list, without duplicates and within MAX_CHIPS. */
export function addChips(list: ActionChip[], chips: ActionChip[]): void {
  for (const chip of chips) {
    if (list.length >= MAX_CHIPS) return;
    const same = list.findIndex((c) => c.label.split(" · ")[0] === chip.label.split(" · ")[0] && c.kind !== "reminder");
    if (same >= 0 && chip.kind !== "reminder") list[same] = chip;
    else list.push(chip);
  }
}
