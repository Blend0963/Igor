import { describe, expect, it } from "vitest";
import { SITE_PAGE_CSP, stampPage } from "./page.js";

describe("stampPage", () => {
  it("marks each of the site's own scripts with the stamp, so an update is never hidden by a cache", () => {
    const html = '<script src="/site/site-hass.js"></script>\n<script src="/nives_static/igor-wall.js"></script>\n<script>IgorSite.start();</script>';
    expect(stampPage(html, "0.62.62-17")).toBe(
      '<script src="/site/site-hass.js?v=0.62.62-17"></script>\n<script src="/nives_static/igor-wall.js?v=0.62.62-17"></script>\n<script>IgorSite.start();</script>',
    );
  });
  it("leaves other addresses and an already marked script alone", () => {
    const html = '<script src="https://ailleurs.example/x.js"></script><script src="/a.js?v=1"></script><link href="/site/a.css">';
    expect(stampPage(html, "2")).toBe(html);
  });
  it("keeps only plain characters in the stamp", () => {
    expect(stampPage('<script src="/a.js"></script>', 'x"><b>')).toBe('<script src="/a.js?v=xb"></script>');
  });
});

describe("SITE_PAGE_CSP", () => {
  const dir = (name: string) => (SITE_PAGE_CSP.split("; ").find((d) => d.startsWith(name + " ")) ?? "").split(" ").slice(1);
  it("lets the map load Mapbox's engine, its style and its tiles (without it, Explorer had no Mapbox on the site)", () => {
    expect(dir("script-src")).toContain("https://api.mapbox.com");
    expect(dir("style-src")).toContain("https://api.mapbox.com");
    expect(dir("connect-src")).toEqual(expect.arrayContaining(["https://api.mapbox.com", "https://*.tiles.mapbox.com", "https://events.mapbox.com"]));
    // Mapbox and MapLibre run their workers from blob: addresses.
    expect(dir("worker-src")).toEqual(["'self'", "blob:"]);
    expect(dir("child-src")).toEqual(["blob:"]);
  });
  it("lets the map read its places (OpenFreeMap) and its routes when no key answers (OSRM)", () => {
    expect(dir("connect-src")).toEqual(expect.arrayContaining(["https://tiles.openfreemap.org", "https://router.project-osrm.org", "https://routing.openstreetmap.de"]));
  });
  it("lets the map show the marked trails of Waymarked Trails (raster tiles), from that one host only", () => {
    expect(dir("img-src")).toContain("https://tile.waymarkedtrails.org");
    expect(dir("connect-src")).toContain("https://tile.waymarkedtrails.org");
    expect(SITE_PAGE_CSP).not.toContain("*.waymarkedtrails.org");
  });
  it("stays closed elsewhere: no eval, no plugin, no foreign frame, no foreign form, no <base>", () => {
    expect(SITE_PAGE_CSP).not.toContain("unsafe-eval");
    expect(dir("default-src")).toEqual(["'self'"]);
    expect(dir("object-src")).toEqual(["'none'"]);
    expect(dir("base-uri")).toEqual(["'none'"]);
    expect(dir("form-action")).toEqual(["'self'"]);
    expect(dir("frame-ancestors")).toEqual(["'self'"]);
    expect(dir("script-src")).toEqual(["'self'", "'unsafe-inline'", "https://api.mapbox.com"]);
    // Every foreign address is https and named (no « * » alone, no http:).
    for (const d of SITE_PAGE_CSP.split("; ")) for (const src of d.split(" ").slice(1)) {
      expect(src === "*" || src.startsWith("http:")).toBe(false);
    }
  });
});
