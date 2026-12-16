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
      expect(m[demande].content).toMatch(/^## Maintenant\n[\s\S]*\n\n## Demande\n./);
      // Un seul message système, en premier ; personne et Igor en alternance (gabarit de Ministral).
      expect(m.slice(1).some((x) => x.role === "system")).toBe(false);
      const tours = m.slice(1).filter((x) => x.role === "user" || (x.role === "assistant" && !x.tool_calls));
      tours.forEach((x, i) => expect(x.role, ex.famille).toBe(i % 2 === 0 ? "user" : "assistant"));
      const fin = m[m.length - 1];
      expect(fin.role).toBe("assistant");
      expect(fin.tool_calls).toBeUndefined();
      // Une fin muette seulement après un ordre réussi (l'encart suffit) : jamais sans outil, jamais après un échec.
      if (fin.content === "") {
        expect(m.some((x) => x.tool_calls), ex.famille).toBe(true);
        const derniers = m.slice(m.map((x) => x.role).lastIndexOf("assistant", m.length - 2) + 1).filter((x) => x.role === "tool");
        for (const t of derniers) expect(t.content, ex.famille).not.toMatch(/"error"|^\[\]$/);
      }
      // Jamais de code ni de balise dans ce qui est dit.
      expect(fin.content, ex.famille).not.toMatch(/<\/?tool_call>|<think>|\{"|entity_id|_[a-z]+\./);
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
    // Un gros tiers sans outil (le majordome qui salue, remercie, se présente, sait), le reste avec.
    const sansOutil = jeu.filter((e) => !e.messages.some((m) => m.tool_calls)).length / jeu.length;
    expect(sansOutil).toBeGreaterThan(0.28);
    expect(sansOutil).toBeLessThan(0.42);
    // Se présenter, remercier, bavarder : jamais un outil.
    for (const e of jeu.filter((x) => x.famille.startsWith("sans_outil"))) expect(e.messages.some((m) => m.tool_calls), e.famille).toBe(false);
    // `montrer` seulement quand on demande à voir, ou pour la météo (son seul outil).
    for (const e of jeu) if (e.messages.some((m) => m.tool_calls?.some((t) => t.function.name === "montrer"))) expect(e.famille).toMatch(/^(agenda_montrer|meteo|suite)$/);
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

describe("la maison réelle du jeu", () => {
  it("lit un fichier de maison, refuse un identifiant mal formé", async () => {
    const { lireMaison, MAISON_EXEMPLE } = await import("./parole-maison.js");
    expect(lireMaison(JSON.stringify(MAISON_EXEMPLE)).lumieres.length).toBe(3);
    expect(() => lireMaison(JSON.stringify({ ...MAISON_EXEMPLE, lumieres: [{ id: "switch.x", nom: "X", dit: "x" }] }))).toThrow(/lumieres\[0\]\.id/);
  });
  it("ses appareils sont appelés directement, par leur vrai identifiant, sans recherche", async () => {
    const { MAISON_EXEMPLE } = await import("./parole-maison.js");
    const ids = new Set(Object.values(MAISON_EXEMPLE).flat().map((a) => a.id));
    const maison = jeu.filter((e) => e.famille.startsWith("maison_"));
    expect(maison.length).toBeGreaterThan(500);
    for (const e of maison) {
      const appels = e.messages.flatMap((m) => m.tool_calls ?? []);
      expect(appels.some((t) => t.function.name === "search_entities"), e.famille).toBe(false);
      for (const t of appels) for (const id of String(JSON.parse(t.function.arguments).entity_id ?? "").split(",").filter(Boolean)) expect(ids.has(id), id).toBe(true);
    }
  });
});
