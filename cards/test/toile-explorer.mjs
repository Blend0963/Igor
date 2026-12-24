// Essai de l'Explorer complet du mur (croquis 127, variante B) : la recherche par le moteur de la carte
// (call/car_search d'igor-geo, par la porte du mur), les résultats numérotés, la fiche d'un arrêt (passages par
// ligne et par direction, perturbation, correspondances, conseil, « Épingler sur l'accueil »), la fiche d'un lieu
// (horaires, temps depuis la maison, « Garder », « Envoyer au téléphone ») et l'itinéraire en transports.
// Captures 1080×1920 dans cards/test/sortie/explorer-*.png.
//   node cards/test/toile-explorer.mjs
// Données simulées. Le premier passage tourne SANS moteur de carte (la carte absente ne doit rien casser) : la
// liste, les fiches, la pile des feuilles et les appels. Le second tourne avec le vrai mapbox-gl (cards/node_modules,
// style vide, pas de tuiles) : le toucher sur la carte, les pictogrammes, les boutons, le trajet gardé, le cadrage.
// Le Nginx du mur est imité par le banc (toile-banc.mjs) : un chemin ou des paramètres qu'il refuserait → 404.
// Les écrans se rejoignent par la barre (Maison), l'accueil (Explorer) et le glisser ; l'essai passe par l'API de l'écran.
import { ville, servir } from "./explorer-tuiles.mjs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, accueil, MOTEUR_CARTE, ARGS_CARTE } from "./toile-banc.mjs";
const aller = (page, nom) => page.evaluate((n) => document.querySelector("igor-toile").veille.aller(n), nom).then(() => page.waitForTimeout(300));

