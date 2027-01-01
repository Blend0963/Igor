/**
 * Relecture de sécurité (janvier 2027) : un texte hostile ne doit jamais occuper le cœur. Avant la correction,
 * chacun de ces cas prenait de 1 à 8 secondes pour 200 Ko (donc des minutes pour les 2 Mo admis).
 */
import { describe, expect, it } from "vitest";
import { finDernier, premierBloc, remplacerBlocs, trouverBlocs } from "./blocs.js";
import { extraire } from "../site/lecture/extraire.js";
import { analyserFlux } from "../sources/actualites.js";
import { docxText, xlsxText } from "../files/extract.js";

const N = 2 * 1024 * 1024;
const plein = (motif: string) => motif.repeat(Math.floor(N / motif.length));
const vite = (nom: string, f: () => unknown, ms = 1500) => {
  const t = Date.now();
  try { f(); } catch { /* un refus est une bonne réponse */ }
  expect(Date.now() - t, nom).toBeLessThan(ms);
};

describe("les blocs, en temps linéaire", () => {
  it("rend ce que rendait l'expression seule", () => {
    const h = "a<script>x</script>b<script>y</script >c<script>sans fin";
    expect(remplacerBlocs(h, /<script\b[\s\S]*?<\/script\s*>/gi, /<\/script\s*>/gi, " ")).toBe(h.replace(/<script\b[\s\S]*?<\/script\s*>/gi, " "));
    expect(trouverBlocs("<i>1</i><i>2</i><i>", /<i>[\s\S]*?<\/i>/g, /<\/i>/g).map((m) => m[0])).toEqual(["<i>1</i>", "<i>2</i>"]);
    expect(premierBloc("<t>un</t><t>", /<t>([\s\S]*?)<\/t>/, /<\/t>/g)?.[1]).toBe("un");
    expect(premierBloc("<t>sans fin", /<t>([\s\S]*?)<\/t>/, /<\/t>/g)).toBeNull();
    expect(finDernier("abc", /x/g)).toBe(-1);
  });

  it("une page hostile de 2 Mo est lue en moins d'une seconde et demie", () => {
    for (const motif of ["<script ", "<script>", "<!--", "<", "<meta ", "<meta name=", "<title>", "<header>", "<article>", "<a ", "<html ", "<input ", "<body>", "<nav><nav>", "</script"]) {
      vite(`page ${motif}`, () => extraire(plein(motif), "https://exemple.invalid/"));
    }
  });

  it("une page ordinaire est lue comme avant", () => {
    const p = extraire('<html lang="fr"><head><title>Le titre</title><meta property="og:type" content="article"><script>var a = "<p>non</p>";</script></head><body><nav>menu</nav><article><h1>Un</h1><p>Bonjour <a href="/x">le lien</a>.</p><!-- caché --></article></body></html>', "https://exemple.invalid/page");
    expect(p.titre).toBe("Le titre");
    expect(p.langue).toBe("fr");
    expect(p.texte).toContain("Bonjour le lien.");
    expect(p.texte).not.toMatch(/menu|non|caché/);
  });

  it("un attribut qui contient « < » ne casse pas la balise", () => {
    const p = extraire('<body><p>Avant <a href="/x" title="a < b">lien</a> après <img src="/i.jpg" alt="coeur <3"> fin.</p></body>', "https://exemple.invalid/");
    expect(p.texte).not.toMatch(/href|alt=/);
    expect(p.blocs.some((b) => b.g === "image")).toBe(true);
  });

  it("un flux hostile de 2 Mo est lu en moins d'une seconde et demie", () => {
    vite("flux CDATA", () => analyserFlux("<rss><item><title>" + plein("<![CDATA[") + "</title></item>"));
    vite("flux chevrons", () => analyserFlux("<rss><item><title>" + plein("<") + "</title></item>"));
    for (const motif of ["<item ", "<item>", "<entry>", "<title>", "<link ", "<link>"]) {
      vite(`flux ${motif}`, () => analyserFlux("<rss>" + plein(motif)));
      vite(`flux dans un élément ${motif}`, () => analyserFlux("<rss><item>" + plein(motif) + "</item>"));
    }
  });

  it("un flux ordinaire est lu comme avant (RSS et Atom)", () => {
    const rss = analyserFlux('<rss><channel><title>Source</title><item><title><![CDATA[Un <b>titre</b>]]></title><link>https://exemple.invalid/a</link></item><item><title>Deux</title><link>https://exemple.invalid/b</link></item></channel></rss>');
    expect(rss.source).toBe("Source");
    expect(rss.items.map((i) => i.lien)).toEqual(["https://exemple.invalid/a", "https://exemple.invalid/b"]);
    const atom = analyserFlux('<feed><title>A</title><entry><title>T</title><link rel="self" href="https://exemple.invalid/s"/><link href="https://exemple.invalid/c"/></entry></feed>');
    expect(atom.items[0].lien).toBe("https://exemple.invalid/c");
  });

  it("un document hostile est lu vite, un tableau ordinaire comme avant", () => {
    const doc = (xml: string) => [{ name: "word/document.xml", data: Buffer.from(xml) }] as Parameters<typeof docxText>[0];
    vite("docx cellules", () => docxText(doc(plein("<w:p><w:r><w:t>a</w:t></w:r></w:p></w:tc>"))), 4000);
    expect(docxText(doc("<w:tbl><w:tr><w:tc><w:p><w:r><w:t>a</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>b</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>fin</w:t></w:r></w:p>"))).toBe("a | b\nfin");
    const xl = (feuille: string, sst = "") => [
      { name: "xl/worksheets/sheet1.xml", data: Buffer.from(feuille) },
      { name: "xl/sharedStrings.xml", data: Buffer.from(sst) },
    ] as Parameters<typeof xlsxText>[0];
    for (const motif of ["<row ", "<row>", "<row><c ", "<row><c>"]) vite(`xlsx ${motif}`, () => xlsxText(xl(plein(motif))), 4000);
    vite("docx blancs", () => docxText(doc("<w:p><w:r><w:t>" + " ".repeat(2_000_000) + "x</w:t></w:r></w:p>")), 4000);
    const classeur = (balise: string) => [{ name: "xl/workbook.xml", data: Buffer.from(balise) }, { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(balise.replace("<sheet", "<Relationship")) }] as Parameters<typeof xlsxText>[0];
    vite("xlsx attributs", () => xlsxText(classeur("<sheet " + 'name="a" '.repeat(200_000))), 4000);
    vite("xlsx attributs fermés", () => xlsxText(classeur("<sheet " + 'name="a" '.repeat(200_000) + ">")), 4000);
    vite("xlsx si", () => xlsxText(xl("", plein("<si>"))), 4000);
    expect(xlsxText(xl('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>2</v></c><c r="C1"/></row>', "<sst><si><t>un</t></si></sst>"))).toContain("un,2");
  });
});
