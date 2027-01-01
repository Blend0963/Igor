/**
 * Relecture de sécurité (janvier 2027) : une serrure ou une alarme ne s'ouvre jamais par un chemin détourné,
 * et une confirmation est un vrai « oui » de la personne.
 */
import { describe, expect, it, vi } from "vitest";
import { automationSensible, automationWebhook, entitesNommees, handleToolCall, sensitiveServiceIdentity } from "./tool-handler.js";
import { deviceCallRefusal, type DeviceReach } from "./device-turn.js";
import type { HomeAssistantClient } from "../ha/client.js";

const ha = () => ({ callService: vi.fn().mockResolvedValue([]), createAutomation: vi.fn().mockResolvedValue({ id: "1" }) }) as unknown as HomeAssistantClient & { callService: ReturnType<typeof vi.fn>; createAutomation: ReturnType<typeof vi.fn> };

describe("une scène ne contourne pas la confirmation de la serrure", () => {
  const scene = { domain: "scene", service: "apply", data: { entities: { "lock.porte": "unlocked", "light.salon": "on" } } };

  it("scene.apply, scene.create et homeassistant.turn_on qui nomment une serrure ou une alarme sont sensibles", () => {
    expect(sensitiveServiceIdentity(scene)).toMatch(/^scene\.apply:.*lock\.porte/);
    expect(sensitiveServiceIdentity({ domain: "scene", service: "create", data: { scene_id: "x", snapshot_entities: ["alarm_control_panel.maison"] } })).toMatch(/alarm_control_panel\.maison/);
    expect(sensitiveServiceIdentity({ domain: "scene", service: "apply", data: { entities: { "alarm_control_panel.maison": { state: "disarmed" } } } })).toBeDefined();
    expect(sensitiveServiceIdentity({ domain: "homeassistant", service: "turn_on", entity_id: "lock.porte" })).toBeDefined();
    expect(sensitiveServiceIdentity({ domain: "scene", service: "apply", data: { entities: { "light.salon": "on" } } })).toBeUndefined();
    expect(sensitiveServiceIdentity({ domain: "light", service: "turn_on", entity_id: "light.salon" })).toBeUndefined();
  });

  it("entitesNommees fouille les clés et les valeurs, à toute profondeur", () => {
    const vues = new Set<string>();
    entitesNommees({ a: [{ "lock.a": 1 }, "cover.b, lock.c"], b: { c: "alarm_control_panel.d" } }, 0, vues);
    expect([...vues].sort()).toEqual(["alarm_control_panel.d", "cover.b", "lock.a", "lock.c"]);
  });

  it("rien ne part au premier appel, ni sans un vrai oui", async () => {
    const client = ha();
    const un = (await handleToolCall(client, "call_service", scene, { conversationId: "c", turnId: "t1", userMessage: "mets l'ambiance du soir" })) as Record<string, unknown>;
    expect(un.confirmation_required).toBe(true);
    // Le tour suivant n'est pas un oui (une page lue qui relance l'appel, une autre demande) : toujours rien.
    const deux = (await handleToolCall(client, "call_service", scene, { conversationId: "c", turnId: "t2", userMessage: "et la météo de demain ?" })) as Record<string, unknown>;
    expect(deux.confirmation_required).toBe(true);
    expect(client.callService).not.toHaveBeenCalled();
    await handleToolCall(client, "call_service", scene, { conversationId: "c", turnId: "t3", userMessage: "oui" });
    expect(client.callService).toHaveBeenCalledTimes(1);
  });

  it("sans conversation (tâche, AI Task), la scène qui ouvre est refusée", async () => {
    const client = ha();
    const out = (await handleToolCall(client, "call_service", scene, {})) as Record<string, unknown>;
    expect(out.error).toBeDefined();
    expect(client.callService).not.toHaveBeenCalled();
  });

  it("un tour d'appareil ne passe pas d'entités dans les données d'une scène", () => {
    const portee: DeviceReach = { mayCall: () => true, mayRead: () => true };
    expect(deviceCallRefusal({ domain: "scene", service: "apply", data: { entities: { "lock.porte": "unlocked" } } }, portee, new Set())).toBeDefined();
    expect(deviceCallRefusal({ domain: "scene", service: "create", data: { scene_id: "x", snapshot_entities: ["lock.porte"] } }, portee, new Set())).toBeDefined();
  });
});

