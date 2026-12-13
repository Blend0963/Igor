import { describe, expect, it } from "vitest";
import { candidatsDuMur, momentsDuMur, musiqueDe, minuteursDe, type EntreeMoments } from "./en-ce-moment.js";
import { MemoireMur } from "./memoire-mur.js";
import { Transitions } from "./transitions.js";

const T = Date.UTC(2026, 11, 13, 10, 0, 0);
const il = (ms: number) => new Date(T - ms).toISOString();
const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, depuisMs = 3_600_000 * 5) => ({ entity_id, state, attributes, last_changed: il(depuisMs) });

function entree(etats: ReturnType<typeof E>[], o: Partial<EntreeMoments> = {}): EntreeMoments {
  const transitions = new Transitions();
  // Les machines de `fins` étaient en marche juste avant (on a vu leur transition).
  const fins = new Set(o.reglages?.fins ?? ["switch.lave_linge"]);
  transitions.noter(etats.map((e) => (fins.has(e.entity_id) ? { ...e, state: "on" } : e)), T - 3_600_000);
  transitions.noter(etats, T);
  return { etats, lisible: () => true, transitions, agenda: [], minuteurs: [], epingles: [], reglages: { sonnettes: ["binary_sensor.sonnette"] }, memoire: new MemoireMur(), now: T, ...o };
}

