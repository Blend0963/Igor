/** Les routes des journaux : propriétaire d'Igor seulement, sur les deux portes. */
import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { mountJournaux } from "./routes.js";
import { TamponJournal } from "./tampon.js";

async function monter(proprietaire: string | undefined = "camille") {
  const tampon = new TamponJournal(() => 1_700_000_000_000);
  tampon.ajouter("info", "[voiture] trajet relayé");
  tampon.ajouter("warn", "[tts] piper en échec");
  const app = express();
  app.use((req, _res, next) => {
    const qui = String(req.headers["x-qui"] ?? "");
    if (qui) Object.assign(req, { who: { user: qui }, role: { name: "admins", pages: [] } });
    next();
  });
  const r = express.Router();
  mountJournaux(r, { tampon, proprietaire: () => proprietaire, log: () => {} }, "site");
  app.use("/site/api", r);
  const s = app.listen(0, "127.0.0.1");
  await new Promise((ok) => s.once("listening", ok));
  const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}/site/api`;
  return { s, get: (chemin: string, qui = "camille") => fetch(base + chemin, { headers: qui ? { "x-qui": qui } : {} }) };
}

describe("les journaux", () => {
  it("le propriétaire voit les catégories, les lignes, et télécharge en texte", async () => {
    const b = await monter();
    try {
      const c = (await (await b.get("/journaux")).json()) as { categories: Array<{ nom: string }> };
      expect(c.categories.map((x: { nom: string }) => x.nom)).toEqual(["tts", "voiture"]);
      const l = (await (await b.get("/journaux/voiture")).json()) as { lignes: Array<{ texte: string }> };
      expect(l.lignes[0].texte).toBe("[voiture] trajet relayé");
      const t = await b.get("/journaux/tts/texte");
      expect(t.headers.get("content-type")).toContain("text/plain");
      expect(t.headers.get("content-disposition")).toContain('igor-tts.txt');
      expect(await t.text()).toContain("AVERT [tts] piper en échec");
    } finally { b.s.close(); }
  });

  it("un autre que le propriétaire : 403 ; sans session : 401 ; une catégorie mal formée : 400", async () => {
    const b = await monter();
    try {
      expect((await b.get("/journaux", "dominique")).status).toBe(403);
      expect((await b.get("/journaux", "")).status).toBe(401);
      expect((await b.get("/journaux/..%2Fetc")).status).toBe(400);
      expect((await b.get("/journaux/A_B")).status).toBe(400);
    } finally { b.s.close(); }
  });
});
