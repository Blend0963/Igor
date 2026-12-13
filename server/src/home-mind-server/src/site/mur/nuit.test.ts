import { describe, expect, it } from "vitest";
import { heureLocale, maisonNoire } from "./nuit.js";

const MIDI = Date.UTC(2026, 11, 12, 11, 0);
const SOIR = Date.UTC(2026, 11, 12, 22, 30);

describe("le noir de la maison éteinte (plus d'écran Nuit, plus d'horaire)", () => {
  it("ne dépend jamais de l'heure : la nuit, sans règle « maison éteinte », rien ne s'éteint", () => {
    expect(heureLocale(SOIR, "Europe/Paris")).toBe(23);
    expect(maisonNoire({ now: SOIR })).toBe(false);
    expect(maisonNoire({ now: MIDI })).toBe(false);
  });

  it("passe au noir quand la maison est éteinte depuis le délai de la règle, à toute heure", () => {
    for (const now of [MIDI, SOIR]) {
      expect(maisonNoire({ eteinteDepuis: now - 60_000, delaiS: 120, now })).toBe(false);
      expect(maisonNoire({ eteinteDepuis: now - 121_000, delaiS: 120, now })).toBe(true);
    }
  });
});
