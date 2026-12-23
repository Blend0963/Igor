import { describe, expect, it } from "vitest";
import { proposer, propositionDuMur, type EntreeProposition } from "./propositions.js";
import { MemoireMur } from "./memoire-mur.js";
import { Transitions } from "./transitions.js";

const T = Date.UTC(2026, 11, 13, 10, 0, 0);
const MIN = 60_000;
const E = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, depuisMs = 5 * 3_600_000) => ({ entity_id, state, attributes, last_changed: new Date(T - depuisMs).toISOString() });

function entree(etats: ReturnType<typeof E>[], o: Partial<EntreeProposition> = {}): EntreeProposition {
  const transitions = new Transitions();
  transitions.noter(etats, o.now ?? T);
  return { etats, lisible: () => true, transitions, agenda: [], minuteurs: [], epingles: [], reglages: { sonnettes: [] }, memoire: new MemoireMur(), now: T, nuit: false, passages: true, ...o };
}

const muette = (min: number) => E("sensor.capteur_cave", "unavailable", { friendly_name: "Capteur cave" }, min * MIN);

describe("Igor propose", () => {
  it("la nuit, aucune proposition (même s'il y a de quoi)", () => {
    const etats = [muette(420)];
    expect(propositionDuMur(entree(etats))).toBeDefined();
    expect(propositionDuMur(entree(etats, { nuit: true }))).toBeUndefined();
  });

  it("une entité muette : rien pendant une coupure (moins de 6 h), la proposition ensuite", () => {
    for (const min of [31, 90, 359]) expect(propositionDuMur(entree([muette(min)]))).toBeUndefined();
    const p = proposer(entree([muette(361)]));
    expect(p?.sujet).toBe("muette");
    expect(p?.moment.genre).toBe("proposition");
    expect(p?.moment.boutons.map((b) => b.libelle)).toEqual(["Oui", "Non", "Plus tard"]);
    expect(p?.oui).toEqual({ fiche: "sensor.capteur_cave" });
  });

  it("muette : une entité cachée ou de diagnostic ne dit rien ; un appareil dont une autre entité répond marche encore", () => {
    const appareils = new Map([["camera.jardin", { id: "a1", nom: "Caméra" }], ["sensor.jardin_signal", { id: "a1", nom: "Caméra" }], ["switch.jardin_led", { id: "a1", nom: "Caméra" }]]);
    const cam = E("camera.jardin", "unavailable", { friendly_name: "Caméra du jardin" }, 420 * MIN);
    const signal = (etat: string) => E("sensor.jardin_signal", etat, {}, 420 * MIN);
    const registre = { caches: new Set<string>(), appareils };
    expect(proposer(entree([cam, signal("-60")], { registre }))).toBeUndefined();
    expect(proposer(entree([cam, signal("unavailable")], { registre }))?.sujet).toBe("muette");
    expect(proposer(entree([cam, signal("unknown")], { registre }))?.sujet).toBe("muette");
    // Une valeur restaurée ne prouve pas que l'appareil répond.
    expect(proposer(entree([cam, E("sensor.jardin_signal", "-60", { restored: true }, 420 * MIN)], { registre }))?.sujet).toBe("muette");
    expect(proposer(entree([cam], { registre: { caches: new Set(["camera.jardin"]), appareils } }))).toBeUndefined();
  });

  it("muette : seulement des domaines utiles (pas un bouton, une mise à jour, une scène)", () => {
    for (const id of ["button.redemarrer", "update.coeur", "scene.soiree", "event.sonnerie", "number.x"]) {
      expect(proposer(entree([E(id, "unavailable", { friendly_name: "Truc" }, 420 * MIN)]))).toBeUndefined();
    }
    for (const id of ["sensor.a", "binary_sensor.a", "light.a", "switch.a", "climate.a", "cover.a", "lock.a", "media_player.a", "camera.a"]) {
      expect(proposer(entree([E(id, "unavailable", { friendly_name: "Truc" }, 420 * MIN)]))?.sujet).toBe("muette");
    }
  });

  it("deux « Non » sur homelab coupent le sujet 7 jours", () => {
    const etats = [E("switch.vm_web", "off", { friendly_name: "Machine web" }, 20 * MIN)];
    const memoire = new MemoireMur();
    expect(proposer(entree(etats, { memoire }))?.sujet).toBe("homelab");
    memoire.non("homelab", T);
    memoire.non("homelab", T + 3_600_000);
    const apres = { memoire, now: T + 2 * 3_600_000 };
    expect(proposer(entree(etats, apres))).toBeUndefined();
    const plusTard = T + 3_600_000 + 7 * 86_400_000 + 1;
    const frais = [{ ...etats[0], last_changed: new Date(plusTard - 20 * MIN).toISOString() }];
    expect(proposer(entree(frais, { memoire, now: plusTard }))?.sujet).toBe("homelab");
  });

  it("un sujet coupé dans les réglages ne propose rien", () => {
    const memoire = new MemoireMur();
    memoire.coupeSujet("muette", true);
    expect(proposer(entree([muette(420)], { memoire }))).toBeUndefined();
  });

  it("une entité devenue illisible (rôle changé) ne donne rien", () => {
    const etats = [muette(420)];
    expect(proposer(entree(etats))).toBeDefined();
    expect(proposer(entree(etats, { lisible: () => false }))).toBeUndefined();
  });

  it("une proposition mise de côté (Plus tard) ne revient pas tout de suite", () => {
    const memoire = new MemoireMur();
    const p = proposer(entree([muette(420)], { memoire }))!;
    memoire.plusTard(p.moment.id, T + 3_600_000);
    expect(proposer(entree([muette(420)], { memoire }))).toBeUndefined();
  });

  it("sécurité : une serrure déverrouillée depuis plus de 30 min propose de la verrouiller", () => {
    const etats = [E("lock.entree", "unlocked", { friendly_name: "Porte d'entrée" }, 40 * MIN)];
    const p = proposer(entree(etats));
    expect(p?.sujet).toBe("securite");
    expect(p?.oui).toMatchObject({ service: "lock.lock", entites: ["lock.entree"], repli: "lock.entree" });
    expect(proposer(entree([E("lock.entree", "unlocked", { friendly_name: "Porte" }, 10 * MIN)]))).toBeUndefined();
  });

  it("chauffage : fenêtre ouverte et un seul chauffage allumé : le couper ; plusieurs : la fiche de la fenêtre", () => {
    const fenetre = E("binary_sensor.fenetre_salon", "on", { device_class: "window", friendly_name: "Fenêtre salon" }, 15 * MIN);
    const un = proposer(entree([fenetre, E("climate.salon", "heat", { friendly_name: "Chauffage salon" })]));
    expect(un?.sujet).toBe("chauffage");
    expect(un?.oui).toMatchObject({ service: "climate.turn_off", entites: ["climate.salon"] });
    const deux = proposer(entree([fenetre, E("climate.salon", "heat", { friendly_name: "A" }), E("climate.chambre", "heat", { friendly_name: "B" })]));
    expect(deux?.oui).toEqual({ fiche: "binary_sensor.fenetre_salon" });
    expect(proposer(entree([fenetre, E("climate.salon", "off", { friendly_name: "A" })]))?.sujet).not.toBe("chauffage");
  });

  it("départ : un rendez-vous dans l'heure et des passages connus ; sinon rien", () => {
    const agenda = [{ titre: "Dentiste", debut: T + 40 * MIN, journee: false }];
    const p = proposer(entree([], { agenda }));
    expect(p?.sujet).toBe("depart");
    expect(p?.oui).toEqual({ ouvrir: { ecran: "passages" } });
    expect(proposer(entree([], { agenda, passages: false }))).toBeUndefined();
  });

  it("home lab : une machine arrêtée propose sa fiche", () => {
    const p = proposer(entree([E("switch.vm_web", "off", { friendly_name: "Machine web" }, 20 * MIN)]));
    expect(p?.sujet).toBe("homelab");
    expect(p?.oui).toEqual({ fiche: "switch.vm_web" });
  });

  it("une seule proposition à la fois, la plus urgente d'abord", () => {
    const etats = [muette(420), E("lock.entree", "unlocked", { friendly_name: "Porte" }, 40 * MIN)];
    expect(proposer(entree(etats))?.sujet).toBe("securite");
  });

  it("sans identifiant d'entité dans le moment rendu à la page", () => {
    const p = propositionDuMur(entree([muette(420)]))!;
    expect(JSON.stringify(p)).not.toContain("capteur_cave");
    expect(p.titre.trim()).not.toBe("");
  });
});
