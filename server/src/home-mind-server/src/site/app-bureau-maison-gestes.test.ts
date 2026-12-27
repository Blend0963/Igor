import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CODE_BANC, e, json, maison, type Maison } from "./app-bureau-maison-test-kit.js";
import { ALARME_PAR_MINUTE, AMBIANCE_PAR_MINUTE, ETEINDRE_PAR_MINUTE } from "./app-bureau-maison-gestes.js";
import { CONFIRME_MS } from "./bureau-confirme.js";

type Pc = Awaited<ReturnType<Maison["b"]["device"]>>;
const ROUTES: [string, unknown][] = [
  ["/bureau/maison/ambiance", { id: "scene.soiree" }],
  ["/bureau/maison/eteindre", {}],
  ["/bureau/maison/alarme", { mode: "absence" }],
];

describe("le PC administrateur : ambiances, tout éteindre, alarme", () => {
  let m: Maison;
  beforeAll(async () => { m = await maison(); });
  afterAll(() => m.b.close());
  beforeEach(() => m.remettre());

  it("réservées au PC administrateur : PC borné, téléphone administrateur, tablette, PC sans personne : 403, rien ne part", async () => {
    for (const [role, personne] of [["bureau", "alice"], ["telephone", "alice"], ["tablette", "alice"], ["pc", null]] as const) {
      const d = await m.b.device(role, "X", personne);
      for (const [route, corps] of ROUTES) expect((await d("POST", route, corps)).status, `${role} ${route}`).toBe(403);
    }
    for (const [route, corps] of ROUTES) expect((await fetch(`${m.b.origin}/site/app${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) })).status).toBeGreaterThanOrEqual(400);
    expect(m.appels).toEqual([]);
  });

  // ----- les ambiances -----
  it("ambiance : une scène que le mur montre part au premier appel ; un script demande sa confirmation", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    expect(await json(await pc("POST", "/bureau/maison/ambiance", { id: "scene.soiree" }))).toEqual({ status: 200, body: { ok: true } });
    expect(await json(await pc("POST", "/bureau/maison/ambiance", { id: "input_button.reveil" }))).toEqual({ status: 200, body: { ok: true } });
    const un = await json(await pc("POST", "/bureau/maison/ambiance", { id: "script.cinema" }));
    expect(un.status).toBe(409);
    expect(un.body.question).toBe("Lancer « Cinéma » ?");
    expect(m.appels.map((a) => a.service)).toEqual(["scene.turn_on", "input_button.press"]);
    expect(await json(await pc("POST", "/bureau/maison/ambiance", { id: "script.cinema", confirme: un.body.confirme }))).toEqual({ status: 200, body: { ok: true } });
    expect(m.appels).toEqual([
      { service: "scene.turn_on", ids: ["scene.soiree"], data: {} },
      { service: "input_button.press", ids: ["input_button.reveil"], data: {} },
      { service: "script.turn_on", ids: ["script.cinema"], data: {} },
    ]);
    // Le jeton d'un script ne lance pas un autre script, et ne sert pas deux fois.
    m.perso = { ...m.perso, "script.cache": { masque: false } };
    const j = (await json(await pc("POST", "/bureau/maison/ambiance", { id: "script.cinema" }))).body.confirme;
    m.appels.length = 0;
    expect((await pc("POST", "/bureau/maison/ambiance", { id: "script.cache", confirme: j })).status).toBe(409);
    expect((await pc("POST", "/bureau/maison/ambiance", { id: "script.cinema", confirme: j })).status).toBe(409);
    expect(m.appels).toEqual([]);
  });

  it("ambiance : seulement celles que le mur montre (masques compris) ; un identifiant inconnu ou d'un autre genre est refusé", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    // Masquée au mur, script jamais démasqué, inconnue, pas une ambiance : 403.
    for (const id of ["scene.masquee", "script.cache", "scene.fantome", "script.fantome"]) expect((await pc("POST", "/bureau/maison/ambiance", { id })).status, id).toBe(403);
    // Autre chose qu'une scène, un script ou un bouton d'ambiance, ou un corps abîmé : 400.
    for (const corps of [
      { id: "light.atelier" }, { id: "lock.entree" }, { id: "alarm_control_panel.maison" }, { id: "automation.x" }, { id: "button.redemarrer" },
      { id: "scene.*" }, { id: ["scene.soiree"] }, { id: `scene.${"a".repeat(80)}` }, {}, { id: "scene.soiree", service: "lock.unlock" }, { id: "scene.soiree", data: { entity_id: "lock.entree" } },
      { id: "scene.soiree", confirme: "court" },
    ]) expect((await pc("POST", "/bureau/maison/ambiance", corps)).status, JSON.stringify(corps)).toBe(400);
    // Un rôle qui lit les scènes sans les lancer : refusé.
    const etroit = await m.b.device("pc_etroit", "PC étroit", "alice");
    expect((await etroit("POST", "/bureau/maison/ambiance", { id: "scene.soiree" })).status).toBe(403);
    expect(m.appels).toEqual([]);
    m.b.advance(61_000);
    for (let i = 0; i < AMBIANCE_PAR_MINUTE; i++) expect((await pc("POST", "/bureau/maison/ambiance", { id: "scene.soiree" })).status).toBe(200);
    expect((await pc("POST", "/bureau/maison/ambiance", { id: "scene.soiree" })).status).toBe(429);
    m.b.advance(61_000);
    m.haEnPanne = true;
    expect((await pc("POST", "/bureau/maison/ambiance", { id: "scene.soiree" })).status).toBe(503);
  });

  // ----- tout éteindre -----
  it("éteindre : les lampes allumées que le rôle commande, en un appel, sans liste venue du PC", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    expect(await json(await pc("POST", "/bureau/maison/eteindre", {}))).toEqual({ status: 200, body: { ok: true, eteintes: 3 } });
    // Ni la lampe éteinte, ni la lampe protégée, ni autre chose qu'une lampe.
    expect(m.appels).toEqual([{ service: "light.turn_off", ids: ["light.atelier", "light.blanche", "light.simple"], data: {} }]);
    m.appels.length = 0;
    const etroit = await m.b.device("pc_etroit", "PC étroit", "alice");
    expect((await json(await etroit("POST", "/bureau/maison/eteindre", {}))).body).toEqual({ ok: true, eteintes: 2 });
    expect(m.appels).toEqual([{ service: "light.turn_off", ids: ["light.atelier", "light.blanche"], data: {} }]);
    m.appels.length = 0;
    m.etats = [e("light.serre", "off"), e("switch.prise_atelier", "on")];
    expect((await json(await pc("POST", "/bureau/maison/eteindre", {}))).body).toEqual({ ok: true, eteintes: 0 });
    expect(m.appels).toEqual([]);
  });

  it("éteindre : corps vide seulement (400 sinon), quota (429), 503 quand Home Assistant ne répond pas", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    for (const corps of [{ ids: ["lock.entree"] }, { id: "light.atelier" }, { tout: true }, ["light.atelier"]]) expect((await pc("POST", "/bureau/maison/eteindre", corps)).status, JSON.stringify(corps)).toBe(400);
    expect(m.appels).toEqual([]);
    m.haEnPanne = true;
    expect((await pc("POST", "/bureau/maison/eteindre", {})).status).toBe(503);
    m.haEnPanne = false;
    m.b.advance(61_000);
    for (let i = 0; i < ETEINDRE_PAR_MINUTE; i++) expect((await pc("POST", "/bureau/maison/eteindre", {})).status).toBe(200);
    expect((await pc("POST", "/bureau/maison/eteindre", {})).status).toBe(429);
  });

  // ----- l'alarme -----
  const armer = (pc: Pc, corps: unknown) => pc("POST", "/bureau/maison/alarme", corps);

  it("armer : jamais au premier appel ; la question, puis le jeton ; sans code", async () => {
    const pc = await m.b.device("pc_sans_code", "PC", "alice");
    const un = await json(await armer(pc, { mode: "absence" }));
    expect(un.status).toBe(409);
    expect(un.body.question).toBe("Armer l'alarme, mode absence ?");
    expect(m.appels).toEqual([]);
    const deux = await json(await armer(pc, { mode: "absence", confirme: un.body.confirme }));
    expect(deux).toEqual({ status: 200, body: { ok: true, alarme: { etat: "en_cours", mode: "absence", modes: ["absence", "presence", "nuit"], desarmable: false } } });
    expect(m.appels).toEqual([{ service: "alarm_control_panel.alarm_arm_away", ids: ["alarm_control_panel.maison"], data: {} }]);
    m.appels.length = 0;
    for (const [mode, service] of [["presence", "alarm_arm_home"], ["nuit", "alarm_arm_night"]] as const) {
      const j = (await json(await armer(pc, { mode }))).body.confirme;
      expect((await armer(pc, { mode, confirme: j })).status).toBe(200);
      expect(m.appels.at(-1)!.service).toBe(`alarm_control_panel.${service}`);
    }
  });

  it("armer : le jeton est lié au mode et à l'appareil, périme en 60 s et ne sert qu'une fois", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const autre = await m.b.device("pc", "PC 2", "alice");
    const jeton = async () => (await json(await armer(pc, { mode: "absence" }))).body.confirme as string;
    expect((await armer(pc, { mode: "nuit", confirme: await jeton() })).status).toBe(409);
    expect((await armer(autre, { mode: "absence", confirme: await jeton() })).status).toBe(409);
    const j = await jeton();
    m.b.advance(CONFIRME_MS + 1);
    expect((await armer(pc, { mode: "absence", confirme: j })).status).toBe(409);
    // Le jeton d'une action lourde n'arme pas l'alarme.
    const garage = (await json(await pc("POST", "/bureau/maison/action", { id: "cover.garage", action: "basculer" }))).body.confirme;
    expect((await armer(pc, { mode: "absence", confirme: garage })).status).toBe(409);
    expect(m.appels).toEqual([]);
    const bon = await jeton();
    expect((await armer(pc, { mode: "absence", confirme: bon })).status).toBe(200);
    expect((await armer(pc, { mode: "absence", confirme: bon })).status).toBe(409);
    expect(m.appels).toHaveLength(1);
  });

  it("armer : seulement un mode que la centrale offre, seulement désarmée ; jamais « désarmer » par ici", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    // « vacances » n'est pas offert par cette centrale : 403. Un mot hors liste, un code, un service : 400.
    expect((await armer(pc, { mode: "vacances" })).status).toBe(403);
    for (const corps of [
      { mode: "desarmer" }, { mode: "disarm" }, { mode: "desarmee" }, { mode: "alarm_disarm" }, { mode: "" }, {}, { mode: ["absence"] }, { mode: 1 },
      { mode: "absence", code: CODE_BANC }, { mode: "absence", service: "alarm_control_panel.alarm_disarm" }, { mode: "absence", id: "alarm_control_panel.autre" },
      { action: "desarmer", code: CODE_BANC }, { mode: "absence", confirme: "court" },
    ]) expect((await armer(pc, corps)).status, JSON.stringify(corps)).toBe(400);
    // Déjà armée, en cours ou déclenchée : changer de mode pourrait protéger moins. Refusé.
    for (const etat of ["armed_away", "armed_home", "arming", "pending", "triggered", "unavailable"]) {
      m.b.advance(61_000);
      m.etats = [e("alarm_control_panel.maison", etat, { supported_features: 7 })];
      expect((await armer(pc, { mode: "presence" })).status, etat).toBe(403);
    }
    // La centrale demande son code pour armer : rien n'est offert.
    m.b.advance(61_000);
    m.etats = [e("alarm_control_panel.maison", "disarmed", { supported_features: 7, code_arm_required: true })];
    expect((await armer(pc, { mode: "absence" })).status).toBe(403);
    // Pas d'alarme, ou un rôle qui la lit sans l'armer.
    m.etats = [];
    expect((await armer(pc, { mode: "absence" })).status).toBe(403);
    m.remettre();
    expect((await armer(await m.b.device("pc_etroit", "PC étroit", "alice"), { mode: "absence" })).status).toBe(403);
    expect(m.appels).toEqual([]);
    expect(m.appels.some((a) => /disarm/.test(a.service))).toBe(false);
  });

  it("armer : le journal dit le geste, sans le mode ni l'entité ; quota (429) ; 503 quand Home Assistant ne répond pas", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const j = (await json(await armer(pc, { mode: "nuit" }))).body.confirme;
    expect((await armer(pc, { mode: "nuit", confirme: j })).status).toBe(200);
    const lignes = m.b.journal.filter((l) => l.includes(pc.id));
    expect(lignes.some((l) => /alarme armée/.test(l))).toBe(true);
    expect(lignes.filter((l) => /nuit|alarm_control_panel|armed|arm_night/.test(l))).toEqual([]);
    expect(m.b.journal.join("\n")).not.toContain(j);
    m.b.advance(61_000);
    m.haEnPanne = true;
    expect((await armer(pc, { mode: "nuit" })).status).toBe(503);
    m.haEnPanne = false;
    m.b.advance(61_000);
    for (let i = 0; i < ALARME_PAR_MINUTE; i++) expect((await armer(pc, { mode: "nuit" })).status).toBe(409);
    expect((await armer(pc, { mode: "nuit" })).status).toBe(429);
  });

  // ----- désarmer : le chemin compté du téléphone, et lui seul -----
  it("désarmer : par /alarme/desarmer, avec le code à chaque requête ; jamais gardé, jamais au journal, jamais rendu", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const faux = await pc("POST", "/alarme/desarmer", { code: "246802" });
    expect(faux.status).toBe(403);
    const texteFaux = await faux.text();
    const bon = await pc("POST", "/alarme/desarmer", { code: CODE_BANC });
    expect(bon.status).toBe(200);
    const texteBon = await bon.text();
    expect(JSON.parse(texteBon)).toEqual({ ok: true });
    for (const code of [CODE_BANC, "246802"]) {
      expect(m.b.journal.join("\n")).not.toContain(code);
      expect(texteFaux + texteBon).not.toContain(code);
      expect(JSON.stringify(m.b.registry.list())).not.toContain(code);
    }
    // Le code n'a été donné qu'à Home Assistant, par le seul service de désarmement.
    expect(m.appels.filter((a) => JSON.stringify(a).includes(CODE_BANC))).toEqual([{ service: "nives.disarm", ids: [], data: { code: CODE_BANC } }]);
    // Aucune autre route du PC n'accepte un code, et un second désarmement redemande le code.
    expect((await pc("POST", "/alarme/desarmer", {})).status).toBe(400);
    expect((await pc("POST", "/bureau/maison/alarme", { mode: "absence", code: CODE_BANC })).status).toBe(400);
    expect((await pc("POST", "/bureau/maison/action", { id: "alarm_control_panel.maison", action: "basculer", code: CODE_BANC })).status).toBe(400);
  });

  it("désarmer : trois essais comptés par appareil, puis bloqué (423) même avec le bon code ; un rôle sans « disarm » n'essaie jamais", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    for (const reste of [2, 1, 0]) expect(await json(await pc("POST", "/alarme/desarmer", { code: "000000" }))).toEqual({ status: 403, body: { error: "wrong code", left: reste } });
    expect((await pc("POST", "/alarme/desarmer", { code: CODE_BANC })).status).toBe(423);
    expect(m.appels.filter((a) => a.service === "nives.disarm")).toHaveLength(3);
    m.appels.length = 0;
    for (const role of ["pc_sans_code", "bureau", "pc_etroit"]) {
      const d = await m.b.device(role, "X", "alice");
      expect((await d("POST", "/alarme/desarmer", { code: CODE_BANC })).status, role).toBe(403);
    }
    // Ni par la route générale des services.
    expect((await pc("POST", "/service", { service: "alarm_control_panel.alarm_disarm", entity_id: "alarm_control_panel.maison", data: { code: CODE_BANC } })).status).toBe(403);
    expect((await pc("POST", "/service", { service: "nives.disarm", data: { code: CODE_BANC } })).status).toBe(403);
    expect(m.appels).toEqual([]);
  });

  // ----- la serrure -----
  it("la serrure reste en lecture seule : aucune route de la fenêtre Maison ne la commande, quel que soit le corps", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const essais: [string, unknown][] = [
      ["/bureau/maison/action", { id: "lock.entree", action: "basculer" }],
      ["/bureau/maison/action", { id: "lock.entree", action: "regler", valeur: 0 }],
      ["/bureau/maison/ambiance", { id: "lock.entree" }],
      ["/bureau/maison/eteindre", { id: "lock.entree" }],
      ["/bureau/maison/eteindre", {}],
      ["/bureau/maison/alarme", { mode: "absence", id: "lock.entree" }],
      ["/bureau/maison/serrure", { id: "lock.entree", action: "ouvrir" }],
      ["/bureau/maison/serrures", {}],
      ["/bureau/maison/verrou", {}],
    ];
    for (const [route, corps] of essais) {
      const r = await json(await pc("POST", route, corps));
      const j = r.body.confirme;
      if (j) await pc("POST", route, { ...(corps as object), confirme: j });
    }
    expect(m.appels.filter((a) => a.service.startsWith("lock.") || a.ids.some((id) => id.startsWith("lock.")) || /lock\./.test(JSON.stringify(a.data)))).toEqual([]);
    for (const route of ["/bureau/maison/serrure", "/bureau/maison/serrures", "/bureau/maison/verrou"]) expect((await pc("POST", route, {})).status).toBe(404);
  });
});
