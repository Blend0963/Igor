import { describe, it, expect, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createRouter } from "./routes.js";
import type { IChatEngine } from "../llm/interface.js";
import type { IMemoryStore } from "../memory/interface.js";

/** Le droit d'ouvrir le mode discussion : seulement la voix de la maison (porte ha, demande dite, hors fil). */
async function drapeau(porte: string, chemin: "chat" | "chat/stream", body: Record<string, unknown>): Promise<unknown> {
  const llm = { chat: vi.fn().mockResolvedValue({ response: "ok", actions: [] }) } as unknown as IChatEngine & { chat: ReturnType<typeof vi.fn> };
  const router = createRouter(llm, {} as IMemoryStore, "shodh", "0", undefined, undefined, undefined, undefined, undefined, undefined, {}, {});
  const app = express();
  app.use((_req, res, next) => { res.locals.porte = porte; next(); });
  app.use(express.json());
  app.use("/api", router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try {
    const { port } = server.address() as AddressInfo;
    await (await fetch(`http://127.0.0.1:${port}/api/${chemin}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: "u", ...body }) })).text();
    return llm.chat.mock.calls[0]?.[0]?.discussion;
  } finally {
    server.close();
  }
}

describe("mode discussion : qui en a le droit", () => {
  const DIT = { message: "on bavarde ?", isVoice: true, conversationId: "ha:u:01" };
  for (const chemin of ["chat", "chat/stream"] as const) {
    it(`${chemin} : la voix de la maison l'a`, async () => {
      expect(await drapeau("ha", chemin, DIT)).toBe(true);
    });
    it(`${chemin} : la porte complète, l'écrit et les fils ne l'ont pas`, async () => {
      expect(await drapeau("complet", chemin, DIT)).toBeUndefined();
      expect(await drapeau("ha", chemin, { ...DIT, isVoice: false })).toBeUndefined();
      expect(await drapeau("ha", chemin, { ...DIT, conversationId: "mado-thread:t1" })).toBeUndefined();
    });
  }
});
