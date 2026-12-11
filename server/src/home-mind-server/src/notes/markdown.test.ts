import { describe, expect, it } from "vitest";
import { appliquerOps, basculer, cases, cle, decouperDictee, rayonDe, titreDe, versParole } from "./markdown.js";

describe("titreDe", () => {
  it("prend le premier titre « # »", () => {
    expect(titreDe("\n# Travaux salle de bain\n\ntexte")).toBe("Travaux salle de bain");
  });
  it("sinon la première ligne non vide, sans marque de Markdown, 80 caractères au plus", () => {
    expect(titreDe("\n- [ ] acheter du pain\n")).toBe("acheter du pain");
    expect(titreDe("x".repeat(200)).length).toBe(80);
    expect(titreDe("   \n  ")).toBe("");
  });
});

describe("cases", () => {
  const md = "# T\n- [ ] un\n  - [x] deux\n* [X] trois\n- pas une case\n+ [ ] quatre";
  it("lit les cases à cocher de Markdown, avec leur ligne", () => {
    expect(cases(md)).toEqual([
      { ligne: 1, coche: false, texte: "un" },
      { ligne: 2, coche: true, texte: "deux" },
      { ligne: 3, coche: true, texte: "trois" },
      { ligne: 5, coche: false, texte: "quatre" },
    ]);
  });
  it("bascule une case sans toucher au reste", () => {
    expect(basculer(md, 1, true).split("\n")[1]).toBe("- [x] un");
    expect(basculer(md, 2, false).split("\n")[2]).toBe("  - [ ] deux");
    expect(basculer(md, 1, true).split("\n").slice(2)).toEqual(md.split("\n").slice(2));
  });
  it("refuse une ligne qui n'est pas une case", () => {
    expect(() => basculer(md, 4, true)).toThrow();
    expect(() => basculer(md, 99, true)).toThrow();
  });
  it("ignore les cases dans un bloc de code", () => {
    expect(cases("```\n- [ ] code\n```\n- [ ] vrai")).toEqual([{ ligne: 3, coche: false, texte: "vrai" }]);
  });
});

describe("cle", () => {
  it("sans casse, accents, articles, quantité ni pluriel simple", () => {
    expect(cle("Lait (2 L)")).toBe(cle("du lait"));
    expect(cle("Œufs")).toBe(cle("des oeufs"));
    expect(cle("Tomates")).toBe(cle("une tomate"));
    expect(cle("L'huile d'olive")).toBe(cle("huile d'olive"));
    expect(cle("Pâtes")).not.toBe(cle("Pain"));
  });
});

describe("rayonDe", () => {
  it("devine le rayon par une petite table, « Divers » sinon", () => {
    expect(rayonDe("Lait demi-écrémé")).toBe("Frais");
    expect(rayonDe("Tomates")).toBe("Fruits et légumes");
    expect(rayonDe("Pâtes")).toBe("Épicerie");
    expect(rayonDe("Éponges")).toBe("Maison");
    expect(rayonDe("Truc inconnu")).toBe("Divers");
  });
});

describe("decouperDictee", () => {
  it("coupe aux « et » et aux virgules, retire les articles, garde la quantité", () => {
    expect(decouperDictee("deux litres de lait, des œufs et du pain")).toEqual([
      { texte: "Lait", quantite: "2 L" },
      { texte: "Œufs" },
      { texte: "Pain" },
    ]);
    expect(decouperDictee("six yaourts et 1 kg de tomates")).toEqual([
      { texte: "Yaourts", quantite: "×6" },
      { texte: "Tomates", quantite: "1 kg" },
    ]);
  });
  it("ne rend rien pour une phrase vide", () => {
    expect(decouperDictee("  et , ")).toEqual([]);
  });
});

describe("appliquerOps (liste de courses)", () => {
  const vide = "# Courses\n";
  it("ajoute sous le rayon deviné, en créant le titre du rayon", () => {
    const r = appliquerOps(vide, [{ op: "ajoute", texte: "lait", quantite: "2 L" }, { op: "ajoute", texte: "Tomates" }, { op: "ajoute", texte: "beurre" }]);
    expect(r.corps).toBe("# Courses\n\n## Frais\n- [ ] Lait (2 L)\n- [ ] Beurre\n\n## Fruits et légumes\n- [ ] Tomates\n");
    expect(r.ajoutes).toEqual(["Lait (2 L)", "Tomates", "Beurre"]);
  });
  it("ne fait pas de doublon : un élément coché se décoche, une quantité dite remplace l'ancienne", () => {
    const md = "# Courses\n\n## Frais\n- [x] Lait (1 L)\n- [ ] Beurre\n";
    const r = appliquerOps(md, [{ op: "ajoute", texte: "du lait", quantite: "2 L" }, { op: "ajoute", texte: "Beurre" }]);
    expect(r.corps).toBe("# Courses\n\n## Frais\n- [ ] Lait (2 L)\n- [ ] Beurre\n");
    expect(r.ajoutes).toEqual([]);
    expect(r.deja).toEqual(["Lait (2 L)", "Beurre"]);
  });
  it("coche, décoche, retire, vide le panier ; un élément inconnu est dit", () => {
    const md = "# Courses\n\n## Frais\n- [ ] Lait\n- [ ] Beurre\n- [ ] Yaourts\n";
    const r = appliquerOps(md, [{ op: "coche", texte: "lait" }, { op: "coche", texte: "beurre" }, { op: "decoche", texte: "beurre" }, { op: "retire", texte: "yaourt" }, { op: "coche", texte: "caviar" }]);
    expect(r.corps).toBe("# Courses\n\n## Frais\n- [x] Lait\n- [ ] Beurre\n");
    expect(r.inconnus).toEqual(["caviar"]);
    expect(appliquerOps(r.corps, [{ op: "vide_panier" }]).corps).toBe("# Courses\n\n## Frais\n- [ ] Beurre\n");
  });
  it("deux appareils qui ont agi hors ligne : rejouer leurs opérations garde tout", () => {
    const md = "# Courses\n\n## Frais\n- [ ] Lait\n";
    const maison = [{ op: "ajoute" as const, texte: "œufs" }];
    const magasin = [{ op: "coche" as const, texte: "lait" }];
    const a = appliquerOps(appliquerOps(md, maison).corps, magasin).corps;
    const b = appliquerOps(appliquerOps(md, magasin).corps, maison).corps;
    expect(a).toBe(b);
    expect(cases(a).map((c) => [c.texte, c.coche])).toEqual([["Lait", true], ["Œufs", false]]);
  });
  it("refuse un texte d'élément vide ou trop long, et ne casse jamais une ligne", () => {
    const r = appliquerOps(vide, [{ op: "ajoute", texte: "  " }, { op: "ajoute", texte: "a\nb" }, { op: "ajoute", texte: "x".repeat(300) }]);
    expect(r.corps).toContain("- [ ] A b\n");
    expect(r.ajoutes).toHaveLength(1);
    expect(r.refuses).toHaveLength(2);
  });
});

describe("versParole", () => {
  it("change le Markdown en phrases : cases, titres, liens et code", () => {
    const md = "# Travaux\n\nLe plombier passe **jeudi**.\n\n- [ ] Rappeler Paul\n- [x] Choisir le carrelage\n- Garder [les robinets](https://exemple.fr)\n\n```\ncode\n```";
    expect(versParole(md)).toEqual(["Travaux.", "Le plombier passe jeudi.", "À faire : Rappeler Paul.", "Fait : Choisir le carrelage.", "Garder les robinets."]);
  });
});
