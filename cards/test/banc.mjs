#!/usr/bin/env node
// Le banc d'essai des cartes : le fichier livré, chargé dans un vrai navigateur
// (Chromium, par Playwright), avec le vrai moteur mapbox-gl.
//
//   node cards/test/banc.mjs [fichier.js]     (par défaut : le fichier livré)
//
// Ce qu'il vérifie :
//   1. le fichier se charge sans erreur ;
//   2. les cartes enregistrées (customElements et window.customCards) sont
//      exactement celles de cards/test/cartes-attendues.txt, dans le même ordre ;
//   3. chaque carte se crée (document.createElement) ;
//   4. igor-mapbox-card démarre le vrai mapbox-gl et dessine sa carte.
//
// Ce qu'il ne vérifie pas : les données sont simulées. Pas de jeton Mapbox, pas
// de tuiles (un style vide remplace celui de Mapbox), pas de Home Assistant.
// Aucune requête ne sort : tout ce qui n'est pas servi d'ici est refusé.
//
// Il faut : `npm install` dans cards/ (mapbox-gl) et Playwright avec Chromium.
import { createServer } from "node:http";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const FRONTEND = join(here, "..", "..", "nives", "rootfs", "opt", "nives", "frontend");
const target = resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) || join(FRONTEND, "igor-wall.js"));
const EXPECTED = join(here, "cartes-attendues.txt");
const OUT = join(here, "sortie");

let chromium, mapboxDist;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium"); process.exit(2); }
try { mapboxDist = dirname(require.resolve("mapbox-gl/dist/mapbox-gl.js")); } catch (e) { console.error("mapbox-gl est absent : lancez `npm install` dans cards/"); process.exit(2); }
const wanted = (/GPS_MAPBOX_VER = "([\d.]+)"/.exec(readFileSync(target, "utf8")) || [])[1];
const got = require("mapbox-gl/package.json").version;

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".html": "text/html" };
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://banc");
  let file = null;
  if (url.pathname === "/") { res.writeHead(200, { "content-type": "text/html" }); res.end("<!doctype html><meta charset=utf-8><title>banc</title><body style='margin:0;background:#0d1014'>"); return; }
  if (url.pathname === "/igor-wall.js") file = target;
  else if (url.pathname.startsWith("/nives_static/")) {
    file = normalize(join(FRONTEND, url.pathname.slice("/nives_static/".length)));
    if (!file.startsWith(FRONTEND)) file = null;
  }
  if (!file || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[file.slice(file.lastIndexOf("."))] || "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;

const failures = [];
const check = (ok, label, detail) => { console.log((ok ? "  ok   " : "  RATÉ ") + label + (detail ? " — " + detail : "")); if (!ok) failures.push(label); };

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e && e.message || e)));

// Un style vide tient lieu de celui de Mapbox : le moteur est le vrai, les données non.
const STYLE = { version: 8, name: "banc", sources: {}, layers: [{ id: "fond", type: "background", paint: { "background-color": "#1b2a4a" } }] };
await page.route("**/*", (route) => {
  const u = new URL(route.request().url());
  if (u.origin === origin) return route.continue();
  const m = /^\/mapbox-gl-js\/v[\d.]+\/(mapbox-gl\.(?:js|css))$/.exec(u.pathname);
  if (u.hostname === "api.mapbox.com" && m) return route.fulfill({ path: join(mapboxDist, m[1]) });
  if (u.hostname === "api.mapbox.com" && u.pathname.startsWith("/styles/")) return route.fulfill({ json: STYLE });
  if (u.hostname.endsWith(".mapbox.com")) return route.fulfill({ status: 204, body: "" });
  return route.abort();
});
// Noter chaque carte au moment où le fichier l'enregistre.
await page.addInitScript(() => {
  window.__defined = [];
  const define = customElements.define.bind(customElements);
  customElements.define = (name, cls, opts) => { window.__defined.push(name); return define(name, cls, opts); };
});

await page.goto(origin + "/");
await page.addScriptTag({ url: "/igor-wall.js" });
console.log("Fichier : " + target);
check(errors.length === 0, "le fichier se charge sans erreur", errors.join(" | "));

