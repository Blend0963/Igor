import { describe, it, expect } from "vitest";
import { resolvePerson, readHaPeople } from "./person.js";

/** Un magasin de réglages minimal (celui du lot R donne la même lecture : getSetting(cle)). */
const store = (valeurs: Record<string, unknown>) => (cle: string) => valeurs[cle];

describe("resolvePerson (une seule mémoire)", () => {
  const settings = store({ proprietaire: "alice", ha_personnes: { "ha-user-bob": "bob" } });

  it("« default » (satellite, automatisation) → le propriétaire", () => {
    expect(resolvePerson("default", settings)).toBe("alice");
  });

  it("sans utilisateur → le propriétaire", () => {
    expect(resolvePerson(undefined, settings)).toBe("alice");
    expect(resolvePerson("", settings)).toBe("alice");
  });

  it("un utilisateur HA réglé → sa personne", () => {
    expect(resolvePerson("ha-user-bob", settings)).toBe("bob");
  });

  it("un utilisateur HA inconnu → le propriétaire", () => {
    expect(resolvePerson("ha-user-inconnu", settings)).toBe("alice");
  });

  it("propriétaire non réglé → null (la route répond 503)", () => {
    expect(resolvePerson("default", store({}))).toBeNull();
    expect(resolvePerson("ha-user-bob", store({ proprietaire: "  ", ha_personnes: { "ha-user-bob": "bob" } }))).toBeNull();
  });

  it("accepte aussi un objet { get(cle) }", () => {
    expect(resolvePerson("default", { get: (cle: string) => (cle === "proprietaire" ? "alice" : undefined) })).toBe("alice");
  });

  it("un réglage qui lève une erreur ne fait rien tomber : null", () => {
    expect(resolvePerson("default", () => { throw new Error("illisible"); })).toBeNull();
  });
});

describe("readHaPeople (formes de la liste ha_personnes)", () => {
  it("objet, liste d'objets, liste de lignes, texte JSON", () => {
    expect(readHaPeople({ a1: "bob" }).get("a1")).toBe("bob");
    expect(readHaPeople([{ ha: "a1", personne: "bob" }]).get("a1")).toBe("bob");
    expect(readHaPeople([{ utilisateur: "a1", personne: "bob" }]).get("a1")).toBe("bob");
    expect(readHaPeople(["a1 = bob", "a2 → carole", "a3: dan"])).toEqual(new Map([["a1", "bob"], ["a2", "carole"], ["a3", "dan"]]));
    expect(readHaPeople('{"a1":"bob"}').get("a1")).toBe("bob");
  });

  it("une liste illisible veut dire « rien », jamais « tout »", () => {
    expect(readHaPeople(42).size).toBe(0);
    expect(readHaPeople("pas du json").size).toBe(0);
    expect(readHaPeople(null).size).toBe(0);
    // Une personne au nom impossible (espace, barre, trop long) est ignorée.
    expect(readHaPeople({ a1: "bo b", a2: "../x", a3: "x".repeat(65) }).size).toBe(0);
  });

  it("« default » ne peut pas être redirigé : c'est toujours le propriétaire", () => {
    const settings = store({ proprietaire: "alice", ha_personnes: { default: "bob" } });
    expect(resolvePerson("default", settings)).toBe("alice");
  });
});
