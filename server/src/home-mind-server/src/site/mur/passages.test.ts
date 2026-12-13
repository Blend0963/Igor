import { describe, expect, it } from "vitest";
import { lireDeparts, SourcePassages, brancherPiecePassages, boiteSurGrille, RAYON_M } from "./passages.js";
import { resoudre } from "../../pieces/resolveurs.js";

const ZONE = { entity_id: "zone.home", state: "0", attributes: { latitude: 45.5, longitude: 4.8 } };

function faux(o: { places?: unknown[]; departs?: unknown[]; panne?: boolean; statut?: number; library?: string; boite?: unknown[]; boiteStatut?: number } = {}) {
  const appels: string[] = [];
  const geo = {
    enabled: true,
    internal: async (_m: string, chemin: string) => {
      appels.push(chemin);
      if (o.panne) throw new Error("hors ligne");
      if (chemin.startsWith("/geo/places/near")) return { status: o.statut ?? 200, body: { ok: true, library: o.library ?? "ready", places: o.places ?? [] } };
      if (chemin.startsWith("/geo/places/box")) return { status: o.boiteStatut ?? 200, body: { ok: (o.boiteStatut ?? 200) === 200, places: o.boite ?? [] } };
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

  it("une erreur d'igor-geo n'est pas « aucun arrêt » : indisponible", async () => {
    for (const statut of [403, 502, 503]) expect((await new SourcePassages({ geo: faux({ statut }).geo, etats: async () => [ZONE] }).proches()).etat).toBe("indisponible");
    // La boîte en panne après une bibliothèque vide : indisponible aussi.
    expect((await new SourcePassages({ geo: faux({ library: "empty", boiteStatut: 502 }).geo, etats: async () => [ZONE] }).proches()).etat).toBe("indisponible");
  });

  it("bibliothèque vide ou sans arrêt : repli sur places/box, 1 500 m, le plus proche d'abord", async () => {
    const boite = [{ name: "Loin", lat: 45.512, lon: 4.8, subclass: "bus_stop" }, { name: "Mairie", lat: 45.502, lon: 4.801, subclass: "bus_stop" }];
    for (const library of ["empty", "ready"]) {
      const { geo, appels } = faux({ library, boite, departs: [{ line: "4", direction: "Centre", min: 3 }] });
      const p = await new SourcePassages({ geo, etats: async () => [ZONE] }).proches();
      expect(p).toMatchObject({ etat: "ok", arret: { nom: "Mairie" } });
      expect(appels[0]).toContain("r=1500&n=30");
      const box = appels.find((a) => a.startsWith("/geo/places/box"))!;
      expect(box).toMatch(/bbox=45\.48,4\.78,45\.52,4\.82&s=station,halt,subway,tram_stop,bus_stop,bus&n=30$/);
    }
  });

  it("aucun arrêt nulle part : « aucun », gardé 10 min sans redemander Overpass", async () => {
    let t = 1_000_000;
    const { geo, appels } = faux({ library: "empty" });
    const s = new SourcePassages({ geo, etats: async () => [ZONE], now: () => t });
    expect((await s.proches()).etat).toBe("aucun");
    t += 61_000;
    expect((await s.proches()).etat).toBe("aucun");
    expect(appels).toHaveLength(2);
    t += 600_000;
    await s.proches();
    expect(appels).toHaveLength(4);
  });

  it("la pièce passages sans arrêt propose d'en épingler un", async () => {
    brancherPiecePassages(new SourcePassages({ geo: faux().geo, etats: async () => [ZONE] }));
    const r = await resoudre("passages", { arret: "habituel" }, { ecran: "mur", lisible: () => true, etats: async () => [], now: () => 0 } as never);
    expect(r).toMatchObject({ ok: false, erreur: "Aucun arrêt trouvé : épinglez-en un dans l'Explorer." });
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

describe("La boîte de recherche des arrêts, calée sur une grille", () => {
  it("couvre le rayon sans être centrée sur la maison", () => {
    const m = { lat: 45.5071, lon: 4.8133 };
    const [s, o, n, e] = boiteSurGrille(m).split(",").map(Number);
    const dLat = RAYON_M / 111_320, dLon = dLat / Math.cos((m.lat * Math.PI) / 180);
    expect(s).toBeLessThanOrEqual(m.lat - dLat);
    expect(n).toBeGreaterThanOrEqual(m.lat + dLat);
    expect(o).toBeLessThanOrEqual(m.lon - dLon);
    expect(e).toBeGreaterThanOrEqual(m.lon + dLon);
    for (const x of [s, o, n, e]) expect(Math.abs(x * 50 - Math.round(x * 50))).toBeLessThan(1e-9);
    expect(Math.abs((s + n) / 2 - m.lat) + Math.abs((o + e) / 2 - m.lon)).toBeGreaterThan(0.001);
    // Deux maisons proches de la même case donnent la même boîte.
    expect(boiteSurGrille({ lat: 45.5074, lon: 4.8131 })).toBe(boiteSurGrille(m));
  });
});
