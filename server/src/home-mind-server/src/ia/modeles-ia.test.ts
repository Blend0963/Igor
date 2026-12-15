import { describe, expect, it } from "vitest";
import { lireModeles, roleEffectif } from "./modeles-ia.js";
import { verifierValeur, reglage } from "../settings/schema.js";

const lecteur = (v: Record<string, unknown>) => (cle: string) => v[cle];

describe("les réglages Modèles d'IA", () => {
  it("les réglages du contrat, avec leurs défauts", () => {
    expect(reglage("ia_mode")?.defaut).toBe("sur_mesure");
    expect(reglage("ia_role_voix")?.defaut).toBe("local");
    expect(reglage("ia_role_fils")?.defaut).toBe("en_ligne");
    expect(reglage("ia_role_code")?.defaut).toBe("en_ligne");
    expect(reglage("ia_role_recherche")?.defaut).toBe("local");
    expect(verifierValeur("ia_mode", "tout").ok).toBe(false);
    expect(verifierValeur("ia_role_code", "local").ok).toBe(false);
    expect(verifierValeur("ia_role_voix", "en_ligne").ok).toBe(true);
    expect(verifierValeur("pilote_url", "http://192.168.1.40:8190").ok).toBe(true);
    expect(verifierValeur("pilote_url", "http://pilote.example.org").ok).toBe(false);
  });

  it("sur mesure : chaque rôle suit son réglage (défauts sinon)", () => {
    const l = lecteur({});
    expect(lireModeles(l)).toEqual({ mode: "sur_mesure", roles: { voix: "local", fils: "en_ligne", code: "en_ligne", recherche: "local" } });
    expect(roleEffectif(lecteur({ ia_role_voix: "en_ligne" }), "voix")).toBe("en_ligne");
  });

  it("tout local / tout en ligne l'emportent ; le code reste en ligne", () => {
    const local = lecteur({ ia_mode: "local", ia_role_fils: "en_ligne" });
    expect(roleEffectif(local, "fils")).toBe("local");
    expect(roleEffectif(local, "code")).toBe("en_ligne");
    const enLigne = lecteur({ ia_mode: "en_ligne", ia_role_voix: "local" });
    expect(roleEffectif(enLigne, "voix")).toBe("en_ligne");
    expect(roleEffectif(enLigne, "recherche")).toBe("en_ligne");
  });

  it("une valeur inattendue lue revient au défaut", () => {
    expect(roleEffectif(lecteur({ ia_mode: "n'importe", ia_role_voix: 3 }), "voix")).toBe("local");
  });
});
