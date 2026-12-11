/**
 * La lecture du réglage `widget_sources` (contrat § 4.3), ligne par ligne, et l'évaluation d'une
 * entité. Pur ; entités inventées.
 */
import { describe, expect, it } from "vitest";
import { estActive, lireSources, remplie, MAX_SOURCES } from "./sources.js";

describe("le réglage « Widget d'Igor », ligne par ligne", () => {
  it("une entité seule : active, importance et sujet par défaut", () => {
    expect(lireSources("switch.pompe").sources).toEqual([{ ligne: 1, entite: "switch.pompe", importance: "savoir", sujet: "maison" }]);
  });

  it("un `media_player` est de loisirs par défaut ; « homelab » dans l'id donne le sujet `homelab`", () => {
    expect(lireSources("media_player.salon\nsensor.homelab_cpu > 80").sources).toEqual([
      { ligne: 1, entite: "media_player.salon", importance: "loisirs", sujet: "loisirs" },
      { ligne: 2, entite: "sensor.homelab_cpu", condition: { op: ">", valeur: 80 }, importance: "savoir", sujet: "homelab" },
    ]);
  });

  it("les quatre conditions, l'importance et le sujet", () => {
    const { sources, invalides } = lireSources([
      "sensor.temperature_serveur > 75 : alerte # serveur",
      "sensor.reservoir < 10.5:savoir#jardin",
      "binary_sensor.colis = on : alerte # colis",
      "sensor.lave_linge != idle # linge",
      "  input_boolean.jeu   :  loisirs  ",
      "sensor.x = en cours",
      "sensor.y > -3",
    ].join("\n"));
    expect(invalides).toEqual([]);
    expect(sources).toEqual([
      { ligne: 1, entite: "sensor.temperature_serveur", condition: { op: ">", valeur: 75 }, importance: "alerte", sujet: "serveur" },
      { ligne: 2, entite: "sensor.reservoir", condition: { op: "<", valeur: 10.5 }, importance: "savoir", sujet: "jardin" },
      { ligne: 3, entite: "binary_sensor.colis", condition: { op: "=", valeur: "on" }, importance: "alerte", sujet: "colis" },
      { ligne: 4, entite: "sensor.lave_linge", condition: { op: "!=", valeur: "idle" }, importance: "savoir", sujet: "linge" },
      { ligne: 5, entite: "input_boolean.jeu", importance: "loisirs", sujet: "maison" },
      { ligne: 6, entite: "sensor.x", condition: { op: "=", valeur: "en cours" }, importance: "savoir", sujet: "maison" },
      { ligne: 7, entite: "sensor.y", condition: { op: ">", valeur: -3 }, importance: "savoir", sujet: "maison" },
    ]);
  });

  it("les lignes vides et les commentaires sont sautés sans bruit ; les lignes fausses donnent leur numéro", () => {
    const { sources, invalides } = lireSources([
      "",
      "# un commentaire",
      "Sensor.Majuscules",
      "sensor.a > beaucoup",
      "sensor.b : urgentissime",
      "sensor.c # deux mots",
      "sensor.d # " + "x".repeat(21),
      "pas_une_entite",
      "sensor.e = ",
      "sensor.ok",
      "sensor.f >= 3",
    ].join("\r\n"));
    expect(sources.map((s) => s.entite)).toEqual(["sensor.ok"]);
    expect(invalides).toEqual([3, 4, 5, 6, 7, 8, 9, 11]);
  });

  it("le sujet est mis en minuscules ; un mot de 20 caractères au plus, lettres accentuées comprises", () => {
    expect(lireSources("sensor.a # Météo").sources[0].sujet).toBe("météo");
    expect(lireSources("sensor.a # " + "a".repeat(20)).sources[0].sujet).toBe("a".repeat(20));
  });

  it(`au plus ${MAX_SOURCES} sources ; une valeur qui n'est pas un texte → rien`, () => {
    const texte = Array.from({ length: MAX_SOURCES + 5 }, (_, i) => `sensor.s${i}`).join("\n");
    expect(lireSources(texte).sources).toHaveLength(MAX_SOURCES);
    expect(lireSources(undefined)).toEqual({ sources: [], invalides: [] });
    expect(lireSources(42)).toEqual({ sources: [], invalides: [] });
  });
});

describe("l'évaluation d'une entité", () => {
  it("sans condition : active (on, open, playing, home…), pas off, idle, standby, unavailable, unknown", () => {
    for (const e of ["on", "open", "playing", "home", "heat", "cleaning"]) expect([e, estActive(e)]).toEqual([e, true]);
    for (const e of ["off", "idle", "standby", "unavailable", "unknown", "", "OFF", "closed", "not_home", "paused"]) expect([e, estActive(e)]).toEqual([e, false]);
  });

  it("> et < numériques ; = et != sans casse ; indisponible ne remplit jamais", () => {
    const s = (ligne: string) => lireSources(ligne).sources[0];
    expect(remplie(s("sensor.t > 75"), "75.1")).toBe(true);
    expect(remplie(s("sensor.t > 75"), "75")).toBe(false);
    expect(remplie(s("sensor.t > 75"), "chaud")).toBe(false);
    expect(remplie(s("sensor.t < 10"), "9")).toBe(true);
    expect(remplie(s("sensor.t = En cours"), "en cours")).toBe(true);
    expect(remplie(s("sensor.t != idle"), "running")).toBe(true);
    expect(remplie(s("sensor.t != idle"), "Idle")).toBe(false);
    expect(remplie(s("sensor.t != idle"), "unavailable")).toBe(false);
    expect(remplie(s("sensor.t != idle"), "unknown")).toBe(false);
    expect(remplie(s("switch.t"), "on")).toBe(true);
    expect(remplie(s("switch.t"), "off")).toBe(false);
  });
});
