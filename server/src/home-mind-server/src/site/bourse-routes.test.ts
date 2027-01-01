import { describe, it, expect, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { mountBourse } from "./bourse-routes.js";
import type { SerieBourse } from "../sources/bourse-serie.js";
import { ExpliqueBourse } from "./bourse-explique.js";
import { autoriser, viderAutorisations } from "../sources/lecture.js";
import type { LignePortefeuille } from "./bourse-portefeuille.js";

const serie = (nom: string, periode: string): SerieBourse => ({
  nom, symbole: "X", devise: "EUR", cours: 10, variation_pct: 1, ouvert: true, periode: periode as SerieBourse["periode"],
  points: [{ t: 1, o: 1, h: 1, l: 1, c: 1 }],
});

/** La porte des applications simulée : un appareil avec propriétaire, un rôle qui parle ; le corps en octets. */
function app(o: { owner?: string; admin?: boolean; proprietaire?: string; ecrits?: string[][]; pf?: { lignes: LignePortefeuille[] }; logs?: string[]; dits?: string[]; reponse?: unknown } = {}) {
  const a = express();
  a.use(express.raw({ type: "*/*" }));
  a.use((req, _res, next) => {
    Object.assign(req, { device: { id: "d1", name: "Tél", owner: o.owner ?? "camille" }, role: { name: "tel", talk: true, admin: !!o.admin } });
    next();
  });
  const r = express.Router();
  mountBourse(r, {
    proprietaire: () => o.proprietaire ?? "camille",
    log: (l) => { o.logs?.push(l); },
    serie: async (nom, p) => serie(nom, p),
    chercher: async (q) => [{ valeur: "AI.PA", nom: q, place: "Paris", type: "action" }],
    actus: async () => [{ titre: "T", source: "S", quand: null, lien: "https://x.fr", extrait: "secret" }, { titre: "U", source: "S", quand: new Date(0).toISOString(), lien: "https://y.fr" }],
    marches: async () => Array.from({ length: 12 }, (_, i) => ({ titre: `M${i}`, source: "AFP", quand: null, jour: "2026-12-31", lien: `https://m.fr/${i}` })),
    ...(o.dits ? { explique: new ExpliqueBourse({ oneShot: () => async (_s, u) => { o.dits!.push(u); return JSON.stringify(o.reponse); }, log: () => {}, lireTexte: async () => "Le luxe baisse." }) } : {}),
    ...(o.pf ? { portefeuille: { lire: () => o.pf!.lignes, ecrire: (l: LignePortefeuille[]) => { o.pf!.lignes = l; } } } : {}),
    ...(o.ecrits ? { ecrireFavoris: (v: string[]) => { o.ecrits!.push(v); } } : {}),
  }, "app");
  a.use(r);
  return a;
}
async function appel(a: express.Express, chemin: string, init?: RequestInit) {
  const srv = a.listen(0);
  await new Promise((ok) => srv.once("listening", ok));
  try {
    const r = await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}${chemin}`, init);
    return { status: r.status, body: await r.json() as any };
  } finally {
    srv.close();
  }
}
const put = (v: unknown) => ({ method: "PUT", body: JSON.stringify({ valeurs: v }) });
afterEach(() => { delete process.env.BOURSE_VALEURS; });

describe("bourse de l'application", () => {
  it("liste, série sur 5 ans, recherche, actualités", async () => {
    process.env.BOURSE_VALEURS = "CAC 40,AI.PA";
    const l = await appel(app(), "/bourse");
    expect(l.body.favoris).toEqual(["CAC 40", "AI.PA"]);
    expect(l.body.valeurs).toHaveLength(2);
    expect((await appel(app(), "/bourse/serie?nom=CAC%2040&periode=5ans")).body.periode).toBe("5ans");
    expect((await appel(app(), "/bourse/serie?nom=CAC%2040&periode=siecle")).status).toBe(400);
    expect((await appel(app(), "/bourse/chercher?q=air")).body.resultats[0].valeur).toBe("AI.PA");
    expect((await appel(app(), "/bourse/actus?nom=CAC%2040")).body.actus[0].lien).toBe("https://x.fr");
  });
  it("les titres des marchés : huit au plus ; sans modèle, les titres seuls", async () => {
    const m = await appel(app(), "/bourse/marches");
    expect(m.body.actus).toHaveLength(8);
    expect(m.body.actus[0]).toEqual({ titre: "M0", source: "AFP", quand: null, jour: "2026-12-31", lien: "https://m.fr/0" });
    expect((await appel(app(), "/bourse/explique")).body).toEqual({ ok: true, explication: null, mots: {} });
  });
  it("une valeur : les repères numérotés d'abord, l'extrait ne sort pas ; une longue période n'est pas expliquée", async () => {
    const dits: string[] = [];
    const a = app({ dits, reponse: { texte: "Le luxe baisse.", reperes: [1], articles: [1] } });
    const r = await appel(a, "/bourse/explique?nom=CAC%2040&periode=semaine");
    expect(r.body.explication.texte).toBe("Le luxe baisse.");
    expect(r.body.actus).toEqual([{ n: 1, titre: "U", source: "S", quand: "1970-01-01T00:00:00.000Z", lien: "https://y.fr" }, { titre: "T", source: "S", quand: null, lien: "https://x.fr" }]);
    expect((await appel(a, "/bourse/explique?nom=CAC%2040&periode=5ans")).body.explication).toBeNull();
    expect((await appel(a, "/bourse/explique?nom=CAC%2040")).status).toBe(400);
    expect(dits).toHaveLength(1);
  });
  it("le modèle ne reçoit jamais les parts ni les montants", async () => {
    process.env.BOURSE_VALEURS = "CAC 40";
    const dits: string[] = [];
    const a = app({ admin: true, dits, pf: { lignes: [{ valeur: "CAC 40", parts: 4217, prixUnitaire: 98765 }] as LignePortefeuille[] }, reponse: { marches: "x", essentiel: "Le luxe baisse.", articles: [] } });
    await appel(a, "/bourse/portefeuille");
    await appel(a, "/bourse/explique");
    autoriser("https://z.fr/a");
    expect((await appel(a, "/bourse/article?lien=https%3A%2F%2Fz.fr%2Fa")).body.essentiel).toBe("Le luxe baisse.");
    expect(dits).toHaveLength(2);
    expect(dits.join()).not.toMatch(/4\s?217|98\s?765/);
  });
  it("un article : seulement une adresse rendue par Igor, ou la forme d'un article de Boursorama", async () => {
    viderAutorisations();
    const a = app({ dits: [], reponse: { essentiel: "Le luxe baisse." } });
    for (const l of ["https://z.fr/b", "http://www.boursorama.com/bourse/actualites/x", "https://www.boursorama.com/mon-compte", "https://www.boursorama.com.ailleurs.example/bourse/actualites/a-" + "a".repeat(32)]) expect((await appel(a, `/bourse/article?lien=${encodeURIComponent(l)}`)).status).toBe(404);
    expect((await appel(a, `/bourse/article?lien=${encodeURIComponent("https://www.boursorama.com/bourse/actualites/un-titre-" + "a".repeat(32))}`)).status).toBe(200);
  });
  it("un appareil sans propriétaire ne lit rien", async () => {
    const a = express();
    a.use((req, _res, next) => { Object.assign(req, { device: { id: "d1", name: "x" }, role: { name: "r", talk: true } }); next(); });
    const r = express.Router();
    mountBourse(r, { proprietaire: () => "camille", log: () => {} }, "app");
    a.use(r);
    expect((await appel(a, "/bourse")).status).toBe(403);
  });
  it("favoris : propriétaire d'Igor ou administrateur seulement, liste vérifiée", async () => {
    const ecrits: string[][] = [];
    expect((await appel(app({ owner: "lea", ecrits }), "/bourse/valeurs", put(["CAC 40"]))).status).toBe(403);
    expect((await appel(app({ ecrits }), "/bourse/valeurs", put(["a,b"]))).status).toBe(400);
    expect((await appel(app(), "/bourse/valeurs", put(["CAC 40"]))).status).toBe(503);
    expect((await appel(app({ ecrits }), "/bourse/valeurs", put(["CAC 40", "Nasdaq"]))).body).toEqual({ ok: true, favoris: ["CAC 40", "Nasdaq"] });
    expect((await appel(app({ owner: "lea", admin: true, ecrits }), "/bourse/valeurs", put([]))).status).toBe(200);
    expect(ecrits).toEqual([["CAC 40", "Nasdaq"], []]);
  });

  describe("portefeuille", () => {
    const putPf = (lignes: unknown) => ({ method: "PUT", body: JSON.stringify({ lignes }) });
    it("enregistre puis calcule ; le journal ne dit aucun montant", async () => {
      process.env.BOURSE_VALEURS = "CAC 40,AI.PA";
      const pf = { lignes: [] as LignePortefeuille[] }, logs: string[] = [];
      const w = await appel(app({ pf, logs }), "/bourse/portefeuille", putPf([{ valeur: "AI.PA", parts: 42.5, prixUnitaire: 8.5 }]));
      expect(w.status).toBe(200);
      expect(pf.lignes).toEqual([{ valeur: "AI.PA", parts: 42.5, prixUnitaire: 8.5 }]);
      const r = await appel(app({ pf, logs }), "/bourse/portefeuille");
      expect(r.body.portefeuille.total.valeur).toBe(425);
      expect(r.body.portefeuille.total.investi).toBeCloseTo(361.25, 6);
      expect(r.body.portefeuille.manquantes).toBe(0);
      expect(logs.join("\n")).not.toMatch(/42|8[.,]5|425|361/);
      expect(logs.join("\n")).toContain("portefeuille enregistré");
    });
    it("refuse des parts fausses ou une valeur hors des favoris, sans rien écrire", async () => {
      process.env.BOURSE_VALEURS = "CAC 40";
      const pf = { lignes: [{ valeur: "CAC 40", parts: 1, prixUnitaire: 1 }] };
      expect((await appel(app({ pf }), "/bourse/portefeuille", putPf([{ valeur: "CAC 40", parts: -1, prixUnitaire: 1 }]))).status).toBe(400);
      expect((await appel(app({ pf }), "/bourse/portefeuille", putPf([{ valeur: "AI.PA", parts: 1, prixUnitaire: 1 }]))).status).toBe(400);
      expect(pf.lignes).toEqual([{ valeur: "CAC 40", parts: 1, prixUnitaire: 1 }]);
    });
    it("un appareil non propriétaire : 403 en lecture et en écriture", async () => {
      process.env.BOURSE_VALEURS = "CAC 40";
      const pf = { lignes: [{ valeur: "CAC 40", parts: 1, prixUnitaire: 1 }] };
      expect((await appel(app({ owner: "lea", pf }), "/bourse/portefeuille")).status).toBe(403);
      expect((await appel(app({ owner: "lea", pf }), "/bourse/portefeuille", putPf([]))).status).toBe(403);
      expect(pf.lignes).toHaveLength(1);
      expect((await appel(app({ owner: "lea", admin: true, pf }), "/bourse/portefeuille")).status).toBe(200);
    });
    it("GET /bourse ne contient jamais le portefeuille", async () => {
      process.env.BOURSE_VALEURS = "CAC 40";
      const pf = { lignes: [{ valeur: "CAC 40", parts: 3, prixUnitaire: 7 }] };
      const r = await appel(app({ pf }), "/bourse");
      expect(JSON.stringify(r.body)).not.toMatch(/portefeuille|parts|prixUnitaire/);
    });
    it("une valeur retirée des favoris sort du portefeuille", async () => {
      process.env.BOURSE_VALEURS = "CAC 40";
      const pf = { lignes: [{ valeur: "CAC 40", parts: 1, prixUnitaire: 1 }, { valeur: "AI.PA", parts: 1, prixUnitaire: 1 }] };
      const r = await appel(app({ pf }), "/bourse/portefeuille");
      expect(r.body.portefeuille.lignes.map((l: { valeur: string }) => l.valeur)).toEqual(["CAC 40"]);
    });
    it("sans fichier : 503", async () => {
      expect((await appel(app(), "/bourse/portefeuille")).status).toBe(503);
    });
  });
});
