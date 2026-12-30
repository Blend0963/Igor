// Essai du bloc de ville de l'Explorer du mur (croquis 196) dans le vrai mapbox-gl, sur des tuiles inventées au format
// de mapbox-streets-v8 (explorer-tuiles.mjs). Sans jeton : cela prouve la caméra, le dessin, la page et les pannes,
// pas les vraies données de Mapbox ni la vitesse sur l'ordinateur du mur.
//   node cards/test/toile-explorer-bloc.mjs      Captures : cards/test/sortie/bloc-*.png
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, accueil, MOTEUR_CARTE, ARGS_CARTE } from "./toile-banc.mjs";
import { DISPO, ville, servir } from "./explorer-tuiles.mjs";
if (!MOTEUR_CARTE || !DISPO) { console.log("mapbox-gl absent (npm install dans cards/) : essai non lancé."); process.exit(2); }
const { chromium } = playwright();
const browser = await chromium.launch({ args: ARGS_CARTE });
const tuile = ville();
const VOITURE = { ok: true, lat: 45.7604, lon: 4.8409, since: new Date(Date.now() - 3600000).toISOString(), moving: false };
let trajets = 0;
function geo(chemin, q, m, b) {
  if (chemin === "car/parked") return [200, VOITURE];
  if (chemin === "call/route" && m === "POST") { trajets++; return b.mode === "transit" ? [200, { ok: true, routes: [{ mode: "transit", trip_s: 900, duration: 900, lines: [], legs: [{ mode: "pedestrian", from: "Maison", to: "Place du Banc", dep: "14:00", arr: "14:05", duration: 300, coords: [[4.84, 45.76], [4.8385, 45.7605]] }, { mode: "subway", line: "A", color: "#E2231A", from: "Place du Banc", to: "Musée", dep: "14:06", arr: "14:15", duration: 540, coords: [[4.8385, 45.7605], [4.8385, 45.7575], [4.8419, 45.7575]] }] }] }] : [200, { ok: true, routes: [] }]; }
  if (chemin === "transit") return [200, { ok: true, departures: [{ mode: "Tram", line: "T1", direction: "Nord", min: 4, color: "#2e9c7c" }] }];
  return null;
}
const nbErr = (s) => s.erreurs || 0;
const E = (page, f, a) => page.evaluate(([f, a]) => { const x = document.querySelector("igor-toile").shadowRoot.querySelector(".carte-mur").exb; return new Function("x", "a", "return (" + f + ")(x, a)")(x, a); }, [f.toString(), a]);
const vue = (page) => E(page, (x) => { const m = x.map, b = x.bloc(); return m && { z: m.getZoom(), pitch: m.getPitch(), cap: m.getBearing(), plat: x.camera().plat(), cote: b ? b.cote() : 0, etat: b ? b.etat() : null }; });
const calme = async (page, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { await page.waitForTimeout(300); if (await E(page, (x) => !!x.map && x.map.loaded() && !x.map.isMoving() && !x.camera().suit() && !!x.bloc() && !x.bloc().etat().attente)) { await page.waitForTimeout(500); return true; } } return false; };
async function ouvrir(opts = {}, avant) {
  const o = await ouvrirMur(browser, { carte: true, geo, ...opts });
  const reseau = await servir(o.page, tuile);
  if (avant) await avant(o.page, reseau);
  await accueil(o.page); await o.page.evaluate(() => document.querySelector("igor-toile").veille.aller("explorer")); await o.page.waitForTimeout(600);
  return { ...o, reseau };
}
// Surveille chaque image : la vue est à plat avant de passer sous le zoom 6 (Mapbox passe alors au globe).
const surveiller = (page) => E(page, (x) => { const w = window.__s = { n: 0, faute: 0, zmin: 99, pmax: 0 }; x.map.on("render", () => { const z = x.map.getZoom(), p = x.map.getPitch(); w.n++; w.zmin = Math.min(w.zmin, z); if (z < 6) w.pmax = Math.max(w.pmax, p); if (z < 6 && (p > 0.5 || x.camera().plat() < 0.998)) w.faute++; }); });
const texte = (page, sel) => dansToile(page, (r, s) => (r.querySelector(".explorer " + s) || {}).textContent || "", sel);

