/**
 * What a role's screens show: the views it opens, and every entity their
 * cards name. A device that is not an administrator (the tablet of switches)
 * reads and drives exactly that, so a card added to its view is all it takes
 * to give it one more lamp, and nothing else ever.
 */
import type { Role } from "./roles.js";
import type { Dashboard } from "./router.js";

/** The kinds of Home Assistant things a card may name. Anything else that looks like "a.b" is not an entity. */
const DOMAINS = new Set([
  "light", "switch", "fan", "cover", "climate", "media_player", "vacuum", "humidifier", "input_boolean", "input_select",
  "input_number", "input_button", "button", "scene", "script", "sensor", "binary_sensor", "weather", "camera", "lock",
  "alarm_control_panel", "person", "device_tracker", "select", "number", "siren", "valve", "timer", "automation",
]);
const ENTITY = /^([a-z_]+)\.[a-z0-9_]+$/;
/** Where a card names things it does not show: when to appear, what a touch does elsewhere. */
const NOT_SHOWN = new Set(["conditions", "visibility", "tap_action", "hold_action", "double_tap_action", "state_filter"]);

/** The views of a dashboard this role sees: all of them, or those its `views` names, in the dashboard's order. */
export function viewsOf(dashboard: Dashboard, role: Role): unknown[] {
  if (!role.views) return dashboard.views;
  return dashboard.views.filter((v) => {
    const path = v && typeof v === "object" ? (v as { path?: unknown }).path : undefined;
    return typeof path === "string" && role.views!.includes(path);
  });
}

/** Every entity id named anywhere in the role's views of its dashboards. */
export function entitiesShown(dashboards: ReadonlyMap<string, Dashboard>, role: Role): Set<string> {
  const found = new Set<string>();
  const walk = (node: unknown): void => {
    if (typeof node === "string") {
      const m = ENTITY.exec(node);
      if (m && DOMAINS.has(m[1])) found.add(node);
    } else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) if (!NOT_SHOWN.has(k)) walk(v);
  };
  for (const name of role.dashboards) {
    const dashboard = dashboards.get(name);
    if (dashboard) viewsOf(dashboard, role).forEach(walk);
  }
  return found;
}
