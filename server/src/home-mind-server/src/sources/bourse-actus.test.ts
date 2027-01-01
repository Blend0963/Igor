import { beforeEach, describe, expect, it } from "vitest";
import { codeBoursorama, dateDeListe, instantParis, jourParis, lireMarches, lireValeur, nouvellesMarches, nouvellesValeur, texteDe, viderCacheActus } from "./bourse-actus.js";
import { viderCacheRecherche } from "./bourse-recherche.js";
import { estAutorisee, viderAutorisations } from "./lecture.js";

const H = (c: string) => c.repeat(32);
const NOW = Date.parse("2027-01-01T12:00:00Z"); // vendredi, 13 h à Paris
const marche = (date: string, slug: string, titre: string, source = "Reuters", h = "a") => `<li class="c-list-news__line / o-flag" data-x><span class="c-list-news__date ">${date}</span><div><p class="c-list-news__title"><a href="/bourse/actualites/${slug}-${H(h)}" title="x" class="c-link" >${titre}</a></p><strong class="c-source__name c-source__name--news"><span class="u-sr-only">&nbsp;</span><span aria-hidden="true" class="c-source__bullet">•</span>${source}</strong></div></li>`;
const ligne = (j: string, h: string, slug: string, titre: string, extrait: string, c = "b") => `<li class="c-list-details-news__line" data-x><strong class="c-source__name">Zonebourse</strong><span class="c-source__time">${j}</span><span class="c-source__time">${h}</span><div class="c-list-details-news__title"><a href="/bourse/actualites/${slug}-${H(c)}" class="c-link">${titre}</a></div><p class="u-nomargin c-list-details-news__content" data-target="d"> ${extrait} ... <a href="/x">Lire la suite</a></p></li>`;
const ok = (url: string, html: string) => ({ ok: true as const, url, type: "text/html", corps: Buffer.from(html) });
const yahooVide = { lire: async (url: string) => ({ ok: true as const, url, type: "application/json", corps: Buffer.from('{"news":[],"quotes":[]}') }) };

beforeEach(() => { viderCacheActus(); viderCacheRecherche(); viderAutorisations(); });

