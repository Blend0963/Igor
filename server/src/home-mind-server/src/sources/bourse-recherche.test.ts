import { describe, it, expect, beforeEach } from "vitest";
import { chercherValeurs, actusValeur, favorisValides, viderCacheRecherche, PLUS_SUIVIS } from "./bourse-recherche.js";
import { symboleDe } from "./bourse.js";
import type { Resultat } from "../site/lecture/fetch-sur.js";

function faux(corps: unknown) {
  const appels: string[] = [];
  const lire = async (url: string): Promise<Resultat> => {
    appels.push(url);
    return { ok: true, url, type: "application/json", corps: Buffer.from(JSON.stringify(corps)) };
  };
  return { lire, appels };
}
beforeEach(() => viderCacheRecherche());

describe("recherche de valeurs", () => {
  it("la table d'Igor d'abord (sans accents ni majuscules), puis Yahoo ; types en français ; doublons et symboles faux oubliés", async () => {
    const f = faux({ quotes: [
      { symbol: "^FCHI", quoteType: "INDEX", shortname: "CAC 40" },
      { symbol: "AI.PA", quoteType: "EQUITY", shortname: "Air Liquide", exchDisp: "Paris" },
      { symbol: "bad symbol!", quoteType: "EQUITY", shortname: "x" },
      { symbol: "OPT1", quoteType: "OPTION", shortname: "option" },
    ] });
    const r = await chercherValeurs("cac", { lire: f.lire });
    expect(r).toEqual([
      { valeur: "CAC 40", nom: "CAC 40", place: "", type: "indice" },
      { valeur: "AI.PA", nom: "Air Liquide", place: "Paris", type: "action" },
    ]);
    await chercherValeurs("CAC", { lire: f.lire });
    expect(f.appels).toHaveLength(1);
  });
  it("Yahoo muet : la table seule, sinon une erreur ; recherche vide ou trop longue refusée sans appel", async () => {
    const lire = async (): Promise<Resultat> => ({ ok: false, raison: "statut" });
    expect(await chercherValeurs("or", { lire })).toEqual([{ valeur: "or", nom: "or", place: "", type: "matière première" }]);
    expect(await chercherValeurs("zzzz", { lire })).toEqual({ erreur: "recherche indisponible" });
    expect(await chercherValeurs("", { lire })).toEqual({ erreur: "recherche invalide" });
    expect(await chercherValeurs("x".repeat(41), { lire })).toEqual({ erreur: "recherche invalide" });
  });
  it("les plus suivis sont tous connus de la table, MSCI World compris", () => {
    for (const n of PLUS_SUIVIS) expect(symboleDe(n)?.nom).toBe(n);
    expect(symboleDe("world")?.symbole).toBe("URTH");
  });
});

describe("actualités d'une valeur", () => {
  it("cherchées par le symbole, liens https seulement, 6 au plus", async () => {
    const news = Array.from({ length: 9 }, (_, i) => ({ title: `Titre ${i}`, publisher: "Agence", link: i === 0 ? "http://x.fr/a" : `https://x.fr/${i}`, providerPublishTime: 1_765_000_000 }));
    const f = faux({ news });
    const r = await actusValeur("CAC 40", { lire: f.lire });
    expect(f.appels[0]).toContain("q=%5EFCHI");
    expect(Array.isArray(r) ? r.length : 0).toBe(6);
    expect(Array.isArray(r) ? r[0] : null).toEqual({ titre: "Titre 1", source: "Agence", quand: new Date(1_765_000_000_000).toISOString(), lien: "https://x.fr/1" });
  });
});

describe("favoris", () => {
  it("8 au plus, sans doublon à la normalisation près, textes propres", () => {
    expect(favorisValides(["CAC 40", "cac 40", " AI.PA "])).toEqual(["CAC 40", "AI.PA"]);
    expect(favorisValides([])).toEqual([]);
    expect(favorisValides(Array.from({ length: 9 }, (_, i) => `V${i}`))).toBeUndefined();
    expect(favorisValides(["a,b"])).toBeUndefined();
    expect(favorisValides(["<script>"])).toBeUndefined();
    expect(favorisValides([3])).toBeUndefined();
    expect(favorisValides("CAC 40")).toBeUndefined();
  });
});
