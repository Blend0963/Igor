import { describe, expect, it } from "vitest";
import { reglagesIaDepuisEnv, roleEffectif } from "./ia-roles.js";

describe("roleEffectif", () => {
  it("sans réglage : voix et recherche en local, fils et code en ligne", () => {
    expect(roleEffectif({}, "voix")).toBe("local");
    expect(roleEffectif({}, "recherche")).toBe("local");
    expect(roleEffectif({}, "fils")).toBe("en_ligne");
    expect(roleEffectif({}, "code")).toBe("en_ligne");
  });
  it("sur mesure : lit chaque rôle", () => {
    const r = { ia_mode: "sur_mesure", ia_role_voix: "en_ligne", ia_role_fils: "local" };
    expect(roleEffectif(r, "voix")).toBe("en_ligne");
    expect(roleEffectif(r, "fils")).toBe("local");
  });
  it("le mode « local » ou « en_ligne » l'emporte sur les rôles", () => {
    expect(roleEffectif({ ia_mode: "local", ia_role_voix: "en_ligne" }, "voix")).toBe("local");
    expect(roleEffectif({ ia_mode: "local" }, "fils")).toBe("local");
    expect(roleEffectif({ ia_mode: "en_ligne", ia_role_voix: "local" }, "voix")).toBe("en_ligne");
  });
  it("le code reste en ligne, même tout en local", () => {
    expect(roleEffectif({ ia_mode: "local" }, "code")).toBe("en_ligne");
    expect(roleEffectif({ ia_role_code: "local" }, "code")).toBe("en_ligne");
  });
  it("une valeur inconnue vaut le défaut", () => {
    expect(roleEffectif({ ia_mode: "n'importe", ia_role_voix: "nuage" }, "voix")).toBe("local");
  });
  it("lit l'environnement posé par les réglages", () => {
    expect(roleEffectif(reglagesIaDepuisEnv({ IA_MODE: "sur_mesure", IA_ROLE_VOIX: "en_ligne" }), "voix")).toBe("en_ligne");
    expect(roleEffectif(reglagesIaDepuisEnv({}), "voix")).toBe("local");
  });
});
