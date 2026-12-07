import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Le menu du site : un seul onglet « Santé » ; Sport se choisit dans le bandeau des pages Santé et Sport.
const site = join(__dirname, "../../public/site");
const lis = (f: string) => readFileSync(join(site, f), "utf8");

describe("l'onglet Santé du site", () => {
  it("le menu ajoute un seul onglet, Santé, et plus d'entrée Sport à part", () => {
    const index = lis("index.html");
    expect(index).toMatch(/\["sante"\]\.forEach/);
    expect(index).not.toMatch(/\["sante", "sport"\]\.forEach/);
  });
  it("les pages Santé et Sport gardent toutes deux le bandeau Santé · Sport", () => {
    for (const f of ["sante.js", "sport.js"]) {
      expect(lis(f)).toContain('[["sante", "Santé", "/site/sante"], ["sport", "Sport", "/site/sport"]]');
    }
  });
});
