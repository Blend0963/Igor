import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adressePrivee, adresseAcceptable, lireSur, type Transport } from "./fetch-sur.js";
import { extraire, decoder } from "./extraire.js";
import { RelaisImages } from "./images.js";
import { lireResultats, chercherSurLeWeb } from "./recherche.js";
import { pagesAdmin, PagesMur } from "./pages.js";

vi.mock("../../llm/depenses.js", () => ({ noterDepense: vi.fn(), jetonsDe: () => ({}) }));

const reponse = (status: number, entetes: Record<string, string>, corps = ""): Awaited<ReturnType<Transport>> => ({
  status,
  headers: { get: (n: string) => entetes[n.toLowerCase()] ?? null },
  body: (async function* () { if (corps) yield new TextEncoder().encode(corps); })(),
});
const publique = async () => ["203.0.113.10"];

describe("le relais sûr", () => {
  it("reconnaît les adresses privées, de bouclage et lien-local", () => {
    for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.1.1", "192.168.1.2", "172.16.5.5", ["100", "64", "0", "1"].join("."), "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:10.0.0.1"]) expect(adressePrivee(ip)).toBe(true);
    for (const ip of ["203.0.113.10", "2606:4700::1111"]) expect(adressePrivee(ip)).toBe(false);
  });

  it("refuse http, un port, des identifiants et les noms locaux", () => {
    for (const u of ["http://exemple.fr", "https://exemple.fr:8443/", "https://a:b@exemple.fr/", "https://routeur.lan/", "https://localhost/", "https://box/", "https://10.0.0.1/", "javascript:alert(1)"]) expect(adresseAcceptable(u)).toBeUndefined();
    expect(adresseAcceptable("https://exemple.fr/page#x")?.toString()).toBe("https://exemple.fr/page");
  });

  it("refuse un nom qui se résout vers une adresse privée", async () => {
    const transport = vi.fn();
    expect(await lireSur("https://piege.exemple.fr/", { genre: "html", resoudre: async () => ["203.0.113.10", "192.168.1.1"], transport })).toEqual({ ok: false, raison: "privee" });
    expect(transport).not.toHaveBeenCalled();
  });

  it("revérifie chaque redirection et s'arrête à 3", async () => {
    const versPrive: Transport = async () => reponse(302, { location: "https://10.0.0.1/admin" });
    expect(await lireSur("https://exemple.fr/", { genre: "html", resoudre: publique, transport: versPrive })).toEqual({ ok: false, raison: "adresse" });
    const boucle: Transport = async (u) => reponse(302, { location: `${u.toString()}x` });
    expect(await lireSur("https://exemple.fr/", { genre: "html", resoudre: publique, transport: boucle })).toEqual({ ok: false, raison: "redirections" });
  });

  it("n'accepte que le HTML, jusqu'à 2 Mo", async () => {
    const pdf: Transport = async () => reponse(200, { "content-type": "application/pdf" }, "x");
    expect(await lireSur("https://exemple.fr/", { genre: "html", resoudre: publique, transport: pdf })).toEqual({ ok: false, raison: "type" });
    const gros: Transport = async () => reponse(200, { "content-type": "text/html", "content-length": String(3 * 1024 * 1024) }, "x");
    expect(await lireSur("https://exemple.fr/", { genre: "html", resoudre: publique, transport: gros })).toEqual({ ok: false, raison: "taille" });
    const bon: Transport = async () => reponse(200, { "content-type": "text/html; charset=utf-8" }, "<p>ok</p>");
    const r = await lireSur("https://exemple.fr/", { genre: "html", resoudre: publique, transport: bon });
    expect(r.ok && r.corps.toString()).toBe("<p>ok</p>");
  });

  it("abandonne après le délai", async () => {
    const lent: Transport = (_u, _a, signal) => new Promise((_r, rej) => signal.addEventListener("abort", () => rej(new Error("abort"))));
    expect(await lireSur("https://exemple.fr/", { genre: "html", resoudre: publique, transport: lent, delaiMs: 20 })).toEqual({ ok: false, raison: "delai" });
  });
});

