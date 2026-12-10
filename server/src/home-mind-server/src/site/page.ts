/**
 * The site's page, marked with the running version.
 *
 * A browser, or a cache between it and the site, may keep a script well past
 * an update whatever the headers say: a screen then shows the new page with
 * the old cards. Each of the site's own scripts is asked for with the
 * version in its address, so a new version is a new address.
 */
export function stampPage(html: string, stamp: string): string {
  const v = stamp.replace(/[^A-Za-z0-9._-]/g, "");
  return html.replace(/(<script src="\/[^"?]+\.js)(")/g, `$1?v=${v}$2`);
}

/**
 * The Content-Security-Policy of the site's dashboard pages (mur.html), which
 * carry Igor Explorer. The panel's own policy (index.ts: connect-src 'self',
 * worker-src 'self') left the map without Mapbox's engine, its tiles and its
 * workers, without OpenFreeMap's places and without the free routers: on the
 * site, no Mapbox, no places, no route without a key. Here every foreign
 * address the map really uses is named, https only; nothing else is opened
 * (no eval, no plugin, no foreign frame or form). The marked trails come as
 * raster tiles from tile.waymarkedtrails.org (no key; the browser fetches them,
 * so img-src and connect-src both name it). cards/test/banc.mjs reads
 * this list to try the map under it in a real browser: keep it a plain array
 * of double-quoted strings.
 */
export const SITE_PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://api.mapbox.com",
  "style-src 'self' 'unsafe-inline' https://api.mapbox.com",
  "img-src 'self' blob: data: https://api.mapbox.com https://*.tiles.mapbox.com https://server.arcgisonline.com https://data.geopf.fr https://upload.wikimedia.org https://tile.waymarkedtrails.org",
  "media-src 'self' blob:",
  "connect-src 'self' https://api.mapbox.com https://*.tiles.mapbox.com https://events.mapbox.com https://tiles.openfreemap.org https://router.project-osrm.org https://routing.openstreetmap.de https://nominatim.openstreetmap.org https://overpass-api.de https://overpass.private.coffee https://overpass.kumi.systems https://*.wikipedia.org https://server.arcgisonline.com https://data.geopf.fr https://tile.waymarkedtrails.org",
  "worker-src 'self' blob:",
  "child-src blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'"
].join("; ");
