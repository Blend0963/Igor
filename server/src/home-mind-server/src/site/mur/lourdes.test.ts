import { describe, expect, it } from "vitest";
import { questionLourde } from "./lourdes.js";

const q = (service: string, ...entites: string[]) => questionLourde({ service, entites });

describe("les actions lourdes (§ 8)", () => {
  it("les serrures et l'alarme demandent toujours une confirmation", () => {
    expect(q("lock.unlock", "lock.entree")).toBe("Ouvrir « lock.entree » ?");
    expect(q("lock.lock", "lock.entree")).toBe("Verrouiller « lock.entree » ?");
    expect(q("alarm_control_panel.alarm_disarm", "alarm_control_panel.maison")).toBe("Désarmer « alarm_control_panel.maison » ?");
    expect(q("alarm_control_panel.alarm_arm_away", "alarm_control_panel.maison")).toBeDefined();
  });

  it("le portail et le garage aussi", () => {
    expect(q("cover.open_cover", "cover.portail")).toBeDefined();
    expect(q("cover.close_cover", "cover.porte_de_garage")).toBeDefined();
    expect(q("switch.turn_on", "switch.garage")).toBeDefined();
  });

  it("redémarrer ou arrêter une machine, un conteneur, le pare-feu, l'hyperviseur", () => {
    expect(q("button.press", "button.opnsense_reboot")).toBe("Appuyer sur « button.opnsense_reboot » ?");
    expect(q("button.press", "button.vm_101_shutdown")).toBeDefined();
    expect(q("switch.turn_off", "switch.docker_jellyfin")).toBeDefined();
    expect(q("switch.turn_off", "switch.vm_igor")).toBe("Couper « switch.vm_igor » ?");
    expect(q("proxmoxve.reboot", "sensor.node")).toBeDefined();
  });

  it("couper une interface ou une passerelle, désactiver une règle", () => {
    expect(q("switch.turn_off", "switch.opnsense_interface_wan")).toBeDefined();
    expect(q("switch.turn_off", "switch.passerelle_4g")).toBeDefined();
    expect(q("switch.turn_off", "switch.regle_invites")).toBeDefined();
  });

  it("le reste agit au premier toucher", () => {
    expect(q("light.turn_off", "light.salon")).toBeUndefined();
    expect(q("light.turn_on", "light.salon")).toBeUndefined();
    expect(q("cover.close_cover", "cover.volet_salon")).toBeUndefined();
    expect(q("media_player.media_pause", "media_player.tele")).toBeUndefined();
    expect(q("switch.turn_on", "switch.vm_igor")).toBeUndefined();
    expect(q("homeassistant.turn_on", "light.salon")).toBeUndefined();
    expect(q("button.press", "button.cafe")).toBeUndefined();
    expect(q("opnsense.get_status")).toBeUndefined();
  });

  it("les motifs portail, garage, machine et réseau valent quel que soit le domaine du service", () => {
    expect(q("homeassistant.turn_on", "cover.portail")).toBeDefined();
    expect(q("homeassistant.toggle", "switch.garage")).toBeDefined();
    expect(q("input_boolean.turn_on", "input_boolean.portail_ouvert")).toBeDefined();
    expect(q("homeassistant.turn_off", "switch.vm_igor")).toBeDefined();
    expect(q("homeassistant.toggle", "switch.opnsense_interface_wan")).toBeDefined();
    expect(q("homeassistant.unlock", "lock.entree")).toBeDefined();
    // Une lampe du garage reste ordinaire.
    expect(q("light.turn_on", "light.garage")).toBeUndefined();
  });

  it("scripts, scènes, automatisations, nives et opnsense sont lourds", () => {
    // Une scène reste lourde pour un tour d'Igor, une pièce ou une porte signée (C-1).
    expect(q("scene.turn_on", "scene.cinema")).toBeDefined();
    expect(q("scene.apply", "scene.cinema")).toBeDefined();
    // Au toucher de la personne sur une tuile : lancer une scène agit tout de suite, rien d'autre.
    const t = (service: string, ...entites: string[]) => questionLourde({ service, entites, toucher: true });
    expect(t("scene.turn_on", "scene.cinema")).toBeUndefined();
    expect(t("scene.apply", "scene.cinema")).toBeDefined();
    expect(t("scene.create", "scene.cinema")).toBeDefined();
    expect(t("scene.turn_on", "scene.cinema", "script.tout")).toBeDefined();
    expect(t("scene.turn_on")).toBeDefined();
    expect(t("script.turn_on", "script.tout_eteindre")).toBeDefined();
    expect(questionLourde({ service: "scene.turn_on", entites: ["scene.cinema"], toucher: true, protegees: new Set(["scene.cinema"]) })).toBeDefined();
    expect(q("script.turn_on", "script.tout_eteindre")).toBeDefined();
    expect(q("script.tout_eteindre")).toBeDefined();
    expect(q("script.toggle", "script.x")).toBeDefined();
    expect(q("automation.trigger", "automation.a")).toBeDefined();
    expect(q("automation.turn_on", "automation.a")).toBeDefined();
    expect(q("automation.turn_off", "automation.a")).toBeDefined();
    expect(q("nives.disarm")).toBeDefined();
    expect(q("nives.dns_rule")).toBeDefined();
    expect(q("nives.unlock_screen")).toBeDefined();
    expect(q("opnsense.reload_interface")).toBeDefined();
    expect(q("opnsense.start_service")).toBeDefined();
  });

  it("un bouton dont l'identifiant dit désactiver, supprimer, redémarrer ou arrêter", () => {
    for (const id of ["button.regle_disable", "button.x_delete", "button.nas_reboot", "button.app_restart", "button.pc_shutdown", "button.job_stop"]) {
      expect(q("button.press", id), id).toBeDefined();
      expect(q("homeassistant.press", id), id).toBeDefined();
    }
  });

  it("I-b : remettre à zéro, suspendre, hiberner, mettre en pause une machine ; tout groupe", () => {
    expect(q("button.press", "button.vm_101_reset")).toBeDefined();
    expect(q("button.press", "button.pc_suspend")).toBeDefined();
    expect(q("button.press", "button.pc_hibernate")).toBeDefined();
    expect(q("button.press", "button.lxc_200_pause")).toBeDefined();
    expect(q("proxmoxve.suspend", "sensor.node")).toBeDefined();
    expect(q("docker.pause", "switch.docker_jellyfin")).toBeDefined();
    expect(q("switch.reset", "switch.vm_igor")).toBeDefined();
    expect(q("homeassistant.turn_off", "group.tout")).toBeDefined();
    expect(q("group.set", "group.lumieres")).toBeDefined();
    expect(q("light.turn_on", "group.lumieres")).toBeDefined();
    // La pause d'un lecteur reste ordinaire.
    expect(q("media_player.media_pause", "media_player.tele")).toBeUndefined();
  });

  it("toute entité de DEVICE_PROTECTED_ENTITIES est lourde", () => {
    const protegees = new Set(["input_boolean.alarme_maison"]);
    expect(questionLourde({ service: "input_boolean.turn_off", entites: ["input_boolean.alarme_maison"], protegees })).toBeDefined();
    expect(questionLourde({ service: "input_boolean.turn_off", entites: ["input_boolean.autre"], protegees })).toBeUndefined();
  });

  it("le nom de Home Assistant est préféré à l'identifiant", () => {
    expect(questionLourde({ service: "lock.unlock", entites: ["lock.entree"], nom: () => "Porte d'entrée" })).toBe("Ouvrir « Porte d'entrée » ?");
  });
});
