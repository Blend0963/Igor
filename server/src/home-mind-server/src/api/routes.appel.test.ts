import { describe, it, expect, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createRouter } from "./routes.js";
import type { IChatEngine } from "../llm/interface.js";
import type { IMemoryStore } from "../memory/interface.js";

/** L'appel entrant : la voix de la maison (porte ha, dite, hors fil) reçoit la réponse de l'appel, sans modèle. */
async function demander(porte: string, chemin: "chat" | "chat/stream", body: Record<string, unknown>, appelVoix: (q: string) => string | undefined) {
  const llm = { chat: vi.fn().mockResolvedValue({ response: "Réponse du modèle", actions: [] }) } as unknown as IChatEngine & { chat: ReturnType<typeof vi.fn> };
  const voix = vi.fn();
  const router = createRouter(llm, {} as IMemoryStore, "shodh", "0", undefined, undefined, undefined, undefined, undefined, undefined, {}, { appelVoix, voix });
  const app = express();
  app.use((_req, res, next) => { res.locals.porte = porte; next(); });
  app.use(express.json());
  app.use("/api", router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try {
    const { port } = server.address() as AddressInfo;
    const r = await fetch(`http://127.0.0.1:${port}/api/${chemin}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: "u", ...body }) });
    return { statut: r.status, texte: await r.text(), llm: llm.chat, voix };
  } finally {
    server.close();
  }
}

describe("la voix de la maison pendant un appel", () => {
  const DIT = { message: "oui", isVoice: true, conversationId: "ha:u:01" };

  it("une réponse de l'appel : rendue sans modèle, la musique n'est pas baissée", async () => {
    const r = await demander("ha", "chat", DIT, () => "");
    expect(r.statut).toBe(200);
    expect(JSON.parse(r.texte).response).toBe("");
    expect(r.llm).not.toHaveBeenCalled();
    expect(r.voix).not.toHaveBeenCalled();
  });

  it("en flux aussi", async () => {
    const r = await demander("ha", "chat/stream", DIT, () => "D'accord.");
    expect(r.texte).toContain("event: done");
    expect(r.texte).toContain("D'accord.");
    expect(r.llm).not.toHaveBeenCalled();
  });

  it("undefined : le tour habituel ; écrit, fil ou autre porte : l'appel n'est pas même consulté", async () => {
    expect((await demander("ha", "chat", DIT, () => undefined)).llm).toHaveBeenCalled();
    const appel = vi.fn(() => "");
    await demander("ha", "chat", { ...DIT, isVoice: false }, appel);
    await demander("ha", "chat", { ...DIT, conversationId: "mado-thread:t1" }, appel);
    await demander("complet", "chat", DIT, appel);
    expect(appel).not.toHaveBeenCalled();
  });
});
