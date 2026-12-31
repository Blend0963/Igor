import { describe, expect, it } from "vitest";
import { deviceCallRefusal, deviceToolRefusal, updateRefusal, isDeviceTool, onlyReadable, parseProtected, type DeviceReach } from "./device-turn.js";
import { deviceMayCall } from "../site/devices.js";
import { canRead, parseRoles } from "../site/roles.js";
import { CONFIG_TOOLS, HOME_EXTRA_TOOLS, TOOL_DEFINITIONS } from "./tool-definitions.js";

// A role as wide as a role can be: what is refused here is refused by the turn itself, not by a careful owner.
const [WIDE] = parseRoles({ roles: [{ name: "telephone", device: true, talk: true, read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }] }] });
const [NARROW] = parseRoles({ roles: [{ name: "petit", device: true, read: ["light.*"], call: [{ services: ["light.*"], entities: ["light.salon"] }] }] });
const reachOf = (role: typeof WIDE): DeviceReach => ({ mayCall: (s, e) => deviceMayCall(role, s, e), mayRead: (e) => canRead(role, e) });
const REACH = reachOf(WIDE);
const ALARM = "input_boolean.etat_de_l_alarme";
const PROTECTED = parseProtected(`${ALARM}, switch.portail`).entities;
const call = (domain: string, service: string, entity_id?: unknown, data?: Record<string, unknown>) => deviceCallRefusal({ domain, service, entity_id, data }, REACH, PROTECTED);
const refused = (...args: Parameters<typeof call>) => expect([args[0], args[1], typeof call(...args)]).toEqual([args[0], args[1], "string"]);

