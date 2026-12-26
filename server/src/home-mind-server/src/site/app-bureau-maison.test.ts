import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { ACTION_PAR_MINUTE, CHERCHER_PAR_MINUTE, nomNet } from "./app-bureau-maison.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  {
    name: "bureau", device: true, bureau: true, talk: true,
    read: ["light.*", "cover.*", "switch.prise_bureau", "media_player.enceinte", "climate.radiateur", "sensor.temperature"],
    call: [
      { services: ["light.toggle", "light.turn_on", "light.turn_off"], entities: ["light.bureau", "light.salon", "light.longue"] },
      { services: ["cover.toggle", "cover.set_cover_position"], entities: ["cover.*"] },
      { services: ["media_player.media_play_pause"], entities: ["media_player.enceinte"] },
      { services: ["climate.toggle"], entities: ["climate.radiateur"] },
    ],
  },
  { name: "bureau_nu", device: true, bureau: true },
  { name: "tablette", device: true, read: ["light.*"] },
] });

interface Etat { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed: string; last_updated: string }
const e = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): Etat => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });

const ETATS: Etat[] = [
  e("light.bureau", "on", { friendly_name: "Lampe du bureau", brightness: 102 }),
  e("light.salon", "off", { friendly_name: "Plafonnier" }),
  e("light.lecture", "on", { friendly_name: "Lampe de lecture" }),
  e("light.longue", "off", { friendly_name: `Lampe\u202E\u0007 ${"x".repeat(90)}` }),
  e("cover.bureau", "open", { friendly_name: "Volet du bureau", current_position: 40 }),
  e("switch.prise_bureau", "off", { friendly_name: "Prise de l'écran" }),
  e("switch.autre", "on", { friendly_name: "Prise du bureau cachée" }),
  e("media_player.enceinte", "paused", { friendly_name: "Enceinte", volume_level: 0.3 }),
  e("climate.radiateur", "heat", { friendly_name: "Radiateur", current_temperature: 20.5 }),
  e("sensor.temperature", "21", { friendly_name: "Température du bureau" }),
  e("lock.entree", "locked", { friendly_name: "Serrure du bureau" }),
  e("camera.bureau", "idle", { friendly_name: "Caméra du bureau" }),
  e("person.quelquun", "home", { friendly_name: "Bureau personne" }),
];

/** Le registre de Home Assistant : deux pièces ; la lampe « lecture » est au bureau par son appareil. */
const registre = (): unknown[] => [
  [{ area_id: "bureau", name: "Bureau" }, { area_id: "salon", name: "Salon" }],
  [{ id: "app1", name: "Liseuse", area_id: "bureau" }],
  { entities: [
    { ei: "light.bureau", ai: "bureau" }, { ei: "light.lecture", di: "app1" }, { ei: "light.salon", ai: "salon", en: "Lampe du salon" },
    { ei: "cover.bureau", ai: "bureau" }, { ei: "switch.prise_bureau", ai: "bureau" }, { ei: "switch.autre", ai: "bureau" },
    { ei: "media_player.enceinte", ai: "bureau" }, { ei: "climate.radiateur", ai: "bureau" }, { ei: "sensor.temperature", ai: "bureau" },
    { ei: "lock.entree", ai: "bureau" }, { ei: "camera.bureau", ai: "bureau" }, { ei: "light.longue", ai: "salon" },
  ] },
];

const json = async (r: Response) => ({ status: r.status, body: (await r.json()) as Record<string, any> });
const ETAT = { presence: "actif", maison: true, visio: false };

