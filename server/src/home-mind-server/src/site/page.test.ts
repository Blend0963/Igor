import { describe, expect, it } from "vitest";
import { stampPage } from "./page.js";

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