const { chromium } = playwright();
const browser = await chromium.launch({ args: ARGS_CARTE });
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
        // Deux marches qui se suivent au départ (3 min + 1 min) et à l'arrivée (1 min + 3 min), comme HERE les rend.
        { mode: "pedestrian", kind: "à pied", from: "Maison", to: "Place du Banc", dep: "14:04", arr: "14:07", duration: 180, distance: 160, coords: [[4.84, 45.76], [4.838, 45.7615]] },
        { mode: "pedestrian", kind: "à pied", from: "Place du Banc", to: "Cordeliers", dep: "14:07", arr: "14:08", duration: 60, distance: 80, departure: { name: "Place du Banc" }, coords: [[4.838, 45.7615], [4.836, 45.763]] },
        { mode: "subway", kind: "métro", line: "A", color: "#E2231A", text_color: "#FFFFFF", headsign: "Perrache", from: "Cordeliers", to: "Hôtel de Ville", dep: "14:13", arr: "14:20", stops: 1, duration: 420, departure: { name: "Cordeliers", hhmm: "14:13", platform: "2", lat: 45.763, lon: 4.836 }, arrival: { name: "Hôtel de Ville", hhmm: "14:20", lat: 45.7677, lon: 4.836 }, intermediate: [{ name: "Bellecour", hhmm: "14:16", lat: 45.765, lon: 4.836 }], coords: [[4.836, 45.763], [4.836, 45.7677]] },
        { mode: "pedestrian", kind: "à pied", from: "Hôtel de Ville", to: "Entrée / Sortie", dep: "14:22", arr: "14:23", duration: 60, distance: 90, departure: { name: "Hôtel de Ville" }, coords: [[4.836, 45.7677], [4.835, 45.7675]] },
        { mode: "pedestrian", kind: "à pied", from: "Entrée / Sortie", to: "Musée des Beaux-Arts", dep: "14:23", arr: "14:26", duration: 180, distance: 200, departure: { name: "Entrée / Sortie" }, coords: [[4.835, 45.7675], [4.8336, 45.767]] },
      ] },
    { mode: "transit", dep: "14:08", arr: "14:35", trip_s: 1620, duration: 1500, transfers: 1, walk_min: 6, lines: [{ line: "C3" }, { line: "C" }], legs: [] },
  ],
};
// La voiture garée (GET car/parked, que le service de la carte ne donne qu'à un rôle de niveau « tout ») : ici, devant la maison.
const VOITURE = { ok: true, tracker: "autoradio", lat: 45.76005, lon: 4.84005, since: new Date(Date.now() - 3600000).toISOString(), age_s: 3600, moving: false, accuracy: null };
function geo(chemin, q, m, b) {
  if (chemin === "car/parked") return [200, VOITURE];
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
// Une pastille de la rangée, amenée sous le doigt (la rangée défile).
const raccourci = async (page, nom) => { const f = new Function("r", "return [...r.querySelectorAll('.raccourcis button')].find((b) => b.textContent === " + JSON.stringify(nom) + ")"); await page.evaluate((nom) => { const l = document.querySelector("igor-toile").shadowRoot.querySelector(".raccourcis"), b = [...l.querySelectorAll("button")].find((b) => b.textContent === nom); l.scrollLeft += b.getBoundingClientRect().left - 60; }, nom); await page.waitForTimeout(150); await toucher(page, f); };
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
  check("croquis 196 : la recherche en haut, les catégories puis les passages sous la carte", disp.cherche < 200 && disp.racc > 1290 && disp.passe > disp.racc && disp.hc >= 72);
  check("« Tout voir » : l'arrêt le plus proche retrouvé pour sa fiche", await dansToile(page, (r) => !r.querySelector(".passe button").hidden));
  check("croquis 196 : la carte tient les deux tiers de l'écran, sur toute la largeur", await dansToile(page, (r) => { const c = r.querySelector(".explorer .carte-mur"); return !!c && Math.round(c.getBoundingClientRect().height) === 1290 && Math.round(c.getBoundingClientRect().width) === 1080; }));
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
  check("arrêt : une couleur mal formée donne la couleur du mode, texte lisible (M-7)", await dansToile(page, (r) => { const c = [...r.querySelectorAll(".departs .pastille")].find((p) => p.textContent.trim() === "C3"); return !!c && c.style.background.replace(/\s/g, "") === "rgb(200,137,44)" && c.style.color.replace(/\s/g, "") === "rgb(0,0,0)"; }));
  check("arrêt : la perturbation en cours", arret.includes("trafic ralenti"));
  check("arrêt : les correspondances (autres arrêts à moins de 300 m)", await dansToile(page, (r) => [...r.querySelectorAll(".corresp button")].some((b) => b.textContent.startsWith("Terreaux"))));
  check("arrêt : le conseil « en partant maintenant… »", /En partant maintenant \(\d+ min à pied\), vous attrapez le/.test(arret));
  await capture(page, "explorer-arret.png");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent.startsWith("Épingler")));
  check("arrêt : « Épingler sur l'accueil » le garde sur le mur", await page.evaluate(() => JSON.parse(localStorage.getItem("igor.mur.arret") || "null")?.nom === "Hôtel de Ville - Louis Pradel"));
  check("arrêt : le bouton dit qu'il est épinglé", (await dansToile(page, (r) => r.querySelector(".feuille .actions button.on").textContent)).includes("Épinglé"));

  // ----- la croix revient aux résultats, rien n'est perdu -----
  check("arrêt : sa croix dit qu'une feuille attend dessous (« ‹ »)", (await dansToile(page, (r) => r.querySelector(".feuille .tete .x").innerHTML)).includes("M9 5.5"));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  check("la croix de la fiche revient aux résultats (les mêmes, sans nouvelle recherche)", await dansToile(page, (r) => r.querySelector(".feuille").hidden && !r.querySelector(".resultats").hidden && r.querySelectorAll(".resultats button").length === 3 && !r.querySelector(".cherche").hidden)
    && site.geoAppels.filter((a) => a.chemin === "call/car_search").length === 1);

  // ----- la fiche d'un lieu -----
  await toucher(page, (r) => r.querySelectorAll(".resultats button")[0]);
  await page.waitForTimeout(800);
  const lieu = await dansToile(page, (r) => r.querySelector(".feuille").textContent);
  check("lieu : sa fiche, la direction et la distance de la maison", lieu.includes("Musée des Beaux-Arts") && /Maison · (nord|nord-ouest|ouest)[^·]*· [\d,]+ (km|m)/.test(lieu));
  check("vignette : petite (moins de 460 px), pictogramme du lieu à la place du carré, boutons Itinéraire, Plus", await dansToile(page, (r) => { const f = r.querySelector(".feuille"); const b = [...f.querySelectorAll(".actions button:not([hidden])")].map((x) => x.textContent); return f.classList.contains("vig") && f.getBoundingClientRect().height < 460 && !f.querySelector(".semaine:not([hidden])") && !!f.querySelector(".tete .ic.pic svg") && !f.querySelector(".tete .ic.lieu") && b.includes("Itinéraire") && b.includes("Plus"); }));
  await capture(page, "L9-vignette.png");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Plus"));
  await page.waitForTimeout(500);
  check("vignette : « Plus » ouvre la fiche complète", await dansToile(page, (r) => !r.querySelector(".feuille").classList.contains("vig") && !!r.querySelector(".feuille .depuis")));
  check("lieu : les horaires de la semaine (mardi fermé, aujourd'hui mis en avant)", await dansToile(page, (r) => { const j = [...r.querySelectorAll(".semaine div")]; return j.length === 7 && j[1].textContent.includes("fermé") && j[0].textContent.includes("10-18") && r.querySelectorAll(".semaine .auj").length === 1; }));
  check("lieu : à pied, en transports (HERE : 22 min) et à vélo depuis la maison", await dansToile(page, (r) => { const t = [...r.querySelectorAll(".depuis > div")].map((d) => d.textContent); return t.length === 3 && /≈ \d+min/.test(t[0]) && t[1].includes("22min") && /≈ \d+min/.test(t[2]); }));
  check("lieu : « Itinéraire » en premier, puis Envoyer au téléphone et Garder", await dansToile(page, (r) => { const b = [...r.querySelectorAll(".feuille .actions button")].map((x) => x.textContent); return b[0] === "Itinéraire" && b.includes("Envoyer au téléphone") && b.includes("Garder"); }));
  check("lieu : toutes les cibles font au moins 64 px", await dansToile(page, (r) => [...r.querySelectorAll(".feuille button")].every((b) => { const x = b.getBoundingClientRect(); return x.height >= 64 && x.width >= 64; })));
  await capture(page, "explorer-lieu.png");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Garder"));
  check("lieu : « Garder » le range sur le mur", await page.evaluate(() => (JSON.parse(localStorage.getItem("igor.mur.lieux") || "[]")[0] || {}).name === "Musée des Beaux-Arts"));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Envoyer au téléphone"));
  await page.waitForTimeout(300);
  check("lieu : « Envoyer au téléphone » (lien de la carte aux téléphones du propriétaire)", site.envois.length === 1 && site.envois[0].nom === "Musée des Beaux-Arts" && site.envois[0].lat === 45.767);

  // ----- l'itinéraire en transports -----
  const avant = site.geoAppels.filter((a) => a.chemin === "call/route").length;
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Itinéraire"));
  await page.waitForTimeout(500);
  const it = await dansToile(page, (r) => r.querySelector(".feuille").textContent);
  check("itinéraire : les heures et la durée", it.includes("14:04 → 14:26") && it.includes("22 min"));
  check("itinéraire : un seul appel aux transports pour la fiche et l'itinéraire (gardé 5 min)", site.geoAppels.filter((a) => a.chemin === "call/route").length === avant);
  check("itinéraire : la frise des étapes (marche, métro A à sa couleur)", await dansToile(page, (r) => { const i = [...r.querySelectorAll(".frise i")]; return i.length === 3 && i[0].classList.contains("marche") && i[1].textContent === "A" && i[1].style.background.replace(/\s/g, "") === "rgb(226,35,26)"; }));
  const marches = await dansToile(page, (r) => [...r.querySelectorAll(".frise i.marche")].map((i) => ({ t: i.textContent, w: i.getBoundingClientRect().width, h: i.getBoundingClientRect().height, picto: !!i.querySelector("ha-icon") && i.querySelector("ha-icon").getBoundingClientRect().width >= 28, police: parseFloat(getComputedStyle(i).fontSize), coupe: i.scrollWidth > i.clientWidth + 1 })));
  check("itinéraire : la marche du début et de la fin est un vrai segment de la frise (piéton + « 4 min », lisible)", marches.length === 2 && marches.every((m) => m.t === "4 min" && m.w >= 120 && m.h >= 60 && m.picto && m.police >= 22 && !m.coupe));
  check("itinéraire : le résumé dit tout le trajet, marches comprises", (await dansToile(page, (r) => r.querySelector(".feuille .resume").textContent)) === "4 min à pied · métro A · 4 min à pied");
  check("itinéraire : la marche en tout est la somme de ce qui est montré (8 min)", it.includes("8 min de marche en tout · sans correspondance"));
  const pas = await dansToile(page, (r) => [...r.querySelectorAll(".etapes .e")].map((e) => [...e.children].map((c) => c.textContent).join("|")));
  check("itinéraire : les petites marches qui se suivent sont réunies (« À pied · 4 min · 240 m jusqu'à Cordeliers », « … jusqu'à l'arrivée »)", pas.length === 4 && pas[0] === "|MaisonÀ pied · 4 min · 240 m jusqu'à Cordeliers|14:04" && pas[2] === "|Hôtel de VilleÀ pied · 4 min · 290 m jusqu'à l'arrivée|14:22" && pas[3].includes("Musée des Beaux-Arts"));
  check("itinéraire : la liste des étapes (direction, quai, arrêts)", it.includes("direction Perrache") && it.includes("quai 2") && it.includes("2 arrêts"));
  check("itinéraire : le tronçon dit la ligne, la direction, « de … à … » et le nombre d'arrêts", it.includes("de Cordeliers à Hôtel de Ville"));
  check("itinéraire : les stations intermédiaires sont repliées", await dansToile(page, (r) => { const a = r.querySelector(".etapes .e.depliable .arrets"); return !!a && a.hidden; }));
  await toucher(page, (r) => r.querySelector(".etapes .e.depliable"));
  await page.waitForTimeout(300);
  check("itinéraire : un toucher déplie toutes les stations (nom et heure)", await dansToile(page, (r) => { const a = r.querySelector(".etapes .e.depliable .arrets"); return !a.hidden && a.textContent.includes("Bellecour") && a.textContent.includes("14:16"); }));
  await capture(page, "L9-stations-detail.png");
  await toucher(page, (r) => r.querySelector(".etapes .e.depliable"));
  await page.waitForTimeout(200);
  check("itinéraire : les autres trajets", await dansToile(page, (r) => r.querySelectorAll(".autres button").length === 2));
  check("itinéraire : pas de guidage, « Envoyer au téléphone »", it.includes("Pas de guidage sur le mur") && it.includes("Envoyer au téléphone"));
  const route = site.geoAppels.find((a) => a.chemin === "call/route");
  check("itinéraire : depuis la maison (arrondie), en transports", !!route && route.b.mode === "transit" && route.b.from[0] === 45.76 && route.b.to[0] === 45.767);
  await capture(page, "explorer-itineraire.png");
  await toucher(page, (r) => r.querySelectorAll(".autres button")[1]);
  check("itinéraire : un autre trajet se choisit", (await dansToile(page, (r) => r.querySelector(".feuille .heures").textContent)).includes("14:08"));
  check("itinéraire : « Voir sur la carte » et un bouton explicite « Effacer le trajet », plus de « Fermer » qui efface tout", await dansToile(page, (r) => { const b = [...r.querySelectorAll(".feuille .actions button")].map((x) => x.textContent); return b.includes("Voir sur la carte") && b.includes("Effacer le trajet") && !b.includes("Fermer"); }));
  check("itinéraire : toutes les cibles font au moins 64 px", await dansToile(page, (r) => [...r.querySelectorAll(".feuille button, .poignee button")].every((b) => { const x = b.getBoundingClientRect(); return b.hidden || (x.height >= 64 && x.width >= 64); })));

  // ----- replier et rouvrir : rien n'est perdu -----
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  check("« Voir la carte » replie la feuille : elle ne couvre plus la carte", await dansToile(page, (r) => !r.querySelector(".feuille").offsetParent && r.querySelector(".bas-ex").getBoundingClientRect().height < 120));
  check("feuille repliée : pas de poignée en double, la case du trajet suffit", await dansToile(page, (r) => r.querySelector(".poignee").hidden));
  check("feuille repliée : la case sous la carte dit le trajet, ses 27 minutes et son mode", await dansToile(page, (r) => { const p = r.querySelector(".trajet-pastille"); return !!p && !!p.offsetParent && /Musée des Beaux-Arts/.test(p.textContent) && /27 min transports/.test(r.querySelector(".passe").textContent) && p.getBoundingClientRect().height >= 64; }));
  await toucher(page, (r) => r.querySelector(".trajet-pastille"));
  check("un toucher la rouvre, telle qu'elle était (le trajet choisi compris)", await dansToile(page, (r) => !!r.querySelector(".feuille").offsetParent && r.querySelector(".feuille .heures").textContent.includes("14:08") && !r.querySelector(".trajet-pastille").offsetParent));
  await toucher(page, (r) => r.querySelector(".feuille .tete .n"));
  check("toucher l'en-tête replie aussi", await dansToile(page, (r) => !r.querySelector(".feuille").offsetParent));
  await toucher(page, (r) => r.querySelector(".trajet-pastille"));
  check("la pastille rouvre l'itinéraire", await dansToile(page, (r) => !!r.querySelector(".feuille").offsetParent && r.querySelector(".feuille .tete .n").textContent.startsWith("Maison → Musée")));

  // ----- la croix de l'itinéraire : la fiche s'en va, le trajet reste ; puis fiche du lieu → résultats → recherche -----
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  check("la croix de l'itinéraire dégage la carte : plus de feuille ouverte, la pastille du trajet est là", await dansToile(page, (r) => !r.querySelector(".feuille").offsetParent && !!r.querySelector(".trajet-pastille") && r.querySelector(".bas-ex").getBoundingClientRect().height < 120));
  check("dessous, la fiche du lieu attend, repliée (« Musée des Beaux-Arts · Rouvrir »)", (await dansToile(page, (r) => r.querySelector(".poignee .plier").textContent)).startsWith("Musée des Beaux-ArtsRouvrir"));
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  check("un toucher rouvre la fiche du lieu", (await dansToile(page, (r) => r.querySelector(".feuille .tete .n").textContent)) === "Musée des Beaux-Arts" && await dansToile(page, (r) => !!r.querySelector(".feuille .depuis") && !!r.querySelector(".feuille").offsetParent));
  check("le trajet n'est pas effacé : sa pastille reste", await dansToile(page, (r) => !!r.querySelector(".trajet-pastille")));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  check("la croix de la fiche revient aux résultats", await dansToile(page, (r) => r.querySelector(".feuille").hidden && r.querySelectorAll(".resultats button").length === 3));
  await toucher(page, (r) => r.querySelector(".poignee .fermer-res"));
  check("la croix des résultats rend la recherche et les raccourcis, seule", await dansToile(page, (r) => r.querySelector(".feuille").hidden && r.querySelector(".resultats").hidden && r.querySelector(".poignee").hidden && !r.querySelector(".cherche").hidden && !r.querySelector(".raccourcis").hidden));
  check("le trajet attend toujours (pastille), tout fermé", await dansToile(page, (r) => !!r.querySelector(".trajet-pastille")));

  // ----- quitter l'Explorer et y revenir : le trajet est encore là ; « Effacer le trajet » l'efface -----
  await accueil(page);
  await page.waitForTimeout(600);
  await versExplorer(page);
  check("Accueil puis Explorer : la pastille du trajet est toujours là", await dansToile(page, (r) => { const p = r.querySelector(".trajet-pastille"); return !!p && !!p.offsetParent; }));
  await toucher(page, (r) => r.querySelector(".trajet-pastille"));
  await page.waitForTimeout(300);
  check("elle rouvre l'itinéraire, le trajet choisi gardé", (await dansToile(page, (r) => r.querySelector(".feuille .heures").textContent)).includes("14:08"));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Effacer le trajet"));
  check("« Effacer le trajet » : plus de pastille, la recherche revient", await dansToile(page, (r) => !r.querySelector(".trajet-pastille") && r.querySelector(".feuille").hidden && !r.querySelector(".cherche").hidden));
  check("le Nginx du mur n'aurait rien refusé", site.refusNginx.length === 0);

  // ----- « Gardés » et l'arrêt épinglé sur l'accueil -----
  await raccourci(page, "Gardés");
  check("« Gardés » liste les lieux gardés sur le mur", (await dansToile(page, (r) => r.querySelector(".resultats").textContent)).includes("Musée des Beaux-Arts"));
  await accueil(page);
  await page.waitForTimeout(800);
  const acc = await dansToile(page, (r) => { const c = r.querySelector(".pan.accueil .carte.passages"); return c.getAttribute("aria-label") + " " + c.textContent; });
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

