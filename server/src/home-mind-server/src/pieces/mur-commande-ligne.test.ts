import { describe, it, expect } from "vitest";
import { reconnaitreCommandeMur } from "./mur-commande-ligne.js";

describe("la règle de niveau 1 « … sur le mur »", () => {
  it.each([
    ["ouvre une calculatrice sur le mur", { quoi: "piece", type: "calculatrice" }],
    ["Igor, ouvre la calculette sur le mur.", { quoi: "piece", type: "calculatrice" }],
    ["Peux-tu ouvrir la calculatrice sur le mur ?", { quoi: "piece", type: "calculatrice" }],
    ["affiche la météo sur le mur", { quoi: "onglet", onglet: "meteo" }],
    ["montre-moi l'agenda sur le mur s'il te plaît", { quoi: "onglet", onglet: "agenda" }],
    ["mets l'onglet Santé sur le mur", { quoi: "onglet", onglet: "sante" }],
    ["ouvre Explorer sur le mur", { quoi: "onglet", onglet: "explorer" }],
    ["affiche le home lab au mur", { quoi: "onglet", onglet: "homelab" }],
    ["ouvre la maison sur le mur", { quoi: "onglet", onglet: "maison" }],
    ["affiche les prochains passages sur le mur", { quoi: "piece", type: "passages", ref: { arret: "habituel" } }],
    ["montre le schéma du réseau sur le mur", { quoi: "piece", type: "schema", ref: { source: "homelab.schema" } }],
    ["affiche les machines sur le mur", { quoi: "piece", type: "mosaique", ref: { source: "homelab.machines" } }],
    ["éteins l'écran du mur", { quoi: "eteindre_ecran" }],
    ["Igor éteins le mur", { quoi: "eteindre_ecran" }],
    ["mets le mur en veille", { quoi: "eteindre_ecran" }],
    ["rallume l'écran du mur", { quoi: "rallumer_ecran" }],
    ["allume le mur", { quoi: "rallumer_ecran" }],
    ["Igor, rallume l'écran du mur.", { quoi: "rallumer_ecran" }],
    ["Igor rallume l'écran", { quoi: "rallumer_ecran" }],
    ["réveille le mur", { quoi: "rallumer_ecran" }],
    ["rallumez l'écran du mur s'il vous plaît", { quoi: "rallumer_ecran" }],
    ["peux-tu rallumer l'écran du mur ?", { quoi: "rallumer_ecran" }],
    ["Igor, peux-tu éteindre l'écran du mur", { quoi: "eteindre_ecran" }],
    ["coupe le mur", { quoi: "eteindre_ecran" }],
    ["allume la tablette", { quoi: "allumer_tablette" }],
    ["rallume l'écran de la tablette", { quoi: "allumer_tablette" }],
    ["éteins la tablette", { quoi: "eteindre_tablette" }],
    ["éteins l'écran de la tablette", { quoi: "eteindre_tablette" }],
    ["mets la tablette en veille", { quoi: "eteindre_tablette" }],
    ["vide le mur", { quoi: "vider" }],
    ["ferme tout sur le mur", { quoi: "vider" }],
  ])("« %s »", (phrase, attendu) => {
    expect(reconnaitreCommandeMur(phrase)).toEqual(attendu);
  });

  it.each([
    "n'ouvre pas la calculatrice sur le mur",
    "ne rallume plus l'écran du mur",
    "n'éteins jamais le mur",
    "ouvre la calculatrice",
    "ouvre la porte sur le mur",
    "ouvre la calculatrice sur le mur et éteins la lumière",
    "est-ce que la calculatrice est sur le mur",
    "la météo sur le mur était fausse",
    "ouvre le volet du mur",
    "éteins la lumière du mur",
    "éteins l'écran",
    "allume la lumière de la tablette",
    "ne rallume pas la tablette",
    "rallume l'écran et ouvre la météo",
    "ouvre " + "la calculatrice ".repeat(20) + "sur le mur",
    "",
  ])("refuse « %s »", (phrase) => {
    expect(reconnaitreCommandeMur(phrase)).toBeUndefined();
  });

  it("ignore ce qui n'est pas un texte", () => {
    expect(reconnaitreCommandeMur(undefined as never)).toBeUndefined();
    expect(reconnaitreCommandeMur(42 as never)).toBeUndefined();
  });
});
