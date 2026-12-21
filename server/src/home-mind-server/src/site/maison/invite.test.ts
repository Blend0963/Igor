import { describe, expect, it } from "vitest";
import { ModeInvite } from "./invite.js";

describe("le mode invité", () => {
  it("le mur l'active, ne le désactive jamais ; le téléphone fait les deux", () => {
    const vus: boolean[] = [];
    const m = new ModeInvite({ now: () => 5, surChangement: (a) => vus.push(a) });
    expect(m.actif()).toBe(false);
    expect(m.regler(true, "mur")).toEqual({ ok: true, actif: true });
    expect(m.regler(false, "mur")).toEqual({ ok: false, erreur: "seul_le_telephone" });
    expect(m.actif()).toBe(true);
    expect(m.regler(false, "telephone")).toEqual({ ok: true, actif: false });
    expect(vus).toEqual([true, false]);
    // Sans changement : rien d'annoncé.
    m.regler(false, "telephone");
    expect(vus).toEqual([true, false]);
  });

  it("l'état se garde (redémarrage)", () => {
    const a = new ModeInvite();
    a.regler(true, "telephone");
    expect(new ModeInvite({ depart: a.exporter() }).actif()).toBe(true);
    expect(new ModeInvite({ depart: { actif: "oui" } as never }).actif()).toBe(false);
  });
});
