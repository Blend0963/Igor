import { describe, it, expect } from "vitest";
import { BORNES, TYPES_PIECES, compositionSchema, estUnDessin, lireComposition, lireRef, lireTypesAnnonces, maxPieces, pieceIgorSchema, propre, sorteDe } from "./schema.js";

const piece = (over: Record<string, unknown> = {}) => ({ id: "pAAAAAAAAAA", type: "meteo", sorte: "native", ref: { lieu: "maison" }, donnees: {}, ...over });

describe("le format des pièces (contrat v1)", () => {
  it("déclare tous les types de la v1, dont vignette et explorer", () => {
    for (const t of ["meteo", "question", "formulaire", "graphique-valeurs", "texte", "vignette", "explorer", "appareils", "commandes", "musique", "recette", "passages"]) {
      expect(TYPES_PIECES).toContain(t);
    }
    expect(TYPES_PIECES).not.toContain("carte");
  });

  it("relit l'ancien nom carte comme vignette", () => {
    const r = pieceIgorSchema.safeParse(piece({ type: "carte", sorte: "native", ref: { id: "c3" } }));
    expect(r.success && r.data.type).toBe("vignette");
  });

  it("météo : la maison par défaut, jamais une entité weather choisie par le modèle", () => {
    expect(lireRef("meteo", {})).toEqual({ lieu: "maison" });
    expect(lireRef("meteo", { lieu: "zone.travail", quand: "demain" })).toEqual({ lieu: "zone.travail", quand: "demain" });
    expect(lireRef("meteo", { lieu: "weather.forecast_home" })).toBeUndefined();
    expect(lireRef("meteo", { lieu: "maison", entite: "weather.x" })).toBeUndefined();
  });

  it("explorer : la maison par défaut, une recherche ou un lieu", () => {
    expect(lireRef("explorer", {})).toEqual({ centre: "maison" });
    expect(lireRef("explorer", { centre: { recherche: "boulangerie" } })).toBeTruthy();
    expect(lireRef("explorer", { centre: { lat: 48.1, lon: 2.3 } })).toBeUndefined();
  });

  it("refuse une pièce texte faite de dessin (une carte ou un plan en caractères)", () => {
    expect(estUnDessin("┌──┐\n│  │\n└──┘ ┌──┐ │ │ └──┘")).toBe(true);
    expect(estUnDessin("```\nplan\n```")).toBe(true);
    expect(estUnDessin("Il fera beau → demain.")).toBe(false);
    expect(lireRef("texte", { corps: "┌────────┐\n│ salon  │\n└────────┘\n┌────┐└────┘" })).toBeUndefined();
    expect(lireRef("texte", { corps: "Bonjour" })).toEqual({ corps: "Bonjour" });
  });

  it("question : 2 à 6 choix", () => {
    expect(lireRef("question", { question: "Laquelle ?", choix: [{ texte: "A" }] })).toBeUndefined();
    expect(lireRef("question", { question: "Laquelle ?", choix: [{ texte: "A" }, { texte: "B" }] })).toBeTruthy();
    expect(lireRef("question", { question: "Laquelle ?", choix: Array.from({ length: 7 }, (_, i) => ({ texte: `c${i}` })) })).toBeUndefined();
  });

  it("formulaire : 4 champs au plus", () => {
    const champ = (n: string) => ({ nom: n, libelle: n, genre: "nombre", min: 0, max: 10 });
    expect(lireRef("formulaire", { champs: [champ("a")] })).toBeTruthy();
    expect(lireRef("formulaire", { champs: ["a", "b", "c", "d", "e"].map(champ) })).toBeUndefined();
  });

  it("page : https seulement", () => {
    expect(lireRef("page", { url: "http://exemple.fr" })).toBeUndefined();
    expect(lireRef("page", { url: "https://exemple.fr" })).toBeTruthy();
  });

  it("borne la composition : 3 pièces au mur, 6 ailleurs, 4 boutons de suite, 4 par pièce", () => {
    expect(maxPieces("mur")).toBe(BORNES.piecesMur);
    expect(maxPieces("fil")).toBe(BORNES.piecesAilleurs);
    const pieces = Array.from({ length: 5 }, (_, i) => piece({ id: `pAAAAAAAAA${i}` }));
    expect(lireComposition({ v: 1, phrase: "x", pieces }, "mur")!.pieces).toHaveLength(3);
    expect(lireComposition({ v: 1, phrase: "x", pieces }, "fil")!.pieces).toHaveLength(5);
    const b = (i: number) => ({ id: `b${i}`, libelle: "Encore", genre: "demande", texte: "encore" });
    expect(compositionSchema.safeParse({ v: 1, phrase: "", pieces: [], suite: [0, 1, 2, 3, 4].map(b) }).success).toBe(false);
    expect(pieceIgorSchema.safeParse(piece({ boutons: [0, 1, 2, 3, 4].map(b) })).success).toBe(false);
    // Un texte trop long est coupé à sa borne, pas refusé.
    expect(lireComposition({ v: 1, phrase: "a".repeat(400), pieces: [] })!.phrase).toHaveLength(300);
  });

  it("un bouton ⚡ porte un jeton de 128 bits, un ✦ un texte", () => {
    const b = { id: "b1", libelle: "Allumer", genre: "action" };
    expect(pieceIgorSchema.safeParse(piece({ boutons: [b] })).success).toBe(false);
    expect(pieceIgorSchema.safeParse(piece({ boutons: [{ ...b, jeton: "A".repeat(22) }] })).success).toBe(true);
    expect(pieceIgorSchema.safeParse(piece({ boutons: [{ id: "b2", libelle: "Et demain ?", genre: "demande" }] })).success).toBe(false);
  });

  it("la question nommée doit être une pièce question de la composition", () => {
    expect(compositionSchema.safeParse({ v: 1, phrase: "", pieces: [piece()], question: "pAAAAAAAAAA" }).success).toBe(false);
  });

  it("refuse une clé inconnue partout (strict)", () => {
    expect(pieceIgorSchema.safeParse(piece({ html: "<b>x</b>" })).success).toBe(false);
    expect(compositionSchema.safeParse({ v: 1, phrase: "", pieces: [], autre: 1 }).success).toBe(false);
    expect(compositionSchema.safeParse({ v: 2, phrase: "", pieces: [] }).success).toBe(false);
  });

  it("nettoie les textes : balises et invisibles retirés", () => {
    expect(propre("<b>Bon</b>​jour‮", 60)).not.toMatch(/[<>​‮]/);
    expect(propre("a".repeat(100), 10)).toHaveLength(10);
  });

  it("lit les types annoncés par l'écran, connus seulement", () => {
    expect(lireTypesAnnonces("meteo, Question,carte,inconnu")).toEqual(["meteo", "question", "vignette"]);
    expect(lireTypesAnnonces(undefined)).toEqual([]);
    expect(lireTypesAnnonces("x".repeat(2000))).toEqual([]);
  });

  it("donne la sorte de chaque type", () => {
    expect(sorteDe("meteo")).toBe("native");
    expect(sorteDe("texte")).toBe("composee");
    expect(sorteDe("question")).toBe("question");
  });

  describe("les formes du mur autonome", () => {
    const tuile = (i: number) => ({ id: `m${i}`, nom: `Machine ${i}`, etat: "allume" });
    const mosaique = (n: number) => ({ id: "pAAAAAAAAAA", type: "mosaique", sorte: "native", ref: { source: "homelab.machines" }, donnees: { tuiles: Array.from({ length: n }, (_, i) => tuile(i)) } });

    it("déclare les quatre types, tous natifs", () => {
      for (const t of ["schema", "mosaique", "chronologie", "fiche"] as const) {
        expect(TYPES_PIECES).toContain(t);
        expect(sorteDe(t)).toBe("native");
      }
      expect(BORNES).toMatchObject({ tuiles: 40, boites: 60, evenements: 30, lignesFiche: 12, boutonsFiche: 3 });
    });

    it("mosaïque : source et filtre relus, une autre source refusée", () => {
      expect(lireRef("mosaique", { source: "homelab.machines", filtre: { etat: "eteint" } })).toBeTruthy();
      expect(lireRef("mosaique", { source: "autre" })).toBeUndefined();
      expect(lireRef("mosaique", { source: "homelab.machines", filtre: { etat: "cassé" } })).toBeUndefined();
      expect(lireRef("schema", { source: "homelab.schema", filtre: { vlan: "x".repeat(41) } })).toBeUndefined();
      expect(lireRef("mosaique", { source: "homelab.machines", extra: 1 })).toBeUndefined();
    });

    it("chronologie : l'entité est exigée pour la source entité", () => {
      expect(lireRef("chronologie", { source: "entite" })).toBeUndefined();
      expect(lireRef("chronologie", { source: "entite", entite: "sensor.x", jours: 7 })).toBeTruthy();
      expect(lireRef("chronologie", { source: "agenda", jours: 32 })).toBeUndefined();
      expect(lireRef("chronologie", { source: "agenda" })).toBeTruthy();
    });

    it("fiche : un jeton de 22 caractères", () => {
      expect(lireRef("fiche", { jeton: "A".repeat(22) })).toBeTruthy();
      expect(lireRef("fiche", { jeton: "court" })).toBeUndefined();
    });

    it("homelab reste lu comme une mosaïque des machines", () => {
      expect(lireRef("homelab", {})).toEqual({ type: "mosaique", ref: { source: "homelab.machines" } });
      expect(lireRef("homelab", { x: 1 })).toBeUndefined();
    });

    it("coupe une mosaïque à 40 tuiles et un schéma à 60 boîtes", () => {
      const m = pieceIgorSchema.safeParse(mosaique(41));
      expect(m.success && (m.data.donnees.tuiles as unknown[]).length).toBe(40);
      const boites = Array.from({ length: 61 }, (_, i) => ({ id: `b${i}`, nom: `B${i}`, groupe: "g", etat: "eteint" }));
      const s = pieceIgorSchema.safeParse({ id: "pAAAAAAAAAA", type: "schema", sorte: "native", ref: { source: "homelab.schema" }, donnees: { groupes: [{ id: "g", nom: "G" }], boites, liens: [] } });
      expect(s.success && (s.data.donnees.boites as unknown[]).length).toBe(60);
    });

    it("refuse des données qui ne sont pas de la forme", () => {
      expect(pieceIgorSchema.safeParse({ ...mosaique(1), donnees: { tuiles: [{ id: "a", nom: "A", etat: "bizarre" }] } }).success).toBe(false);
      expect(pieceIgorSchema.safeParse({ ...mosaique(1), donnees: {} }).success).toBe(false);
    });

    it("fiche : 12 lignes et 3 boutons au plus", () => {
      const lignes = Array.from({ length: 20 }, (_, i) => ({ libelle: `L${i}`, valeur: "v" }));
      const boutons = Array.from({ length: 5 }, (_, i) => ({ libelle: `B${i}`, jeton: "A".repeat(22) }));
      const r = pieceIgorSchema.safeParse({ id: "pAAAAAAAAAA", type: "fiche", sorte: "native", ref: { jeton: "B".repeat(22) }, donnees: { titre: "T", lignes, boutons } });
      expect(r.success && (r.data.donnees.lignes as unknown[]).length).toBe(12);
      expect(r.success && (r.data.donnees.boutons as unknown[]).length).toBe(3);
    });
  });
});

describe("explorer : l'itinéraire", () => {
  it("accepte de, à et le mode ; refuse le reste", () => {
    expect(lireRef("explorer", { itineraire: { de: "maison", a: { recherche: "Porte d'Orléans" } } })).toMatchObject({ itineraire: { de: "maison", a: { recherche: "Porte d'Orléans" } } });
    expect(lireRef("explorer", { itineraire: { de: { recherche: "Gare de Lyon" }, a: { lieu: "n123" }, mode: "pied" } })).toBeTruthy();
    expect(lireRef("explorer", { itineraire: { de: "maison", a: { recherche: "X" }, mode: "avion" } })).toBeUndefined();
    expect(lireRef("explorer", { itineraire: { de: "maison" } })).toBeUndefined();
    expect(lireRef("explorer", { itineraire: { de: { lat: 1, lon: 2 }, a: { recherche: "X" } } })).toBeUndefined();
    // Un texte trop long est coupé à 100 caractères, comme les autres recherches.
    expect(lireRef("explorer", { itineraire: { de: "maison", a: { recherche: "X".repeat(101) } } })).toMatchObject({ itineraire: { a: { recherche: "X".repeat(100) } } });
  });
});
