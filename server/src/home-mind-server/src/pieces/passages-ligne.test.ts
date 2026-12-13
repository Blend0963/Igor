import { describe, expect, it } from "vitest";
import { reconnaitrePassages } from "./passages-ligne.js";

describe("la règle de niveau 1 des passages d'une ligne", () => {
  it("la demande d'origine, dite à voix haute", () => {
    expect(reconnaitrePassages("je veux que tu me mettes tous les prochains arrêts de la ligne J")).toEqual({ ligne: "J" });
  });

  it.each([
    ["les prochains passages de la ligne J", "J"],
    ["les prochains trains de la ligne J", "J"],
    ["les prochains bus de la ligne 91", "91"],
    ["les prochains arrêts de la ligne J", "J"],
    ["mets-moi la ligne J", "J"],
    ["mets la ligne J", "J"],
    ["Igor, mets-moi la ligne J s'il te plaît", "J"],
    ["les passages du 91", "91"],
    ["les départs du 91 sur le mur", "91"],
    ["quels sont les prochains trains de la ligne j ?", "J"],
    ["affiche la ligne T3a", "T3A"],
    ["montre-moi les horaires de la ligne 12b", "12B"],
  ])("« %s » donne la ligne %s", (q, ligne) => {
    expect(reconnaitrePassages(q)).toEqual({ ligne });
  });

  it.each([
    "allume la ligne de lumières",
    "allume les lumières de la ligne J",
    "éteins la ligne de prises",
    "mets la ligne de lumières du salon",
    "la ligne J est en retard",
    "les trains de la ligne J sont en retard",
    "les trains du matin",
    "les prochains trains de la ligne",
    "quelle est la météo",
    "",
    "mets la musique",
    "ouvre le volet de la ligne 3",
    "les prochains trains de la ligne A grande vitesse pour Lyon demain matin",
  ])("« %s » ne donne rien", (q) => {
    expect(reconnaitrePassages(q)).toBeUndefined();
  });

  it("borne l'entrée et refuse ce qui n'est pas du texte", () => {
    expect(reconnaitrePassages("les prochains trains de la ligne J " + "x".repeat(300))).toBeUndefined();
    expect(reconnaitrePassages(undefined as never)).toBeUndefined();
    expect(reconnaitrePassages(12 as never)).toBeUndefined();
  });
});
