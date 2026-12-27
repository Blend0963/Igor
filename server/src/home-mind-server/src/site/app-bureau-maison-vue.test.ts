import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { e, ETATS_MAISON, json, maison, registreMaison, type Maison } from "./app-bureau-maison-test-kit.js";
import { VUE_PAR_MINUTE } from "./app-bureau-maison-vue.js";

const CHAMPS_TUILE = ["actif", "blanc", "commandable", "couleur", "depuis", "id", "nom", "piece", "sait", "texte", "type", "valeur"];
const toutes = (vue: Record<string, any>): any[] => [...vue.pieces.flatMap((p: any) => p.tuiles), ...vue.ailleurs];

describe("le PC administrateur : GET /bureau/maison/vue", () => {
  let m: Maison;
  beforeAll(async () => { m = await maison(); });
  afterAll(() => m.b.close());
  beforeEach(() => m.remettre());

  it("réservée au PC administrateur : le PC borné, le téléphone administrateur, la tablette et un PC dont personne ne répond sont refusés (403)", async () => {
    for (const [role, personne] of [["bureau", "alice"], ["telephone", "alice"], ["tablette", "alice"], ["pc", null]] as const) {
      const d = await m.b.device(role, "X", personne);
      expect((await d("GET", "/bureau/maison/vue")).status, role).toBe(403);
    }
    expect((await fetch(`${m.b.origin}/site/app/bureau/maison/vue`)).status).toBeGreaterThanOrEqual(400);
  });

  it("toute la maison : les pièces dans l'ordre du registre, leurs tuiles, leur température ; rien d'autre que des données", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const r = await pc("GET", "/bureau/maison/vue");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/^application\/json/);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const vue = (await r.json()) as Record<string, any>;
    expect(Object.keys(vue).sort()).toEqual(["ailleurs", "ambiances", "dehors", "jour", "pieces", "securite"]);
    // « Grenier » n'a aucun appareil : elle n'est pas rendue.
    expect(vue.pieces.map((p: any) => p.nom)).toEqual(["Atelier", "Serre"]);
    for (const p of vue.pieces) expect(Object.keys(p).sort()).toEqual(["nom", "temperature", "tuiles"]);
    expect(vue.pieces[0].temperature).toBe(21.4);
    expect(vue.pieces[1].temperature).toBeNull();
    expect(vue.pieces[0].tuiles.map((t: any) => t.id)).toEqual(["light.atelier", "light.blanche", "cover.atelier", "switch.prise_atelier", "fan.atelier"]);
    expect(vue.pieces[1].tuiles.map((t: any) => t.id)).toEqual(["light.serre", "humidifier.serre"]);
    expect(vue.ailleurs.map((t: any) => t.id).sort()).toEqual(["climate.radiateur", "cover.garage", "light.simple", "media_player.enceinte", "vacuum.robot"]);
    expect(vue.dehors).toBe(7.5);
    expect(vue.jour).toBe(false);
    for (const t of toutes(vue)) expect(Object.keys(t).sort(), t.id).toEqual(CHAMPS_TUILE);
  });

  it("une lampe dit sa couleur, son blanc et ce qu'elle sait régler ; les trois types nouveaux sont des tuiles", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const vue = (await json(await pc("GET", "/bureau/maison/vue"))).body;
    const par = new Map(toutes(vue).map((t) => [t.id, t]));
    expect(par.get("light.atelier")).toEqual({
      id: "light.atelier", type: "lampe", nom: "Lampe de l'atelier", piece: "Atelier", actif: true, valeur: 50, texte: "50 %", commandable: true,
      couleur: [255, 120, 0], blanc: { k: null, min: 2200, max: 6500 }, sait: ["niveau", "blanc", "couleur"], depuis: Date.parse("2026-01-01T10:00:00.000Z"),
    });
    expect(par.get("light.blanche")).toMatchObject({ couleur: null, blanc: { k: 3000, min: 2700, max: 5000 }, sait: ["niveau", "blanc"] });
    expect(par.get("light.serre")).toMatchObject({ actif: false, couleur: null, blanc: null, sait: ["niveau"] });
    expect(par.get("light.simple")).toMatchObject({ couleur: null, blanc: null, sait: [] });
    expect(par.get("fan.atelier")).toMatchObject({ type: "ventilateur", actif: true, valeur: 40, texte: "40 %", commandable: true, sait: [], couleur: null, blanc: null });
    expect(par.get("humidifier.serre")).toMatchObject({ type: "humidificateur", actif: false, texte: "éteint", piece: "Serre" });
    expect(par.get("vacuum.robot")).toMatchObject({ type: "aspirateur", actif: false, valeur: 80, texte: "à sa base", piece: null });
  });

  it("la serrure et l'alarme ne sont que dans « securite », en lecture ; jamais une tuile, jamais un identifiant de serrure", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const vue = (await json(await pc("GET", "/bureau/maison/vue"))).body;
    expect(vue.securite).toEqual({
      alarme: { etat: "desarmee", mode: null, modes: ["absence", "presence", "nuit"], desarmable: false },
      serrures: [{ nom: "Porte d'entrée", etat: "verrouillee" }],
      alertes: [],
    });
    expect(toutes(vue).some((t) => /^(lock|alarm_control_panel|camera|person|device_tracker|sensor|scene|script)\./.test(t.id))).toBe(false);
    expect(JSON.stringify(vue)).not.toContain("lock.");
    expect(JSON.stringify(vue)).not.toContain("alarm_control_panel.");
  });

  it("l'alarme : ses états, son mode, et « desarmable » seulement pour un rôle qui désarme, armée, appareil non bloqué", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const sans = await m.b.device("pc_sans_code", "PC 2", "alice");
    const alarme = async (d: typeof pc, etat: string, attrs: Record<string, unknown> = { supported_features: 39 }) => {
      m.etats = [e("alarm_control_panel.maison", etat, attrs)];
      return (await json(await d("GET", "/bureau/maison/vue"))).body.securite.alarme;
    };
    expect(await alarme(pc, "armed_away")).toEqual({ etat: "armee", mode: "absence", modes: ["absence", "presence", "nuit", "vacances"], desarmable: true });
    expect(await alarme(pc, "armed_home")).toMatchObject({ etat: "armee", mode: "presence" });
    expect(await alarme(pc, "armed_night")).toMatchObject({ etat: "armee", mode: "nuit" });
    expect(await alarme(pc, "armed_vacation")).toMatchObject({ etat: "armee", mode: "vacances" });
    expect(await alarme(pc, "armed_custom_bypass")).toMatchObject({ etat: "armee", mode: null });
    expect(await alarme(pc, "arming")).toMatchObject({ etat: "en_cours", desarmable: true });
    expect(await alarme(pc, "pending")).toMatchObject({ etat: "en_cours" });
    expect(await alarme(pc, "triggered")).toMatchObject({ etat: "declenchee", desarmable: true });
    expect(await alarme(pc, "unavailable")).toMatchObject({ etat: "inconnue", mode: null, modes: [] });
    expect(await alarme(pc, "n'importe <b>quoi</b>")).toMatchObject({ etat: "inconnue" });
    // Une centrale qui demande son code pour armer : aucun mode n'est offert d'ici (on arme sans code, ou pas).
    expect(await alarme(pc, "disarmed", { supported_features: 7, code_arm_required: true })).toMatchObject({ etat: "desarmee", modes: [] });
    expect(await alarme(sans, "armed_away")).toMatchObject({ etat: "armee", desarmable: false });
    // Trois codes faux : l'appareil est bloqué, la vue le dit.
    for (let i = 0; i < 3; i++) expect((await pc("POST", "/alarme/desarmer", { code: "000000" })).status).toBe(403);
    expect(await alarme(pc, "armed_away")).toMatchObject({ etat: "armee", desarmable: false });
    m.etats = [];
    expect((await json(await pc("GET", "/bureau/maison/vue"))).body.securite).toEqual({ alarme: null, serrures: [], alertes: [] });
  });

  it("les serrures : nom et état seulement, six au plus", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    m.etats = [
      e("lock.a", "unlocked", { friendly_name: "Porte A" }), e("lock.b", "jammed", { friendly_name: "Porte B" }), e("lock.c", "open", {}),
      ...Array.from({ length: 6 }, (_, n) => e(`lock.plus_${n}`, "locked", { friendly_name: `Porte ${n}` })),
    ];
    const s = (await json(await pc("GET", "/bureau/maison/vue"))).body.securite.serrures;
    expect(s).toHaveLength(6);
    expect(s.slice(0, 3)).toEqual([{ nom: "Porte A", etat: "ouverte" }, { nom: "Porte B", etat: "inconnue" }, { nom: "c", etat: "ouverte" }]);
  });

  it("les alertes : les détecteurs déclenchés que le rôle lit, par leur nom ; jamais un identifiant, six au plus", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const etroit = await m.b.device("pc_etroit", "PC", "alice");
    const d = (id: string, etat: string, classe: string) => e(`binary_sensor.${id}`, etat, { device_class: classe, friendly_name: id });
    m.etats = [d("a", "on", "smoke"), d("b", "off", "smoke"), d("c", "on", "motion"), d("d", "on", "moisture"), d("e", "on", "gas"), d("f", "on", "carbon_monoxide"), d("g", "on", "constructor"), d("h", "unavailable", "gas")];
    const lues = async (x: typeof pc) => (await json(await x("GET", "/bureau/maison/vue"))).body.securite.alertes;
    expect(await lues(pc)).toEqual([{ genre: "monoxyde", nom: "f" }, { genre: "fumee", nom: "a" }, { genre: "gaz", nom: "e" }, { genre: "eau", nom: "d" }]);
    expect(await lues(etroit)).toEqual([]);
    // Huit fuites n'évincent pas la fumée ; un détecteur masqué au mur (la pluie) n'est pas une alerte.
    m.etats = [...Array.from({ length: 8 }, (_, n) => d(`n${n}`, "on", "moisture")), d("z", "on", "smoke")];
    expect(await lues(pc)).toHaveLength(6);
    expect((await lues(pc))[0]).toEqual({ genre: "fumee", nom: "z" });
    m.etats = [d("pluie", "on", "moisture")];
    m.perso = { "binary_sensor.pluie": { masque: true } };
    expect(await lues(pc)).toEqual([]);
  });

  it("les ambiances sont celles que le mur montre : scènes non masquées, scripts et boutons démasqués seulement", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const vue = (await json(await pc("GET", "/bureau/maison/vue"))).body;
    expect(vue.ambiances).toEqual([
      { id: "scene.soiree", nom: "Soirée", piece: "Serre" },
      { id: "script.cinema", nom: "Cinéma", piece: null },
      { id: "input_button.reveil", nom: "Le réveil", piece: null },
    ]);
    // Sans réglage du mur : les scènes seulement.
    m.perso = {};
    expect((await json(await pc("GET", "/bureau/maison/vue"))).body.ambiances.map((a: any) => a.id)).toEqual(["scene.masquee", "scene.soiree"]);
  });

  it("borné par le rôle : ce qu'il ne lit pas n'existe pas ; ce qu'il ne commande pas n'est pas commandable ; les entités protégées sont absentes", async () => {
    const etroit = await m.b.device("pc_etroit", "PC", "alice");
    const vue = (await json(await etroit("GET", "/bureau/maison/vue"))).body;
    const ids = toutes(vue).map((t) => t.id).sort();
    expect(ids).toEqual(["light.atelier", "light.blanche", "light.serre", "light.simple"]);
    expect(toutes(vue).filter((t) => t.commandable).map((t) => t.id).sort()).toEqual(["light.atelier", "light.blanche"]);
    expect(vue.securite.serrures).toEqual([]);
    // Il lit l'alarme mais ne l'arme pas : aucun mode offert. Il lit les scènes mais ne les lance pas : aucune ambiance.
    expect(vue.securite.alarme).toEqual({ etat: "desarmee", mode: null, modes: [], desarmable: false });
    expect(vue.ambiances).toEqual([]);
    expect(vue.dehors).toBeNull();
    expect(vue.jour).toBe(true);
    const pc = await m.b.device("pc", "PC", "alice");
    expect(JSON.stringify((await json(await pc("GET", "/bureau/maison/vue"))).body)).not.toContain("protegee");
  });

  it("les bornes : 30 pièces, 40 tuiles par pièce, 40 ailleurs, 20 ambiances ; noms nettoyés et bornés ; nombres absurdes écartés", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    const zones = Array.from({ length: 35 }, (_, n) => ({ area_id: `z${n}`, name: n === 0 ? `Pièce\u202E\u0007 <script>alert(1)</script> ${"x".repeat(90)}` : `Pièce ${n}` }));
    const lampes = [
      ...Array.from({ length: 45 }, (_, n) => ({ id: `light.z0_${n}`, zone: "z0" })),
      ...Array.from({ length: 34 }, (_, n) => ({ id: `light.z${n + 1}_0`, zone: `z${n + 1}` })),
    ];
    m.zones = [zones, [], { entities: lampes.map((l) => ({ ei: l.id, ai: l.zone })) }];
    m.perso = {};
    m.etats = [
      ...lampes.map((l) => e(l.id, "on", { friendly_name: `L\u0000ampe\u202E ${"y".repeat(100)}`, brightness: 1e9, rgb_color: [300, -4, "x"], supported_color_modes: ["color_temp"], color_temp_kelvin: 1e12, min_color_temp_kelvin: -5, max_color_temp_kelvin: 1e9 }, "pas une date")),
      ...Array.from({ length: 50 }, (_, n) => e(`cover.seul_${n}`, "open", {})),
      ...Array.from({ length: 30 }, (_, n) => e(`scene.s_${n}`, "unknown", { friendly_name: `S ${n}` })),
      e("weather.maison", "sunny", { temperature: 4000 }),
      e("sensor.t", "9999", { device_class: "temperature", unit_of_measurement: "°C" }),
    ];
    const vue = (await json(await pc("GET", "/bureau/maison/vue"))).body;
    expect(vue.pieces).toHaveLength(30);
    expect(vue.pieces[0].tuiles).toHaveLength(40);
    expect(vue.ailleurs).toHaveLength(40);
    expect(vue.ambiances).toHaveLength(20);
    expect(vue.dehors).toBeNull();
    expect(Array.from(vue.pieces[0].nom as string).length).toBeLessThanOrEqual(40);
    expect(vue.pieces[0].nom).not.toMatch(/[\u0000-\u001F\u202A-\u202E]/);
    for (const t of toutes(vue)) {
      expect(Array.from(t.nom as string).length).toBeLessThanOrEqual(60);
      expect(t.nom).not.toMatch(/[\u0000-\u001F\u202A-\u202E]/);
      expect(t.valeur === null || (t.valeur >= 0 && t.valeur <= 100)).toBe(true);
      if (t.type === "lampe") expect(t.depuis).toBeNull();
      expect(t.couleur).toBeNull();
      if (t.blanc) { expect(t.blanc.min).toBeGreaterThanOrEqual(1000); expect(t.blanc.max).toBeLessThanOrEqual(12000); expect(t.blanc.k === null || (t.blanc.k >= t.blanc.min && t.blanc.k <= t.blanc.max)).toBe(true); }
    }
  });

  it("sans registre : aucune pièce, tout est « ailleurs » ; Home Assistant muet : 503 ; 60 par minute et par PC (429)", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    m.zones = "panne" as never;
    const vue = (await json(await pc("GET", "/bureau/maison/vue"))).body;
    expect(vue.pieces).toEqual([]);
    expect(vue.ailleurs.length).toBeGreaterThan(5);
    m.zones = registreMaison();
    m.haEnPanne = true;
    expect(await json(await pc("GET", "/bureau/maison/vue"))).toEqual({ status: 503, body: { error: "unavailable" } });
    m.haEnPanne = false;
    m.b.advance(61_000);
    for (let i = 0; i < VUE_PAR_MINUTE; i++) expect((await pc("GET", "/bureau/maison/vue")).status).toBe(200);
    expect((await pc("GET", "/bureau/maison/vue")).status).toBe(429);
    expect((await (await m.b.device("pc", "PC 2", "alice"))("GET", "/bureau/maison/vue")).status).toBe(200);
  });

  it("le journal ne dit rien de la maison pour une lecture", async () => {
    const pc = await m.b.device("pc", "PC", "alice");
    await pc("GET", "/bureau/maison/vue");
    expect(m.b.journal.filter((l) => /light\.|Atelier|Serre/.test(l))).toEqual([]);
    expect(ETATS_MAISON.length).toBeGreaterThan(0);
  });
});
