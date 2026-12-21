import { describe, expect, it } from "vitest";
import { demandeDeSourdine, prenomAffiche } from "./phrases.js";

describe("« désactive-toi » : la sourdine à la voix", () => {
  it("reconnaît les façons de le dire", () => {
    for (const t of ["Igor, désactive-toi", "désactive toi", "Mets-toi en sourdine", "Igor mets toi en sourdine s'il te plaît", "passe en sourdine", "Coupe ton micro"]) expect(demandeDeSourdine(t), t).toBe(true);
  });
  it("pas une autre demande", () => {
    for (const t of ["désactive l'alarme", "mets la télé en sourdine", "coupe le micro de la télé", "active-toi"]) expect(demandeDeSourdine(t), t).toBe(false);
  });
});

describe("le prénom montré au mur, tiré du nom d'utilisateur du propriétaire", () => {
  it("met une majuscule et garde la première partie", () => {
    expect(prenomAffiche("corentin")).toBe("Corentin");
    expect(prenomAffiche("corentin.dupont")).toBe("Corentin");
    expect(prenomAffiche("jean-luc_x@maison")).toBe("Jean-Luc");
    expect(prenomAffiche("  ")).toBeUndefined();
    expect(prenomAffiche(undefined)).toBeUndefined();
  });
});