const seen = await page.evaluate(() => ({ defined: window.__defined, cards: (window.customCards || []).map((c) => c.type) }));
const expected = readFileSync(EXPECTED, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
if (process.argv.includes("--liste")) console.log(seen.defined.join("\n"));
check(JSON.stringify(seen.defined) === JSON.stringify(expected), seen.defined.length + " cartes enregistrées, les mêmes et dans le même ordre (attendu : " + expected.length + ")",
  JSON.stringify(seen.defined) === JSON.stringify(expected) ? "" : "en trop : " + seen.defined.filter((n) => !expected.includes(n)).join(", ") + " ; manquantes : " + expected.filter((n) => !seen.defined.includes(n)).join(", "));
check(JSON.stringify(seen.cards) === JSON.stringify(expected), "le sélecteur de cartes de Home Assistant (window.customCards) les propose toutes");

const broken = await page.evaluate((names) => names.filter((n) => {
  try { const e = document.createElement(n); return !(e instanceof customElements.get(n)) || typeof e.setConfig !== "function"; } catch (err) { return true; }
}), seen.defined);
check(broken.length === 0, "chaque carte se crée et accepte une configuration", broken.join(", "));

// La carte Mapbox, avec le vrai moteur.
const before = errors.length;
const map = await page.evaluate(async () => {
  const card = document.createElement("igor-mapbox-card");
  card.setConfig({ zoom: 14, pitch: 45 });
  document.body.appendChild(card);
  card.hass = { states: {}, callApi: async (method, path) => (path === "nives/mapbox" ? { ok: true, token: "pk.banc" } : {}), callWS: async () => ({}), callService: async () => ({}) };
  const until = Date.now() + 20000;
  while (Date.now() < until && !(card.map && card.map.isStyleLoaded() && card.map.loaded())) await new Promise((r) => setTimeout(r, 200));
  const canvas = card.shadowRoot.querySelector("canvas");
  return { version: window.mapboxgl && window.mapboxgl.version, loaded: !!(card.map && card.map.loaded()), message: card.shadowRoot.getElementById("msg").hidden ? "" : card.shadowRoot.getElementById("msg").textContent, canvas: canvas ? canvas.width + "×" + canvas.height : "" };
});
check(!!map.version, "le vrai mapbox-gl est chargé", "version " + map.version + (wanted && wanted !== map.version ? " (la carte demande " + wanted + ")" : ""));
check(!wanted || wanted === got, "la version de mapbox-gl du banc est celle que la carte demande", wanted + " / " + got);
check(map.loaded && !map.message && !!map.canvas, "igor-mapbox-card dessine sa carte", map.message || ("toile " + map.canvas));
check(errors.length === before, "aucune erreur pendant l'essai de la carte", errors.slice(before).join(" | "));
mkdirSync(OUT, { recursive: true });
await page.waitForTimeout(500);
await page.screenshot({ path: join(OUT, "igor-mapbox-card.png") });
console.log("Capture : " + join(OUT, "igor-mapbox-card.png"));

// Igor Explorer (igor-gps-card), fond Mapbox, sur une page neuve : une position
// simulée (le parvis de Notre-Dame de Paris), aucun service derrière.
await page.goto(origin + "/");
await page.addScriptTag({ url: "/igor-wall.js" });
const before2 = errors.length;
const gps = await page.evaluate(async () => {
  const card = document.createElement("igor-gps-card");
  card.style.cssText = "display:block;width:100vw;height:100vh";
  card.setConfig({ entity: "device_tracker.banc", basemap: "mapbox" });
  document.body.appendChild(card);
  const states = { "device_tracker.banc": { entity_id: "device_tracker.banc", state: "not_home", attributes: { latitude: 48.8534, longitude: 2.3488, gps_accuracy: 8 }, last_updated: new Date().toISOString(), last_changed: new Date().toISOString() } };
  card.hass = {
    states, user: { id: "banc", name: "Banc", is_admin: true }, language: "fr", locale: { language: "fr" }, config: { latitude: 48.8534, longitude: 2.3488, unit_system: { length: "km" } },
    callApi: async (method, path) => { if (path === "nives/mapbox") return { ok: true, token: "pk.banc" }; throw new Error("banc : pas de service"); },
    callWS: async () => { throw new Error("banc : pas de service"); },
    callService: async () => ({}),
    connection: { subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {}, sendMessagePromise: async () => { throw new Error("banc"); } }
  };
  const until = Date.now() + 25000;
  while (Date.now() < until && !(card.map && card.mapboxCfg && card.map.loaded && card.map.loaded())) await new Promise((r) => setTimeout(r, 200));
  const root = card.shadowRoot || card.root;
  const canvas = root && root.querySelector("canvas");
  return { mapbox: !!card.mapboxCfg, loaded: !!(card.map && card.map.loaded && card.map.loaded()), canvas: canvas ? canvas.width + "×" + canvas.height : "", engine: card.map && card.map.version };
});
check(gps.mapbox && gps.loaded && !!gps.canvas, "igor-gps-card (Igor Explorer) dessine sa carte avec mapbox-gl", "toile " + gps.canvas + ", moteur " + gps.engine);
check(errors.length === before2, "aucune erreur pendant l'essai d'Igor Explorer", errors.slice(before2).join(" | "));
await page.waitForTimeout(1500);
await page.screenshot({ path: join(OUT, "igor-gps-card.png") });
console.log("Capture : " + join(OUT, "igor-gps-card.png"));

await browser.close();
server.close();
if (failures.length) { console.error("\n" + failures.length + " vérification(s) ratée(s)."); process.exit(1); }
console.log("\nTout est bon.");
