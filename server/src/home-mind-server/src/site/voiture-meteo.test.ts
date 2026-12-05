import { describe, expect, it } from "vitest";
import { METEO_ECHEC_MS, METEO_GARDE_MS, meteoVoiture } from "./voiture-meteo.js";

// Une réponse inventée, de la forme de GET /geo/weather/car (igor-geo).
const REPONSE = {
  enabled: true, ok: true, condition: "cloudy", temperature: 11.6, humidity: 80, wind_speed: 12, visibility: 10,
  lieu: "Ville d'essai", position: "voiture", description: "Nuageux", prochainement: "pluie vers 15 h",
  forecast: [], attribution: "essai",
};

function faux(repond: () => Promise<{ status: number; body: unknown }>) {
  const appels: Array<[string, string, string]> = [];
  let t = 1_000_000;
  const geo = { enabled: true, internal: async (method: string, path: string, who: string) => { appels.push([method, path, who]); return repond(); } };
  return { geo: geo as never, appels, now: () => t, avance: (ms: number) => { t += ms; } };
}

describe("la météo de la voiture, demandée à igor-geo", () => {
  it("rend la température arrondie, la condition et « bientôt », par une question du site lui-même", async () => {
    const f = faux(async () => ({ status: 200, body: REPONSE }));
    const meteo = meteoVoiture(f.geo, { now: f.now });
    expect(await meteo()).toEqual({ temp: 12, condition: "cloudy", bientot: "pluie vers 15 h" });
    expect(f.appels).toEqual([["GET", "/geo/weather/car", "site:voiture"]]);
  });
  it("la réponse du repli Open-Meteo (même forme, `source` en plus) se lit de même, sans rien de plus", async () => {
    const f = faux(async () => ({ status: 200, body: { ...REPONSE, condition: "clear-night", lieu: "", source: "open-meteo", attribution: "Open-Meteo" } }));
    expect(await meteoVoiture(f.geo, { now: f.now })()).toEqual({ temp: 12, condition: "clear-night", bientot: "pluie vers 15 h" });
    const g = faux(async () => ({ status: 200, body: { ...REPONSE, condition: "hail", source: "open-meteo" } }));
    expect((await meteoVoiture(g.geo, { now: g.now })())?.condition).toBe("hail");
  });
  it("garde la réponse 5 minutes, puis redemande", async () => {
    let temperature = 11.6;
    const f = faux(async () => ({ status: 200, body: { ...REPONSE, temperature } }));
    const meteo = meteoVoiture(f.geo, { now: f.now });
    await meteo();
    temperature = 3.2;
    f.avance(METEO_GARDE_MS - 1);
    expect((await meteo())?.temp).toBe(12);
    expect(f.appels.length).toBe(1);
    f.avance(2);
    expect((await meteo())?.temp).toBe(3);
    expect(f.appels.length).toBe(2);
  });
  it("un champ illisible vaut null ou une chaîne vide ; rien de lisible vaut null", async () => {
    let body: unknown = { ok: true, condition: "Pluie <b>", temperature: "12", prochainement: 4 };
    const f = faux(async () => ({ status: 200, body }));
    expect(await meteoVoiture(f.geo, { now: f.now })()).toBeNull();
    body = { ok: true, condition: "rainy", temperature: null };
    expect(await meteoVoiture(f.geo, { now: f.now })()).toEqual({ temp: null, condition: "rainy", bientot: "" });
    body = { ok: true, condition: null, temperature: -0.4, prochainement: "x".repeat(61) };
    expect(await meteoVoiture(f.geo, { now: f.now })()).toEqual({ temp: 0, condition: null, bientot: "" });
    body = { ok: true, condition: "sunny", temperature: 999, prochainement: "neige\u0007 bientôt" };
    expect(await meteoVoiture(f.geo, { now: f.now })()).toEqual({ temp: null, condition: "sunny", bientot: "" });
  });
  it("null sans météo (ni HERE ni Open-Meteo), sans réponse utilisable, en cas d'erreur ou sans igor-geo ; jamais une erreur", async () => {
    for (const repond of [
      async () => ({ status: 200, body: { enabled: false, ok: false } }),
      async () => ({ status: 200, body: { enabled: true, ok: false } }),
      async () => ({ status: 403, body: { error: "refusé" } }),
      async () => ({ status: 200, body: undefined }),
      async () => { throw new Error("igor-geo injoignable"); },
    ]) {
      expect(await meteoVoiture(faux(repond).geo)()).toBeNull();
    }
    expect(await meteoVoiture(undefined)()).toBeNull();
    expect(await meteoVoiture({ enabled: false, internal: async () => { throw new Error("jamais"); } } as never)()).toBeNull();
  });
  it("n'attend pas igor-geo plus que le délai, et ne le redemande qu'une minute après un échec", async () => {
    let lent = true;
    const f = faux(() => (lent ? new Promise(() => {}) : Promise.resolve({ status: 200, body: REPONSE })));
    const meteo = meteoVoiture(f.geo, { now: f.now, delaiMs: 30 });
    const debut = Date.now();
    expect(await meteo()).toBeNull();
    expect(Date.now() - debut).toBeLessThan(1000);
    lent = false;
    expect(await meteo()).toBeNull();
    expect(f.appels.length).toBe(1);
    f.avance(METEO_ECHEC_MS + 1);
    expect(await meteo()).toEqual({ temp: 12, condition: "cloudy", bientot: "pluie vers 15 h" });
  });
  it("deux lectures en même temps ne font qu'une question", async () => {
    const f = faux(async () => ({ status: 200, body: REPONSE }));
    const meteo = meteoVoiture(f.geo, { now: f.now });
    const [a, b] = await Promise.all([meteo(), meteo()]);
    expect(a).toEqual(b);
    expect(f.appels.length).toBe(1);
  });
});