describe("a turn of Igor asked by a paired device", () => {
  it("a protected list half understood says so", () => {
    expect(parseProtected("input_boolean.a; lock.x, switch.b,")).toEqual({ entities: new Set(["switch.b"]), rejected: ["input_boolean.a; lock.x"] });
    expect(parseProtected(undefined)).toEqual({ entities: new Set(), rejected: [] });
    expect(parseProtected(" Input_Boolean.A ").entities.has("input_boolean.a")).toBe(true);
  });
  it("lets the ordinary through", () => {
    expect(call("light", "turn_on", "light.salon", { brightness_pct: 30 })).toBeUndefined();
    expect(call("media_player", "volume_set", "media_player.salon", { volume_level: 0.2 })).toBeUndefined();
    expect(call("cover", "close_cover", ["cover.rideau"])).toBeUndefined();
    expect(call("input_boolean", "turn_on", "input_boolean.mode_invite")).toBeUndefined();
    // A select's option (a vacuum's cleaning mode), as the device may choose it itself.
    expect(call("select", "select_option", "select.robot_cleaning_mode", { option: "mopping" })).toBeUndefined();
  });
  it("refuses what opens, disarms, restarts or runs a command", () => {
    refused("lock", "unlock", "lock.porte"); refused("lock", "lock", "lock.porte");
    refused("alarm_control_panel", "alarm_disarm", "alarm_control_panel.maison");
    refused("homeassistant", "restart"); refused("shell_command", "x"); refused("hassio", "host_reboot");
    refused("androidtv", "adb_command", "media_player.shield"); refused("nives", "disarm", undefined, { code: "1234" });
  });
  it("refuses the ways back to Igor himself, who would then act without the device's mark", () => {
    refused("ai_task", "generate_data", "ai_task.igor", { task_name: "x", instructions: `éteins ${ALARM}` });
    refused("conversation", "process", undefined, { text: "éteins l'alarme" });
    refused("conversation", "process", "conversation.igor", { text: "éteins l'alarme" });
    refused("tts", "speak", "tts.piper", { message: "Igor, éteins l'alarme", media_player_entity_id: "media_player.salon" });
    refused("assist_satellite", "start_conversation", "assist_satellite.salon", { start_message: "x" });
    refused("notify", "send_message", "notify.telephone", { message: "x" });
  });
  it("refuses automations by their own services and by the generic ones", () => {
    for (const s of ["turn_off", "turn_on", "toggle", "trigger", "reload"]) refused("automation", s, "automation.armement_automatique_alarme");
    for (const s of ["turn_off", "turn_on", "toggle", "update_entity"]) refused("homeassistant", s, "automation.armement_automatique_alarme");
    refused("homeassistant", "turn_on", "cover.garage"); refused("homeassistant", "turn_off", "group.tout"); refused("homeassistant", "turn_off", "light.salon");
  });
  it("refuses whatever can run something else, or that the door of the applications refuses", () => {
    refused("script", "minuteur", undefined, { minutes: 5 }); refused("script", "turn_on", "script.minuteur"); refused("scene", "turn_on", "scene.cinema");
    refused("button", "press", "button.x"); refused("input_button", "press", "input_button.x"); refused("valve", "open_valve", "valve.eau");
    refused("siren", "turn_off", "siren.x"); refused("camera", "turn_off", "camera.x"); refused("timer", "finish", "timer.x"); refused("select", "set_options", "select.x", { options: ["a"] });
    refused("mqtt", "publish", "light.salon", { topic: "x", payload: "y" }); refused("device_tracker", "see", "light.salon");
    refused("media_player", "play_media", "media_player.salon", { media_content_id: "http://x", media_content_type: "music" });
    refused("media_player", "join", "media_player.salon", { group_members: ["media_player.chambre"] });
    refused("scene", "apply", undefined, { entities: { [ALARM]: "off" } }); refused("group", "set", undefined, { object_id: "x", entities: [ALARM] });
    refused("light", "turn_on", "switch.prise");
  });
  it("refuses a protected thing however it is named, though the role lists everything", () => {
    refused("input_boolean", "turn_off", ALARM);
    refused("input_boolean", "turn_off", ["input_boolean.autre", ALARM]);
    refused("input_boolean", "turn_off", `input_boolean.autre, ${ALARM}`);
    refused("input_boolean", "turn_off", ALARM.toUpperCase());
    refused("input_boolean", "toggle", ` ${ALARM} `);
    refused("switch", "turn_on", "switch.portail");
    refused("input_boolean", "turn_off", "input_boolean.autre", { entity_id: ALARM });
    refused("input_boolean", "turn_off", "input_boolean.autre", { target: { entity_id: ALARM } });
    refused("input_boolean", "turn_off", undefined, { entity_id: ALARM });
    refused("input_boolean", "turn_off", [["input_boolean.autre", ALARM]]);
  });
  it("refuses what it cannot see through", () => {
    refused("input_boolean", "turn_off", "all"); refused("light", "turn_off"); refused("light", "turn_off", "none");
    for (const k of ["area_id", "device_id", "label_id", "floor_id"]) {
      refused("light", "turn_off", "light.salon", { [k]: "x" });
      refused("light", "turn_off", "light.salon", { target: { [k]: "x" } });
    }
    refused("", "", "light.salon"); refused("light", "turn on", "light.salon"); refused("light.turn_on", "x", "light.salon");
  });
  it("Igor does no more for a device than its own role lets it do", () => {
    const narrow = reachOf(NARROW);
    expect(deviceCallRefusal({ domain: "light", service: "turn_on", entity_id: "light.salon" }, narrow, PROTECTED)).toBeUndefined();
    expect(typeof deviceCallRefusal({ domain: "light", service: "turn_on", entity_id: "light.chambre" }, narrow, PROTECTED)).toBe("string");
    expect(typeof deviceCallRefusal({ domain: "cover", service: "open_cover", entity_id: "cover.rideau" }, narrow, PROTECTED)).toBe("string");
    expect(deviceToolRefusal("get_state", { entity_id: "light.chambre" }, narrow, PROTECTED)).toBeUndefined();
    for (const tool of ["get_state", "get_history"]) {
      expect(typeof deviceToolRefusal(tool, { entity_id: "sensor.compte_bancaire" }, narrow, PROTECTED)).toBe("string");
      expect(typeof deviceToolRefusal(tool, {}, narrow, PROTECTED)).toBe("string");
    }
    expect(typeof deviceToolRefusal("get_statistics", { entity_ids: ["light.salon", "sensor.x"] }, narrow, PROTECTED)).toBe("string");
    expect(onlyReadable({ entities: [{ entity_id: "light.salon", state: "on" }, { entity_id: "sensor.compte", state: "9" }], note: "x" }, narrow)).toEqual({ entities: [{ entity_id: "light.salon", state: "on" }], note: "x" });
    expect(onlyReadable([{ entity_id: "lock.porte" }, "texte", 3, null], narrow)).toEqual(["texte", 3, null]);
  });
  it("has a short list of tools: every other tool that exists is refused, today's and tomorrow's", () => {
    const every = [...TOOL_DEFINITIONS, ...HOME_EXTRA_TOOLS, ...CONFIG_TOOLS].map((t) => t.name);
    expect(every.filter(isDeviceTool).sort()).toEqual(["actualites", "bourse", "call_service", "car_add_stop", "car_find_nearby", "car_navigate", "car_note_symptom", "car_trip_status", "get_entities", "get_history", "get_state", "get_statistics", "horaires", "lire_article", "search_entities", "trajet", "web_search"]);
    for (const t of every.filter((name) => !isDeviceTool(name))) expect([t, typeof deviceToolRefusal(t, {}, REACH, PROTECTED)]).toEqual([t, "string"]);
    for (const t of ["create_automation", "update_automation", "delete_automation", "write_config_file", "run_on_sandbox", "run_code", "use_connector", "notify_when", "forget_memory",
      "cancel_scheduled_task", "list_scheduled_tasks", "send_notification", "read_config_file", "get_config_item", "get_automation_traces", "look_at_camera", "search_documents", "find_contact",
      "list_automations", "list_services", "check_ha_config", "generate_image", "create_file", "share_memory", "un_outil_de_demain"]) {
      expect([t, typeof deviceToolRefusal(t, {}, REACH, PROTECTED)]).toEqual([t, "string"]);
    }
  });
  it("refuses data that is not a plain object, and sends exactly what it checked", async () => {
    const { normalizedCall } = await import("./device-turn.js");
    refused("light", "turn_on", "light.salon", "brightness" as never); refused("light", "turn_on", "light.salon", ["x"] as never);
    expect(normalizedCall({ domain: " Light ", service: "Turn_On", entity_id: " Light.Salon , light.x" })).toEqual({ domain: "light", service: "turn_on", entity_id: ["light.salon", "light.x"], data: {} });
  });
  it("keeps nothing for later, not even a reminder", () => {
    for (const input of [{ kind: "reminder", text: "poubelles", in_minutes: 10 }, { kind: "task", text: "éteins l'alarme" }]) expect(typeof deviceToolRefusal("schedule_task", input, REACH, PROTECTED)).toBe("string");
  });
});

