import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { SqliteConversationStore } from "./conversation-sqlite.js";

describe("SqliteConversationStore", () => {
  let store: SqliteConversationStore;

  beforeEach(() => {
    // Use in-memory SQLite for tests
    store = new SqliteConversationStore(":memory:");
  });

  afterEach(() => {
    store.close();
  });

  it("stores and retrieves messages", () => {
    store.storeMessage("conv-1", "user-1", "user", "Hello");
    store.storeMessage("conv-1", "user-1", "assistant", "Hi there!");

    const history = store.getConversationHistory("conv-1");

    expect(history).toHaveLength(2);
    expect(history[0].content).toBe("Hello");
    expect(history[0].role).toBe("user");
    expect(history[1].content).toBe("Hi there!");
    expect(history[1].role).toBe("assistant");
  });

  it("reads only the named person's messages when a userId is given (before the limit)", () => {
    store.storeMessage("mado-user:alice", "alice", "user", "a1");
    store.storeMessage("mado-user:alice", "bob", "user", "b1");
    store.storeMessage("mado-user:alice", "bob", "assistant", "b2");

    expect(store.getConversationHistory("mado-user:alice", 2, "alice").map((m) => m.content)).toEqual(["a1"]);
    expect(store.getConversationHistory("mado-user:alice", 10, "bob").map((m) => m.content)).toEqual(["b1", "b2"]);
    expect(store.getConversationHistory("mado-user:alice", 10, "carole")).toEqual([]);
    // Sans userId : comme avant, toute la conversation.
    expect(store.getConversationHistory("mado-user:alice", 10)).toHaveLength(3);
  });

  it("deletes only the named user's messages when a userId is given", () => {
    store.storeMessage("mado-thread:x", "user-1", "user", "mine");
    store.storeMessage("mado-thread:x", "user-2", "user", "theirs");

    expect(store.deleteConversation("mado-thread:x", "user-1")).toBe(1);
    const left = store.getConversationHistory("mado-thread:x");
    expect(left.map((m) => m.content)).toEqual(["theirs"]);
    expect(store.deleteConversation("mado-thread:x", "user-1")).toBe(0);
  });

  it("scopes semantic recall to one thread, or keeps it out of every thread", () => {
    const a = store.storeMessage("mado-thread:a", "user-1", "user", "secret of thread a");
    const b = store.storeMessage("mado-thread:b", "user-1", "user", "secret of thread b");
    const assist = store.storeMessage("mado-user:user-1", "user-1", "user", "assist note");
    for (const id of [a, b, assist]) store.storeMessageEmbedding(id, [1, 0]);

    const inA = store.searchSimilarMessages("user-1", [1, 0], 10, { conversationId: "mado-thread:a" });
    expect(inA.map((m) => m.content)).toEqual(["secret of thread a"]);

    const inAssist = store.searchSimilarMessages("user-1", [1, 0], 10, {
      excludeConversationPrefix: "mado-thread:",
    });
    expect(inAssist.map((m) => m.content)).toEqual(["assist note"]);

    store.storeMessage("mado-thread:c", "user-1", "user", "unembedded");
    expect(
      store
        .getMessagesWithoutEmbeddings("user-1", 30, { excludeConversationPrefix: "mado-thread:" })
        .map((m) => m.content)
    ).toEqual([]);
  });

  it("keeps far more than 20 messages in a thread", () => {
    for (let i = 0; i < 60; i++) store.storeMessage("mado-thread:long", "user-1", "user", `m${i}`);
    for (let i = 0; i < 60; i++) store.storeMessage("other", "user-1", "user", `m${i}`);
    expect(store.getConversationHistory("mado-thread:long", 1000)).toHaveLength(60);
    expect(store.getConversationHistory("other", 1000)).toHaveLength(20);
  });

  it("shows a given name instead of the first message, until the conversation is deleted", () => {
    store.storeMessage("mado-thread:a", "user-1", "user", "how do I prune a ficus?");
    store.setConversationTitle("mado-thread:a", "user-1", "Ficus");
    expect(store.listConversations("user-1")[0].title).toBe("Ficus");

    store.deleteConversation("mado-thread:a", "user-1");
    store.storeMessage("mado-thread:a", "user-1", "user", "new start");
    expect(store.listConversations("user-1")[0].title).toBe("new start");
  });

  it("keeps favourites per user, until the conversation is deleted", () => {
    store.storeMessage("mado-thread:a", "user-1", "user", "hi");
    store.storeMessage("mado-thread:a", "user-2", "user", "hi");
    store.setConversationPinned("mado-thread:a", "user-1", true);
    store.setConversationPinned("mado-thread:a", "user-1", true);
    expect(store.listConversations("user-1")[0].pinned).toBe(true);
    expect(store.listConversations("user-2")[0].pinned).toBe(false);

    store.deleteConversation("mado-thread:a", "user-1");
    store.storeMessage("mado-thread:a", "user-1", "user", "new start");
    expect(store.listConversations("user-1")[0].pinned).toBe(false);
  });

  it("keeps a thread's code mode per user, until the conversation is deleted", () => {
    store.storeMessage("mado-thread:a", "user-1", "user", "hi");
    store.storeMessage("mado-thread:a", "user-2", "user", "hi");
    store.setConversationMode("mado-thread:a", "user-1", "code");
    store.setConversationMode("mado-thread:a", "user-1", "code");
    expect(store.listConversations("user-1")[0].codeMode).toBe(true);
    expect(store.listConversations("user-2")[0].codeMode).toBe(false);

    // back to classic
    store.setConversationMode("mado-thread:a", "user-1", null);
    expect(store.listConversations("user-1")[0].codeMode).toBe(false);

    // and it dies with the thread
    store.setConversationMode("mado-thread:a", "user-1", "code");
    store.deleteConversation("mado-thread:a", "user-1");
    store.storeMessage("mado-thread:a", "user-1", "user", "new start");
    expect(store.listConversations("user-1")[0].codeMode).toBe(false);
  });

  it("limits history to last N messages", () => {
    for (let i = 0; i < 5; i++) {
      store.storeMessage("conv-1", "user-1", "user", `Message ${i}`);
    }

    const history = store.getConversationHistory("conv-1", 3);

    expect(history).toHaveLength(3);
    expect(history[0].content).toBe("Message 2");
    expect(history[2].content).toBe("Message 4");
  });

  it("keeps only last 20 messages per conversation", () => {
    for (let i = 0; i < 25; i++) {
      store.storeMessage("conv-1", "user-1", "user", `Message ${i}`);
    }

    const history = store.getConversationHistory("conv-1", 100);

    expect(history).toHaveLength(20);
    expect(history[0].content).toBe("Message 5");
    expect(history[19].content).toBe("Message 24");
  });

  it("returns empty array for unknown conversation", () => {
    const history = store.getConversationHistory("nonexistent");
    expect(history).toEqual([]);
  });

  it("tracks known users", () => {
    store.storeMessage("conv-1", "user-1", "user", "Hello");
    store.storeMessage("conv-2", "user-2", "user", "Hi");

    const users = store.getKnownUsers();
    expect(users).toContain("user-1");
    expect(users).toContain("user-2");
  });

  it("still knows a user after their messages are pruned", () => {
    // Regression: known users used to be SELECT DISTINCT user_id FROM messages,
    // so a user who hadn't chatted in 24h vanished from the list the moment
    // cleanupOldConversations() ran — which silently disabled the fact-cleanup
    // job for everyone (observed live: "[cleanup] No known users" on every run).
    const db = (store as unknown as { db: import("better-sqlite3").Database }).db;
    const oldDate = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    store.storeMessage("conv-old", "user-1", "user", "Hello");
    db.prepare(`UPDATE messages SET created_at = ? WHERE conversation_id = ?`).run(
      oldDate,
      "conv-old"
    );

    store.cleanupOldConversations(24);

    expect(store.getConversationHistory("conv-old")).toHaveLength(0);
    expect(store.getKnownUsers()).toContain("user-1");
  });

  it("cleans up old conversations", () => {
    // Insert a message with a backdated timestamp directly
    const db = (store as unknown as { db: import("better-sqlite3").Database }).db;
    const oldDate = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO messages (id, conversation_id, user_id, role, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run("old-id", "conv-old", "user-1", "user", "Old message", oldDate);

    // Store a recent message in a different conversation
    store.storeMessage("conv-new", "user-1", "user", "New message");

    const deleted = store.cleanupOldConversations(24);
    expect(deleted).toBe(1);

    // Old conversation gone, new one remains
    expect(store.getConversationHistory("conv-old")).toHaveLength(0);
    expect(store.getConversationHistory("conv-new")).toHaveLength(1);
  });

  it("retrieves recent messages across conversations for one user", () => {
    store.storeMessage("conv-1", "user-1", "user", "Earlier question");
    store.storeMessage("conv-1", "user-1", "assistant", "Earlier answer");
    store.storeMessage("conv-2", "user-1", "user", "Current topic");
    store.storeMessage("conv-3", "user-2", "user", "Other user's private message");

    const recent = store.getRecentMessages("user-1", 24, 12, "conv-2");
    expect(recent.map((m) => m.content)).toEqual(["Earlier question", "Earlier answer"]);
    expect(recent.every((m) => m.conversationId !== "conv-2")).toBe(true);
    expect(recent.some((m) => m.content.includes("private"))).toBe(false);
  });

  it("returns messages with createdAt as Date objects", () => {
    store.storeMessage("conv-1", "user-1", "user", "Hello");

    const history = store.getConversationHistory("conv-1");
    expect(history[0].createdAt).toBeInstanceOf(Date);
  });

  it("returns message id from storeMessage", () => {
    const id = store.storeMessage("conv-1", "user-1", "user", "Hello");
    expect(id).toBeTruthy();
    expect(typeof id).toBe("string");
  });

  it("isolates conversations by id", () => {
    store.storeMessage("conv-1", "user-1", "user", "Message A");
    store.storeMessage("conv-2", "user-1", "user", "Message B");

    expect(store.getConversationHistory("conv-1")).toHaveLength(1);
    expect(store.getConversationHistory("conv-2")).toHaveLength(1);
    expect(store.getConversationHistory("conv-1")[0].content).toBe("Message A");
  });

  it("lists conversations with the first user message as title", () => {
    store.storeMessage("mado-thread:1", "user-1", "user", "How do I insulate the attic?");
    store.storeMessage("mado-thread:1", "user-1", "assistant", "You could start with…");
    store.storeMessage("mado-thread:2", "user-1", "user", "Draft plan for the renovation");
    store.storeMessage("mado-thread:2", "user-1", "assistant", "Here is a draft.");

    const list = store.listConversations("user-1");
    expect(list).toHaveLength(2);
    const byId = new Map(list.map((c) => [c.conversationId, c]));
    expect(byId.get("mado-thread:1")?.title).toBe("How do I insulate the attic?");
    expect(byId.get("mado-thread:1")?.messageCount).toBe(2);
    expect(byId.get("mado-thread:2")?.title).toBe("Draft plan for the renovation");
  });

  it("truncates a long title to one line", () => {
    store.storeMessage("mado-thread:1", "user-1", "user", "word ".repeat(40).trim());
    const [summary] = store.listConversations("user-1");
    expect(summary.title.length).toBeLessThanOrEqual(61);
    expect(summary.title.endsWith("…")).toBe(true);
  });

  it("falls back to the last message when no user message is stored", () => {
    store.storeMessage("conv-1", "user-1", "assistant", "assistant-only note");
    const [summary] = store.listConversations("user-1");
    expect(summary.title).toBe("assistant-only note");
  });

  it("keeps web threads idle for over 24h, as they are user-visible in the panel", () => {
    const db = (store as unknown as { db: import("better-sqlite3").Database }).db;
    const oldDate = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    db.prepare(
      "INSERT INTO messages (id, conversation_id, user_id, role, content, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("old-id", "mado-thread:old", "user-1", "user", "Old thread message", oldDate);

    expect(store.cleanupOldConversations(24)).toBe(0);
    expect(store.getConversationHistory("mado-thread:old")).toHaveLength(1);
  });

  it("retrieves semantically similar messages only for the same user", () => {
    const relevantId = store.storeMessage("mado-user:user-1", "user-1", "user", "We discussed insulating the attic");
    store.storeMessageEmbedding(relevantId, [1, 0, 0]);
    const unrelatedId = store.storeMessage("mado-user:user-2", "user-2", "user", "Private solar panel plans");
    store.storeMessageEmbedding(unrelatedId, [1, 0, 0]);
    const weakId = store.storeMessage("mado-user:user-1", "user-1", "user", "Favorite music");
    store.storeMessageEmbedding(weakId, [0, 1, 0]);

    const results = store.searchSimilarMessages("user-1", [0.99, 0.01, 0], 5);
    expect(results.map((message) => message.id)).toEqual([relevantId]);
    expect(results.some((message) => message.userId === "user-2")).toBe(false);
  });
});

describe("SqliteConversationStore message actions", () => {
  it("keeps a turn's chips with its message, and drops them with it", async () => {
    const { SqliteConversationStore } = await import("./conversation-sqlite.js");
    const store = new SqliteConversationStore(":memory:");
    store.storeMessage("mado-thread:a", "u", "user", "éteins");
    const id = store.storeMessage("mado-thread:a", "u", "assistant", "fait");
    store.setMessageActions(id, [{ kind: "off", label: "Salon · éteint" }]);
    const history = store.getConversationHistory("mado-thread:a", 10);
    expect(history[0].actions).toBeUndefined();
    expect(history[1].actions).toEqual([{ kind: "off", label: "Salon · éteint" }]);
    store.deleteMessagesFrom("mado-thread:a", "u", id);
    store.storeMessage("mado-thread:a", "u", "assistant", "autre");
    expect(store.getConversationHistory("mado-thread:a", 10)[1].actions).toBeUndefined();
    store.close();
  });
});
