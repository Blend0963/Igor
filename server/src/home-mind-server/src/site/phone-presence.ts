/**
 * The phone's triggers as Home Assistant entities: `binary_sensor.igor_telephone_<nom>`,
 * written through Home Assistant's REST states API (HomeAssistantClient.setState).
 * Such a state lives until Home Assistant restarts; the phone's next trigger
 * writes it again. Automations and Igor's tasks start from these entities.
 */

import type { Declencheur } from "./phone-actions.js";

const SENSORS: Record<Declencheur, { friendly_name: string; device_class: string; icon: string }> = {
  voiture: { friendly_name: "Téléphone en voiture", device_class: "presence", icon: "mdi:car" },
  chargeur: { friendly_name: "Téléphone en charge", device_class: "plug", icon: "mdi:power-plug" },
  wifi_maison: { friendly_name: "Téléphone sur le Wi-Fi de la maison", device_class: "connectivity", icon: "mdi:wifi" },
  maison: { friendly_name: "Téléphone à la maison", device_class: "presence", icon: "mdi:home" },
};

export function phoneTriggerEntity(nom: Declencheur): string {
  return `binary_sensor.igor_telephone_${nom}`;
}

/** Writes a trigger's state in Home Assistant. */
export async function publishPhoneTrigger(ha: { setState(entityId: string, state: string, attributes?: Record<string, unknown>): Promise<void> }, nom: Declencheur, actif: boolean): Promise<void> {
  await ha.setState(phoneTriggerEntity(nom), actif ? "on" : "off", { ...SENSORS[nom] });
}
