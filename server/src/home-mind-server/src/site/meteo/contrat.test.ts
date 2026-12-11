/**
 * La réponse d'igor-geo `GET /geo/weather/complete` réduite au contrat `Meteo` (§ 4.1), et la
 * vigilance lue dans le capteur d'alerte de Home Assistant (§ 4.2). Données inventées.
 */
import { describe, expect, it } from "vitest";
import { lireMeteo, lireLieuxTrouves } from "./contrat.js";
import { vigilanceDeHa, couleurFr } from "./vigilance-ha.js";
import { reponseComplete } from "./banc-meteo.js";
import { KEY_NAMES } from "../settings-keys.js";

describe("la météo complète d'igor-geo, lue défensivement", () => {
  it("garde exactement les champs du contrat", () => {
    const m = lireMeteo(200, reponseComplete({ inconnu: "jamais rendu" }))!;
    expect(Object.keys(m).sort()).toEqual(["air", "departement", "heures", "jours", "lieu", "maintenant", "pluie15", "pollens", "sources", "t", "vigilance"]);
    expect(m.lieu).toBe("Ici");
    expect(m.departement).toBe("75");
    expect(m.maintenant).toEqual({ temp: 12.4, ressentie: 10.1, code: 3, jour: true, humidite: 81, ventKmh: 14, rafalesKmh: 32, ventDir: 220, pression: 1012, uv: 1, visibiliteM: 24000 });
    expect(m.pluie15).toHaveLength(8);
    expect(m.heures).toHaveLength(24);
    expect(m.jours).toHaveLength(10);
    expect(Object.keys(m.jours[0]).sort()).toEqual(["code", "coucher", "date", "lever", "max", "min", "pluieMm", "pluieProba", "rafalesMax", "uvMax"]);
    expect(m.air).toEqual({ indice: 2, aqi: 31, pm25: 8.2, pm10: 14, o3: 61, no2: 12, dominant: "o3" });
    expect(m.pollens).toEqual([{ nom: "graminees", niveau: 2, grains: 34 }, { nom: "bouleau", niveau: 0, grains: 0 }]);
    expect(m.vigilance).toBeNull();
    expect(m.sources).toEqual(["Open-Meteo (Météo-France)", "CAMS"]);
  });

  it("un champ de « maintenant » absent ou faux devient null, sans refuser l'ensemble", () => {
    const m = lireMeteo(200, reponseComplete({ maintenant: { temp: "douze", code: 3, jour: true } }))!;
    expect(m.maintenant.temp).toBeNull();
    expect(m.maintenant.code).toBe(3);
    expect(m.maintenant.uv).toBeNull();
  });

  it("les listes trop longues sont coupées, les éléments mal formés oubliés", () => {
    const b = reponseComplete();
    const heures = [...(b.heures as unknown[]), ...(b.heures as unknown[])];
    heures.splice(1, 0, { temp: 4 }, "x", null);
    const m = lireMeteo(200, { ...b, heures, pluie15: [...(b.pluie15 as unknown[]), ...(b.pluie15 as unknown[])], jours: [{ date: "hier" }, ...(b.jours as unknown[]), ...(b.jours as unknown[])] })!;
    expect(m.heures).toHaveLength(24);
    expect(m.pluie15).toHaveLength(8);
    expect(m.jours).toHaveLength(10);
    expect(m.jours[0].date).toBe("2033-05-18");
  });

  it("air, pollens et vigilance mal formés → null à leur place", () => {
    const m = lireMeteo(200, reponseComplete({ air: { indice: 9 }, pollens: "beaucoup", vigilance: { couleur: "violette" } }))!;
    expect([m.air, m.pollens, m.vigilance]).toEqual([null, null, null]);
  });

  it("la vigilance de Météo-France passe telle quelle, noms nettoyés", () => {
    const m = lireMeteo(200, reponseComplete({ vigilance: { couleur: "orange", risques: [{ nom: "vent​ violent", couleur: "orange" }, { nom: "orages", couleur: "jaune" }, { nom: "x", couleur: "noire" }], fin: 2_000_000_100_000, source: "meteofrance" } }))!;
    expect(m.vigilance).toEqual({ couleur: "orange", risques: [{ nom: "vent violent", couleur: "orange" }, { nom: "orages", couleur: "jaune" }], fin: 2_000_000_100_000, source: "meteofrance" });
  });

  it("un département hors forme devient null ; la Corse passe", () => {
    expect(lireMeteo(200, reponseComplete({ departement: "75; rm" }))!.departement).toBeNull();
    expect(lireMeteo(200, reponseComplete({ departement: "2A" }))!.departement).toBe("2A");
    expect(lireMeteo(200, reponseComplete({ departement: "974" }))!.departement).toBe("974");
  });

  it("sans « ok », sans « t », sans « maintenant » ou en erreur : null", () => {
    expect(lireMeteo(502, reponseComplete())).toBeNull();
    expect(lireMeteo(200, { ...reponseComplete(), ok: false })).toBeNull();
    expect(lireMeteo(200, { ...reponseComplete(), t: "maintenant" })).toBeNull();
    expect(lireMeteo(200, { ...reponseComplete(), maintenant: null })).toBeNull();
    expect(lireMeteo(200, [])).toBeNull();
    expect(lireMeteo(200, undefined)).toBeNull();
  });

  it("le nom du lieu est nettoyé ; vide → « Ici »", () => {
    expect(lireMeteo(200, reponseComplete({ lieu: "‮Bourg\u0007" }))!.lieu).toBe("Bourg");
    expect(lireMeteo(200, reponseComplete({ lieu: 4 }))!.lieu).toBe("Ici");
  });
});

