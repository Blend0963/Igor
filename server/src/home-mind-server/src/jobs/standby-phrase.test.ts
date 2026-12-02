import { describe, expect, it, vi } from "vitest";
import { StandbyPhrase, cleanPhrase, phraseQuestion } from "./standby-phrase.js";

describe("cleanPhrase", () => {
  it("keeps one plain sentence, without quotes or markup", () => {
    expect(cleanPhrase('« Il fera 3° demain matin, pensez à couvrir les plantes. »')).toBe("Il fera 3° demain matin, pensez à couvrir les plantes.");
    expect(cleanPhrase("**Tout est calme ce soir**")).toBe("Tout est calme ce soir.");
  });
  it("keeps the first line only", () => {
    expect(cleanPhrase("Le salon est éclairé.\nAutre chose, plus longue.")).toBe("Le salon est éclairé.");
  });
  it("refuses nothing, a refusal to answer and a text too long to read at a glance", () => {
    expect(cleanPhrase("")).toBeUndefined();
    expect(cleanPhrase(undefined)).toBeUndefined();
    expect(cleanPhrase("x".repeat(141))).toBeUndefined();
  });
});

describe("phraseQuestion", () => {
  it("gives the model the house's lines, the hour, and the sentences already shown", () => {
    const q = phraseQuestion(["Weather Maison: rainy, 4°", "Lights on: Salon"], "mercredi 21:14", ["Tout est calme."]);
    expect(q).toContain("mercredi 21:14");
    expect(q).toContain("Weather Maison: rainy, 4°");
    expect(q).toContain("Lights on: Salon");
    expect(q).toContain("Tout est calme.");
  });
});

describe("StandbyPhrase", () => {
  const deps = (answers: (string | undefined)[]) => {
    const published: string[] = [];
    const judge = vi.fn(async () => answers.shift());
    return {
      published,
      judge,
      job: new StandbyPhrase({
        readStates: async () => [],
        context: async () => ["Weather Maison: rainy, 4°"],
        judge,
        publish: async (text) => { published.push(text); },
        when: () => "mercredi 21:14",
      }),
    };
  };
  it("publishes the model's sentence, cleaned", async () => {
    const d = deps(['"Il pleut, 4° dehors."']);
    await d.job.tick();
    expect(d.published).toEqual(["Il pleut, 4° dehors."]);
  });
  it("publishes nothing when the model fails or answers nothing usable", async () => {
    const d = deps([undefined, "x".repeat(200)]);
    await d.job.tick();
    await d.job.tick();
    expect(d.published).toEqual([]);
  });
  it("does not publish the same sentence twice in a row, and tells the model what was shown", async () => {
    const d = deps(["Il pleut, 4° dehors.", "Il pleut, 4° dehors.", "Le salon est éclairé."]);
    await d.job.tick();
    await d.job.tick();
    await d.job.tick();
    expect(d.published).toEqual(["Il pleut, 4° dehors.", "Le salon est éclairé."]);
    expect(String(d.judge.mock.calls[2])).toContain("Il pleut, 4° dehors.");
  });
  it("never throws: a failure to read the house or to publish is only a skipped turn", async () => {
    const job = new StandbyPhrase({
      readStates: async () => { throw new Error("HA down"); },
      context: async () => [],
      judge: async () => "Une phrase.",
      publish: async () => { throw new Error("refused"); },
      when: () => "x",
    });
    await expect(job.tick()).resolves.toBeUndefined();
  });
});
