import { beforeEach, describe, expect, it } from "vitest";
import { bourse, viderCacheBourse } from "./bourse.js";
import { fondsDe, GARDE_FONDS_MS, isinDe, lireDate, lireRecherche, REESSAI_FONDS_MS, viderCacheFonds } from "./bourse-fonds.js";
import { chercherValeurs, viderCacheRecherche } from "./bourse-recherche.js";
import { serieBourse, viderCacheSerie } from "./bourse-serie.js";
import type { Resultat } from "../site/lecture/fetch-sur.js";

// Un fonds et un code inventés (la clé de contrôle est juste) ; la forme des pages est celle lue le 24 décembre 2026.
const ISIN = "FR0000000010";
const JOUR = 86_400_000, MAINTENANT = Date.parse("2026-12-24T11:00:00Z");
const lien = (n = "0P0000TEST", prix = "1 234,56 €") => `<li><a class="search__list-link" href="/bourse/opcvm/cours/${n}/" data-x='{"a": 2}'><div><div>
  <span class="search__item-title u-height-auto">Fonds d&#039;essai A1</span></div><div><span class="u-color-neutral">OPCVM</span></div>
  <div><span class="last">${prix}</span> | <span>0,00 %</span></div></div></a></li>`;
const fiche = (isin = ISIN, date = "30/06/2026") => `<h2 class="c-faceplate__isin">${isin} - Société d'essai</h2><div class="c-faceplate__real-time">
  OPCVM dernier cours
 connu au ${date} </div><p>34M • 31/03/2026</p>`;

function pages(o: { recherche?: string; fiche?: string } = {}) {
  const appels: string[] = [], etat = { panne: false };
  const lirePage = async (url: string): Promise<Resultat> => {
    appels.push(url);
    if (etat.panne) return { ok: false, raison: "statut" };
    return { ok: true, url, type: "text/html", corps: Buffer.from(url.includes("/recherche/") ? o.recherche ?? lien() + lien() : o.fiche ?? fiche()) };
  };
  return { lirePage, appels, etat };
}
function yahoo(quotes: unknown[] = []) {
  const appels: string[] = [];
  const lire = async (url: string): Promise<Resultat> => {
    appels.push(url);
    if (!url.includes("/v1/finance/search")) return { ok: false, raison: "statut" };
    return { ok: true, url, type: "application/json", corps: Buffer.from(JSON.stringify({ quotes })) };
  };
  return { lire, appels };
}
const maintenant = () => MAINTENANT;
beforeEach(() => { viderCacheFonds(); viderCacheBourse(); viderCacheRecherche(); viderCacheSerie(); });

describe("code ISIN", () => {
  it("espaces et minuscules admis ; une clé fausse ou un nom n'en est pas un", () => {
    expect(isinDe(" fr00 0000 0010 ")).toBe(ISIN);
    expect(isinDe("US0378331005")).toBe("US0378331005");
    for (const x of ["FR0000000019", "AI.PA", "", null, "FR00000000108"]) expect(isinDe(x)).toBeUndefined();
  });
});

describe("la lecture des pages", () => {
  it("nom, valeur, devise et date", () => {
    expect(lireRecherche(lien() + lien())).toEqual({ page: "/bourse/opcvm/cours/0P0000TEST/", nom: "Fonds d'essai A1", cours: 1234.56, devise: "EUR" });
    expect(lireDate(fiche(), ISIN)).toBe(Date.UTC(2026, 5, 30));
  });
  it("deux fonds différents, un prix en %, une autre fiche ou une date impossible : rien n'est deviné", () => {
    expect(lireRecherche(lien() + lien("0P0000AUTRE"))).toBeUndefined();
    expect(lireRecherche(lien(undefined, "98,82 %"))).toBeUndefined();
    expect(lireRecherche("<p>Aucun résultat</p>")).toBeUndefined();
    expect(lireDate(fiche("FR0000000028"), ISIN)).toBeUndefined();
    expect(lireDate(fiche(ISIN, "31/02/2026"), ISIN)).toBeUndefined();
  });
  it("une lecture par jour ; en panne, la dernière valeur reste et on redemande dix minutes plus tard", async () => {
    const p = pages(); let t = MAINTENANT;
    const d = { lire: p.lirePage, maintenant: () => t };
    const f = await fondsDe(ISIN, d);
    expect(f?.cours).toBe(1234.56);
    t += GARDE_FONDS_MS - 1; await fondsDe(ISIN, d);
    expect(p.appels).toHaveLength(2);
    t += 2; p.etat.panne = true;
    expect(await fondsDe(ISIN, d)).toEqual(f);
    const n = p.appels.length;
    await fondsDe(ISIN, d); expect(p.appels).toHaveLength(n);
    t += REESSAI_FONDS_MS; await fondsDe(ISIN, d); expect(p.appels.length).toBeGreaterThan(n);
  });
});