describe("dates des pages", () => {
  it("l'heure de Paris, été comme hiver", () => {
    expect(new Date(instantParis("2027-01-01", 11, 20)!).toISOString()).toBe("2027-01-01T10:20:00.000Z");
    expect(new Date(instantParis("2026-07-14", 9, 5)!).toISOString()).toBe("2026-07-14T07:05:00.000Z");
    expect(instantParis("2026-02-30", 9, 5)).toBeUndefined();
    expect(jourParis(Date.parse("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });
  it("une heure : aujourd'hui ; un jour ou une date : sans heure inventée", () => {
    expect(dateDeListe("11:20", NOW)).toEqual({ quand: "2027-01-01T10:20:00.000Z", jour: "2027-01-01" });
    expect(dateDeListe("23:20", NOW)).toEqual({ quand: null });
    expect(dateDeListe("jeu.", NOW)).toEqual({ quand: null, jour: "2026-12-31" });
    expect(dateDeListe("ven.", NOW)).toEqual({ quand: null, jour: "2026-12-25" });
    expect(dateDeListe("07 déc. 2026", NOW)).toEqual({ quand: null, jour: "2026-12-07" });
    expect(dateDeListe("24 juil. 2026", NOW)).toEqual({ quand: null, jour: "2026-07-24" });
    expect(dateDeListe("bientôt", NOW)).toEqual({ quand: null });
  });
});

describe("lecture des pages", () => {
  it("la liste des marchés : titre, source, date, lien entier, sans double", () => {
    const l = lireMarches(`<ul>${marche("11:20", "l-europe-recule", "L&#039;Europe &amp; le p&eacute;trole")}${marche("jeu.", "autre", "Autre titre", "AFP", "c")}${marche("jeu.", "l-europe-recule", "L&#039;Europe &amp; le p&eacute;trole")}</ul>`, NOW);
    expect(l).toEqual([
      { titre: "L'Europe & le pétrole", source: "Reuters", quand: "2027-01-01T10:20:00.000Z", jour: "2027-01-01", lien: `https://www.boursorama.com/bourse/actualites/l-europe-recule-${H("a")}` },
      { titre: "Autre titre", source: "AFP", quand: null, jour: "2026-12-31", lien: `https://www.boursorama.com/bourse/actualites/autre-${H("c")}` },
    ]);
  });
  it("la page d'une valeur : l'heure et l'extrait ; un lien d'ailleurs ou une date future sont ignorés", () => {
    const l = lireValeur(ligne("31.12.2026", "07:45", "orbelune", "Orbelune signe", "Un accord.") + ligne("31.12.2030", "07:45", "futur", "Futur", "x", "d") + ligne("30.12.2026", "07:45", "x", "Y", "z").replace("/bourse/actualites/", "https://ailleurs.example/"), NOW);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ titre: "Orbelune signe", source: "Zonebourse", quand: "2026-12-31T06:45:00.000Z", extrait: "Un accord. ..." });
  });
  it("une page d'une autre forme ne donne rien ; les balises et signes cachés partent", () => {
    expect(lireMarches("<html><li>rien</li></html>", NOW)).toEqual([]);
    expect(texteDe("<b>a</b>&lt;script&gt;\u202eb&#x200b;", 50)).toBe("a script b");
  });
  it("le code d'une action selon sa place", () => {
    expect(["AIR.PA", "SAP.DE", "ASML.AS", "AAPL", "^FCHI", "GC=F", "BTC-EUR", "X.L"].map(codeBoursorama)).toEqual(["1rPAIR", "1zSAP", "1rAASML", "AAPL", undefined, undefined, undefined, undefined]);
  });
});

describe("les nouvelles", () => {
  it("l'action de Paris par sa page, gardée dix minutes, liens lisibles", async () => {
    const vus: string[] = [];
    const d = { maintenant: () => NOW, yahoo: yahooVide, lirePage: async (u: string) => { vus.push(u); return ok(u, ligne("31.12.2026", "07:45", "orbelune", "Orbelune signe", "x")); } };
    const l = await nouvellesValeur("AIR.PA", d);
    await nouvellesValeur("AIR.PA", d);
    expect(vus).toEqual(["https://www.boursorama.com/cours/actualites/1rPAIR/"]);
    expect(Array.isArray(l) && estAutorisee(l[0].lien, NOW)).toBe(true);
  });
  it("un code inconnu, renvoyé vers la page générale : pas ses titres", async () => {
    const d = { maintenant: () => NOW, yahoo: yahooVide, lirePage: async () => ok("https://www.boursorama.com/bourse/actualites/societes/", ligne("31.12.2026", "07:45", "orbelune", "Autre société", "x")) };
    expect(await nouvellesValeur("ZZZZ.PA", d)).toEqual([]);
  });
  it("le bitcoin : les titres des marchés qui en parlent", async () => {
    const d = { maintenant: () => NOW, yahoo: yahooVide, lirePage: async (u: string) => ok(u, u.includes("/devises/") ? marche("11:20", "btc", "Le bitcoin se stabilise") + marche("11:10", "eur", "L'euro recule", "AFP", "c") : "") };
    expect(await nouvellesValeur("bitcoin", d)).toMatchObject([{ titre: "Le bitcoin se stabilise" }]);
  });
  it("une panne : la dernière liste connue, sinon elle est dite", async () => {
    let t = NOW, panne = false;
    const d = { maintenant: () => t, yahoo: yahooVide, lirePage: async (u: string) => (panne ? { ok: false as const, raison: "delai" as const } : ok(u, marche("11:20", "a", "Titre"))) };
    expect(await nouvellesMarches(d)).toHaveLength(1);
    panne = true; t += 3_600_000;
    expect(await nouvellesMarches(d)).toHaveLength(1);
    t += 24 * 3_600_000;
    await expect(nouvellesMarches(d)).rejects.toThrow();
    expect(await nouvellesValeur("AIR.PA", d)).toEqual({ erreur: "actualités indisponibles" });
  });
  it("une page en panne n'est pas redemandée avant une minute", async () => {
    let t = NOW + 90 * 24 * 3_600_000, lus = 0;
    const d = { maintenant: () => t, yahoo: yahooVide, lirePage: async () => { lus++; return { ok: false as const, raison: "delai" as const }; } };
    for (let i = 0; i < 3; i++) await expect(nouvellesMarches(d)).rejects.toThrow();
    expect(lus).toBe(1);
    t += 61_000;
    await expect(nouvellesMarches(d)).rejects.toThrow();
    expect(lus).toBe(2);
  });
});
