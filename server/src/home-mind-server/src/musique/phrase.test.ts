/** La phrase de la reconnaissance musicale : « C'est Titre, de Artiste. », nettoyée, bornée. */
import { describe, expect, it } from "vitest";
import { ERREURS_MUSIQUE, PHRASES_ERREUR, phraseMusique } from "./phrase.js";

describe("phraseMusique", () => {
  it("un artiste, deux artistes, plus de deux (seuls les deux premiers)", () => {
    expect(phraseMusique("Alors on danse", ["Stromae"])).toBe("C'est Alors on danse, de Stromae.");
    expect(phraseMusique("Titre", ["A", "B"])).toBe("C'est Titre, de A et B.");
    expect(phraseMusique("Titre", ["A", "B", "C", "D"])).toBe("C'est Titre, de A et B.");
    expect(phraseMusique("Titre", ["A", "", "  ", "A", "B"])).toBe("C'est Titre, de A et B.");
  });

  it("sans artiste : le titre seul", () => {
    expect(phraseMusique("Titre", [])).toBe("C'est Titre.");
    expect(phraseMusique("Titre", ["  "])).toBe("C'est Titre.");
  });

  it("retire remaster, version, edit, mix, live, mono, stéréo, deluxe, bonus en fin de titre", () => {
    expect(phraseMusique("Let It Be (Remastered 2009)", ["The Beatles"])).toBe("C'est Let It Be, de The Beatles.");
    expect(phraseMusique("Let It Be - Remastered 2009", ["The Beatles"])).toBe("C'est Let It Be, de The Beatles.");
    expect(phraseMusique("Song [Radio Edit]", ["X"])).toBe("C'est Song, de X.");
    expect(phraseMusique("Song (Extended Mix)", ["X"])).toBe("C'est Song, de X.");
    expect(phraseMusique("Song (Club Remix) [Deluxe Edition]", ["X"])).toBe("C'est Song, de X.");
    expect(phraseMusique("Song - Live at Wembley", ["X"])).toBe("C'est Song, de X.");
    expect(phraseMusique("Song (Mono)", ["X"])).toBe("C'est Song, de X.");
    expect(phraseMusique("Song (Version stéréo)", ["X"])).toBe("C'est Song, de X.");
    expect(phraseMusique("Song (Bonus Track)", ["X"])).toBe("C'est Song, de X.");
    // Une parenthèse qui ne parle pas de version reste.
    expect(phraseMusique("Song (Part 2)", ["X"])).toBe("C'est Song (Part 2), de X.");
    expect(phraseMusique("Anti-Hero", ["X"])).toBe("C'est Anti-Hero, de X.");
    // Le titre n'est jamais vidé par le nettoyage.
    expect(phraseMusique("(Live)", ["X"])).toBe("C'est (Live), de X.");
  });

  it("retire « (feat. X) » où qu'il soit", () => {
    expect(phraseMusique("Song (feat. Someone)", ["X"])).toBe("C'est Song, de X.");
    expect(phraseMusique("Song [ft. Someone] (Remastered)", ["X"])).toBe("C'est Song, de X.");
    expect(phraseMusique("Song (featuring Someone) Part 2", ["X"])).toBe("C'est Song Part 2, de X.");
  });

  it("retire les caractères de contrôle, invisibles et bidi, les guillemets et la mise en forme", () => {
    expect(phraseMusique("Ti\u0000tre‮​", ["Ar\ntiste"])).toBe("C'est Titre, de Ar tiste.");
    expect(phraseMusique("« Titre » \"x\" *gras* `code`", ["“A”"])).toBe("C'est Titre x gras code, de A.");
    // L'apostrophe reste : c'est du français.
    expect(phraseMusique("L'aventurier", ["Indochine"])).toBe("C'est L'aventurier, de Indochine.");
  });

  it("coupe le titre à 120 caractères, l'artiste à 80", () => {
    const p = phraseMusique("t".repeat(300), ["a".repeat(300)])!;
    expect(p).toBe(`C'est ${"t".repeat(120)}, de ${"a".repeat(80)}.`);
  });

  it("un titre vide (ou rien qu'invisible) : undefined", () => {
    expect(phraseMusique("", ["A"])).toBeUndefined();
    expect(phraseMusique("  ​\u0007 ", ["A"])).toBeUndefined();
    expect(phraseMusique(undefined as unknown as string, ["A"])).toBeUndefined();
  });
});

describe("les phrases d'erreur", () => {
  it("une phrase par erreur de la liste fermée", () => {
    expect([...ERREURS_MUSIQUE]).toEqual(["inconnue", "invalide", "refuse", "limite", "indisponible", "non_reglee"]);
    expect(PHRASES_ERREUR).toEqual({
      inconnue: "Je ne reconnais pas cette musique.",
      invalide: "Je n'ai pas pu lire l'enregistrement.",
      refuse: "Cet appareil ne peut pas le demander.",
      limite: "J'ai assez écouté pour aujourd'hui.",
      indisponible: "Le service de reconnaissance ne répond pas.",
      non_reglee: "La reconnaissance musicale n'est pas réglée.",
    });
  });
});
