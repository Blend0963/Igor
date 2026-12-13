import { describe, it, expect, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createRouter } from "./routes.js";
import type { IChatEngine } from "../llm/interface.js";
import type { IMemoryStore } from "../memory/interface.js";

/** La voix de la maison publie sa réponse au mur ; rien d'autre ne le fait. */
async function chat(porte: string | undefined, body: Record<string, unknown>, mur: (...a: any[]) => void, plus: { piecesVoix?: () => unknown; composition?: unknown; llm?: { chat: ReturnType<typeof vi.fn> } } = {}) {
  const llm = (plus.llm ?? { chat: vi.fn() }) as unknown as IChatEngine & { chat: ReturnType<typeof vi.fn> };
  llm.chat.mockResolvedValue({ response: "La lumière du salon est allumée.", actions: [], ...(plus.composition ? { composition: plus.composition } : {}) });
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

  it("clé retirée (piecesVoix rend undefined) : pas de pièces, et rien ne part au mur", async () => {
    const mur = vi.fn();
    const chatMock = await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, mur, { piecesVoix: () => undefined });
    expect(chatMock.mock.calls[0][0]).not.toHaveProperty("pieces");
    expect(mur).not.toHaveBeenCalled();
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

  it("une piecesVoix qui jette ne casse pas la réponse (pas de pièces, rien au mur)", async () => {
    const mur = vi.fn();
    const chatMock = await lancer("ha", { message: "x", isVoice: true, conversationId: "ha:u:01" }, mur, { piecesVoix: () => { throw new Error("boum"); } });
    expect(chatMock.mock.calls[0][0]).not.toHaveProperty("pieces");
    expect(mur).not.toHaveBeenCalled();
  });
});
