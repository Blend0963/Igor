import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CODE_BANC, e, ETATS_MAISON, json, maison, registreMaison, type Etat, type Maison } from "./app-bureau-maison-test-kit.js";
import { CAMERA_PAR_MINUTE, IMAGE_MAX } from "./app-bureau-securite.js";

// Une maison inventée : une alarme qui n'est qu'un interrupteur, et un capteur qui dit qu'elle sonne.
const REGLAGES: Record<string, unknown> = {
  alarme_armee: "input_boolean.veille", alarme_entite: "binary_sensor.sirene", alarme_camera: "camera.jardin", camera_position: "select.jardin_vue", camera_masque: "switch.jardin_prive", securite_detecteurs: [],
};
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const sec = (veille: string, sirene: string, prive = "off"): Etat[] => [
  ...ETATS_MAISON,
  e("input_boolean.veille", veille, { friendly_name: "Veille" }), e("binary_sensor.sirene", sirene, { friendly_name: "Sirène" }),
  e("select.jardin_vue", "Portail", { options: ["Portail", "Allée", "<b>x", 4, "x".repeat(60)] }), e("switch.jardin_prive", prive, {}),
  e("binary_sensor.passage", "on", { friendly_name: "Passage", device_class: "motion" }), e("binary_sensor.fumee", "off", { friendly_name: "Fumée", device_class: "smoke" }),
  e("binary_sensor.navigateur", "on", { friendly_name: "Un navigateur", device_class: "motion" }),
];