{ // 1. Le bloc au repos.
  const { page, site, context } = await ouvrir();
  check("le bloc s'ouvre, tuiles et bâtiments prêts", await calme(page, 25000));
  let v = await vue(page);
  check("quartier : penché à 52°, tourné, fermé à 700", Math.abs(v.pitch - 52) < 0.1 && Math.abs(v.cap + 32) < 0.1 && Math.abs(v.z - 15.35) < 0.01 && Math.abs(v.cote - 700) < 1);
  check("des bâtiments dessinés, jamais bloqués plus d'une image longue", v.etat.triangles > 5000 && v.etat.pire < 60);
  console.log("        ", JSON.stringify(v.etat));
  await capture(page, "bloc-1-quartier.png");
  const n = await E(page, (x) => new Promise((f) => { let n = 0; const p = () => n++; x.map.on("render", p); setTimeout(() => { x.map.off("render", p); f(n); }, 3000); }));
  check("au repos, rien n'est dessiné (" + n + " image)", n === 0);
  const noms = await dansToile(page, (r) => Array.from(r.querySelectorAll(".exb-noms .nom")).map((n) => n.textContent));
  check("les arrêts des tuiles s'allument, sans l'entrée en double", noms.includes("Place du Banc") && noms.filter((x) => x === "Place du Banc").length === 1 && v.etat.lieux === noms.length);
  check("où l'on regarde : le quartier des tuiles", (await texte(page, ".ici")) === "Quartier du Banc" && (await texte(page, ".ou-ex .et")) === "Quartier");
  check("la case : les départs près de la maison", (await texte(page, ".passe")).includes("Gare Centre"));
  check("la maison et la voiture sont posées", await dansToile(page, (r) => ["maison", "voiture"].every((k) => { const d = r.querySelector(".exb-noms .rep." + k); return d && d.style.display !== "none"; })));
  // Les catégories.
  await toucher(page, (r) => r.querySelector(".raccourcis [data-cat=sorties]")); await page.waitForTimeout(400);
  const s = await dansToile(page, (r) => Array.from(r.querySelectorAll(".exb-noms .nom")).map((n) => n.textContent));
  check("Sorties : musée et théâtre", s.length === 2 && s.includes("Musée du Banc") && s.includes("Théâtre Inventé"));
  check("la case dit le premier lieu, sa distance et « Y aller »", /Musée du Banc.*de la maison, à vol d'oiseau.*Y aller/.test(await texte(page, ".passe")));
  await capture(page, "bloc-2-sorties.png");
  await toucher(page, (r) => Array.from(r.querySelectorAll(".exb-noms .nom")).find((n) => n.textContent === "Théâtre Inventé")); await calme(page);
  check("un nom touché devient le lieu choisi, au milieu", (await texte(page, ".passe .n")) === "Théâtre Inventé" && await E(page, (x) => Math.abs(x.map.getCenter().lng - 4.83846) < 0.0005));
  check("aucune erreur de page", nbErr(site) === 0);

  // 2. Reculer jusqu'à la Terre par le segment, puis revenir.
  await surveiller(page);
  await page.evaluate(() => { window.__pas = 0; const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { if (this.localName === "m-calque" && Array.isArray(k) && /translate/.test(k[0].transform || "")) window.__pas++; return a.call(this, k, o); }; });
  await toucher(page, (r) => r.querySelectorAll(".echelles button")[1]); await calme(page);
  check("l'échelle choisie glisse d'un mot à l'autre", (await page.evaluate(() => window.__pas)) >= 1, await page.evaluate(() => window.__pas));
  v = await vue(page);
  check("Ville : le bloc est refermé, les quartiers nommés", Math.abs(v.z - 12.3) < 0.05 && Math.abs(v.cote - 700) < 1 && (await texte(page, ".ici")) === "Bancville" && await dansToile(page, (r) => r.querySelectorAll(".exb-noms .nom").length > 0));
  await capture(page, "bloc-3-ville.png");
  await toucher(page, (r) => r.querySelectorAll(".echelles button")[2]); await calme(page);
  v = await vue(page);
  check("Pays : le bloc tient encore, le pays est nommé en français", Math.abs(v.z - 6.3) < 0.05 && Math.abs(v.cote - 700) < 1 && (await texte(page, ".ici")) === "France");
  await capture(page, "bloc-4-pays.png");
  await toucher(page, (r) => r.querySelectorAll(".echelles button")[3]);
  const images = [];
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(350); images.push(await vue(page)); }
  await calme(page);
  let w = await page.evaluate(() => window.__s);
  check("vers la Terre : à plat avant le zoom 6, à chaque image (" + w.n + " images, " + w.faute + " faute)", w.faute === 0 && w.zmin < 2.2);
  check("le bloc s'ouvre par degrés, il ne saute pas", images.some((i) => i.cote > 750 && i.cote < 1900));
  v = await vue(page);
  check("la Terre : nord en haut, sans pente", Math.abs(v.z - 2.05) < 0.05 && v.pitch < 0.1 && Math.abs(v.cap) < 0.1 && (await texte(page, ".ici")) === "La Terre");
  await capture(page, "bloc-5-terre.png");
  await toucher(page, (r) => r.querySelector(".recentrer")); await calme(page, 20000);
  v = await vue(page);
  check("Recentrer : le quartier de la maison, le bloc refermé", Math.abs(v.z - 15.35) < 0.05 && Math.abs(v.pitch - 52) < 0.2 && Math.abs(v.cote - 700) < 2 && (await page.evaluate(() => window.__s.faute)) === 0);

  // 3. La molette et le pincement.
  await page.mouse.move(540, 600);
  for (let i = 0; i < 60; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(40); }
  await calme(page);
  w = await page.evaluate(() => window.__s); v = await vue(page);
  check("la molette jusqu'à la Terre : jamais penché sous le zoom 6 (zoom " + v.z.toFixed(2) + ")", w.faute === 0 && v.z < 5);
  for (let i = 0; i < 70; i++) { await page.mouse.wheel(0, -700); await page.waitForTimeout(40); }
  await calme(page); v = await vue(page);
  check("et retour : le bloc se referme tout seul (zoom " + v.z.toFixed(2) + ")", v.z > 9 && Math.abs(v.pitch - 52) < 0.2 && (await page.evaluate(() => window.__s.faute)) === 0);
  // 4. 2D, 3D, trajet.
  await toucher(page, (r) => r.querySelector(".recentrer")); await calme(page, 20000);
  await toucher(page, (r) => r.querySelectorAll(".vues button")[0]); await calme(page); v = await vue(page);
  check("2D : à plat, nord en haut, toute la fenêtre", v.pitch < 0.1 && Math.abs(v.cap) < 0.1 && v.cote > 1940);
  await capture(page, "bloc-6-2d.png");
  await toucher(page, (r) => r.querySelectorAll(".vues button")[1]); await calme(page); v = await vue(page);
  check("3D : le bloc revient", Math.abs(v.pitch - 52) < 0.1 && Math.abs(v.cote - 700) < 1);
  await toucher(page, (r) => r.querySelector(".raccourcis [data-cat=sorties]")); await page.waitForTimeout(300);
  check("un seul toucher ne rouvre pas de liste cachée", await dansToile(page, (r) => !!r.querySelector(".bas-ex")));
  await dansToile(page, (r) => { const f = r.querySelector(".fermer-res"); if (f && !f.closest("[hidden]")) f.click(); }); await page.waitForTimeout(300);
  await toucher(page, (r) => r.querySelector(".passe .fort")); await page.waitForTimeout(1500); await calme(page); v = await vue(page);
  check("« Y aller » : le trajet d'igor-geo, tracé à plat", trajets > 0 && v.pitch < 0.1 && await E(page, (x) => !!x.map.getLayer("igor-mur-trajet-ligne")));
  await capture(page, "bloc-7-trajet-feuille.png");
  const colle = await dansToile(page, (r) => { const f = r.querySelector(".explorer .feuille"), g = f.getBoundingClientRect(), a = f.querySelector(".actions.colle").getBoundingClientRect(); return { g: a.left - g.left, d: g.right - a.right, large: f.scrollWidth - f.clientWidth }; });
  check("trajet : le fond des boutons va d'un bord à l'autre de la feuille (aucune arête sur les côtés)", colle.g <= 1 && colle.d <= 1 && colle.large === 0, JSON.stringify(colle));
  await toucher(page, (r) => r.querySelector(".poignee .plier")); await calme(page);
  check("feuille repliée : la case dit le trajet, « Effacer »", /Musée du Banc.*Effacer.*min/.test(await texte(page, ".passe")));
  await capture(page, "bloc-8-trajet.png");
  const etage = () => E(page, (x) => { const o = x.map.style.order; return o.indexOf("igor-mur-trajet-ligne") - o.indexOf("exb-bloc"); });
  check("à plat, le trajet passe par-dessus les toits", (await etage()) > 0);
  await toucher(page, (r) => r.querySelectorAll(".vues button")[1]); await calme(page);
  check("en 3D, il repasse sous le bloc, qui le coupe au bord", (await etage()) < 0);
  await capture(page, "bloc-8b-trajet-3d.png");
  await toucher(page, (r) => r.querySelectorAll(".vues button")[0]); await calme(page);
  // 5. Le contexte perdu : la carte revient, au même endroit, avec son trajet.
  const avant = await vue(page);
  await E(page, (x) => { x.map.getCanvas().getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(); });
  await page.waitForTimeout(2500); await calme(page, 20000); v = await vue(page);
  check("contexte WebGL perdu : la carte se refait au même zoom, en 2D, avec le trajet", !!v && Math.abs(v.z - avant.z) < 0.3 && v.pitch < 0.1 && await E(page, (x) => !!x.map.getLayer("igor-mur-trajet-ligne")) && await dansToile(page, (r) => r.querySelector(".exb-dit").hidden));
  // 6. Les fonds de Mapbox (style simulé) et retour.
  await E(page, (x) => x.mettreFond("standard")); await page.waitForTimeout(1500);
  check("fond Mapbox : sans bloc, le trajet remis", await E(page, (x) => !x.bloc() && !!x.map.getLayer("igor-mur-trajet-ligne")));
  await E(page, (x) => x.mettreFond("maquette")); await calme(page);
  check("retour à la maquette", await E(page, (x) => !!x.bloc() && !!x.map.getLayer("exb-bloc")));
  check("aucune erreur de page, rien de refusé par le Nginx", nbErr(site) === 0 && site.refusNginx.length === 0);
  await context.close();
}
{ // 7. Pincement (deux doigts), au vrai protocole tactile.
  const { page, context } = await ouvrir({ tactile: true });
  await calme(page, 25000); await surveiller(page);
  const cdp = await context.newCDPSession(page), pts = (d) => [{ x: 540 - d, y: 600, id: 1 }, { x: 540 + d, y: 600, id: 2 }];
  for (let k = 0; k < 5; k++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(400) });
    for (let d = 400; d >= 40; d -= 30) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(d) }); await page.waitForTimeout(30); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(200);
  }
  await calme(page);
  const w = await page.evaluate(() => window.__s), v = await vue(page);
  check("pincement jusqu'à la Terre : jamais penché sous le zoom 6 (zoom " + v.z.toFixed(2) + ", " + w.faute + " faute)", w.faute === 0 && w.zmin < 5.5);
  await context.close();
}
// 8. Les pannes : la page le dit et reste utilisable.
const utilisable = async (page) => { await toucher(page, (r) => r.querySelector(".raccourcis [data-cat=transports]")); await page.waitForTimeout(700); return dansToile(page, (r) => !r.querySelector(".resultats").hidden && r.querySelectorAll(".resultats button").length > 0); };
{
  const { page, site, context } = await ouvrir({ geo: (c, q, m, b) => geo(c, q, m, b) }, (p) => p.route("**/api/geo/mapbox", (r) => r.fulfill({ json: { ok: false, error: "no token" } })));
  await page.waitForTimeout(1500);
  check("pas de jeton : dit, et la carte d'avant prend la place", (await texte(page, ".exb-dit")).includes("Pas de jeton Mapbox") && await dansToile(page, (r) => !!r.querySelector(".carte-mur igor-gps-card")));
  check("  … les listes marchent", await utilisable(page) && nbErr(site) === 0);
  await context.close();
}
{
  const { page, site, context } = await ouvrir({}, (p, r) => { r.refus = true; });
  await page.waitForTimeout(3000);
  check("jeton refusé : dit, et la carte d'avant prend la place", (await texte(page, ".exb-dit")).includes("refuse le jeton") && nbErr(site) === 0);
  await context.close();
}
{
  const { page, site, context } = await ouvrir({}, (p) => p.route("**/api/geo/mapbox", (r) => r.abort("failed")));
  await page.waitForTimeout(1000);
  check("le service de la carte muet : dit, « Réessayer »", /ne répond pas.*Réessayer/.test(await texte(page, ".exb-dit")) && await utilisable(page) && nbErr(site) === 0);
  await capture(page, "bloc-9-muet.png");
  await context.close();
}
{
  const { page, site, reseau, context } = await ouvrir({}, (p, r) => { r.coupe = true; });
  await page.waitForTimeout(3000);
  check("réseau coupé : dit", (await texte(page, ".exb-dit")).includes("réseau"));
  reseau.coupe = false; await dansToile(page, (r) => r.querySelector(".exb-dit button").click());
  check("  … « Réessayer » ramène la carte, le message s'en va", await calme(page, 20000) && await dansToile(page, (r) => r.querySelector(".exb-dit").hidden) && nbErr(site) === 0);
  await context.close();
}
{
  const { page, site, context } = await ouvrir({ init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t) { return /webgl/.test(t) ? null : g.apply(this, arguments); }; } });
  await page.waitForTimeout(1500);
  check("WebGL refusé : dit, et les listes marchent", (await texte(page, ".exb-dit")).includes("WebGL") && await utilisable(page));
  console.log("         erreurs de page : " + nbErr(site));
  await context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
