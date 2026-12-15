import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeAssistantClient } from "../ha/client.js";
import { handleToolCall } from "./tool-handler.js";
import { HOME_EXTRA_TOOLS, TOOL_DEFINITIONS, toolsForMode } from "./tool-definitions.js";
import { deviceToolRefusal, isDeviceTool } from "./device-turn.js";
import { withheldAfterPhoneRead } from "./phone-tools.js";
import { viderAutorisations } from "../sources/lecture.js";

const ha = {} as HomeAssistantClient;
const REACH = { mayCall: () => true, mayRead: () => true };
const json = (corps: unknown, ok = true, status = 200): Response => ({ ok, status, headers: new Headers(), text: async () => JSON.stringify(corps), json: async () => corps }) as unknown as Response;

describe("web_search : SearXNG d'abord, Mistral en repli", () => {
  const AVANT = { cle: process.env.MISTRAL_API_KEY, url: process.env.SEARXNG_URL };
  beforeEach(() => { viderAutorisations(); });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const [k, v] of [["MISTRAL_API_KEY", AVANT.cle], ["SEARXNG_URL", AVANT.url]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });

  it("recherche_url réglée : SearXNG répond, Mistral n'est pas appelé (aucun coût)", async () => {
    process.env.SEARXNG_URL = "http://10.0.0.5:8888";
    process.env.MISTRAL_API_KEY = "cle-de-test-0123456789";
    const appels: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      appels.push(String(u));
      return json({ results: [{ title: "Un résultat", url: "http://exemple.test/a", content: "Un extrait" }] });
    }));
    const out = (await handleToolCall(ha, "web_search", { query: "tarte tatin" })) as { fournisseur?: string; resultats?: Array<{ titre: string }> };
    vi.unstubAllGlobals();
    expect(out.fournisseur).toBe("SearXNG (local)");
    expect(out.resultats?.[0].titre).toBe("Un résultat");
    expect(appels).toHaveLength(1);
    expect(appels[0]).toContain("http://10.0.0.5:8888/search?");
  });

  it("SearXNG en panne et clé Mistral : l'appel Mistral actuel, et il le dit", async () => {
    process.env.SEARXNG_URL = "http://10.0.0.5:8888";
    process.env.MISTRAL_API_KEY = "cle-de-test-0123456789";
    const appels: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      appels.push(String(u));
      if (String(u).startsWith("http://10.0.0.5")) throw new Error("ECONNREFUSED");
      return json({ outputs: [{ type: "message.output", content: "trouvé" }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }));
    const out = (await handleToolCall(ha, "web_search", { query: "tarte" })) as { provider?: string; repli?: string };
    vi.unstubAllGlobals();
    expect(out.provider).toBe("Mistral web_search");
    expect(out.repli).toMatch(/online search/);
    expect(appels.some((u) => u.startsWith("https://api.mistral.ai/"))).toBe(true);
  });

  it("SearXNG en panne sans clé Mistral : une erreur claire, pas de réponse inventée", async () => {
    process.env.SEARXNG_URL = "http://10.0.0.5:8888";
    delete process.env.MISTRAL_API_KEY;
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("ECONNREFUSED"); }));
    const out = (await handleToolCall(ha, "web_search", { query: "tarte" })) as { error?: string };
    vi.unstubAllGlobals();
    expect(out.error).toMatch(/could not search the web/);
  });

  it("ni SearXNG ni Mistral : l'erreur d'avant", async () => {
    delete process.env.SEARXNG_URL;
    delete process.env.MISTRAL_API_KEY;
    const out = (await handleToolCall(ha, "web_search", { query: "tarte" })) as { error?: string };
    expect(out.error).toMatch(/not configured/);
  });

  it("une adresse SearXNG publique est ignorée (réglage invalide) : comme non réglée", async () => {
    process.env.SEARXNG_URL = "https://searx.example.org";
    delete process.env.MISTRAL_API_KEY;
    const out = (await handleToolCall(ha, "web_search", { query: "tarte" })) as { error?: string };
    expect(out.error).toMatch(/not configured/);
  });
});

describe("actualites, bourse, lire_article dans le gestionnaire et les listes", () => {
  it("offerts en voix, en texte et dans les fils, sans clé Mistral", () => {
    const sans = { enabled: false, libraryIds: [], connectors: [] };
    for (const mode of ["voice", "text", "thread"] as const) {
      const noms = toolsForMode(mode, sans).map((t) => t.name);
      expect(noms, mode).toEqual(expect.arrayContaining(["actualites", "bourse", "lire_article"]));
    }
    expect(HOME_EXTRA_TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(["actualites", "bourse", "lire_article"]));
    expect(TOOL_DEFINITIONS.map((t) => t.name)).not.toContain("actualites");
  });

  it("permis à un appareil (mur, téléphone, autoradio) : lecture publique seulement", () => {
    for (const t of ["actualites", "bourse", "lire_article"]) {
      expect(isDeviceTool(t), t).toBe(true);
      expect(deviceToolRefusal(t, {}, REACH, new Set())).toBeUndefined();
    }
  });

  it("bourse (des mots libres partent au dehors) est retenue après une lecture privée ; les titres ne le sont pas", () => {
    expect(withheldAfterPhoneRead("bourse", { noms: ["x"] })).toBe(true);
    expect(withheldAfterPhoneRead("actualites", {})).toBe(false);
  });

  it("lire_article dans le gestionnaire : refuse une adresse que personne n'a rendue", async () => {
    viderAutorisations();
    const out = (await handleToolCall(ha, "lire_article", { url: "https://exemple.test/jamais" })) as { error?: string };
    expect(out.error).toMatch(/cannot be read/);
  });

  it("tâche sans personne (briefing du matin) : actualites reste permise", async () => {
    const out = await handleToolCall(ha, "actualites", { theme: "inconnu" }, { unattended: true });
    expect((out as { error?: string }).error).not.toMatch(/not available|refus/i);
  });
});
