import { describe, it, expect, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createRouter } from "./routes.js";
import type { IChatEngine } from "../llm/interface.js";
import type { IMemoryStore } from "../memory/interface.js";
import type { ISttService } from "../stt/stt-service.js";

/** Clé retirée de son socle : la voix et l'Assist de la maison (porte ha) ne répondent plus, sans modèle (17 déc. 2026). */
async function demander(porte: string, chemin: string, body: Record<string, unknown> | FormData, cleRetiree: () => boolean) {
  const llm = { chat: vi.fn().mockResolvedValue({ response: "Réponse du modèle", actions: [] }) } as unknown as IChatEngine & { chat: ReturnType<typeof vi.fn> };
  const stt = { transcribe: vi.fn().mockResolvedValue("allume la lumière") } as unknown as ISttService & { transcribe: ReturnType<typeof vi.fn> };
  const voix = vi.fn();
  const router = createRouter(llm, {} as IMemoryStore, "shodh", "0", undefined, undefined, stt, undefined, undefined, undefined, {}, { cleRetiree, voix });
  const app = express();
  app.use((_req, res, next) => { res.locals.porte = porte; next(); });
  app.use(express.json());
  app.use("/api", router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => { const s = app.listen(0, () => resolve(s)); });
  try {
    const { port } = server.address() as AddressInfo;
    const init: RequestInit = body instanceof FormData
      ? { method: "POST", body }
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: "u", ...body }) };
    const r = await fetch(`http://127.0.0.1:${port}/api/${chemin}`, init);
    return { statut: r.status, texte: await r.text(), llm: llm.chat, stt: stt.transcribe, voix };
  } finally {
    server.close();
  }
}

const DIT = { message: "allume la lumière du salon", isVoice: true, conversationId: "ha:u:01" };
const audio = () => { const f = new FormData(); f.append("audio", new Blob([new Uint8Array(2000)], { type: "audio/wav" }), "a.wav"); return f; };

describe("la clé retirée verrouille la maison", () => {
  it("la voix de la maison : silence, le modèle n'est pas appelé", async () => {
    const r = await demander("ha", "chat", DIT, () => true);
    expect(r.statut).toBe(200);
    expect(JSON.parse(r.texte).response).toBe("");
    expect(r.llm).not.toHaveBeenCalled();
    expect(r.voix).not.toHaveBeenCalled();
  });

  it("en flux aussi ; écrit (Assist), une phrase courte et rien d'autre", async () => {
    const f = await demander("ha", "chat/stream", DIT, () => true);
    expect(f.texte).toContain("event: done");
    expect(f.llm).not.toHaveBeenCalled();
    const e = await demander("ha", "chat", { ...DIT, isVoice: false }, () => true);
    expect(JSON.parse(e.texte).response).toMatch(/verrouillée/);
    expect(e.llm).not.toHaveBeenCalled();
  });

  it("la transcription de la porte ha est refusée (423)", async () => {
    const r = await demander("ha", "stt", audio(), () => true);
    expect(r.statut).toBe(423);
    expect(r.stt).not.toHaveBeenCalled();
  });

  it("clé sur son socle : tout marche ; une tâche sans conversation (AI Task) et la porte complète ne sont pas touchées", async () => {
    expect((await demander("ha", "chat", DIT, () => false)).llm).toHaveBeenCalled();
    expect((await demander("ha", "chat", { message: "décris l'image" }, () => true)).llm).toHaveBeenCalled();
    expect((await demander("complet", "chat", DIT, () => true)).llm).toHaveBeenCalled();
    expect((await demander("ha", "stt", audio(), () => false)).stt).toHaveBeenCalled();
  });
});