// ----- la bibliothèque locale vide (`library: "empty"`) : les mêmes sortes demandées dans la boîte (places/box) -----
{
  const { page, site, context } = await ouvrirMur(browser, { geo: (c, q) => {
    if (c === "places/near") return [200, { ok: true, library: "empty", places: [] }];
    if (c === "places/box") return [200, { ok: true, source: "overpass", places: [{ id: "n9", name: "Pharmacie de la Boîte", subclass: "pharmacy", lat: 45.7603, lon: 4.8404 }, { id: "n8", name: "Pharmacie trop loin", subclass: "pharmacy", lat: 45.80, lon: 4.84 }] }];
    return null;
  } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(500);
  await versExplorer(page);
  await raccourci(page, "Pharmacies");
  await page.waitForTimeout(600);
  const boite = site.geoAppels.find((a) => a.chemin === "places/box" && /s=pharmacy/.test(a.q));
  check("bibliothèque vide : la boîte autour de la maison est demandée (bbox, sortes)", !!boite && /bbox=45\.74\d+,4\.82\d+,45\.77\d+,4\.85\d+/.test(boite.q));
  const txt = await dansToile(page, (r) => r.querySelector(".resultats").textContent);
  check("bibliothèque vide : les lieux de la boîte, gardés au rayon demandé", txt.includes("Pharmacie de la Boîte") && !txt.includes("trop loin"));
  check("bibliothèque vide : le Nginx du mur n'aurait rien refusé", site.refusNginx.length === 0);
  await context.close();
}

// ----- avec le vrai moteur de carte : le toucher, les pictogrammes, les boutons, le trajet gardé -----
if (!MOTEUR_CARTE) check("mapbox-gl est installé (npm install dans cards/) pour les essais de la carte", false);
else {
  const ARRET_CARTE = "Place de l'Étoile (quai 2) !*";
  // Le navigateur du kiosque sort par un VPN : sa géolocalisation place le mur ailleurs (ici, Paris, accordée
  // sans question). Le mur est à la maison, toujours : la carte ne doit jamais la demander.
  const GEOLOC_AILLEURS = () => {
    window.__geo = 0;
    const ici = { coords: { latitude: 48.8566, longitude: 2.3522, accuracy: 20, speed: null, heading: null, altitude: null }, timestamp: Date.now() };
    const faux = { watchPosition(ok) { window.__geo++; setTimeout(() => ok(ici), 30); return 1; }, getCurrentPosition(ok) { window.__geo++; setTimeout(() => ok(ici), 30); }, clearWatch() {} };
    Object.defineProperty(navigator, "geolocation", { value: faux, configurable: true });
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  };
  const { page, site, context } = await ouvrirMur(browser, { geo, carte: true, init: GEOLOC_AILLEURS });
  await servir(page, ville());
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(600);
  await versExplorer(page);
  // Le bloc de ville (toile-explorer-bloc-carte.js) sur des tuiles inventées (explorer-tuiles.mjs).
  const C = "document.querySelector('igor-toile').shadowRoot.querySelector('.carte-mur').exb";
  const calme = async (ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { await page.waitForTimeout(250); if (await page.evaluate(`(() => { const x = ${C}; return !!(x && x.map && x.map.loaded() && !x.map.isMoving() && !x.camera().suit() && (!x.bloc() || !x.bloc().etat().attente)); })()`)) { await page.waitForTimeout(400); return true; } } return false; };
  check("la carte du mur est dessinée par le vrai mapbox-gl", await calme());
  const dansCarte = (fn, arg) => page.evaluate(([f, a, C]) => new Function("c", "a", "return (" + f + ")(c, a)")(eval(C), a), [fn.toString(), arg, C]);
  const mur = (fn) => dansToile(page, fn);
  const versPage = (p) => dansCarte((c, p) => { const q = c.map.project(p), r = c.map.getCanvas().getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; }, p);
  const feuille = () => mur((r) => { const f = r.querySelector(".feuille"), n = f && f.querySelector(".tete .n"); return f && !f.hidden && n ? n.textContent : ""; });
  const trace = () => dansCarte((c) => ["igor-mur-trajet-ligne", "igor-mur-trajet-marche"].every((l) => !!c.map.getLayer(l)));

  // La position, c'est la maison : géolocalisation du navigateur jamais demandée, carte centrée sur la maison.
  const ici = await dansCarte((c) => { const k = c.map.getCenter(); return { geo: window.__geo, sur: window.isSecureContext, lat: k.lat, lon: k.lng }; });
  check("la géolocalisation du navigateur n'est jamais demandée sur le mur (" + ici.geo + " demande)", ici.sur === true && ici.geo === 0);
  check("la carte est centrée sur la maison, pas sur la position du navigateur", Math.abs(ici.lat - 45.76) < 0.001 && Math.abs(ici.lon - 4.84) < 0.001);
  check("les pictogrammes sont demandés avec un point, rien que le Nginx refuserait", site.icones.every((n) => /^[a-z]+\.[a-z0-9-]+$/.test(n)) && site.refusNginx.length === 0);
  check("l'attribution de Mapbox est masquée (choix de l'utilisateur ; ses liens sortiraient du kiosque)", await mur((r) => [...r.querySelectorAll(".mapboxgl-ctrl-attrib, .mapboxgl-ctrl-logo, .carte-mur a[href]")].every((e) => { const x = e.getBoundingClientRect(); return x.width === 0 || x.height === 0; })));
  await capture(page, "explorer-carte-repos.png");

  // La voiture garée, puis la carte vide.
  await toucher(page, (r) => r.querySelector(".exb-noms .rep.voiture")); await page.waitForTimeout(700);
  check("toucher la voiture : sa fiche du mur", (await feuille()) === "Votre voiture");
  await toucher(page, (r) => r.querySelector(".feuille .tete .x")); await calme();
  await toucher(page, (r) => r.querySelector(".recentrer")); await calme();
  const vide = await versPage([4.8418, 45.7583]);
  await page.mouse.click(vide.x, vide.y); await page.waitForTimeout(700);
  check("toucher la carte vide : aucune feuille", (await feuille()) === "");

  // Un lieu des tuiles, puis un arrêt : la fiche DU MUR, dans l'ordre et sans empilement.
  let pt = await versPage([4.83923, 45.75865]); // le parking inventé, dont le nom n'est pas affiché (catégorie Transports)
  await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(900);
  check("toucher un lieu sur la carte : la fiche du mur s'ouvre", (await feuille()) === "Parking Central", await feuille());
  check("la fiche dit la sorte du lieu en français", /^parking/i.test(await mur((r) => r.querySelector(".feuille .tete .s").textContent)));
  check("elle se ferme d'une croix (« × », premier niveau)", (await mur((r) => r.querySelector(".feuille .tete .x").innerHTML)).includes("M6 6l12 12"));
  check("son nom paraît sur le bloc", await dansCarte((c) => !!c.choix() && c.choix().name === "Parking Central" && c.vus().some((x) => x.name === "Parking Central")));
  await capture(page, "explorer-carte-lieu.png");
  await toucher(page, (r) => r.querySelector(".feuille .tete .x")); await calme();
  check("sa croix ferme tout depuis le premier niveau", await mur((r) => r.querySelector(".feuille").hidden && !r.querySelector(".cherche").hidden));

  // Les résultats sur la carte, puis le trajet : tracé, gardé replié, gardé après la croix, gardé après Accueil.
  await chercher(page, "arts"); await page.waitForTimeout(900); await calme();
  const pins = await mur((r) => [...r.querySelectorAll(".igor-mur-num")].map((b) => { const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2, w: x.width, ok: !/\d/.test(b.textContent) && !!b.querySelector("canvas") }; }));
  check("recherche : de petites épingles sans chiffre sur la carte (cible d'au moins 56 px)", pins.length === 3 && pins.every((p) => p.ok && p.w >= 56));
  const bandeRes = await mur((r) => r.querySelector(".bas-ex").getBoundingClientRect().top);
  check("recherche : la première épingle est cadrée au-dessus de la liste", pins.length > 0 && pins[0].y < bandeRes);
  await mur((r) => r.querySelector(".igor-mur-num").click()); await page.waitForTimeout(700);
  check("une épingle touchée ouvre la fiche du mur", (await feuille()) === "Musée des Beaux-Arts");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Itinéraire"));
  await page.waitForTimeout(900); await calme();
  check("itinéraire : le trajet est tracé sur la carte, à plat", (await trace()) && await dansCarte((c) => c.map.getPitch() < 0.5));
  check("itinéraire : un point à chaque station du parcours, avec son nom", await dansCarte((c) => { const s = c.map.getSource("igor-mur-stations"); const d = s && s._data; const n = d && d.features ? d.features.map((f) => f.properties.nom) : []; return !!c.map.getLayer("igor-mur-stations") && n.join("|") === "Cordeliers|Bellecour|Hôtel de Ville"; }));
  const depart = site.geoAppels.filter((a) => a.chemin === "call/route").pop();
  check("itinéraire : il part de la maison, la géolocalisation toujours pas demandée", !!depart && depart.b.from[0] === 45.76 && depart.b.from[1] === 4.84 && (await page.evaluate(() => window.__geo)) === 0);
  // Le trajet entier dans la carte visible : entre la recherche et la feuille, ou la rangée du bas.
  const entier = async () => { const p = [await versPage([4.84, 45.76]), await versPage([4.8336, 45.767])], b = await mur((r) => { const f = r.querySelector(".bas-ex").getBoundingClientRect(), s = r.querySelector(".sous-ex").getBoundingClientRect(); return { haut: r.querySelector(".cherche").getBoundingClientRect().bottom, bas: r.querySelector(".feuille").offsetParent ? f.top : s.top }; }); return p.every((q) => q.y > b.haut && q.y < b.bas && q.x > 0 && q.x < 1080); };
  check("fiche ouverte : le trajet entier est cadré au-dessus d'elle", await entier());
  await capture(page, "explorer-carte-itineraire.png");
  await toucher(page, (r) => r.querySelector(".poignee .plier")); await page.waitForTimeout(500); await calme();
  check("replier garde le trajet, sa case paraît, il tient en entier dans la carte", (await trace()) && (await entier()) && await mur((r) => !r.querySelector(".feuille").offsetParent && !!r.querySelector(".trajet-pastille")));
  await capture(page, "explorer-carte-replie.png");
  await toucher(page, (r) => r.querySelector(".trajet-pastille")); await calme();
  check("rouvrir : la feuille revient, le trajet aussi", (await trace()) && await mur((r) => !!r.querySelector(".feuille").offsetParent && r.querySelector(".feuille").textContent.includes("14:04 → 14:26")));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x")); await page.waitForTimeout(500); await calme();
  check("la croix de l'itinéraire : la fiche s'en va, le trajet reste tracé et entier", (await trace()) && (await entier()) && await mur((r) => !r.querySelector(".feuille").offsetParent));
  await toucher(page, (r) => r.querySelector(".poignee .plier")); await toucher(page, (r) => r.querySelector(".feuille .tete .x")); await toucher(page, (r) => r.querySelector(".poignee .fermer-res"));
  check("tout fermé : le trajet reste, les épingles des résultats sont retirées", (await trace()) && await mur((r) => r.querySelectorAll(".igor-mur-num").length === 0));
  await accueil(page); await page.waitForTimeout(700); await versExplorer(page); await calme();
  check("Accueil puis Explorer : le trajet est toujours tracé, sa case visible", (await trace()) && await mur((r) => !!r.querySelector(".trajet-pastille")));
  await capture(page, "explorer-carte-retour.png");

  // Le panneau « Carte » : fond, lumière, nord. Le fond change au même endroit, le trajet est remis.
  const bouton = (nom) => page.evaluate((nom) => { const b = [...document.querySelector("igor-toile").shadowRoot.querySelectorAll(".filtre-lieux button")].find((x) => x.textContent.trim() === nom); if (b) b.click(); return !!b; }, nom);
  await raccourci(page, "Carte"); await page.waitForTimeout(400);
  await capture(page, "explorer-panneau-carte.png");
  check("panneau « Carte » : la mesure de fluidité se lit", await mur((r) => /images par seconde|Glissez la carte/.test(r.querySelector(".filtre-lieux .mesure").textContent)));
  const vueAvant = await dansCarte((c) => { const k = c.map.getCenter(); return { lat: k.lat, lon: k.lng, z: c.map.getZoom() }; });
  const sat = await bouton("Satellite"); await page.waitForTimeout(1200); await calme();
  const v2 = await dansCarte((c) => { const k = c.map.getCenter(); return { f: c.fond(), lat: k.lat, lon: k.lng, z: c.map.getZoom(), garde: JSON.parse(localStorage.getItem("igor.mur.explorer.fond")) }; });
  check("« Satellite » : le fond change, au même endroit, gardé sur le mur, le trajet remis", sat && v2.f === "satellite" && v2.garde === "satellite" && Math.abs(v2.lat - vueAvant.lat) < 0.002 && Math.abs(v2.lon - vueAvant.lon) < 0.002 && Math.abs(v2.z - vueAvant.z) < 0.3 && (await trace()), JSON.stringify(v2));
  await dansCarte((c) => c.mettreFond("maquette")); await calme();
  check("la maquette revient, avec le trajet", (await trace()) && await dansCarte((c) => !!c.bloc()));
  await mur((r) => { const f = r.querySelector(".filtre-lieux .fx"); if (f && f.offsetParent) f.click(); });

  // « Recentrer » : la maison, sans rien effacer.
  await dansCarte((c) => c.map.jumpTo({ center: [4.90, 45.80] })); await toucher(page, (r) => r.querySelector(".recentrer")); await calme();
  check("« Recentrer » ramène à la maison, le trajet reste", (await trace()) && await dansCarte((c) => Math.abs(c.map.getCenter().lng - 4.84) < 0.001));
  await toucher(page, (r) => r.querySelector(".passe .effacer")); await page.waitForTimeout(400);
  check("« Effacer » l'efface de la carte, et sa case", !(await trace()) && await mur((r) => !r.querySelector(".trajet-pastille")));
  // Un trajet venu d'une pièce (« Ouvrir l'Explorer », événement « trajet-mur ») : il devient le trajet gardé.
  await mur((r) => { r.dispatchEvent(new CustomEvent("trajet-mur", { detail: { itineraire: { a: "Gare de la Pièce", minutes: 12, tracé: [{ pied: true, coords: [[4.84, 45.76], [4.842, 45.762]] }, { couleur: "#3366cc", coords: [[4.842, 45.762], [4.85, 45.77]] }] } } })); });
  await page.waitForTimeout(500); await calme();
  check("un trajet venu d'une pièce est tracé et gardé, « Maison → Gare de la Pièce », 12 min", (await trace()) && /Maison → Gare de la Pièce.*12 min/.test(await mur((r) => r.querySelector(".passe").textContent)));
  check("aucune fenêtre ouverte hors du kiosque, aucun lien suivi", site.fenetres === 0 && page.url().endsWith("/site/app/mur/"));
  check("aucune erreur dans la page (avec la carte)", !site.erreurs);
  if (process.argv.includes("--dehors")) console.log("adresses extérieures demandées par la page : " + ([...new Set(site.dehors)].join(", ") || "aucune"));
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
