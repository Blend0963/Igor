import { afterEach, describe, expect, it, vi } from "vitest";
import { adresseMaison, oublierAdresseAuto, rafraichirAdresseAuto, sectionMaison, sectionMaisonParole } from "./maison-adresse.js";

const zone = { entity_id: "zone.home", state: "0", attributes: { latitude: 48.81234, longitude: 2.12345 } };

afterEach(() => oublierAdresseAuto());

describe("l'adresse de la maison", () => {
  it("prend le réglage d'abord, nettoyé", () => {
    expect(adresseMaison({ HOME_ADDRESS: "  12 rue des Lilas,\u0007 78000 Versailles  " })).toBe("12 rue des Lilas, 78000 Versailles");
  });

  it("sans réglage ni carte : rien", () => {
    expect(adresseMaison({})).toBeUndefined();
  });

  it("sans réglage : la rue et la ville de l'épingle, lues par car_limit au dix-millième", async () => {
    const internal = vi.fn(async () => ({ status: 200, body: { enabled: true, ok: true, street: "Rue des Lilas", town: "Versailles" } }));
    await rafraichirAdresseAuto({ geo: { enabled: true, internal } as never, etats: async () => [zone] as never });
    expect(internal).toHaveBeenCalledWith("POST", "/geo/call/car_limit", "maison:adresse", { latitude: 48.8123, longitude: 2.1235 });
    expect(adresseMaison({})).toBe("Rue des Lilas, Versailles");
    // Le réglage garde la priorité.
    expect(adresseMaison({ HOME_ADDRESS: "Chez moi" })).toBe("Chez moi");
  });

  it("une panne d'igor-geo ou une réponse illisible ne pose rien", async () => {
    await rafraichirAdresseAuto({ geo: { enabled: true, internal: async () => { throw new Error("x"); } } as never, etats: async () => [zone] as never });
    expect(adresseMaison({})).toBeUndefined();
    await rafraichirAdresseAuto({ geo: { enabled: true, internal: async () => ({ status: 200, body: { enabled: false } }) } as never, etats: async () => [zone] as never });
    expect(adresseMaison({})).toBeUndefined();
    await rafraichirAdresseAuto({ geo: { enabled: true, internal: async () => ({ status: 200, body: { ok: true, street: "<script>", town: "" } }) } as never, etats: async () => [zone] as never });
    expect(adresseMaison({})).toBe("script");
  });

  it("n'appelle rien quand le réglage est posé ou que la maison est inconnue", async () => {
    const internal = vi.fn();
    await rafraichirAdresseAuto({ geo: { enabled: true, internal } as never, etats: async () => [] as never, env: { HOME_ADDRESS: "Chez moi" } });
    await rafraichirAdresseAuto({ geo: { enabled: true, internal } as never, etats: async () => [] as never, env: {} });
    expect(internal).not.toHaveBeenCalled();
  });
});

describe("la consigne", () => {
  it("donne l'adresse et la règle du point de départ aux modèles en ligne", () => {
    const s = sectionMaison({ HOME_ADDRESS: "12 rue des Lilas, Versailles" });
    expect(s).toContain("12 rue des Lilas, Versailles");
    expect(s).toMatch(/starts from home/i);
    expect(s).toMatch(/never assume/i);
    expect(s).toContain("trajet");
    expect(s).toContain("horaires");
  });

  it("sans adresse connue, la règle reste (les outils savent où est la maison)", () => {
    const s = sectionMaison({});
    expect(s).toMatch(/starts from home/i);
    expect(s).not.toContain("Address");
  });

  it("la parole entraînée reçoit la même chose en français", () => {
    const s = sectionMaisonParole({ HOME_ADDRESS: "12 rue des Lilas, Versailles" });
    expect(s).toContain("## Maison");
    expect(s).toContain("12 rue des Lilas, Versailles");
    expect(s).toMatch(/depuis la maison/);
  });
});
