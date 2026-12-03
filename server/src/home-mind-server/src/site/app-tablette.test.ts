// Les boutons de la tablette, tels que l'application les envoie (enquête du 2 décembre au soir :
// projecteur « bloqué », ventilateur en retard) : un tableau semblable, emballé comme sur le site
// (igor-wall → columns → card), et chaque appel que fait un toucher ou la feuille d'options.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { Dashboard } from "./router.js";

const ROLES = parseRoles({ roles: [
  { name: "tablette", device: true, views: ["accueil"], dashboards: ["igor-tablette"], home: "/igor-tablette/accueil" },
  { name: "autoradio", device: true, read: ["sensor.*", "binary_sensor.*", "weather.*"], call: [], except: ["input_boolean.alarme"], dashboards: ["igor-voiture"] },
] });

const t = (entity: string, more: Record<string, unknown> = {}) => ({ entity, ...more });
const TABLETTE: Dashboard = { views: [{ title: "Maison", path: "accueil", type: "panel", cards: [{ type: "custom:igor-wall", home: true, columns: [{ cards: [{ grow: true, card: {
  type: "custom:igor-tiles-card", size: "giant", columns: 5, tiles: [
    t("light.salon"), t("light.ventilo_led"), t("scene.tout_eteindre"), t("input_boolean.cinema"),
    { alarm: "0123456789abcdef0123456789abcdef", name: "Réveil" },
    t("media_player.enceinte"), t("media_player.projecteur", { tap: "more-info" }),
    t("fan.ventilateur"),
    t("cover.volet_salon", { service: "cover.open_cover", lit: "open" }), t("cover.volet_salon", { service: "cover.stop_cover" }),
    t("vacuum.aspirateur", { service: "vacuum.start_pause", lit: "cleaning" }), t("vacuum.aspirateur", { service: "vacuum.return_to_base" }),
  ] } }] }] }] }] };

describe("the tablet's buttons, as the application sends them", () => {
  let b: Bench;
  const calls: string[] = [];
  const ha = { states: async () => [], call: async (d: string, s: string, e: string[]) => { calls.push(`${d}.${s} ${e.join(",")}`); } };
  beforeAll(async () => {
    b = await bench(ROLES, { ha: ha as never, protectedEntities: new Set(["input_boolean.alarme"]), dashboards: async () => new Map([["igor-tablette", TABLETTE]]) });
  });
  afterAll(() => b.close());
  const service = (send: Awaited<ReturnType<Bench["device"]>>, service: string, entity_id?: string, data: Record<string, unknown> = {}) =>
    send("POST", "/service", { service, entity_id: entity_id ? [entity_id] : [], data }).then((r) => r.status);

  it("every tile's touch and every switch of its sheet passes", async () => {
    const tab = await b.device("tablette");
    for (const [s, e, d] of [
      ["light.toggle", "light.salon"], ["light.toggle", "light.ventilo_led"], ["scene.turn_on", "scene.tout_eteindre"],
      ["input_boolean.toggle", "input_boolean.cinema"],
      ["media_player.media_play_pause", "media_player.enceinte"],
      // The projector (its sheet, and a touch once it neither plays nor pauses).
      ["media_player.turn_off", "media_player.projecteur"], ["media_player.turn_on", "media_player.projecteur"],
      ["media_player.select_source", "media_player.projecteur", { source: "hdmi2" }], ["media_player.volume_set", "media_player.projecteur", { volume_level: 0.4 }],
      // The fan: its touch and its sheet.
      ["fan.toggle", "fan.ventilateur"], ["fan.turn_on", "fan.ventilateur"], ["fan.set_percentage", "fan.ventilateur", { percentage: 50 }],
      ["fan.oscillate", "fan.ventilateur", { oscillating: true }], ["fan.set_preset_mode", "fan.ventilateur", { preset_mode: "auto" }],
      ["cover.open_cover", "cover.volet_salon"], ["cover.stop_cover", "cover.volet_salon"], ["cover.close_cover", "cover.volet_salon"],
      ["vacuum.start", "vacuum.aspirateur"], ["vacuum.pause", "vacuum.aspirateur"], ["vacuum.return_to_base", "vacuum.aspirateur"], ["vacuum.locate", "vacuum.aspirateur"],
    ] as [string, string, Record<string, unknown>?][]) expect([s, e, await service(tab, s, e, d)]).toEqual([s, e, 200]);
  });

  it("what the tablet cannot do today (to decide): a script, a device's button, a « number », a button with no entity", async () => {
    const shown = new Map([["igor-tablette", { views: [{ path: "accueil", cards: [{ type: "custom:igor-tiles-card", tiles: [
      t("script.cinema"), t("button.projecteur_x"), t("number.volume_tv"), t("input_number.volume_tv"), t("input_button.bluetooth_appairer"), t("remote.lecteur"),
    ] }] }] } as Dashboard]]);
    const other = await bench(ROLES, { ha: ha as never, dashboards: async () => shown });
    try {
      const tab = await other.device("tablette");
      // Refused although shown: tapOf sends script.turn_on, the sheet button.press / number.set_value.
      expect(await service(tab, "script.turn_on", "script.cinema")).toBe(403);
      expect(await service(tab, "button.press", "button.projecteur_x")).toBe(403);
      expect(await service(tab, "number.set_value", "number.volume_tv", { value: 20 })).toBe(403);
      expect(await service(tab, "remote.turn_on", "remote.lecteur")).toBe(403);
      // Passes.
      expect(await service(tab, "input_number.set_value", "input_number.volume_tv", { value: 20 })).toBe(200);
      expect(await service(tab, "input_button.press", "input_button.bluetooth_appairer")).toBe(200);
      // A buttons card's service with no target: refused for a tablet.
      expect(await service(tab, "scene.turn_on")).toBe(403);
    } finally {
      other.close();
    }
  });

  it("the head unit drives nothing: every button of igor-voiture is refused", async () => {
    const car = await b.device("autoradio");
    for (const [s, e] of [
      ["script.turn_on", "script.plein_fait"], ["input_boolean.toggle", "input_boolean.annonces"], ["input_button.press", "input_button.reprendre"],
    ]) expect([s, await service(car, s, e)]).toEqual([s, 403]);
  });
});
