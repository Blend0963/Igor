import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractAndStoreFacts } from "../llm/tool-handler.js";
import { OrigineFaits, setOrigineFaits } from "./origine.js";
import { MemoryCleanupJob } from "../jobs/memory-cleanup.js";
import type { IMemoryStore } from "./interface.js";
import type { IFactExtractor } from "../llm/interface.js";
import type { IConversationStore } from "./types.js";

describe("l'extracteur écrit l'origine des faits qu'il crée", () => {
  let origine: OrigineFaits;
  beforeEach(() => {
    origine = new OrigineFaits(":memory:", () => 4242);
    setOrigineFaits(origine);
  });
  afterEach(() => {
    setOrigineFaits(undefined);
    delete process.env.MEMORY_LEARNING;
  });

  const memory = (ids: string[]) =>
    ({ getFacts: vi.fn().mockResolvedValue([]), addFacts: vi.fn().mockResolvedValue(ids), deleteFact: vi.fn().mockResolvedValue(true) }) as unknown as IMemoryStore;
  const extractor = (n: number) =>
    ({
      extract: vi.fn().mockResolvedValue(
        Array.from({ length: n }, (_, i) => ({ content: `Vous aimez le fait numéro ${i} longuement`, category: "preference", confidence: 0.9, replaces: [] }))
      ),
    }) as unknown as IFactExtractor;

  it("porte, fil, phrase, message et « à votre demande »", async () => {
    process.env.MEMORY_LEARNING = "explicit";
    const n = await extractAndStoreFacts(memory(["f1", "f2"]), extractor(2), "camille", "Retiens que je veux 19 degrés la nuit", "C'est noté.", undefined, {
      conversationId: "mado-thread:abc",
      isVoice: false,
      messageId: "m1",
    });
    expect(n).toBe(2);
    for (const id of ["f1", "f2"]) {
      expect(origine.lire(id)).toEqual({
        porte: "site", filId: "abc", a: 4242, phrase: "Retiens que je veux 19 degrés la nuit", messageId: "m1", conversationId: "mado-thread:abc", demande: true,
      });
    }
  });

  it("deviné (apprentissage automatique), voix de la maison", async () => {
    process.env.MEMORY_LEARNING = "auto";
    await extractAndStoreFacts(memory(["f1"]), extractor(1), "camille", "Je préfère le thé au café le matin", "D'accord.", undefined, { conversationId: "mado-user:camille", isVoice: true });
    expect(origine.lire("f1")).toMatchObject({ porte: "voix", a: 4242 });
    expect(origine.lire("f1")?.demande).toBeUndefined();
  });

  it("sans origine donnée ni magasin, rien n'est écrit et rien ne casse", async () => {
    process.env.MEMORY_LEARNING = "auto";
    await extractAndStoreFacts(memory(["f1"]), extractor(1), "camille", "Je préfère le thé au café le matin", "D'accord.");
    expect(origine.lire("f1")).toBeUndefined();
    setOrigineFaits(undefined);
    await expect(
      extractAndStoreFacts(memory(["f2"]), extractor(1), "camille", "Je préfère le thé au café le matin", "D'accord.", undefined, { conversationId: "x" })
    ).resolves.toBe(1);
  });
});

describe("le nettoyage automatique note ce qu'il oublie", () => {
  afterEach(() => setOrigineFaits(undefined));

  it("chaque fait effacé est gardé 30 jours, avec son origine", async () => {
    const origine = new OrigineFaits(":memory:", () => 1000);
    setOrigineFaits(origine);
    origine.noter("camille", "bad", { porte: "voix", a: 1, phrase: "la lumière est rouge" });
    const memory = {
      getFacts: vi.fn().mockResolvedValue([
        { id: "bad", content: "Light is currently red", category: "device", confidence: 0.9, useCount: 0 },
        { id: "good", content: "Vous vous appelez Camille et vous aimez le thé", category: "identity", confidence: 0.95, useCount: 0 },
      ]),
      deleteFact: vi.fn().mockResolvedValue(true),
    } as unknown as IMemoryStore;
    const conversations = { getKnownUsers: () => ["camille"], cleanupOldConversations: () => 0 } as unknown as IConversationStore;
    const r = await new MemoryCleanupJob(memory, conversations, 0).runOnce();
    expect(r.factsDeleted).toBe(1);
    const oublies = origine.oublies("camille");
    expect(oublies).toHaveLength(1);
    expect(oublies[0]).toMatchObject({ texte: "Light is currently red", raison: "nettoyage", oublieA: 1000 });
    expect(origine.rendre("camille", oublies[0].id)?.origine?.phrase).toBe("la lumière est rouge");
  });
});
