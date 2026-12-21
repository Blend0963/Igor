import { describe, expect, it } from "vitest";
import { EtatDiscussion, ORDRE_MS, PRESENTE_MS } from "./discussion.js";

function horloge(t0 = 1_000_000) {
  let t = t0;
  return { now: () => t, avancer: (ms: number) => { t += ms; } };
}

describe("EtatDiscussion", () => {
  it("sans oreille : absente, pas en discussion", () => {
    const e = new EtatDiscussion(horloge().now);
    expect(e.lire()).toEqual({ presente: false, actif: false });
    expect(e.presente()).toBe(false);
  });

  it("l'ordre du mur part à l'oreille jusqu'à ce qu'elle dise l'avoir pris", () => {
    const h = horloge();
    const e = new EtatDiscussion(h.now);
    const id = e.demander(true, "mur");
    expect(e.rapporter({ actif: false, resteS: 0 })).toEqual({ id, actif: true, source: "mur" });
    expect(e.rapporter({ actif: true, resteS: 120 })).toEqual({ id, actif: true, source: "mur" });
    expect(e.rapporter({ actif: true, resteS: 120, vu: id })).toBeNull();
  });

  it("un ordre non pris se périme", () => {
    const h = horloge();
    const e = new EtatDiscussion(h.now);
    e.demander(true, "igor");
    h.avancer(ORDRE_MS + 1);
    expect(e.rapporter({ actif: false, resteS: 0 })).toBeNull();
  });

  it("le dernier ordre gagne", () => {
    const e = new EtatDiscussion(horloge().now);
    e.demander(true, "mur");
    const id = e.demander(false, "igor");
    expect(e.rapporter({ actif: true, resteS: 100 })).toEqual({ id, actif: false, source: "igor" });
  });

  it("le mur montre l'état rapporté et sa fin prévue", () => {
    const h = horloge();
    const e = new EtatDiscussion(h.now);
    e.rapporter({ actif: true, resteS: 90 });
    expect(e.lire()).toEqual({ presente: true, actif: true, jusqua: h.now() + 90_000 });
  });

  it("la fin de la discussion garde sa cause", () => {
    const h = horloge();
    const e = new EtatDiscussion(h.now);
    e.rapporter({ actif: true, resteS: 90 });
    h.avancer(2000);
    e.rapporter({ actif: false, resteS: 0, fin: "silence" });
    expect(e.lire()).toEqual({ presente: true, actif: false, fin: { raison: "silence", a: h.now() } });
  });

  it("une oreille muette est absente, et sa discussion avec elle", () => {
    const h = horloge();
    const e = new EtatDiscussion(h.now);
    e.rapporter({ actif: true, resteS: 120 });
    h.avancer(PRESENTE_MS + 1);
    expect(e.lire().presente).toBe(false);
    expect(e.lire().actif).toBe(false);
  });

  it("un reste hors bornes est borné ; un reste nul n'est pas une discussion", () => {
    const h = horloge();
    const e = new EtatDiscussion(h.now);
    e.rapporter({ actif: true, resteS: 10_000 });
    expect(e.lire().jusqua).toBe(h.now() + 300_000);
    e.rapporter({ actif: true, resteS: 0 });
    expect(e.lire().actif).toBe(false);
  });
  it("après un redémarrage du cœur, un ordre neuf passe encore ce que l'oreille a déjà vu", () => {
    const avant = new EtatDiscussion(() => 1_000_000);
    avant.demander(true, "mur");
    avant.demander(false, "mur");
    const vu = avant.demander(true, "igor");
    const apres = new EtatDiscussion(() => 1_000_000 + 30_000);
    apres.rapporter({ actif: false, resteS: 0, vu });
    const id = apres.demander(true, "mur");
    expect(id).toBeGreaterThan(vu);
    expect(apres.rapporter({ actif: false, resteS: 0, vu })).toMatchObject({ id, actif: true, source: "mur" });
  });
  it("deux ordres de la même milliseconde ont deux ids croissants", () => {
    const e = new EtatDiscussion(() => 5_000);
    const a = e.demander(true, "mur");
    expect(e.demander(false, "mur")).toBeGreaterThan(a);
  });
});
