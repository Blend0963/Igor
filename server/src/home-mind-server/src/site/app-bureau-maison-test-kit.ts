/** Pour les essais de la fenêtre « Maison » du PC : une maison inventée, des rôles, un faux Home Assistant. */
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { AppOptions } from "./app-router.js";
import type { PersoMaison } from "./mur/maison-perso.js";

const TOUT = [{ services: ["*"], entities: ["*"], bare: true }];
export const ROLES_MAISON = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], call: TOUT, phone: "tout", disarm: true },
  { name: "pc", device: true, bureau: true, admin: true, talk: true, read: ["*"], call: TOUT, disarm: true },
  { name: "pc_sans_code", device: true, bureau: true, admin: true, talk: true, read: ["*"], call: TOUT },
  // Un PC administrateur a tout d'office ; « except » est le seul retrait possible.
  { name: "pc_etroit", device: true, bureau: true, admin: true, except: ["cover.*", "switch.*", "fan.*", "humidifier.*", "vacuum.*", "media_player.*", "climate.*", "sensor.*", "binary_sensor.*", "lock.*", "input_button.*", "script.*", "scene.*", "weather.*", "alarm_control_panel.*", "light.simple"] },
  {
    name: "bureau", device: true, bureau: true, talk: true,
    read: ["light.*", "cover.*", "fan.*", "scene.*"],
    call: [
      { services: ["light.toggle", "light.turn_on", "light.turn_off"], entities: ["light.*"] },
      { services: ["cover.toggle"], entities: ["cover.*"] },
      { services: ["fan.toggle"], entities: ["fan.*"] },
    ],
  },
  { name: "tablette", device: true, read: ["light.*"] },
] });

export interface Etat { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed: string; last_updated: string }
export const e = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, last_changed = "2026-01-01T10:00:00.000Z"): Etat => ({ entity_id, state, attributes, last_changed, last_updated: last_changed });

export const ETATS_MAISON: Etat[] = [
  e("light.atelier", "on", { friendly_name: "Lampe de l'atelier", brightness: 128, supported_color_modes: ["color_temp", "hs"], color_mode: "hs", rgb_color: [255, 120, 0], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 }),
  e("light.blanche", "on", { friendly_name: "Suspension", brightness: 255, supported_color_modes: ["color_temp"], color_mode: "color_temp", color_temp_kelvin: 3000, min_color_temp_kelvin: 2700, max_color_temp_kelvin: 5000 }),
  e("light.serre", "off", { friendly_name: "Lampe de la serre", supported_color_modes: ["brightness"] }),
  e("light.simple", "on", { friendly_name: "Veilleuse", supported_color_modes: ["onoff"] }),
  e("light.protegee", "on", { friendly_name: "Lampe protégée" }),
  e("cover.atelier", "open", { friendly_name: "Volet de l'atelier", current_position: 60 }),
  e("cover.garage", "closed", { friendly_name: "Porte du garage" }),
  e("switch.prise_atelier", "off", { friendly_name: "Prise de l'établi" }),
  e("fan.atelier", "on", { friendly_name: "Ventilateur", percentage: 40 }),
  e("humidifier.serre", "off", { friendly_name: "Brumisateur", humidity: 55 }),
  e("vacuum.robot", "docked", { friendly_name: "Robot", battery_level: 80 }),
  e("media_player.enceinte", "paused", { friendly_name: "Enceinte", volume_level: 0.3 }),
  e("climate.radiateur", "heat", { friendly_name: "Radiateur", current_temperature: 20.5 }),
  e("sensor.temp_atelier", "21.44", { friendly_name: "Température", device_class: "temperature", unit_of_measurement: "°C" }),
  e("lock.entree", "locked", { friendly_name: "Porte d'entrée" }),
  e("alarm_control_panel.maison", "disarmed", { friendly_name: "Alarme", supported_features: 7, code_arm_required: false }),
  e("scene.soiree", "2026-01-01T09:00:00+00:00", { friendly_name: "Soirée" }),
  e("scene.masquee", "unknown", { friendly_name: "Scène masquée" }),
  e("script.cinema", "off", { friendly_name: "Cinéma" }),
  e("script.cache", "off", { friendly_name: "Script que le mur ne montre pas" }),
  e("input_button.reveil", "unknown", { friendly_name: "Réveil" }),
  e("weather.maison", "sunny", { friendly_name: "Météo", temperature: 7.46 }),
  e("sun.sun", "below_horizon", {}),
  e("camera.jardin", "idle", { friendly_name: "Caméra" }),
  e("person.quelquun", "home", { friendly_name: "Quelqu'un" }),
];

