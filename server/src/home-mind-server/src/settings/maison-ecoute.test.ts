import { describe, expect, it } from "vitest";
import { REGLAGES, verifierValeur } from "./schema.js";

describe("les réglages de la maison qui écoute", () => {
  it("existent, arrêtés par défaut, seuils de départ", () => {
    const par = new Map(REGLAGES.map((r) => [r.cle, r]));
    expect(par.get("reconnaissance_voix")?.defaut).toBe(false);
    expect(par.get("ordres_sans_nom")?.defaut).toBe(false);
    expect(par.get("locuteur_seuil_haut")?.defaut).toBe(0.45);
    expect(par.get("locuteur_seuil_bas")?.defaut).toBe(0.35);
    expect(par.get("locuteur_seuil_ordres")?.defaut).toBe(0.5);
    expect(par.get("lumieres_exclues")?.env).toBe("LUMIERES_EXCLUES");
    expect(par.has("alarme_entite") && par.has("alarme_camera")).toBe(true);
  });

  it("valeurs vérifiées", () => {
    expect(verifierValeur("locuteur_seuil_haut", 0.6).ok).toBe(true);
    expect(verifierValeur("locuteur_seuil_haut", 1.5).ok).toBe(false);
    expect(verifierValeur("alarme_camera", "camera.entree").ok).toBe(true);
    expect(verifierValeur("alarme_camera", "../api").ok).toBe(false);
    expect(verifierValeur("alarme_entite", "alarm_control_panel.maison").ok).toBe(true);
    expect(verifierValeur("alarme_entite", "light.salon").ok).toBe(false);
    expect(verifierValeur("lumieres_exclues", ["light.guirlande", "light.led_*"]).ok).toBe(true);
  });
});
