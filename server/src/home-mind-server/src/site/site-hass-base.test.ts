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
