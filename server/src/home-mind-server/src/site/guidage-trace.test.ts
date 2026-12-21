import { describe, expect, it } from "vitest";
import { lireTrace, TRACE_DUREE, TracesGuidage } from "./guidage-trace.js";

const trace = (seq = 1, extra: Record<string, unknown> = {}) => ({
  v: 1, seq, points: [[2.0, 48.5], [2.1, 48.5]], depart_ms: 1_800_000_000_000, destination: { nom: "Brive", lat: 45.15, lon: 1.53 }, ...extra,
});

describe("la route du téléphone (croquis 157, § 4.2)", () => {
  it("est lue strictement", () => {
    expect(lireTrace(trace())).toBeDefined();
    expect(lireTrace({ ...trace(), inconnu: 1 })).toBeUndefined();
    expect(lireTrace(trace(1, { points: [[2, 48.5]] }))).toBeUndefined();
    expect(lireTrace(trace(1, { points: Array.from({ length: 401 }, () => [2, 48]) }))).toBeUndefined();
    expect(lireTrace(trace(1, { points: [[2, 95], [2, 48]] }))).toBeUndefined();
    expect(lireTrace(trace(1, { etapes: [1, 2, 3, 4].map(() => ({ nom: "x", lat: 1, lon: 1 })) }))).toBeUndefined();
    expect(lireTrace(trace(1, { destination: { nom: "\u200b", lat: 1, lon: 1 } }))).toBeUndefined();
    expect(lireTrace(trace(1, { destination: { nom: "A".repeat(90), lat: 1, lon: 1 } }))?.destination.nom).toHaveLength(60);
  });

  it("est gardée par propriétaire, en mémoire, 3 h, tant que le téléphone est dans la voiture", () => {
    let t = 1000;
    let aBord = true;
    const traces = new TracesGuidage({ dansLaVoiture: () => aBord, now: () => t });
    expect(traces.poser("zoe", "tel1", trace())).toBe(true);
    expect(traces.pour("zoe")?.destination.nom).toBe("Brive");
    expect(traces.pour("leo")).toBeUndefined();
    t += TRACE_DUREE;
    expect(traces.pour("zoe")).toBeUndefined();
    traces.poser("zoe", "tel1", trace(2));
    aBord = false;
    expect(traces.pour("zoe")).toBeUndefined();
    aBord = true;
    expect(traces.pour("zoe")).toBeUndefined(); // oubliée pour de bon
  });

  it("ignore une trace plus ancienne, s'oublie à la fin du guidage et avec l'appareil", () => {
    const traces = new TracesGuidage({ dansLaVoiture: () => true });
    traces.poser("zoe", "tel1", trace(5, { destination: { nom: "Nouvelle", lat: 1, lon: 1 } }));
    traces.poser("zoe", "tel1", trace(4));
    expect(traces.pour("zoe")?.destination.nom).toBe("Nouvelle");
    expect(traces.poser("zoe", "tel1", { v: 2 })).toBe(false);
    traces.oublier("zoe", "autre");
    expect(traces.pour("zoe")).toBeDefined();
    traces.oublier("zoe", "tel1");
    expect(traces.pour("zoe")).toBeUndefined();
    traces.poser("zoe", "tel1", trace());
    traces.oublierAppareil("tel1");
    expect(traces.pour("zoe")).toBeUndefined();
  });
});
