/**
 * La parole locale dans le moteur (lot 2, llm/parole-locale.ts) : qui répond à un tour dit, le repli sur le modèle
 * en ligne, le fil « Igor local », et ce que la réponse dit de qui a répondu (modele, repli).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Config } from "../config.js";
import type { IMemoryStore } from "../memory/interface.js";
import type { IConversationStore } from "../memory/types.js";
import type { IFactExtractor } from "./interface.js";
import type { HomeAssistantClient } from "../ha/client.js";
import type { DeviceScanner } from "../ha/device-scanner.js";
import type { TopologyScanner } from "../ha/topology-scanner.js";

function makeStream(chunks: object[]) {
  return {
    [Symbol.asyncIterator]() {
      let i = 0;
      return { async next() { return i < chunks.length ? { value: chunks[i++], done: false as const } : { value: undefined, done: true as const }; } };
    },
  };
}
const reply = (text: string) => makeStream([{ choices: [{ delta: { content: text }, finish_reason: "stop" }] }]);

const mockCreate = vi.fn();
vi.mock("openai", () => ({
  default: class MockOpenAI {
    baseURL: string;
    timeout?: number;
    maxRetries?: number;
    chat: { completions: { create: typeof mockCreate; baseURL: string } };
    constructor(opts?: { baseURL?: string; timeout?: number; maxRetries?: number }) {
      this.baseURL = opts?.baseURL ?? "https://api.openai.com/v1";
      this.timeout = opts?.timeout;
      this.maxRetries = opts?.maxRetries;
      this.chat = { completions: { create: mockCreate, baseURL: this.baseURL } };
    }
  },
}));
vi.mock("./tool-handler.js", () => ({
  handleToolCall: vi.fn().mockResolvedValue({ state: "on" }),
  extractAndStoreFacts: vi.fn().mockResolvedValue(1),
}));
vi.mock("./order-check.js", () => ({ askIsOrder: vi.fn().mockResolvedValue({ order: false }) }));

import { OpenAIChatEngine } from "./openai-client.js";
import { handleToolCall } from "./tool-handler.js";
import { entretenirParole, oublierRechauffage } from "./parole-locale.js";
import { CONSIGNE_PAROLE_ENTRAINEE } from "./parole-entrainee.js";

const PAROLE = "http://192.0.2.10:8182/v1";
/** L'adresse de l'appel n (mock.contexts : le `completions` du client qui a appelé). */
const where = (n: number) => (mockCreate.mock.contexts[n] as { baseURL: string }).baseURL;
const systemOf = (n: number) => (mockCreate.mock.calls[n][0].messages as Array<{ role: string; content: string }>).filter((m) => m.role === "system").map((m) => m.content).join("\n");