describe("le mode lecture", () => {
  const html = `<html lang="fr"><head><title>Le titre &amp; la suite</title><script>alert(1)</script></head><body>
    <nav>menu</nav><article><h1>Grand titre</h1><p>Un <a href="/autre">lien</a> et <a href="javascript:x">piège</a>.</p>
    <img src="https://img.exemple.fr/a.jpg" alt="photo"><ul><li>point</li></ul><form><input></form></article><footer>pied</footer></body></html>`;

  it("garde le texte, les liens https absolus et les images, sans script ni menu", () => {
    const p = extraire(html, "https://exemple.fr/page");
    expect(p.titre).toBe("Le titre & la suite");
    expect(p.langue).toBe("fr");
    expect(p.texte).not.toMatch(/alert|menu|pied/);
    const liens = JSON.stringify(p.blocs);
    expect(liens).toContain("https://exemple.fr/autre");
    expect(liens).not.toContain("javascript");
    expect(p.blocs.some((b) => b.g === "image")).toBe(true);
  });

  it("décode les entités", () => {
    expect(decoder("&lt;b&gt; &#233;t&#xE9;")).toBe("<b> été");
  });
});

describe("les images par identifiant", () => {
  it("ne rend jamais d'adresse : un identifiant, puis l'image de Home Assistant", async () => {
    const relais = new RelaisImages({ picture: async () => ({ type: "image/png", body: Buffer.from("png") }) });
    expect(relais.garder("http://exemple.fr/a.png")).toBeUndefined();
    expect(relais.garder("/api/../secret")).toBeUndefined();
    const id = relais.garder("/api/media_player_proxy/media_player.salon")!;
    expect(id).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect((await relais.servir(id))?.type).toBe("image/png");
    expect(await relais.servir("inconnuinconnu00")).toBeUndefined();
  });
});

describe("la recherche sur le web", () => {
  it("lit les références et les liens, https seulement", () => {
    const r = lireResultats([{ content: [{ type: "tool_reference", url: "https://www.youtube.com/watch?v=1", title: "Vidéo" }, { type: "text", text: "Voir [Le site](https://exemple.fr/a) et [local](https://10.0.0.1/)" }] }]);
    expect(r.resultats).toEqual([
      { titre: "Vidéo", url: "https://www.youtube.com/watch?v=1", site: "youtube.com", video: true },
      { titre: "Le site", url: "https://exemple.fr/a", site: "exemple.fr", video: false },
    ]);
  });

  it("sans clé : non réglée, sans appel", async () => {
    const f = vi.fn();
    expect(await chercherSurLeWeb("x", { cle: "", fetcher: f as never })).toEqual({ ok: false, erreur: "non_reglee" });
  });

  it("une panne de Mistral : indisponible", async () => {
    const f = vi.fn(async () => new Response("non", { status: 500 }));
    expect(await chercherSurLeWeb("x", { cle: "k", fetcher: f as never })).toEqual({ ok: false, erreur: "indisponible" });
  });
});

describe("les pages du mur", () => {
  it("lit les pages d'administration réglées (https seulement)", () => {
    const p = pagesAdmin({ MUR_PAGES_ADMIN: "Pare-feu|https://pare-feu.exemple\nMauvaise|http://x.exemple\nsans barre" } as NodeJS.ProcessEnv);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ nom: "Pare-feu", url: "https://pare-feu.exemple/" });
  });

  it("garde récentes, épinglées et favoris dans un fichier 600", () => {
    const chemin = join(mkdtempSync(join(tmpdir(), "pages-")), "mur-pages.json");
    const p = new PagesMur(chemin);
    p.vue("https://exemple.fr/a", "A");
    expect(p.regler("epinglees", "https://exemple.fr/a", "A", true)).toBe(true);
    expect(statSync(chemin).mode & 0o777).toBe(0o600);
    const relu = new PagesMur(chemin).liste();
    expect(relu.recentes[0].titre).toBe("A");
    expect(relu.epinglees).toHaveLength(1);
  });
});

