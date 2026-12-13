import { describe, it, expect, vi } from "vitest";
import { creerCompositeur, definitionsPieces, executerOutilPieces, outilsPieces, situationEcran } from "./pieces-outils.js";
import { toolRefusal } from "./tool-policy.js";
import { isDeviceTool, deviceCallRefusal } from "./device-turn.js";
import type { ChatRequest } from "./interface.js";
import type { DemandePieces } from "../pieces/demande.js";
import { noterCommandes } from "../pieces/commandes-tour.js";
import { Compositeur } from "../pieces/compositeur.js";

const demande = (over: Partial<DemandePieces> = {}): DemandePieces => ({
  ecran: "mur",
  types: ["meteo", "question", "explorer"],
  acteur: { porte: "mur", personne: "maison", role: "mur", appareil: "d1" },
  droits: { peutAppeler: () => true, son: false },
  ...over,
});
const req = (over: Partial<ChatRequest> = {}): ChatRequest => ({ message: "x", userId: "u", pieces: demande(), ...over });

describe("les outils des pièces", () => {
  it("ne sont offerts qu'à un tour avec écran, jamais à une tâche planifiée", () => {
    expect(outilsPieces(req(), {}).map((d) => d.name).sort()).toEqual(["demander_choix", "montrer", "proposer"]);
    expect(outilsPieces(req({ pieces: undefined }), {})).toEqual([]);
    expect(outilsPieces(req({ unattended: true }), { unattended: true })).toEqual([]);
    expect(outilsPieces(req({ pieces: demande({ types: [] }) }), {})).toEqual([]);
    expect(creerCompositeur(req({ unattended: true }))).toBeUndefined();
    expect(creerCompositeur(req())).toBeInstanceOf(Compositeur);
  });

  it("montrer n'annonce que les types de l'écran ; remplir_formulaire seulement s'il est annoncé", () => {
    const m = definitionsPieces(["meteo"]).find((d) => d.name === "montrer")!;
    expect((m.parameters.properties as Record<string, { enum?: string[] }>).type.enum).toEqual(["meteo"]);
    expect(definitionsPieces(["meteo"]).some((d) => d.name === "remplir_formulaire")).toBe(false);
    expect(definitionsPieces(["formulaire"]).some((d) => d.name === "remplir_formulaire")).toBe(true);
  });

  it("montrer décrit l'itinéraire de l'explorer, avec ses trois formes de lieu", () => {
    const m = definitionsPieces(["explorer"]).find((d) => d.name === "montrer")!;
    expect(m.description).toContain("itineraire");
    expect(m.description).toContain('"de": "maison"');
    expect(m.description).toMatch(/several places|ask/i);
  });

  it("montrer cite schema et mosaique, jamais fiche (posée par le serveur seul)", () => {
    const m = definitionsPieces(["schema", "mosaique", "chronologie", "fiche"]).find((d) => d.name === "montrer")!;
    expect(m.description).toContain("- mosaique:");
    expect(m.description).toContain("- schema:");
    expect(m.description).toContain("network diagram by VLAN");
    expect(m.description).toContain("one tile per machine");
    expect(m.description).not.toMatch(/- fiche:/);
  });

  it("refusés à un tour sans personne, permis à un appareil", () => {
    expect(toolRefusal("montrer", { unattended: true })).toBeTruthy();
    expect(toolRefusal("proposer", { fromDevice: true })).toBeUndefined();
    expect(isDeviceTool("montrer")).toBe(true);
  });

  it("sans compositeur, l'outil répond par un refus", async () => {
    expect(await executerOutilPieces("montrer", { type: "meteo", ref: {} }, undefined)).toHaveProperty("error");
  });

  it("dit au modèle ce que l'écran montre", () => {
    expect(situationEcran(req({ pieces: demande({ resumeEcran: "pAAAAAAAAAA météo" }) }))).toContain("pAAAAAAAAAA");
    expect(situationEcran(req({ pieces: undefined }))).toBeUndefined();
  });

  it("un ⚡ proposé à un appareil suit la politique de l'appareil", async () => {
    const fromDevice = { mayCall: (s: string) => s === "light.turn_off", mayRead: () => true };
    const c = creerCompositeur(req({ fromDevice }), { protegees: new Set(["light.alarme"]) })!;
    const r = await c.proposer({ boutons: [
      { libelle: "A", outil: "call_service", arguments: { domain: "light", service: "turn_off", entity_id: ["light.salon"] } },
      { libelle: "B", outil: "call_service", arguments: { domain: "light", service: "turn_off", entity_id: ["light.alarme"] } },
      { libelle: "C", outil: "call_service", arguments: { domain: "lock", service: "unlock", entity_id: ["lock.p"] } },
    ] });
    expect("ok" in r).toBe(true);
    expect(c.suite.map((b) => b.libelle)).toEqual(["A"]);
  });
});

describe("le mur, clé présente : la liste protégée ne s'applique pas", () => {
  it("sansProtegees lève DEVICE_PROTECTED_ENTITIES, pas le rôle", () => {
    const appel = { domain: "input_boolean", service: "turn_on", entity_id: ["input_boolean.alarme"] };
    const prot = new Set(["input_boolean.alarme"]);
    expect(deviceCallRefusal(appel, { mayCall: () => true, mayRead: () => true }, prot)).toBeTruthy();
    expect(deviceCallRefusal(appel, { mayCall: () => true, mayRead: () => true, sansProtegees: true }, prot)).toBeUndefined();
    expect(deviceCallRefusal(appel, { mayCall: () => false, mayRead: () => true, sansProtegees: true }, prot)).toBeTruthy();
  });
});

describe("les commandes du tour", () => {
  it("note l'état d'avant (lu) et d'après (réponse de Home Assistant)", async () => {
    const c = new Compositeur({ ecran: "fil", types: ["commandes"], contexte: { ecran: "fil", lisible: () => true, etats: async () => [], now: () => 0 } });
    const ha = { getState: vi.fn().mockResolvedValue({ state: "on" }) };
    const input = { domain: "light", service: "turn_off", entity_id: ["light.a"] };
    const avant = await noterCommandes.avant(ha, input);
    noterCommandes.apres(c, input, avant, [{ entity_id: "light.a", state: "off" }], true);
    expect(c.commandes).toEqual([{ entite: "light.a", service: "light.turn_off", ok: true, avant: "on", apres: "off" }]);
  });
});
