import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express, { Router } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { apiDuMur, FERMEES_AU_MUR } from "./mur-branchement.js";

describe("l'API du site servie au mur", () => {
  let server: Server;
  let base = "";
  beforeAll(async () => {
    const site = Router();
    site.all(/.*/, (req, res) => { res.json({ servi: req.path }); });
    const app = express();
    app.use("/api", apiDuMur(site));
    server = app.listen(0);
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server.close());

  for (const chemin of ["/igor/ask", "/IGOR/ask", "/%69gor/ask", "/phrase", "/lieu", "/montre/resume", "/editor/x", "/reglages/cles", "/fils", "/memoire", "/notes", "/agenda/evenements", "/meteo", "/musique/reconnues", "/devices"]) {
    it(`refuse ${chemin}`, async () => {
      const r = await fetch(base + chemin, { method: "POST" });
      expect(r.status).toBe(404);
    });
  }

  for (const chemin of ["/me", "/dashboards", "/dashboard/igor-wall", "/service", "/states", "/icon/lightbulb"]) {
    it(`laisse passer ${chemin}`, async () => {
      const r = await fetch(base + chemin);
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ servi: chemin });
    });
  }

  it("ne confond pas un préfixe : /igorette passe", () => {
    expect(FERMEES_AU_MUR.test("/igorette")).toBe(false);
    expect(FERMEES_AU_MUR.test("/igor")).toBe(true);
  });
});

describe("le son de la maison par la porte du mur", () => {
  let server: Server;
  let base = "";
  beforeAll(async () => {
    const site = Router();
    site.all(/.*/, (req, res) => { res.json({ servi: req.path }); });
    const son = Router();
    son.get("/son", (_req, res) => { res.json({ son: true }); });
    const app = express();
    app.use("/api", apiDuMur(site, son));
    server = app.listen(0);
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => server.close());

  it("/son va au routeur du son (son droit est vérifié là : un rôle `wall` qui a `son`), le reste suit le filtre", async () => {
    expect(FERMEES_AU_MUR.test("/son")).toBe(false);
    expect(await (await fetch(`${base}/son`)).json()).toEqual({ son: true });
    expect((await fetch(`${base}/fils`)).status).toBe(404);
    expect(await (await fetch(`${base}/states`)).json()).toEqual({ servi: "/states" });
  });
});
