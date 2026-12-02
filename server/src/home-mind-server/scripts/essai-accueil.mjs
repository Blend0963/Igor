// Essai de l'accueil selon l'écran (public/site/index.html) et du bandeau des pages de tableau (public/site/site-forme.js).
// Le site est simulé ; seuls les scripts de la page sont les vrais.
//   node scripts/essai-accueil.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import path from "node:path";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { console.error("Playwright est absent."); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
let failed = 0;
const check = (name, ok) => { console.log((ok ? "OK      " : "ÉCHEC   ") + name); if (!ok) failed++; };
const ME = { home: "/igor-pc", home_narrow: "/igor-admin", edit: ["igor-pc", "igor-admin"], dashboards: [] };
const index = readFileSync(path.join(here, "../public/site/index.html"), "utf8");
const browser = await chromium.launch();

async function landing(width, saved, me = ME) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  // Une seule règle, qui répond selon l'adresse (l'ordre des règles de Playwright prête à confusion).
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u === "/site/api/me") return r.fulfill({ json: me });
    if (u.startsWith("/site/api/")) return r.fulfill({ json: [] });
    if (u === "/site/") return r.fulfill({ contentType: "text/html", body: index });
    return r.fulfill({ contentType: "text/html", body: "<!doctype html><title>autre</title>" });
  });
  if (saved) { await page.goto("http://essai.invalid/rien"); await page.evaluate((v) => localStorage.setItem("igor-forme", v), saved); }
  await page.goto("http://essai.invalid/site/");
  await page.waitForURL(/igor-/, { timeout: 3000 }).catch(() => {});
  const url = new URL(page.url()).pathname;
  await page.close();
  return url;
}
check("un grand écran va à l'accueil (igor-pc)", (await landing(1280)) === "/igor-pc");
check("un petit écran va à l'accueil des petits écrans (igor-admin)", (await landing(400)) === "/igor-admin");
check("un choix enregistré l'emporte (ordinateur sur petit écran)", (await landing(400, "ordinateur")) === "/igor-pc");
check("un choix enregistré l'emporte (téléphone sur grand écran)", (await landing(1280, "telephone")) === "/igor-admin");
check("sans accueil des petits écrans, l'accueil partout", (await landing(400, null, { ...ME, home_narrow: null })) === "/igor-pc");

async function banner(me, pathName = "/igor-pc/maison") {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.route("**/*", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><html><body></body></html>" }));
  await page.goto("http://essai.invalid" + pathName);
  await page.evaluate((m) => { window.IgorSite = { me: () => ({ user: "corentin", ...m }) }; }, me);
  await page.addScriptTag({ path: path.join(here, "../public/site/site-forme.js") });
  await page.waitForTimeout(300);
  return page;
}
let page = await banner(ME);
const shadow = (js) => page.evaluate(`(() => { const h = document.getElementById("igor-forme"); const r = h && h.shadowRoot; ${js} })()`);
check("« Modifier » mène à l'éditeur de ce tableau et de cette vue", (await shadow(`return r && r.querySelector("a.edit")?.getAttribute("href")`)) === "/site/editeur.html?tableau=igor-pc&vue=maison");
check("le bouton de version propose le téléphone sur igor-pc", (await shadow(`return r.querySelector("button.forme")?.textContent`)) === "Version téléphone");
await shadow(`r.querySelector("button.forme").click()`);
await page.waitForURL(/igor-admin/, { timeout: 3000 }).catch(() => {});
check("le bouton enregistre le choix et y va", new URL(page.url()).pathname === "/igor-admin" && (await page.evaluate(() => localStorage.getItem("igor-forme"))) === "telephone");
await page.close();
page = await banner({ ...ME, edit: [] });
check("sans droit de modifier, pas de « Modifier »", (await shadow(`return !!(r && r.querySelector("a.edit"))`)) === false);
await page.close();
page = await banner({ home: "/igor-mur", home_narrow: null, edit: [] }, "/igor-mur/veille");
check("le mur n'a pas de bandeau", (await page.evaluate(() => !!document.getElementById("igor-forme"))) === false);
await page.close();
// La vraie page des tableaux (mur.html, site-hass.js, site-forme.js…), avec un /me qui répond tard : le bandeau doit venir.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const file = (f) => readFileSync(path.join(here, "../public/site", f), "utf8");
  await page.route("**/*", async (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u === "/site/api/me") { await new Promise((ok) => setTimeout(ok, 400)); return r.fulfill({ json: { user: "corentin", name: "C", role: "proprietaire", ...ME, talk: false } }); }
    if (u === "/site/api/states") return r.fulfill({ json: [] });
    if (u === "/site/api/dashboard/igor-pc") return r.fulfill({ json: { title: "PC", views: [{ path: "maison", title: "Maison", cards: [] }] } });
    if (u.startsWith("/site/api/")) return r.fulfill({ contentType: "text/css", body: "" });
    if (/^\/site\/[a-z-]+\.js$/.test(u)) return r.fulfill({ contentType: "application/javascript", body: file(u.slice(6)) });
    if (u.startsWith("/nives_static/")) return r.fulfill({ contentType: "application/javascript", body: "" });
    if (u.startsWith("/igor-")) return r.fulfill({ contentType: "text/html", body: file("mur.html") });
    return r.fulfill({ body: "" });
  });
  await page.goto("http://essai.invalid/igor-pc/maison");
  await page.waitForTimeout(1500);
  check("sur la vraie page, le bandeau vient une fois /me reçu", (await page.evaluate(() => { const h = document.getElementById("igor-forme"); return !!(h && h.shadowRoot.querySelector("a.edit") && h.shadowRoot.querySelector("button.forme")); })));
  check("ses boutons font au moins 44 px", (await page.evaluate(() => [...document.getElementById("igor-forme").shadowRoot.querySelectorAll("a,button")].every((b) => b.getBoundingClientRect().height >= 44))));
  await page.close();
}
await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
