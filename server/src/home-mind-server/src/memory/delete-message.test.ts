import { describe, expect, it } from "vitest";
import { SqliteConversationStore } from "./conversation-sqlite.js";
import { InMemoryConversationStore } from "./conversation-memory.js";

describe("deleteMessage : un seul message, celui de la personne", () => {
  for (const [nom, make] of [
    ["sqlite", () => new SqliteConversationStore(":memory:")],
    ["mémoire", () => new InMemoryConversationStore()],
  ] as const) {
    it(nom, async () => {
      const store = make();
      const a = store.storeMessage("mado-thread:a", "camille", "user", "retiens que j'aime le thé");
      store.storeMessage("mado-thread:a", "camille", "assistant", "C'est noté.");
      expect(await store.deleteMessage("mado-thread:a", "lea", a)).toBe(0);
      expect(await store.deleteMessage("mado-thread:b", "camille", a)).toBe(0);
      expect(await store.deleteMessage("mado-thread:a", "camille", a)).toBe(1);
      const left = await store.getConversationHistory("mado-thread:a");
      expect(left.map((m) => m.content)).toEqual(["C'est noté."]);
      store.close();
    });
  }
});
