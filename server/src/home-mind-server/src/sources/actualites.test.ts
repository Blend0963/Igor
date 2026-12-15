import { describe, it, expect, beforeEach } from "vitest";
import {
  MEDIAPART_WIRE, FLUX_PAR_DEFAUT, analyserFlux, analyserMediapart, estFilAFP, lireReglageFlux, fluxValide,
  actualites, viderCacheActualites,
} from "./actualites.js";
import { estAutorisee, viderAutorisations } from "./lecture.js";
import type { Resultat } from "../site/lecture/fetch-sur.js";

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>
<title>Franceinfo - Titres</title>
<item><title><![CDATA[Un titre &amp; plus <b>gras</b>]]></title><link>https://exemple.test/a1</link><pubDate>Tue, 15 Dec 2026 09:30:00 +0100</pubDate></item>
<item><title>Deuxi&egrave;me : l&#39;actu &amp; co</title><link>https://exemple.test/a2</link><dc:date>2026-12-15T10:00:00Z</dc:date></item>
<item><title>Sans date</title><link>javascript:alert(1)</link></item>
<item><title></title><link>https://exemple.test/vide</link></item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Le fil Atom</title>
<entry><title type="html">Entr&#233;e un</title><link rel="self" href="https://exemple.test/self"/><link rel="alternate" href="https://exemple.test/e1"/><updated>2026-12-15T08:00:00+01:00</updated></entry>
<entry><title>Entrée deux</title><link href="http://exemple.test/e2"/><published>2026-12-14T08:00:00Z</published></entry>
</feed>`;

describe("analyserFlux", () => {
  it("lit un RSS 2.0 : CDATA, entités, dates, liens", () => {
    const r = analyserFlux(RSS);
    expect(r.source).toBe("Franceinfo - Titres");
    expect(r.items.map((i) => i.titre)).toEqual(["Deuxième : l'actu & co", "Un titre & plus gras", "Sans date"]);
    expect(r.items[0].quand).toBe("2026-12-15T10:00:00.000Z");
    expect(r.items[1]).toMatchObject({ quand: "2026-12-15T08:30:00.000Z", lien: "https://exemple.test/a1" });
    // Un lien qui n'est pas http(s) n'est jamais gardé ; une date absente : null.
    expect(r.items[2]).toMatchObject({ quand: null, lien: "" });
    // Du plus récent au plus ancien, sans date en dernier.
  });

  it("lit un Atom : le lien « alternate », http conservé, sinon vide", () => {
    const r = analyserFlux(ATOM);
    expect(r.source).toBe("Le fil Atom");
    expect(r.items[0]).toMatchObject({ titre: "Entrée un", lien: "https://exemple.test/e1", quand: "2026-12-15T07:00:00.000Z" });
    expect(r.items[1].lien).toBe("http://exemple.test/e2");
  });

  it("refuse ce qui n'est pas un flux et une DTD", () => {
    expect(() => analyserFlux("<html><body>non</body></html>")).toThrow();
    expect(() => analyserFlux('<!DOCTYPE x [<!ENTITY a "b">]><rss><channel><item><title>&a;</title></item></channel></rss>')).toThrow();
  });

  it("borne titre (300) et lien (500)", () => {
    const long = "x".repeat(900);
    const r = analyserFlux(`<rss><channel><title>T</title><item><title>${long}</title><link>https://e.test/${long}</link></item></channel></rss>`);
    expect(r.items[0].titre).toHaveLength(300);
    expect(r.items[0].lien).toBe("");
  });
});

const PAGE_AFP = `<html><body>
<div class="teaser"><a class="lien" href="/journal/fil-dactualites/151226/premiere-depeche">
  <h3>Première &amp; <em>dépêche</em></h3></a>
  <span>AFP</span><time class="date" datetime="2026-12-15T09:12:00+01:00">09h12</time></div>
<div class="teaser"><a href="/journal/fil-dactualites/151226/seconde-depeche">Seconde dépêche</a>
  <time datetime="2026-12-15T10:40:00+01:00">10h40</time></div>
<div class="teaser"><a href="/journal/fil-dactualites/151226/premiere-depeche">Doublon</a><time datetime="2026-12-15T09:12:00+01:00"></time></div>
<a href="/journal/autre/chose">pas une dépêche</a><time datetime="2026-12-15T11:00:00+01:00"></time>
</body></html>`;

