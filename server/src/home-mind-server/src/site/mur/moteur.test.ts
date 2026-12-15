import { describe, expect, it } from "vitest";
import { MOTEUR_INCONNU, moteurDuTour } from "./moteur.js";

describe("le moteur qui a répondu", () => {
  it("la maison a répondu : la parole locale", () => {
    expect(moteurDuTour({ modele: "local" })).toEqual({ qui: "parole", libelle: "parole locale" });
  });
  it("Mistral, avec la raison du repli ou de l'aiguillage", () => {
    expect(moteurDuTour({ modele: "en_ligne", nomModele: "mistral-small-latest" })).toEqual({ qui: "mistral", libelle: "Mistral" });
    expect(moteurDuTour({ modele: "en_ligne", repli: true, nomModele: "mistral-medium-latest" })).toEqual({ qui: "mistral", libelle: "Mistral (la parole locale n'a pas su)" });
    expect(moteurDuTour({ modele: "en_ligne", aiguille: true, nomModele: "ministral-8b" }).libelle).toBe("Mistral (la parole locale n'a pas l'outil demandé)");
  });
  it("un autre fournisseur ou un nom inconnu : « autre », rien d'inventé", () => {
    expect(moteurDuTour({ modele: "en_ligne", nomModele: "claude-sonnet" })).toEqual({ qui: "autre", libelle: "modèle en ligne" });
    expect(moteurDuTour({ modele: "en_ligne" })).toEqual({ qui: "autre", libelle: "modèle en ligne" });
    expect(moteurDuTour({ modele: "en_ligne", repli: true }).libelle).toBe("modèle en ligne (la parole locale n'a pas su)");
  });
  it("rien de dit : neutre", () => {
    expect(moteurDuTour(undefined)).toEqual(MOTEUR_INCONNU);
    expect(moteurDuTour({})).toEqual(MOTEUR_INCONNU);
  });
});