/** Le registre : trois pièces, dans cet ordre ; la dernière n'a aucun appareil. */
export const registreMaison = (): unknown[] => [
  [{ area_id: "atelier", name: "Atelier" }, { area_id: "serre", name: "Serre" }, { area_id: "grenier", name: "Grenier" }],
  [],
  { entities: [
    { ei: "light.atelier", ai: "atelier" }, { ei: "light.blanche", ai: "atelier" }, { ei: "cover.atelier", ai: "atelier" }, { ei: "switch.prise_atelier", ai: "atelier" },
    { ei: "fan.atelier", ai: "atelier" }, { ei: "sensor.temp_atelier", ai: "atelier" }, { ei: "lock.entree", ai: "atelier" }, { ei: "light.protegee", ai: "atelier" },
    { ei: "light.serre", ai: "serre" }, { ei: "humidifier.serre", ai: "serre" }, { ei: "scene.soiree", ai: "serre" }, { ei: "alarm_control_panel.maison", ai: "serre" },
  ] },
];

export const PERSO: PersoMaison = { "scene.masquee": { masque: true }, "script.cinema": { masque: false }, "input_button.reveil": { masque: false, nom: "Le réveil" } };

export interface Appel { service: string; ids: string[]; data: Record<string, unknown> }
export interface Maison {
  b: Bench;
  appels: Appel[];
  /** Ce que le faux Home Assistant rend ; à remplacer pour un essai. */
  etats: Etat[];
  zones: unknown[];
  perso: PersoMaison;
  haEnPanne: boolean;
  /** Le faux Home Assistant, pour y ajouter une image ou un historique. */
  ha: Record<string, unknown>;
  /** Le code de l'alarme du banc (jamais celui d'une vraie maison). */
  code: string;
  remettre(): void;
}

export const CODE_BANC = "135790";

export async function maison(options: Partial<AppOptions> = {}): Promise<Maison> {
  const m: Maison = {
    b: undefined as never, appels: [], etats: ETATS_MAISON, zones: registreMaison(), perso: PERSO, haEnPanne: false, ha: {}, code: CODE_BANC,
    remettre() { this.etats = ETATS_MAISON; this.zones = registreMaison(); this.perso = PERSO; this.haEnPanne = false; this.appels.length = 0; this.b.journal.length = 0; this.b.advance(3_700_000); },
  };
  Object.assign(m.ha, {
    states: async () => { if (m.haEnPanne) throw new Error("panne"); return m.etats; },
    call: async (domain: string, service: string, ids: string[], data: Record<string, unknown>) => {
      if (m.haEnPanne) throw new Error("panne");
      if (domain === "persistent_notification") return undefined;
      m.appels.push({ service: `${domain}.${service}`, ids, data });
      if (domain === "nives" && service === "disarm") return { ok: data.code === m.code };
      return undefined;
    },
  });
  m.b = await bench(ROLES_MAISON, {
    ha: m.ha as never,
    ask: async () => m.zones,
    protectedEntities: new Set(["light.protegee"]),
    persoMaison: () => m.perso,
    ...options,
  });
  return m;
}

export const json = async (r: Response) => ({ status: r.status, body: (await r.json()) as Record<string, any> });
