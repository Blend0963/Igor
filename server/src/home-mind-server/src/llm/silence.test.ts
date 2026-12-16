import { describe, expect, it } from "vitest";
import { demandeDeSilence } from "./silence.js";

describe("demandeDeSilence (0.96.0 : « tais-toi », et Igor ne répond rien)", () => {
  it.each([
    "Tais-toi", "tais toi", "Igor, tais-toi !", "Dis Igor, tais-toi s'il te plaît", "Chut", "chut Igor", "Stop", "Igor stop.",
    "Silence", "Ça suffit", "ça suffit Igor", "Tu peux te taire", "Taisez-vous", "Arrête de parler", "C'est bon, tais-toi", "Ferme-la",
    "OK stop", "Laisse tomber", "Écoute, tais-toi", "Écoutez, stop",
  ])("« %s » : silence", (t) => expect(demandeDeSilence(t)).toBe(true));

  it.each([
    "Stop le volet du salon", "Arrête la musique", "Arrête", "Tais-toi et allume la cuisine", "Qui es-tu ?", "Chut, il dort, baisse la télé",
    "Merci", "C'est bon", "", "Stoppe l'aspirateur",
  ])("« %s » : pas une demande de silence", (t) => expect(demandeDeSilence(t)).toBe(false));
});
