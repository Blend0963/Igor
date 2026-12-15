import { describe, it, expect, beforeEach } from "vitest";
import { bourse, symboleDe, viderCacheBourse, TABLE_SYMBOLES } from "./bourse.js";
import type { Resultat } from "../site/lecture/fetch-sur.js";

const MAINTENANT = Date.parse("2026-12-15T11:00:00Z");
const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function chart(symbol: string, o: Record<string, unknown> = {}) {
  return {
    chart: {
      result: [{
        meta: {
          symbol, currency: "EUR", shortName: `Nom ${symbol}`, regularMarketPrice: 7500.5, chartPreviousClose: 7400.25,
          regularMarketTime: sec("2026-12-15T10:55:00Z"),
          currentTradingPeriod: { regular: { start: sec("2026-12-15T08:00:00Z"), end: sec("2026-12-15T16:30:00Z") } },
          ...o,
        },
      }],
      error: null,
    },
  };
}

function faux(table: Record<string, unknown>) {
  const appels: string[] = [];
  const lire = async (url: string): Promise<Resultat> => {
    appels.push(url);
    const cle = Object.keys(table).find((k) => url.includes(k));
    if (!cle) return { ok: false, raison: "statut" };
    return { ok: true, url, type: "application/json", corps: Buffer.from(JSON.stringify(table[cle])) };
  };
  return { lire, appels };
}

describe("les noms", () => {
  it("la table du cahier des charges", () => {
    expect(TABLE_SYMBOLES).toMatchObject({});
    const attendu: Record<string, string> = {
      "CAC 40": "^FCHI", "SBF 120": "^SBF120", "Euro Stoxx 50": "^STOXX50E", DAX: "^GDAXI", "FTSE 100": "^FTSE", "S&P 500": "^GSPC",
      Nasdaq: "^IXIC", "Dow Jones": "^DJI", Nikkei: "^N225", "pétrole Brent": "BZ=F", "pétrole WTI": "CL=F", or: "GC=F", argent: "SI=F",
      "gaz naturel": "NG=F", cuivre: "HG=F", "euro-dollar": "EURUSD=X", bitcoin: "BTC-EUR",
    };
    for (const [nom, sym] of Object.entries(attendu)) expect(symboleDe(nom)?.symbole, nom).toBe(sym);
  });

  it("insensible à la casse, aux accents et à la ponctuation, avec des variantes courantes", () => {
    expect(symboleDe("le CAC40")?.symbole).toBe("^FCHI");
    expect(symboleDe("cac 40")?.symbole).toBe("^FCHI");
    expect(symboleDe("Petrole Brent")?.symbole).toBe("BZ=F");
    expect(symboleDe("le brent")?.symbole).toBe("BZ=F");
    expect(symboleDe("S&P500")?.symbole).toBe("^GSPC");
    expect(symboleDe("l'or")?.symbole).toBe("GC=F");
    expect(symboleDe("EUR/USD")?.symbole).toBe("EURUSD=X");
    expect(symboleDe("Bitcoin")?.symbole).toBe("BTC-EUR");
    expect(symboleDe("Eurostoxx 50")?.symbole).toBe("^STOXX50E");
  });

  it("un symbole Yahoo direct est accepté s'il respecte la forme", () => {
    expect(symboleDe("MC.PA")).toEqual({ symbole: "MC.PA", nom: undefined });
    expect(symboleDe("AAPL")?.symbole).toBe("AAPL");
    expect(symboleDe("^GSPC")?.symbole).toBe("^GSPC");
    for (const non of ["aapl", "AAPL; DROP", "../etc", "A".repeat(16), "", "L'Oréal"]) expect(symboleDe(non), non).toBeUndefined();
  });
});

