import { describe, expect, it } from "vitest";
import { optionsAppareil, type GroupeOption } from "./options.js";
import { fabriqueJetons } from "./jetons-mur.js";
import { JetonsAction } from "../../pieces/actions.js";
import { MEDIA, VENTILO, VOLET } from "./capacites.js";

const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });

function feuille(e: ReturnType<typeof E>, permis: (s: string) => boolean = () => true, autres?: (id: string) => ReturnType<typeof E> | undefined) {
  const jetons = new JetonsAction();
  const f = fabriqueJetons({ porte: "mur", personne: "maison", role: "mur", appareil: "m1" }, { peutAppeler: (s) => permis(s), son: false }, jetons);
  const o = optionsAppareil(e, f, autres);
  const groupe = (libelle: string) => o.groupes.find((g) => g.libelle === libelle) as GroupeOption | undefined;
  return { o, jetons, groupe };
}

describe("la feuille d'options d'un appareil du mur", () => {
  it("une lumière couleur et blanc : allumer/éteindre, intensité, blanc dans les bornes de la lampe, neuf couleurs, et celle de la lampe", () => {
    const { o, jetons, groupe } = feuille(E("light.bandeau", "on", { friendly_name: "Bandeau", brightness: 128, supported_color_modes: ["color_temp", "hs"], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6000, color_temp_kelvin: 3000 }));
    expect(o.groupes.map((g) => [g.genre, g.libelle])).toEqual([["boutons", "Lumière"], ["curseur", "Intensité"], ["curseur", "Chaleur du blanc"], ["couleurs", "Couleur"]]);
    const i = groupe("Intensité") as Extract<GroupeOption, { genre: "curseur" }>;
    expect(i).toMatchObject({ min: 1, max: 100, valeur: 50, unite: "%" });
    expect(jetons.lire(i.jeton)).toMatchObject({ outil: "call_service_valeur", usage: "repetable", arguments: { domain: "light", service: "turn_on", entity_id: ["light.bandeau"], cle: "brightness_pct", borne: { genre: "entier", min: 1, max: 100 } } });
    const b = groupe("Chaleur du blanc") as Extract<GroupeOption, { genre: "curseur" }>;
    expect(b).toMatchObject({ min: 2200, max: 6000, valeur: 3000 });
    expect((groupe("Couleur") as Extract<GroupeOption, { genre: "couleurs" }>).couleurs).toHaveLength(9);
    // Aucune commande dans la feuille : seulement des jetons.
    expect(JSON.stringify(o)).not.toContain("turn_on");
  });

  it("une lumière qui ne fait qu'allumer : ni curseur ni couleur", () => {
    const { o } = feuille(E("light.veilleuse", "off", { supported_color_modes: ["onoff"] }));
    expect(o.groupes.map((g) => g.genre)).toEqual(["boutons"]);
  });

  it("un ventilateur : selon ses capacités, vitesse et préréglages (jeton « avec valeur » borné aux siens)", () => {
    const { o, jetons, groupe } = feuille(E("fan.ventilo", "on", { supported_features: VENTILO.ALLUMER | VENTILO.ETEINDRE | VENTILO.VITESSE | VENTILO.PRESET, percentage: 40, percentage_step: 25, preset_modes: ["auto", "nuit"], preset_mode: "auto" }));
    expect(o.groupes.map((g) => g.libelle)).toEqual(["Ventilateur", "Vitesse", "Mode"]);
    expect(groupe("Vitesse")).toMatchObject({ pas: 25, valeur: 40 });
    const m = groupe("Mode") as Extract<GroupeOption, { genre: "choix" }>;
    expect(m.choix).toEqual([{ libelle: "auto", valeur: "auto", choisi: true }, { libelle: "nuit", valeur: "nuit", choisi: false }]);
    expect(jetons.lire(m.jeton)?.arguments).toMatchObject({ cle: "preset_mode", borne: { genre: "choix", choix: ["auto", "nuit"] } });
    // Sans PRESET dans supported_features, la liste n'est pas offerte.
    expect(feuille(E("fan.b", "on", { supported_features: VENTILO.ALLUMER, preset_modes: ["auto"] })).o.groupes.map((g) => g.libelle)).toEqual(["Ventilateur"]);
  });

  it("un volet : ses boutons et sa position seulement s'il les sait", () => {
    expect(feuille(E("cover.salon", "open", { supported_features: VOLET.OUVRIR | VOLET.FERMER | VOLET.STOP | VOLET.POSITION, current_position: 70 })).o.groupes.map((g) => g.libelle)).toEqual(["Volet", "Position"]);
    const { o } = feuille(E("cover.velux", "open", { supported_features: VOLET.OUVRIR | VOLET.FERMER }));
    expect(o.groupes).toHaveLength(1);
    expect((o.groupes[0] as Extract<GroupeOption, { genre: "boutons" }>).boutons.map((b) => b.libelle)).toEqual(["Ouvrir", "Fermer"]);
  });

  it("un portail ou un garage : jamais de curseur de position (la confirmation ne porterait pas la valeur)", () => {
    const { o } = feuille(E("cover.portail", "closed", { device_class: "gate", supported_features: VOLET.OUVRIR | VOLET.FERMER | VOLET.POSITION, current_position: 0 }));
    expect(o.groupes.some((g) => g.genre === "curseur")).toBe(false);
  });

  it("un projecteur qui ne sait que la source : la source seulement ; une console : rien", () => {
    const p = feuille(E("media_player.projecteur", "on", { supported_features: MEDIA.SOURCE, source_list: ["HDMI 1", "HDMI 2"], source: "HDMI 2" }));
    expect(p.o.groupes.map((g) => g.libelle)).toEqual(["Source"]);
    expect((p.o.groupes[0] as Extract<GroupeOption, { genre: "boutons" }>).boutons.map((b) => [b.libelle, !!b.choisi])).toEqual([["HDMI 1", false], ["HDMI 2", true]]);
    const c = feuille(E("media_player.console", "on", { supported_features: 0, media_title: "Un jeu" }));
    expect(c.o.groupes).toEqual([]);
    expect(c.o.faits).toEqual([{ libelle: "Titre", valeur: "Un jeu" }]);
  });

  it("une enceinte : lecture, volume au curseur (0..100 montré, 0..1 envoyé)", () => {
    const { groupe, jetons } = feuille(E("media_player.enceinte", "playing", { supported_features: MEDIA.PAUSE | MEDIA.VOLUME_SET | MEDIA.SUIVANT, volume_level: 0.35 }));
    const v = groupe("Volume") as Extract<GroupeOption, { genre: "curseur" }>;
    expect(v).toMatchObject({ min: 0, max: 100, valeur: 35, diviseur: 100 });
    expect(jetons.lire(v.jeton)?.arguments).toMatchObject({ cle: "volume_level", borne: { genre: "reel", min: 0, max: 1 } });
    expect((groupe("Lecture") as Extract<GroupeOption, { genre: "boutons" }>).boutons.map((b) => b.libelle)).toEqual(["Pause", "Suivant"]);
  });

  it("un aspirateur : ses gestes, son mode de nettoyage seulement s'il est lisible", () => {
    const aspi = E("vacuum.robot", "docked", { supported_features: 8192 | 4 | 16 | 512 });
    const mode = E("select.robot_cleaning_mode", "sweeping", { options: ["sweeping", "mopping"] });
    const avec = feuille(aspi, () => true, (id) => (id === mode.entity_id ? mode : undefined));
    expect(avec.o.groupes.map((g) => g.libelle)).toEqual(["Aspirateur", "Nettoyage", "Trouver"]);
    expect(feuille(aspi).o.groupes.map((g) => g.libelle)).toEqual(["Aspirateur", "Trouver"]);
  });

  it("ce que le rôle ne permet pas n'a pas de jeton et n'est pas offert", () => {
    const { o } = feuille(E("light.bandeau", "on", { supported_color_modes: ["hs"] }), (s) => s !== "light.turn_on");
    expect(o.groupes.map((g) => g.libelle)).toEqual(["Lumière"]);
    expect((o.groupes[0] as Extract<GroupeOption, { genre: "boutons" }>).boutons.map((b) => b.libelle)).toEqual(["Éteindre"]);
  });

  it("un appareil indisponible : aucune commande", () => {
    expect(feuille(E("light.x", "unavailable", {})).o.groupes).toEqual([]);
  });
});
