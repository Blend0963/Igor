import { describe, expect, it } from "vitest";
import { ECOUTER_MUSIQUE, ECOUTER_MUSIQUE_TOOL, MUSIQUE_CHIP, outilsMusique } from "./musique-outil.js";
import { toolRefusal } from "./tool-policy.js";
import { isDeviceTool, deviceToolRefusal } from "./device-turn.js";
import { handleToolCall } from "./tool-handler.js";
import { buildSystemPromptText } from "./prompts.js";
import type { HomeAssistantClient } from "../ha/client.js";
import type { ActionChip } from "./action-chips.js";

const REACH = { mayCall: () => false, mayRead: () => false };
const ha = {} as HomeAssistantClient;

describe("ecouter_musique : l'IA comprend qu'il faut écouter, l'appareil écoute", () => {
  it("n'a pas d'argument", () => {
    expect(ECOUTER_MUSIQUE_TOOL.name).toBe(ECOUTER_MUSIQUE);
    expect(ECOUTER_MUSIQUE_TOOL.parameters).toEqual({ type: "object", properties: {}, required: [] });
  });

  it("n'est offert qu'au tour d'un appareil qui peut écouter", () => {
    expect(outilsMusique({ ecouteMusique: true })).toEqual([ECOUTER_MUSIQUE_TOOL]);
    // Un appareil borné par son rôle (téléphone, autoradio) : l'outil est dans sa liste courte.
    expect(outilsMusique({ ecouteMusique: true, fromDevice: true })).toEqual([ECOUTER_MUSIQUE_TOOL]);
    expect(isDeviceTool(ECOUTER_MUSIQUE)).toBe(true);
    expect(deviceToolRefusal(ECOUTER_MUSIQUE, {}, REACH, new Set())).toBeUndefined();
    // Assist, EAR, le site, un fil, une tâche planifiée : jamais.
    expect(outilsMusique({})).toEqual([]);
    expect(outilsMusique({ fromDevice: true })).toEqual([]);
    expect(outilsMusique({ unattended: true })).toEqual([]);
    expect(toolRefusal(ECOUTER_MUSIQUE, {})).toMatch(/device/);
  });

  it("refusé par le gestionnaire hors d'un tour d'appareil, sans puce", async () => {
    const actions: ActionChip[] = [];
    const out = (await handleToolCall(ha, ECOUTER_MUSIQUE, {}, { actions })) as { error?: string };
    expect(out.error).toBeDefined();
    expect(actions).toEqual([]);
    const assist = (await handleToolCall(ha, ECOUTER_MUSIQUE, {}, { actions, fromDevice: REACH })) as { error?: string };
    expect(assist.error).toBeDefined();
    expect(actions).toEqual([]);
  });

  it("dans un tour d'appareil : une puce « musique », aucun appel au dehors, et le modèle dit seulement « J'écoute. »", async () => {
    const actions: ActionChip[] = [];
    const out = (await handleToolCall(ha, ECOUTER_MUSIQUE, {}, { actions, ecouteMusique: true, fromDevice: REACH })) as { success?: boolean; message?: string };
    expect(out.success).toBe(true);
    expect(out.message).toContain("J'écoute.");
    expect(actions).toEqual([MUSIQUE_CHIP]);
    expect(MUSIQUE_CHIP.kind).toBe("musique");
    // Deux appels dans le même tour : une seule puce.
    await handleToolCall(ha, ECOUTER_MUSIQUE, {}, { actions, ecouteMusique: true });
    expect(actions).toEqual([MUSIQUE_CHIP]);
  });

  it("refusé après un autre outil du même tour : un texte lu (web, message, état) ne fait jamais ouvrir le micro", async () => {
    const actions: ActionChip[] = [];
    const ctx = { actions, ecouteMusique: true, fromDevice: REACH };
    // Un autre outil d'abord (ici refusé, peu importe : il a pu lire quelque chose).
    await handleToolCall(ha, "outil_inconnu", {}, ctx).catch(() => undefined);
    const out = (await handleToolCall(ha, ECOUTER_MUSIQUE, {}, ctx)) as { error?: string };
    expect(out.error).toMatch(/first/);
    expect(actions).toEqual([]);
  });

  it("le prompt vocal dit d'appeler l'outil quand il est offert, et de ne jamais inventer un titre", () => {
    const text = buildSystemPromptText([], true);
    expect(text).toContain(ECOUTER_MUSIQUE);
    expect(text).toMatch(/NEVER guess or invent a song title/);
  });
});
