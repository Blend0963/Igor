import { describe, expect, it } from "vitest";
import { Transitions } from "./transitions.js";

const E = (entity_id: string, state: string, last_changed?: string) => ({ entity_id, state, attributes: {}, ...(last_changed ? { last_changed } : {}) });
const T = Date.UTC(2026, 11, 13, 10, 0, 0);

describe("les transitions", () => {
  it("prend last_changed quand Home Assistant le donne", () => {
    const t = new Transitions();
    t.noter([E("switch.lave_linge", "off", new Date(T - 5 * 60_000).toISOString())], T);
    expect(t.depuis("switch.lave_linge")).toBe(T - 5 * 60_000);
  });

  it("sans last_changed : inconnu à la première lecture, puis l'heure du premier changement vu", () => {
    const t = new Transitions();
    t.noter([E("switch.lave_linge", "on")], T);
    expect(t.depuis("switch.lave_linge")).toBeUndefined();
    t.noter([E("switch.lave_linge", "on")], T + 30_000);
    expect(t.depuis("switch.lave_linge")).toBeUndefined();
    t.noter([E("switch.lave_linge", "off")], T + 60_000);
    expect(t.depuis("switch.lave_linge")).toBe(T + 60_000);
    t.noter([E("switch.lave_linge", "off")], T + 90_000);
    expect(t.depuis("switch.lave_linge")).toBe(T + 60_000);
  });

  it("ignore un last_changed illisible et oublie une entité qui disparaît", () => {
    const t = new Transitions();
    t.noter([E("light.a", "on", "pas une date")], T);
    expect(t.depuis("light.a")).toBeUndefined();
    t.noter([], T + 1);
    expect(t.taille).toBe(0);
  });
});
