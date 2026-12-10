/** Le thème de carte côté site : vérification stricte (bornes d'import), lisibilité, versions. */
import { describe, expect, it } from "vitest";
import {
  bornerVersions, controleLisibilite, controleTheme, contraste, ecartTeinte,
  ThemeRefused, verifierTheme, type Theme,
} from "./themes.js";

function themeIgor(over: Partial<{ trace: string; nom: string }> = {}): unknown {
  const nuit = {
    couleurs: {
      bg: "#131211", earth: "#1f3a3d", major: "#8c90c2", city: "#e2e4ff", halo: "#11122a",
      trace: over.trace ?? "#6CC4F5", trace_case: "#0c1733", position: "#E0372F", radar: "#E0372F",
    },
    tailles: { trace_px: 8, batiments_opacite: 0.9 },
    polices: { noms_villes: { famille: "barlow", graisse: 700 } },
  };
  return { v: 1, nom: over.nom ?? "Mon thème", base: "igor", variantes: { nuit, jour: structuredClone(nuit) } };
}

function themeStandard(): unknown {
  const v = {
    standard: { lightPreset: "night", theme: "faded", show3dObjects: true, colorRoads: "#8c90c2" },
    igor: { couleurs: { trace: "#6CC4F5", position: "#E0372F" }, tailles: { trace_px: 8 } },
  };
  return { v: 1, nom: "Standard à moi", base: "standard", variantes: { nuit: v, jour: structuredClone(v) } };
}

describe("vérification", () => {
  it("accepte un thème d'Igor complet", () => {
    const { theme, notices } = verifierTheme(themeIgor());
    expect(theme.base).toBe("igor");
    expect((theme.variantes.nuit.couleurs as Record<string, string>).trace).toBe("#6CC4F5");
    expect(notices).toEqual([]);
  });

  it("garde l'usage s'il est connu, le refuse sinon", () => {
    expect(verifierTheme(themeIgor()).theme.usage).toBeUndefined();
    const t = { ...(themeIgor() as Record<string, unknown>), usage: "randonnee" };
    expect(verifierTheme(t).theme.usage).toBe("randonnee");
    for (const mauvais of ["javascript", "", 3, null, "Randonnee"]) {
      expect(() => verifierTheme({ ...(themeIgor() as Record<string, unknown>), usage: mauvais })).toThrow(ThemeRefused);
    }
  });

  it("accepte rgba() borné", () => {
    const { theme } = verifierTheme(themeIgor({ trace: "rgba(108, 196, 245, 0.8)" }));
    expect((theme.variantes.nuit.couleurs as Record<string, string>).trace).toContain("rgba(");
  });

  it("ignore une couche inconnue en le disant", () => {
    const t = themeIgor() as { variantes: { nuit: { couleurs: Record<string, unknown> } } };
    t.variantes.nuit.couleurs.couche_de_demain = "#123456";
    const { theme, notices } = verifierTheme(t);
    expect((theme.variantes.nuit.couleurs as Record<string, string>).couche_de_demain).toBeUndefined();
    expect(notices.some((n) => n.includes("couche_de_demain"))).toBe(true);
  });

  it.each([
    "url(https://exemple/x.png)",
    "javascript:alert(1)",
    "expression(1)",
    "<script>",
    "#12",
    "rgba(300, 0, 0, 1)",
    ["interpolate", 0],
    { stops: [] },
    "red",
  ])("refuse une couleur dangereuse ou hors liste : %p", (mauvaise) => {
    const t = themeIgor() as { variantes: { nuit: { couleurs: Record<string, unknown> } } };
    t.variantes.nuit.couleurs.trace = mauvaise as unknown;
    expect(() => verifierTheme(t)).toThrow(ThemeRefused);
  });

  it("refuse une section inconnue (un script)", () => {
    const t = themeIgor() as { variantes: { nuit: Record<string, unknown> } };
    t.variantes.nuit.script = "rm -rf";
    expect(() => verifierTheme(t)).toThrow(ThemeRefused);
  });

  it("refuse une clé racine inconnue", () => {
    const t = { ...(themeIgor() as object), sources: { x: 1 } };
    expect(() => verifierTheme(t)).toThrow(ThemeRefused);
  });

  it("refuse un nombre hors bornes", () => {
    const t = themeIgor() as { variantes: { nuit: { tailles: Record<string, unknown> } } };
    t.variantes.nuit.tailles.trace_px = 999;
    expect(() => verifierTheme(t)).toThrow(ThemeRefused);
  });

  it("refuse une base inconnue", () => {
    const t = { ...(themeIgor() as object), base: "google" };
    expect(() => verifierTheme(t)).toThrow(ThemeRefused);
  });

  it("exige les deux variantes", () => {
    const t = themeIgor() as { variantes: Record<string, unknown> };
    delete t.variantes.jour;
    expect(() => verifierTheme(t)).toThrow(ThemeRefused);
  });

  it("Standard : propriétés seulement, le fond refusé dans l'overlay", () => {
    const t = themeStandard() as { variantes: { nuit: { igor: { couleurs: Record<string, unknown> } } } };
    t.variantes.nuit.igor.couleurs.water = "#000000";
    const { theme, notices } = verifierTheme(t);
    const over = (theme.variantes.nuit.igor as { couleurs: Record<string, string> }).couleurs;
    expect(over.water).toBeUndefined();
    expect(notices.some((n) => n.includes("water"))).toBe(true);
  });

  it("Standard : un booléen strict", () => {
    const t = themeStandard() as { variantes: { nuit: { standard: Record<string, unknown> } } };
    t.variantes.nuit.standard.show3dObjects = "oui";
    expect(() => verifierTheme(t)).toThrow(ThemeRefused);
  });
});

