import { afterEach, describe, expect, it, vi } from "vitest";
import { handleToolCall } from "./tool-handler.js";
import { toolRefusal } from "./tool-policy.js";
import { brancherMoments } from "./voiture-moment.js";

// « La voiture vibre » (croquis 245) : le texte noté reste hors du journal ; l'outil n'est qu'aux appareils de la personne.
afterEach(() => { brancherMoments(undefined); vi.restoreAllMocks(); });
describe("car_note_symptom", () => {
  it("note sans écrire le texte au journal", async () => {
    const lignes: string[] = [], notes: string[][] = [];
    for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lignes.push(a.map(String).join(" ")); });
    brancherMoments({ noter: (o, t) => { notes.push([o, t]); } });
    const r = await handleToolCall({} as never, "car_note_symptom", { text: "texte-prive" }, { fromDevice: true, voiturePour: "alice" } as never);
    expect(notes).toEqual([["alice", "texte-prive"]]);
    expect(JSON.stringify(r)).toContain("noted");
    expect(lignes.join("\n")).toContain("car_note_symptom");
    expect(lignes.join("\n")).not.toContain("texte-prive");
  });
  it("refusé hors d'un appareil de la personne : site, tâche planifiée, tablette, invité", () => {
    for (const t of [{}, { unattended: true }, { fromDevice: true }, { fromDevice: true, voiture: true, invite: true }]) expect(toolRefusal("car_note_symptom", t)).toBeDefined();
    expect(toolRefusal("car_note_symptom", { fromDevice: true, voiture: true })).toBeUndefined();
  });
});