describe("bourse()", () => {
  beforeEach(() => viderCacheBourse());
  const d = (f: ReturnType<typeof faux>) => ({ lire: f.lire, maintenant: () => MAINTENANT });

  it("rend le cours, la variation contre la clôture précédente, l'ouverture et l'heure", async () => {
    const f = faux({ "%5EFCHI": chart("^FCHI") });
    const r = await bourse(["CAC 40"], d(f));
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes[0]).toEqual({ nom: "CAC 40", symbole: "^FCHI", cours: 7500.5, devise: "EUR", variation_pct: 1.35, ouvert: true, heure: "2026-12-15T10:55:00.000Z" });
    expect(f.appels[0]).toBe("https://query1.finance.yahoo.com/v8/finance/chart/%5EFCHI?range=1d&interval=5m");
  });

  it("hors de la séance : marché fermé", async () => {
    const f = faux({ "BZ%3DF": chart("BZ=F") });
    const r = await bourse(["brent"], { lire: f.lire, maintenant: () => Date.parse("2026-12-15T20:00:00Z") });
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes[0]).toMatchObject({ ouvert: false, symbole: "BZ=F" });
  });

  it("marketState prime sur la fenêtre quand Yahoo le donne", async () => {
    const f = faux({ "BTC-EUR": chart("BTC-EUR", { marketState: "CLOSED" }) });
    const r = await bourse(["bitcoin"], d(f));
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes[0]).toMatchObject({ ouvert: false });
  });

  it("sans clôture précédente : variation absente (null), cours gardé", async () => {
    const f = faux({ "%5EFCHI": chart("^FCHI", { chartPreviousClose: undefined, previousClose: undefined }) });
    const r = await bourse(["cac"], d(f));
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes[0]).toMatchObject({ cours: 7500.5, variation_pct: null });
  });

  it("cache de 60 secondes par symbole", async () => {
    const f = faux({ "%5EFCHI": chart("^FCHI") });
    let t = MAINTENANT;
    const dd = { lire: f.lire, maintenant: () => t };
    await bourse(["cac 40"], dd);
    t += 59_000;
    await bourse(["CAC40"], dd);
    expect(f.appels).toHaveLength(1);
    t += 2_000;
    await bourse(["cac 40"], dd);
    expect(f.appels).toHaveLength(2);
  });

  it("un nom de société inconnu : recherche du symbole, puis le cours", async () => {
    const f = faux({
      "/v1/finance/search": { quotes: [{ symbol: "bad symbol", quoteType: "EQUITY" }, { symbol: "MC.PA", shortname: "LVMH", quoteType: "EQUITY" }] },
      "/chart/MC.PA": chart("MC.PA", { shortName: "LVMH" }),
    });
    const r = await bourse(["LVMH action"], d(f));
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes[0]).toMatchObject({ nom: "LVMH", symbole: "MC.PA", cours: 7500.5 });
    expect(f.appels[0]).toContain("/v1/finance/search?q=LVMH%20action");
  });

  it("un symbole direct qui ne répond pas retombe sur la recherche par nom", async () => {
    const f = faux({
      "/chart/ENGIE": { chart: { result: null, error: { code: "Not Found" } } },
      "/v1/finance/search": { quotes: [{ symbol: "ENGI.PA", shortname: "ENGIE SA", quoteType: "EQUITY" }] },
      "/chart/ENGI.PA": chart("ENGI.PA", { shortName: "ENGIE SA" }),
    });
    const r = await bourse(["ENGIE"], d(f));
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes[0]).toMatchObject({ symbole: "ENGI.PA" });
  });

  it("un nom introuvable donne une ligne d'erreur, les autres passent", async () => {
    const f = faux({ "%5EFCHI": chart("^FCHI"), "/v1/finance/search": { quotes: [] } });
    const r = await bourse(["CAC 40", "Truc Inconnu SA"], d(f));
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes[0]).toMatchObject({ symbole: "^FCHI" });
    expect(r.cotes[1]).toMatchObject({ nom: "Truc Inconnu SA", erreur: expect.any(String) });
  });

  it("Yahoo en panne : erreur par ligne, jamais d'exception ; la dernière cote est rendue au besoin", async () => {
    const f = faux({});
    const r = await bourse(["CAC 40"], d(f));
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes[0]).toMatchObject({ erreur: expect.stringContaining("unavailable") });
  });

  it("1 à 10 noms, sinon une erreur ; entrées non textuelles écartées", async () => {
    const f = faux({});
    expect(await bourse([], d(f))).toMatchObject({ error: expect.any(String) });
    expect(await bourse(Array.from({ length: 11 }, () => "CAC 40"), d(f))).toMatchObject({ error: expect.any(String) });
    expect(await bourse("CAC 40" as unknown as string[], d(f))).toMatchObject({ error: expect.any(String) });
    expect(await bourse([42 as unknown as string], d(f))).toMatchObject({ error: expect.any(String) });
  });

  it("dédouble les noms qui visent le même symbole", async () => {
    const f = faux({ "%5EFCHI": chart("^FCHI") });
    const r = await bourse(["CAC 40", "cac40"], d(f));
    if (!("cotes" in r)) throw new Error("cotes attendues");
    expect(r.cotes).toHaveLength(1);
  });

  it("rappelle que ce sont des données de marché indicatives, pas des conseils", async () => {
    const f = faux({ "%5EFCHI": chart("^FCHI") });
    const r = await bourse(["CAC 40"], d(f));
    expect(JSON.stringify(r)).toMatch(/not (financial )?advice|indicative/i);
  });
});
