// Igor Explorer, écran par écran (croquis 59), sur le site d'Igor (hass.nivesBase) :
// le téléphone (controls: dock, 420 × 880) puis l'autoradio (rail, 1024 × 600 et
// 1280 × 720). Appelé par banc.mjs ; seul : node cards/test/banc-explorer.mjs.
//
// Les données sont simulées ici (lieux, gares, stations, trajets, un itinéraire) :
// aucun service derrière, aucune requête vers l'extérieur. Le moteur de carte est le
// vrai mapbox-gl, sur un style vide (ni tuiles ni bâtiments) : les captures montrent
// les panneaux d'Igor, pas le fond de carte.
import { join } from "node:path";

const NOW = Date.now();
const HERE = { lat: 48.8534, lon: 2.3488 };
// Un style vide aux couleurs de nuit du croquis (le sol #181715), quelques rues.
export const BANC_STYLE = { version: 8, name: "banc", sources: {}, layers: [{ id: "fond", type: "background", paint: { "background-color": "#181715" } }] };

// Le faux site : ce que la carte demande à igor-geo, et ce qu'elle en reçoit.
function fakeSite(HERE, NOW) {
  const saved = { home: { id: "home", name: "Maison", lat: 48.861, lon: 2.336, at: NOW }, work: null, places: [] };
  const stamp = (j) => JSON.parse(JSON.stringify(j));
  const places = [
    { id: "n1", name: "Pharmacie du Centre", lat: 48.8551, lon: 2.3502, class: "shop", subclass: "pharmacy", opening_hours: "Mo-Su 08:00-21:00", d: 450 },
    { id: "n2", name: "Pharmacie Voltaire", lat: 48.8566, lon: 2.3530, class: "shop", subclass: "pharmacy", opening_hours: "Mo-Sa 09:00-20:00", d: 800 },
    { id: "n3", name: "Pharmacie de la Gare", lat: 48.8460, lon: 2.3600, class: "shop", subclass: "pharmacy", opening_hours: "Mo-Fr 09:00-12:00", d: 1200 },
  ];
  const trips = [
    { key: "a".repeat(20), source: "telephone", started_at: NOW - 3600e3, ended_at: NOW - 3600e3 + 18 * 60e3, distance_m: 12400, duration_s: 1080, start: [2.3488, 48.8534], end: [2.30, 48.87], obd: null },
    { key: "b".repeat(20), source: "autoradio", started_at: NOW - 9 * 3600e3, ended_at: NOW - 9 * 3600e3 + 24 * 60e3, distance_m: 13100, duration_s: 1440, start: [2.30, 48.87], end: [2.3488, 48.8534], obd: { fuel_l: 1.1 } },
    { key: "c".repeat(20), source: "telephone", started_at: NOW - 26 * 3600e3, ended_at: NOW - 26 * 3600e3 + 11 * 60e3, distance_m: 4200, duration_s: 660, start: [2.3488, 48.8534], end: [2.36, 48.86], obd: null },
  ];
  const calls = [];
  const says = { lieu: "", bodies: [], phrases: [], wikis: [], wiki: { ok: true, lang: "en", title: "Little Zinc", url: "https://en.wikipedia.org/wiki/Little_Zinc", extract: "A bistro.", repli: true } };
  const api = (method, path, body) => {
    const [p, q = ""] = path.replace(/^nives\//, "").split("?");
    calls.push(method + " " + p);
    const Q = new URLSearchParams(q);
    if (p === "mapbox") return { ok: true, token: "pk.banc" };
    if (p === "saved" && method === "GET") return { ok: true, of: "personne", ...stamp(saved), max: 200 };
    if (p === "saved" && method === "POST") {
      const pl = { id: body.slot || Math.random().toString(16).slice(2, 14), name: body.name, lat: body.lat, lon: body.lon, at: Date.now(), ...(body.address ? { address: body.address } : {}), ...(body.kind ? { kind: body.kind } : {}) };
      if (body.slot) saved[body.slot] = pl; else saved.places = [pl].concat(saved.places.filter((x) => x.name !== pl.name));
      return { ok: true, place: pl, of: "personne", ...stamp(saved), max: 200 };
    }
    if (p.startsWith("saved/") && method === "DELETE") {
      const id = p.slice(6), before = saved.places.length;
      if (id === "home" || id === "work") saved[id] = null; else saved.places = saved.places.filter((x) => x.id !== id);
      return { ok: true, removed: before !== saved.places.length, of: "personne", ...stamp(saved), max: 200 };
    }
    if (p === "trips") return { trips };
    if (p.startsWith("trips/")) {
      const t = trips.find((x) => x.key === p.slice(6));
      if (!t) throw Object.assign(new Error("404"), { status_code: 404 });
      const n = 30, c = Array.from({ length: n + 1 }, (_, i) => [t.start[0] + (t.end[0] - t.start[0]) * i / n + Math.sin(i / 3) * 0.003, t.start[1] + (t.end[1] - t.start[1]) * i / n]);
      return { ...t, geometry: { type: "LineString", coordinates: c } };
    }
    if (p === "places/near") return { ok: true, places: Q.get("s") && /pharmacy/.test(Q.get("s")) ? places : [] };
    if (p === "places/info") return { ok: false };
    if (p === "place/more") return { ok: true, fsq: { rating: 8.8, price: "€€", open_now: true, category: "Bistrot", tel: "+33 1 00 00 00 00", website: "https://exemple.fr" }, web: null };
    // Le lieu touché : des faits envoyés au site, qui répond `says.lieu` ("" : rien à dire ; 404 : un site ancien).
    if (p === "lieu" && method === "POST") {
      says.bodies.push(body);
      if (says.lieu === 404) throw Object.assign(new Error("404"), { status_code: 404 });
      return { ok: true, text: says.lieu };
    }
    if (p === "phrase" && method === "POST") { says.phrases.push(body); return { ok: true, text: "L'ancienne phrase." }; }
    if (p === "place/wiki") { says.wikis.push(q); return says.wiki; }
    if (p === "transit") return { enabled: true, ok: true, stop: { name: "La Défense" }, departures: [
      { mode: "RER", line: "A", color: "#E2231A", text_color: "#FFFFFF", direction: "Cergy-le-Haut", min: 3, time: "17:45", realtime: true },
      { mode: "RER", line: "A", color: "#E2231A", text_color: "#FFFFFF", direction: "Boissy-Saint-Léger", min: 6, time: "17:48", realtime: true },
      { mode: "Métro", line: "1", color: "#FFCD00", text_color: "#111111", direction: "Château de Vincennes", min: 2, time: "17:44", realtime: true },
      { mode: "Tram", line: "T2", color: "#00A88F", text_color: "#FFFFFF", direction: "Pont de Bezons", min: 8, time: "17:50", realtime: false }], disruptions: [] };
    throw new Error("banc : pas de " + path);
  };
  const services = {
    car_nearby: (d) => ({ ok: true, places: [
      { name: "Le Petit Zinc", lat: HERE.lat + 0.002, lon: HERE.lon + 0.001, opening_hours: "Mo-Su 12:00-23:00", city: "Paris" },
      { name: "Chez Paulette", lat: HERE.lat - 0.003, lon: HERE.lon + 0.004, opening_hours: "Tu-Sa 19:00-22:30", city: "Paris" },
      { name: "La Cantine", lat: HERE.lat + 0.006, lon: HERE.lon - 0.002, city: "Paris" }].map((x) => ({ ...x, kind: d.kind })) }),
    car_fuel: () => ({ ok: true, stations: [{ id: 1, lat: HERE.lat + 0.01, lon: HERE.lon, brand: "Total", address: "quai", city: "Paris", prices: { gazole: 1.789 } }] }),
  };
  return { api, services, saved, calls, says };
}

// Une page avec la carte : la configuration donnée, le site simulé.
// `mdi` (facultatif) : les dessins des icônes (@mdi/js) ; sans eux, les icônes restent vides.
export async function openExplorer(browser, origin, { width = 420, height = 880, config = {}, mapboxDist, style = BANC_STYLE, mdi = null, site: onSite = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e && e.message || e)));
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === origin && u.pathname.startsWith("/banc-mdi/")) {
      const k = "mdi" + decodeURIComponent(u.pathname.slice(10)).replace(/^mdi:/, "").split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
      return route.fulfill({ json: { path: (mdi && mdi[k]) || "" } });
    }
    if (u.origin === origin) return route.continue();
    const m = /^\/mapbox-gl-js\/v[\d.]+\/(mapbox-gl\.(?:js|css))$/.exec(u.pathname);
    if (u.hostname === "api.mapbox.com" && m) return route.fulfill({ path: join(mapboxDist, m[1]) });
    if (u.hostname === "api.mapbox.com" && u.pathname.startsWith("/styles/")) return route.fulfill({ json: style });
    if (u.hostname.endsWith(".mapbox.com")) return route.fulfill({ status: 204, body: "" });
    return route.abort();
  });
  await page.goto(origin + "/");
  // ha-icon, comme le site d'Igor le définit (site-hass.js) : le dessin de l'icône demandé au serveur.
  await page.evaluate(() => {
    if (customElements.get("ha-icon")) return;
    customElements.define("ha-icon", class extends HTMLElement {
      static get observedAttributes() { return ["icon"]; }
      constructor() { super(); this.attachShadow({ mode: "open" }).innerHTML = "<style>:host{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;fill:currentColor;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px)}svg{width:100%;height:100%;display:block}</style><svg viewBox='0 0 24 24'><path></path></svg>"; }
      get icon() { return this.getAttribute("icon"); }
      set icon(v) { this.setAttribute("icon", v); }
      attributeChangedCallback(_n, _o, v) { const p = this.shadowRoot.querySelector("path"); fetch("/banc-mdi/" + encodeURIComponent(v || "")).then((r) => r.json()).then((j) => { if (this.getAttribute("icon") === v) p.setAttribute("d", j.path || ""); }).catch(() => {}); }
    });
  });
  await page.addScriptTag({ url: "/igor-wall.js" });
  await page.evaluate(({ config, HERE, NOW, fake, onSite }) => {
    // eslint-disable-next-line no-new-func
    const site = new Function("return (" + fake + ")")()(HERE, NOW);
    window.__site = site;
    const card = document.createElement("igor-gps-card");
    card.id = "x";
    card.style.cssText = "display:block;width:100vw;height:100vh";
    card.setConfig(Object.assign({ entity: "device_tracker.banc", basemap: "mapbox", hide_attribution: true }, config));
    document.body.appendChild(card);
    const now = new Date().toISOString();
    const hass = {
      states: {
        "device_tracker.banc": { entity_id: "device_tracker.banc", state: "not_home", attributes: { latitude: HERE.lat, longitude: HERE.lon, gps_accuracy: 8 }, last_updated: now, last_changed: now },
        "zone.home": { entity_id: "zone.home", state: "0", attributes: { latitude: 48.861, longitude: 2.336, friendly_name: "Maison" }, last_updated: now, last_changed: now },
      },
      user: { id: "banc", name: "Banc" }, language: "fr", locale: { language: "fr" }, config: { unit_system: { length: "km" } },
      // Dans Home Assistant, les chemins du site (lieux gardés, trajets) n'existent pas.
      callApi: async (method, path, body) => { if (!onSite && /^nives\/(saved|trips|lieu|place\/wiki)/.test(path)) throw Object.assign(new Error("404"), { status_code: 404 }); return site.api(method, path, body); },
      callWS: async (msg) => {
        if (msg && msg.type === "call_service" && msg.domain === "nives" && site.services[msg.service]) return { context: {}, response: site.services[msg.service](msg.service_data || {}) };
        throw new Error("banc : pas de service");
      },
      callService: async () => ({}),
      connection: { subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {}, sendMessagePromise: async () => { throw new Error("banc"); } },
    };
    // Sur le site d'Igor (nivesBase) ; sans lui, Explorer se conduit comme dans Home Assistant.
    if (onSite) hass.nivesBase = "/site/geo/";
    card.hass = hass;
  }, { config, HERE, NOW, fake: fakeSite.toString(), onSite });
  await page.waitForFunction(() => { const c = document.getElementById("x"); return c && c.map && c.map.loaded && c.map.loaded() && c.pos; }, null, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(600);
  return { page, errors };
}

