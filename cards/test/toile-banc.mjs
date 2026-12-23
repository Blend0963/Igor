// Banc commun des essais de la toile du mur (toile.mjs, toile-pieces.mjs, toile-clavier.mjs).
// La vraie page (public/site/mur-toile.html), le vrai paquet de cartes et le vrai site-hass.js,
// servis sous une fausse adresse ; les réponses du site (état de la toile, compteur, états de
// la maison, demande à Igor) sont simulées et modifiables pendant l'essai.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.resolve(ici, "../..");
export const SORTIE = path.join(ici, "sortie");
const FRONT = path.join(racine, "nives/rootfs/opt/nives/frontend");
const PAGE = path.join(racine, "server/src/home-mind-server/public/site/mur-toile.html");
const SITE_HASS = path.join(racine, "server/src/home-mind-server/public/site/site-hass.js");
export const ORIGINE = "http://mur.test";
// Le vrai moteur de carte (mapbox-gl, `npm install` dans cards/) pour les essais de l'Explorer (`carte: true`),
// et les vrais pictogrammes (@mdi/js du serveur) ; absents, un essai qui en a besoin le dit.
let mapboxDist = null, mdi = null;
try { mapboxDist = path.dirname(require.resolve("mapbox-gl/dist/mapbox-gl.js")); } catch (e) { /* sans moteur */ }
try { mdi = createRequire(path.join(racine, "server/src/home-mind-server/package.json"))("@mdi/js"); } catch (e) { /* un tracé de remplacement */ }
export const MOTEUR_CARTE = !!mapboxDist;
// Chromium doit dessiner du WebGL sans carte graphique (comme cards/test/banc.mjs).
export const ARGS_CARTE = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const STYLE_BANC = { version: 8, name: "banc", glyphs: "mapbox://fonts/mapbox/{fontstack}/{range}.pbf", sources: {}, layers: [{ id: "fond", type: "background", paint: { "background-color": "#1b2a4a" } }] };
// Le Nginx devant le mur : sous …/api/, des segments [A-Za-z0-9_-] séparés par des points isolés (ni « % » ni
// « : » dans le chemin) ; dans la partie ?…, seulement [A-Za-z0-9_.~%=&+,:-]. Le reste : 404, comme en vrai.
const CHEMIN_NGINX = /^(\/[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*)+\/?$/, QUERY_NGINX = /^[A-Za-z0-9_.~%=&+,:-]*$/;
function traceIcone(nom) {
  const m = /^([a-z]+)[:.]([a-z0-9-]+)$/.exec(nom);
  if (!m || m[1] !== "mdi") return null;
  if (!mdi) return "M3 3H21V21H3Z";
  return mdi["mdi" + m[2].split("-").map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join("")] || null;
}

export function playwright() {
  try { return require("playwright"); } catch (e) {
    console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium");
    process.exit(2);
  }
}

let echecs = 0;
export const check = (nom, ok) => { console.log((ok ? "OK      " : "ÉCHEC   ") + nom); if (!ok) echecs++; };
export const bilan = () => { console.log(echecs ? `\n${echecs} ÉCHEC` : "\nTout passe."); return echecs; };

const st = (state, attributes = {}) => ({ entity_id: "", state, attributes, last_changed: new Date().toISOString() });
export const ETATS_MAISON = {
  "weather.maison": { ...st("partlycloudy", { temperature: 9, friendly_name: "Maison" }), entity_id: "weather.maison" },
  "sensor.dedans": { ...st("20.5", { unit_of_measurement: "°C" }), entity_id: "sensor.dedans" },
  "binary_sensor.igor_cle": { ...st("on"), entity_id: "binary_sensor.igor_cle" },
  "zone.home": { ...st("0", { latitude: 45.76, longitude: 4.84, friendly_name: "Maison" }), entity_id: "zone.home" },
};

// Un logement inventé pour la maquette (croquis 193) : deux pièces, une cloison, une fenêtre en haut. Jamais un vrai plan ici.
export const PLAN_ESSAI = {
  v: 1, cadre: [100, 100, 900, 1300], hauteur: 118,
  murs: [[100, 100, 146, 1300], [854, 100, 900, 1300], [146, 100, 300, 146], [700, 100, 854, 146], [146, 1254, 854, 1300], [146, 700, 500, 740], [640, 700, 854, 740]],
  fenetre: [300, 100, 700, 146], plante: [780, 220],
  meubles: [{ nom: "Canapé", boites: [[330, 330, 390, 610, 0, 74, 1], [390, 340, 490, 600, 0, 42, 1.12]] }, { nom: "Table", boites: [[560, 900, 740, 1060, 62, 72, 1.3], [570, 910, 580, 920, 0, 62, 0.9]] }, { nom: "Évier", fixe: true, boites: [[150, 744, 300, 830, 0, 78, 0.8]] }],
  pieces: [{ nom: "chambre", boite: [146, 740, 854, 1254] }, { nom: "séjour", boite: [146, 146, 854, 740] }],
  emplacements: {},
};
// Ce que rend le site (site/mur/plan.ts) : `planMaison` (rien : pas de plan), `appareilsPlan` (sinon, ceux de la Maison).
const PLACABLES = /^(light|switch|fan|cover|media_player|climate|humidifier|vacuum)$/;

// Ouvre la page du mur. `site` : l'état simulé du site, modifiable ensuite (site.etat = …).
export async function ouvrirMur(browser, opts = {}) {
  const site = {
    etat: opts.etat || { mode: "veille", version: 1 },
    compteur: opts.compteur || { aujourdhui: 12, plafond: 200, estimation_centimes: 2.4 },
    plan: opts.plan || null, // réponse de POST /toile/demander
    muet: false,             // le site ne répond plus (réseau coupé)
    renouveler: 204,
    demandes: [], touches: 0, renouvellements: 0,
    // Le son de la maison (/son) : un état du contrat, ou rien (404 : pas de bouton) ; les gestes reçus.
    son: opts.son || null, sonGestes: [],
    // Les pièces d'Igor : en-têtes reçus par /toile/demander, touchers de /pieces/agir et leur réponse
    // (une fonction du corps reçu → [statut, corps]), la météo d'un lieu (/toile/meteo).
    perso: {}, putsPerso: 0,
    entetes: [], agirs: [], agir: opts.agir || null, meteo: opts.meteo || null, meteos: [],
    // Écrans du mur (B1) : l'accueil, la maison, les Récents, les passages, les lieux d'igor-geo, les envois.
    accueil: opts.accueil || ACCUEIL, maison: opts.maison || MAISON, recents: opts.recents || [], passages: opts.passages || PASSAGES,
    lieux: opts.lieux || LIEUX, envois: [], rouverts: [], gestesRecents: [], services: [],
    geo: opts.geo || null, geoAppels: [],
    planMaison: opts.planMaison ? JSON.parse(JSON.stringify(opts.planMaison)) : null, planRev: "rev1", planModifiable: opts.planModifiable !== false, planEcrits: [], planStatut: 200, appareilsPlan: opts.appareilsPlan || null,
    // Ce que le Nginx du mur aurait refusé (chemin ou paramètres), les pictogrammes demandés, les fenêtres ouvertes.
    refusNginx: [], icones: [], fenetres: 0, dehors: [],
  };
  const context = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: opts.echelle || 1, hasTouch: !!opts.tactile });
  const page = await context.newPage();
  page.on("pageerror", (e) => { console.log("ERREUR DE LA PAGE : " + e.message); site.erreurs = (site.erreurs || 0) + 1; });
  page.on("dialog", (d) => { site.dialogues = (site.dialogues || 0) + 1; d.dismiss(); });
  context.on("page", (autre) => { if (autre !== page) { site.fenetres++; autre.close().catch(() => {}); } });
  if (opts.horloge) await page.clock.install({ time: opts.horloge });
  // Un script de l'essai, lancé avant la page (une fausse géolocalisation, par exemple).
  if (opts.init) await page.addInitScript(opts.init);
  // Rien ne sort du banc : toute adresse extérieure est coupée et notée (la carte en demande à OpenStreetMap, etc.).
  await context.route((u) => u.origin !== ORIGINE, (route) => { site.dehors.push(new URL(route.request().url()).hostname); return route.abort(); });
  // Le moteur de carte de Mapbox, servi depuis cards/node_modules ; un style vide tient lieu du sien.
  await page.route(/^https:\/\/[a-z0-9.-]*mapbox\.com\//, (route) => {
    const u = new URL(route.request().url());
    const m = /^\/mapbox-gl-js\/v[\d.]+\/(mapbox-gl\.(?:js|css))$/.exec(u.pathname);
    if (mapboxDist && u.hostname === "api.mapbox.com" && m) return route.fulfill({ path: path.join(mapboxDist, m[1]) });
    if (u.hostname === "api.mapbox.com" && u.pathname.startsWith("/styles/")) return route.fulfill({ json: STYLE_BANC });
    return route.fulfill({ status: 204, body: "" });
  });
  await page.route(ORIGINE + "/**", async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname, m = route.request().method();
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (p === "/site/app/mur/" ) return route.fulfill({ contentType: "text/html", body: readFileSync(PAGE, "utf8") });
    if (p === "/site/app/mur/cartes.js") return route.fulfill({ contentType: "text/javascript", body: readFileSync(path.join(FRONT, "igor-wall.js"), "utf8") });
    if (p === "/site/app/mur/site-hass.js") return route.fulfill({ contentType: "text/javascript", body: readFileSync(SITE_HASS, "utf8") });
    if (p.startsWith("/site/app/mur/fonts/")) {
      const f = path.join(FRONT, "fonts", path.basename(p));
      return existsSync(f) ? route.fulfill({ contentType: "font/woff2", body: readFileSync(f) }) : route.fulfill({ status: 404, body: "" });
    }
    if (p === "/site/app/mur/ouvrir") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>ouvrir</title><p>ouvrir</p>" });
    if (site.muet) return route.abort("failed");
    if (p.startsWith("/site/app/mur/api/")) {
      const brut = route.request().url().slice(ORIGINE.length), q = brut.indexOf("?");
      const chemin = (q < 0 ? brut : brut.slice(0, q)).slice("/site/app/mur/api".length), query = q < 0 ? "" : brut.slice(q + 1);
      if (!CHEMIN_NGINX.test(chemin) || !QUERY_NGINX.test(query)) { site.refusNginx.push(brut); return route.fulfill({ status: 404, body: "" }); }
    }
    // Les pictogrammes : la route du site (router.ts, /icon/:name), « mdi.close » pour « mdi:close ».
    if (p.startsWith("/site/app/mur/api/icon/")) {
      const nom = p.slice("/site/app/mur/api/icon/".length), d = traceIcone(nom);
      site.icones.push(nom);
      return d && !site.sansIcones ? json({ path: d }) : json({ error: "not found" }, 404);
    }
    // La carte (igor-gps-card) : son jeton public vient du service de la carte ; ici un faux, le style est simulé.
    if (p === "/site/app/mur/api/geo/mapbox" && opts.carte) return json({ ok: true, token: "pk.banc", style: "mapbox://styles/mapbox/standard" });
    if (p === "/site/app/mur/renouveler" && m === "POST") { site.renouvellements++; return route.fulfill({ status: site.renouveler, body: "" }); }
    if (p === "/site/app/mur/api/toile/etat") return json(site.etat);
    if (p === "/site/app/mur/api/toile/compteur") return json(site.compteur);
    if (p === "/site/app/mur/api/toile/touche" && m === "POST") { site.touches++; return json({ ok: true }); }
    if (p === "/site/app/mur/api/toile/demander" && m === "POST") {
      site.demandes.push(JSON.parse(route.request().postData() || "{}"));
      site.entetes.push(route.request().headers());
      // Un essai peut décider de la réponse : site.repondre(corps) → [statut, corps, attente en ms] ; "coupe" coupe le réseau.
      if (site.repondre) {
        const r = await site.repondre(site.demandes[site.demandes.length - 1]);
        if (r === "coupe") return route.abort("failed");
        if (r[2]) await new Promise((ok) => setTimeout(ok, r[2]));
        // Comme le vrai site : le plan rendu est aussi publié (GET /toile/etat).
        if (r[0] === 200 && r[1] && r[1].plan) site.etat = { mode: "toile", version: (site.etat.version || 0) + 1, plan: r[1].plan };
        return json(r[1], r[0]).catch(() => {});
      }
      return site.plan ? json({ plan: site.plan }) : json({ error: "non" }, 500);
    }
    if (p === "/site/app/mur/api/pieces/agir" && m === "POST" && site.agir) {
      const b = JSON.parse(route.request().postData() || "{}");
      site.agirs.push([b, route.request().headers()["x-igor-site"] || ""]);
      const [status, corps] = site.agir(b);
      return json(corps, status);
    }
    if (p === "/site/app/mur/api/toile/meteo" && m === "GET" && site.meteo) {
      site.meteos.push(url.searchParams.get("lieu"));
      return json(site.meteo);
    }
    // La liste de mots du clavier (comme GET /toile/mots du site).
    if (p === "/site/app/mur/api/toile/mots") return route.fulfill({ status: 200, contentType: "text/plain; charset=utf-8", body: readFileSync(fileURLToPath(new URL("../../server/src/home-mind-server/public/site/mur-mots-fr.txt", import.meta.url)), "utf8") });
    // Écrans du mur (B1).
    if (p === "/site/app/mur/api/toile/accueil") return json(site.accueil);
    if (p === "/site/app/mur/api/toile/passages") return json(site.passages);
    // La Maison personnalisée (0.90.2) : le serveur applique les choix (site.perso) ; « masqueDefaut » / « ligneDefaut » = les défauts du serveur.
    if (p === "/site/app/mur/api/toile/maison/perso") {
      if (m === "PUT") { site.perso = JSON.parse(route.request().postData() || "{}").perso || {}; site.putsPerso++; return json({ perso: site.perso }); }
      return json({ perso: site.perso });
    }
    const modif = new URL(route.request().url()).searchParams.get("modifier") === "1";
    const perso = (a) => { const c = site.perso[a.entite] || {}, masque = c.masque ?? a.masqueDefaut ?? false; return { ...a, nom: c.nom ?? a.nom, masque, ligne: c.ligne ?? a.ligneDefaut ?? true }; };
    const vue = (l) => l.map(perso).filter((a) => modif || !a.masque).map(({ masqueDefaut, ligneDefaut, ...a }) => a);
    if (p === "/site/app/mur/api/toile/maison") return json({ pieces: site.maison.pieces.map(({ id, nom, appareils, temperature }) => ({ id, nom, ...(temperature === undefined ? {} : { temperature }), appareils: vue(appareils).map(({ jetons, ...a }) => a) })).filter((x) => x.appareils.length), reseau: !!site.maison.reseau });
    if (p.startsWith("/site/app/mur/api/toile/maison/")) {
      const id = p.slice("/site/app/mur/api/toile/maison/".length);
      const d = id === "reseau" ? site.maison.reseau : site.maison.pieces.find((x) => x.id === id);
      return d ? json({ groupes: {}, ...d, ...(id === "reseau" ? {} : { appareils: vue(d.appareils) }) }) : json({ error: "pièce inconnue" }, 404);
    }
    if (p === "/site/app/mur/api/toile/plan") {
      if (m !== "PUT") return json(site.planMaison ? { plan: site.planMaison, rev: site.planRev, modifiable: site.planModifiable } : { plan: null, modifiable: false });
      const b = JSON.parse(route.request().postData() || "{}");
      site.planEcrits.push([b, route.request().headers()["x-igor-site"] || ""]);
      if (site.planStatut !== 200) return json({ error: "non" }, site.planStatut);
      site.planMaison.emplacements = b.emplacements; site.planRev += "x";
      site.planMaison.meubles.forEach((x, i) => x.boites.forEach((c, k) => b.meubles[i][k].forEach((n, j) => { c[j] = n; })));
      return json({ ok: true, rev: site.planRev });
    }
    if (p === "/site/app/mur/api/toile/plan/appareils") {
      const vus = new Set();
      return json({ appareils: [...(site.appareilsPlan || site.maison.pieces.flatMap((x) => vue(x.appareils))).filter((a) => PLACABLES.test(a.domaine) && !vus.has(a.entite) && vus.add(a.entite)), { entite: "igor.voix", nom: "Voix d'Igor", domaine: "igor", etat: "on" }] });
    }
    if (p === "/site/app/mur/api/toile/recents") return json({ recents: site.recents });
    if (p.startsWith("/site/app/mur/api/toile/recents/") && m === "POST") {
      const b = JSON.parse(route.request().postData() || "{}"), quoi = p.slice("/site/app/mur/api/toile/recents/".length);
      site.gestesRecents.push([quoi, b]);
      if (quoi === "rouvrir") { site.rouverts.push(b.id); const r = site.recents.find((x) => x.id === b.id); return r ? json({ plan: { v: 1, phrase: r.phrase, pieces: [{ id: "pAAAAAAAAAA", type: "texte", sorte: "native", ref: { texte: "Rouvert sans Mistral." }, donnees: {} }], suite: [], niveau: 2, raison: "rouvert" } }) : json({ error: "inconnu" }, 404); }
      if (quoi === "epingle") { site.recents = site.recents.map((x) => (x.id === b.id ? { ...x, epingle: b.oui } : x)); return json({ ok: true }); }
      if (quoi === "oublier") { site.recents = site.recents.filter((x) => x.id !== b.id); return json({ ok: true }); }
    }
    if (p === "/site/app/mur/api/toile/envoyer" && m === "POST") { site.envois.push(JSON.parse(route.request().postData() || "{}")); return json({ ok: true, telephones: 1 }); }
    // igor-geo par la porte du mur : une fonction de l'essai (chemin après …/geo/, paramètres, méthode, corps) → [statut, corps].
    if (p.startsWith("/site/app/mur/api/geo/") && site.geo) {
      const b = m === "POST" ? JSON.parse(route.request().postData() || "{}") : null;
      site.geoAppels.push({ chemin: p.slice("/site/app/mur/api/geo/".length), q: url.search, m, b, site: route.request().headers()["x-igor-site"] || "" });
      const r = site.geo(p.slice("/site/app/mur/api/geo/".length), url.searchParams, m, b);
      if (r) return json(r[1], r[0]);
    }
    if (p === "/site/app/mur/api/geo/places/near") return json({ ok: true, library: "ready", places: site.lieux });
    if (p === "/site/app/mur/api/states") return site.statesPanne ? json({ error: "home assistant unavailable" }, 502) : json(Object.values(site.states || opts.states || ETATS_MAISON));
    if (p === "/site/app/mur/api/me") return json({ user: "", name: "mur", role: "mur" });
    if (p === "/site/app/mur/api/dashboard/igor-mur") return json({ views: [{ path: "veille", cards: [{ type: "custom:igor-standby-card", glance: [{ entity: "weather.maison", name: "Dehors" }, { entity: "sensor.dedans", name: "Dedans" }], calm: "Tout va bien à la maison." }] }] });
    // Les prévisions de la météo (weather.get_forecasts), par la porte du mur ou l'ancienne base de site-hass.js.
    if ((p === "/site/app/mur/api/service" || p === "/site/api/service") && m === "POST") {
      const b = JSON.parse(route.request().postData() || "{}");
      // Écrans du mur (B1) : une action lourde par /service demande une confirmation (409), comme au serveur.
      if (b.service === "lock.unlock") { site.services.push(b); return b.confirme ? json({ ok: true }) : json({ ok: false, confirmer: "Ouvrir la serrure ?" }, 409); }
      if (b.service !== "weather.get_forecasts") return json({ error: "non" }, 403);
      const t0 = new Date(); t0.setMinutes(0, 0, 0);
      const horaire = b.data && b.data.type === "hourly";
      const temps = [4, 5, 7, 9, 10, 9, 8, 7, 6, 6, 5, 5];
      const ciel = ["partlycloudy", "partlycloudy", "sunny", "sunny", "partlycloudy", "cloudy", "rainy", "rainy", "cloudy", "cloudy", "clear-night", "clear-night"];
      const forecast = horaire
        ? temps.map((t, i) => ({ datetime: new Date(+t0 + (i + 1) * 3600000).toISOString(), temperature: t, condition: ciel[i], precipitation_probability: [0, 0, 5, 5, 10, 30, 70, 80, 40, 20, 5, 0][i] }))
        : [9, 7, 11, 6, 8].map((t, i) => ({ datetime: new Date(+t0 + i * 86400000).toISOString(), temperature: t, templow: t - 6, condition: ["partlycloudy", "rainy", "sunny", "cloudy", "partlycloudy"][i], precipitation_probability: [10, 80, 0, 30, 20][i] }));
      return json({ response: { [b.entity_id]: { forecast } } });
    }
    if (p === "/site/app/mur/api/son" && m === "GET" && site.son) return json(site.son);
    if (p.startsWith("/site/app/mur/api/son/") && m === "POST" && site.son) {
      const b = JSON.parse(route.request().postData() || "{}"), quoi = p.slice("/site/app/mur/api/son/".length);
      site.sonGestes.push([quoi, b, route.request().headers()["x-igor-site"] || ""]);
      if (quoi === "volume" && b.cible === "general") site.son = { ...site.son, general: { ...site.son.general, volume: b.volume } };
      if (quoi === "volume" && b.cible === "tele") site.son = { ...site.son, tele: { volume: b.volume } };
      if (quoi === "muet") site.son = { ...site.son, general: { ...site.son.general, muet: b.muet } };
      if (quoi === "bluetooth" && site.son.bluetooth.appareils) {
        const bt = site.son.bluetooth;
        if (b.action === "connecter") site.son = { ...site.son, general: { ...site.son.general, sortie: "casque" }, bluetooth: { ...bt, appareil: bt.appareils.find((a) => a.mac === b.appareil)?.nom ?? null, appareils: bt.appareils.map((a) => ({ ...a, connecte: a.mac === b.appareil })) } };
        if (b.action === "enceintes" || b.action === "casque") site.son = { ...site.son, general: { ...site.son.general, sortie: b.action } };
        if (b.action === "deconnecter") site.son = { ...site.son, general: { ...site.son.general, sortie: "enceintes" }, bluetooth: { ...bt, appareil: null, appareils: bt.appareils.map((a) => ({ ...a, connecte: false })) } };
        // L'appli Bluetooth (18 déc.) : rechercher, appairer, oublier, qualité musique.
        if (b.action === "rechercher") site.son = { ...site.son, bluetooth: { ...bt, recherche: true, trouves: [{ mac: "00:11:22:33:44:66", nom: "Enceinte d'essai", signal: -58 }] } };
        if (b.action === "appairer") site.son = { ...site.son, general: { ...site.son.general, sortie: "casque" }, bluetooth: { ...bt, recherche: false, trouves: [], qualite: { profil: "musique", codec: "AAC" },
          appareils: [...bt.appareils.map((a) => ({ ...a, connecte: false })), { mac: b.appareil, nom: "Enceinte d'essai", connecte: true }] } };
        if (b.action === "musique") site.son = { ...site.son, bluetooth: { ...bt, qualite: { profil: "musique", codec: "AAC" } } };
        if (b.action === "oublier") site.son = { ...site.son, bluetooth: { ...bt, appareils: bt.appareils.filter((a) => a.mac !== b.appareil) } };
      }
      return json(site.son);
    }
    // Des routes de plus, propres à un essai (B2 : musique, bureau, pages…) : (chemin, méthode, corps, url) → [statut, corps] | undefined.
    if (opts.routes && p.startsWith("/site/app/mur/api/")) {
      const corps = m === "GET" ? null : JSON.parse(route.request().postData() || "{}");
      const r = opts.routes(p.slice("/site/app/mur/api".length), m, corps, url);
      if (r && r[3]) await new Promise((fin) => setTimeout(fin, r[3]));
      if (r) return r[2] ? route.fulfill({ status: r[0], contentType: r[2], body: r[1] }) : json(r[1], r[0]);
    }
    if (p === "/site/app/mur/api/toile/options") return json({ options: opts.options || { entite: "scene.cinema", titre: "Maison", etat: "", faits: [], groupes: [{ genre: "boutons", libelle: "Lancer", boutons: [{ libelle: "Lancer", jeton: "L".repeat(22) }] }] } });
    if (p.startsWith("/site/app/mur/api/")) return json({ error: "inconnu" }, 404);
    return route.fulfill({ status: 404, body: "" });
  });
  if (opts.stockage) await page.addInitScript((kv) => { for (const k in kv) localStorage.setItem(k, kv[k]); }, opts.stockage);
  await page.goto(ORIGINE + "/site/app/mur/");
  return { page, site, context };
}

