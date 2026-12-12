#!/usr/bin/env node
// Aperçu des thèmes Lagune et Ardoise : le style fabriqué par igor-geo
// (geo/igor_geo/themes_mapbox.py), rendu par le vrai moteur mapbox-gl dans Chromium
// (Playwright), sur le jeu de tuiles d'essai au schéma Streets v8
// (cards/test/fixtures/streets-v8, données OpenStreetMap) et avec les glyphes d'igor-geo.
//
//   node cards/test/apercu-themes.mjs [--seul lagune-jour] [--bords]
//
// Captures dans cards/test/out/apercu/ (non versionné) :
//   <theme>-<variante>-<scene>-<police>.png          640×480, densité 2
//   <theme>-<variante>-<scene>-<police>-1024.png     1024×600, densité 1 (autoradio)
//   bords-… (avec --bords)                            rives au zoom 15 à 16,7, bords des tuiles tracés
//   relief-…                                          bâtiments en relief, vue inclinée
//
// Ce qu'il ne vérifie pas : les vraies tuiles Mapbox (pas de jeton ici). Un faux jeton
// est donné au moteur ; aucune requête ne sort, tout ce qui n'est pas servi d'ici est refusé.
// Il faut `npm install` dans cards/ et Playwright avec Chromium.
import { createServer } from "node:http";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const RACINE = join(here, "..", "..");
const TUILES = join(here, "fixtures", "streets-v8");
const GLYPHES = join(RACINE, "geo", "igor_geo", "glyphes");
const OUT = join(here, "out", "apercu");
const args = process.argv.slice(2);
const seul = args.includes("--seul") ? args[args.indexOf("--seul") + 1] : null;
const bords = args.includes("--bords");

const { chromium } = require("playwright");
const mapboxDist = dirname(require.resolve("mapbox-gl/dist/mapbox-gl.js"));
if (!existsSync(TUILES)) { console.error("tuiles d'essai absentes : " + TUILES); process.exit(2); }

// Les styles, tels qu'igor-geo les rend (une petite commande Python).
const PY = `
import json, sys
sys.path.insert(0, ${JSON.stringify(join(RACINE, "geo"))})
from igor_geo.themes_mapbox import style, POLICES, PALETTES
out = {"polices": POLICES, "styles": {}}
for th in PALETTES:
    for v in PALETTES[th]:
        for p in POLICES:
            for b in (0, 1):
                out["styles"][f"{th}-{v}-{p}-{b}"] = style(th, v, p, bool(b), "https://igor.exemple/geo/styles")
print(json.dumps(out))`;
const { polices: POLICES, styles: STYLES } = JSON.parse(execFileSync("python3", ["-c", PY], { maxBuffer: 64e6 }).toString());

// Remplacement des piles inconnues (comme la route des polices d'igor-geo) :
// la première face de la pile qu'on possède, sinon Bold → loin, Italic → eau,
// Medium → quartier, le reste → rue.
function remplacement(police, pile) {
  const noms = pile.split(",").map((s) => s.trim());
  for (const n of noms) if (existsSync(join(GLYPHES, n))) return n;
  const P = POLICES[police] || POLICES.oswald, n = noms[0] || "";
  return /Bold/.test(n) ? P.loin : /Italic/.test(n) ? P.eau : /Medium/.test(n) ? P.quartier : P.rue;
}

