import { describe, expect, it } from "vitest";
import { longueurTexte, titreAffiche, titreChoisi } from "./markdown.js";

describe("titreChoisi : le « # … » de niveau 1 en tête", () => {
  it("rend le titre de la première ligne non vide quand elle est un « # … »", () => {
    expect(titreChoisi("\n# Travaux **salle** de bain\n\ntexte")).toBe("Travaux salle de bain");
  });
  it("rien pour un titre de niveau 2, une première ligne ordinaire ou un « # » plus bas", () => {
    expect(titreChoisi("## Section\ntexte")).toBe("");
    expect(titreChoisi("acheter du pain\n# Plus bas")).toBe("");
    expect(titreChoisi("")).toBe("");
    expect(titreChoisi("#sans espace")).toBe("");
  });
  it("saute un bloc de code, comme titreDe : un « # » dedans n'est pas un titre", () => {
    expect(titreChoisi("```\n# pas un titre\n```\n# Vrai")).toBe("Vrai");
    expect(titreChoisi("```\n# pas un titre\n```\ntexte")).toBe("");
  });
});

describe("titreAffiche : une seule règle", () => {
  it("1. le titre choisi l'emporte sur celui d'Igor", () => {
    expect(titreAffiche("# Banque\nQuestions à poser", "Rendez-vous bancaire")).toBe("Banque");
  });
  it("2. sinon le titre d'Igor", () => {
    expect(titreAffiche("Questions à poser au conseiller", "Rendez-vous bancaire")).toBe("Rendez-vous bancaire");
  });
  it("3. sinon la première ligne", () => {
    expect(titreAffiche("Questions à poser au conseiller\nautre", undefined)).toBe("Questions à poser au conseiller");
    expect(titreAffiche("## Section\ntexte", "  ")).toBe("Section");
  });
  it("4. sinon « Note »", () => {
    expect(titreAffiche("", undefined)).toBe("Note");
    expect(titreAffiche("  \n ", null)).toBe("Note");
  });
});

describe("longueurTexte : le texte sans marques", () => {
  it("compte les lettres, pas les marques de Markdown", () => {
    expect(longueurTexte("# Titre\n- [ ] **pain**")).toBe("Titre pain".length);
    expect(longueurTexte("  \n\n ")).toBe(0);
  });
});
