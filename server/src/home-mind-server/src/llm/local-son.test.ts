import { describe, expect, it } from "vitest";
import { LOCAL_PROTOCOL, LOCAL_TOOL_DEFS } from "./local-protocol.js";
import { localToolList } from "./openai-client.js";

// Retour du 21 décembre 2026 : « baisse le son de la télé de 10 % » à la voix de la maison répondait « l'entité TV
// n'existe pas » : le modèle local n'avait pas l'outil du son de la maison et cherchait une entité.
const nom = (t: (typeof LOCAL_TOOL_DEFS)[number]) => (t.type === "function" ? t.function.name : "");

describe("le son de la maison au modèle local", () => {
  it("regler_son est dans ses outils, avec cible, volume, écart et muet", () => {
    const def = LOCAL_TOOL_DEFS.find((t) => nom(t) === "regler_son");
    expect(def).toBeDefined();
    const props = def!.type === "function" ? Object.keys((def!.function.parameters as { properties: object }).properties) : [];
    expect(props.sort()).toEqual(["cible", "ecart", "muet", "volume"]);
    expect(localToolList(false).map(nom)).toContain("regler_son");
  });

  it("le protocole dit de s'en servir pour la télé au lieu de chercher une entité", () => {
    expect(LOCAL_PROTOCOL).toMatch(/Télé[^\n]*regler_son/);
  });
});
