#!/usr/bin/env node
// Fabrique le jeu de tuiles d'essai `streets-v8/{z}/{x}/{y}.mvt` (zooms 10 à 15) :
// un extrait Protomaps v4 (.pmtiles, données OpenStreetMap) récrit au schéma
// Mapbox Streets v8, pour juger les thèmes Lagune et Ardoise sans jeton Mapbox.
//
//   node cards/test/fixtures/streets-v8-depuis-protomaps.mjs <extrait.pmtiles> [dossier de sortie]
//
// - Les géométries sont recopiées telles quelles (étendue 4096, marge des tuiles
//   d'origine : 64 unités, 128 pour l'eau) : les défauts aux bords des tuiles se
//   voient donc comme avec les vraies tuiles.
// - `landcover` (végétation généralisée des petits zooms, comme Streets v8) est tiré
//   des bois, broussailles et prairies de `landuse`, jusqu'au zoom 12.
// - Seuls les champs que lisent les styles sont gardés (class, type, structure,
//   name, name_fr, symbolrank, height…). Aucun point d'intérêt, aucune adresse.
// - Il faut `npm install` dans cards/ (pbf et @mapbox/vector-tile viennent de maplibre-gl).
import { openSync, readSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const Pbf = (await import(require.resolve("pbf"))).default;
const { VectorTile } = await import(require.resolve("@mapbox/vector-tile"));

const SOURCE = process.argv[2];
const OUT = process.argv[3] || join(here, "streets-v8");
if (!SOURCE) { console.error("usage : streets-v8-depuis-protomaps.mjs <extrait.pmtiles> [sortie]"); process.exit(2); }
const BBOX = [6.08, 45.84, 6.20, 45.93]; // lon min, lat min, lon max, lat max (Annecy, lac et ville)
const ZMIN = 10, ZMAX = 15;

// ----- lecture minimale d'un PMTiles v3 (répertoire racine, sans répertoires feuilles) -----
const fd = openSync(SOURCE, "r");
const lire = (o, n) => { const b = Buffer.alloc(n); readSync(fd, b, 0, n, o); return b; };
const H = lire(0, 127);
if (H.toString("latin1", 0, 7) !== "PMTiles" || H[7] !== 3) throw new Error("pas un PMTiles v3");
const u64 = (o) => Number(H.readBigUInt64LE(o));
const head = { root: [u64(8), u64(16)], leaf: [u64(40), u64(48)], data: u64(56), interne: H[97], tuile: H[98] };
const decomp = (b, c) => (c === 2 ? gunzipSync(b) : b);
function repertoire(buf) {
  let p = 0; const v = () => { let r = 0, s = 1, b; do { b = buf[p++]; r += (b & 0x7f) * s; s *= 128; } while (b & 0x80); return r; };
  const n = v(), E = Array.from({ length: n }, () => ({}));
  let id = 0; for (const e of E) { id += v(); e.id = id; }
  for (const e of E) e.run = v();
  for (const e of E) e.len = v();
  E.forEach((e, i) => { const o = v(); e.off = o === 0 && i > 0 ? E[i - 1].off + E[i - 1].len : o - 1; });
  return E;
}
const RACINE = repertoire(decomp(lire(...head.root), head.interne));
if (RACINE.some((e) => e.run === 0)) throw new Error("répertoires feuilles non pris en charge");
function idTuile(z, x, y) { // courbe de Hilbert, comme pmtiles
  let acc = 0; for (let i = 0; i < z; i++) acc += 4 ** i;
  const n = 2 ** z; let d = 0;
  for (let s = n / 2; s > 0; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; }
  }
  return acc + d;
}
function tuile(z, x, y) {
  const id = idTuile(z, x, y);
  const e = RACINE.find((e) => id >= e.id && id < e.id + e.run);
  return e ? decomp(lire(head.data + e.off, e.len), head.tuile) : null;
}

// ----- projection -----
const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const lat2y = (lat, z) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z; };

