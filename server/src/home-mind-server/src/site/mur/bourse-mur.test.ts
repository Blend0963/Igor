import { describe, it, expect, afterEach } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";

/** Une petite requête GET sur l'application (sans supertest). */
function request(a: express.Express) {
  return {
    async get(chemin: string, init?: RequestInit): Promise<{ status: number; body: any }> {
      const srv = a.listen(0);
      await new Promise((ok) => srv.once("listening", ok));
      try {
        const r = await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}${chemin}`, init);
        return { status: r.status, body: await r.json() };
      } finally {
        srv.close();
      }
    },
  };
}
import { monterBourse, valeursSuivies, echantillon, LECTURES_PAR_MINUTE } from "./bourse-mur.js";
import type { SerieBourse } from "../../sources/bourse-serie.js";

const serie = (nom: string, periode: string): SerieBourse => ({
  nom, symbole: "X", devise: "EUR", cours: 10, variation_pct: 1.5, ouvert: true, periode: periode as SerieBourse["periode"],
  points: Array.from({ length: 100 }, (_, i) => ({ t: i, o: 1, h: 2, l: 0.5, c: i })),
});
function app(cle = true, lire = async (nom: string, periode: string) => (nom === "Inconnu" ? { erreur: "valeur inconnue" } : serie(nom, periode))) {
  const a = express();
  const r = express.Router();
  monterBourse(r, {
    garde: (_req, res) => (cle ? { role: { name: "mur" } as never, appareil: "m1" } : (res.status(403).json({ error: "not allowed" }), undefined)),
    serie: lire,
  });
  a.use(r);
  return a;
}
afterEach(() => { delete process.env.BOURSE_VALEURS; delete process.env.BOURSE_GRAPHIQUE; });

describe("onglet Bourse du mur", () => {
  it("valeurs suivies : réglage, défaut, 8 au plus", () => {
    expect(valeursSuivies(undefined)).toEqual(["CAC 40", "S&P 500", "bitcoin"]);
    expect(valeursSuivies("A, B,A")).toEqual(["A", "B"]);
    expect(valeursSuivies(Array.from({ length: 12 }, (_, i) => `V${i}`).join(","))).toHaveLength(8);
  });
  it("échantillon : 48 au plus, la dernière gardée", () => {
    const e = echantillon(Array.from({ length: 100 }, (_, i) => i));
    expect(e).toHaveLength(48);
    expect(e[47]).toBe(99);
  });
  it("GET /toile/bourse : les valeurs et leur petite courbe, les introuvables à part", async () => {
    process.env.BOURSE_VALEURS = "CAC 40,Inconnu";
    process.env.BOURSE_GRAPHIQUE = "bougies";
    const r = await request(app()).get("/toile/bourse");
    expect(r.status).toBe(200);
    expect(r.body.valeurs).toHaveLength(1);
    expect(r.body.valeurs[0].mini).toHaveLength(48);
    expect(r.body.introuvables).toEqual(["Inconnu"]);
    expect(r.body.graphique).toBe("bougies");
  });
  it("clé retirée : 403", async () => {
    expect((await request(app(false)).get("/toile/bourse")).status).toBe(403);
  });
  it("série : période contrôlée, valeur inconnue 404", async () => {
    expect((await request(app()).get("/toile/bourse/serie?nom=CAC%2040&periode=mois")).body.points).toHaveLength(100);
    expect((await request(app()).get("/toile/bourse/serie?nom=CAC%2040&periode=siecle")).status).toBe(400);
    expect((await request(app()).get("/toile/bourse/serie?nom=Inconnu&periode=jour")).status).toBe(404);
  });
  it("30 lectures par minute", async () => {
    const a = app();
    for (let i = 0; i < LECTURES_PAR_MINUTE; i++) await request(a).get("/toile/bourse/serie?nom=A&periode=jour");
    expect((await request(a).get("/toile/bourse/serie?nom=A&periode=jour")).status).toBe(429);
  });
  it("tout en panne : 502", async () => {
    process.env.BOURSE_VALEURS = "A";
    expect((await request(app(true, async () => ({ erreur: "cours indisponibles" }))).get("/toile/bourse")).status).toBe(502);
  });
  it("la liste rend aussi les favoris, les sept périodes et les plus suivis", async () => {
    process.env.BOURSE_VALEURS = "CAC 40,Inconnu";
    const r = await request(app()).get("/toile/bourse");
    expect(r.body.favoris).toEqual(["CAC 40", "Inconnu"]);
    expect(r.body.periodes.map((p: [string, string]) => p[1])).toEqual(["24 h", "3 jours", "1 semaine", "1 mois", "6 mois", "1 an", "5 ans"]);
    expect(r.body.plus_suivis).toContain("MSCI World");
  });
  it("recherche et favoris : seul le mur du propriétaire écrit, liste vérifiée", async () => {
    const ecrits: string[][] = [];
    const fabrique = (proprio: boolean) => {
      const a = express();
      const r = express.Router();
      monterBourse(r, {
        garde: () => ({ role: { name: "mur" } as never, appareil: "m1" }),
        chercher: async (q) => [{ valeur: "AI.PA", nom: q, place: "Paris", type: "action" }],
        ecrireFavoris: async (v) => { ecrits.push(v); },
        proprietaireDIgor: () => proprio,
      });
      a.use(r);
      return a;
    };
    expect((await request(fabrique(true)).get("/toile/bourse/chercher?q=air")).body.resultats[0].valeur).toBe("AI.PA");
    expect((await request(fabrique(true)).get("/toile/bourse/chercher?q=")).status).toBe(400);
    const put = (v: unknown) => ({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ valeurs: v }) });
    expect((await request(fabrique(false)).get("/toile/bourse/valeurs", put(["CAC 40"]))).status).toBe(403);
    expect((await request(fabrique(true)).get("/toile/bourse/valeurs", put(Array(9).fill("x")))).status).toBe(400);
    const ok = await request(fabrique(true)).get("/toile/bourse/valeurs", put(["CAC 40", "AI.PA"]));
    expect(ok.body).toEqual({ favoris: ["CAC 40", "AI.PA"] });
    expect(ecrits).toEqual([["CAC 40", "AI.PA"]]);
  });
});
