import { describe, it, expect } from "vitest";
import { contexteOral } from "./contexte-oral.js";
import type { ConversationMessage } from "../memory/types.js";

const T = Date.parse("2026-12-13T18:00:00Z");
const msg = (role: "user" | "assistant", content: string, minutes: number, userId = "proprio"): ConversationMessage => ({
  id: `${role}${minutes}`, conversationId: `mado-user:${userId}`, userId, role, content, createdAt: new Date(T - minutes * 60_000),
});

function store(messages: ConversationMessage[]) {
  const vus: Array<{ id: string; n?: number; u?: string }> = [];
  return {
    vus,
    getConversationHistory: (id: string, n?: number, u?: string) => { vus.push({ id, n, u }); return messages.filter((m) => m.conversationId === id && (!u || m.userId === u)); },
  };
}

describe("le contexte oral de la maison, pour la voix du téléphone", () => {
  it("rend les derniers échanges dits à la maison (2 h au plus), bornés, marqués comme contexte", async () => {
    const s = store([msg("user", "allume le salon", 30), msg("assistant", "C'est fait.", 30), msg("user", "et la cuisine\naussi", 5), msg("assistant", "Voilà.", 5)]);
    const t = await contexteOral(s, "proprio", T);
    expect(s.vus).toEqual([{ id: "mado-user:proprio", n: 8, u: "proprio" }]);
    expect(t).toContain("context only");
    expect(t).toContain("il y a 30 min");
    expect(t).toContain("Personne : allume le salon");
    expect(t).toContain("Igor : Voilà.");
    expect(t).toContain("Personne : et la cuisine aussi");
    expect(t!.length).toBeLessThanOrEqual(1200);
  });

  it("rien de plus vieux que 2 h, rien d'autre, rien si vide ou en panne", async () => {
    expect(await contexteOral(store([msg("user", "vieux", 200), msg("assistant", "vieux", 200)]), "proprio", T)).toBeUndefined();
    expect(await contexteOral(store([]), "proprio", T)).toBeUndefined();
    expect(await contexteOral({ getConversationHistory: () => { throw new Error("x"); } }, "proprio", T)).toBeUndefined();
    expect(await contexteOral(store([msg("user", "a", 1)]), "", T)).toBeUndefined();
  });

  it("coupe chaque ligne à 200 caractères et garde 3 échanges au plus", async () => {
    const long = "x".repeat(500);
    const s = store(Array.from({ length: 8 }, (_, i) => msg(i % 2 ? "assistant" : "user", `${i} ${long}`, 60 - i)));
    const t = (await contexteOral(s, "proprio", T))!;
    expect(t.split("\n").filter((l) => l.startsWith("- ")).length).toBe(6);
    expect(t.split("\n").every((l) => l.length <= 260)).toBe(true);
  });
});
