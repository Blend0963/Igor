import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { json, maison, type Maison } from "./app-bureau-maison-test-kit.js";
import { PALETTE } from "./app-bureau-maison.js";
import { CONFIRME_MS } from "./bureau-confirme.js";

describe("le PC : POST /bureau/maison/action étendu (blanc, couleur, types nouveaux, actions lourdes)", () => {
  let m: Maison;
  beforeAll(async () => { m = await maison(); });
  afterAll(() => m.b.close());
  beforeEach(() => m.remettre());
  const agir = (d: Awaited<ReturnType<Maison["b"]["device"]>>, corps: unknown) => d("POST", "/bureau/maison/action", corps);

  it("régler le blanc : des kelvins bornés par la tuile ; la couleur : un rang de 0 à 6 dans une palette fermée", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const blanc = await json(await agir(pc, { id: "light.atelier", action: "regler", quoi: "blanc", valeur: 4000.4 }));
    expect(blanc.status).toBe(200);
    expect(blanc.body.tuile).toMatchObject({ id: "light.atelier", actif: true, couleur: null, blanc: { k: 4000, min: 2200, max: 6500 } });
    const couleur = await json(await agir(pc, { id: "light.atelier", action: "regler", quoi: "couleur", valeur: 3 }));
    expect(couleur.body.tuile).toMatchObject({ actif: true, couleur: [...PALETTE[3]], blanc: { k: null, min: 2200, max: 6500 } });
    await agir(pc, { id: "light.atelier", action: "regler", quoi: "niveau", valeur: 30 });
    await agir(pc, { id: "light.atelier", action: "regler", valeur: 20 });
    expect(m.appels).toEqual([
      { service: "light.turn_on", ids: ["light.atelier"], data: { color_temp_kelvin: 4000 } },
      { service: "light.turn_on", ids: ["light.atelier"], data: { rgb_color: [...PALETTE[3]] } },
      { service: "light.turn_on", ids: ["light.atelier"], data: { brightness_pct: 30 } },
      { service: "light.turn_on", ids: ["light.atelier"], data: { brightness_pct: 20 } },
    ]);
    expect(PALETTE).toHaveLength(7);
    for (const c of PALETTE) { expect(c).toHaveLength(3); for (const x of c) expect(Number.isInteger(x) && x >= 0 && x <= 255).toBe(true); }
  });

  it("refusé (400) : blanc hors des bornes de la tuile, rang hors palette, réglage que la lampe ne sait pas faire, « quoi » avec basculer", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    for (const corps of [
      { id: "light.atelier", action: "regler", quoi: "blanc", valeur: 2199 },
      { id: "light.atelier", action: "regler", quoi: "blanc", valeur: 6501 },
      { id: "light.atelier", action: "regler", quoi: "blanc", valeur: 1e9 },
      { id: "light.atelier", action: "regler", quoi: "blanc" },
      { id: "light.atelier", action: "regler", quoi: "couleur", valeur: 7 },
      { id: "light.atelier", action: "regler", quoi: "couleur", valeur: -1 },
      { id: "light.atelier", action: "regler", quoi: "couleur", valeur: 2.5 },
      { id: "light.atelier", action: "regler", quoi: "couleur", valeur: [255, 0, 0] },
      { id: "light.atelier", action: "regler", quoi: "couleur", valeur: "#ff0000" },
      { id: "light.atelier", action: "regler", quoi: "teinte", valeur: 1 },
      { id: "light.atelier", action: "regler", quoi: "niveau", valeur: 101 },
      { id: "light.atelier", action: "basculer", quoi: "couleur", valeur: 1 },
      // La lampe ne sait pas : pas de couleur pour un blanc réglable, ni l'un ni l'autre pour une simple.
      { id: "light.blanche", action: "regler", quoi: "couleur", valeur: 1 },
      { id: "light.serre", action: "regler", quoi: "blanc", valeur: 3000 },
      { id: "cover.atelier", action: "regler", quoi: "blanc", valeur: 3000 },
      { id: "fan.atelier", action: "regler", quoi: "niveau", valeur: 50 },
      { id: "light.atelier", action: "regler", quoi: "blanc", valeur: 3000, rgb_color: [1, 2, 3] },
      { id: "light.atelier", action: "basculer", confirme: "court" },
      { id: "light.atelier", action: "basculer", confirme: 12 },
    ]) expect((await agir(pc, corps)).status, JSON.stringify(corps)).toBe(400);
    expect(m.appels).toEqual([]);
  });

  it("les types nouveaux basculent par un service fixe (l'aspirateur part ou rentre selon son état)", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    expect((await json(await agir(pc, { id: "fan.atelier", action: "basculer" }))).body.tuile).toMatchObject({ type: "ventilateur", actif: false, texte: "éteint" });
    expect((await json(await agir(pc, { id: "humidifier.serre", action: "basculer" }))).body.tuile).toMatchObject({ type: "humidificateur", actif: true, texte: "allumé" });
    expect((await json(await agir(pc, { id: "vacuum.robot", action: "basculer" }))).body.tuile).toMatchObject({ type: "aspirateur", actif: true, texte: "nettoie" });
    m.etats = m.etats.map((s) => (s.entity_id === "vacuum.robot" ? { ...s, state: "cleaning" } : s));
    expect((await json(await agir(pc, { id: "vacuum.robot", action: "basculer" }))).body.tuile).toMatchObject({ actif: false, texte: "rentre" });
    expect(m.appels.map((a) => [a.service, a.ids, a.data])).toEqual([
      ["fan.toggle", ["fan.atelier"], {}], ["humidifier.toggle", ["humidifier.serre"], {}], ["vacuum.start", ["vacuum.robot"], {}], ["vacuum.return_to_base", ["vacuum.robot"], {}],
    ]);
  });

  it("le PC borné garde ce qu'il avait et rien de plus : ni blanc, ni couleur, ni type nouveau (403)", async () => {
    const borne = await m.b.device("bureau", "PC borné", "alice");
    expect((await agir(borne, { id: "light.atelier", action: "basculer" })).status).toBe(200);
    expect((await agir(borne, { id: "light.atelier", action: "regler", quoi: "niveau", valeur: 10 })).status).toBe(200);
    m.appels.length = 0;
    expect((await agir(borne, { id: "light.atelier", action: "regler", quoi: "blanc", valeur: 3000 })).status).toBe(403);
    expect((await agir(borne, { id: "light.atelier", action: "regler", quoi: "couleur", valeur: 1 })).status).toBe(403);
    // Son rôle commande pourtant le ventilateur : le type n'existe pas pour lui.
    expect((await agir(borne, { id: "fan.atelier", action: "basculer" })).status).toBe(403);
    expect((await json(await borne("GET", "/bureau/maison/chercher?q=ventilateur"))).body).toEqual({ resultats: [] });
    expect(m.appels).toEqual([]);
    // Une action lourde demande sa confirmation à tout PC, borné compris : elle ne part plus au premier appel.
    const garage = await json(await agir(borne, { id: "cover.garage", action: "basculer" }));
    expect(garage.status).toBe(409);
    expect(m.appels).toEqual([]);
    expect((await agir(borne, { id: "cover.garage", action: "basculer", confirme: garage.body.confirme })).status).toBe(200);
    expect(m.appels.map((a) => a.service)).toEqual(["cover.toggle"]);
  });

  it("une action lourde ne part pas au premier appel : 409 avec la question et un jeton, puis le second appel agit", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const un = await json(await agir(pc, { id: "cover.garage", action: "basculer" }));
    expect(un.status).toBe(409);
    expect(Object.keys(un.body).sort()).toEqual(["confirme", "question"]);
    expect(un.body.question).toBe("Ouvrir ou fermer « Porte du garage » ?");
    expect(un.body.confirme).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(m.appels).toEqual([]);
    const deux = await json(await agir(pc, { id: "cover.garage", action: "basculer", confirme: un.body.confirme }));
    expect(deux.status).toBe(200);
    expect(deux.body.tuile).toMatchObject({ id: "cover.garage", actif: true });
    expect(m.appels).toEqual([{ service: "cover.toggle", ids: ["cover.garage"], data: {} }]);
    // Une action ordinaire ignore un jeton en trop, et n'en demande pas.
    expect((await agir(pc, { id: "light.atelier", action: "basculer", confirme: un.body.confirme })).status).toBe(200);
  });

  it("le jeton : rejoué, périmé, d'un autre appareil ou d'une autre action, il ne fait rien partir (409, nouvelle question)", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const autre = await m.b.device("pc", "PC 2", "alice");
    const jeton = async (d: typeof pc, corps: Record<string, unknown>) => (await json(await agir(d, corps))).body.confirme as string;
    const garage = { id: "cover.garage", action: "basculer" };
    // Rejoué.
    const j1 = await jeton(pc, garage);
    expect((await agir(pc, { ...garage, confirme: j1 })).status).toBe(200);
    m.appels.length = 0;
    const rejoue = await json(await agir(pc, { ...garage, confirme: j1 }));
    expect(rejoue.status).toBe(409);
    expect(rejoue.body.confirme).not.toBe(j1);
    // Périmé.
    const j2 = await jeton(pc, garage);
    m.b.advance(CONFIRME_MS + 1);
    expect((await agir(pc, { ...garage, confirme: j2 })).status).toBe(409);
    // D'un autre appareil.
    const j3 = await jeton(pc, garage);
    expect((await agir(autre, { ...garage, confirme: j3 })).status).toBe(409);
    expect((await agir(pc, { ...garage, confirme: j3 })).status).toBe(409);
    // D'une autre action : la même tuile réglée, ou une autre tuile lourde.
    m.etats = [...m.etats, { ...m.etats.find((s) => s.entity_id === "cover.garage")!, entity_id: "cover.portail" }];
    const j4 = await jeton(pc, garage);
    expect((await agir(pc, { id: "cover.garage", action: "regler", valeur: 100, confirme: j4 })).status).toBe(409);
    const j5 = await jeton(pc, garage);
    expect((await agir(pc, { id: "cover.portail", action: "basculer", confirme: j5 })).status).toBe(409);
    expect(m.appels).toEqual([]);
  });

  it("jamais une serrure ni une alarme par ici, PC administrateur ou non, confirmation ou non", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    for (const id of ["lock.entree", "alarm_control_panel.maison", "camera.jardin", "person.quelquun", "scene.soiree", "script.cinema", "light.protegee"]) {
      expect((await agir(pc, { id, action: "basculer" })).status, id).toBe(403);
      expect((await agir(pc, { id, action: "basculer", confirme: "A".repeat(32) })).status, id).toBe(403);
    }
    expect(m.appels).toEqual([]);
  });
});
