/** La voix entraînée qui se tait après un ordre bien fait (llm/parole-entrainee.ts, finMuette). */
import { describe, expect, it } from "vitest";
import { finMuette } from "./parole-entrainee.js";

describe("la voix entraînée qui se tait (0.94.2)", () => {
  const lumiere = { name: "call_service", input: { domain: "light", service: "turn_on", entity_id: "light.salon" }, result: [{ entity_id: "light.salon", state: "on" }] };
  it("un ordre bien fait : silence, la trace garde ce qui a été fait", () => {
    expect(finMuette([lumiere], "Lumière salon allumée.")).toEqual({ silence: true, trace: "Lumière salon allumée." });
    expect(finMuette([lumiere])).toEqual({ silence: true, trace: "C'est fait." });
  });
  it("un échec, une confirmation, rien de fait : toujours une phrase", () => {
    expect(finMuette([{ ...lumiere, result: { error: "Entity is unavailable." } }])).toEqual({ silence: false, phrase: "Je n'ai pas pu le faire." });
    expect(finMuette([{ ...lumiere, result: { confirmation_required: true } }])).toEqual({ silence: false, phrase: "J'attends votre confirmation." });
    expect(finMuette([]).silence).toBe(false);
  });
});

describe("la fin muette sans encart", () => {
  it("un ordre réussi sans encart à montrer se dit en un mot court", () => {
    const faits = [{ name: "liste_ajouter", input: { elements: ["lait"] }, result: { ok: true } }];
    expect(finMuette(faits, undefined, false)).toEqual({ silence: false, phrase: "C'est fait." });
    expect(finMuette(faits, undefined, true)).toEqual({ silence: true, trace: "C'est fait." });
  });
});
