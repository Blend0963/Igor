import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, HOST, type Bench } from "./app-test-kit.js";
import { DicteesDirectes, type RappelsPrise } from "../stt/direct.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, talk: true, read: ["*"], dashboards: [] },
  { name: "tablette", device: true, views: ["commandes"], dashboards: [] },
] });

describe("la dictée en direct, par la porte des applications", () => {
  let b: Bench;
  const prises: { rappels: RappelsPrise; envoyes: string[] }[] = [];
  beforeAll(async () => {
    const direct = new DicteesDirectes({
      cle: "XXX", modele: "m", base: "https://api.mistral.ai/v1", balayage: false, delaiFinMs: 30, delaiOuvertureMs: 200, log: () => {},
      ouvre: (_url, _e, rappels) => {
        const p = { rappels, envoyes: [] as string[] };
        prises.push(p);
        queueMicrotask(() => rappels.message(JSON.stringify({ type: "session.created" })));
        return { envoie: (m) => { p.envoyes.push(m); return true; }, ferme: () => {} };
      },
    });
    b = await bench(ROLES, { sttDirect: direct, transcribe: async () => "" });
  });
  afterAll(() => b.close());

  it("le Whisper de la maison réglé : pas de dictée chez Mistral (503 non_reglee, l'enregistrement entier)", async () => {
    vi.stubEnv("LOCAL_STT_URL", "http://192.0.2.2:8178");
    try {
      const tel = await b.device("telephone");
      const r = await tel("POST", "/igor/stt/direct", { v: 1, format: "pcm_s16le", hz: 16000 });
      expect(r.status).toBe(503);
      expect(await r.json()).toEqual({ error: "non_reglee" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("ouvre, reçoit les morceaux et rend le texte, puis la fin", async () => {
    const tel = await b.device("telephone");
    const o = await tel("POST", "/igor/stt/direct", { v: 1, format: "pcm_s16le", hz: 16000 });
    expect(o.status).toBe(200);
    const { id } = (await o.json()) as { id: string };
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const r0 = await tel("POST", `/igor/stt/direct/${id}/0`, Buffer.alloc(12_800, 1), "application/octet-stream");
    expect(r0.status).toBe(200);
    prises.at(-1)!.rappels.message(JSON.stringify({ type: "transcription.text.delta", text: "Bonjour" }));
    const r1 = await tel("POST", `/igor/stt/direct/${id}/1`, Buffer.alloc(100, 1), "application/octet-stream");
    expect(await r1.json()).toEqual({ texte: "Bonjour", sur: "" });
    const f = await tel("POST", `/igor/stt/direct/${id}/fin`, {});
    expect(f.status).toBe(200);
    expect(await f.json()).toEqual({ texte: "Bonjour" });
  });

  it("les refus ont leurs mots fermés", async () => {
    const tel = await b.device("telephone");
    const { id } = (await (await tel("POST", "/igor/stt/direct", { v: 1, format: "pcm_s16le", hz: 16000 })).json()) as { id: string };
    const hors = await tel("POST", `/igor/stt/direct/${id}/3`, Buffer.alloc(10, 1), "application/octet-stream");
    expect(hors.status).toBe(400);
    expect(await hors.json()).toEqual({ error: "ordre" });
    const gros = await tel("POST", `/igor/stt/direct/${id}/0`, Buffer.alloc(70_000, 1), "application/octet-stream");
    expect(gros.status).toBe(413);
    expect(await gros.json()).toEqual({ error: "trop" });
    const inconnu = await tel("POST", "/igor/stt/direct/00000000-0000-4000-8000-000000000000/0", Buffer.alloc(10, 1), "application/octet-stream");
    expect(inconnu.status).toBe(404);
    expect(await inconnu.json()).toEqual({ error: "introuvable" });
    expect((await tel("POST", "/igor/stt/direct", { v: 2, format: "pcm_s16le", hz: 16000 })).status).toBe(400);
    expect((await tel("POST", "/igor/stt/direct", { v: 1, format: "pcm_s16le", hz: 16000, x: 1 })).status).toBe(400);
  });

  it("une session n'est qu'à son appareil ; annuler la ferme", async () => {
    const a = await b.device("telephone", "A");
    const c = await b.device("telephone", "C");
    const { id } = (await (await a("POST", "/igor/stt/direct", { v: 1, format: "pcm_s16le", hz: 16000 })).json()) as { id: string };
    expect((await c("POST", `/igor/stt/direct/${id}/0`, Buffer.alloc(10, 1), "application/octet-stream")).status).toBe(404);
    const d = await a("DELETE", `/igor/stt/direct/${id}`);
    expect(await d.json()).toEqual({ ok: true });
    expect((await a("POST", `/igor/stt/direct/${id}/0`, Buffer.alloc(10, 1), "application/octet-stream")).status).toBe(404);
  });

  it("même droit que /igor/stt : un rôle sans `talk` ou un appareil sans propriétaire est refusé", async () => {
    const tab = await b.device("tablette");
    expect((await tab("POST", "/igor/stt/direct", { v: 1, format: "pcm_s16le", hz: 16000 })).status).toBe(403);
    const orphelin = await b.device("telephone", "Orphelin", null);
    expect((await orphelin("POST", "/igor/stt/direct", { v: 1, format: "pcm_s16le", hz: 16000 })).status).toBe(403);
  });

  it("non signé : refusé", async () => {
    const res = await fetch(`${b.origin}/site/app/igor/stt/direct`, { method: "POST", headers: { "content-type": "application/json", host: HOST }, body: "{}" });
    expect(res.status).toBe(401);
  });
});

describe("sans transcription en temps réel", () => {
  let b: Bench;
  beforeAll(async () => { b = await bench(ROLES, { transcribe: async () => "" }); });
  afterAll(() => b.close());
  it("503 non_reglee : l'appareil passe à l'envoi entier", async () => {
    const tel = await b.device("telephone");
    const r = await tel("POST", "/igor/stt/direct", { v: 1, format: "pcm_s16le", hz: 16000 });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "non_reglee" });
  });
});
