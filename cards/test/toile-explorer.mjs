// Essai de l'Explorer complet du mur (croquis 127, variante B) : la recherche par le moteur de la carte
// (call/car_search d'igor-geo, par la porte du mur), les résultats numérotés, la fiche d'un arrêt (passages par
// ligne et par direction, perturbation, correspondances, conseil, « Épingler sur l'accueil »), la fiche d'un lieu
// (horaires, temps depuis la maison, « Garder », « Envoyer au téléphone ») et l'itinéraire en transports.
// Captures 1080×1920 dans cards/test/sortie/explorer-*.png.
//   node cards/test/toile-explorer.mjs
// Données simulées. Le fond de carte (mapbox-gl) n'est pas rendu sur ce banc (pas de moteur ni de tuiles) : les
// numéros et le tracé posés sur la carte n'y sont donc pas vérifiés, seulement la liste, les fiches et les appels.
// Les écrans se rejoignent par la barre (Maison), l'accueil (Explorer) et le glisser ; l'essai passe par l'API de l'écran.
const aller = (page, nom) => page.evaluate((n) => document.querySelector("igor-toile").veille.aller(n), nom).then(() => page.waitForTimeout(300));
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, accueil } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const ecran = (page) => dansToile(page, (r) => { const e = r.querySelector(".ecrans"); return e.hidden ? "caché" : e.dataset.tiroir || e.dataset.ecran; });

const RESULTATS = [
  { name: "Musée des Beaux-Arts", address: "Place des Terreaux, Lyon", lat: 45.7670, lon: 4.8336, kind: "museum", id: "w123" },
  { name: "Hôtel de Ville - Louis Pradel", address: "Station", lat: 45.7677, lon: 4.8360, kind: "station" },
  { name: "Rue des Arts", address: "Rue, Lyon", lat: 45.7650, lon: 4.8300 },
];
const ARRETS_AUTOUR = [
  { id: "n1", name: "Hôtel de Ville - Louis Pradel", subclass: "station", lat: 45.7677, lon: 4.8360 },
  { id: "n2", name: "Terreaux", subclass: "bus_stop", lat: 45.7672, lon: 4.8340 },
  { id: "n3", name: "Gare Centre", subclass: "station", lat: 45.7605, lon: 4.8405 },
];
const DEPARTS = {
  ok: true, enabled: true, stop: { id: "stop_area:X", name: "Hôtel de Ville" }, source: "sncf",
  departures: [
    { mode: "Métro", line: "A", color: "#E2231A", text_color: "#FFFFFF", direction: "Perrache", time: "14:06", min: 2, realtime: true, delay: 0 },
    { mode: "Métro", line: "A", color: "#E2231A", text_color: "#FFFFFF", direction: "Perrache", time: "14:12", min: 8, realtime: true, delay: 0 },
    { mode: "Métro", line: "A", color: "#E2231A", text_color: "#FFFFFF", direction: "Vaulx-en-Velin", time: "14:09", min: 5, realtime: true, delay: 2 },
    { mode: "Métro", line: "C", color: "#F7A600", text_color: "#000000", direction: "Cuire", time: "14:04", min: 0, realtime: true, delay: 0 },
    // Une couleur qui n'est pas un « #rrggbb » (M-7) : la pastille prend la couleur par défaut, jamais une image.
    { mode: "Bus", line: "C3", color: "url(https://exemple.invalid/x.png)", text_color: "red;x", direction: "Gare Saint-Paul", time: "14:15", min: 11, realtime: false, delay: 0 },
    { mode: "Bus", line: "C3", color: "url(https://exemple.invalid/x.png)", text_color: "red;x", direction: "Gare Saint-Paul", time: "14:28", min: 24, realtime: false, delay: 0 },
  ],
  disruptions: ["Métro A : trafic ralenti vers Vaulx-en-Velin, incident voyageur."],
};
const TRAJETS = {
  enabled: true, ok: true, source: "here",
  routes: [
    { mode: "transit", dep: "14:04", arr: "14:26", trip_s: 1320, duration: 1200, transfers: 0, walk_min: 11, lines: [{ mode: "subway", kind: "métro", line: "A", color: "#E2231A" }],
      coords: [[4.84, 45.76], [4.8336, 45.767]],
      legs: [
        { mode: "pedestrian", kind: "à pied", from: "Maison", to: "Cordeliers", dep: "14:04", arr: "14:11", duration: 420, distance: 550, coords: [[4.84, 45.76], [4.836, 45.763]] },
        { mode: "subway", kind: "métro", line: "A", color: "#E2231A", text_color: "#FFFFFF", headsign: "Perrache", from: "Cordeliers", to: "Hôtel de Ville", dep: "14:13", arr: "14:20", stops: 1, duration: 420, departure: { name: "Cordeliers", hhmm: "14:13", platform: "2" }, coords: [[4.836, 45.763], [4.836, 45.7677]] },
        { mode: "pedestrian", kind: "à pied", from: "Hôtel de Ville", to: "Musée des Beaux-Arts", dep: "14:22", arr: "14:26", duration: 240, distance: 300, departure: { name: "Hôtel de Ville" }, coords: [[4.836, 45.7677], [4.8336, 45.767]] },
      ] },
    { mode: "transit", dep: "14:08", arr: "14:35", trip_s: 1620, duration: 1500, transfers: 1, walk_min: 6, lines: [{ line: "C3" }, { line: "C" }], legs: [] },
  ],
};
function geo(chemin, q, m, b) {
  if (chemin === "call/car_search" && m === "POST") return [200, { ok: true, source: "osm", results: b.query.toLowerCase().startsWith("ar") ? RESULTATS : [] }];
  if (chemin === "places/near") {
    if ((q.get("s") || "").includes("station")) return [200, { ok: true, places: ARRETS_AUTOUR }];
    if (q.get("r") === "120") return [200, { ok: true, places: [{ name: "Musée des Beaux-Arts", lat: 45.767, lon: 4.8336, opening_hours: "Mo,We-Su 10:00-18:00; Tu off", "addr:street": "Place des Terreaux", "addr:housenumber": "20" }] }];
    return null;
  }
  if (chemin === "places/info") return [200, { ok: true, place: { name: "Musée des Beaux-Arts", opening_hours: "Mo,We-Su 10:00-18:00; Tu off", "addr:street": "Place des Terreaux", "addr:housenumber": "20" } }];
  if (chemin === "transit") return [200, DEPARTS];
  if (chemin === "call/route" && m === "POST") return b.mode === "transit" ? [200, TRAJETS] : [400, { error: "non" }];
  return null;
}
async function versExplorer(page) {
  await aller(page, "explorer");
  await page.waitForTimeout(500);
}
async function chercher(page, q) {
  await toucher(page, (r) => r.querySelector(".cherche textarea"));
  await page.evaluate((q) => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".cherche textarea"); c.value = q; c.dispatchEvent(new Event("input")); c.dispatchEvent(new CustomEvent("valider")); }, q);
  await page.waitForTimeout(500);
}

