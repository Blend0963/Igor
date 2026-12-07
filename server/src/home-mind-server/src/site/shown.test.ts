import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { entitiesShown, favoriteAsked, favoriteKey, favoritesShown, viewsOf } from "./shown.js";
import type { Dashboard } from "./router.js";

// Shaped like igor-admin: each view one igor-wall card with columns.
const ADMIN: Dashboard = {
  title: "Igor",
  views: [
    { title: "Commandes", path: "commandes", type: "panel", cards: [{ type: "custom:igor-wall", columns: [{ cards: [{ grow: true, card: {
      type: "custom:igor-tiles-card", tiles: [
        { entity: "light.salon", name: "Salon", icon: "mdi:ceiling-light" },
        { entity: "scene.eteindre", name: "Tout éteindre", icon: "mdi:power" },
        { entity: "input_boolean.mode_cinema", name: "Cinéma" },
      ] } }] }] }] },
    { title: "Maison", path: "maison", type: "panel", cards: [{ type: "custom:igor-wall", columns: [{ cards: [
      { type: "custom:igor-facts-card", rows: [{ entity: "sensor.t", name: "température" }, { name: "lumières", count: ["light.cuisine"] }] },
      { type: "custom:igor-music-card", players: ["media_player.salon"], favorites: [{ name: "FIP", media_id: "deezer://playlist/1", icon: "mdi:radio" }] },
      { type: "custom:igor-mini-card", entity: "sensor.h", color: "var(--acc)" },
    ] }] }] },
  ],
};
const dashboards = new Map([["igor-admin", ADMIN]]);
const role = (extra: Record<string, unknown>) => parseRoles({ roles: [{ name: "r", device: true, dashboards: ["igor-admin"], ...extra }] })[0];

describe("what a role shows", () => {
  it("collects every entity id of the role's views", () => {
    expect([...entitiesShown(dashboards, role({ views: ["commandes"] }))].sort()).toEqual(["input_boolean.mode_cinema", "light.salon", "scene.eteindre"]);
  });
  it("other views do not count", () => {
    const shown = entitiesShown(dashboards, role({ views: ["commandes"] }));
    expect(shown.has("sensor.t")).toBe(false);
    expect(shown.has("media_player.salon")).toBe(false);
  });
  it("unknown view shows nothing", () => {
    expect(entitiesShown(dashboards, role({ views: ["absente"] })).size).toBe(0);
  });
  it("without views, every view of the role's dashboards counts", () => {
    expect([...entitiesShown(dashboards, role({}))].sort()).toEqual(["input_boolean.mode_cinema", "light.cuisine", "light.salon", "media_player.salon", "scene.eteindre", "sensor.h", "sensor.t"]);
  });
  it("a dashboard the role does not have counts for nothing", () => {
    expect(entitiesShown(dashboards, parseRoles({ roles: [{ name: "r", device: true, dashboards: ["igor-autre"] }] })[0]).size).toBe(0);
  });
  it("strings that are not entities are ignored", () => {
    const shown = entitiesShown(dashboards, role({}));
    for (const s of ["mdi:radio", "deezer://playlist/1", "FIP", "var(--acc)", "mdi:ceiling-light"]) expect(shown.has(s)).toBe(false);
    const odd: Dashboard = { views: [{ path: "x", cards: [{ type: "markdown", content: "fichier.txt", entity: "notadomain.thing" }] }] };
    expect(entitiesShown(new Map([["igor-admin", odd]]), role({})).size).toBe(0);
  });
  it("an entity named only in a condition or an action of a card is not shown", () => {
    const tricky: Dashboard = { views: [{ path: "commandes", cards: [
      { type: "conditional", conditions: [{ entity: "input_boolean.etat_de_l_alarme", state: "on" }], card: { type: "custom:igor-mini-card", entity: "sensor.t" } },
      { type: "custom:igor-tiles-card", tiles: [{ entity: "light.salon", tap_action: { action: "call-service", target: { entity_id: "lock.porte" } }, hold_action: { entity: "lock.porte" } }] },
      { type: "custom:igor-mini-card", entity: "sensor.h", visibility: [{ condition: "state", entity: "alarm_control_panel.maison" }] },
    ] }] };
    expect([...entitiesShown(new Map([["igor-admin", tricky]]), role({ views: ["commandes"] }))].sort()).toEqual(["light.salon", "sensor.h", "sensor.t"]);
  });
  it("a vacuum shown brings its cleaning mode (its select of the same name), and nothing else", () => {
    const robot: Dashboard = { views: [{ path: "commandes", cards: [
      { type: "custom:igor-tiles-card", tiles: [{ entity: "vacuum.robot", name: "Aspirateur" }] },
      { type: "custom:igor-tiles-card", tiles: [{ entity: "light.salon", tap_action: { entity: "vacuum.cache" } }] },
    ] }] };
    expect([...entitiesShown(new Map([["igor-admin", robot]]), role({ views: ["commandes"] }))].sort()).toEqual(["light.salon", "select.robot_cleaning_mode", "vacuum.robot"]);
  });
  it("a view without a path is never one of the role's views", () => {
    const noPath: Dashboard = { views: [{ title: "Sans chemin", cards: [{ entity: "light.x" }] }] };
    expect(viewsOf(noPath, role({ views: ["undefined"] }))).toEqual([]);
  });
  it("viewsOf keeps the role's views only, in the dashboard's order", () => {
    expect(viewsOf(ADMIN, role({ views: ["maison", "commandes"] })).map((v) => (v as { path: string }).path)).toEqual(["commandes", "maison"]);
    expect(viewsOf(ADMIN, role({})).length).toBe(2);
  });
});

