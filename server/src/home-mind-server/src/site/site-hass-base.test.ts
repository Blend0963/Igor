import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import path from "node:path";

const code = readFileSync(path.join(__dirname, "../../public/site/site-hass.js"), "utf8");

/** site-hass.js chargé dans un faux navigateur : l'adresse de l'API qu'il retient. */
function base(valeur: unknown): string {
  const win: Record<string, unknown> = { IGOR_API_BASE: valeur, addEventListener() {} };
  vm.runInNewContext(code, { window: win, customElements: { define() {}, get() {} }, HTMLElement: class {}, document: { addEventListener() {}, getElementById: () => null }, setTimeout, clearTimeout });
  return (win.IgorSite as { api: string }).api;
}

describe("site-hass.js : l'adresse de l'API", () => {
  it("par défaut /site/api", () => expect(base(undefined)).toBe("/site/api"));
  it("celle du mur quand la page la pose", () => expect(base("/site/app/mur/api")).toBe("/site/app/mur/api"));
  it.each(["https://ailleurs.example/api", "//ailleurs.example", "/a/../b", "/site/api/", "javascript:alert(1)", 42])("ignore %s", (v) => expect(base(v)).toBe("/site/api"));
});

/** Les adresses que site-hass.js demande, dans un faux navigateur (fetch noté, jamais de réseau). */
async function demandes(agir: (site: { hass: () => { callApi: (m: string, p: string) => Promise<unknown> } }) => Promise<unknown>): Promise<string[]> {
  const vues: string[] = [];
  const fetch = (url: string) => { vues.push(url); return Promise.resolve({ ok: true, status: 200, headers: { get: () => "application/json" }, json: () => Promise.resolve({}) }); };
  const win: Record<string, unknown> = { IGOR_API_BASE: "/site/app/mur/api", IGOR_GEO_BASE: "/site/app/mur/api/geo/", addEventListener() {}, location: { origin: "http://mur.test", reload() {} } };
  vm.runInNewContext(code, { window: win, fetch, customElements: { define() {}, get() {} }, HTMLElement: class {}, document: { addEventListener() {}, getElementById: () => null }, setTimeout, clearTimeout, URL, encodeURIComponent, localStorage: { getItem: () => null, setItem() {} } });
  await agir(win.IgorSite as never);
  return vues;
}

describe("site-hass.js : les adresses de la carte passent le Nginx du mur", () => {
  const PERMIS = /^[A-Za-z0-9_.~%=&+,:-]*$/;
  it.each([
    ["nives/transit/lines?t=11/1051/730", "/site/app/mur/api/geo/transit/lines?t=11%2F1051%2F730"],
    ["nives/places/near?p=45.1,4.8;45.2,4.9&r=300", "/site/app/mur/api/geo/places/near?p=45.1,4.8%3B45.2,4.9&r=300"],
    ["nives/transit?lat=45.1&lon=4.8&name=" + encodeURIComponent("L'Été (quai 2) !*"), "/site/app/mur/api/geo/transit?lat=45.1&lon=4.8&name=L%27%C3%89t%C3%A9%20%28quai%202%29%20%21%2A"],
    ["nives/trips?limit=60", "/site/app/mur/api/geo/trips?limit=60"],
    ["nives/mapbox", "/site/app/mur/api/geo/mapbox"],
  ])("%s", async (demande, attendu) => {
    const vues = await demandes((site) => site.hass().callApi("GET", demande));
    expect(vues).toEqual([attendu]);
    expect(PERMIS.test(vues[0].split("?")[1] ?? "")).toBe(true);
  });
});
