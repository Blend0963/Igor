import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { EcranNuit } from "./ecran-nuit.js";

describe("EcranNuit", () => {
  let eteinte = true;
  let ordres: string[] = [];
  const faire = () => new EcranNuit({ eteinte: () => eteinte, ordre: (r, v) => { ordres.push(`${r}:${v}`); return true; } });
  beforeEach(() => { vi.useFakeTimers(); eteinte = true; ordres = []; });
  afterEach(() => vi.useRealTimers());

  it("écoute maison éteinte : on au mur seulement, puis off après 2 min", () => {
    const e = faire();
    e.ecoute();
    expect(ordres).toEqual(["mur:on"]);
    vi.advanceTimersByTime(119_000);
    expect(ordres).toEqual(["mur:on"]);
    vi.advanceTimersByTime(1_000);
    expect(ordres).toEqual(["mur:on", "mur:off"]);
  });

  it("une nouvelle écoute à 1 min 30 repousse le off", () => {
    const e = faire();
    e.ecoute();
    vi.advanceTimersByTime(90_000);
    e.ecoute();
    vi.advanceTimersByTime(90_000);
    expect(ordres).toEqual(["mur:on"]);
    vi.advanceTimersByTime(30_000);
    expect(ordres).toEqual(["mur:on", "mur:off"]);
  });

  it("maison réveillée pendant le compte à rebours : pas de off", () => {
    const e = faire();
    e.ecoute();
    eteinte = false;
    vi.advanceTimersByTime(130_000);
    expect(ordres).toEqual(["mur:on"]);
  });

  it("reveil() annule les comptes à rebours", () => {
    const e = faire();
    e.ecoute();
    e.reveil();
    vi.advanceTimersByTime(130_000);
    expect(ordres).toEqual(["mur:on"]);
  });

  it("maison non éteinte : aucun ordre", () => {
    eteinte = false;
    faire().ecoute();
    vi.advanceTimersByTime(130_000);
    expect(ordres).toEqual([]);
  });

  it("allume la tablette : on, puis off après 2 min si la maison est éteinte", () => {
    const e = faire();
    expect(e.tablette("on")).toBe(true);
    expect(ordres).toEqual(["tablette:on"]);
    vi.advanceTimersByTime(120_000);
    expect(ordres).toEqual(["tablette:on", "tablette:off"]);
  });

  it("tablette allumée maison non éteinte : pas de compte à rebours ; toucher repousse", () => {
    eteinte = false;
    const e = faire();
    e.tablette("on");
    vi.advanceTimersByTime(130_000);
    expect(ordres).toEqual(["tablette:on"]);
    eteinte = true;
    ordres = [];
    e.tablette("on");
    vi.advanceTimersByTime(100_000);
    e.toucher();
    vi.advanceTimersByTime(100_000);
    expect(ordres).toEqual(["tablette:on"]);
    vi.advanceTimersByTime(20_000);
    expect(ordres).toEqual(["tablette:on", "tablette:off"]);
  });
});
