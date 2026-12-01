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
