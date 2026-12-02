// Essai de la page de l'éditeur (public/site/editeur.html + editeur.js), contre une API simulée.
//   node scripts/essai-editeur.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { console.error("Playwright est absent."); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const site = (f) => readFileSync(path.join(here, "../public/site", f), "utf8");
let failed = 0;
const check = (name, ok) => { console.log((ok ? "OK      " : "ÉCHEC   ") + name); if (!ok) failed++; };
const version = (c) => createHash("sha256").update(JSON.stringify(c)).digest("hex");
const print = (c) => createHash("sha256").update(JSON.stringify(c && c.grow !== undefined && c.card ? c.card : c)).digest("hex").slice(0, 12);

const tiles = () => ({ type: "custom:igor-tiles-card", tiles: [{ entity: "light.salon", name: "Salon" }, { entity: "light.cuisine" }] });
const board = () => ({ title: "PC", views: [
  { title: "Maison", path: "maison", type: "panel", cards: [{ type: "custom:igor-wall", columns: [
    { cards: [{ grow: true, card: tiles() }, { type: "custom:igor-facts-card", title: "état", rows: [{ entity: "sensor.t", name: "t" }] }] },
    { cards: [{ type: "custom:igor-proxmox-card" }] },
  ] }] },
  { title: "Réseau", path: "reseau", type: "panel", cards: [{ type: "custom:igor-wall", columns: [{ cards: [] }] }] },
] });
const STATES = [
  { entity_id: "light.salon", state: "on", attributes: { friendly_name: "Salon" } },
  { entity_id: "light.chambre", state: "off", attributes: { friendly_name: "Chambre" } },
  { entity_id: "light.piege", state: "off", attributes: { friendly_name: '<img src=x onerror="window.__pwned=1">Piège' } },
  { entity_id: "sensor.t", state: "21", attributes: { friendly_name: "Température" } },
];

const browser = await chromium.launch();
async function open({ status = 200, config = board(), tray = [] } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const api = { config, posts: [], status, tray, stale: false };
  await page.route("**/*", async (r) => {
    const req = r.request(), u = new URL(req.url()), p = u.pathname;
    if (p === "/site/editeur.html") return r.fulfill({ contentType: "text/html", body: site("editeur.html") });
    if (p === "/site/editeur.js") return r.fulfill({ contentType: "application/javascript", body: site("editeur.js") });
    if (p === "/site/api/states") return r.fulfill({ json: STATES });
    if (p === "/site/api/editeur/igor-pc" && req.method() === "GET") {
      if (api.status !== 200) return r.fulfill({ status: api.status, json: { error: "x" } });
      return r.fulfill({ json: { config: api.config, version: version(api.config) } });
    }
    if (p === "/site/api/editeur/igor-pc/a-ranger") return r.fulfill({ json: api.tray });
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      api.posts.push({ path: p, body, header: req.headers()["x-igor-site"] });
      if (api.stale) { api.stale = false; api.config.views[1].title = "Changé ailleurs"; return r.fulfill({ status: 409, json: { error: "stale", version: version(api.config) } }); }
      if (p.endsWith("/annuler")) { api.config = board(); return r.fulfill({ json: { version: version(api.config) } }); }
      if (p.endsWith("/ignorer")) { api.tray = api.tray.filter((t) => t.entity_id !== body.entity_id); return r.fulfill({ json: { ok: true } }); }
      for (const op of body.ops) if (op.op === "add-tile") { const c = api.config.views.find((v) => v.path === op.at.view).cards[0].columns[op.at.column].cards[op.at.card]; (c.card || c).tiles.push({ entity: op.entity }); }
      return r.fulfill({ json: { version: version(api.config) } });
    }
    return r.fulfill({ contentType: "text/html", body: "<!doctype html><title>autre</title>" });
  });
  await page.goto("http://essai.invalid/site/editeur.html?tableau=igor-pc&vue=maison");
  await page.waitForTimeout(400);
  return { page, api };
}