// Le mode affiché par la toile (attribut data-mode de <igor-toile>).
export const mode = (page) => page.evaluate(() => document.querySelector("igor-toile").dataset.mode);
// Une requête dans l'ombre de la toile : texte, nombre, boîte.
export const dansToile = (page, fn, arg) => page.evaluate(([f, a]) => { const r = document.querySelector("igor-toile").shadowRoot; return new Function("r", "a", "return (" + f + ")(r, a)")(r, a); }, [fn.toString(), arg]);
// Le centre d'un élément de la toile, pour un vrai toucher (page.mouse) qui passe par le test de collision.
export async function centre(page, fn, arg) {
  const b = await dansToile(page, `(r, a) => { const e = (${fn.toString()})(r, a); if (!e) return null; const x = e.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2, w: x.width, h: x.height }; }`, arg);
  return b;
}
export async function toucher(page, fn, arg) {
  // Croquis 193 : la cloche, le micro, le téléphone et « Éteindre l'écran » sont au bas de l'accueil quand la barre ne les
  // montre pas ; l'essai les touche là, comme on le ferait.
  const range = await dansToile(page, `(r, a) => { const e = (${fn.toString()})(r, a); const b = e && e.closest(".barre > .gauche > button"); if (!b || b.getBoundingClientRect().width) return null; const c = ["cloche", "sourdine", "telephone", "veille"].find((x) => b.classList.contains(x)); return c && r.querySelector('.du-mur [data-pour=' + c + ']') ? c : null; }`, arg);
  if (range) return toucher(page, (r, c) => r.querySelector(".du-mur [data-pour=" + c + "]"), range);
  // Les écrans défilent d'un bloc (0.90.2) : un bouton sous la barre du bas est d'abord amené à l'écran, comme au doigt.
  await dansToile(page, `(r, a) => { const e = (${fn.toString()})(r, a); if (!e) return; const x = e.getBoundingClientRect(); if (x.bottom > window.innerHeight - 170) { e.scrollIntoView({ block: "center" }); const c = r.querySelector(".ecrans"); if (c) c.scrollTop = 0; } }`, arg);
  await page.waitForTimeout(60);
  const b = await centre(page, fn, arg);
  if (!b) throw new Error("rien à toucher : " + fn.toString());
  await page.mouse.click(b.x, b.y);
  return b;
}
// Attendre qu'une condition sur la page devienne vraie (ou échouer sans planter l'essai).
export async function attendre(page, fn, ms = 4000) {
  try { await page.waitForFunction(fn, null, { timeout: ms }); return true; } catch (e) { return false; }
}
// Avec une horloge simulée : avancer le temps par petits pas, en laissant les réponses du site arriver.
export async function avancer(page, ms, pas = 1000) {
  for (let t = 0; t < ms; t += pas) { await page.clock.runFor(Math.min(pas, ms - t)); await page.waitForTimeout(30); }
}
export async function capture(page, nom) {
  await page.screenshot({ path: path.join(SORTIE, nom) });
}