describe("une automatisation n'est pas une porte dérobée", () => {
  const ouvre = { alias: "Porte", trigger: { platform: "time", at: "03:00:00" }, action: [{ service: "lock.unlock", target: { entity_id: "lock.porte" } }] };

  it("reconnaît un déclencheur webhook et une action sensible, sous toutes leurs écritures", () => {
    expect(automationWebhook({ trigger: { platform: "webhook", webhook_id: "x" } })).toBe(true);
    expect(automationWebhook({ triggers: [{ trigger: "webhook", webhook_id: "x" }] })).toBe(true);
    expect(automationWebhook({ config: { triggers: [{ webhook_id: "x" }] } })).toBe(true);
    expect(automationWebhook(ouvre)).toBe(false);
    expect(automationSensible(ouvre)).toBe(true);
    expect(automationSensible({ actions: [{ action: "alarm_control_panel.alarm_disarm" }] })).toBe(true);
    expect(automationSensible({ action: { service: "shell_command.x" } })).toBe(true);
    expect(automationSensible({ action: { service: "scene.apply", data: { entities: { "lock.porte": "unlocked" } } } })).toBe(true);
    expect(automationSensible({ action: { service: "cover.close_cover", target: { entity_id: "cover.salon" } } })).toBe(false);
  });

  it("reconnaît aussi les écritures détournées (relecture des corrections)", () => {
    expect(automationSensible({ action: [{ domain: "lock", service: "unlock", entity_id: "lock.porte" }] })).toBe(true);
    expect(automationSensible({ action: [{ domain: "shell_command", service: "x" }] })).toBe(true);
    expect(automationSensible({ action: [{ device_id: "abc", domain: "lock", type: "unlock" }] })).toBe(true);
    expect(automationSensible({ actions: [{ domain: "alarm_control_panel", type: "disarm", device_id: "d" }] })).toBe(true);
    expect(automationSensible({ action: { service: "{{ 'lock.' ~ 'unlock' }}" } })).toBe(true);
    expect(automationSensible({ actions: [{ action: "lock.{{ 'un' }}lock" }] })).toBe(true);
    expect(automationSensible({ action: { choose: [{ sequence: [{ service: "LOCK.UNLOCK" }] }] } })).toBe(true);
    // Verrouiller n'est pas ouvrir.
    expect(automationSensible({ action: { service: "lock.lock", target: { entity_id: "lock.porte" } } })).toBe(false);
  });

  it("le oui donné à une automatisation anodine ne confirme pas une sensible du même nom", async () => {
    const client = ha();
    const anodine = { alias: "Soir", trigger: { platform: "time", at: "20:00:00" }, action: { service: "light.turn_on", target: { entity_id: "light.a" } } };
    await handleToolCall(client, "create_automation", anodine, { conversationId: "c3", turnId: "t1", userMessage: "crée-la" });
    await handleToolCall(client, "create_automation", { ...anodine, action: { service: "lock.unlock", target: { entity_id: "lock.porte" } } }, { conversationId: "c3", turnId: "t2", userMessage: "oui" });
    expect(client.createAutomation).not.toHaveBeenCalled();
  });

  it("un aperçu « verrouillée » ne confirme pas « déverrouillée »", async () => {
    const client = ha();
    const scene = (etat: string) => ({ domain: "scene", service: "apply", data: { entities: { "lock.porte": etat } } });
    expect(sensitiveServiceIdentity(scene("locked"))).not.toBe(sensitiveServiceIdentity(scene("unlocked")));
    await handleToolCall(client, "call_service", scene("locked"), { conversationId: "c4", turnId: "t1", userMessage: "ferme tout" });
    await handleToolCall(client, "call_service", scene("unlocked"), { conversationId: "c4", turnId: "t2", userMessage: "oui" });
    expect(client.callService).not.toHaveBeenCalled();
  });

  it("Igor n'écrit jamais un déclencheur webhook", async () => {
    const client = ha();
    const input = { alias: "W", trigger: { platform: "webhook", webhook_id: "abc" }, action: { service: "light.turn_on", target: { entity_id: "light.a" } } };
    for (const turnId of ["t1", "t2"]) {
      const out = (await handleToolCall(client, "create_automation", input, { conversationId: "c", turnId, userMessage: "oui" })) as Record<string, unknown>;
      expect(String(out.error)).toMatch(/webhook/);
    }
    expect(client.createAutomation).not.toHaveBeenCalled();
  });

  it("une automatisation qui ouvre demande un vrai oui ; une ordinaire garde sa confirmation d'avant", async () => {
    const client = ha();
    await handleToolCall(client, "create_automation", ouvre, { conversationId: "c", turnId: "t1", userMessage: "crée-la" });
    await handleToolCall(client, "create_automation", ouvre, { conversationId: "c", turnId: "t2", userMessage: "résume-moi cette page" });
    expect(client.createAutomation).not.toHaveBeenCalled();
    await handleToolCall(client, "create_automation", ouvre, { conversationId: "c", turnId: "t3", userMessage: "oui, vas-y" });
    expect(client.createAutomation).toHaveBeenCalledTimes(1);

    const volets = { alias: "Volets", trigger: { platform: "time", at: "20:00:00" }, action: { service: "cover.close_cover", target: { entity_id: "cover.salon" } } };
    await handleToolCall(client, "create_automation", volets, { conversationId: "c2", turnId: "t1", userMessage: "ferme les volets à 20 h" });
    await handleToolCall(client, "create_automation", volets, { conversationId: "c2", turnId: "t2", userMessage: "c'est bon" });
    expect(client.createAutomation).toHaveBeenCalledTimes(2);
  });
});
