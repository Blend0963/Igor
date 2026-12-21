import { describe, expect, it } from "vitest";
import { SESSION_INVITE_MS, SessionsInvite } from "./session-invite.js";
import { INVITE_PREFIX } from "../../memory/memory-scope.js";
import { SqliteConversationStore } from "../../memory/conversation-sqlite.js";

describe("la session d'un invité à la maison", () => {
  it("une même session tant qu'on parle ; une neuve 20 min après le dernier message", () => {
    let t = 1_000_000;
    const s = new SessionsInvite({ now: () => t });
    const a = s.pour("oreille1");
    expect(a.startsWith(INVITE_PREFIX)).toBe(true);
    t += SESSION_INVITE_MS - 1000;
    expect(s.pour("oreille1")).toBe(a);
    t += SESSION_INVITE_MS + 1;
    expect(s.pour("oreille1")).not.toBe(a);
  });

  it("effacée 20 min après son dernier message, pas avant ; jamais relue par Assist", async () => {
    let t = Date.now();
    const store = new SqliteConversationStore(":memory:");
    const s = new SessionsInvite({ now: () => t });
    const id = s.pour("oreille1");
    store.storeMessage(id, "corentin", "user", "allume le salon");
    store.storeMessage("mado-user:corentin", "corentin", "user", "bonjour");
    t += 19 * 60_000;
    expect(await s.purger(store, "corentin")).toBe(0);
    expect(store.getConversationHistory(id, 10).length).toBe(1);
    t += 2 * 60_000;
    expect(await s.purger(store, "corentin")).toBe(1);
    expect(store.getConversationHistory(id, 10).length).toBe(0);
    expect(store.getConversationHistory("mado-user:corentin", 10).length).toBe(1);
  });

  it("après un redémarrage, une vieille session restée sur le disque est effacée aussi", async () => {
    const store = new SqliteConversationStore(":memory:");
    store.storeMessage(`${INVITE_PREFIX}oreille1-1`, "corentin", "user", "bonjour");
    const s = new SessionsInvite({ now: () => Date.now() + 21 * 60_000 });
    expect(await s.purger(store, "corentin")).toBe(1);
  });
});
