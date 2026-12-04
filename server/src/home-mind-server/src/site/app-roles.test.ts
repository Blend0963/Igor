import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { Dashboard } from "./router.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }], dashboards: ["igor-admin"] },
  { name: "tablette", device: true, views: ["commandes"], dashboards: ["igor-admin"] },
  { name: "autoradio", device: true, read: ["sensor.*"] },
] });
const ADMIN: Dashboard = { views: [
  { path: "commandes", cards: [{ type: "custom:igor-tiles-card", tiles: [
    { entity: "light.salon" }, { entity: "scene.eteindre" }, { entity: "lock.porte" }, { entity: "input_boolean.etat_de_l_alarme" }, { entity: "input_boolean.mode_cinema" },
  ] }, { type: "custom:igor-music-card", players: ["media_player.salon"], favorites: [{ name: "FIP", media_id: "FIP", media_type: "radio" }, { name: "Top", media_id: "deezer://playlist/1" }] }] },
  { path: "maison", cards: [{ type: "custom:igor-mini-card", entity: "sensor.t" }] },
] };
const STATES = ["light.salon", "light.chambre", "scene.eteindre", "lock.porte", "sensor.t", "input_boolean.mode_cinema"].map((entity_id) => ({ entity_id, state: "on", attributes: { access_token: "TOKEN" }, last_changed: "", last_updated: "" }));

