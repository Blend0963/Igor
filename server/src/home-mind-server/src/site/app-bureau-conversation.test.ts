import { afterEach, describe, expect, it } from "vitest";
import { InMemoryConversationStore } from "../memory/conversation-memory.js";
import { INVITE_PREFIX, conversationInvite } from "../memory/memory-scope.js";
import { bench, type Bench } from "./app-test-kit.js";
import { parseRoles } from "./roles.js";

// Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "pc", device: true, admin: true, talk: true, bureau: true, read: ["*"] },
  { name: "pc-borne", device: true, talk: true, bureau: true, read: ["light.bureau"] },
  { name: "telephone", device: true, admin: true, talk: true, phone: "tout", read: ["*"] },
  { name: "mur", device: true, talk: true, wall: true, key_locked: "mur-ferme", read: ["light.*"] },
  { name: "mur-ferme", device: true, read: ["light.*"] },
  { name: "oreille", device: true, talk: true, oreille: true, read: ["light.*"] },
  { name: "tablette", device: true, talk: true, read: ["light.*"] },
] });

let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); });
const T = 1_900_000_000_000;
type Corps = { messages: Array<{ role: string; texte: string; a: number; ou?: string }> };

const monter = async () => {
  const c = new InMemoryConversationStore();
  ouvert = await bench(ROLES, { conversations: c } as never);
  const b = ouvert;
  const dire = (fil: string, texte: string, min: number, qui = "proprietaire", role: "user" | "assistant" = "user") => c.storeMessage(fil, qui, role, texte, new Date(T + min * 60_000));
  return { b, dire, pc: await b.device("pc") };
};
const lire = async (d: Awaited<ReturnType<Bench["device"]>>) => (await (await d("GET", "/bureau/conversation")).json()) as Corps;

describe("la conversation générale relue par le PC (/bureau/conversation)", () => {
  it("réunit la commune, le mur et l'oreille, dans l'ordre des heures", async () => {
    const { b, dire, pc } = await monter();
    const mur = await b.device("mur"), oreille = await b.device("oreille");
    dire("mado-user:proprietaire", "au téléphone", 1);
    dire("mado-user:proprietaire", "réponse", 1, "proprietaire", "assistant");
    dire(`mado-thread:app-${oreille.id}`, "à la voix", 3);
    dire(`mado-thread:app-${mur.id}`, "au mur", 2);
    const r = await pc("GET", "/bureau/conversation");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ messages: [
      { role: "user", texte: "au téléphone", a: T + 60_000 },
      { role: "assistant", texte: "réponse", a: T + 60_000 },
      { role: "user", texte: "au mur", a: T + 120_000, ou: "mur" },
      { role: "user", texte: "à la voix", a: T + 180_000, ou: "maison" },
    ] });
  });

  it("ni invité, ni autre personne, ni fil nommé, ni autre appareil", async () => {
    const { b, dire, pc } = await monter();
    const mur = await b.device("mur"), autre = await b.device("mur", "Autre mur", "voisine"), tablette = await b.device("tablette");
    const invite = conversationInvite(mur.id, T);
    expect(invite.startsWith(INVITE_PREFIX)).toBe(true);
    dire(invite, "secret d'invité", 1);
    dire(`mado-thread:app-${mur.id}`, "d'une autre personne", 1, "voisine");
    dire(`mado-thread:app-${autre.id}`, "chez la voisine", 1, "voisine");
    dire(`mado-thread:app-${autre.id}`, "mur d'une autre", 1);
    dire(`mado-thread:app-${tablette.id}`, "à la tablette", 1);
    dire(`mado-thread:app-${pc.id}`, "vieux fil du PC", 1);
    dire("mado-thread:11111111-1111-4111-8111-111111111111", "un fil nommé", 1);
    dire("mado-user:voisine", "la commune de la voisine", 1, "voisine");
    expect(await lire(pc)).toEqual({ messages: [] });
  });

  it("les 30 derniers, coupés à 8 000 caractères", async () => {
    const { b, dire, pc } = await monter();
    const mur = await b.device("mur");
    for (let i = 0; i < 20; i++) { dire("mado-user:proprietaire", `c${i}`, i * 2); dire(`mado-thread:app-${mur.id}`, `m${i}`, i * 2 + 1); }
    dire("mado-user:proprietaire", "x".repeat(9000), 100);
    const { messages } = await lire(pc);
    expect(messages.length).toBe(30);
    expect(messages[29].texte.length).toBe(8000);
    expect(messages[28].texte).toBe("m19");
  });

  it("refusé à un PC borné, à un téléphone, à un mur, à un PC dont personne ne répond", async () => {
    const { b, dire } = await monter();
    dire("mado-user:proprietaire", "privé", 1);
    for (const d of [await b.device("pc-borne"), await b.device("telephone"), await b.device("mur"), await b.device("pc", "Seul", null)]) {
      const r = await d("GET", "/bureau/conversation");
      expect(r.status).toBe(403);
      expect(await r.text()).not.toContain("privé");
    }
    expect(b.journal.join("\n")).not.toContain("privé");
  });

  it("illisible ou absente : 503, sans détail", async () => {
    ouvert = await bench(ROLES, { conversations: { getConversationHistory: () => { throw new Error("SECRET"); } } } as never);
    const r = await (await ouvert.device("pc"))("GET", "/bureau/conversation");
    expect([r.status, await r.json()]).toEqual([503, { error: "unavailable" }]);
    ouvert.close();
    ouvert = await bench(ROLES, {});
    expect((await (await ouvert.device("pc"))("GET", "/bureau/conversation")).status).toBe(503);
  });
});
