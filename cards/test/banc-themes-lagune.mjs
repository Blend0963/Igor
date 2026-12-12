#!/usr/bin/env node
// Banc des thèmes Lagune et Ardoise dans Igor Explorer (igor-gps-card), sur le site
// d'Igor simulé : le fichier livré, le vrai moteur mapbox-gl (Chromium, Playwright),
// le style tel qu'igor-geo le rend (geo/igor_geo/themes_mapbox.py), servi à l'adresse
// de la porte du site (/site/geo/styles/…), avec ses glyphes.
//
//   node cards/test/banc-themes-lagune.mjs [fichier.js]   (par défaut : le fichier livré)
//
// Ce qu'il vérifie :
//   1. chaque style (Lagune et Ardoise, jour et nuit, Oswald et Barlow) passe la
//      validation de mapbox-gl (style-spec) ;
//   2. la carte se charge sans erreur, dans les quatre variantes et les deux polices,
//      le style demandé par la porte du site (thème, variante, police, origine) ;
//   3. une route d'essai est dessinée de la couleur du thème (un pixel lu sur l'image)
//      et une épingle d'Igor se dessine sur ce style (sans planche d'icônes) ;
//   4. la bascule Lagune → Igor → Mapbox → Ardoise se fait sans erreur ;
//   5. le repli : un style qui ne se charge pas ramène la carte au thème Igor, pour
//      cette fois (le choix gardé ne change pas), et l'écran dit pourquoi ;
//   6. le panneau des calques : les deux vignettes, l'éclairage (Auto, Jour, Nuit) et
//      la « Police de la carte » (Oswald, Barlow Condensed), à 1024×600 (autoradio).
//
// Captures dans cards/test/out/themes-lagune/ (non versionné), densité 1.
// Ce qu'il ne vérifie pas : les vraies tuiles Mapbox (pas de jeton ici). Les tuiles
// de mapbox.mapbox-streets-v8 sont les tuiles d'essai (cards/test/fixtures/streets-v8,
// Annecy, données OpenStreetMap) ; elles n'ont pas de « poi_label » : l'épingle est posée
// par le banc et dessinée par la carte. Aucune requête ne sort.
import { createServer } from "node:http";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const RACINE = join(here, "..", "..");
const FRONTEND = join(RACINE, "nives", "rootfs", "opt", "nives", "frontend");
const target = resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) || join(FRONTEND, "igor-wall.js"));
const TUILES = join(here, "fixtures", "streets-v8");
const GLYPHES = join(RACINE, "geo", "igor_geo", "glyphes");
const OUT = join(here, "out", "themes-lagune");

let chromium, mapboxDist, spec;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent"); process.exit(2); }
try { mapboxDist = dirname(require.resolve("mapbox-gl/dist/mapbox-gl.js")); spec = require("mapbox-gl/dist/style-spec/index.cjs"); } catch (e) { console.error("mapbox-gl est absent : lancez `npm install` dans cards/"); process.exit(2); }
let maplibreDist = null;
try { maplibreDist = dirname(require.resolve("maplibre-gl/dist/maplibre-gl.js")); } catch (e) { /* sa feuille de style manquera */ }
if (!existsSync(TUILES)) { console.error("tuiles d'essai absentes : " + TUILES); process.exit(2); }

const failures = [];
const check = (ok, label, detail) => { console.log((ok ? "  ok   " : "  RATÉ ") + label + (detail ? " — " + detail : "")); if (!ok) failures.push(label); };

// Les styles, tels qu'igor-geo les rend ; `base` est posé à la demande (l'origine).
const PY = `
import json, sys
sys.path.insert(0, ${JSON.stringify(join(RACINE, "geo"))})
from igor_geo.themes_mapbox import style, POLICES, PALETTES
out = {"polices": POLICES, "styles": {}}
for th in PALETTES:
    for v in PALETTES[th]:
        for p in POLICES:
            for b in (0, 1):
                out["styles"][f"{th}-{v}-{p}-{b}"] = style(th, v, p, bool(b), "@BASE@")
print(json.dumps(out))`;
const { polices: POLICES, styles: STYLES } = JSON.parse(execFileSync("python3", ["-c", PY], { maxBuffer: 64e6 }).toString());