const server = createServer((req, res) => {
  const url = new URL(req.url, "http://apercu");
  const p = decodeURIComponent(url.pathname);
  let m;
  const envoie = (type, corps) => { res.writeHead(200, { "content-type": type, "access-control-allow-origin": "*" }); res.end(corps); };
  if (p === "/") return envoie("text/html", "<!doctype html><meta charset=utf-8><link rel=stylesheet href=/mapbox-gl.css>"
    + "<style>html,body{margin:0}#map{position:absolute;inset:0}.mapboxgl-ctrl-logo{display:none!important}</style><div id=map></div><script src=/mapbox-gl.js></script>");
  if (p === "/mapbox-gl.js" || p === "/mapbox-gl.css") return envoie(p.endsWith("css") ? "text/css" : "text/javascript", readFileSync(join(mapboxDist, p.slice(1))));
  if ((m = /^\/style\/([\w-]+)\.json$/.exec(p)) && STYLES[m[1]]) {
    const s = structuredClone(STYLES[m[1]]), police = m[1].split("-")[2];
    s.sources.mapbox = { type: "vector", tiles: [`http://${req.headers.host}/tuiles/{z}/{x}/{y}.mvt`], minzoom: 0, maxzoom: 15 };
    s.glyphs = `http://${req.headers.host}/fonts/${police}/{fontstack}/{range}.pbf`;
    return envoie("application/json", JSON.stringify(s));
  }
  if ((m = /^\/tuiles\/(\d+)\/(\d+)\/(\d+)\.mvt$/.exec(p))) {
    const f = join(TUILES, m[1], m[2], m[3] + ".mvt");
    return envoie("application/x-protobuf", existsSync(f) ? readFileSync(f) : Buffer.alloc(0));
  }
  if ((m = /^\/fonts\/(\w+)\/([^/]+)\/(\d+-\d+)\.pbf$/.exec(p))) {
    const f = join(GLYPHES, remplacement(m[1], m[2]), m[3] + ".pbf");
    return envoie("application/x-protobuf", existsSync(f) ? readFileSync(f) : Buffer.alloc(0));
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const SCENES = {
  quartier: { center: [6.1290, 45.8995], zoom: 15.3 }, // Annecy, vieille ville et bord du lac
  ville: { center: [6.128, 45.897], zoom: 12.1 },       // Annecy, la ville et le nord du lac
};
const erreurs = [];

async function rendu(nom, cle, vue, { w = 640, h = 480, dpr = 2, tuiles = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  await page.route("**/*", (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e.message || e)));
  // Les requêtes vers l'extérieur (télémétrie du moteur) sont refusées exprès : pas une erreur.
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.goto(origin + "/");
  if (process.env.APERCU_TRACE) page.on("console", (m) => console.log("  [page]", m.text()));
  const res = await page.evaluate(async ({ cle, vue, tuiles }) => {
    mapboxgl.accessToken = "pk.faux-jeton-du-banc";
    const style = await (await fetch(`/style/${cle}.json`)).json();
    const v = mapboxgl.validateStyle ? mapboxgl.validateStyle(style) : [];
    const map = new mapboxgl.Map({ container: "map", style, ...vue, interactive: false, fadeDuration: 0,
      attributionControl: false, preserveDrawingBuffer: true, testMode: true });
    map.showTileBoundaries = tuiles;
    const err = [];
    map.on("error", (e) => { const t = String(e.error && e.error.message || e); err.push(t); console.log("ERREUR " + t); });
    console.log("VALIDATION " + JSON.stringify((v || []).map((x) => x.message)));
    const pret = await Promise.race([new Promise((r) => map.once("idle", () => r(true))),
      new Promise((r) => setTimeout(() => r(false), 30000))]);
    if (!pret) err.push("pas d'état « idle » après 30 s");
    await new Promise((r) => setTimeout(r, 150));
    return { erreurs: err, validation: (v || []).map((x) => x.message) };
  }, { cle, vue, tuiles });
  await page.screenshot({ path: join(OUT, nom + ".png") });
  const tout = [...res.erreurs, ...res.validation, ...errs];
  if (tout.length) erreurs.push(nom + " : " + tout.slice(0, 3).join(" | "));
  await ctx.close();
}

const combos = [];
for (const th of ["lagune", "ardoise"]) for (const v of ["jour", "nuit"]) {
  if (seul && seul !== `${th}-${v}`) continue;
  for (const [sc, vue] of Object.entries(SCENES)) for (const p of ["oswald", "barlow"]) {
    combos.push([`${th}-${v}-${sc}-${p}`, `${th}-${v}-${p}-1`, vue, {}]);
    if (p === "oswald") combos.push([`${th}-${v}-${sc}-${p}-1024`, `${th}-${v}-${p}-1`, vue, { w: 1024, h: 600, dpr: 1 }]);
  }
  combos.push([`relief-${th}-${v}`, `${th}-${v}-oswald-1`, { center: [6.1255, 45.8995], zoom: 16.2, pitch: 58, bearing: -30 }, {}]);
  // Au bord du lac : un bord de tuile vertical (zooms 15 et 16) passe sur la rive,
  // un bord horizontal traverse le lac.
  if (bords) for (const z of [15, 15.5, 15.95, 16.3, 17]) {
    combos.push([`bords-${th}-${v}-z${z}`, `${th}-${v}-oswald-0`, { center: [6.1450, 45.89001], zoom: z }, { tuiles: true }]);
  }
}
for (const [nom, cle, vue, o] of combos) { await rendu(nom, cle, vue, o); process.stdout.write("."); }
console.log(`\n${combos.length} captures dans ${OUT}`);
if (erreurs.length) { console.log("Erreurs :\n  " + erreurs.join("\n  ")); }
await browser.close(); server.close();
process.exit(erreurs.length ? 1 : 0);
