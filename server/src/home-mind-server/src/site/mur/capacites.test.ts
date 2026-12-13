import { describe, expect, it } from "vitest";
import { MEDIA, plusQueLaRangee, saitFaire, VENTILO, VOLET } from "./capacites.js";
import { detailPiece, vueMaison } from "./maison.js";
import { fabriqueJetons } from "./jetons-mur.js";
import { JetonsAction } from "../../pieces/actions.js";

const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
// Des appareils factices de chaque cas (noms génériques).
const CONSOLE = E("media_player.console", "on", { friendly_name: "Console", supported_features: 0, media_title: "Un jeu" });
const PROJECTEUR = E("media_player.projecteur", "on", { friendly_name: "Projecteur", supported_features: MEDIA.ALLUMER | MEDIA.ETEINDRE | MEDIA.SOURCE, source_list: ["HDMI 1", "HDMI 2"], source: "HDMI 1" });
const SOURCE_SEULE = E("media_player.boitier", "on", { friendly_name: "Boîtier", supported_features: MEDIA.SOURCE, source_list: ["A", "B"] });
const ENCEINTE = E("media_player.enceinte", "playing", { friendly_name: "Enceinte", volume_level: 0.4, supported_features: MEDIA.PAUSE | MEDIA.LECTURE | MEDIA.VOLUME_SET | MEDIA.PRECEDENT | MEDIA.SUIVANT | MEDIA.ALLUMER | MEDIA.ETEINDRE });
const TABLETTE = E("media_player.tablette", "idle", { friendly_name: "Tablette", supported_features: MEDIA.VOLUME_PAS | MEDIA.PAUSE });
const VENTILO_SIMPLE = E("fan.ventilo", "off", { friendly_name: "Ventilateur", supported_features: VENTILO.ALLUMER | VENTILO.ETEINDRE });
const VENTILO_ALLUME_SEUL = E("fan.extracteur", "off", { friendly_name: "Extracteur", supported_features: VENTILO.ALLUMER });
const VOLET_SANS_STOP = E("cover.velux", "open", { friendly_name: "Velux", supported_features: VOLET.OUVRIR | VOLET.FERMER });
const LAMPE_ONOFF = E("light.veilleuse", "off", { friendly_name: "Veilleuse", supported_color_modes: ["onoff"] });
const ASPI_SANS_RIEN = E("vacuum.robot", "docked", { friendly_name: "Robot", supported_features: 16 });
const ALARME_MAISON = E("alarm_control_panel.alarme", "disarmed", { friendly_name: "Alarme", supported_features: 1 });

const TOUS = [CONSOLE, PROJECTEUR, SOURCE_SEULE, ENCEINTE, TABLETTE, VENTILO_SIMPLE, VENTILO_ALLUME_SEUL, VOLET_SANS_STOP, LAMPE_ONOFF, ASPI_SANS_RIEN, ALARME_MAISON];

function boutons() {
  const jetons = new JetonsAction();
  const f = fabriqueJetons({ porte: "mur", personne: "maison", role: "mur", appareil: "m1" }, { peutAppeler: () => true, son: true }, jetons);
  const d = detailPiece(vueMaison(TOUS, [{ nom: "Maison", entites: TOUS.map((e) => e.entity_id) }], () => true), "maison", f)!;
  const de = (id: string) => d.appareils.find((a) => a.entite === id)!;
  return { de, jetons };
}

describe("ce que sait faire un appareil (supported_features)", () => {
  it("lit les bits de Home Assistant ; absent vaut 0", () => {
    expect(saitFaire(CONSOLE)).toMatchObject({ allumer: false, eteindre: false, lecture: false, volumePas: false, sources: [] });
    expect(saitFaire(E("media_player.x", "on"))).toMatchObject({ allumer: false, lecture: false });
    expect(saitFaire(PROJECTEUR)).toMatchObject({ allumer: true, eteindre: true, lecture: false, volumePas: false, sources: ["HDMI 1", "HDMI 2"] });
    expect(saitFaire(ENCEINTE)).toMatchObject({ lecture: true, volumePas: true, volumeNiveau: true, precedent: true, suivant: true });
    expect(saitFaire(TABLETTE)).toMatchObject({ volumePas: true, volumeNiveau: false, lecture: true });
  });

  it("une liste de sources sans le bit SELECT_SOURCE n'est pas offerte", () => {
    expect(saitFaire(E("media_player.y", "on", { supported_features: MEDIA.ALLUMER, source_list: ["A"] })).sources).toEqual([]);
  });

  it("dit ce que la feuille offre de plus que la rangée", () => {
    expect(plusQueLaRangee("media_player", saitFaire(CONSOLE))).toBeUndefined();
    expect(plusQueLaRangee("media_player", saitFaire(PROJECTEUR))).toBe("source");
    expect(plusQueLaRangee("media_player", saitFaire(ENCEINTE))).toBe("reglages");
    expect(plusQueLaRangee("light", saitFaire(LAMPE_ONOFF))).toBeUndefined();
  });
});

describe("les boutons de la Maison suivent ce que sait l'appareil", () => {
  it("une console sans contrôle : aucun bouton, son état et ce qui joue", () => {
    const { de } = boutons();
    expect(de("media_player.console").jetons).toEqual({});
    expect(de("media_player.console").joue).toBe("Un jeu");
    expect(de("media_player.console").options).toBeUndefined();
  });

  it("un vidéoprojecteur : allumer ou éteindre, et la source dans la feuille, jamais Lecture ni le volume", () => {
    const { de, jetons } = boutons();
    const p = de("media_player.projecteur");
    expect(Object.keys(p.jetons)).toEqual(["eteindre"]);
    expect(jetons.lire(p.jetons.eteindre)?.arguments).toMatchObject({ domain: "media_player", service: "turn_off" });
    expect(p.options).toBe("source");
    expect(Object.keys(de("media_player.boitier").jetons)).toEqual([]);
    expect(de("media_player.boitier").options).toBe("source");
  });

  it("une enceinte complète : éteindre, lecture, plus fort, moins fort", () => {
    const { de } = boutons();
    expect(Object.keys(de("media_player.enceinte").jetons).sort()).toEqual(["eteindre", "lecture", "moins", "plus"]);
    expect(Object.keys(de("media_player.tablette").jetons).sort()).toEqual(["lecture", "moins", "plus"]);
  });

  it("ventilateur, volet, lumière simple, aspirateur et alarme : seulement leurs gestes", () => {
    const { de, jetons } = boutons();
    expect(Object.keys(de("fan.ventilo").jetons)).toEqual(["basculer"]);
    expect(Object.keys(de("fan.extracteur").jetons)).toEqual(["allumer"]);
    expect(jetons.lire(de("fan.extracteur").jetons.allumer)?.arguments).toMatchObject({ service: "turn_on" });
    expect(Object.keys(de("cover.velux").jetons)).toEqual(["ouvrir", "fermer"]);
    expect(Object.keys(de("light.veilleuse").jetons)).toEqual(["basculer"]);
    expect(Object.keys(de("vacuum.robot").jetons)).toEqual([]);
    expect(de("vacuum.robot").options).toBe("reglages");
    expect(Object.keys(de("alarm_control_panel.alarme").jetons).sort()).toEqual(["armerMaison", "desarmer"]);
  });

  it("ce que le mur reçoit ne porte pas les capacités brutes", () => {
    const { de } = boutons();
    expect(de("media_player.enceinte")).not.toHaveProperty("sait");
    expect(de("media_player.enceinte")).not.toHaveProperty("appareilId");
  });
});
