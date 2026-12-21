import { describe, expect, it } from "vitest";
import { demandeToutesLumieres, estEcranOuVoyant, lumieresDeLaMaison, reecrireToutesLumieres } from "./toutes-lumieres.js";

// Tout est inventé.
const ETATS = [
  { entity_id: "light.salon" },
  { entity_id: "light.cuisine" },
  { entity_id: "light.ventilateur_dreo" },
  { entity_id: "light.browser_mod_1a2b3c" },
  { entity_id: "light.kiosque_mur" },
  { entity_id: "light.tablette_entree" },
  { entity_id: "light.camera_jardin_led" },
  { entity_id: "light.overkiz_voyant" },
  { entity_id: "light.guirlande" },
  { entity_id: "switch.prise" },
];

describe("« toutes les lumières », recalculées à l'ordre", () => {
  it("reconnaît la demande de toute la maison, pas celle d'une pièce", () => {
    for (const t of ["Éteins toutes les lumières", "éteins tout", "Allume toutes les lumières de la maison", "Igor, coupe toutes les lumières", "Éteins partout", "On éteint tout, je pars", "Allume toutes les lampes"]) expect(demandeToutesLumieres(t), t).toBe(true);
    for (const t of ["Éteins toutes les lumières du salon", "Éteins la lumière", "Allume la cuisine", "Quelles lumières sont allumées ?", "éteins toutes les lumières dans la chambre"]) expect(demandeToutesLumieres(t), t).toBe(false);
  });

  it("les écrans, kiosques, tablettes et voyants ne sont jamais des lumières", () => {
    expect(estEcranOuVoyant("light.browser_mod_1a2b3c")).toBe(true);
    expect(estEcranOuVoyant("light.kiosque_mur")).toBe(true);
    expect(estEcranOuVoyant("light.tablette_entree")).toBe(true);
    expect(estEcranOuVoyant("light.camera_jardin_led")).toBe(true);
    expect(estEcranOuVoyant("light.overkiz_voyant")).toBe(true);
    expect(estEcranOuVoyant("light.salon")).toBe(false);
    expect(estEcranOuVoyant("light.ventilateur_dreo")).toBe(false);
  });

  it("la liste vient de Home Assistant, moins les écrans et les exclusions réglées", () => {
    expect(lumieresDeLaMaison(ETATS, [])).toEqual(["light.salon", "light.cuisine", "light.ventilateur_dreo", "light.guirlande"]);
    expect(lumieresDeLaMaison(ETATS, ["light.guirlande", "light.cuis*"])).toEqual(["light.salon", "light.ventilateur_dreo"]);
  });

  it("un appel qui vise plusieurs lumières (l'ensemble appris) ou « all » est remplacé par la liste du moment", () => {
    const lumieres = lumieresDeLaMaison(ETATS, []);
    expect(reecrireToutesLumieres({ domain: "light", service: "turn_off", entity_id: "light.salon,light.cuisine" }, "Éteins toutes les lumières", lumieres))
      .toEqual({ domain: "light", service: "turn_off", entity_id: lumieres });
    expect(reecrireToutesLumieres({ domain: "light", service: "turn_on", entity_id: "all" }, "Allume tout", lumieres)?.entity_id).toEqual(lumieres);
    // Une seule lumière, une autre pièce, un autre domaine, une autre phrase : rien ne change.
    expect(reecrireToutesLumieres({ domain: "light", service: "turn_off", entity_id: "light.salon" }, "Éteins toutes les lumières", lumieres)).toBeUndefined();
    expect(reecrireToutesLumieres({ domain: "switch", service: "turn_off", entity_id: ["switch.a", "switch.b"] }, "Éteins tout", lumieres)).toBeUndefined();
    expect(reecrireToutesLumieres({ domain: "light", service: "turn_off", entity_id: ["light.salon", "light.cuisine"] }, "Éteins le salon et la cuisine", lumieres)).toBeUndefined();
    expect(reecrireToutesLumieres({ domain: "light", service: "toggle", entity_id: ["light.salon", "light.cuisine"] }, "Éteins tout", lumieres)).toBeUndefined();
    expect(reecrireToutesLumieres({ domain: "light", service: "turn_off", entity_id: "all" }, "Éteins tout", [])).toBeUndefined();
  });
});
