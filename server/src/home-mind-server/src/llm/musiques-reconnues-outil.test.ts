/** L'outil `musiques_reconnues` : public des notes, lecture seule, périodes à l'heure de la maison, 1 500 caractères. */
import { afterEach, describe, expect, it } from "vitest";
import { executerMusiquesReconnues, isMusiquesReconnues, MUSIQUES_RECONNUES, outilsMusiquesReconnues, RESULTAT_MAX, setReconnuesAccess } from "./musiques-reconnues-outil.js";
import { toolRefusal } from "./tool-policy.js";
import { ReconnuesStore, type Morceau } from "../musique/reconnues.js";

// Jeudi 10 décembre 2026, 12:00 à Paris (11:00 UTC).
const MIDI = Date.UTC(2026, 11, 10, 11, 0);
const H = 3_600_000;
const morceau = (titre: string, artiste = "Artiste"): Morceau => ({ titre, artiste, album: null, dureeS: null, deezer: null });

function banc() {
  let t = MIDI - 40 * 24 * H;
  const store = new ReconnuesStore({ now: () => t });
  const a = (quand: number, titre: string, appareil: "telephone" | "voiture" | "maison" = "telephone") => { t = quand; store.ranger("camille", morceau(titre), appareil); };
  a(MIDI - 35 * 24 * H, "Il y a cinq semaines");
  a(MIDI - 10 * 24 * H, "Il y a dix jours");
  a(MIDI - 3 * 24 * H, "Il y a trois jours");
  a(MIDI - 13 * H, "Hier soir", "voiture"); // 23:00 la veille
  a(MIDI - 11.5 * H, "Cette nuit"); // 00:30
  a(MIDI - 3 * H, "Ce matin", "maison");
  t = MIDI;
  setReconnuesAccess({ store, fuseau: () => "Europe/Paris", now: () => MIDI });
  return store;
}
const titres = (r: unknown) => ((r as { morceaux: Array<{ titre: string }> }).morceaux ?? []).map((m) => m.titre);

describe("L'outil musiques_reconnues", () => {
  afterEach(() => setReconnuesAccess(undefined));

  it("offert au public des notes seulement ; jamais une tâche ni un appareil limité", () => {
    expect(outilsMusiquesReconnues({ notes: true }).map((t) => t.name)).toEqual([MUSIQUES_RECONNUES]);
    expect(outilsMusiquesReconnues({})).toEqual([]);
    expect(outilsMusiquesReconnues({ notes: true, unattended: true })).toEqual([]);
    expect(outilsMusiquesReconnues({ notes: true, fromDevice: true })).toEqual([]);
    expect(toolRefusal(MUSIQUES_RECONNUES, {})).toBeTruthy();
    expect(isMusiquesReconnues(MUSIQUES_RECONNUES)).toBe(true);
    expect(isMusiquesReconnues("notes_lire")).toBe(false);
  });

  it("sans période : les plus récentes d'abord ; les périodes à l'heure de la maison", () => {
    banc();
    expect(titres(executerMusiquesReconnues({}, "camille"))[0]).toBe("Ce matin");
    expect(titres(executerMusiquesReconnues({ periode: "aujourdhui" }, "camille"))).toEqual(["Ce matin", "Cette nuit"]);
    expect(titres(executerMusiquesReconnues({ periode: "hier" }, "camille"))).toEqual(["Hier soir"]);
    expect(titres(executerMusiquesReconnues({ periode: "semaine" }, "camille"))).toEqual(["Ce matin", "Cette nuit", "Hier soir", "Il y a trois jours"]);
    expect(titres(executerMusiquesReconnues({ periode: "mois" }, "camille"))).toHaveLength(5);
    expect(titres(executerMusiquesReconnues({ q: "soir" }, "camille"))).toEqual(["Hier soir"]);
    const r = executerMusiquesReconnues({ periode: "hier" }, "camille") as unknown as { morceaux: Array<Record<string, unknown>> };
    expect(r.morceaux[0]).toMatchObject({ artiste: "Artiste", appareil: "voiture", quand: expect.stringMatching(/23:00/) });
  });

  it("rend une erreur pour une entrée hors du contrat (zod strict) ou sans personne ; rien d'autre que lire", () => {
    banc();
    for (const x of [{ periode: "annee" }, { q: "x".repeat(61) }, { autre: 1 }, { q: 3 }]) expect(executerMusiquesReconnues(x, "camille"), JSON.stringify(x)).toHaveProperty("error");
    expect(executerMusiquesReconnues({}, undefined)).toHaveProperty("error");
    expect(executerMusiquesReconnues({}, "lea")).toMatchObject({ success: true, morceaux: [] });
  });

  it("le résultat tient en 1 500 caractères et dit combien sont omis", () => {
    const long = new ReconnuesStore({ now: () => MIDI - H });
    for (let i = 0; i < 80; i++) long.ranger("camille", morceau(`Un titre assez long pour remplir la place numéro ${i}`, "Un artiste au nom assez long"), "telephone");
    setReconnuesAccess({ store: long, fuseau: () => "Europe/Paris", now: () => MIDI });
    const r = executerMusiquesReconnues({}, "camille") as { omis?: number };
    expect(JSON.stringify(r).length).toBeLessThanOrEqual(RESULTAT_MAX);
    expect(r.omis).toBeGreaterThan(0);
  });

  it("sans magasin : une erreur", () => {
    expect(executerMusiquesReconnues({}, "camille")).toHaveProperty("error");
  });
});
