import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Le menu du site : deux onglets, Santé et Sport, en deuxième et troisième place.
const site = join(__dirname, "../../public/site");
const lis = (f: string) => readFileSync(join(site, f), "utf8");

describe("l'onglet Santé du site", () => {
  it("le menu ajoute Santé puis Sport juste après le premier onglet", () => {
    const index = lis("index.html");
    expect(index).toMatch(/\["sante", "sport"\]\.forEach/);
    expect(index).toContain("var apres = box.firstChild ? box.firstChild.nextSibling : null;");
    expect(index).toContain("box.insertBefore(c, apres);");
  });
  it("les pages Santé et Sport gardent toutes deux le bandeau Santé · Sport", () => {
    for (const f of ["sante.js", "sport.js"]) {
      expect(lis(f)).toContain('[["sante", "Santé", "/site/sante"], ["sport", "Sport", "/site/sport"]]');
    }
  });
});

describe("la page Santé : le retour à la maison sur le mur", () => {
  it("une case pour murRetour, avec sa phrase, envoyée avec les réglages", () => {
    const js = lis("sante.js");
    expect(js).toContain("Montrer le tracé de la sortie sur la tablette du mur en rentrant");
    expect(js).toContain("Le tracé seul, sans aucun chiffre, pendant 5 minutes.");
    expect(js).toContain("corps.murRetour = mur.checked;");
    expect(js).toContain("mur.checked = r.murRetour === true;");
  });
});
