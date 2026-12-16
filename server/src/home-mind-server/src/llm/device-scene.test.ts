import { describe, expect, it } from "vitest";
import { sceneRefusal, scenesDemandees, type DeviceReach } from "./device-turn.js";
import { deviceMayCall } from "../site/devices.js";
import { canRead, parseRoles } from "../site/roles.js";
import { handleToolCall, setProtectedEntities } from "./tool-handler.js";

// Un téléphone qui commande les lumières du salon et le volet, rien d'autre.
const [ROLE] = parseRoles({ roles: [{ name: "telephone", device: true, talk: true, read: ["*"], call: [{ services: ["light.*", "cover.*"], entities: ["light.salon", "light.lampadaire", "cover.salon"] }] }] });
const REACH: DeviceReach = { mayCall: (s, e) => deviceMayCall(ROLE, s, e), mayRead: (e) => canRead(ROLE, e) };
const ALARM = "input_boolean.etat_de_l_alarme";
const PROTEGEES = new Set([ALARM]);

describe("une scène depuis un appareil (0.96.1)", () => {
  it("reconnaît scene.turn_on, et seulement lui", () => {
    expect(scenesDemandees({ domain: "scene", service: "turn_on", entity_id: "scene.cinema" })).toEqual(["scene.cinema"]);
    expect(scenesDemandees({ domain: "scene", service: "turn_on", entity_id: ["scene.a", "scene.b"], data: { transition: 2 } })).toEqual(["scene.a", "scene.b"]);
    expect(scenesDemandees({ domain: "scene", service: "apply", data: { entities: { [ALARM]: "off" } } })).toBeUndefined();
    expect(scenesDemandees({ domain: "scene", service: "create", data: { scene_id: "x" } })).toBeUndefined();
    expect(scenesDemandees({ domain: "script", service: "turn_on", entity_id: "script.x" })).toBeUndefined();
    // Rien d'autre visé par les données, rien d'autre qu'une scène.
    expect(scenesDemandees({ domain: "scene", service: "turn_on", entity_id: "scene.a", data: { entity_id: "light.x" } })).toBeUndefined();
    expect(scenesDemandees({ domain: "scene", service: "turn_on", entity_id: "light.salon" })).toBeUndefined();
    expect(scenesDemandees({ domain: "scene", service: "turn_on" })).toBeUndefined();
  });

  it("permise quand l'appareil pourrait régler lui-même chaque chose de la scène", () => {
    expect(sceneRefusal(["scene.cinema"], [["light.salon", "cover.salon"]], REACH, PROTEGEES)).toBeUndefined();
  });

  it("refusée dès qu'une chose de la scène est hors de son rôle, protégée, inconnue ou d'un genre qui lance autre chose", () => {
    for (const membres of [
      ["light.salon", "light.chambre"],
      ["light.salon", ALARM],
      ["light.salon", "lock.porte"],
      ["light.salon", "script.tout_ouvrir"],
      ["light.salon", "scene.autre"],
      [],
      undefined,
    ]) expect(typeof sceneRefusal(["scene.cinema"], [membres], REACH, PROTEGEES)).toBe("string");
    // La scène elle-même protégée.
    expect(typeof sceneRefusal(["scene.alarme"], [["light.salon"]], REACH, new Set(["scene.alarme"]))).toBe("string");
  });

  it("par le gestionnaire : lue chez Home Assistant, puis faite telle quelle", async () => {
    setProtectedEntities(ALARM);
    const fait: string[] = [];
    const ha = {
      callService: async (d: string, s: string, e: unknown) => { fait.push(`${d}.${s}:${JSON.stringify(e)}`); return []; },
      getEntities: async () => [],
      getState: async (id: string) => ({ entity_id: id, state: "x", attributes: { entity_id: id === "scene.cinema" ? ["light.salon", "light.lampadaire"] : ["light.salon", ALARM] } }),
    } as never;
    const device = { conversationId: "mado-thread:app-x", turnId: "t1", userId: "u", fromDevice: REACH };
    const ok = (await handleToolCall(ha, "call_service", { domain: "scene", service: "turn_on", entity_id: "scene.cinema" }, device)) as { error?: string };
    expect(ok.error).toBeUndefined();
    expect(fait).toEqual(['scene.turn_on:["scene.cinema"]']);
    const non = (await handleToolCall(ha, "call_service", { domain: "scene", service: "turn_on", entity_id: "scene.nuit" }, device)) as { error?: string };
    expect(non.error).toMatch(/NOTHING was done/);
    expect(fait).toHaveLength(1);
  });

  it("une scène illisible est refusée", async () => {
    const fait: string[] = [];
    const ha = { callService: async () => { fait.push("x"); return []; }, getEntities: async () => [], getState: async () => { throw new Error("404"); } } as never;
    const r = (await handleToolCall(ha, "call_service", { domain: "scene", service: "turn_on", entity_id: "scene.cinema" }, { conversationId: "c", turnId: "t", userId: "u", fromDevice: REACH })) as { error?: string };
    expect(typeof r.error).toBe("string");
    expect(fait).toEqual([]);
  });
});

describe("une scène depuis un appareil : relecture de sécurité 0.96.1", () => {
  it("chaque état que la scène peut remettre doit être permis (allumer ET éteindre)", () => {
    const [SEUL_ON] = parseRoles({ roles: [{ name: "t", device: true, read: ["*"], call: [{ services: ["light.turn_on"], entities: ["light.salon"] }] }] });
    const reach: DeviceReach = { mayCall: (s, e) => deviceMayCall(SEUL_ON, s, e), mayRead: () => true };
    expect(typeof sceneRefusal(["scene.cinema"], [["light.salon"]], reach, PROTEGEES)).toBe("string");
  });

  it("un lecteur dans la scène : refusée (son état peut relancer une lecture)", () => {
    const [LARGE] = parseRoles({ roles: [{ name: "t", device: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }] }] });
    const reach: DeviceReach = { mayCall: (s, e) => deviceMayCall(LARGE, s, e), mayRead: () => true };
    expect(typeof sceneRefusal(["scene.cinema"], [["light.salon", "media_player.salon"]], reach, PROTEGEES)).toBe("string");
  });

  it("une action lourde dans la scène (le garage) : jamais faite directement", async () => {
    const [GARAGE] = parseRoles({ roles: [{ name: "t", device: true, read: ["*"], call: [{ services: ["light.*", "cover.*"], entities: ["light.salon", "cover.porte_garage"] }] }] });
    const reach: DeviceReach = { mayCall: (s, e) => deviceMayCall(GARAGE, s, e), mayRead: () => true };
    const fait: string[] = [];
    const ha = {
      callService: async (d: string, s: string) => { fait.push(`${d}.${s}`); return []; },
      getEntities: async () => [],
      getState: async (id: string) => ({ entity_id: id, state: "x", attributes: { entity_id: ["light.salon", "cover.porte_garage"] } }),
    } as never;
    const r = (await handleToolCall(ha, "call_service", { domain: "scene", service: "turn_on", entity_id: "scene.depart" }, { conversationId: "c", turnId: "t", userId: "u", fromDevice: reach })) as { error?: string };
    expect(typeof r.error).toBe("string");
    expect(fait).toEqual([]);
  });
});