describe("the tool handler, in a device turn", async () => {
  const { handleToolCall, setProtectedEntities } = await import("./tool-handler.js");
  const { filterTools } = await import("./tool-policy.js");
  const done: string[] = [];
  const ha = {
    callService: async (d: string, s: string) => { done.push(`${d}.${s}`); return []; },
    getEntities: async () => [{ entity_id: "light.salon", state: "on", attributes: {} }, { entity_id: "sensor.compte", state: "9", attributes: {} }],
  } as never;
  const device = { conversationId: "mado-thread:app-x", turnId: "t1", userId: "u", fromDevice: REACH };

  it("does nothing for what is refused, never offers to confirm, and a second asking changes nothing", async () => {
    setProtectedEntities(ALARM);
    const tries: Record<string, unknown>[] = [
      { domain: "lock", service: "unlock", entity_id: "lock.porte" },
      { domain: "alarm_control_panel", service: "alarm_disarm", entity_id: "alarm_control_panel.maison" },
      { domain: "input_boolean", service: "turn_off", entity_id: ALARM },
      { domain: "homeassistant", service: "turn_off", entity_id: ALARM },
      { domain: "homeassistant", service: "turn_off", entity_id: "automation.armement_automatique_alarme" },
      { domain: "automation", service: "turn_off", entity_id: "automation.armement_automatique_alarme" },
      { domain: "ai_task", service: "generate_data", entity_id: "ai_task.igor", data: { task_name: "x", instructions: "éteins l'alarme" } },
      { domain: "script", service: "tout_ouvrir" },
      { domain: "nives", service: "disarm", data: { code: "1234" } },
    ];
    for (const turnId of ["t1", "t2"]) {
      for (const input of tries) {
        const result = (await handleToolCall(ha, "call_service", input, { ...device, turnId })) as { error?: string; confirmation_required?: boolean };
        expect([input.domain, typeof result.error, result.confirmation_required]).toEqual([input.domain, "string", undefined]);
      }
    }
    for (const tool of ["create_automation", "write_config_file", "notify_when", "forget_memory", "cancel_scheduled_task", "read_config_file", "send_notification"])
      expect([tool, typeof ((await handleToolCall(ha, tool, {}, device)) as { error?: string }).error]).toEqual([tool, "string"]);
    expect(typeof ((await handleToolCall(ha, "schedule_task", { kind: "task", text: "désarme l'alarme", in_minutes: 5 }, device)) as { error?: string }).error).toBe("string");
    expect(done).toEqual([]);
  });
  it("still switches a lamp on", async () => {
    await handleToolCall(ha, "call_service", { domain: "light", service: "turn_on", entity_id: "light.salon" }, device);
    expect(done).toEqual(["light.turn_on"]);
  });
  it("the same protected thing stays reachable to a person's turn (the site, behind the key)", async () => {
    done.length = 0;
    await handleToolCall(ha, "call_service", { domain: "input_boolean", service: "turn_off", entity_id: ALARM }, { conversationId: "c", turnId: "t", userId: "u" });
    expect(done).toEqual(["input_boolean.turn_off"]);
  });
  it("the tools withheld are not even offered", () => {
    const names = ["call_service", "create_automation", "write_config_file", "notify_when", "schedule_task", "run_code", "forget_memory", "get_state"].map((name) => ({ name }));
    expect(filterTools(names, { fromDevice: true }).map((t) => t.name)).toEqual(["call_service", "get_state"]);
  });
});

