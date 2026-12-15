import { describe, expect, it } from "vitest";
import { DecoupePhrases, finDePhrase } from "./phrases-flux.js";

function decoupe(morceaux: string[]): string[] {
  const vues: string[] = [];
  const d = new DecoupePhrases((p) => vues.push(p));
  for (const m of morceaux) d.pousser(m);
  d.finir();
  return vues;
}

describe("la réponse phrase par phrase", () => {
  it("chaque phrase part dès qu'elle est complète", () => {
    const vues: string[] = [];
    const d = new DecoupePhrases((p) => vues.push(p));
    d.pousser("Il fait 12 degrés");
    expect(vues).toEqual([]);
    d.pousser(" à Paris. Demain");
    expect(vues).toEqual(["Il fait 12 degrés à Paris."]);
    d.pousser(", de la pluie !");
    expect(vues).toEqual(["Il fait 12 degrés à Paris."]);
    d.finir();
    expect(vues).toEqual(["Il fait 12 degrés à Paris.", "Demain, de la pluie !"]);
  });
  it("les nombres, les initiales et les abréviations ne coupent pas", () => {
    expect(decoupe(["Le cours est à 3.5 euros. M. Martin", " a appelé. J. Dupont aussi."])).toEqual([
      "Le cours est à 3.5 euros.",
      "M. Martin a appelé.",
      "J. Dupont aussi.",
    ]);
  });
  it("points de suspension, guillemets, retours à la ligne", () => {
    expect(decoupe(["Voyons… Il a dit « oui. » Puis\nla suite"])).toEqual(["Voyons…", "Il a dit « oui. »", "Puis", "la suite"]);
  });
  it("rien de vide", () => {
    expect(decoupe(["", "  ", "\n"])).toEqual([]);
    expect(finDePhrase("Pas fini")).toBe(-1);
  });
});
