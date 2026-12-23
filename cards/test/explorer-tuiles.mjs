// Des tuiles au format de mapbox-streets-v8 (noms de couches et propriétés de la documentation de Mapbox), fabriquées
// pour les essais du bloc de ville : aucun jeton, aucune requête vers Mapbox. Une ville inventée autour de la maison du
// banc (45,76 / 4,84). Ce que cela ne prouve pas : la densité, le découpage et les noms des vraies tuiles de Mapbox.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export const DISPO = (() => { try { require.resolve("vt-pbf"); require.resolve("geojson-vt"); return true; } catch (e) { return false; } })();
const geojsonvt = DISPO ? ((g) => g.default || g)(require("geojson-vt")) : null, vtpbf = DISPO ? require("vt-pbf") : null;
export const encoder = (couches) => Buffer.from(vtpbf.fromGeojsonVt(couches, { version: 2, extent: 4096 }));
const F = (type, coordinates, properties) => ({ type: "Feature", properties, geometry: { type, coordinates } });
export function ville(lat0 = 45.76, lon0 = 4.84) {
  const mx = 1 / (111320 * Math.cos(lat0 * Math.PI / 180)), my = 1 / 111320, p = (x, y) => [lon0 + x * mx, lat0 + y * my];
  const rect = (x, y, l, h) => [[p(x, y), p(x + l, y), p(x + l, y + h), p(x, y + h), p(x, y)]];
  const c = { water: [], landuse: [], road: [], building: [], admin: [], place_label: [], poi_label: [], transit_stop_label: [] };
  let g = 7; const h = () => (g = (g * 16807) % 2147483647) / 2147483647;
  c.water.push(F("Polygon", rect(-420, -9000, 130, 18000), {}), F("Polygon", [[[-30, 30], [-5, 30], [-5, 48], [-30, 48], [-30, 30]]], {}));
  c.landuse.push(F("Polygon", rect(300, 100, 260, 300), { class: "park", type: "park" }));
  for (let i = -14; i <= 14; i++) {
    const cl = i % 5 === 0 ? "primary" : "street";
    c.road.push(F("LineString", [p(i * 90, -1300), p(i * 90, 1300)], { class: cl, type: cl, structure: "none", oneway: "false" }), F("LineString", [p(-1300, i * 90), p(1300, i * 90)], { class: cl, type: cl, structure: "none", oneway: "false" }));
    for (let j = -14; j <= 14; j++) {
      const x = i * 90 + 10, y = j * 90 + 10;
      if ((x > -510 && x < -280) || (x > 290 && x < 560 && y > 90 && y < 400)) continue;
      const cour = rect(x + 20, y + 20, 30, 30)[0].reverse();
      c.building.push(F("Polygon", [rect(x, y, 70, 70)[0], cour], { type: "building", height: 12 + Math.round(h() * 18), min_height: 0, extrude: "true", underground: "false" }));
    }
  }
  c.building.push(F("Polygon", rect(20, 20, 60, 60), { type: "building", height: 200, min_height: 0, extrude: "true", underground: "true" }));
  c.road.push(F("LineString", [p(-9000, -60), p(9000, 60)], { class: "motorway", type: "motorway", structure: "none", oneway: "false" }));
  c.admin.push(F("LineString", [[0, 42], [8, 44], [8, 50]], { admin_level: 0, maritime: "false", disputed: "false", worldview: "all" }));
  const poi = (x, y, name, cls, maki, filterrank) => c.poi_label.push(F("Point", p(x, y), { name, name_fr: name, class: cls, type: cls, maki, filterrank, sizerank: 10 }));
  poi(150, 60, "Musée du Banc", "arts_and_entertainment", "museum", 1); poi(-120, 180, "Théâtre Inventé", "arts_and_entertainment", "theatre", 2);
  poi(420, 240, "Parc Imaginaire", "park_like", "park", 1); poi(-60, -150, "Parking Central", "motorist", "parking", 3); poi(200, -200, "Boulangerie Essai", "food_and_drink_stores", "bakery", 4);
  poi(404, 345, "Station du Banc", "motorist", "fuel", 4);
  poi(60, 130, "null", "food_and_drink", "cafe", 1);
  const arret = (x, y, name, mode, stop_type) => c.transit_stop_label.push(F("Point", p(x, y), { name, name_fr: name, mode, stop_type, maki: mode, network: "x", filterrank: 2 }));
  arret(30, -40, "Place du Banc", "metro_rail", "station"); arret(210, 220, "Halte Fictive", "tram", "stop"); arret(-200, -120, "Rue Test", "bus", "stop"); arret(31, -44, "Place du Banc", "metro_rail", "entrance");
  const nom = (ll, name, cls, type, symbolrank) => c.place_label.push(F("Point", ll, { name, name_fr: name, class: cls, type, symbolrank, filterrank: 1, iso_3166_1: "FR" }));
  nom(p(60, 40), "Quartier du Banc", "settlement_subdivision", "neighbourhood", 12); nom(p(1500, 900), "Faubourg Neuf", "settlement_subdivision", "suburb", 11); nom(p(-1900, -1200), "Les Hauts", "settlement_subdivision", "suburb", 11);
  nom(p(0, 0), "Bancville", "settlement", "city", 5); nom([lon0 - 1.6, lat0 + 0.9], "Essaibourg", "settlement", "city", 6); nom([lon0 + 1.2, lat0 - 1], "Testville", "settlement", "city", 6); nom([2.5, 46.6], "France", "country", "country", 1);
  const min = { building: 13, landuse: 5, poi_label: 12, transit_stop_label: 12 };
  const index = Object.fromEntries(Object.entries(c).map(([k, f]) => [k, geojsonvt({ type: "FeatureCollection", features: f }, { maxZoom: 16, indexMaxZoom: 3, indexMaxPoints: 0, buffer: 128, tolerance: 1 })]));
  return (z, x, y) => {
    const o = {};
    for (const k in index) if (z >= (min[k] || 0)) { const t = index[k].getTile(z, x, y); if (t && t.features.length) o[k] = t; }
    return Object.keys(o).length ? encoder(o) : null;
  };
}
// Sert le style-source (TileJSON) et ses tuiles à la place de Mapbox. `etat.coupe` : le réseau tombe ; `etat.refus` : jeton refusé.
export async function servir(page, tuile, maxzoom = 16) {
  const etat = { coupe: false, refus: false, tuiles: 0, vides: 0, inconnues: [] };
  await page.route(/^https:\/\/[a-z0-9.-]*mapbox\.com\/v4\//, (route) => {
    const u = new URL(route.request().url()), m = /\/(\d+)\/(\d+)\/(\d+)\.vector\.pbf/.exec(u.pathname), cors = { "access-control-allow-origin": "*" };
    if (etat.coupe) return route.abort("failed");
    if (etat.refus) return route.fulfill({ status: 401, headers: cors, json: { message: "Not Authorized - Invalid Token" } });
    if (!m) return route.fulfill({ headers: cors, json: { tilejson: "2.2.0", minzoom: 0, maxzoom, scheme: "xyz", bounds: [-180, -85, 180, 85], tiles: ["https://a.tiles.mapbox.com/v4/mapbox.mapbox-streets-v8/{z}/{x}/{y}.vector.pbf"] } });
    const b = tuile(+m[1], +m[2], +m[3]);
    etat.tuiles++;
    if (!b) { etat.vides++; return route.fulfill({ status: 404, headers: cors, body: "" }); }
    return route.fulfill({ headers: { ...cors, "content-type": "application/x-protobuf" }, body: b });
  });
  return etat;
}
// Une ville sans fin, aussi serrée qu'un centre ancien : la même tuile partout, `cote`² bâtiments à cour. Pour les longs trajets.
export function dense(cote = 26) {
  let g = 11; const h = () => (g = (g * 16807) % 2147483647) / 2147483647, faites = {};
  const pas = 4096 / cote, f = [], routes = [];
  for (let i = 0; i < cote; i++) {
    routes.push({ type: 2, tags: { class: i % 6 ? "street" : "primary", structure: "none" }, geometry: [[[i * pas, 0], [i * pas, 4096]]] }, { type: 2, tags: { class: "street", structure: "none" }, geometry: [[[0, i * pas], [4096, i * pas]]] });
    for (let j = 0; j < cote; j++) {
      const q = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d], [a, b]].map((p) => p.map(Math.round)), x = i * pas + pas * 0.12, y = j * pas + pas * 0.12, l = pas * (0.3 + h() * 0.46);
      f.push({ type: 3, tags: { type: "building", height: 6 + Math.round(h() * 24), min_height: 0, extrude: "true", underground: "false" }, geometry: [q(x, y, x + l, y + pas * 0.76), q(x + l * 0.35, y + pas * 0.25, x + l * 0.65, y + pas * 0.5).reverse()] });
    }
  }
  return (z) => faites[z >= 13] || (faites[z >= 13] = encoder(z >= 13 ? { building: { features: f }, road: { features: routes } } : { road: { features: routes.slice(0, 8) } }));
}