// 1. La validation de mapbox-gl.
for (const k of Object.keys(STYLES).filter((k) => k.endsWith("-1"))) {
  const s = JSON.parse(JSON.stringify(STYLES[k]).replaceAll("@BASE@", "https://igor.exemple/geo/styles"));
  const errs = spec.validate(s);
  check(errs.length === 0, "le style " + k.slice(0, -2) + " passe la validation de mapbox-gl", errs.slice(0, 3).map((e) => e.message).join(" | "));
}

// Remplacement des piles, comme la route des polices d'igor-geo (styles_mapbox.remplacement).
function remplacement(police, pile) {
  const noms = pile.split(",").map((s) => s.trim());
  for (const n of noms) if (existsSync(join(GLYPHES, n))) return n;
  const P = POLICES[police] || POLICES.oswald, n = noms[0] || "";
  return /Bold/.test(n) ? P.loin : /Italic/.test(n) ? P.eau : /Medium/.test(n) ? P.quartier : P.rue;
}

const introuvables = []; // ce que la porte simulée ne sert pas
const refuses = [];    // les requêtes refusées (aucune ne doit sortir)
const demandes = [];   // les styles demandés à la porte du site
let illisible = "";     // un thème dont le style répond 200 avec un corps illisible
let panne = "";        // un thème dont le style répond 503 (essai du repli)
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://banc");
  const p = decodeURIComponent(url.pathname);
  let m, file = null;
  const envoie = (type, corps) => { res.writeHead(200, { "content-type": type }); res.end(corps); };
  if (p === "/") return envoie("text/html", "<!doctype html><meta charset=utf-8><title>banc</title><body style='margin:0;background:#0d1014'>");
  if ((m = /^\/site\/geo\/styles\/(\w+)\.json$/.exec(p))) {
    const q = url.searchParams, t = q.get("t"), pol = q.get("p"), b3 = q.get("b3"), o = q.get("o") || "";
    demandes.push({ theme: m[1], t, p: pol, b3, o });
    if (panne && m[1] === panne) { res.writeHead(503); res.end(); return; }
    if (illisible && m[1] === illisible) { res.writeHead(200, { "Content-Type": "application/json" }); res.end("<html>page d'un proxy"); return; }
    const k = `${m[1]}-${t}-${pol}-${b3 === "0" ? 0 : 1}`;
    if (!STYLES[k] || !/^https?:\/\/[\w.:-]+$/.test(o)) { res.writeHead(404); res.end("thème inconnu"); return; }
    return envoie("application/json", JSON.stringify(STYLES[k]).replaceAll("@BASE@", o + "/site/geo/styles"));
  }
  if ((m = /^\/site\/geo\/styles\/fonts\/(\w+)\/([^/]+)\/(\d+-\d+)\.pbf$/.exec(p))) {
    const f = join(GLYPHES, remplacement(m[1], m[2]), m[3] + ".pbf");
    return envoie("application/x-protobuf", existsSync(f) ? readFileSync(f) : Buffer.alloc(0));
  }
  if (p === "/igor-wall.js") file = target;
  // MapLibre, comme l'image le met dans frontend/vendor/ (sa feuille de style est liée d'avance).
  else if (maplibreDist && /^\/nives_static\/vendor\/maplibre-gl\.(js|css)$/.test(p)) file = join(maplibreDist, p.slice("/nives_static/vendor/".length));
  else if (p.startsWith("/nives_static/")) { file = normalize(join(FRONTEND, p.slice("/nives_static/".length))); if (!file.startsWith(FRONTEND)) file = null; }
  if (!file || !existsSync(file)) { introuvables.push(p); res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[file.slice(file.lastIndexOf("."))] || "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1024, height: 600 }, deviceScaleFactor: 1 });
const errors = [], warns = [];
page.on("pageerror", (e) => errors.push(String(e && e.message || e)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
  else if (msg.type() === "warning" && /igor-gps-card/.test(msg.text())) warns.push(msg.text());
});
// Le style vide du banc tient lieu de Mapbox Standard (thèmes Igor et Mapbox) ;
// mapbox.mapbox-streets-v8 : les tuiles d'essai. Tout le reste est refusé.
const STD = { version: 8, name: "banc", glyphs: "mapbox://fonts/mapbox/{fontstack}/{range}.pbf", sources: {}, layers: [{ id: "fond", type: "background", paint: { "background-color": "#1b2a4a" } }] };
await page.route("**/*", (route) => {
  const u = new URL(route.request().url());
  if (u.origin === origin) return route.continue();
  let m = /^\/mapbox-gl-js\/v[\d.]+\/(mapbox-gl\.(?:js|css))$/.exec(u.pathname);
  if (u.hostname === "api.mapbox.com" && m) return route.fulfill({ path: join(mapboxDist, m[1]) });
  if (u.hostname === "api.mapbox.com" && u.pathname.startsWith("/styles/")) return route.fulfill({ json: STD });
  if (u.hostname === "api.mapbox.com" && u.pathname === "/v4/mapbox.mapbox-streets-v8.json")
    return route.fulfill({ json: { tilejson: "2.2.0", tiles: ["https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/{z}/{x}/{y}.vector.pbf"], minzoom: 0, maxzoom: 15 } });
  if (u.hostname === "api.mapbox.com" && (m = /^\/v4\/mapbox\.mapbox-streets-v8\/(\d+)\/(\d+)\/(\d+)\.vector\.pbf$/.exec(u.pathname))) {
    const f = join(TUILES, m[1], m[2], m[3] + ".mvt");
    return route.fulfill({ status: 200, contentType: "application/x-protobuf", body: existsSync(f) ? readFileSync(f) : Buffer.alloc(0) });
  }
  if (u.hostname.endsWith("mapbox.com")) return route.fulfill({ status: 204, body: "" });
  // Ce que la carte demande d'elle-même autour (lieux d'OpenStreetMap, feuille de style de MapLibre) : vide.
  if (/^overpass/.test(u.hostname)) return route.fulfill({ json: { elements: [] } });
  if (u.hostname === "unpkg.com" && u.pathname.endsWith(".css")) return route.fulfill({ status: 200, contentType: "text/css", body: "" });
  if (u.hostname === "tiles.openfreemap.org" && u.pathname === "/planet") return route.fulfill({ json: { tilejson: "2.2.0", tiles: ["https://tiles.openfreemap.org/planet/banc/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14 } });
  if (u.hostname === "tiles.openfreemap.org") return route.fulfill({ status: 204, body: "" });
  refuses.push(u.origin + u.pathname);
  return route.abort();
});
await page.goto(origin + "/");
// Le choix gardé dans le navigateur, avant que la carte ne démarre.
await page.evaluate(() => { localStorage.setItem("igor-theme", "lagune"); localStorage.setItem("igor-eclairage", "day"); localStorage.setItem("igor-police-carte", "oswald"); });
await page.addScriptTag({ url: "/igor-wall.js" });
check(errors.length === 0, "le fichier se charge sans erreur", errors.join(" | "));

// Igor Explorer sur le site (hass.nivesBase), au bord du lac d'Annecy.
const CENTRE = [6.1290, 45.8995];
await page.evaluate((c) => {
  const card = document.createElement("igor-gps-card");
  card.id = "site";
  card.style.cssText = "display:block;width:100vw;height:100vh";
  card.setConfig({ entity: "device_tracker.banc", controls: "dock", edge_to_edge: true, zoom: 15.3, pitch: 0 });
  document.body.appendChild(card);
  const now = new Date().toISOString();
  window.__toasts = [];
  const t0 = card.toast.bind(card);
  card.toast = (text, ms, undo) => { window.__toasts.push(String(text)); return t0(text, ms, undo); };
  card.hass = {
    states: { "device_tracker.banc": { entity_id: "device_tracker.banc", state: "not_home", attributes: { latitude: c[1], longitude: c[0], gps_accuracy: 8 }, last_updated: now, last_changed: now } },
    user: { id: "banc", name: "Banc" }, language: "fr", locale: { language: "fr" }, config: { unit_system: { length: "km" } },
    nivesBase: "/site/geo/",
    callApi: async (method, path) => { if (path === "nives/mapbox") return { ok: true, token: "pk.banc", style: "mapbox://styles/mapbox/standard" }; throw new Error("banc : pas de service"); },
    callWS: async () => { throw new Error("banc : pas de service"); },
    callService: async () => ({}),
    connection: { subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {}, sendMessagePromise: async () => { throw new Error("banc"); } }
  };
  // La carte prête : chargée, son style aussi, et au repos (« idle ») après le dernier redémarrage.
  window.__pret = async (avant) => {
    const until = Date.now() + 30000;
    while (Date.now() < until) {
      const m = card.map;
      if (m && m !== avant && card.mapboxCfg && m.loaded && m.loaded() && m.isStyleLoaded()) {
        await Promise.race([new Promise((r) => m.once("idle", r)), new Promise((r) => setTimeout(r, 4000))]);
        await new Promise((r) => setTimeout(r, 300));
        if (card.map === m) return true;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  };
}, CENTRE);

const site = () => page.evaluate(() => {
  const c = document.getElementById("site"), m = c.map, s = m && m.getStyle && m.getStyle();
  return { name: (s && s.name) || "", theme: c.themeGet && c.themeGet(), stored: localStorage.getItem("igor-theme"), meta: (s && s.metadata) || {}, glyphs: (s && s.glyphs) || "",
    police: c.policeGet ? c.policeGet() : null, preset: c.lightPreset(), layers: ((s && s.layers) || []).length };
});
const attends = (avant) => page.evaluate((a) => window.__pret(a ? document.getElementById("site").map : null), !!avant);

// Une route d'essai, lue sur l'image : un point au milieu d'une route « majeure »
// visible, le pixel de la capture à cet endroit comparé à la couleur du thème.
async function routeVue() {
  const pts = await page.evaluate(() => {
    const c = document.getElementById("site"), m = c.map, box = c.$("map").getBoundingClientRect();
    const col = m.getPaintProperty("igor-majeures", "line-color");
    const out = [];
    for (const f of m.queryRenderedFeatures({ layers: ["igor-majeures"] })) {
      const g = f.geometry, lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
      for (const l of lines) for (let i = 1; i < l.length; i++) {
        const a = m.project(l[i - 1]), b = m.project(l[i]), x = (a.x + b.x) / 2 + box.left, y = (a.y + b.y) / 2 + box.top;
        if (Math.hypot(a.x - b.x, a.y - b.y) > 24 && x > 40 && y > 80 && x < box.width - 140 && y < box.height - 120) out.push([x, y]);
      }
      if (out.length > 40) break;
    }
    return { col: typeof col === "string" ? col : JSON.stringify(col), pts: out.slice(0, 40) };
  });
  if (!pts.pts.length) return { ok: false, detail: "aucune route majeure à l'écran" };
  const png = (await page.screenshot()).toString("base64");
  const r = await page.evaluate(async ({ png, pts, col }) => {
    const img = new Image(); img.src = "data:image/png;base64," + png; await img.decode();
    const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext("2d"); g.drawImage(img, 0, 0);
    const want = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16));
    let best = 1e9, at = null, got = null;
    for (const [x, y] of pts) {
      const d = g.getImageData(Math.round(x), Math.round(y), 1, 1).data, e = Math.hypot(d[0] - want[0], d[1] - want[1], d[2] - want[2]);
      if (e < best) { best = e; at = [Math.round(x), Math.round(y)]; got = [d[0], d[1], d[2]]; }
    }
    return { best, at, got, want };
  }, { png, pts: pts.pts, col: pts.col });
  return { ok: r.best < 12, detail: pts.col + " attendu, rgb(" + r.got + ") lu en " + r.at + " (écart " + Math.round(r.best) + ")" };
}

// Une épingle d'Igor (famille « manger ») posée au centre : la carte la dessine
// (styleimagemissing), sans planche d'icônes dans le style.
async function epingleVue() {
  return page.evaluate(async (c) => {
    const card = document.getElementById("site"), m = card.map, id = "igl|manger|silverware-fork-knife";
    if (!m.getSource("banc-epingle")) {
      m.addSource("banc-epingle", { type: "geojson", data: { type: "Feature", geometry: { type: "Point", coordinates: c }, properties: {} } });
      m.addLayer({ id: "banc-epingle", type: "symbol", source: "banc-epingle", layout: { "icon-image": id, "icon-anchor": "bottom", "icon-allow-overlap": true } });
    }
    await Promise.race([new Promise((r) => m.once("idle", r)), new Promise((r) => setTimeout(r, 4000))]);
    const p = m.project(c), f = m.queryRenderedFeatures([[p.x - 4, p.y - 30], [p.x + 4, p.y - 2]], { layers: ["banc-epingle"] });
    const real = !!m.getLayer("igor-mbx-poi") && m.getLayoutProperty("igor-mbx-poi", "visibility") !== "none";
    return { image: m.hasImage(id), drawn: f.length > 0, mbx: real };
  }, CENTRE);
}

// 2 et 3. Les quatre variantes, les deux polices.
const before = errors.length;
const parti = await attends(false);
let s = await site();
check(s.theme === "lagune", "le thème gardé « lagune » est reconnu (sinon : thème inconnu)", JSON.stringify({ theme: s.theme }));
check(parti && s.meta["igor:theme"] === "lagune" && s.meta["igor:variante"] === "jour", "Lagune jour : la carte charge le style d'igor-geo", JSON.stringify(s.meta));
const d0 = demandes[demandes.length - 1] || {};
check(d0.t === "jour" && d0.p === "oswald" && d0.b3 === "1" && d0.o === origin && s.glyphs === origin + "/site/geo/styles/fonts/oswald/{fontstack}/{range}.pbf",
  "le style est demandé à la porte du site (variante, police, relief, origine) et ses glyphes y restent", JSON.stringify(d0) + " · " + s.glyphs);

const VARIANTES = [["lagune", "day", "jour"], ["lagune", "night", "nuit"], ["ardoise", "day", "jour"], ["ardoise", "night", "nuit"]];
for (const [th, light, v] of VARIANTES) for (const pol of ["oswald", "barlow"]) {
  const e0 = errors.length, w0 = warns.length;
  // Le thème, puis l'éclairage, puis la police, par les mêmes fonctions que le panneau.
  const avant = await page.evaluate(({ th, light, pol }) => {
    const c = document.getElementById("site"), was = c.map;
    if (c.themeGet() !== th) c.themeSet(th);
    if (c.lightGet() !== light) c.lightSet(light);
    if (c.policeGet() !== pol) c.policeSet(pol);
    return c.map !== was || (c.map && c.map.getStyle().metadata["igor:variante"] !== (light === "day" ? "jour" : "nuit")) || (c.map && c.map.getStyle().glyphs.indexOf("/" + pol + "/") < 0);
  }, { th, light, pol });
  // Le style voulu chargé (un changement d'éclairage recharge le style sans refaire la carte).
  if (avant) await page.evaluate(async ({ th, v, pol }) => {
    const c = document.getElementById("site"), until = Date.now() + 30000;
    while (Date.now() < until) {
      const m = c.map, st = m && m.isStyleLoaded() && m.getStyle(), md = (st && st.metadata) || {};
      if (md["igor:theme"] === th && md["igor:variante"] === v && st.glyphs.indexOf("/fonts/" + pol + "/") > 0) break;
      await new Promise((r) => setTimeout(r, 200));
    }
  }, { th, v, pol });
  await attends(false);
  s = await site();
  const nom = `${th}-${v}-${pol}`;
  check(s.meta["igor:theme"] === th && s.meta["igor:variante"] === v && s.glyphs.indexOf("/fonts/" + pol + "/") > 0 && s.police === pol,
    nom + " : le style du thème, de la variante et de la police", JSON.stringify({ meta: s.meta, police: s.police, preset: s.preset }));
  const r = await routeVue();
  check(r.ok, nom + " : la route d'essai est dessinée de la couleur du thème", r.detail);
  const pin = await epingleVue();
  check(pin.image && pin.drawn && pin.mbx, nom + " : une épingle d'Igor se dessine, le calque des lieux de Mapbox est en place", JSON.stringify(pin));
  check(errors.length === e0 && warns.length === w0, nom + " : aucune erreur", errors.slice(e0).concat(warns.slice(w0)).slice(0, 3).join(" | "));
  await page.screenshot({ path: join(OUT, nom + ".png") });
}

// 4. La bascule Lagune → Igor → Mapbox → Ardoise.
const e1 = errors.length, w1 = warns.length;
const tour = [];
for (const th of ["lagune", "igor", "mapbox", "ardoise"]) {
  await page.evaluate((th) => { const c = document.getElementById("site"); if (c.themeGet() !== th) c.themeSet(th); }, th);
  const ok = await attends(false);
  s = await site();
  tour.push(th + ":" + (ok ? (s.meta["igor:theme"] || (s.name === "banc" ? "standard" : "?")) : "pas chargé"));
}
check(tour.join(",") === "lagune:lagune,igor:standard,mapbox:standard,ardoise:ardoise", "la bascule Lagune → Igor → Mapbox → Ardoise", tour.join(", "));
check(errors.length === e1 && warns.length === w1, "aucune erreur pendant la bascule", errors.slice(e1).concat(warns.slice(w1)).slice(0, 3).join(" | "));
const igorPal = await page.evaluate(() => { const c = document.getElementById("site"); localStorage.setItem("igor-theme", "igor"); const r = { preset: c.lightPreset(), land: c.mbPalette().colorLand, lights: c.lightChoices().length }; localStorage.setItem("igor-theme", "mapbox"); r.mbx = c.lightChoices().map((x) => x[0]).join(","); localStorage.setItem("igor-theme", "ardoise"); r.ard = c.lightChoices().map((x) => x[0]).join(","); r.ardPal = Object.keys(c.mbPalette()).length; return r; });
check(igorPal.preset === "night" && igorPal.land === "#181715" && igorPal.lights === 0 && igorPal.mbx === "auto,dawn,day,dusk,night" && igorPal.ard === "auto,day,night" && igorPal.ardPal === 0,
  "les thèmes Igor et Mapbox gardent leur palette et leurs éclairages ; Ardoise : Auto, Jour, Nuit", JSON.stringify(igorPal));
const aubes = await page.evaluate(() => { const c = document.getElementById("site"), r = {}; ["dawn", "dusk"].forEach((l) => { localStorage.setItem("igor-eclairage", l); r[l] = c.lightPreset(); }); localStorage.setItem("igor-eclairage", "night"); return r; });
check(aubes.dawn === "day" && aubes.dusk === "night", "Lagune et Ardoise : l'aube se lit en jour, le crépuscule en nuit", JSON.stringify(aubes));

// 5. Le repli : le style de Lagune ne répond pas.
panne = "lagune";
const e2 = errors.length;
await page.evaluate(() => { window.__toasts = []; document.getElementById("site").themeSet("lagune"); });
await attends(false);
await page.waitForTimeout(800);
const repli = await page.evaluate(() => { const c = document.getElementById("site"), s = c.map.getStyle(); return { theme: c.themeGet(), stored: localStorage.getItem("igor-theme"), meta: s.metadata || {}, layers: (s.layers || []).length, toasts: window.__toasts.slice() }; });
check(repli.theme === "igor" && repli.stored === "lagune" && !repli.meta["igor:theme"] && repli.toasts.some((t) => /Lagune/.test(t) && /Igor/.test(t) && /réponse 503/.test(t)),
  "le style de Lagune ne se charge pas : la carte repart en thème Igor pour cette fois, le choix gardé ne change pas, l'écran dit pourquoi", JSON.stringify(repli));
let errRepli = errors.slice(e2);
check(errRepli.every((x) => /503|Failed to load resource/.test(x)), "le repli ne laisse que l'erreur du style refusé", errRepli.join(" | "));
await page.screenshot({ path: join(OUT, "repli-igor.png") });
panne = "";
// Le même repli quand le style répond 200 mais illisible (page d'un proxy, JSON tronqué).
illisible = "lagune";
const e2b = errors.length;
await page.evaluate(() => { window.__toasts = []; const c = document.getElementById("site"); c.themeSet("ardoise"); c.themeSet("lagune"); });
await attends(false);
await page.waitForTimeout(800);
const repli2 = await page.evaluate(() => { const c = document.getElementById("site"); let meta = { "igor:theme": "style jamais chargé" }; try { meta = c.map.getStyle().metadata || {}; } catch (e) { /* pas de repli : le style n'est jamais chargé */ } return { theme: c.themeGet(), stored: localStorage.getItem("igor-theme"), meta, toasts: window.__toasts.slice() }; });
check(repli2.theme === "igor" && repli2.stored === "lagune" && !repli2.meta["igor:theme"] && repli2.toasts.some((t) => /Lagune/.test(t) && /Igor/.test(t) && /style illisible/.test(t)),
  "le style de Lagune répond 200 mais illisible : le repli vers Igor se déclenche aussi, avec sa note", JSON.stringify(repli2));
errRepli = errRepli.concat(errors.slice(e2b));
illisible = "";
// Une erreur sans adresse après `style.load` (un calque d'Igor refusé par calquesApply) :
// le style est chargé, la garde est levée, la carte reste en Lagune.
await page.evaluate(() => {
  window.__toasts = [];
  const c = document.getElementById("site"), orig = c.calquesApply;
  c.calquesApply = function () {
    if (this.mbThemeStyle && this.themeGet() === "lagune" && !window.__calqueRefuse) {
      window.__calqueRefuse = true;
      this.map.fire("error", { error: new Error("calque refusé (essai du banc)") });
    }
    return orig.apply(this, arguments);
  };
  c.themeSet("ardoise"); c.themeSet("lagune");
});
await attends(false);
await page.waitForTimeout(800);
const apres = await page.evaluate(() => { const c = document.getElementById("site"); delete c.calquesApply; return { fired: !!window.__calqueRefuse, theme: c.themeGet(), down: c.mbThemeDown || "", meta: (c.map.getStyle().metadata || {})["igor:theme"] || "", toasts: window.__toasts.slice() }; });
check(apres.fired && apres.theme === "lagune" && !apres.down && apres.meta === "lagune" && !apres.toasts.some((t) => /indisponible/.test(t)),
  "une erreur sans adresse après style.load (calque d'Igor refusé) ne fait pas repartir la carte en thème Igor", JSON.stringify(apres));

// 6. Le panneau des calques, Ardoise nuit, à 1024×600.
const e3 = errors.length;
await page.evaluate(() => { document.getElementById("site").themeSet("ardoise"); });
await attends(false);
const panneau = async () => {
  await page.evaluate(() => { const c = document.getElementById("site"); const old = c.shadowRoot.getElementById("ptypes"); if (old) old.remove(); c.placesSheet(); });
  await page.waitForTimeout(400);
  await page.evaluate(() => { const r = document.getElementById("site").shadowRoot, f = r.querySelector("#ptypes .pt-f"); if (f) f.scrollIntoView({ block: "start" }); });
  return page.evaluate(() => {
    const r = document.getElementById("site").shadowRoot, f = r.querySelector("#ptypes .pt-f");
    const on = (sel) => [...f.querySelectorAll(sel)].map((b) => b.textContent + (b.className === "on" ? "*" : ""));
    return { secs: [...f.querySelectorAll(".lp-sec")].map((e) => e.textContent), themes: on(".lp-themes button"), pills: on(".lp-pills[data-k=lumiere] button"), polices: on(".lp-pills[data-k=police] button") };
  });
};
const p1 = await panneau();
check(p1.themes.join("|") === "Igor · noir|Mapbox · ses couleurs|Lagune · jour et nuit|Ardoise · aux couleurs d'Igor*", "le panneau propose les quatre thèmes, Ardoise choisi", p1.themes.join(", "));
check(p1.pills.join("|") === "Auto|Jour|Nuit*" && p1.secs.indexOf("Police de la carte") > p1.secs.indexOf("Éclairage") && p1.polices.join("|") === "Oswald|Barlow Condensed*",
  "Ardoise : l'éclairage (Auto, Jour, Nuit) et la « Police de la carte » (Oswald, Barlow Condensed)", JSON.stringify(p1));
await page.screenshot({ path: join(OUT, "panneau-ardoise-1024x600.png") });
// Un toucher sur « Oswald » recharge le style dans cette police.
await page.evaluate(() => { const r = document.getElementById("site").shadowRoot; [...r.querySelectorAll("#ptypes .lp-pills[data-k=police] button")].find((b) => b.textContent === "Oswald").click(); });
await attends(false);
s = await site();
check(s.police === "oswald" && s.glyphs.indexOf("/fonts/oswald/") > 0, "un toucher sur « Oswald » : la police gardée, le style rechargé", s.police + " · " + s.glyphs);
// Le crépuscule gardé (thème Mapbox) : « Nuit » s'affiche choisi, mais un toucher sur « Jour » ou « Nuit » doit enregistrer le choix.
await page.evaluate(() => { localStorage.setItem("igor-eclairage", "dusk"); });
const pd = await panneau();
check(pd.pills.join("|") === "Auto|Jour|Nuit*", "crépuscule gardé : « Nuit » s'affiche choisi", JSON.stringify(pd));
await page.evaluate(() => { const r = document.getElementById("site").shadowRoot; [...r.querySelectorAll("#ptypes .lp-pills[data-k=lumiere] button")].find((b) => b.textContent === "Nuit").click(); });
const nuitGardee = await page.evaluate(() => localStorage.getItem("igor-eclairage"));
await attends(false);
await page.evaluate(() => { localStorage.setItem("igor-eclairage", "dusk"); });
await panneau();
await page.evaluate(() => { const r = document.getElementById("site").shadowRoot; [...r.querySelectorAll("#ptypes .lp-pills[data-k=lumiere] button")].find((b) => b.textContent === "Jour").click(); });
const jourGarde = await page.evaluate(() => localStorage.getItem("igor-eclairage"));
await attends(false);
check(nuitGardee === "night" && jourGarde === "day", "crépuscule gardé : un toucher sur Nuit ou Jour enregistre « night » ou « day »", nuitGardee + " / " + jourGarde);
// Thèmes Igor et Mapbox : pas de rangée « Police de la carte » ; Igor : pas d'éclairage.
await page.evaluate(() => { document.getElementById("site").themeSet("igor"); });
await attends(false);
const p2 = await panneau();
check(p2.secs.indexOf("Police de la carte") < 0 && p2.secs.indexOf("Éclairage") < 0, "thème Igor : ni éclairage ni « Police de la carte »", p2.secs.join(", "));
await page.evaluate(() => { document.getElementById("site").themeSet("mapbox"); });
await attends(false);
const p3 = await panneau();
check(p3.secs.indexOf("Police de la carte") < 0 && p3.pills.length === 5, "thème Mapbox : ses cinq éclairages, pas de « Police de la carte »", JSON.stringify(p3));
check(errors.length === e3, "aucune erreur dans le panneau", errors.slice(e3).join(" | "));
check(errors.length - errRepli.length === before, "aucune erreur de console en dehors du repli voulu", errors.filter((x) => !errRepli.includes(x)).slice(0, 3).join(" | "));

console.log("Introuvables : " + [...new Set(introuvables)].join(", "));
console.log("Requêtes refusées : " + [...new Set(refuses)].slice(0, 10).join(", "));
console.log("Captures : " + OUT);
await browser.close();
server.close();
if (failures.length) { console.error("\n" + failures.length + " vérification(s) ratée(s)."); process.exit(1); }
console.log("\nTout est bon.");
