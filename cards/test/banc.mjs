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
//   4. igor-mapbox-card démarre le vrai mapbox-gl et dessine sa carte ;
//   5. Igor Explorer, écran par écran (banc-explorer.mjs), captures dans sortie/explorer-*.png.
//
// Ce qu'il ne vérifie pas : les données sont simulées. Pas de jeton Mapbox, pas
// de tuiles (un style vide remplace celui de Mapbox), pas de Home Assistant.
// Aucune requête ne sort : tout ce qui n'est pas servi d'ici est refusé.
//
// Il faut : `npm install` dans cards/ (mapbox-gl, maplibre-gl) et Playwright avec Chromium.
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
// MapLibre (le moteur des fonds TomTom et Igor) : facultatif, l'essai du site en a besoin.
let maplibreDist = null;
try { maplibreDist = dirname(require.resolve("maplibre-gl/dist/maplibre-gl.js")); } catch (e) { console.warn("maplibre-gl est absent (npm install dans cards/) : l'essai d'Explorer sur le site sera incomplet"); }
const wanted = (/GPS_MAPBOX_VER = "([\d.]+)"/.exec(readFileSync(target, "utf8")) || [])[1];
const got = require("mapbox-gl/package.json").version;

// La politique de sécurité (CSP) des pages du site, telle que le serveur d'Igor l'envoie
// (server/…/src/site/page.ts) : la carte y est essayée sous cette politique.
const PAGE_TS = join(here, "..", "..", "server", "src", "home-mind-server", "src", "site", "page.ts");
const CSP = (() => { try { return JSON.parse(/SITE_PAGE_CSP = (\[[\s\S]*?\])\.join/.exec(readFileSync(PAGE_TS, "utf8"))[1]).join("; "); } catch (e) { return ""; } })();
const SITE_HASS = join(here, "..", "..", "server", "src", "home-mind-server", "public", "site", "site-hass.js");
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".html": "text/html" };
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://banc");
  let file = null;
  if (url.pathname === "/" || url.pathname === "/site-csp") {
    res.writeHead(200, Object.assign({ "content-type": "text/html" }, url.pathname === "/site-csp" ? { "content-security-policy": process.env.BANC_CSP || CSP } : {}));
    res.end("<!doctype html><meta charset=utf-8><title>banc</title><body style='margin:0;background:#0d1014'>");
    return;
  }
  // Le « hass » du site (server/…/public/site/site-hass.js), pour l'essai de la voix.
  if (url.pathname === "/site/site-hass.js") file = SITE_HASS;
  else if (url.pathname === "/igor-wall.js") file = target;
  // MapLibre, comme l'image le met dans frontend/vendor/ (la version de son Dockerfile).
  else if (maplibreDist && /^\/nives_static\/vendor\/maplibre-gl\.(js|css)$/.test(url.pathname)) file = join(maplibreDist, url.pathname.slice("/nives_static/vendor/".length));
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
// « glyphs » : sans lui, le moteur refuse tout calque qui porte un texte (les sommets, les
// insignes des stations) ; les polices elles-mêmes ne sont pas servies (204).
const STYLE = { version: 8, name: "banc", glyphs: "mapbox://fonts/mapbox/{fontstack}/{range}.pbf", sources: {}, layers: [{ id: "fond", type: "background", paint: { "background-color": "#1b2a4a" } }] };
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

// Les éléments de la page du mur (la toile, ses pièces, son clavier : cards/src/wall/toile/) ne sont pas
// des cartes de tableau de bord (igor-composition, igor-piece-b2, igor-piece-graphique-valeurs… compris) : ni dans le sélecteur de Home Assistant, ni dans cartes-attendues.txt.
const DE_LA_PAGE = /^igor-(toile|piece-[a-z0-9-]+|clavier|composition)$/;
const seen = await page.evaluate((re) => ({ defined: window.__defined.filter((n) => !new RegExp(re).test(n)), cards: (window.customCards || []).map((c) => c.type) }), DE_LA_PAGE.source);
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