describe("En ce moment", () => {
  it("une sonnette allumée depuis 30 s passe en tête, depuis 61 s elle n'est plus là", () => {
    const fumee = E("binary_sensor.fumee", "on", { device_class: "smoke", friendly_name: "Fumée cuisine" });
    const avec = momentsDuMur(entree([fumee, E("binary_sensor.sonnette", "on", { friendly_name: "Sonnette" }, 30_000)]));
    expect(avec.moments.map((m) => m.genre)).toEqual(["sonnette", "alerte"]);
    expect(avec.moments[0].jusqua).toBe(T - 30_000 + 60_000);
    const sans = momentsDuMur(entree([fumee, E("binary_sensor.sonnette", "on", { friendly_name: "Sonnette" }, 61_000)]));
    expect(sans.moments.map((m) => m.genre)).toEqual(["alerte"]);
  });

  it("une sonnette qui n'est pas dans la liste du réglage ne sonne pas", () => {
    const r = momentsDuMur(entree([E("binary_sensor.autre", "on", {}, 5_000)]));
    expect(r.moments).toEqual([]);
  });

  it("cinq moments possibles donnent 3 moments et « 2 autres », dans l'ordre de la planche", () => {
    const etats = [
      E("binary_sensor.sonnette", "on", {}, 10_000),
      E("binary_sensor.fuite", "on", { device_class: "moisture", friendly_name: "Fuite" }),
      E("switch.lave_linge", "off", { friendly_name: "Lave-linge" }, 4 * 60_000),
    ];
    const r = momentsDuMur(entree(etats, {
      reglages: { sonnettes: ["binary_sensor.sonnette"], fins: ["switch.lave_linge"] },
      agenda: [{ titre: "Dentiste", debut: T + 30 * 60_000, journee: false }],
      minuteurs: [{ id: "t1", titre: "Pâtes", fin: T + 5 * 60_000 }],
    }));
    expect(r.moments.map((m) => m.genre)).toEqual(["sonnette", "alerte", "fin"]);
    expect(r.autres).toBe(2);
  });

  it("l'ordre complet : sonnette, alerte, fin, bientôt, en cours, épinglé", () => {
    const etats = [
      E("binary_sensor.sonnette", "on", {}, 10_000),
      E("binary_sensor.fuite", "on", { device_class: "moisture", friendly_name: "Fuite" }),
      E("switch.lave_linge", "off", { friendly_name: "Lave-linge" }, 4 * 60_000),
    ];
    const r = momentsDuMur(entree(etats, {
      reglages: { sonnettes: ["binary_sensor.sonnette"], fins: ["switch.lave_linge"] },
      agenda: [{ titre: "Dentiste", debut: T + 30 * 60_000, journee: false }],
      minuteurs: [{ id: "t1", titre: "Pâtes", fin: T + 5 * 60_000 }],
      epingles: [{ id: "r1", titre: "Les machines" }],
    }));
    expect(r.moments.length + r.autres).toBe(6);
    expect(r.moments.map((m) => m.genre)).toEqual(["sonnette", "alerte", "fin"]);
  });

  it("une alerte d'une entité de maison-eteinte.json › alarmes est exclue", () => {
    const alarme = E("alarm_control_panel.maison", "triggered", { friendly_name: "Alarme" });
    expect(momentsDuMur(entree([alarme])).moments.map((m) => m.genre)).toEqual(["alerte"]);
    expect(momentsDuMur(entree([alarme], { alarmes: ["alarm_control_panel.maison"] })).moments).toEqual([]);
  });

  it("les alertes par défaut : fumée, fuite, gaz, monoxyde, alarme déclenchée ; pas une porte ouverte", () => {
    const etats = [
      E("binary_sensor.a", "on", { device_class: "smoke", friendly_name: "A" }),
      E("binary_sensor.b", "on", { device_class: "moisture", friendly_name: "B" }),
      E("binary_sensor.c", "on", { device_class: "gas", friendly_name: "C" }),
      E("binary_sensor.d", "on", { device_class: "carbon_monoxide", friendly_name: "D" }),
      E("binary_sensor.e", "on", { device_class: "door", friendly_name: "E" }),
      E("binary_sensor.f", "off", { device_class: "smoke", friendly_name: "F" }),
      E("alarm_control_panel.g", "armed_home", { friendly_name: "G" }),
    ];
    const tous = momentsDuMur(entree(etats, { reglages: { sonnettes: [] } }));
    expect(tous.moments.length + tous.autres).toBe(4);
  });

  it("des alertes ajoutées par mur-moments.json comptent aussi", () => {
    const r = momentsDuMur(entree([E("binary_sensor.congel", "on", { friendly_name: "Congélateur" })], { reglages: { sonnettes: [], alertes: ["binary_sensor.congel"] } }));
    expect(r.moments.map((m) => m.titre)).toEqual(["Congélateur"]);
  });

  it("une alerte « Plus tard » ne revient pas avant 1 h", () => {
    const etats = [E("binary_sensor.fuite", "on", { device_class: "moisture", friendly_name: "Fuite" })];
    const memoire = new MemoireMur();
    const id = momentsDuMur(entree(etats, { memoire })).moments[0].id;
    memoire.plusTard(id, T + 3_600_000);
    expect(momentsDuMur(entree(etats, { memoire, now: T + 3_599_000 })).moments).toEqual([]);
    expect(momentsDuMur(entree(etats, { memoire, now: T + 3_600_000 })).moments.map((m) => m.genre)).toEqual(["alerte"]);
  });

  it("un lave-linge passé à l'arrêt il y a 11 min n'est plus là, à 9 min il y est", () => {
    const reglages = { sonnettes: [], fins: ["switch.lave_linge"] };
    const f = (ms: number) => momentsDuMur(entree([E("switch.lave_linge", "off", { friendly_name: "Lave-linge" }, ms)], { reglages })).moments;
    expect(f(11 * 60_000)).toEqual([]);
    const present = f(9 * 60_000);
    expect(present.map((m) => m.genre)).toEqual(["fin"]);
    expect(present[0].jusqua).toBe(T - 9 * 60_000 + 10 * 60_000);
  });

  it("un passage depuis unavailable ou unknown n'est pas une fin (redémarrage de Home Assistant)", () => {
    for (const avant of ["unavailable", "unknown"]) {
      const transitions = new Transitions();
      transitions.noter([E("switch.lave_linge", avant)], T - 3_600_000);
      const apres = [E("switch.lave_linge", "off", { friendly_name: "Lave-linge" }, 60_000)];
      transitions.noter(apres, T);
      const e = { ...entree(apres, { reglages: { sonnettes: [], fins: ["switch.lave_linge"] } }), transitions };
      expect(momentsDuMur(e).moments).toEqual([]);
    }
  });

  it("une sonnette ignorée n'étouffe pas la sonnerie suivante, 5 min plus tard", () => {
    const memoire = new MemoireMur();
    const reglages = { sonnettes: ["binary_sensor.sonnette"] };
    const premiere = momentsDuMur(entree([E("binary_sensor.sonnette", "on", {}, 20_000)], { memoire, reglages })).moments[0];
    memoire.plusTard(premiere.id, T + 3_600_000);
    expect(momentsDuMur(entree([E("binary_sensor.sonnette", "on", {}, 20_000)], { memoire, reglages })).moments).toEqual([]);
    const t5 = T + 5 * 60_000;
    const nouvelle = [{ ...E("binary_sensor.sonnette", "on"), last_changed: new Date(t5 - 20_000).toISOString() }];
    const transitions = new Transitions();
    transitions.noter(nouvelle, t5);
    expect(momentsDuMur({ ...entree(nouvelle, { memoire, reglages, now: t5 }), transitions }).moments.map((m) => m.genre)).toEqual(["sonnette"]);
  });

  it("une alerte mise de côté revient quand elle se redéclenche", () => {
    const memoire = new MemoireMur();
    const alerte = [E("binary_sensor.fuite", "on", { device_class: "moisture", friendly_name: "Fuite" }, 10 * 60_000)];
    const a1 = momentsDuMur(entree(alerte, { memoire })).moments[0];
    memoire.plusTard(a1.id, T + 3_600_000);
    const t20 = T + 20 * 60_000;
    const retombee = [{ ...alerte[0], last_changed: new Date(t20 - 60_000).toISOString() }];
    const transitions = new Transitions();
    transitions.noter(retombee, t20);
    expect(momentsDuMur({ ...entree(retombee, { memoire, now: t20 }), transitions }).moments.map((m) => m.genre)).toEqual(["alerte"]);
  });

  it("l'id reste le même quand l'horloge de Home Assistant avance sur la nôtre (last_changed dans le futur)", () => {
    const reglages = { sonnettes: ["binary_sensor.sonnette"] };
    const futur = [
      { ...E("binary_sensor.sonnette", "on"), last_changed: new Date(T + 5_000).toISOString() },
      { ...E("binary_sensor.fuite", "on", { device_class: "moisture", friendly_name: "Fuite" }), last_changed: new Date(T + 5_000).toISOString() },
    ];
    // Les deux relevés vont dans la même table, comme le fait le cœur.
    const transitions = new Transitions();
    transitions.noter(futur, T);
    const un = momentsDuMur({ ...entree(futur, { reglages }), transitions }).moments.map((m) => m.id);
    transitions.noter(futur, T + 2_000);
    const deux = momentsDuMur({ ...entree(futur, { reglages, now: T + 2_000 }), transitions }).moments.map((m) => m.id);
    expect(un.length).toBe(2);
    expect(deux).toEqual(un);
  });

  it("l'ordre complet des sept genres, la proposition entre bientôt et en cours", () => {
    const etats = [
      E("binary_sensor.sonnette", "on", {}, 10_000),
      E("binary_sensor.fuite", "on", { device_class: "moisture", friendly_name: "Fuite" }),
      E("switch.lave_linge", "off", { friendly_name: "Lave-linge" }, 4 * 60_000),
    ];
    const tous = candidatsDuMur(entree(etats, {
      reglages: { sonnettes: ["binary_sensor.sonnette"], fins: ["switch.lave_linge"] },
      agenda: [{ titre: "Dentiste", debut: T + 30 * 60_000, journee: false }],
      minuteurs: [{ id: "t1", titre: "Pâtes", fin: T + 5 * 60_000 }],
      epingles: [{ id: "r1", titre: "Les machines" }],
      proposition: { id: "proposition-x", genre: "proposition", titre: "Une idée", icone: "mdi:x", boutons: [] },
    }));
    expect(tous.map((c) => c.moment.genre)).toEqual(["sonnette", "alerte", "fin", "bientot", "proposition", "en_cours", "epingle"]);
  });

  it("une machine en marche n'est pas une fin, ni une machine hors de la liste", () => {
    const reglages = { sonnettes: [], fins: ["switch.lave_linge"] };
    expect(momentsDuMur(entree([E("switch.lave_linge", "on", {}, 60_000)], { reglages })).moments).toEqual([]);
    expect(momentsDuMur(entree([E("switch.autre", "off", {}, 60_000)], { reglages })).moments).toEqual([]);
  });

  it("bientôt : un rendez-vous dans l'heure, pas un rendez-vous plus loin, passé ou sur la journée", () => {
    const f = (debut: number, journee = false) => momentsDuMur(entree([], { agenda: [{ titre: "Dentiste", debut, journee }] })).moments;
    expect(f(T + 59 * 60_000).map((m) => m.genre)).toEqual(["bientot"]);
    expect(f(T + 61 * 60_000)).toEqual([]);
    expect(f(T - 60_000)).toEqual([]);
    expect(f(T + 10 * 60_000, true)).toEqual([]);
  });

  it("en cours : la musique et les minuteurs, tant que ça dure", () => {
    const etats = [
      E("media_player.salon", "playing", { friendly_name: "Salon", media_title: "Titre A", media_artist: "Artiste" }),
      E("timer.pates", "active", { friendly_name: "Pâtes", finishes_at: new Date(T + 120_000).toISOString() }),
      E("timer.vieux", "active", { friendly_name: "Vieux", finishes_at: new Date(T - 120_000).toISOString() }),
      E("media_player.chambre", "paused", { friendly_name: "Chambre" }),
    ];
    const m = musiqueDe(etats, () => true);
    expect(m).toEqual({ titre: "Titre A", sous_titre: "Artiste" });
    const min = minuteursDe(etats, () => true, T);
    expect(min.map((x) => x.titre)).toEqual(["Pâtes"]);
    const r = momentsDuMur(entree(etats, { musique: m, minuteurs: min }));
    expect(r.moments.map((x) => x.titre)).toEqual(["Titre A", "Pâtes"]);
    expect(r.moments.every((x) => x.genre === "en_cours")).toBe(true);
  });

  it("épinglé : jusqu'à ce qu'on l'enlève, avec « Retirer »", () => {
    const r = momentsDuMur(entree([], { epingles: [{ id: "r1", titre: "Les machines" }] }));
    expect(r.moments.map((m) => m.genre)).toEqual(["epingle"]);
    expect(r.moments[0].boutons.map((b) => b.libelle)).toEqual(["Retirer"]);
  });

  it("jamais un moment au titre vide, jamais un bouton sans texte, jamais plus de 3 boutons", () => {
    const r = momentsDuMur(entree([], { epingles: [{ id: "r1", titre: "  " }], agenda: [{ titre: " ", debut: T + 60_000, journee: false }], minuteurs: [{ id: "t", titre: "", fin: T + 5000 }] }));
    expect(r.moments).toEqual([]);
    const a = momentsDuMur(entree([E("binary_sensor.f", "on", { device_class: "smoke", friendly_name: "F" })]));
    for (const m of a.moments) {
      expect(m.titre.trim()).not.toBe("");
      expect(m.boutons.length).toBeLessThanOrEqual(3);
      expect(m.boutons.every((b) => b.libelle.trim() !== "")).toBe(true);
    }
  });

  it("ce que le rôle ne lit pas n'est pas un moment", () => {
    const etats = [E("binary_sensor.fuite", "on", { device_class: "moisture", friendly_name: "Fuite" })];
    expect(momentsDuMur(entree(etats, { lisible: () => false })).moments).toEqual([]);
  });

  it("les identifiants des moments sont opaques : aucun identifiant d'entité", () => {
    const r = momentsDuMur(entree([E("binary_sensor.fuite_cave", "on", { device_class: "moisture", friendly_name: "Fuite" })]));
    expect(JSON.stringify(r)).not.toContain("fuite_cave");
  });
});
