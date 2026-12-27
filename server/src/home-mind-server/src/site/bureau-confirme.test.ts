import { describe, expect, it } from "vitest";
import { Confirmations, CONFIRME_MS, JETON } from "./bureau-confirme.js";

describe("les jetons de confirmation du PC", () => {
  const banc = () => { let t = 1_000_000; const c = new Confirmations(() => t); return { c, avance: (ms: number) => { t += ms; } }; };

  it("un jeton opaque, bon une seule fois, pour cet appareil et cette action", () => {
    const { c } = banc();
    const j = c.demander("pc1", "action|light.a|basculer");
    expect(j).toMatch(JETON);
    expect(c.demander("pc1", "action|light.a|basculer")).not.toBe(j);
    expect(c.consommer("pc1", "action|light.a|basculer", j)).toBe(true);
    // Rejoué : refusé.
    expect(c.consommer("pc1", "action|light.a|basculer", j)).toBe(false);
  });

  it("refusé : périmé (60 s), d'un autre appareil, d'une autre action, inventé ; un jeton présenté à tort est brûlé", () => {
    const { c, avance } = banc();
    const perime = c.demander("pc1", "a");
    avance(CONFIRME_MS + 1);
    expect(c.consommer("pc1", "a", perime)).toBe(false);
    const autre = c.demander("pc1", "a");
    expect(c.consommer("pc2", "a", autre)).toBe(false);
    expect(c.consommer("pc1", "a", autre)).toBe(false);
    const action = c.demander("pc1", "a");
    expect(c.consommer("pc1", "b", action)).toBe(false);
    expect(c.consommer("pc1", "a", action)).toBe(false);
    for (const faux of ["", "x", "A".repeat(32), undefined, 12, null, {}]) expect(c.consommer("pc1", "a", faux)).toBe(false);
    // Juste avant la fin : encore bon.
    const bon = c.demander("pc1", "a");
    avance(CONFIRME_MS - 1);
    expect(c.consommer("pc1", "a", bon)).toBe(true);
  });

  it("borné : huit jetons en attente par appareil (le plus ancien tombe), et l'horloge qui recule ne prolonge rien", () => {
    const { c, avance } = banc();
    const premiers = Array.from({ length: 9 }, () => c.demander("pc1", "a"));
    expect(c.consommer("pc1", "a", premiers[0])).toBe(false);
    expect(c.consommer("pc1", "a", premiers[8])).toBe(true);
    expect(c.taille).toBeLessThanOrEqual(8);
    const j = c.demander("pc2", "a");
    avance(-5_000);
    expect(c.consommer("pc2", "a", j)).toBe(false);
  });
});
