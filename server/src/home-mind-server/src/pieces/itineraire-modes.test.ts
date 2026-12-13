import { describe, expect, it } from "vitest";
import { trajetQuatreModes, MODES_TRAJET, type GeoItineraire } from "./itineraire-modes.js";

// Des lieux publics seulement : la « maison » des essais est la place de la République, à Paris.
const MAISON = { lat: 48.867512, lon: 2.363821 };
const DEST = { nom: "Porte d'Orléans", lat: 48.8233, lon: 2.3258 };

type Rep = { status?: number; body: unknown } | "panne" | "jamais";
function faux(par: Partial<Record<string, Rep>>): { geo: GeoItineraire; appels: Array<{ path: string; body: Record<string, unknown>; maxAnswer?: number }> } {
  const appels: Array<{ path: string; body: Record<string, unknown>; maxAnswer?: number }> = [];
  const geo: GeoItineraire = {
    enabled: true,
    internal: async (_m, path, _who, body, o) => {
      const b = (body ?? {}) as Record<string, unknown>;
      appels.push({ path, body: b, ...(o?.maxAnswer ? { maxAnswer: o.maxAnswer } : {}) });
      const r = par[String(b.mode)] ?? "panne";
      if (r === "panne") throw new Error("off");
      if (r === "jamais") return new Promise(() => {});
      return { status: r.status ?? 200, body: r.body };
    },
  };
  return { geo, appels };
}
const ligne = (n: number) => Array.from({ length: n }, (_, i) => [2.3638 - i * 0.0001, 48.8675 - i * 0.0001]);
const simple = (duration: number, distance: number, extra: Record<string, unknown> = {}) => ({ body: { enabled: true, ok: true, route: { duration, distance, coords: ligne(5), steps: [{ text: "Tournez" }], ...extra } } });
const TRANSIT = {
  body: {
    enabled: true, ok: true, source: "here",
    route: {},
    routes: [1, 2, 3, 4, 5, 6].map((k) => ({
      mode: "transit", duration: 2400 + k * 60, trip_s: 2500 + k * 60, dep: "14:02", arr: "14:44", transfers: 1, walk_min: 7, steps: ["x"], secret: "non",
      lines: [{ mode: "cityTrain", kind: "RER", line: "J", color: "#CEC73D", text_color: "#000000", agency: "SNCF" }],
      legs: [
        { mode: "pedestrian", kind: "à pied", duration: 240, distance: 300, coords: ligne(3), from: "", to: "Gare Saint-Lazare", color: "", line: "" },
        { mode: "cityTrain", kind: "RER", line: "J", color: "#CEC73D", text_color: "#000000", headsign: "Ermont-Eaubonne", stops: 4, dep: "14:08", duration: 900, distance: 9000, coords: ligne(400), from: "Gare Saint-Lazare", to: "Ermont", departure: { name: "Gare Saint-Lazare", platform: "4", hhmm: "14:08", lat: 1, lon: 2 }, arrival: { name: "Ermont" }, intermediate: [{ name: "A" }] },
        { mode: "pedestrian", kind: "à pied", duration: 120, distance: 100, coords: ligne(2), color: "javascript:alert(1)", line: "" },
      ],
    })),
  },
};

describe("trajetQuatreModes : voiture, transports, à pied, vélo, en parallèle", () => {
  it("demande les quatre modes en même temps, depuis la maison arrondie à 100 m, réponse gardée à 1 Mo", async () => {
    const { geo, appels } = faux({ car: simple(1080, 9000, { delay: 240 }), transit: TRANSIT, pedestrian: simple(7800, 6500), bicycle: simple(2460, 7000) });
    const r = await trajetQuatreModes(geo, MAISON, DEST);
    expect(appels.map((a) => a.body.mode).sort()).toEqual(["bicycle", "car", "pedestrian", "transit"]);
    for (const a of appels) {
      expect(a.path).toBe("/geo/call/route");
      expect(a.body.from).toEqual([48.868, 2.364]);
      expect(a.body.to).toEqual([48.8233, 2.3258]);
      expect(a.maxAnswer).toBe(1024 * 1024);
    }
    const car = appels.find((a) => a.body.mode === "car")!;
    expect(car.body).toMatchObject({ tolls: false, orbis: false, alternatives: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.modes.map((m) => m.mode)).toEqual([...MODES_TRAJET]);
    expect(r.modes.map((m) => m.minutes)).toEqual([18, 43, 130, 41]);
    const voiture = r.modes[0];
    expect(voiture).toMatchObject({ distance_m: 9000, retard_min: 4 });
    expect(JSON.stringify(voiture)).not.toContain("Tournez");
  });

  it("les transports : 5 options au plus, champs choisis un par un, tracés allégés, couleurs vérifiées", async () => {
    const { geo } = faux({ transit: TRANSIT });
    const r = await trajetQuatreModes(geo, MAISON, DEST);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.modes.map((m) => m.mode)).toEqual(["transports"]);
    const t = r.modes[0];
    if (t.mode !== "transports") throw new Error("mode");
    expect(t.options).toHaveLength(5);
    const o = t.options[0];
    expect(o).toMatchObject({ trip_s: 2560, dep: "14:02", arr: "14:44", transfers: 1, walk_min: 7 });
    expect(o.lines[0]).toEqual({ kind: "RER", line: "J", color: "#CEC73D", text_color: "#000000" });
    expect(o.legs[1]).toMatchObject({ mode: "cityTrain", kind: "RER", line: "J", headsign: "Ermont-Eaubonne", stops: 4, dep: "14:08", departure: { name: "Gare Saint-Lazare", platform: "4", hhmm: "14:08" } });
    expect(o.legs[1].coords.length).toBeLessThanOrEqual(300);
    expect(o.legs[2].color).toBeUndefined();
    const s = JSON.stringify(t);
    for (const absent of ["secret", "steps", "agency", "intermediate", "\"lat\""]) expect(s, absent).not.toContain(absent);
  });

  it("un mode en panne, refusé ou trop lent est juste absent ; les autres sont là", async () => {
    const { geo } = faux({ car: "jamais", transit: { body: { enabled: true, ok: false, error: "pas de transports en commun pour ce trajet" } }, pedestrian: "panne", bicycle: simple(2460, 7000) });
    const t0 = Date.now();
    const r = await trajetQuatreModes(geo, MAISON, DEST, { delaiModeMs: 200 });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(r.ok && r.modes.map((m) => m.mode)).toEqual(["velo"]);
  });

  it("aucun mode : une erreur claire ; igor-geo coupé : rien n'est demandé", async () => {
    const { geo } = faux({});
    expect(await trajetQuatreModes(geo, MAISON, DEST)).toEqual({ ok: false, erreur: "Aucun trajet n'a pu être calculé pour l'instant." });
    const appels: unknown[] = [];
    const coupe: GeoItineraire = { enabled: false, internal: async () => { appels.push(1); return { status: 200, body: {} }; } };
    expect((await trajetQuatreModes(coupe, MAISON, DEST)).ok).toBe(false);
    expect(appels).toEqual([]);
  });

  it("un tracé illisible ne fait pas un mode ; le tracé part du point arrondi de la maison", async () => {
    const { geo } = faux({ car: { body: { ok: true, route: { duration: 600, coords: [[1, 2]] } } }, pedestrian: simple(600, 500) });
    const r = await trajetQuatreModes(geo, MAISON, DEST);
    expect(r.ok && r.modes.map((m) => m.mode)).toEqual(["pied"]);
    if (!r.ok || r.modes[0].mode === "transports") return;
    expect(r.modes[0].tracé[0]).toEqual([2.364, 48.868]);
  });
});
