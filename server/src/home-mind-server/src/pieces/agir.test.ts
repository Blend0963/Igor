import { describe, it, expect, vi } from "vitest";
import { actionPermise, cibleDeLAction, executerAction, lireAppel, serviceQuiRemet, type DroitsAction } from "./agir.js";

const tout: DroitsAction = { peutAppeler: () => true, son: true };
const rien: DroitsAction = { peutAppeler: () => false, son: false };

describe("ce qu'un bouton ⚡ peut lancer", () => {
  it("lit un appel de service bien formé", () => {
    expect(lireAppel({ domain: "light", service: "turn_on", entity_id: ["light.a"], data: { brightness: 10 } })).toEqual({ service: "light.turn_on", entites: ["light.a"], data: { brightness: 10 } });
  });

  it("refuse ce qu'aucun bouton ne lance, quel que soit le rôle", () => {
    for (const [domain, service] of [["update", "install"], ["hassio", "host_reboot"], ["homeassistant", "stop"], ["shell_command", "x"], ["recorder", "purge"]]) {
      expect(lireAppel({ domain, service, entity_id: ["light.a"] })).toBeUndefined();
    }
    expect(lireAppel({ domain: "light", service: "turn_on", entity_id: ["update.x"] })).toBeUndefined();
  });

  it("refuse une cible cachée dans data et un appel sans entité", () => {
    expect(lireAppel({ domain: "light", service: "turn_on", entity_id: ["light.a"], data: { area_id: "salon" } })).toBeUndefined();
    expect(lireAppel({ domain: "light", service: "turn_on", entity_id: ["light.a"], data: { target: {} } })).toBeUndefined();
    expect(lireAppel({ domain: "light", service: "turn_on" })).toBeUndefined();
  });

  it("revérifie le droit du rôle", () => {
    const args = { domain: "light", service: "turn_on", entity_id: ["light.a"] };
    expect(actionPermise("call_service", args, tout)).toBe(true);
    expect(actionPermise("call_service", args, rien)).toBe(false);
    expect(actionPermise("regler_son", {}, rien)).toBe(false);
    expect(actionPermise("inconnu", {}, tout)).toBe(false);
  });

  it("annuler ne remet que des états on/off, ouvert/fermé", () => {
    expect(serviceQuiRemet({ entite: "light.a", etat: "off" })).toBe("light.turn_off");
    expect(serviceQuiRemet({ entite: "cover.v", etat: "closed" })).toBe("cover.close_cover");
    expect(serviceQuiRemet({ entite: "lock.p", etat: "unlocked" })).toBeUndefined();
    expect(actionPermise("annuler", { etats: [{ entite: "lock.p", etat: "unlocked" }] }, tout)).toBe(false);
    expect(actionPermise("annuler", { etats: [{ entite: "light.a", etat: "off" }] }, tout)).toBe(true);
    // I-a : une remise lourde (éteindre une VM, ouvrir le portail) n'est jamais un « Annuler » d'un toucher.
    expect(actionPermise("annuler", { etats: [{ entite: "switch.vm_igor", etat: "off" }] }, tout)).toBe(false);
    expect(actionPermise("annuler", { etats: [{ entite: "light.a", etat: "off" }, { entite: "cover.portail", etat: "open" }] }, tout)).toBe(false);
  });

  it("exécute l'appel tel qu'il a été relu", async () => {
    const appeler = vi.fn().mockResolvedValue([]);
    const r = await executerAction("call_service", { domain: "light", service: "turn_on", entity_id: "light.a, light.b" }, { appeler });
    expect(r).toEqual({ ok: true, entites: ["light.a", "light.b"] });
    expect(appeler).toHaveBeenCalledWith("light", "turn_on", ["light.a", "light.b"], {});
    expect(cibleDeLAction("call_service", { domain: "lock", service: "unlock", entity_id: ["lock.p"] })).toEqual({ service: "lock.unlock", entites: ["lock.p"] });
  });

  it("annuler remet chaque entité", async () => {
    const appeler = vi.fn().mockResolvedValue([]);
    await executerAction("annuler", { etats: [{ entite: "light.a", etat: "off" }, { entite: "cover.v", etat: "open" }] }, { appeler });
    expect(appeler.mock.calls).toEqual([["light", "turn_off", ["light.a"], {}], ["cover", "open_cover", ["cover.v"], {}]]);
  });
});
