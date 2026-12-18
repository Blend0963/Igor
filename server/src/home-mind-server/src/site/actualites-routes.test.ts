import { describe, it, expect, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { mountActualites, TITRES_APP } from "./actualites-routes.js";
import type { ResultatActualites, Titre } from "../sources/actualites.js";

const titre = (theme: string, i: number, lien = `https://exemple.fr/${theme}/${i}`): Titre =>
  ({ titre: `${theme} ${i}`, quand: "2026-12-16T09:30:00.000Z", lien, source: theme.toUpperCase(), theme });

/** La porte des applications simulée : un appareil avec propriétaire, un rôle qui parle. */
function app(o: { owner?: string | null; lire?: (t: string) => Promise<ResultatActualites> } = {}) {
  const a = express();
  a.use((req, _res, next) => {
    Object.assign(req, { device: { id: "d1", name: "Tél", ...(o.owner === null ? {} : { owner: o.owner ?? "camille" }) }, role: { name: "tel", talk: true } });
    next();
  });
  const r = express.Router();
  mountActualites(r, {
    proprietaire: () => "camille", log: () => {},
    actualites: async ({ theme }) => (o.lire ? o.lire(theme) : { theme, titres: Array.from({ length: 20 }, (_, i) => titre(theme, i)), note: "" }),
  }, "app");
  a.use(r);
  return a;
}
async function appel(a: express.Express, chemin: string) {
  const srv = a.listen(0);
  await new Promise((ok) => srv.once("listening", ok));
  try {
    const r = await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}${chemin}`);
    return { status: r.status, body: await r.json() as any };
  } finally {
    srv.close();
  }
}
afterEach(() => { delete process.env.ACTUALITES_FLUX; });

describe("actualités de l'application", () => {
  it("un onglet par thème réglé (AFP, France Info, Sport par défaut), avec les liens à ouvrir", async () => {
    const r = await appel(app(), "/actualites");
    expect(r.status).toBe(200);
    expect(r.body.themes.map((t: any) => t.nom)).toEqual(["AFP", "France Info", "Sport"]);
    expect(r.body.themes[0].titres).toHaveLength(TITRES_APP);
    expect(r.body.themes[1].titres[0]).toEqual({ titre: "general 0", quand: "2026-12-16T09:30:00.000Z", source: "GENERAL", lien: "https://exemple.fr/general/0" });
  });

  it("un lien qui n'est pas https est retiré, le titre reste", async () => {
    const r = await appel(app({ lire: async (t) => ({ theme: t, titres: [titre(t, 0, "http://exemple.fr/x"), titre(t, 1, "javascript:alert(1)")], note: "" }) }), "/actualites");
    expect(r.body.themes[0].titres.map((x: any) => x.lien)).toEqual([null, null]);
  });

  it("un thème en panne disparaît ; tous en panne : 502", async () => {
    const un = await appel(app({ lire: async (t) => (t === "sport" ? { error: "x" } : { theme: t, titres: [titre(t, 0)], note: "" }) }), "/actualites");
    expect(un.body.themes.map((t: any) => t.id)).toEqual(["afp", "general"]);
    const aucun = await appel(app({ lire: async () => ({ error: "x" }) }), "/actualites");
    expect(aucun.status).toBe(502);
  });

  it("un appareil sans propriétaire ne lit rien", async () => {
    expect((await appel(app({ owner: null }), "/actualites")).status).toBeGreaterThanOrEqual(400);
  });
});