// Igor Explorer sur le site d'Igor (hass.nivesBase), tel que le tableau igor-gps le
// configure (edge_to_edge, TomTom 3D), sans aucune clé : jamais de plein écran tout
// seul, un bouton pour le demander, pas d'écran noir « style · réponse 404 », et
// le fond et l'éclairage choisis gardés dans le navigateur.
const site = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await site.route("**/*", (route) => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
await site.goto(origin + "/");
await site.addScriptTag({ url: "/igor-wall.js" });
await site.evaluate(() => {
  const card = document.createElement("igor-gps-card");
  card.id = "site";
  card.style.cssText = "display:block;width:100vw;height:100vh";
  card.setConfig({ entity: "device_tracker.banc", controls: "dock", edge_to_edge: true, basemap: "tomtom-3d" });
  document.body.appendChild(card);
  const now = new Date().toISOString();
  card.hass = {
    states: { "device_tracker.banc": { entity_id: "device_tracker.banc", state: "not_home", attributes: { latitude: 48.8534, longitude: 2.3488, gps_accuracy: 8 }, last_updated: now, last_changed: now } },
    user: { id: "banc", name: "Banc" }, language: "fr", locale: { language: "fr" }, config: { unit_system: { length: "km" } },
    nivesBase: "/site/geo/",
    callApi: async (method, path) => { if (path === "nives/mapbox") return { ok: false, token: "" }; throw new Error("banc : pas de service"); },
    callWS: async () => { throw new Error("banc : pas de service"); },
    callService: async () => ({}),
    connection: { subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {}, sendMessagePromise: async () => { throw new Error("banc"); } }
  };
});
await site.waitForFunction(() => { const c = document.getElementById("site"); return c && c.ttDown; }, null, { timeout: 20000 }).catch(() => {});
await site.mouse.click(700, 360);
await site.waitForTimeout(600);
const onSite = await site.evaluate(() => {
  const c = document.getElementById("site"), msg = c.shadowRoot.getElementById("msg");
  return { fullscreen: !!document.fullscreenElement, button: !!c.shadowRoot.getElementById("sitefull"), message: msg.hidden ? "" : msg.textContent, fallback: c.ttDown || "" };
});
check(!onSite.fullscreen, "sur le site, un toucher sur la carte ne la met pas en plein écran");
check(onSite.button, "sur le site, un bouton « Plein écran » est là");
check(!!onSite.fallback && !/réponse 404/.test(onSite.message), "sur le site, sans clé Mapbox ni TomTom, la carte retombe sur un fond sans clé (pas d'écran noir)", onSite.fallback + (onSite.message ? " · " + onSite.message : ""));
await site.evaluate(() => (document.fullscreenElement ? document.exitFullscreen() : null));
await site.waitForTimeout(300);
if (onSite.button) await site.locator("#site #sitefull").click();
await site.waitForTimeout(400);
check(await site.evaluate(() => document.fullscreenElement === document.getElementById("site")), "le bouton « Plein écran » met la carte en plein écran");
const look = await site.evaluate(() => {
  const c = document.getElementById("site");
  if (!c.themeGet) return { igor: {}, mapbox: {}, stored: "", choices: "(pas de thème)" };
  // Une ancienne préférence (le fond d'Igor choisi comme thème, 0.65.0) devient le thème Igor sur Mapbox.
  localStorage.setItem("igor-fond", "igor"); localStorage.removeItem("igor-theme");
  const migrated = { fond: c.fondGet(), theme: c.themeGet(), kept: localStorage.getItem("igor-fond") };
  c.lightSet("day");
  const igor = { preset: c.lightPreset(), land: c.mbPalette().colorLand, theme: c.mbPalette().theme, spare: c.spareThemeNow(), pal: JSON.stringify(c.mbPalette()) };
  localStorage.setItem("igor-theme", "mapbox");
  const mapbox = { preset: c.lightPreset(), keys: Object.keys(c.mbPalette()).length, spare: c.spareThemeNow() };
  c.lightSet("dusk");
  mapbox.dusk = c.lightPreset();
  c.lightSet("auto"); localStorage.removeItem("igor-theme");
  return { migrated, igor, mapbox, stored: localStorage.getItem("igor-eclairage"), choices: c.fondChoices().map((x) => x[0]).join(",") };
});
check(look.migrated.fond === "" && look.migrated.theme === "igor" && look.migrated.kept === null, "un ancien « fond d'Igor » choisi devient le thème Igor sur Mapbox", JSON.stringify(look.migrated));
check(look.igor.preset === "night" && look.igor.land === "#181715" && look.igor.theme === "monochrome" && look.igor.spare === "nuit", "thème Igor : toujours de nuit aux couleurs d'Igor, même avec l'éclairage « Jour » gardé", JSON.stringify(look.igor));
// L'ancienne palette du thème Igor (la palette « Atelier » a été refusée sur le vrai Mapbox) : ces neuf réglages exactement.
check(look.igor.pal === JSON.stringify({ theme: "monochrome", colorLand: "#181715", colorWater: "#17242B", colorGreenspace: "#1A2620", colorRoads: "#3E3831", colorTrunks: "#4A4036", colorMotorways: "#6B5530", colorBuildings: "#302D29", colorPlaceLabels: "#8D867B", colorRoadLabels: "#8D867B" }),
  "thème Igor : l'ancienne palette (thème monochrome de Mapbox, couleurs d'avant la 0.66.1)", look.igor.pal);
check(look.mapbox.preset === "day" && look.mapbox.keys === 0 && look.mapbox.spare === "jour" && look.mapbox.dusk === "dusk", "thème Mapbox : aucune recoloration, l'éclairage choisi (Jour, Crépuscule…)", JSON.stringify(look.mapbox));
check(look.stored === "auto" && look.choices === "mapbox,tomtom", "l'éclairage est gardé dans le navigateur ; les fonds proposés : Mapbox, TomTom (le fond d'Igor n'est plus qu'un secours)", look.stored + " · " + look.choices);
await site.close();

// Igor Explorer sur une page servie avec la politique de sécurité (CSP) du site :
// le vrai mapbox-gl doit s'y charger et dessiner, ses tuiles, les lieux
// d'OpenFreeMap et un itinéraire OSRM doivent passer, sans aucune violation.
// (BANC_CSP=… remplace la politique, pour rejouer l'ancienne.)
const sc = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const scErrors = [];
sc.on("pageerror", (e) => scErrors.push(String(e && e.message || e)));
await sc.route("**/*", (route) => {
  const u = new URL(route.request().url());
  if (u.origin === origin) return route.continue();
  const m = /^\/mapbox-gl-js\/v[\d.]+\/(mapbox-gl\.(?:js|css))$/.exec(u.pathname);
  if (u.hostname === "api.mapbox.com" && m) return route.fulfill({ path: join(mapboxDist, m[1]) });
  if (u.hostname === "api.mapbox.com" && u.pathname.startsWith("/styles/")) return route.fulfill({ json: STYLE });
  if (u.hostname.endsWith("mapbox.com")) return route.fulfill({ status: 204, body: "" });
  if (u.hostname === "tiles.openfreemap.org" && u.pathname === "/planet") return route.fulfill({ json: { tilejson: "2.2.0", tiles: ["https://tiles.openfreemap.org/planet/banc/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14 } });
  if (u.hostname === "tiles.openfreemap.org") return route.fulfill({ status: 204, body: "" });
  if (u.hostname === "router.project-osrm.org") return route.fulfill({ json: { code: "Ok", routes: [] } });
  return route.abort();
});
await sc.addInitScript(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + String(e.blockedURI).slice(0, 80))); });
await sc.goto(origin + "/site-csp");
await sc.addScriptTag({ url: "/igor-wall.js" });
const underCsp = await sc.evaluate(async () => {
  const card = document.createElement("igor-gps-card");
  card.id = "site";
  card.style.cssText = "display:block;width:100vw;height:100vh";
  card.setConfig({ entity: "device_tracker.banc", controls: "dock", edge_to_edge: true, zoom: 16 });
  document.body.appendChild(card);
  const now = new Date().toISOString();
  card.hass = {
    states: { "device_tracker.banc": { entity_id: "device_tracker.banc", state: "not_home", attributes: { latitude: 48.8534, longitude: 2.3488, gps_accuracy: 8 }, last_updated: now, last_changed: now } },
    user: { id: "banc", name: "Banc" }, language: "fr", locale: { language: "fr" }, config: { unit_system: { length: "km" } },
    nivesBase: "/site/geo/",
    callApi: async (method, path) => { if (path === "nives/mapbox") return { ok: true, token: "pk.banc", style: "mapbox://styles/mapbox/standard" }; throw new Error("banc : pas de service"); },
    callWS: async () => { throw new Error("banc : pas de service"); },
    callService: async () => ({}),
    connection: { subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {}, sendMessagePromise: async () => { throw new Error("banc"); } }
  };
  const until = Date.now() + 25000;
  while (Date.now() < until && !(card.map && card.mapboxCfg && card.map.loaded && card.map.loaded())) await new Promise((r) => setTimeout(r, 200));
  await new Promise((r) => setTimeout(r, 1500));
  let osrm = "";
  try { osrm = (await (await fetch("https://router.project-osrm.org/route/v1/driving/2.34,48.85;2.35,48.86")).json()).code; } catch (e) { osrm = "refusé"; }
  return { mapbox: !!card.mapboxCfg, why: card.mapboxWhy || "", loaded: !!(card.map && card.map.loaded && card.map.loaded()), osrm, ofm: !!(card.map && card.map.getSource && card.map.getSource("igor-osm")), csp: window.__csp };
});
check(underCsp.mapbox && underCsp.loaded, "sous la politique de sécurité du site, Explorer charge et dessine Mapbox", underCsp.why || (underCsp.loaded ? "" : "carte non chargée"));
check(underCsp.osrm === "Ok", "sous la politique du site, un itinéraire OSRM (sans clé) peut être demandé", underCsp.osrm);
check(underCsp.csp.length === 0, "aucune violation de la politique de sécurité du site", underCsp.csp.slice(0, 6).join(" | "));
check(scErrors.length === 0, "aucune erreur sous la politique du site", scErrors.join(" | "));
// Les deux thèmes, dans le panneau des calques, sur la carte Mapbox (le style est
// vide au banc : la capture montre le panneau, pas les couleurs de Mapbox Standard).
const panel = async (name) => {
  await sc.evaluate(() => { const c = document.getElementById("site"); const old = c.shadowRoot.getElementById("ptypes"); if (old) old.remove(); c.placesSheet(); });
  await sc.waitForTimeout(400);
  await sc.evaluate(() => { const r = document.getElementById("site").shadowRoot, f = r.querySelector("#ptypes .pt-f"); if (f) f.scrollIntoView({ block: "start" }); });
  const out = await sc.evaluate(() => {
    const r = document.getElementById("site").shadowRoot, f = r.querySelector("#ptypes .pt-f");
    return { secs: [...f.querySelectorAll(".lp-sec")].map((e) => e.textContent), themes: [...f.querySelectorAll(".lp-themes button")].map((b) => b.textContent + (b.className === "on" ? "*" : "")), pills: [...f.querySelectorAll(".lp-pills button")].map((b) => b.textContent) };
  });
  await sc.screenshot({ path: join(OUT, "explorer-theme-" + name + ".png") });
  return out;
};
// Les lieux sont les mêmes dans les deux thèmes (décision du 4 décembre) : les épingles
// d'Igor (le calque « igor-mbx-poi » sur les lieux de Mapbox, les points de vue dès le
// zoom 12, les sommets dès le zoom 11), les étiquettes de lieux de Mapbox éteintes. Le
// thème ne change que les couleurs et la police. La palette demandée au style est relevée
// aussi (le style du banc est vide : on voit ce qui est demandé, pas ce que Standard en fait).
const lieux = () => sc.evaluate(() => {
  const c = document.getElementById("site"), m = c.map, asked = {};
  const L = (id) => (m.getLayer(id) ? { vis: m.getLayoutProperty(id, "visibility") || "visible", min: m.getLayer(id).minzoom } : null);
  const real = m.setConfigProperty;
  m.setConfigProperty = function (imp, k, v) { asked[k] = v; try { return real.apply(this, arguments); } catch (e) { return undefined; } };
  c.mbLookKept = null; c.mbFont = null;
  try { c.placesApply(); c.mbPaletteApply(true); } finally { m.setConfigProperty = real; }
  // Une épingle d'Igor : dessinée à la demande de la carte (gpsPlaceIcon), par famille.
  const pin = "igl|manger|silverware-fork-knife", car = "igl|voiture|gas-station";
  [pin, car].forEach((id) => { if (!m.hasImage(id)) m.fire("styleimagemissing", { id }); });
  const size = (z, id) => { const e = m.getLayoutProperty("igor-mbx-poi", "icon-size"); return JSON.stringify(e).length; };
  c.drvBig = null; const wasRoute = c.route, wasCar = c.byCar;
  const sizeFree = JSON.stringify(m.getLayoutProperty("igor-mbx-poi", "icon-size"));
  c.route = { coords: [] }; c.byCar = () => true; c.drivingSize();
  const sizeTrip = JSON.stringify(m.getLayoutProperty("igor-mbx-poi", "icon-size"));
  c.route = wasRoute; c.byCar = wasCar; c.drivingSize();
  return { igor: c.mbIgor(), basePois: c.basePois(), font: c.mbFontName(), families: c.placesFamilies().length,
    mbx: L("igor-mbx-poi"), views: L("igor-views"), peaks: L("igor-peaks"), stops: L("igor-tl-stc"),
    poiLabels: asked.showPointOfInterestLabels, transitLabels: asked.showTransitLabels, pins: m.hasImage(pin) && m.hasImage(car),
    carBigger: sizeFree.indexOf("1.35") > 0 && sizeFree.indexOf("0.85") > 0, tripBigger: sizeTrip !== sizeFree && sizeTrip.indexOf("1.5") > 0,
    back: JSON.stringify(m.getLayoutProperty("igor-mbx-poi", "icon-size")) === sizeFree,
    filter: JSON.stringify(m.getFilter("igor-mbx-poi")).length, sizeFree: sizeFree.length,
    colours: Object.keys(asked).filter((k) => /^color|^theme$/.test(k)).sort().join(","), motorways: asked.colorMotorways };
});
const lIgor = await lieux();
check(lIgor.igor && !lIgor.basePois && lIgor.mbx && lIgor.mbx.vis === "visible" && lIgor.mbx.min === 15 && lIgor.poiLabels === false && lIgor.pins && lIgor.families === 9 && lIgor.font === "Barlow",
  "thème Igor : les lieux en épingles d'Igor (9 familles) sur ceux de Mapbox, les étiquettes de Mapbox éteintes", JSON.stringify(lIgor));
check(lIgor.colours === "colorBuildings,colorGreenspace,colorLand,colorMotorways,colorPlaceLabels,colorRoadLabels,colorRoads,colorTrunks,colorWater,theme" && lIgor.motorways === "#6B5530",
  "thème Igor : les neuf réglages de l'ancienne palette sont demandés au style, et aucun réglage à l'essai (arbres, voie ferrée, îlots d'activité)", lIgor.colours);
check(lIgor.views && lIgor.views.vis === "visible" && lIgor.views.min === 12 && lIgor.peaks && lIgor.peaks.vis === "visible" && lIgor.peaks.min === 11,
  "thème Igor : les points de vue dès le zoom 12, les sommets dès le zoom 11", JSON.stringify({ views: lIgor.views, peaks: lIgor.peaks }));
check(lIgor.carBigger && lIgor.tripBigger && lIgor.back, "les lieux de la voiture plus gros que les autres, et une fois et demie plus gros pendant un trajet en voiture", JSON.stringify({ voiture: lIgor.carBigger, trajet: lIgor.tripBigger, retour: lIgor.back }));
check(lIgor.stops && lIgor.stops.vis === "visible" && lIgor.stops.min === 12.5 && lIgor.transitLabels === false, "les stations de transport en pastilles d'Igor (dès le zoom 12,5), celles de Mapbox éteintes", JSON.stringify({ stops: lIgor.stops, transitLabels: lIgor.transitLabels }));
const tIgor = await panel("igor");
check(tIgor.secs[0] === "Thème de la carte" && tIgor.secs.indexOf("Éclairage") < 0 && tIgor.themes.join(",") === "Igor · noir*,Mapbox · ses couleurs" && !tIgor.pills.length, "Calques, thème Igor : les deux thèmes, pas d'éclairage", JSON.stringify(tIgor));
await sc.evaluate(() => document.getElementById("site").shadowRoot.querySelector('#ptypes .lp-themes button[data-t="mapbox"]').click());
await sc.waitForFunction(() => { const c = document.getElementById("site"); return c.map && c.mapboxCfg && c.map.loaded && c.map.loaded(); }, null, { timeout: 20000 }).catch(() => {});
await sc.waitForTimeout(800);
const tMbx = await panel("mapbox");
const tMbxState = await sc.evaluate(() => { const c = document.getElementById("site"); return { theme: localStorage.getItem("igor-theme"), keys: Object.keys(c.mbPalette()).length, loaded: !!(c.map && c.mapboxCfg && c.map.loaded()) }; });
check(tMbx.themes.join(",") === "Igor · noir,Mapbox · ses couleurs*" && tMbx.pills.join(",") === "Auto,Aube,Jour,Crépuscule,Nuit" && tMbxState.theme === "mapbox" && tMbxState.keys === 0 && tMbxState.loaded,
  "Calques, thème Mapbox : gardé, la carte repart sans recoloration, et les 5 éclairages", JSON.stringify(Object.assign({}, tMbx, tMbxState)));
const lMbx = await lieux();
check(!lMbx.igor && !lMbx.basePois && lMbx.mbx && lMbx.mbx.vis === "visible" && lMbx.mbx.min === 15 && lMbx.poiLabels === false && lMbx.transitLabels === false && lMbx.pins && lMbx.families === 9 && lMbx.font === "DIN Pro",
  "thème Mapbox : les épingles d'Igor aussi (9 familles, dès le zoom 15), les étiquettes de lieux de Mapbox éteintes, sa police gardée", JSON.stringify(lMbx));
check(JSON.stringify([lMbx.mbx, lMbx.views, lMbx.peaks, lMbx.stops, lMbx.filter, lMbx.sizeFree, lMbx.carBigger, lMbx.tripBigger]) === JSON.stringify([lIgor.mbx, lIgor.views, lIgor.peaks, lIgor.stops, lIgor.filter, lIgor.sizeFree, lIgor.carBigger, lIgor.tripBigger]),
  "les deux thèmes : mêmes épingles, mêmes zooms d'apparition, mêmes familles, mêmes tailles", JSON.stringify({ igor: [lIgor.mbx, lIgor.views, lIgor.peaks, lIgor.stops], mapbox: [lMbx.mbx, lMbx.views, lMbx.peaks, lMbx.stops] }));
check(lMbx.colours === "", "thème Mapbox : aucune couleur demandée au style", lMbx.colours);
await sc.evaluate(() => document.getElementById("site").shadowRoot.querySelector("#ptypes .lp-pills button[data-l=dawn]").click());
check(await sc.evaluate(() => { const c = document.getElementById("site"); return localStorage.getItem("igor-eclairage") === "dawn" && c.lightPreset() === "dawn" && c.mbPreset === "dawn"; }), "thème Mapbox : « Aube » est appliqué à la carte et gardé");
await sc.evaluate(() => { localStorage.removeItem("igor-theme"); localStorage.removeItem("igor-eclairage"); });

// « Essayer la voix » sur le site. La voix d'Igor passe par le site (tts_get_url → /site/api/igor/tts) ;
// refusée ou absente, la voix du navigateur ; si rien ne parle, l'écran dit pourquoi.
// (Le son lui-même n'est pas écouté au banc : Chromium sans écran n'a ni voix ni sortie audio.)
const voix = await sc.evaluate(async () => {
  const c = document.getElementById("site"), r = c.shadowRoot, asked = [];
  const toastNow = () => { const t = r.getElementById("toast"); return t && !t.hidden ? t.textContent : ""; };
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const hass0 = c._hass;
  // 1. Le serveur d'Igor donne le son : il est joué (un <audio> sur le son gardé par la page).
  c.ttsBroken = 0; c.ttsCache = {}; c.voiceMode = "all";
  c._hass = Object.assign({}, hass0, { callApi: async (m, p, b) => { if (p === "tts_get_url") { asked.push(b.message); return { url: URL.createObjectURL(new Blob([new Uint8Array(64)], { type: "audio/mpeg" })) }; } return hass0.callApi(m, p, b); } });
  const engine = c.ttsEntity();
  r.getElementById("voice").click(); r.getElementById("voice").click(); r.getElementById("voice").click();   // alertes → muet → tout
  const label = toastNow();
  const button = [...r.querySelectorAll("#toast button")].map((b) => b.textContent).join(",");
  await wait(300);
  const played = !!(c.audio && /^blob:/.test(c.audio.src));
  await wait(1200);   // (le faux son du banc ne se joue pas : la carte l'a dit, on repart d'un écran net)
  // 2. Ni la voix d'Igor (rôle sans parole) ni celle du navigateur : la raison à l'écran.
  c.ttsBroken = 0; c.ttsCache = {}; c.audio = null;
  c._hass = Object.assign({}, hass0, { callApi: async (m, p, b) => { if (p === "tts_get_url") throw Object.assign(new Error("votre rôle ne permet pas de parler avec Igor"), { error: "votre rôle ne permet pas de parler avec Igor", status_code: 403 }); return hass0.callApi(m, p, b); } });
  const synth = window.speechSynthesis; let spoke = 0;
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { cancel() {}, speaking: false, speak(u) { spoke++; setTimeout(() => u.onerror && u.onerror({ error: "synthesis-unavailable" }), 50); } } });
  r.getElementById("toast").hidden = true;
  c.say("Voici la voix du guidage d'Igor.", "alert", false, true);
  await wait(400);
  const why = toastNow();
  // 3. Pas de synthèse vocale du tout dans ce navigateur.
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: undefined });
  c.say("Essai", "alert", false, true); await wait(300);
  const none = toastNow();
  // 4. Sans « Essayer » (le guidage) : jamais de message.
  r.getElementById("toast").hidden = true;
  c.say("Tournez à droite", "nav"); await wait(300);
  const quiet = toastNow();
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth });
  c._hass = hass0; c.ttsBroken = 0;
  return { engine, asked, label, button, played, spoke, why, none, quiet };
});
check(voix.engine === "site" && voix.button === "Essayer la voix" && voix.asked.length >= 1 && voix.played, "la voix sur le site : la voix d'Igor est demandée au site et jouée, le bouton « Essayer la voix » est là", JSON.stringify({ engine: voix.engine, asked: voix.asked, label: voix.label, button: voix.button, played: voix.played }));
check(voix.spoke === 1 && /^Pas de voix · voix d'Igor : votre rôle ne permet pas de parler avec Igor ; la voix du navigateur a échoué \(synthesis-unavailable\)$/.test(voix.why), "« Essayer la voix » : la voix d'Igor refusée, celle du navigateur est essayée ; si elle échoue aussi, l'écran dit pourquoi", voix.why);
check(/^Pas de voix · .*ce navigateur n'a pas de synthèse vocale$/.test(voix.none) && voix.quiet === "", "sans synthèse vocale dans le navigateur : dit à l'essai, jamais pendant le guidage", JSON.stringify({ essai: voix.none, guidage: voix.quiet }));
// Le « hass » du site : tts_get_url demande le son à /site/api/igor/tts et le garde ; un refus donne sa raison.
const sh = await browser.newPage();
const shErrors = [];
sh.on("pageerror", (e) => shErrors.push(String(e && e.message || e)));
const ttsAsked = [];
await sh.route("**/site/api/igor/tts", (route) => {
  const body = JSON.parse(route.request().postData() || "{}");
  ttsAsked.push({ text: body.text, site: route.request().headers()["x-igor-site"] });
  return body.text === "refus" ? route.fulfill({ status: 403, json: { error: "not allowed" } }) : body.text === "sans" ? route.fulfill({ status: 400, json: { error: "bad request" } }) : route.fulfill({ status: 200, contentType: "audio/mpeg", body: Buffer.alloc(64) });
});
const lieuAsked = [];
await sh.route("**/site/api/igor/lieu", (route) => {
  const body = JSON.parse(route.request().postData() || "{}");
  lieuAsked.push({ body, site: route.request().headers()["x-igor-site"] });
  return body.id === "ancien" ? route.fulfill({ status: 404, body: "" }) : route.fulfill({ status: 200, json: { ok: true, text: "Il ferme bientôt." } });
});
await sh.goto(origin + "/");
await sh.addScriptTag({ url: "/site/site-hass.js" });
const shOut = await sh.evaluate(async () => {
  const h = window.IgorSite.hass(), out = {};
  const ok = await h.callApi("POST", "tts_get_url", { engine_id: "site", message: "Bonjour", language: "fr" });
  out.url = /^blob:/.test(ok.url); out.size = (await (await fetch(ok.url)).blob()).size;
  for (const t of ["refus", "sans"]) { try { await h.callApi("POST", "tts_get_url", { message: t }); out[t] = "pas d'erreur"; } catch (e) { out[t] = e.error || e.message; } }
  out.base = h.nivesBase;
  out.lieu = await h.callApi("POST", "nives/lieu", { v: 1, id: "n1", nom: "Lieu", lat: 48, lon: 2 });
  try { await h.callApi("POST", "nives/lieu", { v: 1, id: "ancien", nom: "Lieu", lat: 48, lon: 2 }); out.ancien = "pas d'erreur"; } catch (e) { out.ancien = e.status_code; }
  return out;
});
check(shOut.url && shOut.size === 64 && ttsAsked[0] && ttsAsked[0].text === "Bonjour" && ttsAsked[0].site === "1", "site-hass.js : tts_get_url demande le son à la voix d'Igor du site (/site/api/igor/tts) et le rend à la carte", JSON.stringify({ ...shOut, asked: ttsAsked[0] }));
check(/rôle/.test(shOut.refus) && /pas réglée/.test(shOut.sans), "site-hass.js : un refus ou une voix non réglée donne sa raison", JSON.stringify({ refus: shOut.refus, sans: shOut.sans }));
check(shOut.lieu && shOut.lieu.ok === true && shOut.lieu.text === "Il ferme bientôt." && lieuAsked[0] && lieuAsked[0].site === "1" && lieuAsked[0].body.v === 1 && lieuAsked[0].body.nom === "Lieu" && shOut.ancien === 404,
  "site-hass.js : le lieu touché va à /site/api/igor/lieu tel quel ; un site sans cette route rend 404 à la carte", JSON.stringify({ lieu: shOut.lieu, ancien: shOut.ancien, asked: lieuAsked[0] }));
check(shErrors.length === 0, "site-hass.js : aucune erreur", shErrors.join(" | "));
await sh.close();

// Un itinéraire sans clé de trafic (ni TomTom ni HERE) : la carte demande quand
// même au serveur d'Igor (nives.route), qui répond avec Mapbox ; « enabled: false »
// (aucune clé) : OSRM, et le serveur n'est plus redemandé pendant dix minutes.
const noKey = await sc.evaluate(async () => {
  const c = document.getElementById("site"), asked = [];
  const line = [[2.3488, 48.8534], [2.35, 48.855], [2.352, 48.857]];
  let answer = { enabled: true, ok: true, source: "mapbox", route: { coords: line, steps: [{ at: 0, loc: line[0], maneuver: "DEPART", text: "Partez", road: "Rue A", refs: [] }], distance: 500, duration: 120, delay: 0, jams: [], limits: [], lanes: [], tolls: [], tunnels: [], ferries: [], motorways: [], lez: [], source: "mapbox" } };
  c._hass = Object.assign({}, c._hass, { callWS: async (m) => { asked.push(m.service); if (m.service === "traffic") return { response: { enabled: false, incidents: [] } }; if (m.service === "route") return { response: answer }; throw new Error("banc"); } });
  c.traffic = { enabled: false }; c.routeKeyless = 0;
  c.dest = { lat: 48.857, lon: 2.352, name: "Banc" };
  await c.routeTo();
  const one = { asked: asked.slice(), source: c.route && c.route.source, n: c.route && c.route.coords.length };
  answer = { enabled: false };
  c.route = null; asked.length = 0;
  await c.routeTo();
  const two = { asked: asked.slice(), keyless: !!c.routeKeyless, source: c.route && c.route.source };
  asked.length = 0;
  await c.routeTo();
  const three = { asked: asked.slice() };
  c.dest = null; c.route = null; c.routeKeyless = 0;
  return { one, two, three };
});
check(noKey.one.asked.indexOf("route") >= 0 && noKey.one.source === "tomtom" && noKey.one.n === 3, "sans clé de trafic, l'itinéraire est demandé au serveur d'Igor (repli Mapbox) et tracé", JSON.stringify(noKey.one));
check(noKey.two.keyless && noKey.three.asked.indexOf("route") < 0, "aucune clé d'itinéraire du tout : OSRM, et le serveur n'est plus redemandé tout de suite", JSON.stringify({ two: noKey.two, three: noKey.three }));
await sc.close();

// Igor Explorer, écran par écran (croquis 59) : la barre du bas, Lieux, Calques,
// Chercher, la fiche, la gare, Mes trajets, le mode trajet, le guidage et
// l'autoradio, sur le site simulé (et une fois comme dans Home Assistant).
// Les icônes (@mdi/js) sont dessinées si le paquet est là (cards/ ou le serveur).
let mdi = null;
for (const from of [join(here, "..", "package.json"), join(here, "..", "..", "server", "src", "home-mind-server", "package.json")]) {
  try { mdi = createRequire(from)("@mdi/js"); break; } catch (e) { /* sans icônes */ }
}
const { ecransExplorer } = await import("./banc-explorer.mjs");
await ecransExplorer(browser, origin, { check, out: OUT, mapboxDist, mdi });
console.log("Captures d'Explorer : " + join(OUT, "explorer-*.png") + (mdi ? "" : " (sans icônes : @mdi/js absent)"));

await browser.close();
server.close();
if (failures.length) { console.error("\n" + failures.length + " vérification(s) ratée(s)."); process.exit(1); }
console.log("\nTout est bon.");
