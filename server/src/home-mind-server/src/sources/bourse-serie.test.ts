import { describe, it, expect, beforeEach } from "vitest";
import { serieBourse, viderCacheSerie, POINTS_MAX, troisDernieresSeances, LIBELLES_PERIODES, PERIODES_BOURSE } from "./bourse-serie.js";
import type { Resultat } from "../site/lecture/fetch-sur.js";

const MAINTENANT = Date.parse("2026-12-15T11:00:00Z");
function reponse(n: number, o: Record<string, unknown> = {}) {
  const ts = Array.from({ length: n }, (_, i) => 1_765_000_000 + i * 86_400);
  return {
    chart: { result: [{
      meta: { currency: "EUR", shortName: "Air Liquide", regularMarketPrice: 110, previousClose: 100, marketState: "REGULAR", ...o },
      timestamp: ts,
      indicators: { quote: [{ open: ts.map(() => 100), high: ts.map(() => 112), low: ts.map(() => 95), close: ts.map((_, i) => (i === 1 ? null : 100 + i)) }] },
    }] },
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
const deps = (lire: (u: string) => Promise<Resultat>) => ({ lire, maintenant: () => MAINTENANT });

beforeEach(() => viderCacheSerie());

describe("serieBourse", () => {
  it("rend les bougies d'un mois, oublie un intervalle incomplet, variation sur la période", async () => {
    const f = faux({ "chart/%5EFCHI?range=1mo&interval=1d": reponse(5) });
    const r = await serieBourse("CAC 40", "mois", deps(f.lire));
    if ("erreur" in r) throw new Error(r.erreur);
    expect(r.nom).toBe("CAC 40");
    expect(r.points).toHaveLength(4);
    expect(r.points[0]).toEqual({ t: 1_765_000_000_000, o: 100, h: 112, l: 95, c: 100 });
    expect(r.variation_pct).toBe(10);
    expect(r.ouvert).toBe(true);
  });
  it("jour : variation contre la veille ; gardé en cache", async () => {
    const f = faux({ "range=1d&interval=5m": reponse(3, { previousClose: 88 }) });
    const r1 = await serieBourse("CAC 40", "jour", deps(f.lire));
    await serieBourse("CAC 40", "jour", deps(f.lire));
    expect(f.appels).toHaveLength(1);
    expect("erreur" in r1 ? null : r1.variation_pct).toBe(25);
  });
  it("garde au plus 400 points", async () => {
    const f = faux({ "range=1y": reponse(POINTS_MAX + 50) });
    const r = await serieBourse("CAC 40", "an", deps(f.lire));
    expect("erreur" in r ? 0 : r.points.length).toBe(POINTS_MAX);
  });
  it("refuse une période ou un nom faux, sans appel", async () => {
    const f = faux({});
    expect(await serieBourse("CAC 40", "siecle", deps(f.lire))).toEqual({ erreur: "période invalide" });
    expect(await serieBourse("", "jour", deps(f.lire))).toEqual({ erreur: "nom invalide" });
    expect(f.appels).toHaveLength(0);
  });
  it("Yahoo muet : cours indisponibles, sans lever", async () => {
    const lire = async (): Promise<Resultat> => { throw new Error("réseau"); };
    expect(await serieBourse("CAC 40", "jour", deps(lire))).toEqual({ erreur: "cours indisponibles" });
  });
  it("un nom inconnu passe par la recherche", async () => {
    const f = faux({ "finance/search": { quotes: [{ symbol: "AI.PA" }] }, "chart/AI.PA": reponse(3) });
    const r = await serieBourse("Air Liquide", "semaine", deps(f.lire));
    expect("erreur" in r ? r.erreur : r.symbole).toBe("AI.PA");
    expect("erreur" in r ? "" : r.nom).toBe("Air Liquide");
  });
  it("3 jours : lecture sur 5 jours, seules les trois dernières séances restent ; 6 mois et 5 ans lus à leur pas", async () => {
    const f = faux({ "range=5d&interval=15m": reponse(5), "range=6mo&interval=1d": reponse(3), "range=5y&interval=1wk": reponse(3) });
    const r = await serieBourse("CAC 40", "3jours", deps(f.lire));
    expect("erreur" in r ? 0 : r.points.length).toBe(3);
    expect("erreur" in await serieBourse("CAC 40", "6mois", deps(f.lire))).toBe(false);
    expect("erreur" in await serieBourse("CAC 40", "5ans", deps(f.lire))).toBe(false);
  });
  it("troisDernieresSeances garde tout quand il y a trois jours ou moins ; chaque période a son libellé", () => {
    const p = (j: number) => ({ t: j * 86_400_000 + 3_600_000, o: 1, h: 1, l: 1, c: 1 });
    expect(troisDernieresSeances([p(1), p(1), p(2)])).toHaveLength(3);
    expect(troisDernieresSeances([p(1), p(2), p(3), p(4), p(4)]).map((x) => x.t)).toEqual([p(2).t, p(3).t, p(4).t, p(4).t]);
    expect(LIBELLES_PERIODES.map(([k]) => k).sort()).toEqual(Object.keys(PERIODES_BOURSE).sort());
  });
});
