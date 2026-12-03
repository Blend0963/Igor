import fs from "node:fs";
// Essai sans navigateur : les trajets en attente dans localStorage (gps-trajets.js) restent bornés.
// node cards/test/trajets-attente.mjs
const src = fs.readFileSync(new URL("../src/map/gps-trajets.js", import.meta.url), "utf8");
let store = {}, quota = 1_200_000;
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { const used = Object.entries(store).filter(([x]) => x !== k).reduce((a, [, y]) => a + y.length, 0); if (used + v.length > quota) throw new Error("QuotaExceeded"); store[k] = v; },
  removeItem: (k) => { delete store[k]; },
};
class IgorGpsCard {}
const GPS_C59_CSS = [], GPS_DA = {};
new Function("IgorGpsCard", "GPS_C59_CSS", "GPS_DA", "gpsDist", "gpsBtn", src)(IgorGpsCard, GPS_C59_CSS, GPS_DA, () => 0, () => ({}));
const c = new IgorGpsCard();
const trip = (i, n) => ({ id: "web-" + i, started_at: i, ended_at: i + 1, points: Array.from({ length: n }, (_, j) => [j, 48.123456 + j * 1e-5, 2.123456, 12.3]) });
const assert = (ok, what) => { if (!ok) { console.error("ÉCHEC", what); process.exit(1); } console.log("ok", what); };
// 1. long trip simplified, first/last kept
assert(c.tripWaitSet([trip(1, 29000)]), "un trajet de 29 000 points est gardé");
let w = c.tripWaiting();
assert(w[0].points.length === 2000 && w[0].points[0][0] === 0 && w[0].points[1999][0] === 28999, "allégé à 2 000 points, premier et dernier gardés");
// 2. total bounded
const many = Array.from({ length: 30 }, (_, i) => trip(i, 29000));
assert(c.tripWaitSet(many), "30 gros trajets : le plus récent gardé");
w = c.tripWaiting();
assert(store["igor-trajets-attente"].length <= 1_000_000, "taille totale ≤ 1 000 000 (" + store["igor-trajets-attente"].length + ")");
assert(w.length <= 20 && w[w.length - 1].id === "web-29", "au plus 20, le plus récent en dernier (" + w.length + ")");
// 3. quota full: oldest dropped
store = { autre: "x".repeat(1_100_000) };
assert(c.tripWaitSet([trip(1, 2000), trip(2, 2000)]) && c.tripWaiting().map((t) => t.id).join() === "web-2", "navigateur presque plein : le plus ancien s'en va");
// 4. nothing fits: false (the card warns)
store = { autre: "x".repeat(1_199_990) };
assert(c.tripWaitSet([trip(3, 100)]) === false, "plus de place du tout : faux (la carte prévient)");