// Un itinéraire simulé (une rue droite, deux virages), posé comme si le serveur l'avait rendu.
export async function fakeGuidance(page) {
  await page.evaluate(({ HERE }) => {
    const c = document.getElementById("x");
    const pts = [], n = 60;
    for (let i = 0; i <= n; i++) pts.push([HERE.lon + i * 0.004, HERE.lat + i * 0.0025]);
    const steps = [
      { loc: pts[5], icon: "mdi:arrow-right-top-bold", text: "Tournez à droite sur la Rue de Paris", short: "Rue de Paris", to: "Pontoise", refs: [] },
      { loc: pts[12], icon: "mdi:arrow-left-top-bold", text: "Tournez à gauche", short: "Avenue Gambetta" },
      { loc: pts[n], icon: "mdi:flag-checkered", text: "Arrivée", short: "Arrivée" },
    ];
    c.dest = { lat: pts[n][1], lon: pts[n][0], name: "Pontoise" }; c.spoken = {};
    c.$("card").classList.add("withnav");
    c.useRoute(pts, steps, 7500, "tomtom", { tolls: [[30, 34]], jams: [{ start: 18, end: 22, level: 2, delay: 240 }] });
    c.pois = [{ kind: "camera", p: pts[10], what: "radar fixe", limit: 50 }];
    c.fluxFuel = [{ p: pts[24], prices: { gazole: 1.789 }, brand: "Total" }];
    c.wx = { zones: [{ a: c.route.cum[52], b: c.route.cum[56], label: "pluie", kind: "rain" }], arrival: null }; c.wxR = c.route;
    c.navTick(performance.now(), true);
  }, { HERE });
  await page.waitForTimeout(500);
}

