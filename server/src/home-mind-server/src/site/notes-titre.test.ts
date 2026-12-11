import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// La logique pure du champ « Titre » de la page Notes (public/site/notes-titre.js), chargée comme dans la page.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const SOURCE = readFileSync(join(__dirname, "../../public/site/notes-titre.js"), "utf8");
function charger(): Lu {
  const window: Lu = {};
  runInNewContext(SOURCE, { window });
  return window.NotesTitre;
}
const T = charger();

describe("NotesTitre.titreDeTete", () => {
  it("rend le « # … » de tête, sinon rien", () => {
    expect(T.titreDeTete("\n# Banque  \ntexte")).toBe("Banque");
    expect(T.titreDeTete("## Section\ntexte")).toBe("");
    expect(T.titreDeTete("texte\n# Plus bas")).toBe("");
    expect(T.titreDeTete("")).toBe("");
  });
});

describe("NotesTitre.avecTitre", () => {
  it("ajoute la ligne de tête quand il n'y en a pas", () => {
    expect(T.avecTitre("du texte\n", "Banque")).toBe("# Banque\n\ndu texte\n");
    expect(T.avecTitre("", "Banque")).toBe("# Banque\n");
  });
  it("remplace la ligne de tête", () => {
    expect(T.avecTitre("# Ancien\n\ndu texte", "  Nouveau  ")).toBe("# Nouveau\n\ndu texte");
    expect(T.avecTitre("\n# Ancien\ntexte", "Nouveau")).toBe("\n# Nouveau\ntexte");
  });
  it("vidé, retire la ligne de tête et la ligne vide qui la suit", () => {
    expect(T.avecTitre("# Ancien\n\ndu texte", "")).toBe("du texte");
    expect(T.avecTitre("# Ancien\ndu texte", "   ")).toBe("du texte");
    expect(T.avecTitre("du texte", "")).toBe("du texte");
  });
  it("ne touche pas un titre de niveau 2, et garde le titre sur une seule ligne", () => {
    expect(T.avecTitre("## Section\ntexte", "Titre")).toBe("# Titre\n\n## Section\ntexte");
    expect(T.avecTitre("texte", "un\ndeux")).toBe("# un deux\n\ntexte");
  });
});

describe("NotesTitre.corpsNouvelle", () => {
  it("sans titre, aucune ligne « # Nouvelle note » ; une liste garde « # Liste »", () => {
    expect(T.corpsNouvelle("note", "")).toBe("");
    expect(T.corpsNouvelle("note", "  Banque ")).toBe("# Banque\n\n");
    expect(T.corpsNouvelle("liste", "")).toBe("# Liste\n");
    expect(T.corpsNouvelle("liste", "Courses")).toBe("# Courses\n");
  });
});

describe("NotesTitre.separer et assembler : la modification", () => {
  it("le champ prend le « # … » de tête, la zone de texte le reste", () => {
    expect(T.separer("# Banque\n\nQuestions")).toEqual({ titre: "Banque", texte: "Questions" });
    expect(T.separer("Questions")).toEqual({ titre: "", texte: "Questions" });
  });
  it("rempli, le titre revient en tête ; vidé, la ligne reste retirée", () => {
    expect(T.assembler("Banque", "Questions")).toBe("# Banque\n\nQuestions");
    expect(T.assembler("", "Questions")).toBe("Questions");
    expect(T.assembler(" ", "## Section\nQuestions")).toBe("## Section\nQuestions");
    const { titre, texte } = T.separer("# Banque\n\nQuestions");
    expect(T.assembler(titre, texte)).toBe("# Banque\n\nQuestions");
  });
});