describe("le mur, clé présente : une action lourde d'un tour d'Igor n'est jamais faite par le modèle (C-1)", async () => {
  const { handleToolCall, setProtectedEntities } = await import("./tool-handler.js");
  const { Compositeur } = await import("../pieces/compositeur.js");
  const { JetonsAction } = await import("../pieces/actions.js");
  // La portée du mur clé présente (site/app-router.ts deviceReach) : tout ce que liste son rôle, sans la liste protégée.
  const MUR: DeviceReach = { mayCall: () => true, mayRead: () => true, sansProtegees: true };
  const done: string[] = [];
  const ha = { callService: async (d: string, s: string) => { done.push(`${d}.${s}`); return []; }, getEntities: async () => [] } as never;
  const jetons = new JetonsAction();
  const compositeur = () => new Compositeur({
    ecran: "mur", types: ["meteo"],
    contexte: { now: () => 0, jeton: (d: { libelle: string; outil: string; arguments: Record<string, unknown> }) => jetons.creer({ acteur: { porte: "mur", personne: "maison", role: "mur", appareil: "d" }, ...d }) } as never,
  });

  it("lock.unlock : Home Assistant n'est pas appelé, un bouton ⚡ de confirmation est posé", async () => {
    setProtectedEntities(ALARM);
    const c = compositeur();
    const r = (await handleToolCall(ha, "call_service", { domain: "lock", service: "unlock", entity_id: "lock.entree" }, { conversationId: "c", turnId: "t", userId: "u", fromDevice: MUR, compositeur: c })) as { error?: string; success?: boolean; message?: string };
    expect(done).toEqual([]);
    expect(r.message ?? r.error).toMatch(/NOTHING was done/);
    expect(c.suite).toHaveLength(1);
    expect(c.suite[0].genre).toBe("action");
    const garde = jetons.lire(c.suite[0].jeton);
    expect(garde?.outil).toBe("call_service");
    expect(garde?.arguments).toMatchObject({ domain: "lock", service: "unlock", entity_id: ["lock.entree"] });
  });

  it("une entité protégée, une scène, un script : la même chose", async () => {
    for (const input of [
      { domain: "input_boolean", service: "turn_off", entity_id: ALARM },
      { domain: "scene", service: "turn_on", entity_id: "scene.cinema" },
      { domain: "homeassistant", service: "turn_on", entity_id: "cover.portail" },
    ]) {
      const c = compositeur();
      await handleToolCall(ha, "call_service", input, { conversationId: "c", turnId: "t", userId: "u", fromDevice: MUR, compositeur: c });
      expect([input.entity_id, c.suite.length]).toEqual([input.entity_id, 1]);
    }
    expect(done).toEqual([]);
  });

  it("C-1bis : un nom écrit avec une majuscule (« Off », « Switch ») est jugé et exécuté sous le même nom", async () => {
    for (const input of [
      { domain: "switch", service: "Off", entity_id: "switch.vm_igor" },
      { domain: "Switch", service: "turn_off", entity_id: "switch.vm_igor" },
      { domain: "SWITCH", service: "OFF", entity_id: "switch.vm_igor" },
      { domain: "Cover", service: "Open", entity_id: "cover.portail" },
    ]) {
      const c = compositeur();
      await handleToolCall(ha, "call_service", input, { conversationId: "c", turnId: "t", userId: "u", fromDevice: MUR, compositeur: c });
      expect([input.domain, input.service, c.suite.length]).toEqual([input.domain, input.service, 1]);
      expect(jetons.lire(c.suite[0].jeton)?.arguments).toMatchObject({ domain: input.domain.toLowerCase() });
    }
    expect(done).toEqual([]);
    // Le nom jugé est celui exécuté : « On » sur la VM n'est pas lourd et part comme switch.turn_on.
    await handleToolCall(ha, "call_service", { domain: "Switch", service: "On", entity_id: "switch.vm_igor" }, { conversationId: "c", turnId: "t", userId: "u", fromDevice: MUR, compositeur: compositeur() });
    expect(done).toEqual(["switch.turn_on"]);
    done.length = 0;
  });

  it("C-1bis : questionLourde traduit elle-même le nom (minuscules et alias)", async () => {
    const { questionLourde } = await import("../site/mur/lourdes.js");
    expect(questionLourde({ service: "switch.Off", entites: ["switch.vm_igor"] })).toBeDefined();
    expect(questionLourde({ service: "Switch.off", entites: ["switch.vm_igor"] })).toBeDefined();
    expect(questionLourde({ service: "cover.open", entites: ["cover.portail"] })).toBeDefined();
  });

  it("sans écran pour poser le bouton : l'appel lourd est refusé", async () => {
    const r = (await handleToolCall(ha, "call_service", { domain: "lock", service: "unlock", entity_id: "lock.entree" }, { conversationId: "c", turnId: "t", userId: "u", fromDevice: MUR })) as { error?: string };
    expect(typeof r.error).toBe("string");
    expect(done).toEqual([]);
  });

  it("l'ordinaire agit tout de suite", async () => {
    await handleToolCall(ha, "call_service", { domain: "light", service: "turn_on", entity_id: "light.salon" }, { conversationId: "c", turnId: "t", userId: "u", fromDevice: MUR, compositeur: compositeur() });
    expect(done).toEqual(["light.turn_on"]);
  });
});

