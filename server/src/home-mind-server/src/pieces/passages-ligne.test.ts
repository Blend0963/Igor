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
    ["règle les passages sur la ligne J", "J"],
    ["donne-moi les prochains bus de la ligne 91", "91"],
    ["je veux la ligne J", "J"],
    ["peux-tu me mettre les prochains trains de la ligne J", "J"],
    ["les prochains trains de la ligne J", "J"],
    ["tous les prochains arrêts de la ligne J", "J"],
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
    // Relecture : retraits, négations, conversation.
    "ne me montre plus les arrêts de la ligne J",
    "arrête de m'afficher les passages de la ligne J",
    "enlève les prochains trains de la ligne J",
    "retire les passages de la ligne J",
    "supprime les arrêts de la ligne 91",
    "ne mets pas la ligne J",
    "mets plus la ligne J",
    "je prends le bus de la ligne 91",
    "j'ai pris le train de la ligne J",
    "y a-t-il un bus de la ligne 91",
    "mets-moi le bus du 12",
    "remets la ligne J",
  ])("« %s » ne donne rien", (q) => {
    expect(reconnaitrePassages(q)).toBeUndefined();
  });

  it("borne l'entrée et refuse ce qui n'est pas du texte", () => {
    expect(reconnaitrePassages("les prochains trains de la ligne J " + "x".repeat(300))).toBeUndefined();
    expect(reconnaitrePassages(undefined as never)).toBeUndefined();
    expect(reconnaitrePassages(12 as never)).toBeUndefined();
  });
});
