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
};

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
    entetes: [], agirs: [], agir: opts.agir || null, meteo: opts.meteo || null, meteos: [],
  };
  const context = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, hasTouch: false });
  const page = await context.newPage();
  page.on("pageerror", (e) => { console.log("ERREUR DE LA PAGE : " + e.message); site.erreurs = (site.erreurs || 0) + 1; });
  page.on("dialog", (d) => { site.dialogues = (site.dialogues || 0) + 1; d.dismiss(); });
  if (opts.horloge) await page.clock.install({ time: opts.horloge });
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
    if (p === "/site/app/mur/renouveler" && m === "POST") { site.renouvellements++; return route.fulfill({ status: site.renouveler, body: "" }); }
    if (p === "/site/app/mur/api/toile/etat") return json(site.etat);
    if (p === "/site/app/mur/api/toile/compteur") return json(site.compteur);
    if (p === "/site/app/mur/api/toile/touche" && m === "POST") { site.touches++; return json({ ok: true }); }
    if (p === "/site/app/mur/api/toile/demander" && m === "POST") {
      site.demandes.push(JSON.parse(route.request().postData() || "{}"));
      site.entetes.push(route.request().headers());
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
    if (p === "/site/app/mur/api/states") return json(Object.values(opts.states || ETATS_MAISON));
    if (p === "/site/app/mur/api/me") return json({ user: "", name: "mur", role: "mur" });
    if (p === "/site/app/mur/api/dashboard/igor-mur") return json({ views: [{ path: "veille", cards: [{ type: "custom:igor-standby-card", glance: [{ entity: "weather.maison", name: "Dehors" }, { entity: "sensor.dedans", name: "Dedans" }], calm: "Tout va bien à la maison." }] }] });
    // Les prévisions de la météo (weather.get_forecasts), par la porte du mur ou l'ancienne base de site-hass.js.
    if ((p === "/site/app/mur/api/service" || p === "/site/api/service") && m === "POST") {
      const b = JSON.parse(route.request().postData() || "{}");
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
      return json(site.son);
    }
    // Des routes de plus, propres à un essai (B2 : musique, bureau, pages…) : (chemin, méthode, corps, url) → [statut, corps] | undefined.
    if (opts.routes && p.startsWith("/site/app/mur/api/")) {
      const corps = m === "GET" ? null : JSON.parse(route.request().postData() || "{}");
      const r = opts.routes(p.slice("/site/app/mur/api".length), m, corps, url);
      if (r) return r[2] ? route.fulfill({ status: r[0], contentType: r[2], body: r[1] }) : json(r[1], r[0]);
    }
    if (p.startsWith("/site/app/mur/api/")) return json({ error: "inconnu" }, 404);
    return route.fulfill({ status: 404, body: "" });
  });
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
export async function accueil(page) {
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
