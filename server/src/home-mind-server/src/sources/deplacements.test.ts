import { describe, expect, it, vi } from "vitest";
import { duree, executerDeplacement, phrasesHoraires, phrasesTrajet } from "./deplacements.js";

const zone = { entity_id: "zone.home", attributes: { latitude: 48.81234, longitude: 2.12345 } };
const etats = async () => [zone];

function faux(reponses: Record<string, unknown>) {
  return vi.fn(async (_m: string, chemin: string, _q: string, corps?: unknown) => {
    if (chemin === "/geo/call/car_search") return { status: 200, body: reponses.recherche };
    if (chemin === "/geo/call/route") {
      const mode = (corps as { mode: string }).mode;
      return reponses[mode] ? { status: 200, body: reponses[mode] } : { status: 502, body: {} };
    }
    return { status: 404, body: {} };
  });
}

describe("trajet", () => {
  it("part de la maison (au millième) et rend la durée et la distance en voiture", async () => {
    const internal = faux({
      recherche: { ok: true, results: [{ name: "Orléans", lat: 47.9, lon: 1.9 }] },
      car: { ok: true, route: { duration: 5520, distance: 132400, coords: [[2.123, 48.812], [1.9, 47.9]] } },
    });
    const r = await executerDeplacement("trajet", { destination: "Orléans" }, { geo: { enabled: true, internal } as never, etats }) as { de: string; a: string; maintenant: string[] };
    expect(r.de).toBe("la maison");
    expect(r.a).toBe("Orléans");
    const route = internal.mock.calls.find((c) => c[1] === "/geo/call/route" && (c[3] as { mode: string }).mode === "car");
    expect((route![3] as { from: number[] }).from).toEqual([48.812, 2.123]);
    expect(r.maintenant.join(" ; ")).toMatch(/en voiture : 1 h 32 \(132 km\)/);
  });

  it("un départ nommé est cherché, la maison n'est pas le départ", async () => {
    const internal = faux({
      recherche: { ok: true, results: [{ name: "Tours", lat: 47.39, lon: 0.69 }] },
      car: { ok: true, route: { duration: 600, distance: 5000, coords: [[0.69, 47.39], [0.7, 47.4]] } },
    });
    const r = await executerDeplacement("trajet", { destination: "Tours", depart: "Blois" }, { geo: { enabled: true, internal } as never, etats }) as { de: string };
    expect(r.de).toBe("Tours");
    expect(internal.mock.calls.filter((c) => c[1] === "/geo/call/car_search")).toHaveLength(2);
  });

  it("sans carte ni destination : une erreur, jamais une durée inventée", async () => {
    expect(await executerDeplacement("trajet", { destination: "Orléans" }, { geo: { enabled: false, internal: vi.fn() } as never, etats })).toHaveProperty("error");
    expect(await executerDeplacement("trajet", {}, { geo: { enabled: true, internal: vi.fn() } as never, etats })).toHaveProperty("error");
    expect(await executerDeplacement("trajet", { destination: "Orléans" }, undefined)).toHaveProperty("error");
  });

  it("met les durées en mots", () => {
    expect(duree(45)).toBe("45 min");
    expect(duree(92)).toBe("1 h 32");
    expect(duree(120)).toBe("2 h");
    expect(phrasesTrajet([{ mode: "pied", minutes: 30, tracé: [] }])).toEqual(["à pied : 30 min"]);
  });
});

describe("horaires", () => {
  it("regroupe les départs par sens", () => {
    const p = phrasesHoraires([
      { mode: "train", ligne: "J", direction: "Paris Saint-Lazare", min: 6 },
      { mode: "train", ligne: "J", direction: "Mantes-la-Jolie", min: 12 },
      { mode: "train", ligne: "J", direction: "Paris Saint-Lazare", min: 21 },
    ]);
    expect(p).toEqual(["ligne J vers Paris Saint-Lazare : dans 6 et 21 min", "ligne J vers Mantes-la-Jolie : dans 12 min"]);
  });

  it("passe la ligne et le sens à la source, et dit l'arrêt", async () => {
    const horaires = vi.fn(async () => ({ etat: "ok" as const, arret: "Gare de X", departs: [{ mode: "train", ligne: "J", direction: "Paris Saint-Lazare", min: 4 }] }));
    const r = await executerDeplacement("horaires", { ligne: "J", sens: "Saint-Lazare" }, { etats, horaires });
    expect(horaires).toHaveBeenCalledWith({ ligne: "J", sens: "Saint-Lazare" });
    expect(r).toEqual({ arret: "Gare de X", departs: ["ligne J vers Paris Saint-Lazare : dans 4 min"] });
  });

  it("une ligne qui ne passe pas près de la maison, ou une panne : une erreur", async () => {
    expect(await executerDeplacement("horaires", { ligne: "Z" }, { etats, horaires: async () => ({ etat: "introuvable" }) })).toHaveProperty("error");
    expect(await executerDeplacement("horaires", { ligne: "J" }, { etats, horaires: async () => ({ etat: "indisponible" }) })).toHaveProperty("error");
    expect(await executerDeplacement("horaires", { ligne: "J" }, { etats, horaires: async () => ({ etat: "sans_depart", arret: "Gare de X", ligne: "J" }) })).toEqual({ arret: "Gare de X", departs: ["ligne J : aucun départ dans les 2 prochaines heures"] });
  });
});
