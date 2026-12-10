import { describe, it, expect } from "vitest";
import { keyPresence, everyoneAway, presenceLine } from "./presence.js";
import { findIssues, houseContext } from "./house-watch.js";
import type { EntityState } from "../ha/client.js";

const NOW = new Date("2026-12-10T12:00:00Z");
const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, changedMinAgo = 0): EntityState => {
  const at = new Date(NOW.getTime() - changedMinAgo * 60_000).toISOString();
  return { entity_id, state, attributes, last_changed: at, last_updated: at };
};
const out = [st("person.a", "not_home"), st("person.b", "work")];
const home = [st("person.a", "home")];
const salon = st("light.salon", "on", { friendly_name: "Salon" }, 30);

describe("keyPresence", () => {
  it("reads the key's three states", () => {
    expect(keyPresence("on")).toBe("verifiee");
    expect(keyPresence("off")).toBe("absente");
    for (const s of ["unavailable", "unknown", "", undefined]) expect(keyPresence(s)).toBe("inconnue");
  });
});

describe("everyoneAway", () => {
  it("key checked in: at home for certain, even with the phones away (Wi-Fi cut)", () => {
    expect(everyoneAway(out, "verifiee")).toBe(false);
  });
  it("key taken out: the current clues, unchanged", () => {
    expect(everyoneAway(out, "absente")).toBe(true);
    expect(everyoneAway(home, "absente")).toBe(false);
    expect(everyoneAway(out, undefined)).toBe(true);
    expect(everyoneAway(home, undefined)).toBe(false);
  });
  it("key unknown (station silent): never concludes « gone »", () => {
    expect(everyoneAway(out, "inconnue")).toBe(false);
  });
});

describe("the house watch with the key", () => {
  it("no « nobody home » alert while the key is in place", () => {
    expect(findIssues([...out, salon], NOW, new Set(), "verifiee")).toEqual([]);
  });
  it("the alert as before once the key is taken out, or with no key set", () => {
    for (const key of ["absente", undefined] as const) {
      expect(findIssues([...out, salon], NOW, new Set(), key)).toEqual([expect.objectContaining({ key: "away-lights" })]);
    }
  });
  it("no « nobody home » alert while the key cannot be read", () => {
    expect(findIssues([...out, salon], NOW, new Set(), "inconnue")).toEqual([]);
  });
});

describe("the model's context", () => {
  const noForecast = async () => undefined;
  it("says the owner is home for certain with the key in place", async () => {
    const lines = await houseContext(out, noForecast, "verifiee");
    expect(lines).toContain(presenceLine("verifiee"));
    expect(presenceLine("verifiee")).toMatch(/at home for certain/);
  });
  it("tells not to conclude anyone left when the key is unknown", async () => {
    expect(await houseContext(out, noForecast, "inconnue")).toContain(presenceLine("inconnue"));
    expect(presenceLine("inconnue")).toMatch(/do not conclude/i);
  });
  it("adds nothing without a key set", async () => {
    expect((await houseContext(out, noForecast)).some((l) => /key/i.test(l))).toBe(false);
  });
});

describe("HouseWatch reads the key", () => {
  it("stays quiet about lights while the key is in place, warns once it is out", async () => {
    const { HouseWatch } = await import("./house-watch.js");
    const { vi } = await import("vitest");
    let key: KeyPresenceOrNone = "verifiee";
    const notify = vi.fn(async () => {});
    const watch = new HouseWatch(
      { readStates: async () => [...out, salon], presenceKey: async () => key, notify, userId: "default", timeZone: async () => "Europe/Paris", language: async () => "fr" },
      { mode: "on", quietHours: "", maxPerDay: 5, intervalMinutes: 5, plain: true }
    );
    await watch.check(NOW);
    expect(notify).not.toHaveBeenCalled();
    key = "inconnue";
    await watch.check(new Date(NOW.getTime() + 5 * 60_000));
    expect(notify).not.toHaveBeenCalled();
    key = "absente";
    await watch.check(new Date(NOW.getTime() + 10 * 60_000));
    expect(notify).toHaveBeenCalledTimes(1);
  });
  it("a key that cannot be read counts as unknown, not as gone", async () => {
    const { HouseWatch } = await import("./house-watch.js");
    const { vi } = await import("vitest");
    const notify = vi.fn(async () => {});
    const watch = new HouseWatch(
      { readStates: async () => [...out, salon], presenceKey: async () => { throw new Error("HA down"); }, notify, userId: "default", timeZone: async () => "Europe/Paris", language: async () => "fr" },
      { mode: "on", quietHours: "", maxPerDay: 5, intervalMinutes: 5, plain: true }
    );
    await watch.check(NOW);
    expect(notify).not.toHaveBeenCalled();
  });
});
type KeyPresenceOrNone = import("./presence.js").KeyPresence | undefined;
