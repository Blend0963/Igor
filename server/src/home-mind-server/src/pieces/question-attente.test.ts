import { describe, expect, it } from "vitest";
import { choixDesigne, QuestionsEnAttente, DUREE_ATTENTE_MS } from "./question-attente.js";

const q = { question: "Quelle lampe ?", choix: ["Salon", "Cuisine", "Chambre des enfants"] };

describe("la question en attente", () => {
  it("comprend un ordinal, un choix nommé, « la dernière »", () => {
    expect(choixDesigne("la troisième", q)).toBe("Chambre des enfants");
    expect(choixDesigne("La 2e", q)).toBe("Cuisine");
    expect(choixDesigne("le salon", q)).toBe("Salon");
    expect(choixDesigne("la dernière", q)).toBe("Chambre des enfants");
    expect(choixDesigne("éteins tout dans la maison et lance la musique", q)).toBeUndefined();
  });
  it("comprend oui et non quand ce sont des choix", () => {
    const qn = { question: "On ferme ?", choix: ["Oui, fermer", "Non"] };
    expect(choixDesigne("oui", qn)).toBe("Oui, fermer");
    expect(choixDesigne("non", qn)).toBe("Non");
    expect(choixDesigne("oui", q)).toBeUndefined();
  });
  it("vaut une minute, par écran, et une seule fois", () => {
    let t = 0;
    const a = new QuestionsEnAttente(() => t);
    a.poser("mur1", q);
    expect(a.repondre("mur2", "la première")).toBeUndefined();
    expect(a.repondre("mur1", "la première")).toContain("Salon");
    expect(a.repondre("mur1", "la première")).toBeUndefined();
    a.poser("mur1", q);
    t += DUREE_ATTENTE_MS;
    expect(a.repondre("mur1", "la première")).toBeUndefined();
  });
});
