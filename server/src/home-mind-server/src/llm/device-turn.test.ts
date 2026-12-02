import { describe, expect, it } from "vitest";
import { deviceCallRefusal, deviceToolRefusal, parseProtected } from "./device-turn.js";

const PROTECTED = parseProtected("input_boolean.etat_de_l_alarme, script.tout_ouvrir ,pas un id,automation.x");
const call = (domain: string, service: string, entity_id?: unknown, data?: Record<string, unknown>) => deviceCallRefusal({ domain, service, entity_id, data }, PROTECTED);

describe("a turn of Igor asked by a paired device", () => {
  it("keeps only real entity ids of the protected list", () => {
    expect([...PROTECTED].sort()).toEqual(["automation.x", "input_boolean.etat_de_l_alarme", "script.tout_ouvrir"]);
  });
  it("lets the ordinary through", () => {
    expect(call("light", "turn_on", "light.salon", { brightness_pct: 30 })).toBeUndefined();
    expect(call("media_player", "volume_set", "media_player.salon", { volume_level: 0.2 })).toBeUndefined();
    expect(call("cover", "close_cover", ["cover.rideau"])).toBeUndefined();
    expect(call("script", "minuteur", undefined, { minutes: 5 })).toBeUndefined();
    expect(call("script", "turn_on", "script.minuteur")).toBeUndefined();
    expect(call("scene", "turn_on", "scene.cinema")).toBeUndefined();
    expect(call("input_boolean", "turn_on", "input_boolean.mode_invite")).toBeUndefined();
  });
  it("refuses what opens, disarms, restarts or runs a command, with no confirmation offered", () => {
    for (const [d, s, e] of [
      ["lock", "unlock", "lock.porte"], ["lock", "open", "lock.porte"], ["lock", "lock", "lock.porte"],
      ["alarm_control_panel", "alarm_disarm", "alarm_control_panel.maison"], ["alarm_control_panel", "alarm_arm_away", "alarm_control_panel.maison"],
      ["homeassistant", "restart", undefined], ["homeassistant", "stop", undefined], ["shell_command", "x", undefined], ["hassio", "host_reboot", undefined],
      ["androidtv", "adb_command", "media_player.shield"], ["recorder", "purge", undefined], ["rest_command", "x", undefined],
      ["nives", "disarm", undefined], ["nives", "unlock_screen", undefined], ["nives", "anything", undefined],
    ] as const) {
      const refusal = call(d, s, e);
      expect([d, s, typeof refusal]).toEqual([d, s, "string"]);
      expect(refusal).not.toMatch(/confirm/i);
    }
  });
  it("refuses every service on automations: turning one off can be turning the alarm off", () => {
    for (const s of ["turn_off", "turn_on", "toggle", "trigger", "reload"]) expect(typeof call("automation", s, "automation.armement")).toBe("string");
  });
  it("refuses a protected thing however it is named", () => {
    const id = "input_boolean.etat_de_l_alarme";
    expect(typeof call("input_boolean", "turn_off", id)).toBe("string");
    expect(typeof call("input_boolean", "turn_off", [`light.salon`, id])).toBe("string");
    expect(typeof call("input_boolean", "turn_off", `light.salon, ${id}`)).toBe("string");
    expect(typeof call("input_boolean", "turn_off", id.toUpperCase())).toBe("string");
    expect(typeof call("homeassistant", "turn_off", id)).toBe("string");
    expect(typeof call("homeassistant", "toggle", undefined, { entity_id: id })).toBe("string");
    expect(typeof call("homeassistant", "turn_off", undefined, { entity_id: [id] })).toBe("string");
    expect(typeof call("input_boolean", "turn_off", undefined, { target: { entity_id: id } })).toBe("string");
    expect(typeof call("script", "tout_ouvrir")).toBe("string");
    expect(typeof call("script", "turn_on", "script.tout_ouvrir")).toBe("string");
  });
  it("refuses what it cannot see through: everything, an area, a device, a label, a floor", () => {
    expect(typeof call("input_boolean", "turn_off", "all")).toBe("string");
    expect(typeof call("light", "turn_off", undefined, { entity_id: "all" })).toBe("string");
    for (const k of ["area_id", "device_id", "label_id", "floor_id"]) {
      expect(typeof call("homeassistant", "turn_off", undefined, { [k]: "x" })).toBe("string");
      expect(typeof call("homeassistant", "turn_off", undefined, { target: { [k]: "x" } })).toBe("string");
    }
    expect(typeof call("homeassistant", "turn_off")).toBe("string");
    expect(typeof call("scene", "apply", undefined, { entities: { "input_boolean.etat_de_l_alarme": "off" } })).toBe("string");
    expect(typeof call("scene", "create", undefined, { scene_id: "x", entities: {} })).toBe("string");
    expect(typeof call("group", "set", undefined, { object_id: "x", entities: ["input_boolean.etat_de_l_alarme"] })).toBe("string");
    expect(typeof call("", "", "light.salon")).toBe("string");
  });
  it("withholds the tools that change the configuration, run code, or make Igor act later without the device", () => {
    for (const t of ["create_automation", "update_automation", "delete_automation", "write_config_file", "run_on_sandbox", "run_code", "use_connector", "notify_when"]) expect(typeof deviceToolRefusal(t, {})).toBe("string");
    expect(typeof deviceToolRefusal("schedule_task", { kind: "task", text: "éteins l'alarme" })).toBe("string");
    expect(typeof deviceToolRefusal("schedule_task", { text: "éteins l'alarme" })).toBe("string");
    expect(deviceToolRefusal("schedule_task", { kind: "reminder", text: "poubelles" })).toBeUndefined();
    for (const t of ["get_state", "search_entities", "call_service", "get_history", "send_notification"]) expect(deviceToolRefusal(t, {})).toBeUndefined();
  });
});

