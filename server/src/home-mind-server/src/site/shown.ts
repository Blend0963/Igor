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

/**
 * What comes with a thing shown, so that its sheet works: a vacuum's cleaning mode
 * (sweeping, mopping, both), which Home Assistant keeps in a select of the same name
 * (`select.<name>_cleaning_mode`, the Dreame integration). Nothing else.
 */
function companions(id: string): string[] {
  return id.startsWith("vacuum.") ? [`select.${id.slice("vacuum.".length)}_cleaning_mode`] : [];
}

/** Every entity id named anywhere in the role's views of its dashboards, and their companions. */
export function entitiesShown(dashboards: ReadonlyMap<string, Dashboard>, role: Role): Set<string> {
  const found = new Set<string>();
  const walk = (node: unknown): void => {
    if (typeof node === "string") {
      const m = ENTITY.exec(node);
      if (m && DOMAINS.has(m[1])) {
        found.add(node);
        for (const c of companions(node)) found.add(c);
      }
    } else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) if (!NOT_SHOWN.has(k)) walk(v);
  };
  for (const name of role.dashboards) {
    const dashboard = dashboards.get(name);
    if (dashboard) viewsOf(dashboard, role).forEach(walk);
  }
  return found;
}

/**
 * The favourites a role's views offer (igor-music-card): each one as
 * player + media + kind, exactly as written. A device that is not an
 * administrator may start those and nothing else: never an address of its
 * own choosing, which Home Assistant would fetch from inside the house.
 */
export function favoritesShown(dashboards: ReadonlyMap<string, Dashboard>, role: Role): Set<string> {
  const found = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== "object") return;
    const card = node as { type?: unknown; players?: unknown; favorites?: unknown };
    if (card.type === "custom:igor-music-card" && Array.isArray(card.players) && Array.isArray(card.favorites)) {
      const players = card.players.filter((p): p is string => typeof p === "string" && /^media_player\.[a-z0-9_]+$/.test(p));
      for (const f of card.favorites) {
        const fav = f && typeof f === "object" ? (f as { media_id?: unknown; media_type?: unknown }) : {};
        if (typeof fav.media_id !== "string" || !fav.media_id || fav.media_id.length > 300) continue;
        const kind = typeof fav.media_type === "string" && fav.media_type ? fav.media_type : "music";
        for (const p of players) found.add(favoriteKey(p, fav.media_id, kind));
      }
    }
    for (const [k, v] of Object.entries(node)) if (!NOT_SHOWN.has(k)) walk(v);
  };
  for (const name of role.dashboards) {
    const dashboard = dashboards.get(name);
    if (dashboard) viewsOf(dashboard, role).forEach(walk);
  }
  return found;
}

export const favoriteKey = (player: string, media: string, kind: string): string => JSON.stringify([player, media, kind]);

/**
 * The favourite a play request names, or undefined: one player, and data
 * holding only the media and its kind (media_player.play_media, or Music
 * Assistant's own play_media, which the site's card tries first).
 */
export function favoriteAsked(service: string, entities: readonly string[], data: Record<string, unknown>): string | undefined {
  if (entities.length !== 1) return undefined;
  const keys = Object.keys(data).sort().join(",");
  if (service === "media_player.play_media" && keys === "media_content_id,media_content_type") {
    const { media_content_id: id, media_content_type: kind } = data;
    return typeof id === "string" && typeof kind === "string" ? favoriteKey(entities[0], id, kind) : undefined;
  }
  if (service === "music_assistant.play_media" && (keys === "media_id" || keys === "media_id,media_type")) {
    const { media_id: id, media_type: kind = "music" } = data;
    return typeof id === "string" && typeof kind === "string" ? favoriteKey(entities[0], id, kind) : undefined;
  }
  return undefined;
}
