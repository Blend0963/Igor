/**
 * L'apprentissage du normal (widget vivant v2) : rien avant 24 h, écart > 3σ et au-delà du seuil
 * minimal de l'unité, alerte au-delà de 4,5σ, borne de bon sens des machines, export et relecture.
 * Tout est inventé.
 */
import { describe, expect, it } from "vitest";
import type { EntityState } from "../../ha/client.js";
import { capteurNumerique, ECHANTILLON_MS, Normal, seuilMinimal, sigmaDe } from "./normal.js";

const T0 = Date.UTC(2033, 4, 18, 0, 0, 0);
const H = 3_600_000;
const capteur = (id: string, v: number | string, attrs: Record<string, unknown> = {}): EntityState =>
  ({ entity_id: id, state: String(v), attributes: { unit_of_measurement: "°C", friendly_name: "Salon", ...attrs }, last_changed: "", last_updated: "" });

/** Nourrit un capteur toutes les 5 min pendant `heures`, avec une petite oscillation. */
function nourrir(n: Normal, id: string, base: number, heures: number, attrs: Record<string, unknown> = {}, ampl = 0.5): number {
  let t = T0;
  for (let i = 0; t < T0 + heures * H; i++, t += ECHANTILLON_MS) n.apprendre([capteur(id, base + (i % 2 ? ampl : -ampl), attrs)], t);
  return t;
}

describe("l'apprentissage du normal", () => {
  it("rien n'est signalé avant 24 h d'historique", () => {
    const n = new Normal();
    const t = nourrir(n, "sensor.salon", 20, 23);
    expect(n.apprendre([capteur("sensor.salon", 40)], t)).toEqual([]);
  });

  it("après 24 h, un écart > 3σ et au-delà de 5 °C → savoir, au-delà de 4,5σ → alerte ; la jauge porte valeur, normal, courbe ≤ 12", () => {
    const n = new Normal();
    const t = nourrir(n, "sensor.salon", 20, 30, {}, 1.5);
    const s = n.stat("sensor.salon")!;
    const sigma = sigmaDe(s);
    expect(sigma).toBeGreaterThan(1.2);
    expect(sigma).toBeLessThan(1.6);
    // Plus de 3σ, mais moins de 5 °C d'écart : rien (le seuil minimal).
    expect(n.apprendre([capteur("sensor.salon", s.m + 4.9)], t)).toEqual([]);
    // Plus de 5 °C et entre 3σ et 4,5σ : savoir.
    const e1 = n.apprendre([capteur("sensor.salon", s.m + 4 * sigma + 0.1)], t + 1000);
    expect(e1).toMatchObject([{ niveau: "savoir", raison: "ecart" }]);
    const e2 = n.apprendre([capteur("sensor.salon", 45)], t + 2000);
    expect(e2[0]).toMatchObject({ niveau: "alerte", raison: "ecart", unite: "°C", valeur: 45, nom: "Salon" });
    expect(e2[0].courbe.length).toBeLessThanOrEqual(12);
    expect(e2[0].courbe[e2[0].courbe.length - 1]).toBe(45);
    expect(e2[0].min).toBeLessThanOrEqual(e2[0].normal);
    expect(e2[0].max).toBe(45);
  });

  it("le seuil minimal par unité : °C 5, W 50, % 10, autres 10 % de la moyenne", () => {
    expect([seuilMinimal("°C", 20), seuilMinimal("W", 300), seuilMinimal("%", 50), seuilMinimal("hPa", 1000)]).toEqual([5, 50, 10, 100]);
    const n = new Normal();
    const t = nourrir(n, "sensor.conso", 300, 30, { unit_of_measurement: "W", friendly_name: "Conso" }, 0);
    // Constant 30 h : σ ≈ 0, mais 40 W d'écart restent sous le seuil de 50 W.
    expect(n.apprendre([capteur("sensor.conso", 340, { unit_of_measurement: "W" })], t)).toEqual([]);
    expect(n.apprendre([capteur("sensor.conso", 360, { unit_of_measurement: "W" })], t + 1)).toHaveLength(1);
  });

  it("un échantillon toutes les 5 min au plus", () => {
    const n = new Normal();
    n.apprendre([capteur("sensor.a", 10)], T0);
    n.apprendre([capteur("sensor.a", 1000)], T0 + 60_000);
    expect(n.stat("sensor.a")!.m).toBe(10);
    n.apprendre([capteur("sensor.a", 20)], T0 + ECHANTILLON_MS);
    expect(n.stat("sensor.a")!.m).toBeGreaterThan(10);
  });

  it("la borne de bon sens : une machine au-delà de 85 °C → alerte, même sans historique ; pas une pièce", () => {
    const n = new Normal();
    expect(n.apprendre([capteur("sensor.homelab_cpu_temp", 91, { friendly_name: "Processeur" })], T0)).toMatchObject([{ niveau: "alerte", raison: "borne", valeur: 91, normal: 85, machine: true }]);
    expect(n.apprendre([capteur("sensor.salon", 91)], T0)).toEqual([]);
  });

  it("jamais : sans unité, non numérique, pile, compteur, restaurée, santé", () => {
    expect(capteurNumerique(capteur("sensor.a", 3, { unit_of_measurement: undefined }))).toBeUndefined();
    expect(capteurNumerique(capteur("sensor.a", "unavailable"))).toBeUndefined();
    expect(capteurNumerique(capteur("sensor.a", 3, { device_class: "battery", unit_of_measurement: "%" }))).toBeUndefined();
    expect(capteurNumerique(capteur("sensor.a", 3, { state_class: "total_increasing", unit_of_measurement: "kWh" }))).toBeUndefined();
    expect(capteurNumerique(capteur("sensor.a", 3, { restored: true }))).toBeUndefined();
    expect(capteurNumerique(capteur("sensor.pouls", 60, { unit_of_measurement: "bpm" }))).toBeUndefined();
    expect(capteurNumerique(capteur("binary_sensor.a", 3))).toBeUndefined();
    // Rien d'une personne hors de la maison : distance au domicile, capteurs d'un téléphone.
    expect(capteurNumerique(capteur("sensor.home_lea_distance", 12, { device_class: "distance", unit_of_measurement: "km" }))).toBeUndefined();
    expect(capteurNumerique(capteur("sensor.pixel_de_lea_light_sensor", 30, { unit_of_measurement: "lx" }))).toBeUndefined();
    expect(capteurNumerique(capteur("sensor.a", "21.5"))).toEqual({ valeur: 21.5, unite: "°C" });
  });

  it("s'exporte et se relit ; une entrée fausse est oubliée", () => {
    const n = new Normal();
    nourrir(n, "sensor.salon", 20, 2);
    const ex = JSON.parse(JSON.stringify(n.exporter()));
    const relu = new Normal({ capteurs: { ...ex.capteurs, "sensor.faux": { m: "x" }, "../etc": { m: 1, v: 0, debut: 0, dernier: 0 } } });
    expect(relu.stat("sensor.salon")).toEqual(n.stat("sensor.salon"));
    expect(relu.stat("sensor.faux")).toBeUndefined();
    expect(new Normal("pas un objet").stat("sensor.salon")).toBeUndefined();
  });
});
