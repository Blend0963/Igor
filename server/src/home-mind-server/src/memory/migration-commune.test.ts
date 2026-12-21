/**
 * La migration vers la mémoire commune (conception `architecture/2026-12-21-memoire-commune.md` de l'atelier, § 4) :
 * copier, jamais effacer ; le téléphone et l'autoradio, jamais l'oreille ; une seule fois.
 * Tout est inventé.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { InMemoryConversationStore } from "./conversation-memory.js";
import type { IMemoryStore } from "./interface.js";
import type { Fact, FactCategory } from "./types.js";
import { threadFactBucket } from "./memory-scope.js";
import { COPIE_MESSAGES_MAX, migrerMemoireCommune } from "./migration-commune.js";

const H = 3_600_000;
const T0 = 2_000_000_000_000;

function fausseMemoire(initial: Record<string, string[]> = {}) {
  const seaux = new Map<string, Fact[]>();
  let n = 0;
  const ajouter = (userId: string, content: string, category: FactCategory = "preference", confidence = 0.8) => {
    const id = `f-${++n}`;
    seaux.set(userId, [...(seaux.get(userId) ?? []), { id, userId, content, category, confidence, createdAt: new Date(), lastUsed: new Date(), useCount: 0 }]);
    return id;
  };
  for (const [u, cs] of Object.entries(initial)) for (const c of cs) ajouter(u, c);
  const memory = {
    getFacts: async (u: string) => [...(seaux.get(u) ?? [])],
    addFacts: async (u: string, fs: Array<{ content: string; category: FactCategory; confidence?: number }>) => fs.map((f) => ajouter(u, f.content, f.category, f.confidence)),
  } as unknown as IMemoryStore;
  return { memory, contenus: (u: string) => (seaux.get(u) ?? []).map((f) => f.content) };
}

const fil = (id: string) => `mado-thread:app-${id}`;
let dir = "";
let marqueur = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "migration-commune-"));
  marqueur = path.join(dir, "memory-merges.json");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const appareils = [
  { id: "tel1", porte: "telephone" as const },
  { id: "auto1", porte: "autoradio" as const },
];

describe("migrerMemoireCommune", () => {
  it("copie les faits isolés du téléphone et de l'autoradio, pas ceux de l'oreille ; les sources restent intactes", async () => {
    const { memory, contenus } = fausseMemoire({
      corentin: ["Aime le thé"],
      [threadFactBucket("corentin", fil("tel1"))]: ["Aime le thé", "Travaille le samedi"],
      [threadFactBucket("corentin", fil("auto1"))]: ["Gare la voiture rue du Pont"],
      [threadFactBucket("corentin", fil("oreille1"))]: ["Le chien s'appelle Rex"],
    });
    const conversations = new InMemoryConversationStore();
    const r = await migrerMemoireCommune({ proprietaire: "corentin", appareils, memory, conversations, marqueur, maintenant: T0 });
    expect(r).toMatchObject({ faits: 2 });
    expect(contenus("corentin").sort()).toEqual(["Aime le thé", "Gare la voiture rue du Pont", "Travaille le samedi"]);
    expect(contenus(threadFactBucket("corentin", fil("tel1")))).toHaveLength(2);
    expect(contenus(threadFactBucket("corentin", fil("oreille1")))).toEqual(["Le chien s'appelle Rex"]);
  });

  it("copie les derniers échanges du téléphone et de l'autoradio : 24 h au plus, 12 messages au plus, dans l'ordre des heures, rien de l'oreille", async () => {
    const { memory } = fausseMemoire();
    const conversations = new InMemoryConversationStore();
    conversations.storeMessage(fil("tel1"), "corentin", "user", "vieux", new Date(T0 - 30 * H));
    for (let i = 0; i < 8; i++) conversations.storeMessage(fil("tel1"), "corentin", "user", `tel ${i}`, new Date(T0 - (20 - 2 * i) * H));
    for (let i = 0; i < 8; i++) conversations.storeMessage(fil("auto1"), "corentin", "user", `auto ${i}`, new Date(T0 - (19 - 2 * i) * H));
    conversations.storeMessage(fil("oreille1"), "corentin", "user", "la télé parle", new Date(T0 - H));
    const r = await migrerMemoireCommune({ proprietaire: "corentin", appareils, memory, conversations, marqueur, maintenant: T0 });
    expect(r).toMatchObject({ messages: COPIE_MESSAGES_MAX });
    expect(COPIE_MESSAGES_MAX).toBe(12);
    const commune = await conversations.getConversationHistory("mado-user:corentin", 100);
    expect(commune).toHaveLength(12);
    const heures = commune.map((m) => m.createdAt.getTime());
    expect([...heures].sort((a, b) => a - b)).toEqual(heures);
    expect(commune.map((m) => m.content)).not.toContain("vieux");
    expect(commune.map((m) => m.content)).not.toContain("la télé parle");
    expect(commune.at(-1)!.content).toBe("auto 7");
    expect(commune.every((m) => m.userId === "corentin")).toBe(true);
    // Les fils des appareils restent, en archive.
    expect(await conversations.getConversationHistory(fil("tel1"), 100)).toHaveLength(9);
  });

  it("une deuxième fois ne copie rien (marqueur) ; sans marqueur, aucun doublon", async () => {
    const { memory, contenus } = fausseMemoire({ [threadFactBucket("corentin", fil("tel1"))]: ["Travaille le samedi"] });
    const conversations = new InMemoryConversationStore();
    conversations.storeMessage(fil("tel1"), "corentin", "user", "bonjour", new Date(T0 - H));
    await migrerMemoireCommune({ proprietaire: "corentin", appareils, memory, conversations, marqueur, maintenant: T0 });
    expect(JSON.parse(readFileSync(marqueur, "utf8"))).toHaveProperty(["memoire-commune:corentin"]);
    expect(await migrerMemoireCommune({ proprietaire: "corentin", appareils, memory, conversations, marqueur, maintenant: T0 })).toEqual({ skipped: true });
    // Le marqueur perdu : la copie repasse sans rien doubler.
    rmSync(marqueur);
    expect(await migrerMemoireCommune({ proprietaire: "corentin", appareils, memory, conversations, marqueur, maintenant: T0 })).toEqual({ faits: 0, messages: 0 });
    expect(contenus("corentin")).toEqual(["Travaille le samedi"]);
    expect(await conversations.getConversationHistory("mado-user:corentin", 100)).toHaveLength(1);
  });
});
