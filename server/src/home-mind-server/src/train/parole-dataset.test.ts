import { describe, expect, it } from "vitest";
import { construireJeuParole, verifierAppel, FAMILLES } from "./parole-dataset.js";
import { outilsVoixEntrainee, outilsVoixReference } from "./parole-outils.js";
import { CONSIGNE_PAROLE_ENTRAINEE } from "../llm/parole-entrainee.js";

const jeu = construireJeuParole(3000, 7);
const outils = outilsVoixEntrainee();

describe("le jeu d'entraînement de la voix", () => {
  it("n'appelle que de vrais outils, avec des arguments conformes à leur schéma", () => {
    const erreurs: string[] = [];
    for (const ex of jeu) for (const msg of ex.messages) for (const tc of msg.tool_calls ?? []) {
      for (const e of verifierAppel(outils, tc.function.name, JSON.parse(tc.function.arguments))) erreurs.push(`${ex.famille} : ${e}`);
    }
    expect([...new Set(erreurs)]).toEqual([]);
  });

  it("a la forme du moteur : consigne fixe, contexte juste avant la demande, réponse dite à la fin", () => {
    for (const ex of jeu) {
      const m = ex.messages;
      expect(m[0]).toEqual({ role: "system", content: CONSIGNE_PAROLE_ENTRAINEE });
      const demande = m.map((x) => x.role).lastIndexOf("user");
      expect(m[demande - 1].content).toMatch(/^## Maintenant\n/);
      const fin = m[m.length - 1];
      expect(fin.role).toBe("assistant");
      expect(fin.tool_calls).toBeUndefined();
      expect(fin.content.trim().length).toBeGreaterThan(0);
      // Chaque résultat d'outil répond à un appel du message précédent.
      m.forEach((x, i) => { if (x.role === "tool") expect(m.slice(0, i).some((y) => y.tool_calls?.some((t) => t.id === x.tool_call_id))).toBe(true); });
    }
  });

  it("est reproductible et varié", () => {
    expect(JSON.stringify(construireJeuParole(50, 7))).toBe(JSON.stringify(construireJeuParole(50, 7)));
    expect(new Set(jeu.map((e) => e.famille)).size).toBeGreaterThanOrEqual(FAMILLES.length - 5);
    const demandes = new Set(jeu.map((e) => e.messages.filter((m) => m.role === "user").pop()!.content));
    expect(demandes.size).toBeGreaterThan(2000);
  });

  it("sert la plupart des outils de la voix, et surtout les ordres de la maison", () => {
    const appeles = new Set(jeu.flatMap((e) => e.messages.flatMap((m) => m.tool_calls?.map((t) => t.function.name) ?? [])));
    for (const n of ["search_entities", "call_service", "get_entities", "actualites", "bourse", "agenda_lire", "agenda_ajouter", "liste_ajouter", "schedule_task", "phone_minuteur", "montrer"]) expect(appeles, n).toContain(n);
    expect(appeles.size).toBeGreaterThanOrEqual(30);
    const avecOutil = jeu.filter((e) => e.messages.some((m) => m.tool_calls)).length;
    expect(avecOutil / jeu.length).toBeGreaterThan(0.75);
  });

  it("ne contient aucune donnée de la maison réelle", () => {
    const texte = JSON.stringify(jeu);
    expect(texte).not.toMatch(/10\.45\.|192\.168\.|@|https?:\/\/(?!exemple\.fr)/);
  });

  it("les outils raccourcis gardent les noms et les champs obligatoires, et coûtent environ moitié moins", () => {
    const ref = outilsVoixReference();
    expect(outils.map((t) => t.type === "function" && t.function.name).sort()).toEqual(ref.map((t) => t.type === "function" && t.function.name).sort());
    for (const t of ref) if (t.type === "function") {
      const c = outils.find((x) => x.type === "function" && x.function.name === t.function.name)!;
      expect(c.type === "function" && (c.function.parameters as { required?: string[] })?.required).toEqual((t.function.parameters as { required?: string[] })?.required);
    }
    expect(JSON.stringify(outils).length).toBeLessThan(JSON.stringify(ref).length * 0.6);
  });
});
