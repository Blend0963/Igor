import { describe, it, expect, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createRouter } from "./routes.js";
import type { IChatEngine } from "../llm/interface.js";
import type { IMemoryStore } from "../memory/interface.js";

/** La voix de la maison publie sa réponse au mur ; rien d'autre ne le fait. */
async function chat(porte: string | undefined, body: Record<string, unknown>, mur: (...a: any[]) => void, plus: { piecesVoix?: () => unknown; composition?: unknown; reponse?: string; jette?: boolean; llm?: { chat: ReturnType<typeof vi.fn> } } = {}) {
  const llm = (plus.llm ?? { chat: vi.fn() }) as unknown as IChatEngine & { chat: ReturnType<typeof vi.fn> };
  if (plus.jette) llm.chat.mockRejectedValue(new Error("boum"));
  else llm.chat.mockResolvedValue({ response: plus.reponse ?? "La lumière du salon est allumée.", actions: [], ...(plus.composition ? { composition: plus.composition } : {}) });
  const memory = {} as IMemoryStore;
  const router = createRouter(llm, memory, "shodh", "0", undefined, undefined, undefined, undefined, undefined, undefined, {}, { mur, ...(plus.piecesVoix ? { piecesVoix: plus.piecesVoix as never } : {}) });
  const app = express();
  app.use((_req, res, next) => { if (porte) res.locals.porte = porte; next(); });
  app.use(express.json());
  app.use("/api", router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try {
    const { port } = server.address() as AddressInfo;
    const r = await fetch(`http://127.0.0.1:${port}/api/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: "u", ...body }) });
    return r.status;
  } finally {
    server.close();
  }
}

describe("la voix de la maison vers le mur", () => {
  it("une demande dite par un satellite (porte ha) part au mur", async () => {
    const mur = vi.fn();
    expect(await chat("ha", { message: "allume le salon", isVoice: true, conversationId: "ha:u:01" }, mur)).toBe(200);
    expect(mur).toHaveBeenCalledWith("allume le salon", "La lumière du salon est allumée.");
  });

  it("une demande écrite, un fil ou une autre porte : rien", async () => {
    const mur = vi.fn();
    await chat("ha", { message: "x", isVoice: false, conversationId: "ha:u:01" }, mur);
    await chat("ha", { message: "x", isVoice: true, conversationId: "mado-thread:t1" }, mur);
    await chat("complet", { message: "x", isVoice: true, conversationId: "c1" }, mur);
    await chat(undefined, { message: "x", isVoice: true, conversationId: "c1" }, mur);
    expect(mur).not.toHaveBeenCalled();
  });

  it("un mur qui jette ne casse pas la réponse", async () => {
    expect(await chat("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, () => { throw new Error("boum"); })).toBe(200);
  });
});

describe("la réponse dite compose vraiment", () => {
  const DEMANDE = { ecran: "mur", types: ["meteo"] };
  const lancer = (porte: string | undefined, body: Record<string, unknown>, mur: (...a: any[]) => void, plus: Parameters<typeof chat>[3] = {}) => {
    const llm = { chat: vi.fn() };
    return chat(porte, body, mur, { ...plus, llm }).then(() => llm.chat);
  };

  it("une demande dite (porte ha) reçoit les pièces du mur : llm.chat les porte", async () => {
    const piecesVoix = vi.fn(() => DEMANDE);
    const chatMock = await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, vi.fn(), { piecesVoix });
    expect(chatMock.mock.calls[0][0].pieces).toBe(DEMANDE);
  });

  it("piecesVoix peut rendre une promesse : elle est attendue avant llm.chat", async () => {
    const piecesVoix = vi.fn(async () => DEMANDE);
    const chatMock = await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, vi.fn(), { piecesVoix });
    expect(chatMock.mock.calls[0][0].pieces).toBe(DEMANDE);
  });

  it("piecesVoix rend undefined (clé retirée, ou pas d'appareil mur actif) : pas de pièces ; la réponse part quand même au mur, qui décide seul (sa clé)", async () => {
    const mur = vi.fn();
    const chatMock = await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, mur, { piecesVoix: () => undefined });
    expect(chatMock.mock.calls[0][0]).not.toHaveProperty("pieces");
    expect(mur).toHaveBeenCalledWith("x", "La lumière du salon est allumée.");
  });

  it("fin : appelée quand llm.chat jette, ou quand la réponse est vide ; jamais quand la réponse part au mur", async () => {
    const fin = vi.fn();
    const piecesVoix = () => ({ ...DEMANDE, fin });
    await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, vi.fn(), { piecesVoix });
    expect(fin).not.toHaveBeenCalled();
    await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, vi.fn(), { piecesVoix, reponse: "" });
    expect(fin).toHaveBeenCalledTimes(1);
    await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, vi.fn(), { piecesVoix, jette: true });
    expect(fin).toHaveBeenCalledTimes(2);
  });

  it("écrite, dans un fil ou par une autre porte : jamais de pièces, piecesVoix n'est même pas appelée", async () => {
    const piecesVoix = vi.fn(() => DEMANDE);
    await lancer("ha", { message: "x", isVoice: false, conversationId: "ha:u:01" }, vi.fn(), { piecesVoix });
    await lancer("ha", { message: "x", isVoice: true, conversationId: "mado-thread:t1" }, vi.fn(), { piecesVoix });
    await lancer("complet", { message: "x", isVoice: true, conversationId: "c1" }, vi.fn(), { piecesVoix });
    expect(piecesVoix).not.toHaveBeenCalled();
  });

  it("la composition rendue par le tour arrive au mur en 3e argument", async () => {
    const composition = { v: 1, phrase: "Voici.", pieces: [], suite: [] };
    const mur = vi.fn();
    await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, mur, { piecesVoix: () => DEMANDE, composition });
    expect(mur).toHaveBeenCalledWith("x", "La lumière du salon est allumée.", composition);
  });

  it("une piecesVoix qui jette ne casse pas la réponse (pas de pièces)", async () => {
    const chatMock = await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, vi.fn(), { piecesVoix: () => { throw new Error("boum"); } });
    expect(chatMock.mock.calls[0][0]).not.toHaveProperty("pieces");
  });
});

describe("les passages d'une ligne, dits : la voix répond la phrase du réglage, sans modèle", () => {
  const Q = "je veux que tu me mettes tous les prochains arrêts de la ligne J";
  async function dire(porte: string | undefined, body: Record<string, unknown>, passagesVoix: (q: string) => Promise<string | undefined>, chemin = "/api/chat", reglages: Record<string, unknown> = {}) {
    const llm = { chat: vi.fn().mockResolvedValue({ response: "Je ne sais pas.", toolsUsed: [], factsLearned: 0 }) } as unknown as IChatEngine & { chat: ReturnType<typeof vi.fn> };
    const mur = vi.fn();
    const voix = vi.fn();
    const router = createRouter(llm, {} as IMemoryStore, "shodh", "0", undefined, undefined, undefined, undefined, undefined, undefined, {}, { mur, voix, passagesVoix, ...reglages } as never);
    const app = express();
    app.use((_req, res, next) => { if (porte) res.locals.porte = porte; next(); });
    app.use(express.json());
    app.use("/api", router);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const s = app.listen(0, () => resolve(s)); });
    try {
      const { port } = server.address() as AddressInfo;
      const r = await fetch(`http://127.0.0.1:${port}${chemin}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: "u", ...body }) });
      return { texte: await r.text(), status: r.status, llm, mur, voix };
    } finally {
      server.close();
    }
  }

  it("la voix dit la phrase du réglage, le modèle n'est pas appelé, la musique remonte", async () => {
    const passagesVoix = vi.fn(async () => "Voici les prochains passages de la ligne J à l'arrêt Gare.");
    const r = await dire("ha", { message: Q, isVoice: true, conversationId: "ha:u:01" }, passagesVoix);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.texte).response).toBe("Voici les prochains passages de la ligne J à l'arrêt Gare.");
    expect(r.llm.chat).not.toHaveBeenCalled();
    expect(passagesVoix).toHaveBeenCalledWith(Q, "u"); // la personne du tour : seul le propriétaire commande le mur de vive voix
    expect(r.voix).toHaveBeenCalledWith("fin", "Voici les prochains passages de la ligne J à l'arrêt Gare.");
    expect(r.mur).not.toHaveBeenCalled();
  });

  it("en flux aussi : un événement done avec la phrase, sans modèle", async () => {
    const r = await dire("ha", { message: Q, isVoice: true, conversationId: "ha:u:01" }, async () => "Voici la ligne J.", "/api/chat/stream");
    expect(r.texte).toContain("event: done");
    expect(r.texte).toContain("Voici la ligne J.");
    expect(r.llm.chat).not.toHaveBeenCalled();
  });

  it("non reconnue (undefined), écrite, dans un fil ou par une autre porte : le comportement d'avant, passagesVoix pas même appelée hors voix", async () => {
    const non = vi.fn(async () => undefined);
    expect((await dire("ha", { message: "allume le salon", isVoice: true, conversationId: "ha:u:01" }, non)).llm.chat).toHaveBeenCalled();
    const jamais = vi.fn(async () => "réglé");
    for (const [porte, corps] of [["ha", { isVoice: false, conversationId: "ha:u:01" }], ["ha", { isVoice: true, conversationId: "mado-thread:t1" }], ["complet", { isVoice: true, conversationId: "c1" }], [undefined, { isVoice: true, conversationId: "c1" }]] as const) {
      const r = await dire(porte, { message: Q, ...corps }, jamais);
      expect(r.llm.chat).toHaveBeenCalled();
    }
    expect(jamais).not.toHaveBeenCalled();
  });

  it("un passagesVoix qui n'a pas répondu dans le délai (15 s par défaut) : la voix retombe sur le modèle (M-3)", async () => {
    const { DELAI_PASSAGES_DITS_MS } = await import("./routes.js");
    expect(DELAI_PASSAGES_DITS_MS).toBe(15_000);
    const t0 = Date.now();
    const r = await dire("ha", { message: Q, isVoice: true, conversationId: "ha:u:01" }, () => new Promise<string | undefined>(() => {}), "/api/chat", { delaiPassagesMs: 40 });
    expect(r.status).toBe(200);
    expect(r.llm.chat).toHaveBeenCalled();
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it("un passagesVoix qui jette : la voix retombe sur le modèle", async () => {
    const r = await dire("ha", { message: Q, isVoice: true, conversationId: "ha:u:01" }, async () => { throw new Error("boum"); });
    expect(r.status).toBe(200);
    expect(r.llm.chat).toHaveBeenCalled();
  });
});
