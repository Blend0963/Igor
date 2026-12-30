// `nives.dns_rule` n'est pas un outil du modèle : ni appelé, ni écrit dans une automatisation.
import { describe, expect, it, vi } from "vitest";
import type { HomeAssistantClient } from "../ha/client.js";
import { handleToolCall } from "./tool-handler.js";

describe("les règles du DNS sont réservées à la page Homelab", () => {
  it("refuse, sans rien demander à Home Assistant", async () => {
    const appels = vi.fn(), ha = new Proxy({}, { get: () => appels }) as unknown as HomeAssistantClient;
    for (const [outil, x] of [
      ["call_service", { domain: "nives", service: "dns_rule", data: { domaine: "exemple.test", action: "autoriser" } }], ["call_service", { domain: " Nives ", service: "NIVES.dns_rule" }],
      ["create_automation", { config: { actions: [{ action: "nives.dns_rule", data: {} }] } }], ["write_config_file", { content: "- service: nives.dns_rule" }],
    ] as const) expect(await handleToolCall(ha, outil, x as Record<string, unknown>)).toMatchObject({ error: expect.stringMatching(/NOTHING was done/) });
    expect(appels).not.toHaveBeenCalled();
  });
});
