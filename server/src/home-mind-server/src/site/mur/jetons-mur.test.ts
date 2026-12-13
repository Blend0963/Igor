import { describe, expect, it } from "vitest";
import { JetonsFiche, jetonFiche, FICHES } from "./jetons-mur.js";

describe("les jetons de fiche", () => {
  it("opaques (22 caractères), liés à l'appareil, 10 minutes", () => {
    let t = 1000;
    const f = new JetonsFiche(() => t);
    const j = f.creer("mur1", "switch.vm_101");
    expect(j).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(j).not.toContain("vm_101");
    expect(f.lire(j, "mur1")).toEqual({ entite: "switch.vm_101" });
    expect(f.lire(j, "mur2")).toBeUndefined();
    t += 10 * 60_000 - 1;
    expect(f.lire(j, "mur1")).toBeTruthy();
    t += 2;
    expect(f.lire(j, "mur1")).toBeUndefined();
    expect(f.taille).toBe(0);
  });

  it("deux jetons pour la même entité sont différents ; le magasin est borné", () => {
    const f = new JetonsFiche(() => 0);
    expect(f.creer("a", "light.x")).not.toBe(f.creer("a", "light.x"));
    for (let i = 0; i < 3000; i++) f.creer("a", `light.x${i}`);
    expect(f.taille).toBeLessThanOrEqual(2000);
  });

  it("un mur qui en émet beaucoup n'expulse pas les jetons des autres (plafond par appareil, M-5)", async () => {
    const { FICHES_PAR_APPAREIL, FICHES_MAX } = await import("./jetons-mur.js");
    expect(FICHES_PAR_APPAREIL).toBe(200);
    const f = new JetonsFiche(() => 0);
    const b = f.creer("murB", "light.b");
    const premier = f.creer("murA", "light.a0");
    for (let i = 1; i < FICHES_MAX + 500; i++) f.creer("murA", `light.a${i}`);
    expect(f.lire(b, "murB")).toEqual({ entite: "light.b" });
    // Le mur A a perdu ses plus anciens, jamais ceux de B.
    expect(f.lire(premier, "murA")).toBeUndefined();
    expect(f.taille).toBe(201);
  });

  it("jetonFiche fabrique dans le magasin commun", () => {
    const j = jetonFiche("mur1", "light.salon");
    expect(FICHES.lire(j, "mur1")).toEqual({ entite: "light.salon" });
  });
});