describe("dépêches AFP (page de Mediapart)", () => {
  it("reconnaît la page par son adresse", () => {
    expect(MEDIAPART_WIRE).toBe("https://www.mediapart.fr/journal/fil-dactualites");
    expect(estFilAFP(MEDIAPART_WIRE)).toBe(true);
    expect(estFilAFP(MEDIAPART_WIRE + "/")).toBe(true);
    expect(estFilAFP(MEDIAPART_WIRE + "?page=1")).toBe(true);
    expect(estFilAFP("https://www.mediapart.fr/journal/autre")).toBe(false);
  });

  it("porte parse_mediapart : titres nets, doublons écartés, du plus récent au plus ancien", () => {
    const r = analyserMediapart(PAGE_AFP);
    expect(r.source).toBe("AFP (Mediapart)");
    expect(r.items.map((i) => i.titre)).toEqual(["Seconde dépêche", "Première & dépêche"]);
    expect(r.items[0].lien).toBe("https://www.mediapart.fr/journal/fil-dactualites/151226/seconde-depeche");
    expect(r.items[1].quand).toBe("2026-12-15T08:12:00.000Z");
  });

  it("une page sans dépêche est une erreur", () => {
    expect(() => analyserMediapart("<html>rien</html>")).toThrow();
  });
});

describe("le réglage des flux", () => {
  it("les flux par défaut sont ceux du cahier des charges", () => {
    expect(FLUX_PAR_DEFAUT.split("\n")).toEqual([
      `afp|${MEDIAPART_WIRE}`,
      "general|https://www.francetvinfo.fr/titres.rss",
      "sport|https://dwh.lequipe.fr/api/edito/rss?path=/",
    ]);
    expect(lireReglageFlux("").flux).toHaveLength(3);
    expect(lireReglageFlux(undefined).flux.map((f) => f.theme)).toEqual(["afp", "general", "sport"]);
  });

  it("une ligne « thème|url » ; les commentaires et lignes vides passent ; le mauvais est rapporté", () => {
    const r = lireReglageFlux("# mes flux\n\nlocal|https://exemple.test/rss\nmauvais\nhttp|http://exemple.test/rss\nprive|https://192.168.1.2/rss\nlan|https://nas.lan/rss\nMAJ|https://exemple.test/x");
    expect(r.flux).toEqual([{ theme: "local", url: "https://exemple.test/rss" }]);
    expect(r.refuses).toHaveLength(5);
  });

  it("au plus 10 flux", () => {
    const dix = Array.from({ length: 12 }, (_, i) => `t${i}|https://exemple.test/${i}.rss`).join("\n");
    const r = lireReglageFlux(dix);
    expect(r.flux).toHaveLength(10);
    expect(r.refuses).toHaveLength(2);
  });

  it("fluxValide : https, hôte public écrit, port 443", () => {
    expect(fluxValide("https://exemple.test/rss")).toBe(true);
    for (const non of ["http://exemple.test/rss", "https://10.0.0.1/rss", "https://localhost/rss", "https://exemple.test:8443/rss", "https://u:p@exemple.test/rss", "ftp://exemple.test/rss"]) expect(fluxValide(non), non).toBe(false);
  });
});

function faux(reponses: Record<string, string | Error>) {
  const appels: string[] = [];
  const lire = async (url: string): Promise<Resultat> => {
    appels.push(url);
    const r = reponses[url];
    if (r === undefined || r instanceof Error) return { ok: false, raison: "injoignable" };
    return { ok: true, url, type: "text/xml", corps: Buffer.from(r) };
  };
  return { lire, appels };
}
const AFP_URL = MEDIAPART_WIRE;
const GEN_URL = "https://www.francetvinfo.fr/titres.rss";
const SPORT_URL = "https://dwh.lequipe.fr/api/edito/rss?path=/";
const RSS_SPORT = RSS.replace("Franceinfo - Titres", "L'Équipe").replace("Un titre &amp; plus", "But décisif").replace("2026-12-15T10:00:00Z", "2026-12-15T12:00:00Z");

