import { describe, expect, it } from "vitest";
import { meteoDeLaMaison } from "./meteo-maison.js";

const w = (id: string, nom?: string) => ({ entity_id: id, state: "sunny", attributes: nom ? { friendly_name: nom } : {} });

describe("la météo de la maison", () => {
  it("prend weather.home ou forecast_home avant tout", () => {
    expect(meteoDeLaMaison([w("weather.voiture"), w("weather.forecast_home")])?.entity_id).toBe("weather.forecast_home");
  });
  it("prend celle qui porte le nom de zone.home", () => {
    const etats = [w("weather.autre", "Ailleurs"), w("weather.chez_nous", "Les Tilleuls"), { entity_id: "zone.home", attributes: { friendly_name: "Les Tilleuls" } }];
    expect(meteoDeLaMaison(etats)?.entity_id).toBe("weather.chez_nous");
  });
  it("écarte celle de la voiture ; jamais au hasard entre deux", () => {
    expect(meteoDeLaMaison([w("weather.voiture"), w("weather.x")])?.entity_id).toBe("weather.x");
    expect(meteoDeLaMaison([w("weather.a"), w("weather.b")])).toBeUndefined();
    expect(meteoDeLaMaison([w("weather.voiture")])).toBeUndefined();
  });
});
