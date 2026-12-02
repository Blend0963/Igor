/**
 * A turn of Igor asked by a paired device (a phone, a head unit: site/devices.ts).
 *
 * A person on the site passed the portal and its security key; a device only
 * proved it is the device, and a phone can be stolen unlocked. So in such a
 * turn Igor refuses, with no confirmation offered, what opens or disarms the
 * house, changes its configuration, runs a command, or would make him do any
 * of that later on his own. Refused here means refused in the handler, not
 * only left out of the tool list: a model that asks anyway gets nothing.
 *
 * The alarm of a house is not always an alarm_control_panel (it can be a plain
 * input_boolean): the owner names such things in DEVICE_PROTECTED_ENTITIES,
 * and no device turn touches them, however the call is written.
 */

const ID = /^[a-z_]+\.[a-z0-9_]+$/;

/** Whole domains a device turn never calls. */
const REFUSED_DOMAINS = new Set([
  "lock", "alarm_control_panel", "automation", "nives", "hassio", "shell_command", "python_script", "pyscript", "rest_command", "command_line",
  "recorder", "backup", "system_log", "logger", "androidtv", "group", "homeassistant_alerts", "update", "person", "zone", "frontend", "config",
]);
/** Services refused in domains otherwise open. */
const REFUSED_SERVICES = new Set([
  "homeassistant.restart", "homeassistant.stop", "homeassistant.reload_all", "homeassistant.reload_core_config", "homeassistant.reload_config_entry",
  "homeassistant.reload_custom_templates", "homeassistant.set_location", "homeassistant.check_config", "homeassistant.save_persistent_states",
  "scene.apply", "scene.create", "scene.delete", "scene.reload", "script.reload", "input_boolean.reload",
]);
const WIDE_TARGETS = ["area_id", "device_id", "label_id", "floor_id"];
const DEVICE_REFUSED_TOOLS = new Set(["create_automation", "update_automation", "delete_automation", "write_config_file", "run_on_sandbox", "run_code", "use_connector", "notify_when"]);

const NOT_HERE = "NOTHING was done. This request comes from a paired device (a phone, a car), and this is refused from a device, whatever is answered next. Say so plainly: it is done on the site, behind the security key, or at home. Do not try another way.";

export function parseProtected(list: string | undefined): ReadonlySet<string> {
  return new Set((list ?? "").split(",").map((e) => e.trim().toLowerCase()).filter((e) => ID.test(e)));
}

function ids(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : value === undefined || value === null ? [] : [value];
  return list.map((e) => String(e).trim().toLowerCase()).filter(Boolean);
}

/** Why this tool is withheld from a device turn, or undefined. */
export function deviceToolRefusal(name: string, input: Record<string, unknown> = {}): string | undefined {
  if (DEVICE_REFUSED_TOOLS.has(name)) return NOT_HERE;
  // A reminder is only words sent later; a task is Igor acting later, with nobody and no device mark.
  if (name === "schedule_task" && input.kind !== "reminder") return NOT_HERE;
  return undefined;
}

/** Why this call_service is refused in a device turn, or undefined. */
export function deviceCallRefusal(input: Record<string, unknown>, protectedEntities: ReadonlySet<string>): string | undefined {
  const domain = String(input.domain ?? "").trim().toLowerCase();
  const service = String(input.service ?? "").trim().toLowerCase();
  if (!/^[a-z_]+$/.test(domain) || !/^[a-z0-9_]+$/.test(service)) return NOT_HERE;
  if (REFUSED_DOMAINS.has(domain) || REFUSED_SERVICES.has(`${domain}.${service}`)) return NOT_HERE;
  const data = (input.data && typeof input.data === "object" && !Array.isArray(input.data) ? input.data : {}) as Record<string, unknown>;
  const target = (data.target && typeof data.target === "object" && !Array.isArray(data.target) ? data.target : {}) as Record<string, unknown>;
  // What cannot be seen through is not vouched for.
  if (WIDE_TARGETS.some((k) => k in data || k in target)) return NOT_HERE;
  const named = [...ids(input.entity_id), ...ids(data.entity_id), ...ids(target.entity_id)];
  // A script run by its own name names itself.
  if (domain === "script" && !["turn_on", "turn_off", "toggle"].includes(service)) named.push(`script.${service}`);
  if (named.length === 0) return NOT_HERE;
  if (named.some((e) => e === "all" || e === "none" || !ID.test(e) || protectedEntities.has(e))) return NOT_HERE;
  return undefined;
}