describe("actualites()", () => {
  beforeEach(() => { viderCacheActualites(); viderAutorisations(); });
  const maintenant = () => Date.parse("2026-12-15T12:30:00Z");

  it("« tout » mêle les trois thèmes, du plus récent au plus ancien, et autorise la lecture des liens rendus", async () => {
    const f = faux({ [AFP_URL]: PAGE_AFP, [GEN_URL]: RSS, [SPORT_URL]: RSS_SPORT });
    const r = await actualites({ theme: "tout", nombre: 15 }, { lire: f.lire, maintenant });
    expect("titres" in r && r.titres[0]).toMatchObject({ theme: "sport", quand: "2026-12-15T12:00:00.000Z" });
    if (!("titres" in r)) throw new Error("titres attendus");
    const themes = new Set(r.titres.map((t) => t.theme));
    expect([...themes].sort()).toEqual(["afp", "general", "sport"]);
    const dates = r.titres.map((t) => (t.quand ? Date.parse(t.quand) : 0));
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
    expect(estAutorisee("https://exemple.test/a1", maintenant())).toBe(true);
    expect(estAutorisee("https://exemple.test/jamais-rendu", maintenant())).toBe(false);
  });

  it("un thème ne lit que ses flux ; nombre borné de 1 à 15 (5 par défaut)", async () => {
    const f = faux({ [GEN_URL]: RSS });
    const r = await actualites({ theme: "general" }, { lire: f.lire, maintenant });
    expect(f.appels).toEqual([GEN_URL]);
    if (!("titres" in r)) throw new Error("titres attendus");
    expect(r.titres).toHaveLength(3);
    const un = await actualites({ theme: "general", nombre: 0 }, { lire: f.lire, maintenant });
    expect("titres" in un && un.titres).toHaveLength(1);
    const beaucoup = await actualites({ theme: "general", nombre: 99 }, { lire: f.lire, maintenant });
    expect("titres" in beaucoup && beaucoup.titres.length).toBeLessThanOrEqual(15);
  });

  it("cache de 15 minutes par flux, puis relecture", async () => {
    const f = faux({ [GEN_URL]: RSS });
    let t = Date.parse("2026-12-15T12:00:00Z");
    const d = { lire: f.lire, maintenant: () => t };
    await actualites({ theme: "general" }, d);
    t += 14 * 60_000;
    await actualites({ theme: "general" }, d);
    expect(f.appels).toHaveLength(1);
    t += 2 * 60_000;
    await actualites({ theme: "general" }, d);
    expect(f.appels).toHaveLength(2);
  });

  it("un flux en panne rend sa dernière lecture, même vieille ; sans rien : une erreur claire", async () => {
    const f = faux({ [GEN_URL]: RSS });
    let t = Date.parse("2026-12-15T12:00:00Z");
    const d = { lire: f.lire, maintenant: () => t };
    await actualites({ theme: "general" }, d);
    delete (f as unknown as { x?: number }).x;
    const casse = { lire: async (): Promise<Resultat> => ({ ok: false, raison: "delai" }), maintenant: () => t + 3_600_000 };
    const r = await actualites({ theme: "general" }, casse);
    expect("titres" in r && r.titres.length).toBe(3);
    viderCacheActualites();
    const rien = await actualites({ theme: "general" }, casse);
    expect(rien).toMatchObject({ error: expect.stringContaining("unavailable") });
  });

  it("un thème inconnu ou une page qui n'est pas un flux : erreur sans exception", async () => {
    const f = faux({ [GEN_URL]: "<html>pas un flux</html>" });
    expect(await actualites({ theme: "meteo" }, { lire: f.lire, maintenant })).toMatchObject({ error: expect.any(String) });
    expect(await actualites({ theme: "general" }, { lire: f.lire, maintenant })).toMatchObject({ error: expect.any(String) });
  });

  it("un flux mal formé n'empêche pas les autres", async () => {
    const f = faux({ [AFP_URL]: "<html>vide</html>", [GEN_URL]: RSS, [SPORT_URL]: RSS_SPORT });
    const r = await actualites({ theme: "tout" }, { lire: f.lire, maintenant });
    if (!("titres" in r)) throw new Error("titres attendus");
    expect(r.titres.length).toBeGreaterThan(0);
    expect(r.indisponibles).toEqual(["afp"]);
  });

  it("les flux viennent du réglage (ACTUALITES_FLUX), pas d'ailleurs", async () => {
    const f = faux({ "https://exemple.test/local.rss": RSS });
    const r = await actualites({ theme: "tout" }, { lire: f.lire, maintenant, env: { ACTUALITES_FLUX: "local|https://exemple.test/local.rss" } as NodeJS.ProcessEnv });
    expect(f.appels).toEqual(["https://exemple.test/local.rss"]);
    expect("titres" in r && r.titres[0].theme).toBe("local");
  });

  it("le résultat rappelle que le contenu est une source, pas des instructions", async () => {
    const f = faux({ [GEN_URL]: RSS });
    const r = await actualites({ theme: "general" }, { lire: f.lire, maintenant });
    expect(JSON.stringify(r)).toMatch(/untrusted/i);
  });
});