// ----- correspondances Protomaps v4 → Streets v8 -----
const LANDUSE = {
  park: "park", garden: "park", village_green: "park", recreation_ground: "park", playground: "park",
  nature_reserve: "park", golf_course: "park", grass: "grass", meadow: "grass", forest: "wood", wood: "wood",
  grassland: "grass", bare_rock: "rock", scrub: "scrub", cemetery: "cemetery", pitch: "pitch", sand: "sand", beach: "sand", farmland: "agriculture",
  allotments: "agriculture", orchard: "agriculture", vineyard: "agriculture", commercial: "commercial_area",
  retail: "commercial_area", residential: "residential", industrial: "industrial", school: "school",
  university: "school", college: "school", kindergarten: "school", hospital: "hospital", parking: "parking",
  aerodrome: "airport", military: "facility",
};
const ROUTES = {
  motorway: "motorway", motorway_link: "motorway_link", trunk: "trunk", trunk_link: "trunk_link",
  primary: "primary", primary_link: "primary_link", secondary: "secondary", secondary_link: "secondary_link",
  tertiary: "tertiary", tertiary_link: "tertiary_link", residential: "street", unclassified: "street",
  living_street: "street", road: "street", service: "service", pedestrian: "pedestrian", track: "track",
  footway: "path", path: "path", cycleway: "path", steps: "path", bridleway: "path", sidewalk: "path", crossing: "path",
};
function classeRoute(p) {
  if (p.kind === "rail") {
    if (p.kind_detail === "rail") return p.service ? "service_rail" : "major_rail";
    if (["light_rail", "subway", "tram", "narrow_gauge", "monorail", "funicular"].includes(p.kind_detail)) return "minor_rail";
    return "service_rail";
  }
  if (p.kind === "minor_road" && p.kind_detail === "service") return "service";
  if (p.kind === "minor_road" && ["driveway", "drive-through", "parking_aisle", "spur"].includes(p.kind_detail)) return "service";
  if (p.kind === "path" && p.kind_detail === "pedestrian") return "pedestrian";
  if (p.kind === "path") return p.kind_detail === "track" ? "track" : "path";
  return ROUTES[p.kind_detail] || ({ highway: "motorway", major_road: "tertiary", minor_road: "street", other: "street" })[p.kind] || null;
}
const noms = (p) => { const o = {}; if (p.name) o.name = p.name; if (p["name:fr"]) o.name_fr = p["name:fr"]; return o; };
// symbolrank (1 = le plus important) d'après le rang de population de Protomaps.
const rangVille = (pr) => Math.max(1, Math.min(18, Math.round(21 - 1.6 * (pr || 0))));

// Simplification (Douglas-Peucker) des bâtiments : le jeu de tuiles reste léger (< 6 Mo),
// avec une tolérance sous le pixel (4 unités = 0,5 px à zoom entier).
function simplifie(r, tol) {
  if (r.length <= 4) return r;
  const garde = new Uint8Array(r.length); garde[0] = garde[r.length - 1] = 1;
  const pile = [[0, r.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop(); let dmax = 0, im = -1;
    const dx = r[b].x - r[a].x, dy = r[b].y - r[a].y, L = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = L === 1 && !dx && !dy ? Math.hypot(r[i].x - r[a].x, r[i].y - r[a].y) : Math.abs(dy * (r[i].x - r[a].x) - dx * (r[i].y - r[a].y)) / L;
      if (d > dmax) { dmax = d; im = i; }
    }
    if (dmax > tol) { garde[im] = 1; pile.push([a, im], [im, b]); }
  }
  const o = r.filter((_, i) => garde[i]);
  return o.length >= 4 ? o : r;
}
const aireAnneau = (r) => { let A = 0; for (let k = 0; k + 1 < r.length; k++) A += r[k].x * r[k + 1].y - r[k + 1].x * r[k].y; return Math.abs(A / 2); };

// ----- écriture MVT -----
const zz = (n) => (n << 1) ^ (n >> 31);
function geometrie(type, rings) {
  const g = []; let cx = 0, cy = 0;
  const pt = (p) => { g.push(zz(p.x - cx), zz(p.y - cy)); cx = p.x; cy = p.y; };
  if (type === 1) { const pts = rings.flat(); g.push((pts.length << 3) | 1); pts.forEach(pt); return g; }
  for (let r of rings) {
    if (type === 3) r = r.slice(0, -1); // l'anneau relu porte le point de fermeture
    if (r.length < (type === 3 ? 3 : 2)) continue;
    g.push((1 << 3) | 1); pt(r[0]); g.push(((r.length - 1) << 3) | 2); r.slice(1).forEach(pt);
    if (type === 3) g.push((1 << 3) | 7);
  }
  return g;
}
function encode(couches) {
  const pbf = new Pbf();
  for (const [nom, feats] of Object.entries(couches)) {
    if (!feats.length) continue;
    const cles = [], valeurs = [], ci = new Map(), vi = new Map();
    pbf.writeMessage(3, (_, pbf) => {
      pbf.writeVarintField(15, 2); pbf.writeStringField(1, nom);
      for (const f of feats) {
        const tags = [];
        for (const [k, v] of Object.entries(f.props)) {
          if (v === undefined || v === null) continue;
          if (!ci.has(k)) { ci.set(k, cles.length); cles.push(k); }
          const vk = typeof v + ":" + v;
          if (!vi.has(vk)) { vi.set(vk, valeurs.length); valeurs.push(v); }
          tags.push(ci.get(k), vi.get(vk));
        }
        const geom = geometrie(f.type, f.rings); if (!geom.length) continue;
        pbf.writeMessage(2, (_, pbf) => {
          pbf.writePackedVarint(2, tags); pbf.writeVarintField(3, f.type); pbf.writePackedVarint(4, geom);
        });
      }
      for (const k of cles) pbf.writeStringField(3, k);
      for (const v of valeurs) pbf.writeMessage(4, (_, pbf) => {
        if (typeof v === "string") pbf.writeStringField(1, v);
        else if (Number.isInteger(v)) pbf.writeSVarintField(6, v);
        else pbf.writeDoubleField(3, v);
      });
      pbf.writeVarintField(5, 4096);
    });
  }
  return pbf.finish();
}

