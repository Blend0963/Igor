import { describe, it, expect, beforeEach } from "vitest";
import { autoriser, estAutorisee, viderAutorisations, lireArticle } from "./lecture.js";
import type { Resultat } from "../site/lecture/fetch-sur.js";

const PAGE = `<html><head><title>Mon article</title><style>.x{color:red}</style><script>alert("secret")</script></head>
<body><nav>Menu Accueil Contact</nav><article><h1>Grand titre</h1><p>Premier paragraphe &amp; suite.</p><script>evil()</script><p>Second paragraphe.</p></article><footer>Pied</footer></body></html>`;
const reponse = (html: string): ((u: string) => Promise<Resultat>) => async (u) => ({ ok: true, url: u, type: "text/html", corps: Buffer.from(html) });

describe("lire_article : seulement ce qu'une source a rendu", () => {
  beforeEach(() => viderAutorisations());

  it("refuse une adresse qu'aucune source n'a rendue, sans rien lire", async () => {
    let lu = 0;
    const r = await lireArticle("https://exemple.test/a", { lire: async (u) => { lu++; return reponse(PAGE)(u); } });
    expect(r).toMatchObject({ ok: false });
    expect(lu).toBe(0);
  });

  it("lit une adresse autorisée : texte seul, sans script ni style ni menu", async () => {
    autoriser("https://exemple.test/a#haut");
    expect(estAutorisee("https://exemple.test/a")).toBe(true);
    const r = await lireArticle("https://exemple.test/a", { lire: reponse(PAGE) });
    if (!r.ok) throw new Error("lecture attendue");
    expect(r.titre).toBe("Mon article");
    expect(r.texte).toContain("Grand titre");
    expect(r.texte).toContain("Premier paragraphe & suite.");
    expect(r.texte).not.toMatch(/alert|evil|Menu|color:red|Pied/);
    expect(r.texte).not.toContain("<");
  });

  it("6 000 caractères au plus, et le dit", async () => {
    autoriser("https://exemple.test/long");
    const html = "<article>" + Array.from({ length: 400 }, (_, i) => `<p>Paragraphe numéro ${i} avec un texte assez long pour remplir.</p>`).join("") + "</article>";
    const r = await lireArticle("https://exemple.test/long", { lire: reponse(html) });
    if (!r.ok) throw new Error("lecture attendue");
    expect(r.texte.length).toBeLessThanOrEqual(6000);
    expect(r.tronque).toBe(true);
  });

  it("une panne de lecture est une erreur, pas une exception", async () => {
    autoriser("https://exemple.test/a");
    expect(await lireArticle("https://exemple.test/a", { lire: async () => ({ ok: false, raison: "privee" }) })).toMatchObject({ ok: false });
  });

  it("une adresse mal formée ou non https n'est jamais autorisée", () => {
    autoriser("javascript:alert(1)");
    autoriser("http://exemple.test/a");
    autoriser("pas une adresse");
    expect(estAutorisee("http://exemple.test/a")).toBe(false);
    expect(estAutorisee("javascript:alert(1)")).toBe(false);
  });

  it("une page vide n'est pas rendue comme un article", async () => {
    autoriser("https://exemple.test/vide");
    expect(await lireArticle("https://exemple.test/vide", { lire: reponse("<html><body></body></html>") })).toMatchObject({ ok: false });
  });
});
