import { describe, expect, it } from "vitest";
import { phoneTriggerEntity, publishPhoneTrigger } from "./phone-presence.js";

describe("the phone's triggers in Home Assistant", () => {
  it("one binary sensor per trigger, named in French, with its class", async () => {
    const written: Array<[string, string, Record<string, unknown>]> = [];
    const ha = { setState: async (id: string, state: string, attributes: Record<string, unknown> = {}) => { written.push([id, state, attributes]); } };
    await publishPhoneTrigger(ha, "voiture", true);
    await publishPhoneTrigger(ha, "chargeur", false);
    await publishPhoneTrigger(ha, "wifi_maison", true);
    await publishPhoneTrigger(ha, "maison", false);
    expect(written).toEqual([
      ["binary_sensor.igor_telephone_voiture", "on", { friendly_name: "Téléphone en voiture", device_class: "presence", icon: "mdi:car" }],
      ["binary_sensor.igor_telephone_chargeur", "off", { friendly_name: "Téléphone en charge", device_class: "plug", icon: "mdi:power-plug" }],
      ["binary_sensor.igor_telephone_wifi_maison", "on", { friendly_name: "Téléphone sur le Wi-Fi de la maison", device_class: "connectivity", icon: "mdi:wifi" }],
      ["binary_sensor.igor_telephone_maison", "off", { friendly_name: "Téléphone à la maison", device_class: "presence", icon: "mdi:home" }],
    ]);
    expect(phoneTriggerEntity("voiture")).toBe("binary_sensor.igor_telephone_voiture");
  });
});