describe("the tool handler, in a device turn", async () => {
  const { handleToolCall, setProtectedEntities } = await import("./tool-handler.js");
  const { filterTools } = await import("./tool-policy.js");
  const done: string[] = [];
  const ha = { callService: async (d: string, s: string) => { done.push(`${d}.${s}`); return []; } } as never;
  const device = { conversationId: "app-x", turnId: "t1", userId: "u", fromDevice: true };

  it("does nothing for what is refused, and never offers to confirm", async () => {
    setProtectedEntities("input_boolean.etat_de_l_alarme");
    const tries: Record<string, unknown>[] = [
      { domain: "lock", service: "unlock", entity_id: "lock.porte" },
      { domain: "alarm_control_panel", service: "alarm_disarm", entity_id: "alarm_control_panel.maison" },
      { domain: "input_boolean", service: "turn_off", entity_id: "input_boolean.etat_de_l_alarme" },
      { domain: "homeassistant", service: "turn_off", data: { entity_id: "input_boolean.etat_de_l_alarme" } },
      { domain: "automation", service: "turn_off", entity_id: "automation.armement_automatique_alarme" },
      { domain: "nives", service: "disarm", data: { code: "1234" } },
    ];
    for (const input of tries) {
      const result = (await handleToolCall(ha, "call_service", input, device)) as { error?: string; confirmation_required?: boolean };
      expect(typeof result.error).toBe("string");
      expect(result.confirmation_required).toBeUndefined();
    }
    // Asked twice in two turns, as a confirmation would be: still nothing.
    const again = (await handleToolCall(ha, "call_service", tries[0], { ...device, turnId: "t2" })) as { error?: string };
    expect(typeof again.error).toBe("string");
    for (const tool of ["create_automation", "write_config_file", "notify_when"]) expect(typeof ((await handleToolCall(ha, tool, {}, device)) as { error?: string }).error).toBe("string");
    expect(typeof ((await handleToolCall(ha, "schedule_task", { kind: "task", text: "désarme l'alarme", in_minutes: 5 }, device)) as { error?: string }).error).toBe("string");
    expect(done).toEqual([]);
  });
  it("still switches a lamp on", async () => {
    await handleToolCall(ha, "call_service", { domain: "light", service: "turn_on", entity_id: "light.salon" }, device);
    expect(done).toEqual(["light.turn_on"]);
  });
  it("the same protected thing stays reachable to a person's turn (the site, behind the key)", async () => {
    done.length = 0;
    await handleToolCall(ha, "call_service", { domain: "input_boolean", service: "turn_off", entity_id: "input_boolean.etat_de_l_alarme" }, { conversationId: "c", turnId: "t", userId: "u" });
    expect(done).toEqual(["input_boolean.turn_off"]);
  });
  it("the tools withheld are not even offered", () => {
    const names = ["call_service", "create_automation", "write_config_file", "notify_when", "schedule_task", "run_code"].map((name) => ({ name }));
    expect(filterTools(names, { fromDevice: true }).map((t) => t.name)).toEqual(["call_service", "schedule_task"]);
  });
});
