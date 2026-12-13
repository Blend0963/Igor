import { describe, expect, it } from "vitest";
import { blocNuit, heureLocale, prochainReveil } from "./nuit.js";
import { fabriqueJetons } from "./jetons-mur.js";
import { JetonsAction } from "../../pieces/actions.js";

const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
const REGLES = { lumieres: ["light.salon", "light.couloir"], volets: ["cover.salon"], eteints_aussi: ["media_player.tele"], delai_s: 120, roles: ["mur"], cle_retiree_min: 5 };
const tout = () => true;
const jetons = () => fabriqueJetons({ porte: "mur", personne: "maison", role: "mur", appareil: "m1" }, { peutAppeler: () => true, son: false }, new JetonsAction());
// 23 h 30 à Paris, le 12 décembre 2026.
const SOIR = Date.UTC(2026, 11, 12, 22, 30);
const MIDI = Date.UTC(2026, 11, 12, 11, 0);

describe("l'écran Nuit", () => {
  it("est actif de 22 h à 6 h à l'heure de la maison", () => {
    expect(heureLocale(SOIR, "Europe/Paris")).toBe(23);
    const etats = [E("light.salon", "off"), E("light.couloir", "off"), E("cover.salon", "closed")];
    expect(blocNuit({ etats, regles: REGLES, lisible: tout, jetons: jetons(), now: SOIR, fuseau: "Europe/Paris" }).active).toBe(true);
    expect(blocNuit({ etats, regles: REGLES, lisible: tout, jetons: jetons(), now: MIDI, fuseau: "Europe/Paris" }).active).toBe(false);
  });

  it("liste ce qui est resté allumé ou ouvert, avec un jeton pour l'éteindre ou le fermer", () => {
    const etats = [E("light.salon", "on", { friendly_name: "Salon" }), E("light.couloir", "off"), E("cover.salon", "open"), E("media_player.tele", "playing")];
    const b = blocNuit({ etats, regles: REGLES, lisible: tout, jetons: jetons(), now: SOIR, fuseau: "Europe/Paris" });
    expect(b.restes.map((r) => [r.entite, !!r.jeton])).toEqual([["light.salon", true], ["media_player.tele", true], ["cover.salon", true]]);
    expect(b.restes[0].nom).toBe("Salon");
    expect(b.eteindre).toBe(false);
  });

  it("passe au noir quand la maison est éteinte depuis le délai de la règle", () => {
    const etats = [E("light.salon", "off"), E("light.couloir", "off"), E("cover.salon", "closed")];
    const b = (depuis: number) => blocNuit({ etats, regles: REGLES, eteinteDepuis: depuis, lisible: tout, jetons: jetons(), now: MIDI, fuseau: "Europe/Paris" });
    expect(b(MIDI - 60_000)).toMatchObject({ active: true, eteindre: false });
    expect(b(MIDI - 121_000)).toMatchObject({ active: true, eteindre: true });
  });

  it("lit le prochain réveil dans un capteur next_alarm lisible, dans les 24 h", () => {
    const demain = new Date(SOIR + 7 * 3_600_000).toISOString();
    const etats = [E("sensor.telephone_next_alarm", demain), E("sensor.autre_next_alarm", "unavailable"), E("sensor.loin_next_alarm", new Date(SOIR + 48 * 3_600_000).toISOString())];
    expect(prochainReveil(etats, tout, SOIR)).toBe(SOIR + 7 * 3_600_000);
    expect(prochainReveil(etats, () => false, SOIR)).toBeUndefined();
  });
});