describe("what each device reads and drives", () => {
  let b: Bench, down: Bench;
  const calls: string[] = [];
  const ha = { states: async () => STATES, call: async (d: string, s: string, e: string[]) => { calls.push(`${d}.${s} ${e.join(",")}`); } };
  beforeAll(async () => {
    const common = { ha: ha as never, protectedEntities: new Set(["input_boolean.etat_de_l_alarme"]) };
    b = await bench(ROLES, { ...common, dashboards: async () => new Map([["igor-admin", ADMIN]]) });
    down = await bench(ROLES, { ...common, dashboards: async () => { throw new Error("Home Assistant away"); } });
  });
  afterAll(() => { b.close(); down.close(); });
  const service = (send: Awaited<ReturnType<Bench["device"]>>, service: string, entity_id?: string) => send("POST", "/service", { service, ...(entity_id ? { entity_id } : {}) }).then((r) => r.status);

  it("admin commands what the owner may", async () => {
    const phone = await b.device("telephone");
    expect(await service(phone, "script.turn_on", "script.tout_ouvrir")).toBe(200);
    expect(await service(phone, "scene.turn_on", "scene.cinema")).toBe(200);
    expect(await service(phone, "light.turn_on", "light.salon")).toBe(200);
    expect(await service(phone, "script.tout_ouvrir")).toBe(200);
    expect(await service(phone, "homeassistant.restart")).toBe(403);
    expect(await service(phone, "shell_command.x")).toBe(403);
  });
  it("no device disarms by the ordinary way: the counted route stays the only one", async () => {
    const phone = await b.device("telephone");
    const before = calls.length;
    expect(await service(phone, "alarm_control_panel.alarm_disarm", "alarm_control_panel.maison")).toBe(403);
    expect(await phone("POST", "/service", { service: "nives.disarm", data: { code: "1234" } }).then((r) => r.status)).toBe(403);
    expect(await phone("POST", "/service", { service: "nives.unlock_screen", entity_id: "input_boolean.x", data: { code: "1234" } }).then((r) => r.status)).toBe(403);
    expect(calls.length).toBe(before);
  });
  it("admin reads everything its role reads, without secret attributes", async () => {
    const phone = await b.device("telephone");
    const states = (await (await phone("GET", "/states")).json()) as { entity_id: string }[];
    expect(states.length).toBe(STATES.length);
    expect(JSON.stringify(states)).not.toContain("TOKEN");
  });
  it("tablet commands what it shows", async () => {
    const tab = await b.device("tablette");
    expect(await service(tab, "light.toggle", "light.salon")).toBe(200);
    expect(await service(tab, "scene.turn_on", "scene.eteindre")).toBe(200);
    expect(await service(tab, "input_boolean.toggle", "input_boolean.mode_cinema")).toBe(200);
    expect(await service(tab, "light.toggle", "light.chambre")).toBe(403);
    expect(await service(tab, "lock.unlock", "lock.porte")).toBe(403);
    expect(await service(tab, "input_boolean.turn_off", "input_boolean.etat_de_l_alarme")).toBe(403);
    expect(await service(tab, "script.turn_on", "light.salon")).toBe(403);
    expect(await service(tab, "light.turn_on")).toBe(403);
  });
  it("tablet starts the favourites of its music card, exactly as written, and nothing else", async () => {
    const tab = await b.device("tablette");
    const play = (service: string, entity_id: unknown, data: Record<string, unknown>) => tab("POST", "/service", { service, entity_id, data }).then((r) => r.status);
    const before = calls.length;
    expect(await play("media_player.play_media", "media_player.salon", { media_content_id: "FIP", media_content_type: "radio" })).toBe(200);
    expect(await play("music_assistant.play_media", "media_player.salon", { media_id: "FIP", media_type: "radio" })).toBe(200);
    expect(await play("music_assistant.play_media", "media_player.salon", { media_id: "deezer://playlist/1" })).toBe(200);
    expect(await play("media_player.play_media", "media_player.salon", { media_content_id: "deezer://playlist/1", media_content_type: "music" })).toBe(200);
    expect(calls.length).toBe(before + 4);
    // An address of its own, another kind, another player, one more key, two players: refused.
    expect(await play("media_player.play_media", "media_player.salon", { media_content_id: "http://192.0.2.9/x.mp3", media_content_type: "music" })).toBe(403);
    expect(await play("media_player.play_media", "media_player.salon", { media_content_id: "FIP", media_content_type: "music" })).toBe(403);
    expect(await play("media_player.play_media", "media_player.chambre", { media_content_id: "FIP", media_content_type: "radio" })).toBe(403);
    expect(await play("media_player.play_media", "media_player.salon", { media_content_id: "FIP", media_content_type: "radio", enqueue: "add" })).toBe(403);
    expect(await play("media_player.play_media", ["media_player.salon", "media_player.salon"], { media_content_id: "FIP", media_content_type: "radio" })).toBe(403);
    expect(await play("media_player.join", "media_player.salon", { group_members: ["media_player.chambre"] })).toBe(403);
    expect(calls.length).toBe(before + 4);
  });
  it("without the dashboards, no favourite either", async () => {
    const tab = await down.device("tablette");
    expect(await tab("POST", "/service", { service: "media_player.play_media", entity_id: "media_player.salon", data: { media_content_id: "FIP", media_content_type: "radio" } }).then((r) => r.status)).toBe(403);
  });
  it("tablet reads what it shows", async () => {
    const tab = await b.device("tablette");
    const ids = ((await (await tab("GET", "/states")).json()) as { entity_id: string }[]).map((s) => s.entity_id).sort();
    expect(ids).toEqual(["input_boolean.mode_cinema", "light.salon", "lock.porte", "scene.eteindre"]);
  });
  it("no dashboards, no commands", async () => {
    const tab = await down.device("tablette");
    expect(await service(tab, "light.toggle", "light.salon")).toBe(403);
    const res = await tab("GET", "/states");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });
  it("the car is unchanged", async () => {
    const car = await b.device("autoradio");
    expect(await service(car, "light.turn_on", "light.salon")).toBe(403);
    expect(((await (await car("GET", "/states")).json()) as { entity_id: string }[]).map((s) => s.entity_id)).toEqual(["sensor.t"]);
  });

  // Socle du morceau 7 (autoradio et mises à jour) : les mises à jour ont leur seul chemin (/maj).
  it("personne n'installe une mise à jour par /service, pas même l'administrateur", async () => {
    const phone = await b.device("telephone");
    const before = calls.length;
    expect(await service(phone, "update.install", "update.coeur")).toBe(403);
    expect(await service(phone, "update.skip", "update.coeur")).toBe(403);
    expect(await service(phone, "update.install")).toBe(403);
    // Ni par un service général visant une entité de mise à jour.
    expect(await service(phone, "homeassistant.turn_on", "update.coeur")).toBe(403);
    expect(await service(await b.device("tablette"), "update.install", "update.coeur")).toBe(403);
    expect(calls.length).toBe(before);
  });
});

describe("le droit « vehicle » (l'autoradio)", () => {
  it("se donne à un rôle d'appareil", () => {
    const [car] = parseRoles({ roles: [{ name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] }] });
    expect(car.vehicle).toBe(true);
    expect(parseRoles({ roles: [{ name: "tablette", device: true, views: ["commandes"] }] })[0].vehicle).toBe(false);
  });
  it("est refusé sur un rôle de personne", () => {
    expect(() => parseRoles({ roles: [{ name: "famille", groups: ["famille"], vehicle: true }] })).toThrow(/vehicle/);
  });
});
