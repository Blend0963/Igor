import { describe, it, expect } from "vitest";
import { DUREE_JETON_MS, JetonsAction, memeActeur, type Acteur } from "./actions.js";

const mur: Acteur = { porte: "mur", personne: "maison", role: "mur", appareil: "dev1" };

describe("les jetons d'action", () => {
  it("fabrique un jeton de 128 bits, lisible deux minutes", () => {
    let t = 1_000;
    const j = new JetonsAction(() => t);
    const jeton = j.creer({ acteur: mur, libelle: "Allumer", outil: "call_service", arguments: { domain: "light", service: "turn_on", entity_id: ["light.a"] } });
    expect(jeton).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(j.lire(jeton)?.outil).toBe("call_service");
    t += DUREE_JETON_MS;
    expect(j.lire(jeton)).toBeUndefined();
  });

  it("garde une copie des arguments (le modèle ne peut plus les changer)", () => {
    const j = new JetonsAction();
    const args = { domain: "light", service: "turn_on", entity_id: ["light.a"] };
    const jeton = j.creer({ acteur: mur, libelle: "x", outil: "call_service", arguments: args });
    args.entity_id.push("lock.porte");
    expect(j.lire(jeton)!.arguments.entity_id).toEqual(["light.a"]);
  });

  it("un jeton unique est consommé, un répétable reste", () => {
    const j = new JetonsAction();
    const u = j.creer({ acteur: mur, libelle: "x", outil: "o", arguments: {} });
    const r = j.creer({ acteur: mur, libelle: "x", outil: "o", arguments: {}, usage: "repetable" });
    j.consommer(u);
    j.consommer(r);
    expect(j.lire(u)).toBeUndefined();
    expect(j.lire(r)).toBeDefined();
  });

  it("refuse un jeton mal formé ou inconnu", () => {
    const j = new JetonsAction();
    expect(j.lire("abc")).toBeUndefined();
    expect(j.lire("A".repeat(22))).toBeUndefined();
    expect(j.lire({})).toBeUndefined();
  });

  it("un jeton ne vaut que pour son acteur", () => {
    expect(memeActeur(mur, { ...mur })).toBe(true);
    expect(memeActeur(mur, { ...mur, appareil: "dev2" })).toBe(false);
    expect(memeActeur(mur, { ...mur, porte: "app" })).toBe(false);
    const site: Acteur = { porte: "site", personne: "alice", role: "famille" };
    expect(memeActeur(site, { ...site })).toBe(true);
    expect(memeActeur(site, { ...site, personne: "bob" })).toBe(false);
  });
});
