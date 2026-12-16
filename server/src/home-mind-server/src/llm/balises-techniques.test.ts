/**
 * 0.94.2 : un modèle local dont le serveur ne reconnaît pas les appels d'outils les écrit en texte
 * (« <tool_call>{…}</tool_call> », « <think>… ») ; ce texte n'est jamais dit ni affiché.
 */
import { describe, expect, it } from "vitest";
import { FiltreBalises } from "./balises-techniques.js";

const passer = (morceaux: string[]) => {
  const f = new FiltreBalises();
  return morceaux.map((m) => f.push(m)).join("") + f.fin();
};

describe("le texte technique d'un modèle n'est jamais dit", () => {
  it("un appel d'outil écrit en texte disparaît, même coupé entre plusieurs morceaux", () => {
    expect(passer(["C'est fait. <tool", "_call>\n{\"name\": \"montrer\", \"arguments\": {\"type\": \"appareil\"}}\n</tool_", "call>"])).toBe("C'est fait. ");
    expect(passer(["<tool_call>{\"name\":\"x\"}</tool_call>Voilà."])).toBe("Voilà.");
  });

  it("une réflexion disparaît, une balise orpheline aussi", () => {
    expect(passer(["<think>je réfléchis", "</think>Bonjour."])).toBe("Bonjour.");
    expect(passer(["Bonjour.</think>"])).toBe("Bonjour.");
    expect(passer(["Il fait 20 degrés.</tool_call>"])).toBe("Il fait 20 degrés.");
  });

  it("un appel jamais fermé ne sort pas à la fin", () => {
    expect(passer(["Je regarde. <tool_call>{\"name\": \"search"])).toBe("Je regarde. ");
  });

  it("le texte ordinaire passe tel quel, chevrons compris", () => {
    expect(passer(["Il fait < 5 degrés ", "et 3 <", " 4."])).toBe("Il fait < 5 degrés et 3 < 4.");
    expect(passer(["Bonjour, ", "c'est fait."])).toBe("Bonjour, c'est fait.");
  });
});
