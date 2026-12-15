import { describe, it, expect, beforeEach } from "vitest";
import { urlRecherche, rechercher, questionActualite } from "./recherche.js";
import { estAutorisee, viderAutorisations, type Lire } from "./lecture.js";

const env = (v: string | undefined) => ({ SEARXNG_URL: v }) as NodeJS.ProcessEnv;

describe("urlRecherche : l'adresse privée de SearXNG", () => {
  it("accepte une adresse privée http ou https, sans barre finale", () => {
    expect(urlRecherche(env("http://10.0.0.5:8888"))).toBe("http://10.0.0.5:8888");
    expect(urlRecherche(env("http://192.168.1.30:8888/"))).toBe("http://192.168.1.30:8888");
    expect(urlRecherche(env("https://recherche.lan"))).toBe("https://recherche.lan");
  });
  it("refuse le public, le bouclage, les identifiants et les requêtes ; vide = non réglée", () => {
    for (const non of ["http://searx.example.org", "https://searx.example.org", "http://127.0.0.1:8888", "http://u:p@10.0.0.5", "http://10.0.0.5/?q=x", "ftp://10.0.0.5", "", "   "]) {
      expect(urlRecherche(env(non)), non).toBeUndefined();
    }
    expect(urlRecherche(env(undefined))).toBeUndefined();
  });
});

describe("questionActualite", () => {
  it("reconnaît une question d'actualité", () => {
    for (const q of ["les dernières nouvelles de Paris", "actualité du jour", "que s'est-il passé hier", "résultat du match ce soir", "news Ukraine"]) expect(questionActualite(q), q).toBe(true);
    for (const q of ["recette de la tarte tatin", "hauteur de la tour Eiffel"]) expect(questionActualite(q), q).toBe(false);
  });
});

function reponse(corps: unknown, ok = true, status = 200): Response {
  return { ok, status, headers: new Headers({ "content-type": "application/json" }), text: async () => (typeof corps === "string" ? corps : JSON.stringify(corps)) } as unknown as Response;
}
const RESULTATS = {
  results: [
    { title: "Premier résultat", url: "https://a.example/1", content: "Extrait un" },
    { title: "Deuxième", url: "https://b.example/2", content: "Extrait deux", publishedDate: "2026-12-14T10:00:00" },
    { title: "Troisième", url: "https://c.example/3", content: "Extrait trois" },
    { title: "Piège", url: "javascript:alert(1)", content: "mauvais" },
    { title: "Quatrième", url: "http://d.example/4", content: "Extrait quatre" },
    { title: "Cinquième", url: "https://e.example/5", content: "Extrait cinq" },
    { title: "Sixième", url: "https://f.example/6", content: "trop" },
  ],
};

