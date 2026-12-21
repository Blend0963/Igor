/** La personnalité d'Igor à la voix (llm/personnalite.ts) : exemples de ton, thème des blagues, filet. */
import { describe, expect, it } from "vitest";
import { demandeAvecTheme, EXEMPLES_TON, exemplesDuTour, GardeParole, juger, RAPPEL_PERSONNALITE, sansPromesseVague, THEMES_BLAGUE } from "./personnalite.js";

const suite = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };

describe("les exemples de ton", () => {
  it("trois exemples différents, tirés de la réserve, sous un titre qui dit de ne pas les répéter", () => {
    const t = exemplesDuTour(suite(0, 0.5, 0.99, 0.1));
    const lignes = t.split("\n").filter((l) => l.startsWith("- "));
    expect(lignes).toHaveLength(3);
    expect(new Set(lignes).size).toBe(3);
    for (const l of lignes) expect(EXEMPLES_TON).toContain(l.slice(2));
    expect(t).toMatch(/^## Ton d'Igor/);
    expect(t).toMatch(/ne les répète jamais/);
  });
  it("aucun exemple ne tutoie ni ne promet un geste", () => {
    for (const e of EXEMPLES_TON) {
      expect(e).not.toMatch(/\btu\b|\bte\b|\btoi\b/i);
      expect(juger(e)).toBeUndefined();
    }
  });
});

describe("le thème des blagues", () => {
  it("une demande de blague reçoit un thème tiré au hasard", () => {
    const d = demandeAvecTheme("Raconte-moi une blague", suite(0));
    expect(d).toBe(`Raconte-moi une blague\n(Thème de la blague : ${THEMES_BLAGUE[0]} ; une blague que tu n'as pas encore racontée.)`);
    expect(demandeAvecTheme("tu connais une histoire drôle ?", suite(0.99))).toContain(THEMES_BLAGUE[THEMES_BLAGUE.length - 1]);
  });
  it("une autre demande reste telle quelle", () => {
    expect(demandeAvecTheme("Allume le salon", suite(0))).toBe("Allume le salon");
  });
});

describe("juger une phrase", () => {
  it("un geste de la main ou un appareil inventé", () => {
    expect(juger("Je vais vous servir un verre d'eau.")).toBe("geste");
    expect(juger("Je vous apporte un thé tout de suite.")).toBe("geste");
    expect(juger("Je vous fais couler un bain.")).toBe("geste");
  });
  it("une vie inventée", () => {
    expect(juger("J'ai passé le week-end à lire.")).toBe("vie");
    expect(juger("Mes amis viennent ce soir.")).toBe("vie");
  });
  it("le refus d'un geste n'est pas un geste", () => {
    expect(juger("Un thé ? Je n'ai hélas pas de mains.")).toBeUndefined();
    expect(juger("Si j'avais des mains, je vous servirais un thé.")).toBeUndefined();
  });
  it("un appareil allumé ou lancé est une action : il lui faut l'outil", () => {
    expect(juger("Je mets la bouilloire en route.")).toBe("affirme");
    expect(juger("Un café ? Je lance la machine à café.")).toBe("affirme");
  });
  it("pas de faux positifs sur des réponses normales (relecture du 21 décembre)", () => {
    for (const p of [
      "Je lis 21 degrés au salon.", "J'ai regardé la météo : il fera 12 degrés.", "J'ai vu que la porte du garage est ouverte.",
      "Je sors la poubelle demain ?", "Voici votre agenda de demain : deux rendez-vous.", "Les voici : trois rappels.",
      "Je vous prépare un résumé.", "Je vais chercher la météo.", "La température du frigo est de 4 degrés.", "Le four est encore allumé.",
    ]) expect(juger(p), p).toBeUndefined();
  });
  it("une action annoncée, sauf posée en question", () => {
    expect(juger("Je baisse les lumières du salon.")).toBe("affirme");
    expect(juger("Voulez-vous que je baisse les lumières ?")).toBeUndefined();
    expect(juger("Je baisse les lumières si vous voulez ?")).toBeUndefined();
  });
  it("les phrases ordinaires passent", () => {
    for (const p of ["Il fait 12 degrés dehors.", "Bonsoir, la maison est calme.", "Voulez-vous une lumière plus douce ?", "Les volets du salon sont fermés.", "Prenez un parapluie, il pleut.", "Une veste ne sera pas de trop ce soir."]) expect(juger(p)).toBeUndefined();
  });
  it("les apostrophes typographiques et les accents sont lus", () => {
    expect(juger("Je vous l’apporte.")).toBe("geste");
    expect(juger("J’ai dormi comme un loir.")).toBe("vie");
  });
});

describe("« je m'occupe du reste »", () => {
  it("la promesse vague est retirée de la phrase", () => {
    expect(sansPromesseVague("Reposez-vous, je m'occupe du reste.")).toBe("Reposez-vous.");
    expect(sansPromesseVague("Je m'occupe du reste.")).toBe("");
    expect(sansPromesseVague("Je m’en occupe.")).toBe("");
    expect(sansPromesseVague("Il fait beau.")).toBe("Il fait beau.");
  });
});

describe("la garde de la parole", () => {
  const dire = (g: GardeParole, ...morceaux: string[]) => morceaux.map((m) => g.pousser(m)).join("");

  it("laisse passer chaque phrase dès qu'elle est finie", () => {
    const g = new GardeParole();
    expect(dire(g, "Il fait 12 ", "degrés. Le ciel")).toBe("Il fait 12 degrés. ");
    expect(g.fin(false)).toEqual({ aDire: "Le ciel", bloque: false });
    expect(g.dit).toBe("Il fait 12 degrés. Le ciel");
  });

  it("arrête tout dès un geste, sans le dire", () => {
    const g = new GardeParole();
    expect(dire(g, "Bien sûr. Je vais vous servir ", "un verre d'eau. Bonne soirée.")).toBe("Bien sûr. ");
    expect(g.fin(false)).toEqual({ aDire: "", bloque: true, motif: "geste" });
    expect(g.dit).toBe("Bien sûr. ");
  });

  it("une action annoncée attend la fin : dite si un outil est appelé, retenue sinon", () => {
    const avec = new GardeParole();
    expect(dire(avec, "Je baisse les lumières. Bonne soirée.")).toBe("");
    expect(avec.fin(true)).toEqual({ aDire: "Je baisse les lumières. Bonne soirée.", bloque: false });
    const sans = new GardeParole();
    dire(sans, "Je baisse les lumières. Bonne soirée.");
    expect(sans.fin(false)).toEqual({ aDire: "", bloque: true, motif: "affirme" });
    expect(sans.dit).toBe("");
  });

  it("retire « je m'occupe du reste » sans bloquer", () => {
    const g = new GardeParole();
    expect(dire(g, "Reposez-vous, je m'occupe du reste. ")).toBe("Reposez-vous. ");
    expect(g.fin(false)).toEqual({ aDire: "", bloque: false });
  });

  it("un texte vide ou seulement des espaces ne bloque rien", () => {
    const g = new GardeParole();
    expect(dire(g, "", "  ")).toBe("");
    expect(g.fin(false)).toEqual({ aDire: "  ", bloque: false });
  });

  it("une question finie par « ? » passe aussitôt", () => {
    const g = new GardeParole();
    expect(dire(g, "Voulez-vous que je tamise le salon ? ")).toBe("Voulez-vous que je tamise le salon ? ");
  });

  it("le rappel dit ce qu'il faut éviter", () => {
    expect(RAPPEL_PERSONNALITE).toMatch(/pas de corps/);
    expect(RAPPEL_PERSONNALITE).toMatch(/je m'occupe du reste/);
  });
});