function convertit(z, x, y, buf) {
  const vt = new VectorTile(new Pbf(buf));
  const C = { landcover: [], landuse: [], water: [], waterway: [], building: [], road: [], place_label: [], natural_label: [] };
  const chaque = (nom, fn) => { const L = vt.layers[nom]; if (!L) return; if (L.extent !== 4096) throw new Error("étendue " + L.extent);
    for (let i = 0; i < L.length; i++) { const f = L.feature(i); fn(f, f.properties, () => f.loadGeometry()); } };
  const COUVERT = { forest: "wood", wood: "wood", scrub: "scrub", grass: "grass", grassland: "grass", meadow: "grass" };
  chaque("landuse", (f, p, g) => {
    const c = LANDUSE[p.kind]; if (f.type !== 3 || !c) return;
    const rings = g();
    C.landuse.push({ type: 3, rings, props: { class: c, type: p.kind } });
    if (z <= 12 && COUVERT[p.kind]) C.landcover.push({ type: 3, rings, props: { class: COUVERT[p.kind] } });
  });
  chaque("water", (f, p, g) => {
    if (p.kind === "swimming_pool") return;
    if (f.type === 3) C.water.push({ type: 3, rings: g(), props: {} });
    else if (f.type === 2 && ["river", "canal", "stream", "ditch", "drain"].includes(p.kind)) {
      const rings = g();
      C.waterway.push({ type: 2, rings, props: { class: p.kind, type: p.kind } });
      if (p.name && ["river", "canal"].includes(p.kind)) C.natural_label.push({ type: 2, rings, props: { class: p.kind, ...noms(p) } });
    }
  });
  if (z >= 13) chaque("buildings", (f, p, g) => {
    if (f.type !== 3 || p.kind !== "building") return;
    const h = Math.round(+p.height || 0);
    const rings = g().map((r) => simplifie(r, 4));
    if (aireAnneau(rings[0]) < 120 * 4 ** (ZMAX - z)) return; // abri, cabanon : moins de 2 px² au zoom 15
    C.building.push({ type: 3, rings, props: { extrude: "true", underground: "false", height: h > 0 ? h : 9, min_height: 0, type: "building" } });
  });
  chaque("roads", (f, p, g) => {
    if (f.type !== 2) return; const c = classeRoute(p); if (!c) return;
    C.road.push({ type: 2, rings: g(), props: { class: c, type: p.kind_detail || c,
      structure: p.is_bridge ? "bridge" : p.is_tunnel ? "tunnel" : "none", ...(p.ref ? { ref: p.ref } : {}), ...noms(p) } });
  });
  chaque("places", (f, p, g) => {
    if (f.type !== 1 || !p.name) return;
    let props;
    if (p.kind === "locality" && ["city", "town", "village", "hamlet"].includes(p.kind_detail))
      props = { class: "settlement", type: p.kind_detail, symbolrank: rangVille(p.population_rank) };
    else if (p.kind === "macrohood" || p.kind === "neighbourhood")
      props = { class: "settlement_subdivision", type: p.kind_detail || p.kind,
        symbolrank: p.kind === "macrohood" ? 12 : p.kind_detail === "suburb" ? 13 : 15 };
    else if (p.kind === "region") props = { class: "state", type: "state", symbolrank: 6 };
    else if (p.kind === "country") props = { class: "country", type: "country", symbolrank: 2 };
    if (props) C.place_label.push({ type: 1, rings: g(), props: { ...props, ...noms(p) } });
  });
  // Étendues d'eau nommées : les points « water » de Protomaps (un par étendue, déjà placés).
  chaque("pois", (f, p, g) => {
    if (f.type !== 1 || p.kind !== "water" || !p.name || (p.min_zoom || 0) > z) return;
    C.natural_label.push({ type: 1, rings: g(), props: { class: "water", ...noms(p) } });
  });
  return encode(C);
}

rmSync(OUT, { recursive: true, force: true });
let n = 0, octets = 0;
for (let z = ZMIN; z <= ZMAX; z++) {
  const B = BBOX;
  const x0 = Math.floor(lon2x(B[0], z)), x1 = Math.floor(lon2x(B[2], z));
  const y0 = Math.floor(lat2y(B[3], z)), y1 = Math.floor(lat2y(B[1], z));
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const b = tuile(z, x, y); if (!b) continue;
    const out = convertit(z, x, y, b);
    mkdirSync(join(OUT, String(z), String(x)), { recursive: true });
    writeFileSync(join(OUT, String(z), String(x), y + ".mvt"), out);
    n++; octets += out.length;
  }
}
console.log(`${n} tuiles, ${(octets / 1e6).toFixed(2)} Mo, dans ${OUT}`);
