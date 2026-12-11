import { describe, it, expect, afterAll, beforeAll } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createMusiqueRouter } from "./musique-route.js";
import { Musique } from "../musique/service.js";

const ENV = { ACRCLOUD_HOST: "identify-banc-1.acrcloud.com", ACRCLOUD_ACCESS_KEY: "CLE-DU-BANC-0123", ACRCLOUD_ACCESS_SECRET: "SECRET-DU-BANC-abcdef" };
const wav = () => { const b = Buffer.alloc(9000, 0); b.write("RIFF", 0, "latin1"); b.write("WAVE", 8, "latin1"); return b; };
const corps = { v: 1, format: "wav", audio: wav().toString("base64") };

describe("POST /api/musique (la porte de Home Assistant)", () => {
  let server: Server, base = "";
  const journal: string[] = [];
  beforeAll(async () => {
    const f = (async () => new Response(JSON.stringify({ status: { code: 1001 } }))) as unknown as typeof fetch;
    const musique = new Musique({ env: ENV, fetch: f, log: (l) => journal.push(l) });
    const app = express();
    app.use(express.json({ limit: "1mb" }));
    app.use("/api", createMusiqueRouter(musique, () => {}));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/musique`;
  });
  afterAll(() => server.close());
  const post = (body: unknown) => fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("même contrat ; `user` ne sert qu'au quota (clé ha:<user>)", async () => {
    const r = await post({ ...corps, user: "u1" });
    expect([r.status, await r.json()]).toEqual([200, { ok: false, erreur: "inconnue", phrase: "Je ne reconnais pas cette musique." }]);
    expect(journal.at(-1)).toMatch(/^\[musique\] home assistant \(u1\) : inconnue, \d+ ms$/);
    for (let i = 0; i < 2; i++) expect((await post({ ...corps, user: "u1" })).status).toBe(200);
    const trop = await post({ ...corps, user: "u1" });
    expect([trop.status, ((await trop.json()) as { erreur: string }).erreur]).toEqual([429, "limite"]);
    expect((await post({ ...corps, user: "u2" })).status).toBe(200);
    // Sans `user`, ou un `user` mal formé : la clé « ha ».
    expect((await post({ ...corps, user: "../x y" })).status).toBe(200);
    expect(journal.at(-1)).toMatch(/home assistant \(ha\)/);
  });

  it("400 invalide pour une clé inconnue ou un corps illisible ; `user` n'est pas une clé du contrat", async () => {
    const r = await post({ ...corps, user: "u9", titre: "x" });
    expect([r.status, ((await r.json()) as { erreur: string }).erreur]).toEqual([400, "invalide"]);
    expect((await post({ v: 1 })).status).toBe(400);
    expect((await post([corps])).status).toBe(400);
  });
});

describe("POST /api/musique : la musique reconnue par la voix de la maison est rangée chez le propriétaire", () => {
  it("rangée « maison » chez le propriétaire d'Igor ; la réponse reste celle du contrat (sans `reconnue`) ; sans propriétaire, rien n'est rangé", async () => {
    const { ReconnuesStore, rangeurReconnues } = await import("../musique/reconnues.js");
    const store = new ReconnuesStore();
    let proprietaire: string | undefined = "camille";
    const trouve = { status: { code: 0 }, metadata: { music: [{ title: "Chanson", artists: [{ name: "Artiste" }] }] } };
    const f = (async () => new Response(JSON.stringify(trouve))) as unknown as typeof fetch;
    const musique = new Musique({ env: ENV, fetch: f, log: () => {}, ranger: rangeurReconnues({ store: () => store, log: () => {} }) });
    const app = express();
    app.use(express.json({ limit: "1mb" }));
    app.use("/api", createMusiqueRouter(musique, () => {}, { proprietaire: () => proprietaire }));
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/musique`;
    const post = (body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    try {
      const r = await post({ ...corps, user: "u1" });
      expect([r.status, await r.json()]).toEqual([200, { ok: true, phrase: "C'est Chanson, de Artiste." }]);
      expect(store.lister("camille").reconnues).toMatchObject([{ titre: "Chanson", artiste: "Artiste", appareil: "maison", fois: 1 }]);
      expect(store.lister("u1").reconnues).toEqual([]);
      proprietaire = undefined;
      expect((await post({ ...corps, user: "u2" })).status).toBe(200);
      expect(store.lister("camille").reconnues[0].fois).toBe(1);
    } finally {
      server.close();
    }
  });
});
