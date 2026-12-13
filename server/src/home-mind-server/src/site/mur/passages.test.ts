import { describe, expect, it } from "vitest";
import { lireDeparts, SourcePassages, brancherPiecePassages } from "./passages.js";
import { resoudre } from "../../pieces/resolveurs.js";

const ZONE = { entity_id: "zone.home", state: "0", attributes: { latitude: 45.5, longitude: 4.8 } };

function faux(o: { places?: unknown[]; departs?: unknown[]; panne?: boolean } = {}) {
  const appels: string[] = [];
  const geo = {
    enabled: true,
    internal: async (_m: string, chemin: string) => {
      appels.push(chemin);
      if (o.panne) throw new Error("hors ligne");
      if (chemin.startsWith("/geo/places/near")) return { status: 200, body: { ok: true, places: o.places ?? [] } };
      return { status: 200, body: { ok: true, departures: o.departs ?? [] } };
    },
  };
  return { geo: geo as never, appels };
}

describe("les passages près de la maison", () => {
  it("prend l'arrêt le plus proche puis ses départs, et garde 30 s", async () => {
    let t = 1_000_000;
    const { geo, appels } = faux({
      places: [{ name: "Loin", lat: 45.51, lon: 4.81, subclass: "bus_stop" }, { name: "Gare", lat: 45.501, lon: 4.8, subclass: "station" }],
      departs: [{ mode: "train", line: "TER", direction: "Nord", min: 12 }, { mode: "bus", line: "4", direction: "Centre", min: 3, delay: 2 }, { mode: "bus", line: "x", min: 500 }],
    });
    const s = new SourcePassages({ geo, etats: async () => [ZONE], now: () => t });
    const p = await s.proches();
    expect(p).toEqual({ etat: "ok", arret: { nom: "Gare", sorte: "station" }, departs: [{ mode: "bus", ligne: "4", direction: "Centre", min: 3, retard: 2 }, { mode: "train", ligne: "TER", direction: "Nord", min: 12 }] });
    expect(JSON.stringify(p)).not.toContain("45.5");
    await s.proches();
    expect(appels).toHaveLength(2);
    t += 31_000;
    await s.proches();
    expect(appels.filter((a) => a.startsWith("/geo/transit"))).toHaveLength(2);
    expect(appels.filter((a) => a.startsWith("/geo/places"))).toHaveLength(1);
  });

  it("rend indisponible sans maison connue ni igor-geo, ou en panne", async () => {
    expect((await new SourcePassages({ etats: async () => [ZONE] }).proches()).etat).toBe("indisponible");
    expect((await new SourcePassages({ geo: faux().geo, etats: async () => [] }).proches()).etat).toBe("indisponible");
    expect((await new SourcePassages({ geo: faux({ panne: true }).geo, etats: async () => [ZONE] }).proches()).etat).toBe("indisponible");
    expect((await new SourcePassages({ geo: faux().geo, etats: async () => [ZONE] }).proches()).etat).toBe("aucun");
  });

  it("relit les départs champ par champ", () => {
    expect(lireDeparts("x")).toEqual([]);
    expect(lireDeparts([{ min: 2, line: "1\u0007", direction: "A" }, null, { min: -1, line: "2" }])).toEqual([{ mode: "", ligne: "1", direction: "A", min: 2 }]);
  });

  it("résout la pièce passages", async () => {
    const { geo } = faux({ places: [{ name: "Gare", lat: 45.501, lon: 4.8 }], departs: [{ line: "4", direction: "Centre", min: 3 }] });
    brancherPiecePassages(new SourcePassages({ geo, etats: async () => [ZONE] }));
    const r = await resoudre("passages", { arret: "habituel" }, { ecran: "mur", lisible: () => true, etats: async () => [], now: () => 0 } as never);
    expect(r).toMatchObject({ ok: true, titre: "Gare", donnees: { arret: { nom: "Gare" } } });
  });
});