describe("le relais sûr : relecture de sécurité (I-4, M-4)", () => {
  it("la résolution fixe répond aux deux formes de net.connect (Node 22 demande {all: true})", async () => {
    const { lookupFixe } = await import("./fetch-sur.js");
    const l = lookupFixe("203.0.113.10", 4);
    const tous = await new Promise<unknown>((ok) => l("exemple.fr", { all: true }, (_e: unknown, a: unknown) => ok(a)));
    expect(tous).toEqual([{ address: "203.0.113.10", family: 4 }]);
    const un = await new Promise<unknown[]>((ok) => l("exemple.fr", {}, (_e: unknown, a: unknown, f: unknown) => ok([a, f])));
    expect(un).toEqual(["203.0.113.10", 4]);
  });

  it("le vrai undici joint l'adresse vérifiée, quel que soit le nom (serveur local), puis l'agent est fermé", async () => {
    const { agentVers } = await import("./fetch-sur.js");
    const { createServer } = await import("node:http");
    const { fetch: f } = await import("undici");
    const serveur = createServer((_q, r) => r.end("bonjour"));
    await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", () => ok()));
    const port = (serveur.address() as { port: number }).port;
    const agent = agentVers("127.0.0.1");
    try {
      const r = await f(`http://nom-qui-n-existe-pas.exemple:${port}/`, { dispatcher: agent });
      expect(await r.text()).toBe("bonjour");
    } finally {
      await agent.close();
      serveur.close();
    }
  });

  it("refuse aussi 6to4, Teredo, site-local et le préfixe NAT64 local", () => {
    for (const ip of ["2002:c0a8:101::1", "2001:0:4136:e378::1", "2001::1", "fec0::1", "64:ff9b:1::a00:1"]) expect([ip, adressePrivee(ip)]).toEqual([ip, true]);
    expect(adressePrivee("2001:4860:4860::8888")).toBe(false);
  });

  it("refuse la maison elle-même : l'hôte public du site et l'adresse externe de Home Assistant, par nom et par adresse", async () => {
    const transport = vi.fn();
    const resoudre = async (h: string) => (h === "igor.exemple.fr" ? ["198.51.100.7"] : h === "piege.exemple.fr" ? ["198.51.100.7"] : ["203.0.113.10"]);
    const env = { SITE_PUBLIC_HOST: "igor.exemple.fr", HA_EXTERNAL_URL: "https://ha.exemple.fr:8123" } as NodeJS.ProcessEnv;
    expect(await lireSur("https://igor.exemple.fr/", { genre: "html", resoudre, transport, env })).toEqual({ ok: false, raison: "privee" });
    expect(await lireSur("https://ha.exemple.fr/", { genre: "html", resoudre, transport, env })).toEqual({ ok: false, raison: "privee" });
    expect(await lireSur("https://piege.exemple.fr/", { genre: "html", resoudre, transport, env })).toEqual({ ok: false, raison: "privee" });
    // M-d : le point final d'un nom ne fait pas passer la maison.
    // (Le nom avec son point se résout ailleurs que la maison : seul le nom peut le refuser.)
    const pointe = async (h: string) => (h.endsWith(".") ? ["203.0.113.99"] : ["198.51.100.7"]);
    expect(await lireSur("https://igor.exemple.fr./", { genre: "html", resoudre: pointe, transport, env })).toEqual({ ok: false, raison: "privee" });
    const { verifierPublique } = await import("./fetch-sur.js");
    expect(await verifierPublique("https://IGOR.exemple.fr./", { resoudre: pointe, env })).toEqual({ ok: false, raison: "privee" });
    expect(await verifierPublique("https://ha.exemple.fr./x", { resoudre: pointe, env })).toEqual({ ok: false, raison: "privee" });
    expect(transport).not.toHaveBeenCalled();
  });
});