describe("la parole locale dans le moteur", () => {
  let config: Config;
  let deps: [IMemoryStore, IConversationStore, IFactExtractor, HomeAssistantClient, DeviceScanner, TopologyScanner];
  const engine = (extra: Partial<Config> = {}) => new OpenAIChatEngine({ ...config, ...extra } as Config, ...deps);
  const device = { userId: "u", conversationId: "mado-thread:app-tel1", isVoice: true, spoken: true as const, message: "raconte-moi une blague" };

  beforeEach(() => {
    mockCreate.mockReset();
    oublierRechauffage();
    vi.stubEnv("LOCAL_SPEECH_URL", "http://192.0.2.10:8182");
    config = { llmProvider: "openai", llmModel: "mistral-large-latest", openaiApiKey: "k", memoryTokenLimit: 1500 } as Config;
    deps = [
      { getFactsWithinTokenLimit: vi.fn().mockResolvedValue([]) } as unknown as IMemoryStore,
      { getConversationHistory: vi.fn().mockReturnValue([]), storeMessage: vi.fn() } as unknown as IConversationStore,
      {} as IFactExtractor,
      { getEntities: vi.fn().mockResolvedValue([]), listScripts: vi.fn().mockResolvedValue([]) } as unknown as HomeAssistantClient,
      { refreshIfStale: vi.fn(), hasProfiles: () => false } as unknown as DeviceScanner,
      { refreshIfStale: vi.fn(), hasLayout: () => false } as unknown as TopologyScanner,
    ];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("le tour dit d'un appareil va à la parole, avec la consigne sobre ; la réponse dit « local »", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    mockCreate.mockResolvedValueOnce(reply("Pourquoi les plongeurs plongent-ils en arrière ?"));
    const r = await engine().chat(device);
    expect(where(0)).toBe(PAROLE);
    expect(mockCreate.mock.calls[0][0].model).toBe("igor-parole");
    expect(systemOf(0)).toMatch(/jamais la personne « Monsieur », « Madame »/);
    expect(r).toMatchObject({ modele: "local" });
    expect(r.repli).toBeUndefined();
    expect(log.mock.calls.map((c) => String(c[0])).some((l) => /^\[temps\] voix modele=local ms=\d+$/.test(l))).toBe(true);
  });

  it("« Igor, tais-toi » dit à voix haute : aucune réponse, aucun modèle appelé (0.96.0)", async () => {
    const r = await engine().chat({ ...device, message: "Igor, tais-toi !" });
    expect(r.response).toBe("");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("« tais-toi » écrit dans un fil : le modèle répond comme avant", async () => {
    mockCreate.mockResolvedValueOnce(reply("Bien."));
    const r = await engine().chat({ userId: "u", conversationId: "mado-thread:x", message: "tais-toi" });
    expect(mockCreate).toHaveBeenCalled();
    expect(r.response).toBe("Bien.");
  });

  it("une réponse de la parole : sa demande est gardée pour l'entretien", async () => {
    mockCreate.mockResolvedValueOnce(reply("Bonjour.")).mockResolvedValue({});
    await engine().chat(device);
    expect(await entretenirParole(() => {})).toBe(1);
    expect(where(1)).toBe(PAROLE);
    expect(mockCreate.mock.calls[1][0]).toMatchObject({ max_tokens: 1, messages: mockCreate.mock.calls[0][0].messages });
  });

  it("la voix en local : outils légers et 6 messages d'historique ; en ligne, tout comme avant", async () => {
    const history = vi.mocked(deps[1].getConversationHistory);
    mockCreate.mockResolvedValueOnce(reply("Bonjour."));
    await engine().chat(device);
    const noms = (mockCreate.mock.calls[0][0].tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
    expect(noms).toContain("call_service");
    expect(noms).not.toContain("create_automation");
    expect(noms).not.toContain("car_navigate");
    expect(history.mock.calls[0][1]).toBe(6);
    vi.stubEnv("IA_ROLE_VOIX", "en_ligne");
    mockCreate.mockResolvedValueOnce(reply("Bonjour."));
    await engine().chat(device);
    const enLigne = (mockCreate.mock.calls[1][0].tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
    expect(enLigne).toContain("create_automation");
    expect(history.mock.calls[1][1]).toBeGreaterThan(6);
  });

  it("une demande qui a besoin d'un outil retiré : directement en ligne, avec tous les outils, et la réponse le dit", async () => {
    mockCreate.mockResolvedValueOnce(reply("C'est parti pour le bureau."));
    const r = await engine().chat({ ...device, message: "emmène-moi au bureau" });
    expect(where(0)).not.toBe(PAROLE);
    expect(mockCreate.mock.calls[0][0].model).toBe("mistral-large-latest");
    expect(r).toMatchObject({ modele: "en_ligne", aiguille: true });
    expect(r.repli).toBeUndefined();
  });

  it("le rôle voix en ligne : comme avant", async () => {
    vi.stubEnv("IA_ROLE_VOIX", "en_ligne");
    mockCreate.mockResolvedValueOnce(reply("Bonjour."));
    const r = await engine().chat(device);
    expect(where(0)).not.toBe(PAROLE);
    expect(mockCreate.mock.calls[0][0].model).toBe("mistral-large-latest");
    expect(r.modele).toBe("en_ligne");
  });

  it("la parole muette : le modèle en ligne répond, et la réponse le dit (repli)", async () => {
    mockCreate.mockRejectedValueOnce(new Error("Request timed out.")).mockResolvedValueOnce(reply("Bonjour."));
    const r = await engine().chat(device);
    expect(where(0)).toBe(PAROLE);
    expect(where(1)).not.toBe(PAROLE);
    expect(mockCreate.mock.calls[1][0].model).toBe("mistral-large-latest");
    expect(r).toMatchObject({ response: "Bonjour.", modele: "en_ligne", repli: true });
    // Replié en ligne, le tour retrouve tous ses outils ; la parole avait la liste légère.
    const noms = (n: number) => (mockCreate.mock.calls[n][0].tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
    expect(noms(0)).not.toContain("create_automation");
    expect(noms(1)).toContain("create_automation");
    // Puis la parole relit la même demande en arrière-plan, pour la question suivante.
    await vi.waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(3));
    expect(where(2)).toBe(PAROLE);
    expect(mockCreate.mock.calls[2][0]).toMatchObject({ max_tokens: 1, stream: false });
    expect(mockCreate.mock.calls[2][0].messages).toEqual(mockCreate.mock.calls[0][0].messages);
    expect(mockCreate.mock.calls[2][0].tools).toEqual(mockCreate.mock.calls[0][0].tools);
    expect(mockCreate.mock.calls[2][1]).toMatchObject({ timeout: 180_000 });
  });

  it("la parole qui lit sans dire un mot en 8 s : abandonnée, le modèle en ligne répond", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const silencieux = (_b: unknown, o?: { signal?: AbortSignal }) => ({
        [Symbol.asyncIterator]() {
          return { next: () => new Promise((_r, rej) => o?.signal?.addEventListener("abort", () => rej(new Error("Request was aborted.")))) };
        },
      });
      mockCreate.mockImplementationOnce(silencieux).mockResolvedValueOnce(reply("Bonjour.")).mockResolvedValue({});
      const p = engine().chat(device);
      await vi.advanceTimersByTimeAsync(8_100);
      const r = await p;
      expect(where(1)).not.toBe(PAROLE);
      expect(r).toMatchObject({ response: "Bonjour.", modele: "en_ligne", repli: true });
      await vi.advanceTimersByTimeAsync(10);
      expect(mockCreate.mock.calls[2]?.[0]).toMatchObject({ max_tokens: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("un fil « Igor local » dont la parole se tait 8 s : le modèle en ligne répond", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const silencieux = (_b: unknown, o?: { signal?: AbortSignal }) => ({
        [Symbol.asyncIterator]() {
          return { next: () => new Promise((_r, rej) => o?.signal?.addEventListener("abort", () => rej(new Error("Request was aborted.")))) };
        },
      });
      mockCreate.mockImplementationOnce(silencieux).mockResolvedValueOnce(reply("Écrit.")).mockResolvedValue({});
      const p = engine().chat({ userId: "u", conversationId: "mado-thread:abc", message: "bonjour", model: "igor-local", signal: new AbortController().signal });
      await vi.advanceTimersByTimeAsync(8_100);
      const r = await p;
      expect(where(1)).not.toBe(PAROLE);
      expect(r).toMatchObject({ response: "Écrit.", repli: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("la parole muette 8 s dont le flux finit sans erreur (comme le vrai SDK) : repli quand même", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      // Le SDK d'OpenAI termine le flux sans lever d'erreur quand son signal est coupé.
      const finitSansErreur = (_b: unknown, o?: { signal?: AbortSignal }) => ({
        [Symbol.asyncIterator]() {
          return { next: () => new Promise((r) => o?.signal?.addEventListener("abort", () => r({ value: undefined, done: true }))) };
        },
      });
      mockCreate.mockImplementationOnce(finitSansErreur).mockResolvedValueOnce(reply("Bonjour.")).mockResolvedValue({});
      const p = engine().chat(device);
      await vi.advanceTimersByTimeAsync(8_100);
      const r = await p;
      expect(where(1)).not.toBe(PAROLE);
      expect(r).toMatchObject({ response: "Bonjour.", modele: "en_ligne", repli: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("une erreur de taille : repli, sans réchauffage", async () => {
    mockCreate.mockRejectedValueOnce(new Error("400 request exceeds the available context size")).mockResolvedValueOnce(reply("Bonjour."));
    await engine().chat(device);
    await new Promise((r) => setTimeout(r, 20));
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("les outils permis à l'appareil restent offerts à la parole (sources d'Igor comprises)", async () => {
    vi.mocked(handleToolCall).mockResolvedValueOnce({ titres: ["Un titre"] });
    mockCreate
      .mockResolvedValueOnce(makeStream([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "actualites", arguments: "{}" } }] }, finish_reason: "tool_calls" }] }]))
      .mockResolvedValueOnce(reply("Le titre du jour : un titre."));
    const r = await engine().chat({ ...device, message: "raconte-moi quelque chose", fromDevice: { mayRead: () => true, mayAct: () => false } as never });
    const names = (mockCreate.mock.calls[0][0].tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
    expect(names).toEqual(expect.arrayContaining(["actualites", "bourse", "lire_article", "web_search"]));
    expect(vi.mocked(handleToolCall).mock.calls[0][1]).toBe("actualites");
    expect(where(1)).toBe(PAROLE);
    expect(r).toMatchObject({ response: "Le titre du jour : un titre.", modele: "local" });
  });

  it("une question d'actualités : la parole n'a d'abord que l'outil des actualités, et doit l'appeler", async () => {
    vi.mocked(handleToolCall).mockResolvedValueOnce({ titres: ["Un titre"] });
    mockCreate
      .mockResolvedValueOnce(makeStream([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "actualites", arguments: "{}" } }] }, finish_reason: "tool_calls" }] }]))
      .mockResolvedValueOnce(reply("Le titre du jour : un titre."));
    const r = await engine().chat({ ...device, message: "quelles sont les actus du jour ?", fromDevice: { mayRead: () => true, mayAct: () => false } as never });
    const premier = mockCreate.mock.calls[0][0];
    expect((premier.tools as Array<{ function: { name: string } }>).map((t) => t.function.name)).toEqual(["actualites"]);
    expect(premier.tool_choice).toBe("required");
    // Une fois lue, la suite retrouve les outils de la parole, sans obligation.
    const second = mockCreate.mock.calls[1][0];
    expect((second.tools as Array<{ function: { name: string } }>).length).toBeGreaterThan(1);
    expect(second.tool_choice).toBeUndefined();
    expect(r).toMatchObject({ response: "Le titre du jour : un titre.", modele: "local" });
  });

  it("la voix entraînée : consigne courte, contexte du moment, outils raccourcis ; repliée en ligne, tout revient", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    mockCreate.mockResolvedValueOnce(reply("Bonjour."));
    await engine().chat(device);
    const msgs = (n: number) => mockCreate.mock.calls[n][0].messages as Array<{ role: string; content: string }>;
    const tools = (n: number) => mockCreate.mock.calls[n][0].tools as Array<{ function: { name: string; description?: string; parameters?: { properties?: Record<string, { description?: string }> } } }>;
    // La parole : exactement la forme du jeu d'entraînement.
    expect(msgs(0)[0].content).toBe(CONSIGNE_PAROLE_ENTRAINEE);
    // Un seul message système, en premier (gabarit de Ministral) ; le contexte ouvre la demande.
    expect(msgs(0).slice(1).some((m) => m.role === "system")).toBe(false);
    expect(msgs(0).at(-1)).toMatchObject({ role: "user" });
    expect(msgs(0).at(-1)!.content).toMatch(/^## Maintenant\n[\s\S]*\n\n## Demande\n/);
    const call = tools(0).find((t) => t.function.name === "call_service")!;
    expect(call.function.description!.length).toBeLessThanOrEqual(160);
    expect(Object.values(call.function.parameters?.properties ?? {}).every((p) => p.description === undefined)).toBe(true);
    // Le repli en ligne : la consigne complète et toutes les descriptions.
    mockCreate.mockRejectedValueOnce(new Error("Request timed out.")).mockResolvedValueOnce(reply("Bonjour.")).mockResolvedValue({});
    await engine().chat(device);
    expect(where(1)).toBe(PAROLE);
    expect(where(2)).not.toBe(PAROLE);
    expect(msgs(2)[0].content).not.toBe(CONSIGNE_PAROLE_ENTRAINEE);
    expect(msgs(2).some((m) => m.content.startsWith("## Maintenant"))).toBe(false);
    expect(tools(2).find((t) => t.function.name === "call_service")!.function.description!.length).toBeGreaterThan(160);
  });

  it("la personnalité : exemples de ton dans la demande, thème tiré pour une blague, consigne fixe", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    mockCreate.mockResolvedValueOnce(reply("Pourquoi les fromages ne mentent-ils jamais ? Ils sont trop affinés."));
    await engine().chat(device);
    const msgs = mockCreate.mock.calls[0][0].messages as Array<{ role: string; content: string }>;
    expect(msgs[0].content).toBe(CONSIGNE_PAROLE_ENTRAINEE);
    expect(msgs[0].content).toMatch(/tu n'as pas de corps/);
    expect(msgs[0].content).not.toMatch(/« Un thé/);
    const demande = msgs.at(-1)!.content;
    expect(demande).toMatch(/## Ton d'Igor[\s\S]*\n\n## Demande\nraconte-moi une blague\n\(Thème de la blague : /);
  });

  it("le filet : une réponse qui promet un geste n'est pas dite, la parole est redemandée une fois avec le rappel", async () => {
    let rappel = "";
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockCreate
      .mockResolvedValueOnce(reply("Je vais vous servir un verre d'eau. Bonne soirée."))
      .mockImplementationOnce(async (body: { messages: Array<{ content: string }> }) => {
        rappel = body.messages.at(-1)!.content;
        return reply("Je n'ai hélas pas de mains. Voulez-vous une lumière plus douce ?");
      })
      .mockResolvedValue({});
    const dits: string[] = [];
    const r = await engine().chat({ ...device, message: "tu peux m'apporter un verre d'eau ?" }, (c) => dits.push(c));
    expect(mockCreate.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(rappel).toMatch(/^Rappel : tu n'as pas de corps/);
    // Le rappel ne reste pas dans la conversation du tour.
    expect((mockCreate.mock.calls[1][0].messages as Array<{ content: string }>).some((m) => m.content.startsWith("Rappel"))).toBe(false);
    expect(dits.join("")).not.toMatch(/servir/);
    expect(r.response).toBe("Je n'ai hélas pas de mains. Voulez-vous une lumière plus douce ?");
  });

  it("le filet : un début déjà dit n'est pas répété ; la réponse s'arrête là, sans relance", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockCreate.mockResolvedValueOnce(reply("Bien sûr. Je vais vous servir un verre d'eau.")).mockResolvedValue({});
    const dits: string[] = [];
    const r = await engine().chat({ ...device, message: "tu peux m'apporter un verre d'eau ?" }, (c) => dits.push(c));
    expect(dits.join("").trim()).toBe("Bien sûr.");
    expect(r.response.trim()).toBe("Bien sûr.");
    expect(mockCreate.mock.calls.filter((c) => (c[0].max_tokens ?? 0) !== 1)).toHaveLength(1);
  });

  it("le filet : deux réponses retenues de suite, une phrase sûre plutôt que le silence", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockCreate.mockResolvedValueOnce(reply("Je vous apporte un thé.")).mockResolvedValueOnce(reply("Je vous apporte un café.")).mockResolvedValue({});
    const dits: string[] = [];
    const r = await engine().chat({ ...device, message: "un thé ?" }, (c) => dits.push(c));
    expect(r.response).toMatch(/^Je n'ai hélas pas de mains/);
    expect(dits.join("")).toBe(r.response);
  });

  it("le filet : une action annoncée sans outil est retenue ; avec l'outil elle est dite", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockCreate
      .mockResolvedValueOnce(reply("Je baisse les lumières du salon."))
      .mockResolvedValueOnce(reply("Voulez-vous que je baisse les lumières du salon ?"))
      .mockResolvedValue({});
    const dits: string[] = [];
    const r = await engine().chat({ ...device, message: "je suis fatigué" }, (c) => dits.push(c));
    expect(dits.join("")).toBe("Voulez-vous que je baisse les lumières du salon ?");
    expect(r.response).toBe("Voulez-vous que je baisse les lumières du salon ?");
  });

  it("le filet : « je m'occupe du reste » est retiré, sans redemander", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    mockCreate.mockResolvedValueOnce(reply("Reposez-vous, je m'occupe du reste.")).mockResolvedValue({});
    const dits: string[] = [];
    const r = await engine().chat({ ...device, message: "je vais me coucher" }, (c) => dits.push(c));
    expect(dits.join("")).toBe("Reposez-vous.");
    expect(r.response).toBe("Reposez-vous.");
    expect(mockCreate.mock.calls.filter((c) => (c[0].max_tokens ?? 0) !== 1)).toHaveLength(1);
  });

  it("la voix entraînée : un ordre bien fait se tait (pas d'erreur), un échec se dit toujours", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    const appel = () => makeStream([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "call_service", arguments: "{\"domain\":\"light\",\"service\":\"turn_on\",\"entity_id\":\"light.salon\"}" } }] }, finish_reason: "tool_calls" }] }]);
    // Le vrai gestionnaire pose l'encart de l'action réussie (llm/action-chips.ts).
    vi.mocked(handleToolCall).mockImplementationOnce(async (_ha, _n, _i, ctx) => { ctx?.actions?.push({ kind: "on", label: "Salon · allumée" }); return [{ entity_id: "light.salon", state: "on" }]; });
    mockCreate.mockResolvedValueOnce(appel()).mockResolvedValueOnce(reply("")).mockResolvedValue({});
    const dits: string[] = [];
    const r = await engine().chat({ ...device, message: "allume le salon" }, (c) => dits.push(c));
    expect(r.response).toBe("");
    expect(r.error).toBeUndefined();
    expect(dits.join("")).toBe("");
    // Un échec : le modèle en ligne reprend le tour et le dit.
    vi.mocked(handleToolCall).mockResolvedValueOnce({ error: "Entity is unavailable." });
    mockCreate.mockResolvedValueOnce(appel()).mockResolvedValueOnce(reply("La lumière du salon ne répond pas.")).mockResolvedValue({});
    const r2 = await engine().chat({ ...device, message: "allume le salon" });
    expect(r2.response).toBe("La lumière du salon ne répond pas.");
    expect(r2.repli).toBe(true);
    // Réussi mais sans encart à montrer : un mot court plutôt qu'un silence qui ne dirait rien.
    mockCreate.mockResolvedValueOnce(appel()).mockResolvedValueOnce(reply("")).mockResolvedValue({});
    const r3 = await engine().chat({ ...device, message: "allume le salon" });
    expect(r3.response).toBe("C'est fait.");
  });

  it("la voix entraînée bute (appareil introuvable) : le modèle en ligne reprend aussitôt le tour", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const cherche = makeStream([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "search_entities", arguments: "{\"query\":\"scène tamisée\"}" } }] }, finish_reason: "tool_calls" }] }]);
    vi.mocked(handleToolCall).mockResolvedValueOnce([]);
    mockCreate.mockResolvedValueOnce(cherche).mockResolvedValueOnce(reply("Je n'ai pas de scène tamisée.")).mockResolvedValue({});
    const r = await engine().chat({ ...device, message: "mets la scène tamisée" });
    expect(where(0)).toBe(PAROLE);
    expect(where(1)).not.toBe(PAROLE);
    expect(r.response).toBe("Je n'ai pas de scène tamisée.");
    expect(r.repli).toBe(true);
  });

  it("la voix entraînée appelle deux fois le même outil : le modèle en ligne reprend (0.96.0)", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    const meteo = () => makeStream([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "montrer", arguments: "{\"type\":\"meteo\",\"ref\":{\"lieu\":\"maison\",\"quand\":\"demain\"}}" } }] }, finish_reason: "tool_calls" }] }]);
    vi.mocked(handleToolCall).mockResolvedValue({ ok: true });
    mockCreate.mockResolvedValueOnce(meteo()).mockResolvedValueOnce(meteo()).mockResolvedValueOnce(reply("Je suis Igor, le majordome de la maison.")).mockResolvedValue({});
    const r = await engine().chat({ ...device, message: "qui es-tu ?" });
    expect(where(0)).toBe(PAROLE);
    expect(where(1)).toBe(PAROLE);
    expect(where(2)).not.toBe(PAROLE);
    expect(r.response).toBe("Je suis Igor, le majordome de la maison.");
    expect(r.repli).toBe(true);
  });

  it("la voix entraînée n'écrit que des balises : rien n'en est dit", async () => {
    vi.stubEnv("PAROLE_ENTRAINEE", "true");
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockCreate.mockResolvedValueOnce(reply("</tool_call>\n\n</tool_call>")).mockResolvedValue({});
    const dits: string[] = [];
    const r = await engine().chat({ ...device, message: "qui es-tu ?" }, (c) => dits.push(c));
    expect(dits.join("")).not.toMatch(/tool_call/);
    expect(r.response).not.toMatch(/tool_call/);
  });

  it("une question ordinaire : aucune obligation", async () => {
    mockCreate.mockResolvedValueOnce(reply("Il est midi."));
    await engine().chat({ ...device, message: "quelle heure est-il ?" });
    expect(mockCreate.mock.calls[0][0].tool_choice).toBeUndefined();
  });

  it("un fil écrit reste en ligne ; réglé sur « Igor local », il va à la parole", async () => {
    mockCreate.mockResolvedValueOnce(reply("Écrit.")).mockResolvedValueOnce(reply("Écrit en local."));
    await engine().chat({ userId: "u", conversationId: "mado-thread:abc", message: "bonjour" });
    expect(where(0)).not.toBe(PAROLE);
    const r = await engine().chat({ userId: "u", conversationId: "mado-thread:abc", message: "bonjour", model: "igor-local" });
    expect(where(1)).toBe(PAROLE);
    expect(r.modele).toBe("local");
  });

  it("« igor-local » sans adresse réglée : le modèle principal, jamais ce nom envoyé en ligne", async () => {
    vi.stubEnv("LOCAL_SPEECH_URL", "");
    mockCreate.mockResolvedValueOnce(reply("Écrit."));
    await engine().chat({ userId: "u", conversationId: "mado-thread:abc", message: "bonjour", model: "igor-local" });
    expect(mockCreate.mock.calls[0][0].model).toBe("mistral-large-latest");
  });

  describe("avec le modèle local (les mains)", () => {
    const local = { localLlmUrl: "http://192.0.2.20:8180", localLlmKey: "k", localLlmModel: "igor-tuned" };

    it(">libre : la parole répond pour les mains, au lieu du modèle en ligne", async () => {
      mockCreate.mockResolvedValueOnce(reply(">libre")).mockResolvedValueOnce(reply("Il est midi."));
      const r = await engine(local).chat({ userId: "u", message: "quelle heure est-il", isVoice: true });
      expect(where(0)).toBe("http://192.0.2.20:8180/v1");
      expect(where(1)).toBe(PAROLE);
      expect(systemOf(1)).toMatch(/majordome/);
      expect(r).toMatchObject({ response: "Il est midi.", modele: "local" });
      expect(r.trace?.at(-1)).toMatchObject({ step: "parole", where: "local" });
    });

    it("la parole muette : le modèle en ligne répond pour les mains (repli)", async () => {
      mockCreate.mockResolvedValueOnce(reply(">libre")).mockRejectedValueOnce(new Error("Request timed out.")).mockResolvedValueOnce(reply("Il est midi."));
      const r = await engine(local).chat({ userId: "u", message: "quelle heure est-il", isVoice: true });
      expect(where(1)).toBe(PAROLE);
      expect(where(2)).toBe("https://api.openai.com/v1");
      expect(r).toMatchObject({ response: "Il est midi.", modele: "en_ligne", repli: true });
    });

    it("rôle voix en ligne : le modèle en ligne, comme avant", async () => {
      vi.stubEnv("IA_MODE", "en_ligne");
      mockCreate.mockResolvedValueOnce(reply(">libre")).mockResolvedValueOnce(reply("Il est midi."));
      const r = await engine(local).chat({ userId: "u", message: "quelle heure est-il", isVoice: true });
      expect(where(1)).toBe("https://api.openai.com/v1");
      expect(r.modele).toBe("en_ligne");
    });
  });
});
