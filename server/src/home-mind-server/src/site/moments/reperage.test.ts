/**
 * Le repérage autonome par type (widget vivant v2) : média qui joue, alertes, piles, ouvertures
 * longues, appareils finis ; entités restaurées, de santé, lecteurs en veille ou indisponibles ignorés.
 * Tout est inventé.
 */
import { describe, expect, it } from "vitest";
import type { EntityState } from "../../ha/client.js";
import { avancementDe, reperer, SuiviAppareils } from "./reperage.js";
import { appareilPersonnel, phaseAppareil, sante } from "./sources.js";

const T0 = Date.UTC(2033, 4, 18, 8, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const etat = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, depuis = T0 - 3_600_000): EntityState =>
  ({ entity_id, state, attributes, last_changed: iso(depuis), last_updated: iso(depuis) });

describe("le repérage : les lecteurs multimédia", () => {
  it("un lecteur qui joue → loisirs, titre, série, appli et avancement", () => {
    const r = reperer([etat("media_player.salon", "playing", {
      friendly_name: "Télé du salon", media_title: "Épisode 3", media_series_title: "Une série", app_name: "Appli vidéo",
      media_position: 600, media_duration: 2400, media_position_updated_at: iso(T0 - 60_000),
    })], T0);
    expect(r.trouves).toHaveLength(1);
    const m = r.trouves[0];
    expect([m.sorte, m.niveau, m.sujet, m.phrase]).toEqual(["media", "loisirs", "loisirs", "Télé du salon : Une série · Épisode 3"]);
    expect(m.media).toEqual({ appli: "Appli vidéo", titre: "Épisode 3", texte: "Une série · Épisode 3", avancement: 0.28 });
    expect(m.id).not.toContain("salon");
    expect(r.ecoutees.has("media_player.salon")).toBe(true);
  });

  it("un jeu (console ou type « game ») : « Vous jouez à », jamais « lisez » ni « en lecture »", () => {
    const r = reperer([
      etat("media_player.console_salon", "playing", { friendly_name: "Console du salon", media_title: "Un jeu de course", media_content_type: "game" }),
      etat("media_player.ps5_chambre", "playing", { friendly_name: "PlayStation 5", media_title: "Un autre jeu", media_content_type: "app" }),
    ], T0);
    expect(r.trouves).toHaveLength(2);
    expect(r.trouves[0].phrase).toBe("Vous jouez à Un jeu de course sur Console du salon");
    expect(r.trouves[1].phrase).toBe("Vous jouez à Un autre jeu sur PlayStation 5");
    for (const t of r.trouves) {
      expect(t.donnees.join(" ")).toMatch(/Vous jouez à/);
      expect(t.donnees.join(" ")).not.toMatch(/en lecture|lisez/i);
    }
  });

  it("un jeu sans titre : la console est « en jeu »", () => {
    const r = reperer([etat("media_player.xbox", "playing", { friendly_name: "Xbox", media_content_type: "game" })], T0);
    expect(r.trouves[0].phrase).toBe("Xbox : en jeu");
  });

  it("de la musique : « Vous écoutez » dans les données, de la vidéo : « Vous regardez »", () => {
    const r = reperer([
      etat("media_player.enceinte", "playing", { friendly_name: "Enceinte", media_title: "Un titre", media_content_type: "music" }),
      etat("media_player.tele", "playing", { friendly_name: "Télé", media_title: "Un film", media_content_type: "movie" }),
    ], T0);
    expect(r.trouves[0].donnees.join(" ")).toMatch(/Vous écoutez Un titre sur Enceinte/);
    expect(r.trouves[1].donnees.join(" ")).toMatch(/Vous regardez Un film sur Télé/);
    expect(r.trouves[0].phrase).toBe("Enceinte : Un titre");
  });

  it("une console en veille, un lecteur indisponible, éteint ou en pause : rien", () => {
    const r = reperer([
      etat("media_player.console", "standby", { friendly_name: "Console", media_title: "Un jeu" }),
      etat("media_player.cuisine", "unavailable"),
      etat("media_player.chambre", "off"),
      etat("media_player.bureau", "paused", { media_title: "Musique" }),
    ], T0);
    expect(r.trouves).toEqual([]);
  });

  it("une entité restaurée (orpheline) est ignorée, même « en lecture »", () => {
    const r = reperer([etat("media_player.ancien", "playing", { restored: true, media_title: "Fantôme" }), etat("binary_sensor.fuite", "on", { device_class: "moisture", restored: true })], T0);
    expect(r.trouves).toEqual([]);
    expect(r.ecoutees.size).toBe(0);
  });

  it("l'avancement sans durée : inconnu ; borné à 1", () => {
    expect(avancementDe(etat("media_player.a", "playing", { media_position: 10 }), T0)).toBeUndefined();
    expect(avancementDe(etat("media_player.a", "playing", { media_position: 100, media_duration: 100, media_position_updated_at: iso(T0 - 60_000) }), T0)).toBe(1);
  });
});

