import { describe, expect, it } from "vitest";
import type { SiteState } from "./router.js";
import { parseVoitureReglages } from "./voiture-relais.js";
import { lireCarnet } from "./voiture-carnet.js";

// Des entités inventées : les vraies sont dans voiture.json, hors de ce dépôt.
const s = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): SiteState => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });
const R = parseVoitureReglages({
  v: 1,
  gestes: { plein: "input_button.essai_plein", vidange: "input_button.essai_vidange", reprendre: "input_button.essai_reprendre" },
  carnet: {
    km: "sensor.essai_km",
    echeances: [
      { nom: "Vidange", reste_km: "sensor.essai_vidange", reste_jours: "sensor.essai_vidange#jours_restants" },
      { nom: "Filtre à air", reste_km: "sensor.essai_filtre", reste_jours: null },
      { nom: "Contrôle technique", reste_km: null, reste_jours: "sensor.essai_controle" },
      { nom: "Distribution", reste_km: "sensor.essai_absent", reste_jours: null },
    ],
    carburant_mois: "sensor.essai_cout_mois", pleins: "sensor.essai_pleins", dernier_trajet: "sensor.essai_trajets",
  },
});

describe("le carnet lu dans Home Assistant", () => {
  it("rend le kilométrage, les échéances et leur état", () => {
    const c = lireCarnet([
      s("sensor.essai_km", "123456.4"),
      s("sensor.essai_vidange", "8800", { jours_restants: 12 }),
      s("sensor.essai_filtre", "-150"),
      s("sensor.essai_controle", "400"),
    ], R);
    expect(c.km).toBe(123456.4);
    expect(c.echeances).toEqual([
      { nom: "Vidange", reste_km: 8800, reste_jours: 12, etat: "bientot" },
      { nom: "Filtre à air", reste_km: -150, reste_jours: null, etat: "depasse" },
      { nom: "Contrôle technique", reste_km: null, reste_jours: 400, etat: "ok" },
      { nom: "Distribution", reste_km: null, reste_jours: null, etat: "ok" },
    ]);
    expect(c.gestes).toEqual(["plein", "vidange"]);
  });
  it("rend les pleins et les mois, du plus récent au plus ancien, bornés", () => {
    const pleins = Array.from({ length: 14 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, "0")}T08:00:00+01:00`, km: 1000 + i, litres: `${50 + i}`, prix: 1.9, total: 100 + i }));
    const mois = Array.from({ length: 15 }, (_, i) => ({ mois: `20${10 + i}-03`, eur: i }));
    const c = lireCarnet([s("sensor.essai_pleins", "10", { pleins }), s("sensor.essai_cout_mois", "164.0", { mois })], R);
    expect(c.carburant.mois_eur).toBe(164);
    expect(c.carburant.pleins).toHaveLength(10);
    expect(c.carburant.pleins[0]).toEqual({ date: "2026-11-14", litres: 63, eur: 113 });
    expect(c.carburant.mois).toHaveLength(12);
    expect(c.carburant.mois[0]).toEqual({ mois: "2024-03", eur: 14 });
  });
  it("rend le dernier trajet d'une liste ou d'un objet", () => {
    const fin = "2026-12-01T18:30:00+00:00";
    const trajets = [{ fin: 1, distance_km: 1 }, { fin, distance_km: "55.9", duree_min: 97, litres: 8.7, cout: 9.67, vitesse_moy: 34 }];
    expect(lireCarnet([s("sensor.essai_trajets", "2", { trajets })], R).dernier_trajet).toEqual({ fin: Date.parse(fin), distance_km: 55.9, duree_min: 97, litres: 8.7, eur: 9.67 });
    expect(lireCarnet([s("sensor.essai_trajets", "x", { fin: 1_765_000_000, distance_km: 3, eur: 1 })], R).dernier_trajet).toEqual({ fin: 1_765_000_000_000, distance_km: 3, duree_min: null, litres: null, eur: 1 });
    const direct = parseVoitureReglages({ v: 1, carnet: { dernier_trajet: "sensor.essai_x#dernier" } });
    expect(lireCarnet([s("sensor.essai_x", "x", { dernier: { fin: 1_765_000_000_000, distance_km: 2 } })], direct).dernier_trajet?.fin).toBe(1_765_000_000_000);
  });
  it("tout champ illisible vaut null, sans erreur", () => {
    const c = lireCarnet([
      s("sensor.essai_km", "unavailable"),
      s("sensor.essai_vidange", "unknown", { jours_restants: "bientôt" }),
      s("sensor.essai_filtre", "12 km"),
      s("sensor.essai_controle", "1e99"),
      s("sensor.essai_cout_mois", "", { mois: "pas une liste" }),
      s("sensor.essai_pleins", "0", { pleins: [null, "x", { date: 5, litres: {}, total: "cher" }] }),
      s("sensor.essai_trajets", "0", { trajets: [{ fin: "jamais", distance_km: null }] }),
    ], R);
    expect(c.km).toBeNull();
    expect(c.echeances.map((e) => [e.reste_km, e.reste_jours, e.etat])).toEqual([[null, null, "ok"], [null, null, "ok"], [null, null, "ok"], [null, null, "ok"]]);
    expect(c.carburant).toEqual({ mois_eur: null, mois: [], pleins: [{ date: null, litres: null, eur: null }] });
    expect(c.dernier_trajet).toBeNull();
    const vide = lireCarnet([], parseVoitureReglages({ v: 1 }));
    expect(vide).toEqual({ km: null, echeances: [], carburant: { mois_eur: null, mois: [], pleins: [] }, dernier_trajet: null, gestes: [], vehicule: null, recalage: false, plein: false });
  });
  it("rend le véhicule de voiture.json tel quel, ou null", () => {
    const vehicule = { nom: "Voiture d'essai 2.0", chevaux: 136, regime_puissance: 4000, couple_nm: 320, regime_couple: 2000 };
    expect(lireCarnet([], parseVoitureReglages({ v: 1, vehicule })).vehicule).toEqual(vehicule);
    expect(lireCarnet([], parseVoitureReglages({ v: 1, vehicule: { chevaux: 136 } })).vehicule).toEqual({ chevaux: 136 });
    expect(lireCarnet([], parseVoitureReglages({ v: 1, vehicule: {} })).vehicule).toBeNull();
    expect(lireCarnet([], R).vehicule).toBeNull();
  });
  it("ne rend aucun nom d'entité", () => {
    const c = lireCarnet([s("sensor.essai_km", "5"), s("sensor.essai_vidange", "8800")], R);
    expect(JSON.stringify(c)).not.toMatch(/sensor\.|input_button\./);
  });
});
