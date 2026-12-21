import { describe, expect, it, vi } from "vitest";
import { handleToolCall, type ToolContext } from "./tool-handler.js";
import type { HomeAssistantClient } from "../ha/client.js";
import { toolRefusal } from "./tool-policy.js";

// Tout est inventé.
const haDe = () => ({
  getEntities: vi.fn().mockResolvedValue([{ entity_id: "light.salon" }, { entity_id: "light.dreo" }, { entity_id: "light.browser_mod_ab12" }]),
  getState: vi.fn().mockResolvedValue({ state: "on" }),
  callService: vi.fn().mockResolvedValue([]),
}) as unknown as HomeAssistantClient & { callService: ReturnType<typeof vi.fn> };

describe("« toutes les lumières » dans l'outil call_service", () => {
  it("l'ensemble appris est remplacé par les lumières du moment (écrans exclus)", async () => {
    const ha = haDe();
    await handleToolCall(ha, "call_service", { domain: "light", service: "turn_off", entity_id: "light.salon,light.cuisine" }, { userMessage: "Éteins toutes les lumières" } as ToolContext);
    expect(ha.callService).toHaveBeenCalledWith("light", "turn_off", ["light.salon", "light.dreo"], undefined);
  });

  it("un tour d'appareil ne reçoit que les lumières que son rôle commande", async () => {
    const ha = haDe();
    const ctx = { userMessage: "éteins tout", fromDevice: { mayCall: (_s: string, ids: string[]) => ids.every((i) => i !== "light.dreo"), mayRead: () => true } } as unknown as ToolContext;
    await handleToolCall(ha, "call_service", { domain: "light", service: "turn_off", entity_id: ["light.salon", "light.dreo"] }, ctx);
    expect(ha.callService.mock.calls[0].slice(0, 3)).toEqual(["light", "turn_off", ["light.salon"]]);
  });

  it("une autre phrase : l'appel part tel quel", async () => {
    const ha = haDe();
    await handleToolCall(ha, "call_service", { domain: "light", service: "turn_off", entity_id: "light.salon,light.cuisine" }, { userMessage: "Éteins le salon et la cuisine" } as ToolContext);
    expect(ha.callService).toHaveBeenCalledWith("light", "turn_off", "light.salon,light.cuisine", undefined);
  });
});

describe("le mode invité : outils sûrs seulement", () => {
  it("aucun outil personnel ni de mémoire ; les outils de la maison et le web restent", () => {
    for (const nom of ["agenda_lire", "notes_lire", "lire_sante", "forget_memory", "phone_sms", "phone_notifications", "car_navigate", "trajet", "horaires", "mur_afficher", "musiques_reconnues", "montre_rentrer", "schedule_task", "create_automation"]) {
      expect(toolRefusal(nom, { invite: true }), nom).toBeDefined();
    }
    for (const nom of ["call_service", "get_state", "get_entities", "search_entities", "web_search", "actualites", "montrer"]) {
      expect(toolRefusal(nom, { invite: true }), nom).toBeUndefined();
    }
  });

  it("call_service en invité : lumières, volets, musique, ventilateur, scènes ; jamais serrure, alarme, script, interrupteur", async () => {
    const ha = haDe();
    const ctx = { invite: true } as ToolContext;
    await handleToolCall(ha, "call_service", { domain: "light", service: "turn_on", entity_id: "light.salon" }, ctx);
    expect(ha.callService).toHaveBeenCalledTimes(1);
    for (const domain of ["lock", "alarm_control_panel", "script", "switch", "automation", "climate"]) {
      const r = await handleToolCall(ha, "call_service", { domain, service: "turn_on", entity_id: `${domain}.x` }, ctx) as { error?: string };
      expect(r.error, domain).toMatch(/invité/);
    }
    expect(ha.callService).toHaveBeenCalledTimes(1);
  });
});