let { page, api } = await open();
check("les vues sont en onglets, la vue demandée est ouverte", JSON.stringify(await page.$$eval("#views .view", (b) => b.map((x) => x.textContent + (x.classList.contains("on") ? "*" : "")))) === JSON.stringify(["Maison*", "Réseau"]));
check("deux colonnes, trois cartes", (await page.$$eval(".col", (c) => c.length)) === 2 && (await page.$$eval(".card", (c) => c.length)) === 3);
check("les cartes ont un nom lisible", JSON.stringify(await page.$$eval(".card .card-title", (t) => t.map((x) => x.textContent))) === JSON.stringify(["tuiles", "état", "proxmox"]));
check("les tuiles portent leur nom (ou celui de Home Assistant)", JSON.stringify(await page.$$eval(".tile .tile-name", (t) => t.map((x) => x.textContent))) === JSON.stringify(["Salon", "light.cuisine"]));
await page.click(".card .add-tile");
await page.fill("#picker input[type=search]", "chamb");
check("le choix d'une entité filtre par la recherche", JSON.stringify(await page.$$eval("#picker .ent", (e) => e.map((x) => x.dataset.entity))) === JSON.stringify(["light.chambre"]));
await page.click('#picker .ent[data-entity="light.chambre"]');
await page.waitForTimeout(300);
const sent = api.posts.at(-1);
check("l'ajout envoie l'opération avec la version et l'empreinte", !!sent && sent.header === "1" && sent.body.version === version(board()) && JSON.stringify(sent.body.ops) === JSON.stringify([{ op: "add-tile", at: { view: "maison", column: 0, card: 0, print: print(board().views[0].cards[0].columns[0].cards[0]) }, entity: "light.chambre" }]));
check("le tableau est relu : la nouvelle tuile est là", (await page.$$eval(".tile .tile-name", (t) => t.map((x) => x.textContent))).includes("Chambre"));
await page.click(".card .add-tile");
await page.fill("#picker input[type=search]", "piège");
check("un nom piégé reste du texte", (await page.$$eval("#picker .ent", (e) => e.map((x) => x.textContent))).some((t) => t.includes("<img")) && (await page.evaluate(() => !window.__pwned)));
await page.keyboard.press("Escape");
api.stale = true;
await page.click(".card .add-tile");
await page.fill("#picker input[type=search]", "chamb");
await page.click('#picker .ent[data-entity="light.chambre"]');
await page.waitForTimeout(400);
check("une version dépassée : c'est dit, et le tableau est rechargé", (await page.textContent("#msg")).includes("changé ailleurs") && (await page.$$eval("#views .view", (b) => b.map((x) => x.textContent))).includes("Changé ailleurs"));
await page.click("#undo");
await page.waitForTimeout(300);
check("« Annuler » envoie la version vue", api.posts.at(-1).path.endsWith("/annuler") && typeof api.posts.at(-1).body.version === "string");
check("les boutons de la page font au moins 44 px", (await page.$$eval("header a, header button, .card-head button, .add-tile, .tile", (b) => b.filter((x) => x.offsetParent).every((x) => x.getBoundingClientRect().height >= 44 && x.getBoundingClientRect().width >= 44))));
check("« Terminé » ramène au tableau", (await page.getAttribute("#done", "href")) === "/igor-pc/maison");
// Un double toucher : un seul envoi part, et aucun « changé ailleurs » n'apparaît à tort.
{
  const n = api.posts.length;
  await page.click(".card .add-tile");
  await page.fill("#picker input[type=search]", "chamb");
  await page.evaluate(() => { const b = document.querySelector('#picker .ent[data-entity="light.chambre"]'); b.click(); });
  await page.evaluate(() => { const b = document.querySelector(".card .add-tile"); b.click(); const e = document.querySelector('#picker .ent[data-entity="light.chambre"]'); if (e) e.click(); });
  await page.waitForTimeout(500);
  check("un double toucher n'envoie qu'un geste", api.posts.length - n === 1 && !(await page.textContent("#msg")).includes("changé ailleurs"));
}
// Réseau coupé : c'est dit.
await page.route("**/site/api/editeur/igor-pc", (r) => (r.request().method() === "POST" ? r.abort() : r.fallback()));
await page.click(".card .add-tile");
await page.fill("#picker input[type=search]", "chamb");
await page.click('#picker .ent[data-entity="light.chambre"]');
await page.waitForTimeout(400);
check("réseau coupé : « La maison ne répond pas »", (await page.textContent("#msg")).includes("ne répond pas"));
await page.close();

({ page, api } = await open({ tray: [{ entity_id: "light.chambre", name: "Chambre", view: "maison" }, { entity_id: "light.bureau", name: "Bureau", view: "reseau" }] }));
check("la pastille du bac dit combien", (await page.textContent("#tray-pill")).includes("2"));
await page.click("#tray-pill");
await page.click('#tray .sug[data-entity="light.chambre"] .add');
await page.waitForTimeout(300);
const traySent = api.posts.at(-1);
check("le bac pose dans la première carte de tuiles de la vue suggérée", traySent.body.ops[0].op === "add-tile" && traySent.body.ops[0].entity === "light.chambre" && traySent.body.ops[0].at.view === "maison");
await page.click('#tray .sug[data-entity="light.bureau"] .add');
await page.waitForTimeout(500);
const traySent2 = api.posts.at(-1);
check("sans carte de tuiles dans la vue, une carte mini en colonne 1", traySent2.body.ops[0].op === "add-card" && traySent2.body.ops[0].view === "reseau" && traySent2.body.ops[0].column === 0 && traySent2.body.ops[0].card.type === "custom:igor-mini-card");
await page.close();

({ page } = await open({ status: 503 }));
check("éditeur éteint : c'est dit, aucun geste", (await page.textContent("#msg")).includes("éteint") && (await page.$$eval(".card", (c) => c.length)) === 0);
await page.close();
({ page } = await open({ status: 403 }));
check("pas autorisé : c'est dit", (await page.textContent("#msg")).includes("pas autorisé"));
await page.close();

await browser.close();
console.log(failed ? `${failed} échec(s)` : "tout est bon");
process.exit(failed ? 1 : 0);