describe("le PC administrateur : l'onglet Sécurité", () => {
  let m: Maison, reglages: Record<string, unknown>, image: { type: string; body: Buffer }, histoire: unknown, lues: string[], historiques: string[][];
  beforeAll(async () => {
    m = await maison({ securite: { reglage: (cle) => reglages[cle], fuseau: () => "Europe/Paris" }, protectedEntities: new Set(["light.protegee", "input_boolean.veille"]) });
    // Le banc remplace `ha` en entier : on y ajoute l'image et l'historique.
    Object.assign(m.ha, { picture: async (p: string) => { lues.push(p); return image; }, history: async (_d: string, ids: string[]) => { historiques.push(ids); if (histoire instanceof Error) throw histoire; return histoire; } });
  });
  afterAll(() => m.b.close());
  beforeEach(() => {
    m.remettre(); reglages = { ...REGLAGES }; image = { type: "image/jpeg", body: JPEG }; histoire = []; lues = []; historiques = [];
    m.etats = sec("off", "off");
    const [zones, appareils, entites] = registreMaison() as [unknown, unknown, { entities: unknown[] }];
    m.zones = [zones, appareils, { entities: [...entites.entities, { ei: "binary_sensor.passage", ai: "serre" }, { ei: "binary_sensor.fumee", ai: "atelier" }] }];
  });

  it("réservé au PC administrateur : 403 pour les autres, rien n'est lu ni commandé", async () => {
    for (const [role, personne] of [["bureau", "alice"], ["telephone", "alice"], ["tablette", "alice"], ["pc", null]] as const) {
      const d = await m.b.device(role, "X", personne);
      expect((await d("GET", "/bureau/maison/securite")).status, role).toBe(403);
      expect((await d("GET", "/bureau/maison/camera")).status, role).toBe(403);
      expect((await d("POST", "/bureau/maison/camera", { masquee: true })).status, role).toBe(403);
    }
    expect(lues).toEqual([]); expect(m.appels).toEqual([]);
  });

  it("l'alarme des Réglages, même protégée ailleurs ; la caméra, ses positions propres, son masque ; aucun identifiant ne sort", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const r = await json(await pc("GET", "/bureau/maison/securite"));
    expect(r.status).toBe(200);
    expect(r.body.alarme).toEqual({ etat: "desarmee", mode: null, modes: ["absence"], desarmable: false });
    expect(r.body.camera).toEqual({ nom: "Caméra", positions: ["Portail", "Allée"], position: "Portail", masquee: false });
    expect(r.body.detecteurs.map((d: { nom: string; etat: string }) => [d.nom, d.etat])).toEqual([["Passage", "detecte"], ["Fumée", "calme"]]);
    expect(JSON.stringify(r.body)).not.toMatch(/input_boolean|binary_sensor|camera\.|select\.|switch\./);
    expect((await json(await pc("GET", "/bureau/maison/vue"))).body.securite.alarme.etat).toBe("desarmee");
  });

  it("elle sonne : « déclenchée », même si l'interrupteur est éteint, et elle se désarme avec le code", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    m.etats = sec("on", "off");
    expect((await json(await pc("GET", "/bureau/maison/securite"))).body.alarme).toEqual({ etat: "armee", mode: null, modes: ["absence"], desarmable: true });
    m.etats = sec("on", "on");
    expect((await json(await pc("GET", "/bureau/maison/securite"))).body.alarme.etat).toBe("declenchee");
    m.etats = sec("off", "on");
    expect((await json(await pc("GET", "/bureau/maison/securite"))).body.alarme).toMatchObject({ etat: "declenchee", desarmable: true });
  });

  it("armer l'interrupteur : d'un clic, il s'allume ; jamais deux fois, jamais l'inverse", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    expect(await json(await pc("POST", "/bureau/maison/alarme", { mode: "nuit" }))).toMatchObject({ status: 403 });
    expect(await json(await pc("POST", "/bureau/maison/alarme", { mode: "absence" }))).toEqual({ status: 200, body: { ok: true, alarme: { etat: "armee", mode: null, modes: ["absence"], desarmable: true } } });
    expect(m.appels).toEqual([{ service: "input_boolean.turn_on", ids: ["input_boolean.veille"], data: {} }]);
    m.etats = sec("on", "off");
    expect((await pc("POST", "/bureau/maison/alarme", { mode: "absence" })).status).toBe(403);
  });

  it("désarmer sans le code est impossible : /service refuse d'éteindre ou de basculer l'interrupteur, quel que soit l'appareil", async () => {
    m.etats = sec("on", "off");
    for (const role of ["pc", "telephone"]) {
      const d = await m.b.device(role, "X", "alice");
      for (const service of ["input_boolean.turn_off", "input_boolean.toggle", "homeassistant.turn_off", "homeassistant.toggle", "input_boolean.reload"])
        expect((await d("POST", "/service", { service, entity_id: ["light.atelier", "input_boolean.veille"] })).status, `${role} ${service}`).toBe(403);
    }
    expect(m.appels).toEqual([]);
    const pc = await m.b.device("pc", "PC", "alice");
    expect((await pc("POST", "/alarme/desarmer", { code: CODE_BANC })).status).toBe(200);
    expect(m.appels.map((a) => a.service)).toEqual(["nives.disarm"]);
  });

  it("l'image : celle de la caméra réglée, bornée ; masquée ou masque illisible, elle n'est pas même lue", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const r = await pc("GET", "/bureau/maison/camera");
    expect(r.status).toBe(200); expect(r.headers.get("content-type")).toBe("image/jpeg"); expect(r.headers.get("cache-control")).toBe("no-store");
    expect(Buffer.from(await r.arrayBuffer())).toEqual(JPEG);
    expect(lues).toEqual(["/api/camera_proxy/camera.jardin"]);
    for (const faux of [{ type: "text/html", body: Buffer.from("<b>") }, { type: "image/svg+xml", body: JPEG }, { type: "image/jpeg", body: Buffer.alloc(IMAGE_MAX + 1) }, { type: "image/jpeg", body: Buffer.alloc(0) }]) { image = faux; expect((await pc("GET", "/bureau/maison/camera")).status).toBe(503); }
    lues = [];
    for (const prive of ["on", "unavailable"]) { m.etats = sec("off", "off", prive); expect(await json(await pc("GET", "/bureau/maison/camera"))).toEqual({ status: 409, body: { error: "masquee" } }); }
    m.etats = ETATS_MAISON; expect((await pc("GET", "/bureau/maison/camera")).status).toBe(409);       // le masque réglé n'existe plus
    reglages.camera_masque = ""; reglages.alarme_camera = "";
    expect((await pc("GET", "/bureau/maison/camera")).status).toBe(404);
    expect(lues).toEqual([]);
  });

  it("l'image a son quota", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    for (let i = 0; i < CAMERA_PAR_MINUTE; i++) expect((await pc("GET", "/bureau/maison/camera")).status).toBe(200);
    expect((await pc("GET", "/bureau/maison/camera")).status).toBe(429);
  });

  it("tourner et masquer : seulement ce que la caméra offre ; masquer une alarme armée demande confirmation", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const geste = async (corps: unknown) => json(await pc("POST", "/bureau/maison/camera", corps));
    expect((await geste({ position: "Allée" })).status).toBe(200);
    expect((await geste({ masquee: true })).status).toBe(200);
    expect((await geste({ masquee: false })).status).toBe(200);
    expect(m.appels).toEqual([
      { service: "select.select_option", ids: ["select.jardin_vue"], data: { option: "Allée" } },
      { service: "switch.turn_on", ids: ["switch.jardin_prive"], data: {} }, { service: "switch.turn_off", ids: ["switch.jardin_prive"], data: {} },
    ]);
    m.appels.length = 0;
    expect((await geste({ position: "Chambre" })).status).toBe(403);
    for (const corps of [{}, { position: 3 }, { masquee: "oui" }, { position: "Allée", masquee: true }, { masquee: true, id: "camera.x" }, { position: "Allée", service: "lock.unlock" }]) expect((await geste(corps)).status).toBe(400);
    m.etats = sec("on", "off");
    const un = await geste({ masquee: true });
    expect(un.status).toBe(409); expect(un.body.question).toBe("L'alarme est armée. Masquer la caméra ?");
    expect(m.appels).toEqual([]);
    expect((await geste({ masquee: true, confirme: un.body.confirme })).status).toBe(200);
    expect(m.appels).toHaveLength(1);
  });

  it("aujourd'hui : l'état de minuit n'est pas un événement, un détecteur bavard ne compte qu'une fois, le plus récent d'abord", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const T = 2_000_000_000_000, il_y_a = (min: number) => ({ last_changed: new Date(T - min * 60_000).toISOString() });
    histoire = [
      [{ entity_id: "input_boolean.veille", state: "on", ...il_y_a(300) }, { state: "off", ...il_y_a(200) }, { state: "unavailable", ...il_y_a(190) }, { state: "off", ...il_y_a(180) }, { state: "on", ...il_y_a(100) }],
      [{ entity_id: "binary_sensor.sirene", state: "off", ...il_y_a(300) }, { state: "on", ...il_y_a(50) }, { state: "off", ...il_y_a(40) }],
      [{ entity_id: "binary_sensor.passage", state: "off", ...il_y_a(300) }, { state: "on", ...il_y_a(60) }, { state: "off", ...il_y_a(59) }, { state: "on", ...il_y_a(57) }, { state: "off", ...il_y_a(56) }, { state: "on", ...il_y_a(30) }],
      [{ entity_id: "binary_sensor.fumee", state: "off", ...il_y_a(300) }, { state: "on", ...il_y_a(2000) }, { state: "off", last_changed: "x" }], "abîmé", [], [null],
    ];
    const r = (await json(await pc("GET", "/bureau/maison/securite"))).body.journal;
    const a = (min: number) => T - min * 60_000;
    expect(r).toEqual([
      { quoi: "detecte", genre: "mouvement", nom: "Passage", a: a(30) }, { quoi: "declenchee", a: a(50) }, { quoi: "detecte", genre: "mouvement", nom: "Passage", a: a(60) },
      { quoi: "armee", a: a(100) }, { quoi: "desarmee", a: a(200) },
    ]);
    // Relu moins de vingt secondes après : Home Assistant n'est pas interrogé deux fois.
    await pc("GET", "/bureau/maison/securite");
    expect(historiques).toHaveLength(1);
    m.b.advance(21_000);
  });

  it("sans réglage : la centrale de la maison, aucune caméra ; Home Assistant muet : 503", async () => {
    reglages = {};
    const pc = await m.b.device("pc", "PC", "alice");
    const r = await json(await pc("GET", "/bureau/maison/securite"));
    expect(r.body.alarme.modes).toEqual(["absence", "presence", "nuit"]); expect(r.body.camera).toBeNull();
    m.haEnPanne = true;
    expect((await pc("GET", "/bureau/maison/securite")).status).toBe(503);
    expect((await pc("GET", "/bureau/maison/camera")).status).toBe(503);
  });

  it("les détecteurs choisis dans les Réglages remplacent ceux des pièces ; un historique en panne n'empêche rien", async () => {
    reglages.securite_detecteurs = ["binary_sensor.navigateur"]; histoire = new Error("panne");
    const pc = await m.b.device("pc", "PC", "alice");
    const r = await json(await pc("GET", "/bureau/maison/securite"));
    expect(r.body.detecteurs.map((d: { nom: string }) => d.nom)).toEqual(["Un navigateur"]); expect(r.body.journal).toEqual([]);
    expect(historiques[0]).toEqual(["input_boolean.veille", "binary_sensor.sirene", "binary_sensor.navigateur"]);
  });
});
