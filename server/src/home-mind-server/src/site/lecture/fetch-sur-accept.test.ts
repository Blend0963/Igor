/**
 * Ce que la lecture sûre annonce accepter (0.94.2) : selon le genre lu. Yahoo Finance refusait la Bourse parce
 * qu'Igor demandait du JSON en annonçant n'accepter que des pages web.
 */
import { describe, expect, it } from "vitest";
import { lireSur, ACCEPT_PAR_GENRE, type Transport } from "./fetch-sur.js";

function faux(type: string) {
  const vus: string[] = [];
  const transport: Transport = async (_url, _adresse, _signal, accept) => {
    vus.push(accept ?? "");
    const corps = Buffer.from(type.includes("json") ? "{\"a\":1}" : "<html></html>");
    return { status: 200, headers: { get: (n: string) => (n.toLowerCase() === "content-type" ? type : null) }, body: (async function* () { yield corps; })() };
  };
  return { vus, transport };
}
const resoudre = async () => ["93.184.216.34"];

describe("lecture sûre : l'en-tête Accept suit le genre", () => {
  it("JSON : annonce du JSON, jamais seulement des pages web", async () => {
    const f = faux("application/json");
    const r = await lireSur("https://query1.finance.yahoo.com/v8/finance/chart/X", { genre: "json", resoudre, transport: f.transport, env: {} });
    expect(r.ok).toBe(true);
    expect(f.vus[0]).toBe(ACCEPT_PAR_GENRE.json);
    expect(f.vus[0]).toMatch(/^application\/json/);
  });

  it("page, image, flux : chacun le sien", async () => {
    for (const genre of ["html", "flux"] as const) {
      const f = faux("text/html");
      await lireSur("https://exemple.org/", { genre, resoudre, transport: f.transport, env: {} });
      expect(f.vus[0]).toBe(ACCEPT_PAR_GENRE[genre]);
    }
    expect(ACCEPT_PAR_GENRE.html).toMatch(/^text\/html/);
    expect(ACCEPT_PAR_GENRE.flux).toMatch(/rss\+xml/);
    expect(ACCEPT_PAR_GENRE.image).toMatch(/^image\//);
  });
});