describe("le repérage : alertes, piles, ouvertures", () => {
  it("binary_sensor problem/smoke/moisture/gas/safety/carbon_monoxide à on → alerte ; à off → rien", () => {
    const classes = ["problem", "smoke", "moisture", "gas", "safety", "carbon_monoxide"];
    const r = reperer([...classes.map((c) => etat(`binary_sensor.${c}`, "on", { device_class: c, friendly_name: c })), etat("binary_sensor.autre", "off", { device_class: "smoke" })], T0);
    expect(r.trouves.map((x) => [x.sorte, x.niveau])).toEqual(classes.map(() => ["alerte", "alerte"]));
  });

  it("les piles sous 15 % : une seule situation savoir pour toutes", () => {
    const r = reperer([
      etat("sensor.pile_a", "8", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Détecteur A" }),
      etat("sensor.pile_b", "12", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Détecteur B" }),
      etat("sensor.pile_c", "60", { device_class: "battery", unit_of_measurement: "%" }),
    ], T0);
    expect(r.piles).toBe(2);
    expect(r.trouves.map((x) => [x.id, x.niveau, x.phrase])).toEqual([["piles", "savoir", "2 piles faibles : Détecteur A, Détecteur B"]]);
  });

  it("une ouverture de plus de 2 h → savoir ; les ouvertures comptées pour la case maison", () => {
    const r = reperer([
      etat("cover.portail", "open", { device_class: "gate", friendly_name: "Portail" }, T0 - 3 * 3_600_000),
      etat("binary_sensor.fenetre", "on", { device_class: "window" }, T0 - 10 * 60_000),
      etat("binary_sensor.porte", "off", { device_class: "door" }),
      etat("cover.volet", "open", { device_class: "shutter" }, T0 - 10 * 3_600_000),
    ], T0);
    expect(r.trouves.map((x) => [x.sorte, x.niveau, x.phrase])).toEqual([["ouverture", "savoir", "Portail : ouvert depuis 3 h"]]);
    expect([r.ouvertes, r.capteursOuverture]).toEqual([2, 3]);
  });

  it("jamais la santé : une entité de pouls, de sommeil ou de pas est ignorée", () => {
    expect(sante(etat("sensor.pouls", "62", { unit_of_measurement: "bpm" }))).toBe(true);
    expect(sante(etat("sensor.telephone_steps", "4000"))).toBe(true);
    expect(sante(etat("binary_sensor.sommeil", "on", { device_class: "problem" }))).toBe(true);
    expect(reperer([etat("binary_sensor.sommeil", "on", { device_class: "problem" })], T0).trouves).toEqual([]);
  });

  it("jamais l'appareil d'une personne : la batterie ou le lecteur d'un téléphone n'arrive pas chez un autre", () => {
    const r = reperer([
      etat("sensor.pixel_de_lea_battery_level", "8", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Pixel de Léa Batterie" }),
      etat("sensor.batterie_x", "9", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Téléphone de Camille" }),
      etat("media_player.iphone_camille", "playing", { friendly_name: "iPhone", media_title: "Un titre" }),
      etat("sensor.pile_a", "8", { device_class: "battery", unit_of_measurement: "%", friendly_name: "Détecteur A" }),
    ], T0);
    expect(r.piles).toBe(1);
    expect(r.trouves.map((x) => x.phrase)).toEqual(["Pile faible : Détecteur A (8 %)"]);
    expect(appareilPersonnel(etat("sensor.lea_distance", "12", { device_class: "distance", unit_of_measurement: "km" }))).toBe(true);
    expect(appareilPersonnel(etat("sensor.salon", "21", { device_class: "temperature", unit_of_measurement: "°C" }))).toBe(false);
  });
});

describe("le repérage : les appareils qui finissent", () => {
  it("lave-linge passé de marche à fini → savoir, 2 h ; reparti → plus rien", () => {
    const suivi = new SuiviAppareils();
    const lave = (s: string) => etat("sensor.lave_linge_etat", s, { friendly_name: "Lave-linge" });
    expect(reperer([lave("off")], T0, suivi.observer([lave("off")], T0)).trouves).toEqual([]);
    suivi.observer([lave("running")], T0 + 60_000);
    let finis = suivi.observer([lave("finished")], T0 + 120_000);
    const r = reperer([lave("finished")], T0 + 120_000, finis);
    expect(r.trouves.map((x) => [x.id, x.niveau, x.phrase])).toEqual([["appareil-lave-linge", "savoir", "Lave-linge : terminé"]]);
    finis = suivi.observer([lave("finished")], T0 + 120_000 + 2 * 3_600_000);
    expect(finis.size).toBe(0);
    suivi.observer([lave("wash")], T0 + 200_000);
    expect(suivi.observer([lave("wash")], T0 + 300_000).size).toBe(0);
  });

  it("un lave-vaisselle en binary_sensor `running`, un `select` d'état ; la porte et un nombre ne comptent pas", () => {
    expect(phaseAppareil(etat("binary_sensor.lave_vaisselle", "on", { device_class: "running" }))).toBe("marche");
    expect(phaseAppareil(etat("select.lave_vaisselle_etat", "Terminé"))).toBe("fini");
    expect(phaseAppareil(etat("binary_sensor.lave_vaisselle_porte", "on", { device_class: "door" }))).toBeUndefined();
    expect(phaseAppareil(etat("sensor.lave_vaisselle_reste", "12"))).toBeUndefined();
    const suivi = new SuiviAppareils();
    suivi.observer([etat("binary_sensor.lave_vaisselle", "on", { device_class: "running" })], T0);
    const finis = suivi.observer([etat("binary_sensor.lave_vaisselle", "off", { device_class: "running" })], T0 + 60_000);
    expect([...finis.keys()]).toEqual(["lave-vaisselle"]);
  });
});
