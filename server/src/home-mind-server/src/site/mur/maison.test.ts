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
    const v = vueMaison(ETATS, PIECES, tout, undefined, { modifier: true });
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
    const v = vueMaison(ETATS, PIECES, tout, undefined, { modifier: true });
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
    const v = vueMaison(ETATS, PIECES, tout, undefined, { modifier: true });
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
    const v = vueMaison(etats, [], tout, registre, { modifier: true });
    expect(v.pieces.map((p) => p.nom)).toEqual(["Scènes", "Ambiances", "Lumières", "Prises"]);
    const ids = v.pieces.flatMap((p) => p.appareils.map((a) => a.entite));
    expect(ids).toEqual(["scene.soiree", "script.cinema", "light.lampe", "switch.prise_salon"]);
    const f = fabriqueJetons({ porte: "mur", personne: "maison", role: "mur", appareil: "m1" }, { peutAppeler: () => true, son: false }, new JetonsAction());
    expect(Object.keys(detailPiece(v, "scenes", f)!.appareils[0].jetons)).toEqual(["activer"]);
  });
});

describe("la personnalisation de la Maison (maison-perso)", () => {
  const etats = [
    E("scene.cinema", "2026-12-13T21:00:00+00:00"), E("script.tout", "off"), E("input_button.cafe", "2026-12-13T21:00:00+00:00"),
    E("switch.prise_salon", "on"), E("switch.conteneur_x", "on"), E("light.salon", "on"),
  ];
  const pieces = [{ nom: "Salon", entites: ["switch.prise_salon", "light.salon"] }];
  const noms = (v: ReturnType<typeof vueMaison>, g?: string) => v.pieces.filter((p) => !g || p.id === g).flatMap((p) => p.appareils.map((a) => a.entite));

  it("par défaut : scènes toutes montrées, ambiances vides, prises sans pièce masquées, aucune ligne pour scène/script/bouton", () => {
    const v = vueMaison(etats, pieces, tout, undefined, { maintenant: Date.parse("2026-12-13T23:00:00Z") });
    expect(noms(v)).toContain("scene.cinema");
    expect(noms(v)).toContain("switch.prise_salon");
    expect(noms(v)).not.toContain("script.tout");
    expect(noms(v)).not.toContain("input_button.cafe");
    expect(noms(v)).not.toContain("switch.conteneur_x");
    const sc = v.pieces.find((p) => p.id === "scenes")!.appareils[0];
    expect(sc.ligne).toBe(false);
    expect(sc.etat).toBe("idle");
    expect(sc.depuis).toBe("il y a 2 h");
    expect(JSON.stringify(v)).not.toContain("2026-12-13T");
  });

  it("en mode modification, tout est rendu avec son masque ; les choix de la personne l'emportent", () => {
    const perso = { "script.tout": { masque: false, nom: "Tout éteindre" }, "switch.prise_salon": { masque: true }, "scene.cinema": { ligne: true } };
    const v = vueMaison(etats, pieces, tout, undefined, { perso, modifier: true });
    const tous = v.pieces.flatMap((p) => p.appareils);
    expect(tous.find((a) => a.entite === "switch.conteneur_x")?.masque).toBe(true);
    expect(tous.find((a) => a.entite === "script.tout")).toMatchObject({ masque: false, nom: "Tout éteindre" });
    expect(tous.find((a) => a.entite === "scene.cinema")?.ligne).toBe(true);
    const normal = vueMaison(etats, pieces, tout, undefined, { perso });
    expect(noms(normal)).toContain("script.tout");
    expect(noms(normal)).not.toContain("switch.prise_salon");
  });
});

describe("la couleur d'une lampe (couleurLampe)", () => {
  const l = (state: string, attributes: Record<string, unknown>) => E("light.x", state, attributes);
  it("rgb_color d'abord, puis hs_color, puis les kelvins d'un blanc réglable, sinon rien ; éteinte : rien", async () => {
    const { couleurLampe } = await import("./maison.js");
    expect(couleurLampe(l("on", { rgb_color: [255, 105, 180], hs_color: [10, 10] }))).toBe("#ff69b4");
    expect(couleurLampe(l("on", { hs_color: [0, 100] }))).toBe("#ff0000");
    const chaud = couleurLampe(l("on", { color_mode: "color_temp", color_temp_kelvin: 2700 }))!, froid = couleurLampe(l("on", { color_mode: "color_temp", color_temp_kelvin: 6500 }))!;
    expect(chaud).toMatch(/^#ff/); expect(chaud).not.toBe(froid);
    expect(couleurLampe(l("on", { brightness: 200 }))).toBeUndefined();
    expect(couleurLampe(l("off", { rgb_color: [255, 0, 0] }))).toBeUndefined();
    expect(couleurLampe(l("on", { rgb_color: [999, 0, 0] }))).toBeUndefined();
  });
});
