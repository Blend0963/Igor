import { describe, expect, it } from "vitest";
import { isAffirmative } from "./affirmative.js";

describe("is the person's message a yes?", () => {
  it("takes a plain yes, however it is said", () => {
    for (const yes of ["oui", "Oui.", "OUI !", "oui vas-y", "Vas-y", "vas y", "d'accord", "D’accord", "ok", "OK merci", "okay", "c'est bon", "envoie", "Envoie-le", "appelle", "appelle-le", "confirme", "je confirme", "oui oui", "ouais", "allez-y", "ça marche", "parfait, envoie", "oui s'il te plaît"]) {
      expect(isAffirmative(yes), yes).toBe(true);
    }
  });

  it("refuses a no, a wait, another question or a long message that is not a yes", () => {
    for (const no of [
      "", "  ", "non", "Non merci", "attends", "attends, change le texte", "oui mais attends", "ok mais change le texte d'abord",
      "c'est qui Paul ?", "oui ?", "il fait quel temps", "envoie plutôt à Marie", "annule", "stop", "pas encore",
      "Je voudrais d'abord que tu me lises les autres messages de Paul, ensuite on verra pour la réponse",
      "oui et ajoute que je serai en retard de dix minutes parce que le train a eu un problème",
    ]) {
      expect(isAffirmative(no), no).toBe(false);
    }
  });
});

describe("les oui de la maison (relecture de sécurité)", () => {
  it("« Igor, oui », « fais-le », et la réponse à une question du mur", () => {
    for (const oui of ["Igor, oui", "fais-le", "affirmatif", "je veux bien", "oui (ma réponse à votre question « Déverrouiller la porte ? »)"]) expect(isAffirmative(oui), oui).toBe(true);
    for (const non of ["Igor, non", "non (ma réponse à votre question « Déverrouiller la porte ? »)", "et la météo ?"]) expect(isAffirmative(non), non).toBe(false);
  });
});
