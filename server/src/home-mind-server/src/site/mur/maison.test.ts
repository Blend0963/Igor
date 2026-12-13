import { describe, expect, it } from "vitest";
import { detailPiece, estReseau, idPiece, lumieresAllumees, vueMaison } from "./maison.js";
import { fabriqueJetons } from "./jetons-mur.js";
import { JetonsAction } from "../../pieces/actions.js";

const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
const ETATS = [
  E("light.salon", "on", { friendly_name: "Plafonnier", brightness: 128 }),
  E("light.cuisine", "off"),
  E("cover.salon", "open", { current_position: 70 }),
  E("cover.portail", "closed", { device_class: "gate" }),
  E("media_player.tele", "playing", { volume_level: 0.3 }),
  E("lock.entree", "locked"),
  E("alarm_control_panel.maison", "disarmed"),
  E("sensor.temperature", "21"),
  E("sensor.opnsense_wan_debit", "12", { unit_of_measurement: "Mb/s" }),
  E("button.vm_101_reboot", "unknown"),
  E("switch.cache", "on"),
];
const PIECES = [{ nom: "Salon", entites: ["light.salon", "cover.salon", "media_player.tele", "sensor.temperature"] }, { nom: "Cuisine", entites: ["light.cuisine"] }];
const tout = () => true;

describe("l'écran Maison", () => {
  it("range les appareils commandables par pièce de Home Assistant, avec leur onglet et leur niveau", () => {
    const v = vueMaison(ETATS, PIECES, tout);
    expect(v.pieces.map((p) => p.id)).toEqual(["salon", "cuisine", "prises", "volets", "securite"]);
    const salon = v.pieces[0];
    expect(salon.appareils.map((a) => [a.entite, a.onglet, a.niveau])).toEqual([
      ["light.salon", "lumieres", 50], ["cover.salon", "volets", 70], ["media_player.tele", "tele", 30],
    ]);
    // Un capteur n'est pas commandable ; le portail va dans « Sécurité ».
    const ailleurs = v.pieces.slice(2).flatMap((p) => p.appareils).map((a) => [a.entite, a.onglet]);
    expect(ailleurs).toContainEqual(["cover.portail", "securite"]);
    expect(ailleurs).toContainEqual(["lock.entree", "securite"]);
  });

  it("met le réseau et le home lab à part, par des motifs génériques", () => {
    const v = vueMaison(ETATS, PIECES, tout);
    expect(v.reseau.map((a) => a.entite)).toEqual(["sensor.opnsense_wan_debit", "button.vm_101_reboot"]);
    expect(v.reseau[0].unite).toBe("Mb/s");
    expect(estReseau("sensor.temperature")).toBe(false);
    expect(estReseau("switch.proxmox_vm_102")).toBe(true);
  });

  it("ne montre que ce que le rôle lit ; sans pièces connues, « Toute la maison »", () => {
    const v = vueMaison(ETATS, [], (id) => id !== "switch.cache");
    expect(v.pieces.map((p) => p.nom)).toEqual(["Lumières", "Volets", "Médias", "Sécurité"]);
    expect(v.pieces.some((p) => p.appareils.some((a) => a.entite === "switch.cache"))).toBe(false);
  });

  it("fabrique les jetons d'une seule pièce, seulement pour les actions permises", () => {
    const jetons = new JetonsAction();
    const f = fabriqueJetons({ porte: "mur", personne: "maison", role: "mur", appareil: "m1" }, { peutAppeler: (s) => s !== "lock.unlock", son: false }, jetons);
    const v = vueMaison(ETATS, PIECES, tout);
    const d = detailPiece(v, "salon", f)!;
    const lumiere = d.appareils.find((a) => a.entite === "light.salon")!;
    expect(Object.keys(lumiere.jetons).sort()).toEqual(["basculer", "n100", "n30", "n60"]);
    expect(jetons.lire(lumiere.jetons.n30)?.arguments).toMatchObject({ domain: "light", service: "turn_on", entity_id: ["light.salon"], data: { brightness_pct: 30 } });
    expect(Object.keys(d.groupes).sort()).toEqual(["lumieresAllumer", "lumieresEteindre", "lumieresTrente", "voletsFermer", "voletsOuvrir"]);
    const ailleurs = detailPiece(v, "securite", f)!;
    const serrure = ailleurs.appareils.find((a) => a.entite === "lock.entree")!;
    expect(Object.keys(serrure.jetons)).toEqual(["verrouiller"]);
    expect(detailPiece(v, "reseau", f)!.appareils.find((a) => a.entite === "button.vm_101_reboot")!.jetons.appuyer).toBeTruthy();
    expect(detailPiece(v, "inconnue", f)).toBeUndefined();
  });

  it("donne des identifiants de pièce simples et les lumières allumées", () => {
    expect(idPiece("Salle à manger")).toBe("salle-a-manger");
    expect(lumieresAllumees(ETATS, tout).map((e) => e.entity_id)).toEqual(["light.salon"]);
  });

  it("sans pièce : groupes par type ; scènes et ambiances présentes, capteurs et diagnostics absents", () => {
    const etats = [
      E("light.lampe", "on"), E("switch.prise_salon", "on"), E("scene.soiree", "scening"), E("script.cinema", "off", { friendly_name: "Mode cinéma" }),
      E("sensor.temp", "20"), E("binary_sensor.porte", "off"), E("button.vm_reboot", "unknown"), E("switch.voyant_diag", "on"),
    ];
    const registre = { caches: new Set(["switch.voyant_diag"]), appareils: new Map() };
    const v = vueMaison(etats, [], tout, registre);
    expect(v.pieces.map((p) => p.nom)).toEqual(["Scènes", "Ambiances", "Lumières", "Prises"]);
    const ids = v.pieces.flatMap((p) => p.appareils.map((a) => a.entite));
    expect(ids).toEqual(["scene.soiree", "script.cinema", "light.lampe", "switch.prise_salon"]);
    const f = fabriqueJetons({ porte: "mur", personne: "maison", role: "mur", appareil: "m1" }, { peutAppeler: () => true, son: false }, new JetonsAction());
    expect(Object.keys(detailPiece(v, "scenes", f)!.appareils[0].jetons)).toEqual(["activer"]);
  });
});