describe("admin and views in the roles file", () => {
  const bad = (r: Record<string, unknown>) => () => parseRoles({ roles: [{ name: "x", groups: ["g"], ...r }] });
  it("are for device roles only", () => {
    expect(bad({ admin: true })).toThrow(/device/);
    expect(bad({ views: ["commandes"] })).toThrow(/device/);
  });
  it("cannot go together: an administrator sees everything", () => {
    expect(() => parseRoles({ roles: [{ name: "x", device: true, admin: true, views: ["commandes"] }] })).toThrow(/admin/);
  });
  it("default to nothing", () => {
    const r = parseRoles({ roles: [{ name: "x", device: true }] })[0];
    expect(r.admin).toBe(false);
    expect(r.views).toBeUndefined();
  });
});

describe("the favourites a role offers", () => {
  it("each favourite of a music card in its views, on each of the card's players", () => {
    expect([...favoritesShown(dashboards, role({ views: ["maison"] }))]).toEqual([favoriteKey("media_player.salon", "deezer://playlist/1", "music")]);
  });
  it("other views offer none", () => {
    expect(favoritesShown(dashboards, role({ views: ["commandes"] })).size).toBe(0);
  });
  it("reads only what a request names exactly", () => {
    const k = favoriteKey("media_player.salon", "FIP", "radio");
    expect(favoriteAsked("media_player.play_media", ["media_player.salon"], { media_content_id: "FIP", media_content_type: "radio" })).toBe(k);
    expect(favoriteAsked("music_assistant.play_media", ["media_player.salon"], { media_id: "FIP", media_type: "radio" })).toBe(k);
    expect(favoriteAsked("music_assistant.play_media", ["media_player.salon"], { media_id: "FIP" })).toBe(favoriteKey("media_player.salon", "FIP", "music"));
    expect(favoriteAsked("media_player.play_media", ["media_player.salon"], { media_content_id: "FIP", media_content_type: "radio", extra: 1 })).toBeUndefined();
    expect(favoriteAsked("media_player.play_media", ["media_player.salon"], { media_content_id: 1, media_content_type: "radio" })).toBeUndefined();
    expect(favoriteAsked("media_player.play_media", [], { media_content_id: "FIP", media_content_type: "radio" })).toBeUndefined();
    expect(favoriteAsked("media_player.media_play", ["media_player.salon"], {})).toBeUndefined();
  });
});