describe("les lieux trouvés par igor-geo", () => {
  it("au plus 8, coordonnées au centième, éléments faux oubliés", () => {
    const lieux = Array.from({ length: 10 }, (_, i) => ({ nom: `Ville ${i}`, detail: "Région, Pays", lat: 45.123 + i, lon: 3.987, autre: 1 }));
    const l = lireLieuxTrouves(200, { ok: true, lieux: [{ nom: "", lat: 1, lon: 2 }, { nom: "Loin", lat: 95, lon: 0 }, ...lieux] })!;
    expect(l).toHaveLength(8);
    expect(l[0]).toEqual({ nom: "Ville 0", detail: "Région, Pays", lat: 45.12, lon: 3.99 });
  });
  it("une réponse fausse → null", () => {
    expect(lireLieuxTrouves(500, { ok: true, lieux: [] })).toBeNull();
    expect(lireLieuxTrouves(200, { ok: true })).toBeNull();
  });
});

describe("la vigilance de la maison, lue dans Home Assistant", () => {
  const etat = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });

  it("les couleurs en français, quelle que soit la langue du capteur", () => {
    expect(["green", "Vert", "verte", "Yellow", "jaune", "ORANGE", "red", "Rouge", "violet", 3, null].map(couleurFr))
      .toEqual(["verte", "verte", "verte", "jaune", "jaune", "orange", "rouge", "rouge", null, null, null]);
  });

  it("le premier capteur `sensor.*_weather_alert` : état = couleur, attributs = phénomènes non verts", () => {
    const v = vigilanceDeHa([
      etat("sensor.salon_temperature", "20"),
      etat("sensor.departement_75_weather_alert", "Orange", { "Vent violent": "Orange", "Orages": "Jaune", "Canicule": "Vert", attribution: "Données Météo-France", friendly_name: "Alerte", icon: "mdi:x", "Neige-verglas": 4 }),
      etat("sensor.autre_weather_alert", "Rouge"),
    ]);
    expect(v).toEqual({ couleur: "orange", risques: [{ nom: "Vent violent", couleur: "orange" }, { nom: "Orages", couleur: "jaune" }], fin: null, source: "ha" });
  });

  it("aucun capteur, ou un état illisible → null", () => {
    expect(vigilanceDeHa([])).toBeNull();
    expect(vigilanceDeHa([etat("sensor.x_weather_alert", "unavailable")])).toBeNull();
    expect(vigilanceDeHa([etat("sensor.x_weather_alert", "unknown")])).toBeNull();
    expect(vigilanceDeHa([{ entity_id: "sensor.x_weather_alert" } as never])).toBeNull();
  });

  it("des attributs hostiles sont bornés : noms nettoyés et coupés, 9 risques au plus", () => {
    const attrs: Record<string, unknown> = {};
    for (let i = 0; i < 20; i++) attrs[`Risque‮ ${i} ${"x".repeat(80)}`] = "Jaune";
    const v = vigilanceDeHa([etat("sensor.y_weather_alert", "Jaune", attrs)])!;
    expect(v.risques).toHaveLength(9);
    expect(v.risques[0].nom.length).toBeLessThanOrEqual(40);
    expect(v.risques[0].nom).not.toContain("‮");
  });
});

describe("la clé de Météo-France", () => {
  it("dans la liste fermée des clés du site (miroir de KEY_INFO d'igor-geo), sans valeur", () => {
    expect(KEY_NAMES.meteofrance_key).toBe("Météo-France");
  });
});