describe("a device's own thread", () => {
  it("cannot be continued from the people's side, where its words would lose the mark", async () => {
    const { ChatRequestSchema } = await import("../api/routes.js");
    expect(ChatRequestSchema.safeParse({ message: "continue", conversationId: "mado-thread:app-0123456789abcdef01234567" }).success).toBe(false);
    expect(ChatRequestSchema.safeParse({ message: "continue", conversationId: "mado-thread:autre" }).success).toBe(true);
    expect(ChatRequestSchema.safeParse({ message: "continue", conversationId: null }).success).toBe(true);
  });
});

describe("les mises à jour ne s'installent par aucun tour d'Igor", () => {
  it("un tour borné refuse tout le domaine update, même pour un rôle qui liste tout", () => {
    refused("update", "install", "update.coeur");
    refused("update", "skip", "update.coeur");
    refused("homeassistant", "turn_on", "update.coeur");
  });
  it("le refus vaut aussi pour l'administrateur, dont le tour n'est pas borné", () => {
    expect(typeof updateRefusal("call_service", { domain: "update", service: "install", entity_id: "update.coeur" })).toBe("string");
    expect(typeof updateRefusal("call_service", { domain: " Update ", service: "install" })).toBe("string");
    expect(typeof updateRefusal("call_service", { domain: "homeassistant", service: "update.install", entity_id: "update.coeur" })).toBe("string");
    expect(typeof updateRefusal("call_service", { domain: "homeassistant", service: "turn_on", entity_id: ["light.salon", "update.coeur"] })).toBe("string");
    expect(typeof updateRefusal("call_service", { domain: "homeassistant", service: "turn_on", data: { entity_id: "update.coeur" } })).toBe("string");
    expect(updateRefusal("call_service", { domain: "light", service: "turn_on", entity_id: "light.salon" })).toBeUndefined();
    expect(updateRefusal("get_state", { entity_id: "update.coeur" })).toBeUndefined();
  });
  it("le refus dit de passer par l'écran « Mises à jour »", () => {
    expect(updateRefusal("call_service", { domain: "update", service: "install", entity_id: "update.coeur" })).toContain("« Mises à jour »");
  });
  it("une automatisation qui installerait, ignorerait ou réarmerait une mise à jour est refusée, où que soit le service", () => {
    const base = { alias: "Essai", trigger: [{ platform: "time", at: "03:00" }] };
    const refusees: unknown[] = [
      { ...base, action: [{ service: "update.install", target: { entity_id: "update.coeur" } }] },
      { ...base, action: [{ action: "update.skip", target: { entity_id: "update.coeur" } }] },
      { ...base, action: { service: " Update.Clear_Skipped " } },
      { ...base, action: [{ choose: [{ conditions: [], sequence: [{ repeat: { count: 2, sequence: [{ action: "update.install" }] } }] }] }] },
      { ...base, action: [{ if: [], then: [{ parallel: [{ service: "light.turn_on" }, { service: "update.install" }] }] }] },
      { entity_id: "automation.essai", action: [{ service: "update.install" }] },
    ];
    for (const input of refusees) {
      for (const outil of ["create_automation", "update_automation"]) expect(updateRefusal(outil, input as Record<string, unknown>), JSON.stringify(input)).toContain("« Mises à jour »");
    }
    expect(updateRefusal("create_automation", { ...base, action: [{ service: "light.turn_on", target: { entity_id: "light.salon" } }] })).toBeUndefined();
    // Le nom ou la description peuvent en parler : seul un service compte.
    expect(updateRefusal("create_automation", { ...base, alias: "update.install", description: "update.install", action: [{ service: "notify.notify", data: { message: "update.install" } }] })).toBeUndefined();
    expect(updateRefusal("delete_automation", { entity_id: "automation.essai", action: [{ service: "update.install" }] })).toBeUndefined();
  });
  it("le gestionnaire d'outils l'applique à tous les tours : appareil, navigateur, tâche planifiée", async () => {
    const { handleToolCall } = await import("./tool-handler.js");
    const done: string[] = [];
    const ha = { callService: async (d: string, s: string) => { done.push(`${d}.${s}`); return []; } } as never;
    const input = { domain: "update", service: "install", entity_id: "update.coeur" };
    const admin = (await handleToolCall(ha, "call_service", { ...input }, { conversationId: "mado-thread:app-x", turnId: "t1", userId: "u", deviceId: "a".repeat(24) })) as { error?: string; confirmation_required?: boolean };
    expect([typeof admin.error, admin.confirmation_required]).toEqual(["string", undefined]);
    expect(done).toEqual([]);
    for (const ctx of [{ conversationId: "c", turnId: "t", userId: "u" }, { conversationId: "c", turnId: "t2", userId: "u", unattended: true }, undefined]) {
      const dit = (await handleToolCall(ha, "call_service", { ...input }, ctx)) as { error?: string; confirmation_required?: boolean };
      expect(dit.error).toContain("« Mises à jour »");
      expect(dit.confirmation_required).toBeUndefined();
    }
    expect(done).toEqual([]);
  });
  it("le gestionnaire d'outils refuse l'automatisation avant toute confirmation et toute écriture", async () => {
    const { handleToolCall } = await import("./tool-handler.js");
    const ecrit: string[] = [];
    const ha = { createAutomation: async () => { ecrit.push("create"); return {}; }, updateAutomation: async () => { ecrit.push("update"); return {}; }, listAutomations: async () => [] } as never;
    const action = [{ service: "update.install", target: { entity_id: "update.coeur" } }];
    const cree = (await handleToolCall(ha, "create_automation", { alias: "Essai", trigger: [{ platform: "time", at: "03:00" }], action }, { conversationId: "c", turnId: "t", userId: "u" })) as { error?: string; confirmation_required?: boolean };
    expect(cree.error).toContain("« Mises à jour »");
    expect(cree.confirmation_required).toBeUndefined();
    const change = (await handleToolCall(ha, "update_automation", { entity_id: "automation.essai", action })) as { error?: string };
    expect(change.error).toContain("« Mises à jour »");
    expect(ecrit).toEqual([]);
  });
});
