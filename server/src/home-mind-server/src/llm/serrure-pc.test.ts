/**
 * La serrure depuis un PC (décision du 27 décembre 2026) : un tour d'Igor demandé par un PC, même administrateur,
 * ne commande jamais une serrure. Le tour reste entier pour tout le reste, et la serrure se lit toujours.
 */
import { describe, expect, it, vi } from "vitest";
import { handleToolCall, type ToolContext } from "./tool-handler.js";
import type { HomeAssistantClient } from "../ha/client.js";
import { serrureRefusee } from "./serrure-pc.js";

// Tout est inventé.
const haDe = () => ({
  getEntities: vi.fn().mockResolvedValue([]),
  getState: vi.fn().mockResolvedValue({ entity_id: "lock.entree", state: "locked", attributes: {} }),
  callService: vi.fn().mockResolvedValue([]),
}) as unknown as HomeAssistantClient & { callService: ReturnType<typeof vi.fn>; getState: ReturnType<typeof vi.fn> };

describe("serrureRefusee : ce qu'un tour demandé par un PC ne lance pas", () => {
  it.each([
    [{ domain: "lock", service: "unlock", entity_id: "lock.entree" }],
    [{ domain: "lock", service: "open", entity_id: "lock.entree" }],
    [{ domain: "lock", service: "lock", entity_id: "lock.entree" }],
    [{ domain: " LOCK ", service: "unlock", entity_id: "lock.entree" }],
    [{ domain: "lock", service: "unlock" }],
    [{ domain: "homeassistant", service: "turn_off", entity_id: "lock.entree" }],
    [{ domain: "homeassistant", service: "toggle", entity_id: ["light.salon", "LOCK.Entree"] }],
    [{ domain: "homeassistant", service: "toggle", entity_id: "light.salon, lock.entree" }],
    [{ domain: "homeassistant", service: "turn_off", data: { entity_id: "lock.entree" } }],
    [{ domain: "homeassistant", service: "turn_off", data: { target: { entity_id: ["lock.entree"] } } }],
    // Une cible large (toute une zone, un appareil, une étiquette) par un service général : elle peut contenir la serrure.
    [{ domain: "homeassistant", service: "turn_off", data: { area_id: "entree" } }],
    [{ domain: "homeassistant", service: "toggle", data: { target: { device_id: "abc" } } }],
    [{ domain: "homeassistant", service: "turn_off", label_id: "portes" }],
  ])("refusé : %j", (input) => {
    expect(serrureRefusee("call_service", input)).toMatch(/NOTHING was done/);
  });

  it.each([
    [{ domain: "light", service: "turn_on", entity_id: "light.salon" }],
    [{ domain: "light", service: "turn_off", data: { area_id: "entree" } }],       // un service de lampe n'atteint pas une serrure
    [{ domain: "cover", service: "open_cover", entity_id: "cover.salon" }],
    [{ domain: "homeassistant", service: "turn_off", entity_id: "light.salon" }],
    [{ domain: "light", service: "turn_on", entity_id: "light.lock_voyant" }],     // « lock » dans un nom n'est pas une serrure
    [{ domain: "input_text", service: "set_value", entity_id: "input_text.note", data: { value: "lock.entree est fermée" } }],
  ])("permis : %j", (input) => {
    expect(serrureRefusee("call_service", input)).toBeUndefined();
  });

  it("les lectures passent : la serrure se lit", () => {
    for (const outil of ["get_state", "get_history", "get_entities", "search_entities"]) expect(serrureRefusee(outil, { entity_id: "lock.entree" }), outil).toBeUndefined();
  });
});

describe("l'outil call_service d'un tour demandé par un PC", () => {
  it("la serrure n'est pas commandée, Home Assistant n'est pas appelé ; une lampe part", async () => {
    const ha = haDe();
    const ctx = { sansSerrure: true } as ToolContext;
    for (const input of [{ domain: "lock", service: "unlock", entity_id: "lock.entree" }, { domain: "homeassistant", service: "turn_off", entity_id: "lock.entree" }]) {
      const r = await handleToolCall(ha, "call_service", input, ctx) as { error?: string };
      expect(r.error).toMatch(/NOTHING was done/);
    }
    expect(ha.callService).not.toHaveBeenCalled();
    await handleToolCall(ha, "call_service", { domain: "light", service: "turn_on", entity_id: "light.salon" }, ctx);
    expect(ha.callService).toHaveBeenCalledTimes(1);
  });

  it("la serrure se lit depuis le PC", async () => {
    const ha = haDe();
    const r = await handleToolCall(ha, "get_state", { entity_id: "lock.entree" }, { sansSerrure: true } as ToolContext) as { error?: string };
    expect(r.error).toBeUndefined();
    expect(ha.getState).toHaveBeenCalled();
  });

  it("sans cette marque (le téléphone, le site), rien ne change : la serrure n'est pas refusée par cette règle", async () => {
    const ha = haDe();
    const r = await handleToolCall(ha, "call_service", { domain: "lock", service: "lock", entity_id: "lock.entree" }, {} as ToolContext) as { error?: string };
    expect(String(r?.error ?? "")).not.toMatch(/from a PC/);
  });
});
