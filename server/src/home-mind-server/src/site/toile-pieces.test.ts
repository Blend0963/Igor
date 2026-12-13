import { describe, expect, it } from "vitest";
import { demandeDeCarte, pourLeRole, reconnaitreToile, versPieceIgor } from "./toile-pieces.js";

describe("la toile au format des pièces", () => {
  it("« carte », « plan », « autour de » ouvrent explorer centré sur la maison", () => {
    for (const q of ["la carte", "montre le plan", "qu'y a-t-il autour de la maison ?", "des boulangeries à proximité"]) expect(demandeDeCarte(q)).toBe(true);
  });
  it("jamais une carte de paiement, un papier ni le plan de la maison", () => {
    for (const q of ["ma carte bancaire", "la carte grise", "carte vitale", "la carte SIM", "carte de crédit", "le plan de la maison", "plan de travail"]) expect(demandeDeCarte(q)).toBe(false);
  });
  it("la météo du niveau 1 est celle de la maison", () => {
    expect(reconnaitreToile("la météo")?.pieces[0]).toMatchObject({ type: "meteo", ref: { lieu: "maison" } });
  });
  it("l'ancien nom carte devient vignette", () => {
    expect(versPieceIgor({ type: "carte", id: "c2" })).toMatchObject({ type: "vignette", ref: { id: "c2" }, sorte: "native" });
  });
  it("une vignette disparue du catalogue est retirée ; sa config vient du catalogue du rôle", () => {
    const p = versPieceIgor({ type: "carte", id: "c2" })!;
    expect(pourLeRole({ v: 1, phrase: "", pieces: [p], suite: [], niveau: 2, raison: "" }, []).pieces).toEqual([]);
    expect(pourLeRole({ v: 1, phrase: "", pieces: [p], suite: [], niveau: 2, raison: "" }, [{ id: "c2", label: "x", config: { type: "t" } }]).pieces[0].donnees).toEqual({ config: { type: "t" } });
  });
});
