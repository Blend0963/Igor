/** La voix entraînée qui se tait après un ordre bien fait (llm/parole-entrainee.ts, finMuette). */
import { describe, expect, it } from "vitest";
import { appelRepete, demandeAvecContexte, finMuette, historiqueAlterne, sansBalises } from "./parole-entrainee.js";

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

describe("la forme acceptée par tous les gabarits (0.96.0 : un seul modèle, Ministral)", () => {
  it("le contexte du moment ouvre la demande au lieu d'un second message système", () => {
    expect(demandeAvecContexte("## Maintenant\nmardi 15 décembre 2026, 18:42", "Allume le salon")).toBe("## Maintenant\nmardi 15 décembre 2026, 18:42\n\n## Demande\nAllume le salon");
  });

  it("l'historique alterne strictement, commence par la personne et finit par Igor", () => {
    const u = (content: string) => ({ role: "user" as const, content });
    const a = (content: string) => ({ role: "assistant" as const, content });
    expect(historiqueAlterne([])).toEqual([]);
    expect(historiqueAlterne([a("bonjour"), u("q1"), a("r1")])).toEqual([u("q1"), a("r1")]);
    // Deux demandes de suite (une sans réponse) : réunies ; deux réponses de suite : la dernière.
    expect(historiqueAlterne([u("q1"), u("q2"), a("r1"), a("r2")])).toEqual([u("q1\nq2"), a("r2")]);
    // Une demande restée sans réponse à la fin : retirée (la nouvelle demande la suit).
    expect(historiqueAlterne([u("q1"), a("r1"), u("q2")])).toEqual([u("q1"), a("r1")]);
  });

  it("des balises d'outil seules ne sont pas une réponse", () => {
    expect(sansBalises("</tool_call>\n\n</tool_call>").trim()).toBe("");
    expect(sansBalises("[TOOL_CALLS]montrer[ARGS]").trim()).toBe("montrer");
    expect(sansBalises("Il est 14 h 37.")).toBe("Il est 14 h 37.");
  });

  it("le même appel deux fois dans un tour : la voix passe la main", () => {
    const vus = new Set<string>();
    const meteo = { name: "montrer", input: { type: "meteo", ref: { lieu: "maison", quand: "demain" } } };
    expect(appelRepete([meteo], vus)).toBeUndefined();
    expect(appelRepete([{ name: "montrer", input: { type: "meteo", ref: { lieu: "maison" } } }], vus)).toBeUndefined();
    expect(appelRepete([{ name: "montrer", input: { ref: { quand: "demain", lieu: "maison" }, type: "meteo" } }], vus)).toBe("montrer appelé deux fois à l'identique");
  });
});