describe("le PC : la pièce, la recherche dans la maison et l'action", () => {
  let b: Bench;
  let etats: Etat[] = ETATS;
  let haEnPanne = false;
  let registreEnPanne = false;
  let zones: unknown[] = registre();
  const appels: { service: string; ids: string[]; data: Record<string, unknown> }[] = [];
  beforeAll(async () => {
    b = await bench(ROLES, {
      ha: {
        states: async () => { if (haEnPanne) throw new Error("panne"); return etats; },
        call: async (domain: string, service: string, ids: string[], data: Record<string, unknown>) => { if (haEnPanne) throw new Error("panne"); appels.push({ service: `${domain}.${service}`, ids, data }); },
      } as never,
      ask: async () => { if (registreEnPanne) throw new Error("panne"); return zones; },
    });
  });
  afterAll(() => b.close());
  beforeEach(() => {
    etats = ETATS; haEnPanne = false; registreEnPanne = false; zones = registre(); appels.length = 0;
    // Les quotas et le registre gardé une minute : chaque essai repart de zéro.
    b.advance(3_700_000);
  });

  it("un rôle sans « bureau » est refusé partout (403), même le téléphone administrateur", async () => {
    for (const role of ["tablette", "telephone"]) {
      const send = await b.device(role, "X", "alice");
      expect((await send("GET", "/bureau/piece")).status).toBe(403);
      expect((await send("GET", "/bureau/maison/chercher?q=lampe")).status).toBe(403);
      expect((await send("POST", "/bureau/maison/action", { id: "light.bureau", action: "basculer" })).status).toBe(403);
    }
    expect(appels).toEqual([]);
  });

  it("la pièce : sans pièce déclarée, null et aucune tuile", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    expect(await json(await pc("GET", "/bureau/piece"))).toEqual({ status: 200, body: { piece: null, tuiles: [] } });
  });

  it("la pièce : les appareils de la zone de Home Assistant du même nom, bornés par ce que le rôle lit", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    expect((await pc("POST", "/bureau/etat", { ...ETAT, piece: "bureau" })).status).toBe(200);
    const r = await json(await pc("GET", "/bureau/piece"));
    expect(r.status).toBe(200);
    expect(r.body.piece).toBe("bureau");
    const ids = r.body.tuiles.map((t: any) => t.id);
    // Ni la serrure, ni la caméra, ni le capteur, ni la prise que le rôle ne lit pas ; la lampe « lecture » vient par son appareil.
    expect(ids).toEqual(["light.lecture", "light.bureau", "cover.bureau", "switch.prise_bureau", "media_player.enceinte", "climate.radiateur"]);
    expect(r.body.tuiles[1]).toEqual({ id: "light.bureau", type: "lampe", nom: "Lampe du bureau", piece: "Bureau", actif: true, valeur: 40, texte: "40 %", commandable: true });
    expect(r.body.tuiles[0]).toMatchObject({ type: "lampe", actif: true, valeur: null, texte: "allumée", commandable: false });
    expect(r.body.tuiles[2]).toEqual({ id: "cover.bureau", type: "volet", nom: "Volet du bureau", piece: "Bureau", actif: true, valeur: 40, texte: "40 %", commandable: true });
    expect(r.body.tuiles[3]).toMatchObject({ type: "prise", actif: false, valeur: null, texte: "éteinte", commandable: false });
    expect(r.body.tuiles[4]).toMatchObject({ type: "son", actif: false, valeur: 30, texte: "en pause", commandable: true });
    expect(r.body.tuiles[5]).toMatchObject({ type: "thermo", actif: true, valeur: 20.5, texte: "20,5 °C", commandable: true });
  });

  it("la pièce : six tuiles au plus", async () => {
    etats = [...ETATS, ...[1, 2, 3, 4].map((n) => e(`light.plus_${n}`, "off", { friendly_name: `Lampe ${n}` }))];
    zones = registre();
    (zones[2] as { entities: unknown[] }).entities.push(...[1, 2, 3, 4].map((n) => ({ ei: `light.plus_${n}`, ai: "bureau" })));
    const pc = await b.device("bureau", "PC", "alice");
    await pc("POST", "/bureau/etat", { ...ETAT, piece: "Bureau" });
    const r = await json(await pc("GET", "/bureau/piece"));
    expect(r.body.tuiles).toHaveLength(6);
  });

  it("la pièce : aucun lien par ressemblance (nom inconnu, nom porté par deux zones, registre absent) : tuiles vides", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    await pc("POST", "/bureau/etat", { ...ETAT, piece: "Bureau du fond" });
    expect((await json(await pc("GET", "/bureau/piece"))).body).toEqual({ piece: "Bureau du fond", tuiles: [] });
    b.advance(3_700_000);
    await pc("POST", "/bureau/etat", { ...ETAT, piece: "Bureau" });
    zones = registre();
    (zones[0] as unknown[]).push({ area_id: "bureau_2", name: "BUREAU" });
    expect((await json(await pc("GET", "/bureau/piece"))).body).toEqual({ piece: "Bureau", tuiles: [] });
    b.advance(3_700_000);
    registreEnPanne = true;
    expect(await json(await pc("GET", "/bureau/piece"))).toEqual({ status: 200, body: { piece: "Bureau", tuiles: [] } });
  });

  it("la pièce d'un PC n'est jamais celle d'un autre", async () => {
    const un = await b.device("bureau", "PC 1", "alice");
    const deux = await b.device("bureau", "PC 2", "alice");
    await un("POST", "/bureau/etat", { ...ETAT, piece: "Bureau" });
    expect((await json(await deux("GET", "/bureau/piece"))).body).toEqual({ piece: null, tuiles: [] });
  });

  it("chercher : dans toute la maison, parmi ce que le rôle lit, sans accents ni casse, par le nom ou la pièce", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    const r = await json(await pc("GET", "/bureau/maison/chercher?q=LAMPE"));
    expect(r.status).toBe(200);
    expect(r.body.resultats.map((t: any) => t.id)).toEqual(["light.lecture", "light.bureau", "light.longue"]);
    expect(r.body.resultats[2]).toMatchObject({ piece: "Salon", commandable: true });
    // Le nom est celui que Home Assistant affiche ; celui du registre ne sert qu'à défaut.
    expect((await json(await pc("GET", "/bureau/maison/chercher?q=plafonnier"))).body.resultats[0]).toMatchObject({ id: "light.salon", nom: "Plafonnier", piece: "Salon" });
    const ecran = await json(await pc("GET", `/bureau/maison/chercher?q=${encodeURIComponent("ecran")}`));
    expect(ecran.body.resultats.map((t: any) => t.id)).toEqual(["switch.prise_bureau"]);
    const parPiece = await json(await pc("GET", "/bureau/maison/chercher?q=salon"));
    expect(parPiece.body.resultats.map((t: any) => t.id)).toEqual(["light.longue", "light.salon"]);
    // Tous les mots doivent y être.
    expect((await json(await pc("GET", "/bureau/maison/chercher?q=lampe%20bureau"))).body.resultats.map((t: any) => t.id)).toEqual(["light.bureau", "light.lecture"]);
  });

  it("chercher : jamais une serrure, une caméra, une personne, un capteur, ni ce que le rôle ne lit pas", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    const r = await json(await pc("GET", "/bureau/maison/chercher?q=bureau"));
    const ids: string[] = r.body.resultats.map((t: any) => t.id);
    expect(ids).toContain("cover.bureau");
    for (const id of ["lock.entree", "camera.bureau", "person.quelquun", "sensor.temperature", "switch.autre"]) expect(ids).not.toContain(id);
    const nu = await b.device("bureau_nu", "PC nu", "alice");
    expect((await json(await nu("GET", "/bureau/maison/chercher?q=bureau"))).body).toEqual({ resultats: [] });
  });

  it("chercher : huit résultats au plus, noms nettoyés et bornés", async () => {
    etats = [...ETATS, ...Array.from({ length: 12 }, (_, n) => e(`light.plus_${n}`, "off", { friendly_name: `Lampe ${n}` }))];
    const pc = await b.device("bureau", "PC", "alice");
    const r = await json(await pc("GET", "/bureau/maison/chercher?q=lampe"));
    expect(r.body.resultats).toHaveLength(8);
    const longue = (await json(await pc("GET", "/bureau/maison/chercher?q=xxxx"))).body.resultats[0];
    expect(Array.from(longue.nom as string).length).toBeLessThanOrEqual(60);
    expect(longue.nom).not.toMatch(/[\u0000-\u001F\u202A-\u202E]/);
    for (const t of r.body.resultats) {
      expect(Object.keys(t).sort()).toEqual(["actif", "commandable", "id", "nom", "piece", "texte", "type", "valeur"]);
      expect(t.id.length).toBeLessThanOrEqual(80);
      expect(Array.from(t.texte as string).length).toBeLessThanOrEqual(40);
    }
  });

  it("chercher : q de 1 à 60 caractères (400 sinon), 60 par minute (429 au-delà), 503 sans Home Assistant", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    expect((await pc("GET", "/bureau/maison/chercher")).status).toBe(400);
    expect((await pc("GET", "/bureau/maison/chercher?q=")).status).toBe(400);
    expect((await pc("GET", `/bureau/maison/chercher?q=${"a".repeat(61)}`)).status).toBe(400);
    expect((await pc("GET", "/bureau/maison/chercher?q=a&q=b")).status).toBe(400);
    expect((await pc("GET", `/bureau/maison/chercher?q=${"a".repeat(60)}`)).status).toBe(200);
    haEnPanne = true;
    expect((await pc("GET", "/bureau/maison/chercher?q=lampe")).status).toBe(503);
    haEnPanne = false;
    b.advance(61_000);
    for (let i = 0; i < CHERCHER_PAR_MINUTE; i++) expect((await pc("GET", "/bureau/maison/chercher?q=lampe")).status).toBe(200);
    expect((await pc("GET", "/bureau/maison/chercher?q=lampe")).status).toBe(429);
    // Le quota d'un PC n'est pas celui d'un autre.
    const autre = await b.device("bureau", "PC 2", "alice");
    expect((await autre("GET", "/bureau/maison/chercher?q=lampe")).status).toBe(200);
    b.advance(61_000);
    expect((await pc("GET", "/bureau/maison/chercher?q=lampe")).status).toBe(200);
  });

  it("action : basculer se traduit en un service fixe par type, sur la seule tuile visée", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    const r = await json(await pc("POST", "/bureau/maison/action", { id: "light.bureau", action: "basculer" }));
    expect(r.status).toBe(200);
    expect(r.body.ok).toBe(true);
    expect(r.body.tuile).toMatchObject({ id: "light.bureau", type: "lampe", actif: false, texte: "éteinte", commandable: true });
    expect((await json(await pc("POST", "/bureau/maison/action", { id: "cover.bureau", action: "basculer" }))).body.tuile).toMatchObject({ actif: false, texte: "fermé" });
    expect((await json(await pc("POST", "/bureau/maison/action", { id: "media_player.enceinte", action: "basculer" }))).body.tuile).toMatchObject({ actif: true, texte: "en lecture" });
    expect((await json(await pc("POST", "/bureau/maison/action", { id: "climate.radiateur", action: "basculer" }))).body.tuile).toMatchObject({ actif: false, texte: "éteint" });
    expect(appels).toEqual([
      { service: "light.toggle", ids: ["light.bureau"], data: {} },
      { service: "cover.toggle", ids: ["cover.bureau"], data: {} },
      { service: "media_player.media_play_pause", ids: ["media_player.enceinte"], data: {} },
      { service: "climate.toggle", ids: ["climate.radiateur"], data: {} },
    ]);
  });

  it("action : régler une lampe (luminosité) ou un volet (position), et rien d'autre", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    expect((await json(await pc("POST", "/bureau/maison/action", { id: "light.salon", action: "regler", valeur: 70 }))).body.tuile).toMatchObject({ actif: true, valeur: 70, texte: "70 %" });
    expect((await json(await pc("POST", "/bureau/maison/action", { id: "light.bureau", action: "regler", valeur: 0 }))).body.tuile).toMatchObject({ actif: false, valeur: 0, texte: "éteinte" });
    expect((await json(await pc("POST", "/bureau/maison/action", { id: "cover.bureau", action: "regler", valeur: 0 }))).body.tuile).toMatchObject({ actif: false, valeur: 0, texte: "fermé" });
    expect(appels).toEqual([
      { service: "light.turn_on", ids: ["light.salon"], data: { brightness_pct: 70 } },
      { service: "light.turn_off", ids: ["light.bureau"], data: {} },
      { service: "cover.set_cover_position", ids: ["cover.bureau"], data: { position: 0 } },
    ]);
    appels.length = 0;
    // Une valeur à virgule est arrondie ; une valeur envoyée avec « basculer » est ignorée.
    await pc("POST", "/bureau/maison/action", { id: "light.salon", action: "regler", valeur: 12.5 });
    await pc("POST", "/bureau/maison/action", { id: "light.salon", action: "basculer", valeur: 80 });
    await pc("POST", "/bureau/maison/action", { id: "light.salon", action: "basculer", valeur: null });
    expect(appels.map((a) => [a.service, a.data])).toEqual([["light.turn_on", { brightness_pct: 13 }], ["light.toggle", {}], ["light.toggle", {}]]);
    appels.length = 0;
    expect((await pc("POST", "/bureau/maison/action", { id: "media_player.enceinte", action: "regler", valeur: 50 })).status).toBe(400);
    expect((await pc("POST", "/bureau/maison/action", { id: "climate.radiateur", action: "regler", valeur: 50 })).status).toBe(400);
    expect(appels).toEqual([]);
  });

  it("action : 403 pour ce que le rôle ne commande pas, ne lit pas, ou qui n'existe pas", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    // Lue mais pas commandable ; lisible mais sans le service « régler » ; pas lue ; inconnue ; capteur.
    for (const corps of [
      { id: "light.lecture", action: "basculer" },
      { id: "switch.prise_bureau", action: "basculer" },
      { id: "switch.autre", action: "basculer" },
      { id: "light.fantome", action: "basculer" },
      { id: "sensor.temperature", action: "basculer" },
      { id: "script.tout_ouvrir", action: "basculer" },
      { id: "scene.depart", action: "basculer" },
    ]) expect((await pc("POST", "/bureau/maison/action", corps)).status, corps.id).toBe(403);
    expect(appels).toEqual([]);
  });

  it("action : jamais une serrure, une alarme, une personne, un traceur ni une caméra, même pour un rôle qui les commanderait", async () => {
    // Un rôle « bureau » ne peut pas les lister (roles.ts) : le refus en dur est essayé avec des droits forcés.
    const large = { ...ROLES.find((r) => r.name === "bureau")!, name: "bureau", read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: false }] };
    const autre = await bench([large], {
      ha: { states: async () => [...ETATS, e("alarm_control_panel.maison", "armed_away"), e("device_tracker.tel", "home")], call: async (d: string, s: string, ids: string[]) => { appels.push({ service: `${d}.${s}`, ids, data: {} }); } } as never,
      ask: async () => registre(),
    });
    try {
      const pc = await autre.device("bureau", "PC", "alice");
      for (const id of ["lock.entree", "alarm_control_panel.maison", "person.quelquun", "device_tracker.tel", "camera.bureau"]) {
        expect((await pc("POST", "/bureau/maison/action", { id, action: "basculer" })).status, id).toBe(403);
      }
      const r = await json(await pc("GET", "/bureau/maison/chercher?q=bureau"));
      expect(r.body.resultats.some((t: any) => /^(lock|camera|person|alarm_control_panel|device_tracker)\./.test(t.id))).toBe(false);
      await pc("POST", "/bureau/etat", { ...ETAT, piece: "Bureau" });
      const piece = await json(await pc("GET", "/bureau/piece"));
      expect(piece.body.tuiles.some((t: any) => /^(lock|camera)\./.test(t.id))).toBe(false);
      expect(appels).toEqual([]);
    } finally {
      autre.close();
    }
  });

  it("action : corps strict (400) : aucun nom de service, aucune autre action, valeur de 0 à 100", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    for (const corps of [
      {},
      { id: "light.bureau" },
      { id: "light.bureau", action: "turn_on" },
      { id: "light.bureau", action: "basculer", service: "lock.unlock" },
      { id: "light.bureau", action: "regler" },
      { id: "light.bureau", action: "regler", valeur: 101 },
      { id: "light.bureau", action: "regler", valeur: -1 },
      { id: "light.bureau", action: "regler", valeur: "50" },
      { id: "light.bureau", action: "regler", valeur: null },
      { id: ["light.bureau", "lock.entree"], action: "basculer" },
      { id: "light.bureau,lock.entree", action: "basculer" },
      { id: "all", action: "basculer" },
      { id: "light.*", action: "basculer" },
      { id: `light.${"a".repeat(80)}`, action: "basculer" },
      { id: "light.bureau", action: "basculer", data: { entity_id: "lock.entree" } },
    ]) expect((await pc("POST", "/bureau/maison/action", corps)).status, JSON.stringify(corps)).toBe(400);
    expect(appels).toEqual([]);
  });

  it("action : 30 par minute (429 au-delà), 503 quand Home Assistant ne répond pas, journal sans nom d'appareil de la maison", async () => {
    const pc = await b.device("bureau", "PC", "alice");
    haEnPanne = true;
    expect((await pc("POST", "/bureau/maison/action", { id: "light.bureau", action: "basculer" })).status).toBe(503);
    haEnPanne = false;
    b.advance(61_000);
    for (let i = 0; i < ACTION_PAR_MINUTE; i++) expect((await pc("POST", "/bureau/maison/action", { id: "light.bureau", action: "basculer" })).status).toBe(200);
    expect((await pc("POST", "/bureau/maison/action", { id: "light.bureau", action: "basculer" })).status).toBe(429);
    expect(appels).toHaveLength(ACTION_PAR_MINUTE);
    expect(b.journal.some((l) => l.includes(pc.id) && l.includes("light.toggle"))).toBe(true);
  });

  it("une tuile indisponible n'est ni active ni commandable", async () => {
    etats = [e("light.bureau", "unavailable", { friendly_name: "Lampe du bureau" })];
    const pc = await b.device("bureau", "PC", "alice");
    const r = await json(await pc("GET", "/bureau/maison/chercher?q=lampe"));
    expect(r.body.resultats[0]).toMatchObject({ actif: false, valeur: null, texte: "indisponible", commandable: false });
    expect((await pc("POST", "/bureau/maison/action", { id: "light.bureau", action: "basculer" })).status).toBe(503);
    expect(appels).toEqual([]);
  });

  it("nomNet : texte brut, borné, sans caractère de contrôle ni de sens d'écriture", () => {
    expect(nomNet("  Lampe\n\tdu \u202Ebureau\u0000  ", 60)).toBe("Lampe du bureau");
    expect(Array.from(nomNet("é".repeat(200), 60)).length).toBe(60);
    expect(nomNet("\u200B\u2066", 60)).toBe("");
  });
});
