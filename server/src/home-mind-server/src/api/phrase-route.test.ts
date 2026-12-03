import { describe, it, expect, afterAll, beforeAll } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createPhraseRouter } from "./phrase-route.js";
import { PhraseQuota, type PhraseRequest } from "../llm/phrase.js";

describe("POST /api/phrase (Home Assistant's door)", () => {
  let server: Server, base = "";
  const seen: PhraseRequest[] = [];
  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use("/api", createPhraseRouter(async (r) => { seen.push(r); return { ok: true, text: "Bien." }; }, new PhraseQuota(() => 0, 2, 10), () => {}));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/phrase`;
  });
  afterAll(() => server.close());
  const post = (body: unknown) => fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("same contract, quota per Home Assistant user", async () => {
    expect(await (await post({ contexte: "c", format: "texte", user: "u1" })).json()).toEqual({ ok: true, text: "Bien." });
    expect(seen.at(-1)).toEqual({ contexte: "c", format: "texte" });
    expect((await post({ contexte: "c" })).status).toBe(400);
    expect((await post({ contexte: "c", format: "texte", user: "u1" })).status).toBe(200);
    expect((await post({ contexte: "c", format: "texte", user: "u1" })).status).toBe(429);
    expect((await post({ contexte: "c", format: "texte", user: "u2" })).status).toBe(200);
  });
  it("answers 503 without a model", async () => {
    const app = express().use(express.json()).use("/api", createPhraseRouter(undefined, new PhraseQuota()));
    const s = app.listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/api/phrase`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect([res.status, await res.json()]).toEqual([503, { ok: false, error: "igor unavailable" }]);
    s.close();
  });
});