// Les écrans du croquis 59, vérifiés un à un (appelé par banc.mjs) : `check(ok, titre, détail)`,
// les captures (deviceScaleFactor 1) dans `out`.
export async function ecransExplorer(browser, origin, { check, out, mapboxDist, mdi = null }) {
  const shot = (page, name) => page.screenshot({ path: join(out, "explorer-" + name + ".png") });
  const card = (page, f, arg) => page.evaluate(({ f, arg }) => new Function("c", "r", "arg", "return (" + f + ")(c, r, arg)")(document.getElementById("x"), document.getElementById("x").shadowRoot, arg), { f: f.toString(), arg });
  const shown = (r, id) => { const e = r.getElementById(id); return !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0; };
  const errLists = [];
  const open = async (opts) => { const r = await openExplorer(browser, origin, { mapboxDist, mdi, ...opts, config: { controls: "dock", edge_to_edge: true, ...(opts && opts.config) } }); errLists.push(r.errors); return r; };
  const SHOWN = shown.toString();
  const vis = (page, ids) => card(page, new Function("c", "r", "arg", "const shown = " + SHOWN + "; return arg.map((id) => [id, shown(r, id)]);"), ids);

  // 1. Le téléphone, sur le site : la barre du bas (Stations, Lieux, Calques, Trajets, Voix), à droite Nord, 3D, ma position.
  let { page, errors } = await open({});
  const bar = Object.fromEntries(await vis(page, ["fuel", "places", "layers", "trips", "voice", "overview", "around", "vue3d", "orient", "locate"]));
  check(bar.fuel && bar.places && bar.layers && bar.trips && bar.voice && !bar.overview && !bar.around, "Explorer (téléphone) : la barre du bas est Stations · Lieux · Calques · Trajets · Voix", JSON.stringify(bar));
  check(bar.vue3d && bar.orient && bar.locate, "Explorer (téléphone) : à droite, Nord, « 3D vue » et ma position", JSON.stringify({ vue3d: bar.vue3d, nord: bar.orient, position: bar.locate }));
  await shot(page, "01-carte");
  // 2D ⇄ 3D : la loi du zoom (à plat de loin, 3D de près), le verrou 2D, le bouton.
  // Le zoom « de l'utilisateur » est simulé : la carte déplacée, puis l'événement
  // « zoom » avec un geste d'origine (originalEvent), comme une molette ou un pincement.
  const userZoom = (z) => card(page, (c, r, z) => { c.follow = false; c.grabbed = true; c.map.jumpTo({ zoom: z }); c.map.fire("zoom", { originalEvent: {} }); c.map.fire("zoomend", { originalEvent: {} }); }, z);
  const vueNow = () => card(page, (c, r) => ({ lock: !!c.flat2d, base: c.pitchBase(), pitch: Math.round(c.map.getPitch()), label: r.getElementById("vue3d").firstChild.textContent, hold: c.pitchHold == null ? null : Math.round(c.pitchHold), kept: localStorage.getItem("igor-vue-2d") }));
  await userZoom(16); await page.waitForTimeout(500);
  const v0 = await vueNow();
  check(!v0.lock && v0.pitch > 20 && v0.label === "3D", "2D/3D : de près, la carte est en 3D toute seule", JSON.stringify(v0));
  await userZoom(9); await page.waitForTimeout(500);
  const v1 = await vueNow();
  check(!v1.lock && v1.pitch === 0 && v1.label === "2D", "2D/3D : en dézoomant, la carte passe en 2D toute seule", JSON.stringify(v1));
  await userZoom(16); await page.waitForTimeout(500);
  const v2 = await vueNow();
  check(!v2.lock && v2.pitch > 20 && v2.label === "3D", "2D/3D : en rezoomant, la 3D revient", JSON.stringify(v2));
  await card(page, (c, r) => r.getElementById("vue3d").click()); await page.waitForTimeout(700);
  const v3 = await vueNow();
  check(v3.lock && v3.base === 0 && v3.pitch === 0 && v3.label === "2D" && v3.kept === "1", "verrou 2D : le bouton « 3D vue » met la carte à plat et la garde", JSON.stringify(v3));
  await userZoom(15); await userZoom(17); await page.waitForTimeout(500);
  const v4 = await vueNow();
  check(v4.lock && v4.pitch === 0 && v4.label === "2D", "verrou 2D : zoomer de près ne remet pas la 3D", JSON.stringify(v4));
  await userZoom(9); await page.waitForTimeout(300);
  const v5 = await vueNow();
  await userZoom(16); await page.waitForTimeout(500);
  const v6 = await vueNow();
  check(!v5.lock && v5.kept === "0" && !v6.lock && v6.pitch > 20 && v6.label === "3D", "verrou 2D : dézoomer jusqu'à la carte à plat le lâche, rezoomer rend la 3D", JSON.stringify({ loin: v5, pres: v6 }));
  // Remise à plat à deux doigts : le même verrou.
  await card(page, (c) => { c.map.jumpTo({ pitch: 0 }); c.map.fire("pitchend", { originalEvent: {} }); }); await userZoom(17); await page.waitForTimeout(400);
  const v7 = await vueNow();
  check(v7.lock && v7.pitch === 0 && v7.label === "2D", "verrou 2D : la carte remise à plat à deux doigts reste en 2D en zoomant", JSON.stringify(v7));
  // Le bouton a le dernier mot : 3D tout de suite, verrou levé ; et de loin, la 3D quand même.
  await card(page, (c, r) => r.getElementById("vue3d").click()); await page.waitForTimeout(700);
  const v8 = await vueNow();
  check(!v8.lock && v8.pitch > 20 && v8.label === "3D", "le bouton « 3D vue » a le dernier mot : la 3D revient tout de suite", JSON.stringify(v8));
  await userZoom(9); await page.waitForTimeout(300);
  await card(page, (c, r) => r.getElementById("vue3d").click()); await page.waitForTimeout(700);
  const v9 = await vueNow();
  check(!v9.lock && v9.pitch > 20 && v9.label === "3D" && v9.hold > 20, "le bouton « 3D vue », de loin : la 3D est donnée quand même", JSON.stringify(v9));
  await userZoom(8.5); await page.waitForTimeout(500);
  const v10 = await vueNow();
  check(!v10.lock && v10.pitch === 0 && v10.label === "2D" && v10.hold === null, "puis en dézoomant encore, la 2D revient", JSON.stringify(v10));
  await userZoom(16); await page.waitForTimeout(500);

  // Le prix du carburant au-dessus de la station (thème Igor : sur l'épingle d'Igor), de près seulement.
  await card(page, (c) => { c.follow = false; c.grabbed = true; c.map.jumpTo({ center: [2.3488, 48.8634], zoom: 15, pitch: 0 }); });
  await page.waitForFunction(() => { const c = document.getElementById("x"); return c.fuelTags && Object.keys(c.fuelTags).length > 0; }, null, { timeout: 15000 }).catch(() => {});
  const prix = await card(page, (c, r) => ({ on: !!(c.layers && c.layers.fuel), stations: (c.fluxFuel || []).length, tags: [...r.querySelectorAll(".ftag")].map((e) => e.textContent), igor: c.mbIgor() }));
  await shot(page, "01b-prix-carburant");
  await card(page, (c) => { c.map.jumpTo({ zoom: 12 }); c.refreshPois(); });
  await page.waitForTimeout(1500);
  const prixLoin = await card(page, (c, r) => r.querySelectorAll(".ftag").length);
  check(prix.on && prix.stations === 1 && prix.tags.join("|") === "1,789" && prixLoin === 0, "Stations : le prix du gazole est affiché au-dessus de la station, de près ; il s'en va de loin", JSON.stringify({ ...prix, loin: prixLoin }));
  await card(page, (c) => { c.map.jumpTo({ center: [2.3488, 48.8534], zoom: 16 }); c.grabbed = false; c.setFollow(true); });
  await page.waitForTimeout(500);

  // 2. Lieux : Mes lieux, Autour de vous, les familles sur la carte.
  await card(page, (c, r) => r.getElementById("places").click());
  await page.waitForTimeout(500);
  const lieux = await card(page, (c, r) => { const p = r.getElementById("plieux"); return { open: !!p && !p.hidden, mine: p ? p.querySelectorAll(".c-mine button").length : 0, cur: r.getElementById("places").classList.contains("cur") }; });
  check(lieux.open && lieux.mine === 3 && lieux.cur, "Lieux : la feuille s'ouvre (Maison, Travail, Favoris) et l'onglet est souligné", JSON.stringify(lieux));
  await shot(page, "02-lieux");

  // 3. Calques : les fonds en vignettes, l'éclairage, « Sur la route ».
  await card(page, (c, r) => r.getElementById("layers").click());
  await page.waitForTimeout(500);
  const calques = await card(page, (c, r) => { const p = r.getElementById("ptypes"); return { open: !!p && !p.hidden, bases: p ? p.querySelectorAll(".lp-bases > *").length : 0, lieux: !r.getElementById("plieux") || r.getElementById("plieux").hidden }; });
  check(calques.open && calques.bases >= 2 && calques.lieux, "Calques : les fonds en vignettes, la feuille Lieux refermée", JSON.stringify(calques));
  await shot(page, "03-calques");

  // 4. Chercher : Mes lieux, les 12 tuiles « Autour de vous », une famille → la liste et les points.
  await card(page, (c, r) => r.getElementById("dbar").click());
  await page.waitForTimeout(500);
  const tiles = await card(page, (c, r) => { const p = r.getElementById("pcher"); return p ? p.querySelectorAll(".c-tile").length : 0; });
  check(tiles === 12, "Chercher : 12 tuiles « Autour de vous »", String(tiles));
  await card(page, (c, r) => r.getElementById("pcher").querySelector("[data-k=pharmacy]").click());
  await page.waitForTimeout(800);
  const pharma = await card(page, (c, r) => { const rows = r.getElementById("pcat").querySelectorAll(".c-row"); return { n: rows.length, first: rows[0] ? rows[0].textContent : "", layer: !!(c.map.getLayer && c.map.getLayer("igor-cat-pt")) }; });
  check(pharma.n === 3 && /Ouvert|ouvert|Fermé|fermé|Ferme|ferme/.test(pharma.first) && pharma.layer, "Chercher : Pharmacies → la liste (état d'ouverture, distance) et les points sur la carte", JSON.stringify(pharma));
  await shot(page, "04-chercher");
  await card(page, (c, r) => r.getElementById("pcher").querySelector("[data-k=restaurant]").click());
  await page.waitForTimeout(800);
  const resto = await card(page, (c, r) => r.getElementById("pcat").querySelectorAll(".c-row").length);
  check(resto === 3, "Chercher : Restaurants → les lieux du service car_nearby", String(resto));
  await page.close();

  // 5. La fiche d'un lieu : les puces, Y aller · Appeler · Site · Garder · Partager ; Garder écrit dans le magasin du site.
  ({ page, errors } = await open({}));
  await card(page, (c) => c.placeVignette({ ll: [2.3498, 48.8544], props: { name: "Le Petit Zinc", subclass: "restaurant", class: "restaurant" } }));
  await page.waitForTimeout(2500);
  const fiche = await card(page, (c) => { const el = c._pick.getElement(); return { tiles: Array.from(el.querySelectorAll(".pv-a button")).filter((b) => !b.hidden && getComputedStyle(b).display !== "none").map((b) => b.querySelector("span").textContent), chips: el.querySelectorAll(".pv-chips .pv-chip, .pv-r > b, .pv-r > span").length }; });
  check(["Y aller", "Garder", "Partager"].every((t) => fiche.tiles.includes(t)) && fiche.tiles[0] === "Y aller", "La fiche : Y aller en tête, puis Garder et Partager", fiche.tiles.join(" · "));
  check(fiche.chips >= 2, "La fiche : les puces (note, prix, genre…)", String(fiche.chips));
  await shot(page, "05-fiche");
  await card(page, (c) => Array.from(c._pick.getElement().querySelectorAll(".pv-a button")).find((b) => b.querySelector("span").textContent === "Garder").click());
  await page.waitForTimeout(500);
  const kept = await page.evaluate(() => ({ calls: window.__site.calls.filter((x) => /saved/.test(x)), n: window.__site.saved.places.length, tile: Array.from(document.getElementById("x")._pick.getElement().querySelectorAll(".pv-a button")).map((b) => b.querySelector("span").textContent) }));
  check(kept.calls.includes("POST saved") && kept.n === 1 && kept.tile.includes("Gardé"), "Garder : le lieu va au magasin du site (POST …/saved) et la tuile devient « Gardé »", JSON.stringify(kept));
  await page.close();

  // 5 bis. Le lieu touché : la carte envoie des faits (jamais une consigne) ; rien à dire → pas de bulle ;
  // quelque chose à dire → la bulle d'Igor ; un site ancien (404) → l'ancienne phrase. Wikipédia par place/wiki.
  ({ page, errors } = await open({}));
  const touche = async (says) => {
    await card(page, (c) => c.closePick());
    await page.evaluate((v) => { const s = window.__site.says; s.lieu = v; s.bodies.length = 0; s.phrases.length = 0; }, says);
    await card(page, (c) => c.placeVignette({ ll: [2.3498, 48.8544], props: { id: "n77", name: "Le Petit Zinc", subclass: "restaurant", class: "restaurant" } }));
    await page.waitForTimeout(5200);
    return page.evaluate(() => { const s = window.__site.says, x = document.getElementById("x")._pick.getElement().querySelector(".pv-x"); return { shown: !x.hidden, text: x.textContent, bodies: s.bodies.slice(), phrases: s.phrases.length }; });
  };
  const rien = await touche("");
  const corps = rien.bodies[0] || {};
  check(rien.bodies.length === 1 && rien.phrases === 0 && !rien.shown, "Le lieu touché : Igor n'a rien à dire → aucune bulle, et l'ancienne phrase n'est pas demandée", JSON.stringify({ shown: rien.shown, text: rien.text, lieu: rien.bodies.length, phrases: rien.phrases }));
  check(corps.v === 1 && corps.id === "n77" && corps.nom === "Le Petit Zinc" && corps.sous_classe === "restaurant" && typeof corps.lat === "number" && Number.isInteger(corps.distance_m) && corps.mode === "car"
    && JSON.stringify(corps.fsq) === JSON.stringify({ note: 8.8, prix: 2, ouvert: true }) && !("question" in corps) && !("contexte" in corps)
    && Object.keys(corps).every((k) => ["v", "id", "nom", "sous_classe", "lat", "lon", "distance_m", "mode", "tags", "fsq", "web"].includes(k)),
    "Le lieu touché : la carte envoie des faits (nom, genre, distance, Foursquare), aucune consigne", JSON.stringify(corps));
  const dit = await touche("Il ferme dans vingt minutes.");
  check(dit.shown && /^Igor/.test(dit.text) && /Il ferme dans vingt minutes\./.test(dit.text) && dit.phrases === 0, "Le lieu touché : Igor a quelque chose à dire → sa bulle", JSON.stringify(dit.text));
  await shot(page, "05b-lieu-touche");
  const ancien = await touche(404);
  check(ancien.bodies.length === 1 && ancien.phrases === 1 && ancien.shown && /L'ancienne phrase\./.test(ancien.text), "Le lieu touché : un site sans cette route (404) → l'ancienne phrase d'Igor", JSON.stringify({ text: ancien.text, phrases: ancien.phrases }));
  await card(page, (c) => Array.from(c._pick.getElement().querySelectorAll("button")).find((b) => (b.querySelector("span") || {}).textContent === "Wikipédia").click());
  await page.waitForTimeout(400);
  const wiki = await page.evaluate(() => { const x = document.getElementById("x")._pick.getElement().querySelector(".pv-x"), a = x.querySelector("a"); return { text: x.textContent, href: a && a.getAttribute("href"), asked: window.__site.says.wikis.slice() }; });
  check(/^Wikipédia \(en anglais\) · Little Zinc/.test(wiki.text) && /A bistro\./.test(wiki.text) && wiki.href === "https://en.wikipedia.org/wiki/Little_Zinc" && /name=Le%20Petit%20Zinc/.test(wiki.asked[0] || ""),
    "Wikipédia : l'article vient de place/wiki ; pas en français → « Wikipédia (en anglais) »", JSON.stringify(wiki));
  await page.evaluate(() => { window.__site.says.wiki = { ok: true, lang: "fr", title: "Le Petit Zinc", url: "https://fr.wikipedia.org/wiki/Le_Petit_Zinc", extract: "Un bistrot.", repli: false }; });
  await card(page, (c) => Array.from(c._pick.getElement().querySelectorAll("button")).find((b) => (b.querySelector("span") || {}).textContent === "Wikipédia").click());
  await page.waitForTimeout(400);
  const wikiFr = await page.evaluate(() => document.getElementById("x")._pick.getElement().querySelector(".pv-x").textContent);
  check(/^Wikipédia · Le Petit Zinc/.test(wikiFr) && /Un bistrot\./.test(wikiFr), "Wikipédia : en français quand l'article existe", wikiFr);
  await page.close();

  // 6. Une gare : les lignes en pastilles, les passages, À pied · Garder · Partager.
  ({ page, errors } = await open({}));
  await card(page, (c) => c.placeVignette({ ll: [2.3498, 48.8544], props: { name: "La Défense", subclass: "station", class: "railway" } }));
  await page.waitForTimeout(2500);
  const gare = await card(page, (c) => { const el = c._pick.getElement(); return { pills: el.querySelectorAll(".pv-lines i").length, tiles: Array.from(el.querySelectorAll(".pv-a button")).filter((b) => !b.hidden && getComputedStyle(b).display !== "none").map((b) => b.querySelector("span").textContent) }; });
  check(gare.pills >= 2 && gare.tiles.join(",") === "À pied,Garder,Partager", "Une gare : les lignes en pastilles, et À pied · Garder · Partager", JSON.stringify(gare));
  await shot(page, "06-gare");
  await page.close();

  // 7. Mes trajets (par jour, la trace en miniature), puis le mode trajet.
  ({ page, errors } = await open({}));
  await card(page, (c, r) => r.getElementById("trips").click());
  await page.waitForTimeout(1500);
  const trajets = await card(page, (c, r) => { const p = r.getElementById("tpanel"); return { rows: p ? p.querySelectorAll(".t-row").length : 0, days: p ? p.querySelectorAll(".c-sec").length : 0, svg: p ? p.querySelectorAll(".t-row svg").length : 0 }; });
  check(trajets.rows === 3 && trajets.days >= 2 && trajets.svg >= 1, "Mes trajets : les trajets par jour, avec leur trace", JSON.stringify(trajets));
  await shot(page, "07-trajets");
  await card(page, (c) => c.recStart());
  await page.waitForTimeout(2200);
  const rec = await card(page, (c, r) => { const s = r.getElementById("trec"); return { sheet: !!s && !s.hidden, buttons: s ? Array.from(s.querySelectorAll("button")).map((b) => b.textContent.trim()) : [], recording: r.getElementById("card").classList.contains("recording") }; });
  check(rec.sheet && rec.recording && ["Recentrer", "Explorer", "Terminer"].every((t) => rec.buttons.some((b) => b.includes(t))), "Le mode trajet : vitesse, durée, distance, Recentrer · Explorer · Terminer", JSON.stringify(rec));
  await shot(page, "08-trajet-en-cours");
  await card(page, (c) => c.recStop());
  await page.close();

  // 8. Le guidage : le virage en haut, en bas l'arrivée, Voix, Arrêter et la barre du trajet.
  ({ page, errors } = await open({}));
  await fakeGuidance(page);
  await page.waitForTimeout(1200);
  const guide = await card(page, (c, r) => { const s = r.getElementById("gsheet"); return { sheet: !!s && !s.hidden, marks: s ? s.querySelectorAll(".gv-m").length : 0, nav: !r.querySelector(".nav").hidden, buttons: s ? Array.from(s.querySelectorAll("button")).map((b) => b.title || b.textContent.trim()).join(",") : "" }; });
  check(guide.sheet && guide.nav && guide.marks >= 4 && /Voix/.test(guide.buttons) && /Arrêter/.test(guide.buttons), "Le guidage (téléphone) : le virage, l'arrivée, Voix, Arrêter, la barre du trajet et ses repères", JSON.stringify(guide));
  await shot(page, "09-guidage");
  await page.close();

  // 9. L'autoradio : sans guidage, rien ne change ; en guidage, la barre du bas (1024×600 et 1280×720).
  for (const [w, h] of [[1024, 600], [1280, 720]]) {
    ({ page, errors } = await open({ width: w, height: h, config: { controls: "rail" } }));
    const before = await card(page, (c, r) => { const b = r.getElementById("gbar"); return !!b && getComputedStyle(b).display !== "none"; });
    await fakeGuidance(page);
    await page.waitForTimeout(1200);
    const rail = await card(page, (c, r) => { const b = r.getElementById("gbar"); const q = b && b.getBoundingClientRect(); return { bar: !!b && getComputedStyle(b).display !== "none", inside: !!q && q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight, marks: b ? b.querySelectorAll(".gv-m").length : 0, dock: !!r.getElementById("trips") }; });
    check(!before && rail.bar && rail.inside && rail.marks >= 4 && !rail.dock, "L'autoradio " + w + "×" + h + " : la barre du trajet en guidage seulement, dans l'écran", JSON.stringify({ before, ...rail }));
    check(!errors.length, "L'autoradio " + w + "×" + h + " : aucune erreur", errors.join(" | "));
    await shot(page, "10-autoradio-" + w + "x" + h);
    await page.close();
  }

  // 10. Dans Home Assistant (sans le site) : Garder reste dans ce navigateur, Mes trajets le dit.
  ({ page, errors } = await open({ site: false }));
  await card(page, (c) => c.placeVignette({ ll: [2.3498, 48.8544], props: { name: "Le Petit Zinc", subclass: "restaurant", class: "restaurant" } }));
  await page.waitForTimeout(1500);
  await card(page, (c) => Array.from(c._pick.getElement().querySelectorAll(".pv-a button")).find((b) => b.querySelector("span").textContent === "Garder").click());
  await page.waitForTimeout(400);
  await card(page, (c, r) => { c.closePick(); r.getElementById("trips").click(); });
  await page.waitForTimeout(600);
  const ha = await page.evaluate(() => ({ local: JSON.parse(localStorage.getItem("igor-gps-saved") || "{}").places?.length || 0, site: window.__site.calls.filter((x) => /saved/.test(x)).length, note: (document.getElementById("x").shadowRoot.querySelector("#tpanel .c-note") || {}).textContent || "" }));
  // Dans Home Assistant, ni « lieu » ni « place/wiki » : l'ancienne phrase d'Igor, comme avant.
  await card(page, (c) => { c.closePick(); c.placeVignette({ ll: [2.3498, 48.8544], props: { name: "Le Petit Zinc", subclass: "restaurant", class: "restaurant" } }); });
  await page.waitForTimeout(5200);
  const haLieu = await page.evaluate(() => ({ text: document.getElementById("x")._pick.getElement().querySelector(".pv-x").textContent, phrases: window.__site.says.phrases.length, lieu: window.__site.says.bodies.length }));
  check(haLieu.phrases >= 1 && haLieu.lieu === 0 && /L'ancienne phrase\./.test(haLieu.text), "Dans Home Assistant : la phrase d'Igor comme avant (pas de route « lieu »)", JSON.stringify(haLieu));
  await card(page, (c) => c.closePick());
  check(ha.local === 1 && ha.site === 0 && /site/.test(ha.note), "Dans Home Assistant : Garder reste dans le navigateur, Mes trajets renvoie au site", JSON.stringify(ha));
  // 11. Le second écran (display_only : le téléphone sous l'autoradio) : ni barre, ni feuille ajoutées.
  ({ page, errors } = await open({ config: { display_only: true } }));
  await fakeGuidance(page);
  await page.waitForTimeout(800);
  const dsp = await card(page, (c, r) => ["trips", "gsheet", "gbar", "vue3d"].filter((id) => { const e = r.getElementById(id); return e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0; }));
  check(!dsp.length, "Le second écran (display_only) : rien du croquis 59 n'y apparaît", dsp.join(","));
  await page.close();

  const all = errLists.flat();
  check(!all.length, "Explorer (téléphone, autoradio, site et Home Assistant) : aucune erreur", all.join(" | "));
  await page.close();
}