describe("la Bourse par un code ISIN", () => {
  it("la recherche propose le fonds, avec sa valeur et sa date, même si Yahoo est muet", async () => {
    const attendu = [{ valeur: ISIN, nom: "Fonds d'essai A1", place: expect.stringMatching(/^1\s234,56 € au 30\/06\/2026$/), type: "fonds" }];
    expect(await chercherValeurs(ISIN, { lire: yahoo().lire, lirePage: pages().lirePage, maintenant })).toEqual(attendu);
    viderCacheRecherche();
    expect(await chercherValeurs(ISIN, { lire: async () => ({ ok: false, raison: "statut" }), lirePage: pages().lirePage, maintenant })).toEqual(attendu);
  });
  it("un code que Yahoo connaît reste chez Yahoo ; un nom ordinaire n'ouvre jamais Boursorama", async () => {
    const p = pages();
    const r = await chercherValeurs(ISIN, { lire: yahoo([{ symbol: "AI.PA", quoteType: "EQUITY", shortname: "Air Liquide" }]).lire, lirePage: p.lirePage, maintenant });
    expect(r).toMatchObject([{ valeur: "AI.PA" }]);
    await chercherValeurs("zzzz", { lire: yahoo().lire, lirePage: p.lirePage, maintenant });
    expect(p.appels).toHaveLength(0);
  });
  it("la série : à plat depuis la date de la valeur, jamais avant ; Yahoo demandé une seule fois", async () => {
    const y = yahoo(), d = { lire: y.lire, lirePage: pages().lirePage, maintenant };
    const jour = await serieBourse(ISIN, "jour", d);
    expect(jour).toMatchObject({ nom: "Fonds d'essai A1", symbole: ISIN, cours: 1234.56, devise: "EUR", variation_pct: 0, ouvert: false, valeur_du: "2026-06-30" });
    expect("points" in jour && jour.points.map((p) => p.t)).toEqual([MAINTENANT - JOUR, MAINTENANT]);
    const an = await serieBourse(ISIN, "an", d);
    expect("points" in an && [an.variation_pct, an.points[0].t]).toEqual([null, Date.UTC(2026, 5, 30)]);
    expect(y.appels).toHaveLength(1);
    // Les écrans redemandent la valeur par le nom affiché.
    expect(await serieBourse("Fonds d'essai A1", "mois", d)).toMatchObject({ symbole: ISIN });
  });
  it("à la voix : la valeur et sa date ; un code inconnu partout le dit", async () => {
    const r = await bourse([ISIN], { lire: yahoo().lire, lirePage: pages().lirePage, maintenant });
    expect(r).toMatchObject({ cotes: [{ cours: 1234.56, valeur_du: "2026-06-30", variation_pct: null }] });
    viderCacheFonds();
    const vide = { lire: yahoo().lire, lirePage: pages({ recherche: "" }).lirePage, maintenant };
    expect(await chercherValeurs(ISIN, vide)).toEqual([]);
    expect(await serieBourse(ISIN, "jour", vide)).toHaveProperty("erreur");
  });
});
