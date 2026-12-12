import { describe, it, expect, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createRouter } from "./routes.js";
import type { IChatEngine } from "../llm/interface.js";
import type { IMemoryStore } from "../memory/interface.js";

/** La voix de la maison publie sa réponse au mur ; rien d'autre ne le fait. */
async function chat(porte: string | undefined, body: Record<string, unknown>, mur: (q: string, r: string) => void) {
  const llm = { chat: vi.fn().mockResolvedValue({ response: "La lumière du salon est allumée.", actions: [] }) } as unknown as IChatEngine;
  const memory = {} as IMemoryStore;
  const router = createRouter(llm, memory, "shodh", "0", undefined, undefined, undefined, undefined, undefined, undefined, {}, { mur });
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
