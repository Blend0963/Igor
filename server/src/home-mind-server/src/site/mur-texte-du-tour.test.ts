import { describe, it, expect } from "vitest";
import { texteDuTour } from "./mur-branchement.js";

describe("le mur : un ordre bien fait sans phrase montre son encart", () => {
  it("le texte d'Igor passe tel quel", () => {
    expect(texteDuTour("Il fait 12 degrés.", [{ kind: "on", label: "Salon · allumée" }])).toBe("Il fait 12 degrés.");
  });
  it("sans texte, les actions faites deviennent l'encart (jamais l'écoute de la musique)", () => {
    expect(texteDuTour("", [{ kind: "on", label: "Lumière du salon · allumée" }, { kind: "off", label: "Volet · fermé" }, { kind: "musique", label: "Musique · écoute" }])).toBe("Lumière du salon · allumée · Volet · fermé");
  });
  it("ni texte ni action : vide (la toile dit qu'Igor n'a rien répondu)", () => {
    expect(texteDuTour("  ", [])).toBe("");
    expect(texteDuTour(undefined)).toBe("");
  });
});