describe("versions", () => {
  it("borne à dix, la plus récente d'abord", () => {
    const quinze = Array.from({ length: 15 }, (_, i) => i);
    expect(bornerVersions(quinze, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe("lisibilité", () => {
  it("contraste et écart de teinte", () => {
    expect(contraste("#000000", "#ffffff")).toBe(21);
    expect(contraste("#ffffff", "#ffffff")).toBe(1);
    expect(ecartTeinte("#ff0000", "#0000ff")).toBeGreaterThan(0.3);
    expect(ecartTeinte("#808080", "#808080")).toBe(0);
  });

  it("un thème par défaut est lisible", () => {
    const { theme } = verifierTheme(themeIgor());
    expect(controleTheme(theme).lisible).toBe(true);
  });

  it("avertit d'un tracé illisible et trop fin", () => {
    const t = themeIgor() as { variantes: { nuit: { couleurs: Record<string, string>; tailles: Record<string, number> } } };
    t.variantes.nuit.couleurs.trace = "#8c90c2";
    t.variantes.nuit.couleurs.trace_case = "#8c90c2";
    t.variantes.nuit.couleurs.major = "#8c90c2";
    t.variantes.nuit.couleurs.earth = "#8c90c2";
    t.variantes.nuit.couleurs.bg = "#8c90c2";
    t.variantes.nuit.tailles.trace_px = 3;
    const { theme } = verifierTheme(t);
    const r = controleLisibilite(theme as Theme, "nuit");
    expect(r.lisible).toBe(false);
    expect(r.limites).toContain("tracé / routes");
    expect(r.limites).toContain("épaisseur du tracé");
  });

  it("le liseré rattrape un tracé juste", () => {
    const t = themeIgor() as { variantes: { nuit: { couleurs: Record<string, string> } } };
    t.variantes.nuit.couleurs.trace = "#8c90c2";
    t.variantes.nuit.couleurs.major = "#8c90c2";
    t.variantes.nuit.couleurs.trace_case = "#000000";
    const { theme } = verifierTheme(t);
    const r = controleLisibilite(theme as Theme, "nuit");
    const traceRoutes = r.controles.find((c) => c.nom === "tracé / routes")!;
    expect(traceRoutes.ok).toBe(true);
    expect(traceRoutes.par_lisere).toBe(true);
  });
});
