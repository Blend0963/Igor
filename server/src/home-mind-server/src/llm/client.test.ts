import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Config } from "../config.js";
import type { IMemoryStore } from "../memory/interface.js";
import type { IConversationStore } from "../memory/types.js";
import type { IFactExtractor } from "./interface.js";
import type { HomeAssistantClient } from "../ha/client.js";
import type { DeviceScanner } from "../ha/device-scanner.js";
import type { TopologyScanner } from "../ha/topology-scanner.js";

/**
 * The Anthropic SDK's `messages.stream()` returns an object we subscribe to and
 * then await. Mock the two members the engine touches.
 */
const mockStream = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class MockAnthropic {
    messages = { stream: mockStream };
  },
}));

vi.mock("./tool-handler.js", () => ({
  handleToolCall: vi.fn().mockResolvedValue({ state: "on" }),
  extractAndStoreFacts: vi.fn().mockResolvedValue(1),
}));

import { LLMClient } from "./client.js";

function finalMessage(overrides: Record<string, unknown>) {
  const message = {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-test",
    content: [],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 40 },
    ...overrides,
  };
  return {
    on: vi.fn(),
    finalMessage: vi.fn().mockResolvedValue(message),
  };
}

describe("LLMClient (Anthropic engine)", () => {
  let engine: LLMClient;
  let config: Config;
  let conversations: IConversationStore & {
    getConversationHistory: ReturnType<typeof vi.fn>;
    storeMessage: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockStream.mockReset();
    config = {
      llmProvider: "anthropic",
      llmModel: "claude-test",
      anthropicApiKey: "test-key",
      memoryTokenLimit: 1500,
      logLevel: "info",
    } as Config;

    const memory = {
      getFactsWithinTokenLimit: vi.fn().mockResolvedValue([]),
    } as unknown as IMemoryStore;
    conversations = {
      getConversationHistory: vi.fn().mockReturnValue([]),
      storeMessage: vi.fn(),
    } as unknown as typeof conversations;
    const scanner = {
      refreshIfStale: vi.fn().mockResolvedValue(undefined),
      hasProfiles: vi.fn().mockReturnValue(false),
      formatCheatSheet: vi.fn().mockReturnValue(""),
    } as unknown as DeviceScanner;
    const topology = {
      refreshIfStale: vi.fn().mockResolvedValue(undefined),
      hasLayout: vi.fn().mockReturnValue(false),
      formatSection: vi.fn().mockReturnValue(""),
    } as unknown as TopologyScanner;

    engine = new LLMClient(
      config,
      memory,
      conversations,
      {} as IFactExtractor,
      {} as HomeAssistantClient,
      scanner,
      topology
    );
  });

  it("uses the shared written ceiling by default", async () => {
    mockStream.mockReturnValue(
      finalMessage({ content: [{ type: "text", text: "Hello" }] })
    );
    await engine.chat({ message: "Hi", userId: "u" });
    expect(mockStream.mock.calls[0][0].max_tokens).toBe(8192);
  });

  it("cuts repeated spoken text in the Anthropic stream before returning it", async () => {
    const loop =
      "La lumière est allumée. Tout est prêt. La lumière est allumée. Je recommence.";
    const stream = Object.assign(
      finalMessage({ content: [{ type: "text", text: loop }] }),
      { abort: vi.fn() }
    );
    stream.on = vi.fn((event: string, callback: (textDelta: string) => void) => {
      if (event === "text") {
        callback("La lumière est allumée. ");
        callback("Tout est prêt. ");
        callback("La lumière est allumée. Je recommence.");
      }
      return stream;
    }) as typeof stream.on;
    mockStream.mockReturnValue(stream);
    const spoken: string[] = [];

    const result = await engine.chat(
      { message: "Hi", userId: "u", isVoice: true },
      (chunk) => spoken.push(chunk)
    );

    expect(result.response).toBe("La lumière est allumée. Tout est prêt. ");
    expect(spoken.join("")).toBe(result.response);
    expect(stream.abort).toHaveBeenCalledOnce();
  });

  it("uses a generous safety ceiling for voice", async () => {
    mockStream.mockReturnValue(
      finalMessage({ content: [{ type: "text", text: "Hello" }] })
    );
    await engine.chat({ message: "Hi", userId: "u", isVoice: true });
    expect(mockStream.mock.calls[0][0].max_tokens).toBe(4096);
  });

  it("honours a configured ceiling over the default", async () => {
    config.maxOutputTokens = 12000;
    mockStream.mockReturnValue(
      finalMessage({ content: [{ type: "text", text: "Hello" }] })
    );
    await engine.chat({ message: "Hi", userId: "u" });
    expect(mockStream.mock.calls[0][0].max_tokens).toBe(12000);
  });

  it("says so when a written answer was cut off part way", async () => {
    mockStream.mockReturnValue(
      finalMessage({
        content: [{ type: "text", text: "The kitchen sensor reads" }],
        stop_reason: "max_tokens",
      })
    );
    const result = await engine.chat({ message: "Hi", userId: "u" });
    expect(result.response).toContain("The kitchen sensor reads");
    expect(result.response).toContain("ran out of room");
    expect(result.error).toBeUndefined();
  });

  it("does not append an internal token-limit notice to spoken replies", async () => {
    mockStream.mockReturnValue(
      finalMessage({
        content: [{ type: "text", text: "It is 21 degrees" }],
        stop_reason: "max_tokens",
      })
    );
    const result = await engine.chat({ message: "Hi", userId: "u", isVoice: true });
    expect(result.response).toBe("It is 21 degrees");
    expect(result.response).not.toMatch(/tokens|ran out of room|add-on settings/i);
  });

  it("attaches MAX_TOKENS_TRUNCATED when the cap left nothing at all", async () => {
    mockStream.mockReturnValue(
      finalMessage({ content: [], stop_reason: "max_tokens" })
    );
    const result = await engine.chat({ message: "Hi", userId: "u" });
    expect(result.response).toBe("");
    expect(result.error?.code).toBe("MAX_TOKENS_TRUNCATED");
    expect(result.error?.hint).toMatch(/ran out of room/);
  });

  it("attaches EMPTY_CONTENT for an empty reply that did not hit the cap", async () => {
    mockStream.mockReturnValue(finalMessage({ content: [], stop_reason: "end_turn" }));
    const result = await engine.chat({ message: "Hi", userId: "u" });
    expect(result.error?.code).toBe("EMPTY_CONTENT");
  });

  it("leaves a complete answer untouched and error-free", async () => {
    mockStream.mockReturnValue(
      finalMessage({ content: [{ type: "text", text: "It is 21 degrees." }] })
    );
    const result = await engine.chat({ message: "Hi", userId: "u" });
    expect(result.response).toBe("It is 21 degrees.");
    expect(result.error).toBeUndefined();
  });

  it("logs the cap being reached with Anthropic's usage field names", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockStream.mockReturnValue(
      finalMessage({
        content: [{ type: "text", text: "partial" }],
        stop_reason: "max_tokens",
        usage: { input_tokens: 81446, output_tokens: 8192 },
      })
    );
    await engine.chat({ message: "Hi", userId: "u" });
    const line = warn.mock.calls.map((c) => String(c[0])).find((l) => l.includes("output cap reached"));
    expect(line).toContain("cap=8192");
    expect(line).toContain("prompt=81446");
    expect(line).toContain("completion=8192");
    // Anthropic gives no reasoning count; the log must say so, not print 0.
    expect(line).toContain("reasoning=unreported");
    warn.mockRestore();
  });

  it("lets a panel thread run more than 8 tool rounds without forcing an answer", async () => {
    const thread = "mado-thread:0f8c1d9e-1111-4a4a-9b9b-222233334444";
    const toolUse = (n: number) =>
      finalMessage({
        content: [{ type: "tool_use", id: `t${n}`, name: "get_state", input: { entity_id: "light.x" } }],
        stop_reason: "tool_use",
      });
    const rounds = 12; // well past the voice cap of 8
    for (let i = 0; i < rounds; i++) mockStream.mockReturnValueOnce(toolUse(i));
    mockStream.mockReturnValueOnce(
      finalMessage({ content: [{ type: "text", text: "fini" }], stop_reason: "end_turn" })
    );

    const result = await engine.chat({ message: "x", userId: "user-1", conversationId: thread });

    // One opening call plus one per tool round; no call ever got tool_choice "none".
    expect(mockStream).toHaveBeenCalledTimes(rounds + 1);
    for (const call of mockStream.mock.calls) {
      expect(call[0]).not.toHaveProperty("tool_choice");
    }
    expect(result.response).toBe("fini");
  });

  it("still forces a final answer after 8 tool rounds outside a thread (voice)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const toolUse = (n: number) =>
      finalMessage({
        content: [{ type: "tool_use", id: `t${n}`, name: "get_state", input: { entity_id: "light.x" } }],
        stop_reason: "tool_use",
      });
    for (let i = 0; i < 8; i++) mockStream.mockReturnValueOnce(toolUse(i));
    mockStream.mockReturnValueOnce(
      finalMessage({ content: [{ type: "text", text: "fini" }], stop_reason: "end_turn" })
    );

    await engine.chat({ message: "x", userId: "user-1", isVoice: true });

    // One opening call plus eight tool rounds; the last one may not call tools.
    expect(mockStream).toHaveBeenCalledTimes(9);
    expect(mockStream.mock.calls[8][0].tool_choice).toEqual({ type: "none" });
    expect(mockStream.mock.calls[7][0]).not.toHaveProperty("tool_choice");
  });

  it("après musiques_reconnues, le même tour n'a plus d'envoi : send_notification, le web, les tâches retirés", async () => {
    const { handleToolCall } = await import("./tool-handler.js");
    mockStream
      .mockReturnValueOnce(finalMessage({ content: [{ type: "tool_use", id: "t1", name: "musiques_reconnues", input: {} }], stop_reason: "tool_use" }))
      .mockReturnValueOnce(finalMessage({ content: [{ type: "text", text: "C'était Titre." }], stop_reason: "end_turn" }));
    await engine.chat({ message: "La chanson de ce matin ?", userId: "camille", conversationId: "mado-thread:abc", notesPour: "camille" });
    const noms = (i: number) => (mockStream.mock.calls[i][0].tools ?? []).map((t: { name: string }) => t.name);
    expect(noms(0)).toEqual(expect.arrayContaining(["musiques_reconnues", "send_notification", "web_search"]));
    for (const parti of ["send_notification", "web_search", "schedule_task", "notify_when"]) expect(noms(1), parti).not.toContain(parti);
    expect(vi.mocked(handleToolCall).mock.calls.at(-1)![3]).toMatchObject({ lecturePrivee: true });
  });

  it("après lire_sante, le même tour n'a plus d'envoi : send_notification, le web, les tâches retirés", async () => {
    const { handleToolCall } = await import("./tool-handler.js");
    mockStream
      .mockReturnValueOnce(finalMessage({ content: [{ type: "tool_use", id: "t1", name: "lire_sante", input: {} }], stop_reason: "tool_use" }))
      .mockReturnValueOnce(finalMessage({ content: [{ type: "text", text: "Huit mille pas." }], stop_reason: "end_turn" }));
    await engine.chat({ message: "Mes pas ?", userId: "camille", conversationId: "mado-thread:abc", santePour: "camille" });
    const noms = (i: number) => (mockStream.mock.calls[i][0].tools ?? []).map((t: { name: string }) => t.name);
    expect(noms(0)).toEqual(expect.arrayContaining(["lire_sante", "send_notification", "web_search"]));
    for (const parti of ["send_notification", "web_search", "schedule_task", "notify_when"]) expect(noms(1), parti).not.toContain(parti);
    expect(vi.mocked(handleToolCall).mock.calls.at(-1)![3]).toMatchObject({ lecturePrivee: true });
  });

  it("montre_rentrer : offert au fil du site et au téléphone de la personne, jamais à Assist, EAR, une tâche ni un appareil limité ; son tour n'apprend rien", async () => {
    const { extractAndStoreFacts } = await import("./tool-handler.js");
    const noms = (i: number) => (mockStream.mock.calls[i][0].tools ?? []).map((t: { name: string }) => t.name);
    const reach = { mayCall: () => true, mayRead: () => true };
    const cas: Array<[Record<string, unknown>, boolean]> = [
      [{ conversationId: "mado-thread:abc", notesPour: "camille" }, true],
      [{ conversationId: "mado-thread:app-tel1", deviceId: "tel1", notesPour: "camille" }, true],
      [{ isVoice: true }, false],
      [{ conversationId: "ha:camille:01J", isVoice: true }, false],
      [{ conversationId: "mado-thread:scheduled-tasks", notesPour: "camille", unattended: true }, false],
      [{ conversationId: "mado-thread:app-tel1", deviceId: "tel1", notesPour: "camille", fromDevice: reach }, false],
      [{ conversationId: "mado-thread:abc", notesPour: "lea" }, false],
    ];
    for (const [i, [extra, offert]] of cas.entries()) {
      mockStream.mockReturnValueOnce(finalMessage({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" }));
      await engine.chat({ message: "Je veux rentrer", userId: "camille", ...extra });
      expect(noms(i).includes("montre_rentrer"), JSON.stringify(extra)).toBe(offert);
    }
    vi.mocked(extractAndStoreFacts).mockClear();
    mockStream
      .mockReturnValueOnce(finalMessage({ content: [{ type: "tool_use", id: "t1", name: "montre_rentrer", input: {} }], stop_reason: "tool_use" }))
      .mockReturnValueOnce(finalMessage({ content: [{ type: "text", text: "Envoyé." }], stop_reason: "end_turn" }));
    await engine.chat({ message: "Ramène-moi à la maison", userId: "camille", conversationId: "mado-thread:abc", notesPour: "camille" });
    expect(extractAndStoreFacts).not.toHaveBeenCalled();
  });

  it("musiques_reconnues : offert au fil du site et au téléphone de la personne, jamais à Assist, EAR, une tâche ni un appareil limité ; son tour n'apprend rien (musiques reconnues)", async () => {
    const { extractAndStoreFacts } = await import("./tool-handler.js");
    const noms = (i: number) => (mockStream.mock.calls[i][0].tools ?? []).map((t: { name: string }) => t.name);
    const reach = { mayCall: () => true, mayRead: () => true };
    const cas: Array<[Record<string, unknown>, boolean]> = [
      [{ conversationId: "mado-thread:abc", notesPour: "camille" }, true],
      [{ conversationId: "mado-thread:app-tel1", deviceId: "tel1", notesPour: "camille" }, true],
      [{ isVoice: true }, false],
      [{ conversationId: "ha:camille:01J", isVoice: true }, false],
      [{ conversationId: "mado-thread:scheduled-tasks", notesPour: "camille", unattended: true }, false],
      [{ conversationId: "mado-thread:app-tel1", deviceId: "tel1", notesPour: "camille", fromDevice: reach }, false],
      [{ conversationId: "mado-thread:abc", notesPour: "lea" }, false],
    ];
    for (const [i, [extra, offert]] of cas.entries()) {
      mockStream.mockReturnValueOnce(finalMessage({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" }));
      await engine.chat({ message: "C'était quoi la chanson ?", userId: "camille", ...extra });
      expect(noms(i).includes("musiques_reconnues"), JSON.stringify(extra)).toBe(offert);
    }
    vi.mocked(extractAndStoreFacts).mockClear();
    mockStream
      .mockReturnValueOnce(finalMessage({ content: [{ type: "tool_use", id: "t1", name: "musiques_reconnues", input: {} }], stop_reason: "tool_use" }))
      .mockReturnValueOnce(finalMessage({ content: [{ type: "text", text: "C'était Titre." }], stop_reason: "end_turn" }));
    await engine.chat({ message: "La chanson de ce matin ?", userId: "camille", conversationId: "mado-thread:abc", notesPour: "camille" });
    expect(extractAndStoreFacts).not.toHaveBeenCalled();
  });

  it("gives a mado-thread: id its own conversation, isolated from Assist", async () => {
    // The thread panel sends "mado-thread:" ids: short-term history must be
    // segmented per thread, or every thread shares one stream.
    mockStream.mockReturnValue(
      finalMessage({ content: [{ type: "text", text: "Hello" }] })
    );
    await engine.chat({ message: "Hi", userId: "u", conversationId: "mado-thread:t-1" });

    expect(conversations.getConversationHistory).toHaveBeenCalledWith("mado-thread:t-1", 20, "u");
    expect(conversations.storeMessage).toHaveBeenCalledWith("mado-thread:t-1", "u", "user", "Hi");
    expect(conversations.storeMessage).toHaveBeenCalledWith("mado-thread:t-1", "u", "assistant", "Hello");
  });

  it("keeps non-thread callers on the shared Assist conversation", async () => {
    // Assist sends Home Assistant own conversation ids, one per chat log:
    // those must not fragment the durable mado-user: conversation.
    mockStream.mockReturnValue(
      finalMessage({ content: [{ type: "text", text: "Hello" }] })
    );
    await engine.chat({ message: "Hi", userId: "u", conversationId: "01JDWG7QTQXQF8J1XQ" });

    expect(conversations.getConversationHistory).toHaveBeenCalledWith("mado-user:u", 12, "u");
    expect(conversations.storeMessage).toHaveBeenCalledWith("mado-user:u", "u", "user", "Hi");
  });
});