describe("rechercher", () => {
  beforeEach(() => viderAutorisations());
  const lireArticleDouble: Lire = async (u) => ({ ok: true, url: u, type: "text/html", corps: Buffer.from(`<article><h1>Titre ${u}</h1><p>${"Texte de l'article. ".repeat(10)}</p></article>`) });

  it("non réglée : une erreur claire, aucun appel", async () => {
    let appels = 0;
    const r = await rechercher("tarte", { env: env(undefined), fetcher: async () => { appels++; return reponse({}); } });
    expect(r).toEqual({ ok: false, erreur: "non_reglee" });
    expect(appels).toBe(0);
  });

  it("interroge SearXNG en JSON, en français ; 5 résultats ; lit les deux premiers", async () => {
    let url = "";
    let init: RequestInit | undefined;
    const r = await rechercher("tarte tatin", {
      env: env("http://10.0.0.5:8888"),
      fetcher: async (u, i) => { url = String(u); init = i; return reponse(RESULTATS); },
      lire: lireArticleDouble,
    });
    expect(url).toBe("http://10.0.0.5:8888/search?q=tarte+tatin&format=json&language=fr-FR");
    expect(init?.redirect).toBe("error");
    if (!r.ok) throw new Error("résultats attendus");
    expect(r.resultats.map((x) => x.titre)).toEqual(["Premier résultat", "Deuxième", "Troisième", "Quatrième", "Cinquième"]);
    expect(r.resultats[0].texte).toContain("Texte de l'article");
    expect(r.resultats[1].texte).toContain("Texte de l'article");
    expect(r.resultats[2].texte).toBeUndefined();
    expect(r.resultats[3].url).toBe("http://d.example/4");
    expect(r.resultats[1].date).toBe("2026-12-14T10:00:00");
    // Seules les adresses https rendues sont permises à lire_article.
    expect(estAutorisee("https://c.example/3")).toBe(true);
    expect(estAutorisee("https://f.example/6")).toBe(false);
    expect(JSON.stringify(r)).toMatch(/untrusted/i);
  });

  it("une question d'actualité ajoute categories=news", async () => {
    let url = "";
    await rechercher("dernières nouvelles du match hier", { env: env("http://10.0.0.5:8888"), fetcher: async (u) => { url = String(u); return reponse({ results: [] }); }, lire: lireArticleDouble });
    expect(url).toContain("categories=news");
  });

  it("une page illisible garde l'extrait, sans texte", async () => {
    const r = await rechercher("x", {
      env: env("http://10.0.0.5:8888"), fetcher: async () => reponse(RESULTATS),
      lire: async () => ({ ok: false, raison: "privee" }),
    });
    if (!r.ok) throw new Error("résultats attendus");
    expect(r.resultats[0]).toMatchObject({ extrait: "Extrait un" });
    expect(r.resultats[0].texte).toBeUndefined();
  });

  it("aucun résultat, statut d'erreur, JSON cassé, délai : indisponible, jamais d'exception", async () => {
    const e = env("http://10.0.0.5:8888");
    expect(await rechercher("x", { env: e, fetcher: async () => reponse({ results: [] }) })).toEqual({ ok: false, erreur: "vide" });
    expect(await rechercher("x", { env: e, fetcher: async () => reponse("pas du json") })).toEqual({ ok: false, erreur: "indisponible" });
    expect(await rechercher("x", { env: e, fetcher: async () => reponse({}, false, 403) })).toEqual({ ok: false, erreur: "indisponible" });
    expect(await rechercher("x", { env: e, fetcher: async () => { throw new Error("ECONNREFUSED"); } })).toEqual({ ok: false, erreur: "indisponible" });
  });

  it("une réponse énorme est refusée", async () => {
    const e = env("http://10.0.0.5:8888");
    const enorme = reponse("x".repeat(1_500_000));
    expect(await rechercher("x", { env: e, fetcher: async () => enorme })).toEqual({ ok: false, erreur: "indisponible" });
  });

  it("borne les textes (titre 200, extrait 500, article 4000) et nettoie les balises", async () => {
    const r = await rechercher("x", {
      env: env("http://10.0.0.5:8888"),
      fetcher: async () => reponse({ results: [{ title: "<b>" + "T".repeat(400) + "</b>", url: "https://a.example/1", content: "E".repeat(900) }] }),
      lire: async (u) => ({ ok: true, url: u, type: "text/html", corps: Buffer.from("<article><p>" + "mot ".repeat(3000) + "</p></article>") }),
    });
    if (!r.ok) throw new Error("résultats attendus");
    expect(r.resultats[0].titre).toHaveLength(200);
    expect(r.resultats[0].titre).not.toContain("<");
    expect(r.resultats[0].extrait).toHaveLength(500);
    expect(r.resultats[0].texte!.length).toBeLessThanOrEqual(4000);
  });

  it("une requête vide est refusée", async () => {
    expect(await rechercher("   ", { env: env("http://10.0.0.5:8888"), fetcher: async () => reponse(RESULTATS) })).toEqual({ ok: false, erreur: "vide" });
  });
});
