import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express, { json } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { serviceConfirme } from "./service-confirme.js";

let server: Server;
let url: string;
let recus: unknown[];

beforeEach(() => {
  recus = [];
  const app = express();
  app.use(serviceConfirme());
  // La route du site, après : elle relit le même corps (déjà lu, sans `confirme`).
  app.post("/service", json(), (req, res) => { recus.push(req.body); res.json({ ok: true }); });
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => server.close());

const post = (corps: unknown) => fetch(`${url}/service`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) });

describe("/service au mur", () => {
  it("demande une confirmation pour une action lourde, puis la laisse passer", async () => {
    const r = await post({ service: "lock.unlock", entity_id: "lock.entree" });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { confirmer: string }).confirmer).toMatch(/\?$/);
    expect(recus).toEqual([]);
    const r2 = await post({ service: "lock.unlock", entity_id: "lock.entree" });
    const { nonce } = (await r2.json()) as { nonce: string };
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect((await post({ service: "lock.unlock", entity_id: "lock.entree", confirme: true, nonce })).status).toBe(200);
    expect(recus).toEqual([{ service: "lock.unlock", entity_id: "lock.entree" }]);
    // Le nonce ne sert qu'une fois.
    expect((await post({ service: "lock.unlock", entity_id: "lock.entree", confirme: true, nonce })).status).toBe(409);
  });

  it("M-1 : `confirme` sans nonce, avec un faux, ou celui d'une autre demande : la question est reposée", async () => {
    expect((await post({ service: "lock.unlock", entity_id: "lock.entree", confirme: true })).status).toBe(409);
    expect((await post({ service: "lock.unlock", entity_id: "lock.entree", confirme: true, nonce: "A".repeat(22) })).status).toBe(409);
    const { nonce } = (await (await post({ service: "lock.lock", entity_id: "lock.entree" })).json()) as { nonce: string };
    expect((await post({ service: "lock.unlock", entity_id: "lock.entree", confirme: true, nonce })).status).toBe(409);
    expect((await post({ service: "lock.unlock", entity_id: "lock.garage", confirme: true, nonce })).status).toBe(409);
    expect(recus).toEqual([]);
  });

  it("laisse passer une action ordinaire au premier toucher", async () => {
    expect((await post({ service: "light.toggle", entity_id: ["light.salon"] })).status).toBe(200);
  });
});
