import { describe, it, expect, beforeEach } from "vitest";
import { SOURCES_TOOL_DEFS, isSourcesOutil, executerSource, ACTUALITES, BOURSE, LIRE_ARTICLE } from "./outils.js";
import { autoriser, viderAutorisations } from "./lecture.js";
import { viderCacheActualites } from "./actualites.js";
import { viderCacheBourse } from "./bourse.js";
import type { Resultat } from "../site/lecture/fetch-sur.js";

describe("les définitions", () => {
  it("trois outils, en anglais comme leurs voisins, et ils disent que le contenu n'est pas fiable", () => {
    expect(SOURCES_TOOL_DEFS.map((t) => t.name)).toEqual([ACTUALITES, BOURSE, LIRE_ARTICLE]);
    for (const t of SOURCES_TOOL_DEFS) {
      expect(t.description).toMatch(/untrusted/i);
      expect(t.parameters.type).toBe("object");
      expect(isSourcesOutil(t.name)).toBe(true);
    }
    expect(isSourcesOutil("web_search")).toBe(false);
  });

  it("actualites : thème et nombre bornés ; bourse : noms 1..10 requis ; lire_article : url requise", () => {
    const [actu, bour, lire] = SOURCES_TOOL_DEFS;
    const p = actu.parameters.properties as Record<string, { enum?: string[]; minimum?: number; maximum?: number }>;
    expect(p.theme.enum).toEqual(["afp", "general", "sport", "tout"]);
    expect([p.nombre.minimum, p.nombre.maximum]).toEqual([1, 15]);
    expect(actu.parameters.required).toEqual([]);
    expect(bour.parameters.required).toEqual(["noms"]);
    expect((bour.parameters.properties as Record<string, { maxItems?: number }>).noms.maxItems).toBe(10);
    expect(lire.parameters.required).toEqual(["url"]);
  });
});

describe("executerSource", () => {
  beforeEach(() => { viderAutorisations(); viderCacheActualites(); viderCacheBourse(); });

  it("lire_article refuse une adresse que personne n'a rendue", async () => {
    const r = await executerSource(LIRE_ARTICLE, { url: "https://exemple.test/x" }, { lire: async () => { throw new Error("ne doit pas lire"); } });
    expect(r).toMatchObject({ error: expect.stringContaining("cannot be read") });
  });

  it("lire_article lit une adresse permise et prévient que le texte n'est pas fiable", async () => {
    autoriser("https://exemple.test/x");
    const html = "<article><h1>Titre</h1><p>" + "Un texte lisible. ".repeat(10) + "</p></article>";
    const lire = async (u: string): Promise<Resultat> => ({ ok: true, url: u, type: "text/html", corps: Buffer.from(html) });
    const r = await executerSource(LIRE_ARTICLE, { url: "https://exemple.test/x" }, { lire }) as { texte: string; note: string };
    expect(r.texte).toContain("Un texte lisible");
    expect(r.note).toMatch(/untrusted/i);
  });

  it("lire_article : une adresse absente ou pas du texte est une erreur d'arguments", async () => {
    expect(await executerSource(LIRE_ARTICLE, {})).toMatchObject({ error: expect.any(String) });
    expect(await executerSource(LIRE_ARTICLE, { url: 42 })).toMatchObject({ error: expect.any(String) });
  });

  it("actualites et bourse passent leurs arguments", async () => {
    const lire = async (u: string): Promise<Resultat> => {
      if (u.includes("francetvinfo")) return { ok: true, url: u, type: "text/xml", corps: Buffer.from("<rss><channel><title>FI</title><item><title>Un titre</title><link>https://fi.test/1</link></item></channel></rss>") };
      return { ok: true, url: u, type: "application/json", corps: Buffer.from(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: 10, chartPreviousClose: 8, currency: "USD", regularMarketTime: 1 } }] } })) };
    };
    const a = await executerSource(ACTUALITES, { theme: "general", nombre: 3 }, { lire }) as { titres: Array<{ titre: string }> };
    expect(a.titres[0].titre).toBe("Un titre");
    const b = await executerSource(BOURSE, { noms: ["AAPL"] }, { lire }) as { cotes: Array<{ cours: number; variation_pct: number }> };
    expect(b.cotes[0]).toMatchObject({ cours: 10, variation_pct: 25 });
  });

  it("jamais d'exception : un outil inconnu est une erreur", async () => {
    expect(await executerSource("autre", {})).toMatchObject({ error: expect.any(String) });
  });
});
