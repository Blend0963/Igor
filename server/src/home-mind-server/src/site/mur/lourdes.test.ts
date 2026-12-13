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
    expect(q("scene.turn_on", "scene.cinema")).toBeUndefined();
  });

  it("le nom de Home Assistant est préféré à l'identifiant", () => {
    expect(questionLourde({ service: "lock.unlock", entites: ["lock.entree"], nom: () => "Porte d'entrée" })).toBe("Ouvrir « Porte d'entrée » ?");
  });
});
