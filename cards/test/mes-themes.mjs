// Essai de la liste des thèmes de la carte (custom:igor-map-themes, et l'ancien nom
// custom:igor-theme-editor, l'éditeur retiré le 10 décembre 2026) : les thèmes d'Igor
// sans « Supprimer », les miens avec « Supprimer » et sa confirmation, la demande
// DELETE (avec l'en-tête du site) seulement après « Oui ». Données simulées : le site
// est imité par Playwright (page.route), aucun réseau.
//   node cards/test/mes-themes.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const wall = path.resolve(here, "../../nives/rootfs/opt/nives/frontend/igor-wall.js");
const OUT = path.join(here, "sortie");
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? "OK      " : "ÉCHEC   ") + name + (detail ? " — " + detail : "")); if (!ok) failed++; };

const DEFAUTS = { ok: true, defauts: [
  { id: "depart:conduite", ligne: "pour conduire de nuit", theme: { nom: "Conduite", base: "igor", usage: "conduite" } },
  { id: "depart:randonnee", ligne: "pour marcher : sentiers balisés, relief et courbes de niveau", theme: { nom: "Randonnée", base: "igor", usage: "randonnee" } },
  { id: "depart:igor", ligne: "la palette d'Explorer", theme: { nom: "Igor", base: "igor" } },
] };
let miens = [
  { id: "0123456789ab", nom: "Ma <b>nuit</b>", base: "igor", versions: 3, at: 2 },
  { id: "ba9876543210", nom: "Mon Standard", base: "standard", versions: 1, at: 1, usage: "randonnee" },
];
const demandes = [];

const browser = await chromium.launch();
const errors = [];
for (const tag of ["igor-theme-editor", "igor-map-themes"]) {
  const page = await browser.newPage({ viewport: { width: 720, height: 760 } });
  page.on("pageerror", (e) => errors.push(String(e && e.message || e)));
  await page.route("https://banc.invalid/**", async (route) => {
    const req = route.request(), u = new URL(req.url());
    demandes.push({ method: req.method(), path: u.pathname, site: req.headers()["x-igor-site"] });
    if (u.pathname === "/site/geo/themes/defauts") return route.fulfill({ json: DEFAUTS });
    if (u.pathname === "/site/geo/themes" && req.method() === "GET") return route.fulfill({ json: { ok: true, themes: miens } });
    const m = /^\/site\/geo\/themes\/([0-9a-f]{12})$/.exec(u.pathname);
    if (m && req.method() === "DELETE") { miens = miens.filter((t) => t.id !== m[1]); return route.fulfill({ json: { ok: true, removed: true } }); }
    return route.fulfill({ status: 404, json: { error: "inconnu" } });
  });
  await page.goto("https://banc.invalid/page").catch(() => {});
  await page.setContent("<!doctype html><html><body style='margin:0;background:#0e0d0c;padding:16px'></body></html>");
  await page.evaluate(() => { if (!customElements.get("ha-card")) customElements.define("ha-card", class extends HTMLElement {}); });
  await page.addScriptTag({ path: wall });
  await page.evaluate((t) => {
    const card = document.createElement(t);
    card.setConfig({});
    document.body.appendChild(card);
    card.hass = { nivesBase: "https://banc.invalid/site/geo" };
    window.card = card;
  }, tag);
  await page.waitForFunction(() => window.card.shadowRoot.querySelectorAll("#miens [data-sup]").length > 0 && window.card.shadowRoot.querySelectorAll("#igor li").length === 3, null, { timeout: 8000 });
  const r = (js) => page.evaluate(`(() => { const r = window.card.shadowRoot; ${js} })()`);
  check(tag + " : les thèmes d'Igor n'ont pas de « Supprimer »", await r("return r.querySelectorAll('#igor button').length === 0"));
  check(tag + " : l'usage est dit (Randonnée)", await r("return r.querySelector('#igor').textContent.includes('Randonnée')"));
  check(tag + " : un nom est échappé, jamais du HTML", await r("return !r.querySelector('#miens b b') && r.querySelector('#miens').textContent.includes('Ma <b>nuit</b>')"));
  if (tag === "igor-map-themes") await page.screenshot({ path: path.join(OUT, "mes-themes.png") });
  // « Supprimer » demande d'abord confirmation : rien ne part.
  const avant = demandes.filter((d) => d.method === "DELETE").length;
  await r("r.querySelector('[data-sup=\"0123456789ab\"]').click()");
  check(tag + " : « Supprimer » demande confirmation", await r("return !!r.querySelector('[data-oui=\"0123456789ab\"]')"));
  if (tag === "igor-map-themes") await page.screenshot({ path: path.join(OUT, "mes-themes-confirmation.png") });
  await r("r.querySelector('[data-non]').click()");
  check(tag + " : « Non » ne supprime rien", demandes.filter((d) => d.method === "DELETE").length === avant && await r("return r.querySelectorAll('#miens [data-sup]').length") === miens.length);
  if (tag === "igor-map-themes") {
    await r("r.querySelector('[data-sup=\"0123456789ab\"]').click()");
    await r("r.querySelector('[data-oui=\"0123456789ab\"]').click()");
    await page.waitForFunction(() => !!window.card.shadowRoot.getElementById("msg"), null, { timeout: 5000 });
    const del = demandes.filter((d) => d.method === "DELETE");
    check("« Oui » envoie DELETE /site/geo/themes/<id>, avec l'en-tête du site", del.length === 1 && del[0].path === "/site/geo/themes/0123456789ab" && del[0].site === "1", JSON.stringify(del));
    check("le thème supprimé quitte la liste", await r("return r.querySelectorAll('#miens [data-sup]').length === 1 && r.getElementById('msg').textContent.includes('supprimé')"));
  }
  await page.close();
}
check("aucune erreur de page", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(failed ? 1 : 0);
