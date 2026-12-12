import { describe, it, expect } from "vitest";
import { etatCle } from "./mur-types.js";

describe("etatCle", () => {
  it("n'ouvre que sur on exact", () => {
    expect(etatCle(() => ({ state: "on" }))).toBe("on");
    expect(etatCle(() => ({ state: "off" }))).toBe("off");
    for (const s of ["ON", "unavailable", "unknown", ""]) expect(etatCle(() => ({ state: s }))).toBe("inconnu");
    expect(etatCle(() => undefined)).toBe("inconnu");
    expect(etatCle(() => { throw new Error("ha"); })).toBe("inconnu");
  });
});
