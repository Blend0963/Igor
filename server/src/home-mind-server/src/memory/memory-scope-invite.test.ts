import { describe, expect, it } from "vitest";
import { INVITE_PREFIX, conversationInvite, porteeDuTour, resolveMemoryScope } from "./memory-scope.js";

describe("la portée d'un tour d'invité", () => {
  it("une conversation d'invité est scellée : aucun fait, rappel limité à elle", () => {
    const id = conversationInvite("ab12", 1_700_000_000_000);
    expect(id.startsWith(INVITE_PREFIX)).toBe(true);
    const s = resolveMemoryScope("corentin", id, "shared");
    expect(s).toMatchObject({ conversationId: id, facts: false, recall: { conversationId: id }, historyWindow: 12 });
  });

  it("un tour marqué invité perd les faits, quelle que soit sa conversation", () => {
    expect(porteeDuTour(resolveMemoryScope("corentin"), true).facts).toBe(false);
    expect(porteeDuTour(resolveMemoryScope("corentin"), false).facts).toBe(true);
  });

  it("Assist n'en rappelle rien (préfixe exclu)", () => {
    const s = resolveMemoryScope("corentin");
    expect(INVITE_PREFIX.startsWith(s.recall.excludeConversationPrefix!)).toBe(true);
  });
});