// Le geste « Accueil » : un seul vrai toucher sur le bouton, qui doit ramener la veille.
// Pendant qu'on écrit à Igor, le champ occupe toute la barre (demande du 23 décembre 2026) : sa croix la rend d'abord.
export async function accueil(page) {
  if (await dansToile(page, "(r) => !r.querySelector('.demander').hidden")) { await toucher(page, (r) => r.querySelector(".demander .fermer-demande")); await page.waitForTimeout(650); }
  await toucher(page, (r) => r.querySelector(".barre .accueil"));
}

export const PLAN_DEUX = {
  phrase: "Voici vos abonnements, et la météo.",
  niveau: 2, raison: "composé par Mistral",
  pieces: [
    { type: "tableau", titre: "Abonnements · par mois", colonnes: ["Service", "Catégorie", "Prix", "Depuis"], lignes: [
      ["Internet", "Maison", "39,99 €", 2021], ["Électricité (part fixe)", "Maison", "16,20 €", 2019], ["Musique", "Loisirs", "11,99 €", 2022],
      ["Mistral", "Igor", "4,00 €", 2026], ["Nom de domaine", "Igor", "1,25 €", 2025]] },
    { type: "meteo" },
  ],
};

// ----- Écrans du mur (B1) : les données simulées -----
const T0 = Date.now();
export const ACCUEIL = {
  a: T0,
  agenda: [{ titre: "Dentiste", debut: T0 + 2 * 3600000, journee: false }, { titre: "Anniversaire de Léa", debut: T0, journee: true }],
  allumes: { n: 2, jeton: "J".repeat(22) },
  epingles: [{ id: "00000000-0000-4000-8000-000000000001", question: "La météo de la semaine", phrase: "Voici la semaine.", pieces: [{ type: "meteo" }] }],
  envoyer: true,
  nuit: { active: false, eteindre: false, restes: [] },
};
export const PASSAGES = { etat: "ok", arret: { nom: "Gare Centre", sorte: "station" }, departs: [{ mode: "bus", ligne: "4", direction: "Hôtel de ville", min: 3, retard: 2, couleur: "#B5427F", texte: "#FFFFFF" }, { mode: "tram", ligne: "T1", direction: "Campus", min: 7 }, { mode: "train", ligne: "TER", direction: "Nord", min: 14 }] };
const J = (c) => c.repeat(22);
export const MAISON = {
  pieces: [
    { id: "salon", nom: "Salon", appareils: [
      { entite: "light.salon", nom: "Plafonnier", domaine: "light", etat: "on", onglet: "lumieres", niveau: 60, jetons: { basculer: J("a"), n30: J("b"), n60: J("c"), n100: J("d") } },
      { entite: "light.lampe", nom: "Lampe", domaine: "light", etat: "off", onglet: "lumieres", jetons: { basculer: J("e"), n30: J("f"), n60: J("g"), n100: J("h") } },
      { entite: "cover.salon", nom: "Volet", domaine: "cover", etat: "open", onglet: "volets", niveau: 100, jetons: { ouvrir: J("i"), fermer: J("k"), stop: J("l") } },
      { entite: "media_player.tele", nom: "Télé", domaine: "media_player", etat: "playing", onglet: "tele", niveau: 30, jetons: { basculer: J("m"), lecture: J("n"), plus: J("o"), moins: J("p") } },
    ], groupes: { lumieresEteindre: J("q"), lumieresAllumer: J("r"), lumieresTrente: J("s"), voletsOuvrir: J("t"), voletsFermer: J("u") } },
    { id: "entree", nom: "Entrée", appareils: [
      { entite: "lock.entree", nom: "Serrure", domaine: "lock", etat: "locked", onglet: "securite", jetons: { verrouiller: J("v"), deverrouiller: J("w") } },
      { entite: "alarm_control_panel.maison", nom: "Alarme", domaine: "alarm_control_panel", etat: "disarmed", onglet: "securite", jetons: { armer: J("x"), desarmer: J("y") } },
    ] },
  ],
  reseau: { id: "reseau", nom: "Réseau et home lab", appareils: [
    { entite: "sensor.opnsense_wan", nom: "Débit WAN", domaine: "sensor", etat: "184", unite: "Mb/s", onglet: "reseau", jetons: {} },
    { entite: "button.vm_101_reboot", nom: "Redémarrer la VM 101", domaine: "button", etat: "unknown", onglet: "reseau", jetons: { appuyer: J("z") } },
  ], groupes: {} },
};
export const LIEUX = [
  { id: "1", name: "Boulangerie du Marché", subclass: "bakery", lat: 45.7601, lon: 4.8401 },
  { id: "2", name: "Pharmacie Centrale", subclass: "pharmacy", lat: 45.7612, lon: 4.8419 },
];
export const RECENTS = [
  { id: "00000000-0000-4000-8000-000000000001", a: T0 - 3600000, question: "La météo de la semaine", phrase: "Voici la semaine.", epingle: true, pieces: [{ type: "meteo" }] },
  { id: "00000000-0000-4000-8000-000000000002", a: T0 - 86400000, question: "Les passages du bus", phrase: "Les prochains bus.", epingle: false, pieces: [{ type: "passages", titre: "Gare Centre" }] },
];