{
  const { page, site, context } = await ouvrirMur(browser, { geo });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(600);
  await versExplorer(page);
  check("l'Explorer est ouvert", (await ecran(page)) === "explorer");
  await page.waitForTimeout(400);
  const disp = await dansToile(page, (r) => { const p = r.querySelector(".explorer .passe").getBoundingClientRect(), c = r.querySelector(".explorer .cherche").getBoundingClientRect(), k = r.querySelector(".explorer .raccourcis").getBoundingClientRect(); return { passe: p.top, cherche: c.bottom, racc: k.top, hc: c.height }; });
  check("variante B : les passages en haut, raccourcis et recherche en bas, à portée de main", disp.passe < 120 && disp.cherche > 1500 && disp.racc > 1400 && disp.hc >= 72);
  check("« Tout voir » : l'arrêt le plus proche retrouvé pour sa fiche", await dansToile(page, (r) => !r.querySelector(".passe button").hidden));
  await capture(page, "explorer-repos.png");

  // ----- la recherche par le moteur de la carte -----
  await chercher(page, "arts");
  const appel = site.geoAppels.find((a) => a.chemin === "call/car_search");
  check("recherche : le moteur de la carte (call/car_search) par la porte du mur, en-tête du site", !!appel && appel.b.query === "arts" && appel.site === "1");
  check("recherche : la position de la maison part arrondie au millième", !!appel && appel.b.latitude === 45.76 && appel.b.longitude === 4.84 && String(appel.b.latitude).split(".")[1].length <= 3);
  const nums = await dansToile(page, (r) => [...r.querySelectorAll(".resultats button")].map((b) => b.querySelector("i").textContent + " " + b.querySelector("b").textContent));
  check("recherche : les résultats numérotés dans la liste", nums.length === 3 && nums[0] === "1 Musée des Beaux-Arts" && nums[2].startsWith("3 "));
  check("recherche : chaque ligne fait au moins 64 px", await dansToile(page, (r) => [...r.querySelectorAll(".resultats button")].every((b) => b.getBoundingClientRect().height >= 64)));
  await capture(page, "explorer-recherche.png");
  check("recherche : le clavier ouvert, la recherche monte au-dessus de lui", await dansToile(page, (r) => { const k = r.querySelector("igor-clavier"); return k.hidden || r.querySelector(".explorer .cherche").getBoundingClientRect().bottom <= k.getBoundingClientRect().top + 2; }));

  // ----- la fiche d'un arrêt -----
  await toucher(page, (r) => r.querySelectorAll(".resultats button")[1]);
  await page.waitForTimeout(600);
  const arret = await dansToile(page, (r) => r.querySelector(".feuille").textContent);
  check("arrêt : sa fiche (le nom, à pied de la maison)", arret.includes("Hôtel de Ville - Louis Pradel") && arret.includes("min à pied de la maison"));
  const lignes = await dansToile(page, (r) => [...r.querySelectorAll(".departs .d")].map((d) => [...d.children].map((c) => c.textContent.trim()).join("|")));
  check("arrêt : les passages par ligne et par direction (prochain, suivant)", lignes.length === 4 && lignes.some((l) => l.startsWith("M A|Perrache|2min|8")));
  check("arrêt : « à quai » pour un départ à 0 min", lignes.some((l) => l.includes("Cuire|à quai")));
  check("arrêt : le retard affiché", lignes.some((l) => l.includes("Vaulx-en-Velin+2 min")));
  check("arrêt : les couleurs des lignes", await dansToile(page, (r) => r.querySelector(".departs .pastille").style.background.replace(/\s/g, "") === "rgb(226,35,26)"));
  check("arrêt : une couleur mal formée donne la couleur par défaut (M-7)", await dansToile(page, (r) => { const c = [...r.querySelectorAll(".departs .pastille")].find((p) => p.textContent.trim() === "C3"); return !!c && c.style.background.replace(/\s/g, "") === "rgb(110,132,148)" && c.style.color.replace(/\s/g, "") === "rgb(255,255,255)"; }));
  check("arrêt : la perturbation en cours", arret.includes("trafic ralenti"));
  check("arrêt : les correspondances (autres arrêts à moins de 300 m)", await dansToile(page, (r) => [...r.querySelectorAll(".corresp button")].some((b) => b.textContent.startsWith("Terreaux"))));
  check("arrêt : le conseil « en partant maintenant… »", /En partant maintenant \(\d+ min à pied\), vous attrapez le/.test(arret));
  await capture(page, "explorer-arret.png");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent.startsWith("Épingler")));
  check("arrêt : « Épingler sur l'accueil » le garde sur le mur", await page.evaluate(() => JSON.parse(localStorage.getItem("igor.mur.arret") || "null")?.nom === "Hôtel de Ville - Louis Pradel"));
  check("arrêt : le bouton dit qu'il est épinglé", (await dansToile(page, (r) => r.querySelector(".feuille .actions button.on").textContent)).includes("Épinglé"));

  // ----- la fiche d'un lieu -----
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  await chercher(page, "arts");
  await toucher(page, (r) => r.querySelectorAll(".resultats button")[0]);
  await page.waitForTimeout(800);
  const lieu = await dansToile(page, (r) => r.querySelector(".feuille").textContent);
  check("lieu : sa fiche, la direction et la distance de la maison", lieu.includes("Musée des Beaux-Arts") && /Maison · (nord|nord-ouest|ouest)[^·]*· [\d,]+ (km|m)/.test(lieu));
  check("lieu : les horaires de la semaine (mardi fermé, aujourd'hui mis en avant)", await dansToile(page, (r) => { const j = [...r.querySelectorAll(".semaine div")]; return j.length === 7 && j[1].textContent.includes("fermé") && j[0].textContent.includes("10-18") && r.querySelectorAll(".semaine .auj").length === 1; }));
  check("lieu : à pied, en transports (HERE : 22 min) et à vélo depuis la maison", await dansToile(page, (r) => { const t = [...r.querySelectorAll(".depuis > div")].map((d) => d.textContent); return t.length === 3 && /≈ \d+min/.test(t[0]) && t[1].includes("22min") && /≈ \d+min/.test(t[2]); }));
  check("lieu : « Y aller en transports » en premier, puis Envoyer au téléphone et Garder", await dansToile(page, (r) => { const b = [...r.querySelectorAll(".feuille .actions button")].map((x) => x.textContent); return b[0] === "Y aller en transports" && b.includes("Envoyer au téléphone") && b.includes("Garder"); }));
  check("lieu : toutes les cibles font au moins 64 px", await dansToile(page, (r) => [...r.querySelectorAll(".feuille button")].every((b) => { const x = b.getBoundingClientRect(); return x.height >= 64 && x.width >= 64; })));
  await capture(page, "explorer-lieu.png");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Garder"));
  check("lieu : « Garder » le range sur le mur", await page.evaluate(() => (JSON.parse(localStorage.getItem("igor.mur.lieux") || "[]")[0] || {}).name === "Musée des Beaux-Arts"));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Envoyer au téléphone"));
  await page.waitForTimeout(300);
  check("lieu : « Envoyer au téléphone » (lien de la carte aux téléphones du propriétaire)", site.envois.length === 1 && site.envois[0].nom === "Musée des Beaux-Arts" && site.envois[0].lat === 45.767);

  // ----- l'itinéraire en transports -----
  const avant = site.geoAppels.filter((a) => a.chemin === "call/route").length;
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Y aller en transports"));
  await page.waitForTimeout(500);
  const it = await dansToile(page, (r) => r.querySelector(".feuille").textContent);
  check("itinéraire : les heures et la durée", it.includes("14:04 → 14:26") && it.includes("22 min"));
  check("itinéraire : un seul appel aux transports pour la fiche et l'itinéraire (gardé 5 min)", site.geoAppels.filter((a) => a.chemin === "call/route").length === avant);
  check("itinéraire : la frise des étapes (marche, métro A à sa couleur)", await dansToile(page, (r) => { const i = [...r.querySelectorAll(".frise i")]; return i.length === 3 && i[0].classList.contains("marche") && i[1].textContent === "A" && i[1].style.background.replace(/\s/g, "") === "rgb(226,35,26)"; }));
  check("itinéraire : la liste des étapes (direction, quai, arrêts)", it.includes("direction Perrache") && it.includes("quai 2") && it.includes("2 arrêts"));
  check("itinéraire : les autres trajets", await dansToile(page, (r) => r.querySelectorAll(".autres button").length === 2));
  check("itinéraire : pas de guidage, « Envoyer au téléphone »", it.includes("Pas de guidage sur le mur") && it.includes("Envoyer au téléphone"));
  const route = site.geoAppels.find((a) => a.chemin === "call/route");
  check("itinéraire : depuis la maison (arrondie), en transports", !!route && route.b.mode === "transit" && route.b.from[0] === 45.76 && route.b.to[0] === 45.767);
  await capture(page, "explorer-itineraire.png");
  await toucher(page, (r) => r.querySelectorAll(".autres button")[1]);
  check("itinéraire : un autre trajet se choisit", (await dansToile(page, (r) => r.querySelector(".feuille .heures").textContent)).includes("14:08"));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Fermer"));
  check("itinéraire : « Fermer » rend la recherche et les raccourcis", await dansToile(page, (r) => r.querySelector(".feuille").hidden && !r.querySelector(".cherche").hidden));

  // ----- « Gardés » et l'arrêt épinglé sur l'accueil -----
  await toucher(page, (r) => [...r.querySelectorAll(".raccourcis button")].find((b) => b.textContent === "Gardés"));
  check("« Gardés » liste les lieux gardés sur le mur", (await dansToile(page, (r) => r.querySelector(".resultats").textContent)).includes("Musée des Beaux-Arts"));
  await accueil(page);
  await page.waitForTimeout(800);
  const acc = await dansToile(page, (r) => r.querySelector(".pan.accueil .carte.passages").textContent);
  check("accueil : les passages de l'arrêt épinglé", acc.includes("Hôtel de Ville - Louis Pradel") && acc.includes("Perrache"));
  check("aucune erreur dans la page", !site.erreurs);
  await context.close();
}

// ----- igor-geo muet : la recherche se replie sur les lieux autour de la maison -----
{
  const { page, context } = await ouvrirMur(browser, { geo: (c) => (c === "call/car_search" ? [503, { error: "carte indisponible" }] : null) });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(500);
  await versExplorer(page);
  await chercher(page, "pharma");
  check("repli : sans le moteur, les lieux de la bibliothèque par le nom", (await dansToile(page, (r) => r.querySelector(".resultats").textContent)).includes("Pharmacie Centrale"));
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
