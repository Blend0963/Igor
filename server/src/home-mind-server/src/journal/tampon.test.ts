/** Les journaux du cœur, gardés en mémoire par catégorie (chantier du 17 décembre 2026). */
import { describe, expect, it } from "vitest";
import { LIGNES_PAR_CATEGORIE, TamponJournal, categorieDe, masquer } from "./tampon.js";

describe("la catégorie d'une ligne", () => {
  it("le mot entre crochets en tête, sinon le mot avant les deux-points, sinon « autre »", () => {
    expect(categorieDe("[voiture] trajet relayé")).toBe("voiture");
    expect(categorieDe("[TTS] piper local 1,2 s")).toBe("tts");
    expect(categorieDe("Site: the applications' door is open")).toBe("site");
    expect(categorieDe("Sound: headset connected")).toBe("sound");
    expect(categorieDe("une ligne sans repère")).toBe("autre");
    expect(categorieDe("[../../etc] x")).toBe("autre");
  });
});

describe("ce qui ne sort jamais", () => {
  it("un jeton Bearer et une longue suite qui ressemble à une clé sont masqués", () => {
    expect(masquer("Authorization: Bearer abc.def-123")).toBe("Authorization: Bearer •••");
    expect(masquer("clé sk_" + "a1B2".repeat(10) + " posée")).toBe("clé ••• posée");
    expect(masquer("trajet de 12,4 km")).toBe("trajet de 12,4 km");
  });
});

describe("le tampon", () => {
  it("garde les 100 dernières lignes de chaque catégorie, les plus récentes en dernier", () => {
    let t = 0;
    const j = new TamponJournal(() => ++t);
    for (let i = 0; i < 130; i++) j.ajouter("info", `[voiture] ligne ${i}`);
    j.ajouter("warn", "[tts] piper en échec");
    const l = j.lignes("voiture");
    expect(l).toHaveLength(LIGNES_PAR_CATEGORIE);
    expect(l[0].texte).toBe("[voiture] ligne 30");
    expect(l.at(-1)?.texte).toBe("[voiture] ligne 129");
    expect(j.categories().map((c) => c.nom)).toEqual(["tts", "voiture"]);
    expect(j.categories().find((c) => c.nom === "tts")).toMatchObject({ n: 1, alertes: 1 });
    expect(j.lignes("inconnue")).toEqual([]);
  });

  it("au plus 60 catégories, les suivantes vont dans « autre » ; une ligne trop longue est coupée", () => {
    const j = new TamponJournal();
    for (let i = 0; i < 70; i++) j.ajouter("info", `[c${i}] x`);
    expect(j.categories().length).toBeLessThanOrEqual(61);
    expect(j.lignes("autre").length).toBeGreaterThan(0);
    const k = new TamponJournal();
    k.ajouter("info", "[long] " + "mot ".repeat(2000));
    expect(k.lignes("long")[0].texte.length).toBe(1000);
  });

  it("capturer garde ce que la console écrit, et la console écrit toujours", () => {
    const ecrit: unknown[][] = [];
    const faux = { log: (...a: unknown[]) => ecrit.push(a), info: (...a: unknown[]) => ecrit.push(a), warn: (...a: unknown[]) => ecrit.push(a), error: (...a: unknown[]) => ecrit.push(a) };
    const j = new TamponJournal();
    j.capturer(faux);
    faux.log("[musique] reconnue", 12);
    faux.error(new Error("boum"));
    expect(ecrit).toHaveLength(2);
    expect(j.lignes("musique")[0].texte).toBe("[musique] reconnue 12");
    expect(j.lignes("error")[0]).toMatchObject({ niveau: "error" });
  });
});
