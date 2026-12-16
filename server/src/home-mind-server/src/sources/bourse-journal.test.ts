import { describe, expect, it } from "vitest";
import { noterPanneBourse } from "./bourse.js";

describe("bourse : la panne se dit au journal", () => {
  it("une ligne avec la raison, puis rien pendant une minute", () => {
    const lignes: string[] = [];
    const ecrire = (l: string) => lignes.push(l);
    expect(noterPanneBourse("statut", 1_000_000, ecrire)).toBe(true);
    expect(noterPanneBourse("statut", 1_030_000, ecrire)).toBe(false);
    expect(noterPanneBourse("delai", 1_061_000, ecrire)).toBe(true);
    expect(lignes).toEqual(["[bourse] Yahoo Finance ne répond pas : statut", "[bourse] Yahoo Finance ne répond pas : delai"]);
  });
});
