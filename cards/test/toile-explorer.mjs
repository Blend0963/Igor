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
  check("0.90.1 : la carte descend jusqu'au bas de l'écran (aucune bande grise sous elle)", await dansToile(page, (r) => { const c = r.querySelector(".explorer .carte-mur"); return !!c && Math.round(c.getBoundingClientRect().bottom) >= 1900; }));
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
  check("feuille repliée : la poignée dit ce qui attend (« Trajet vers … · Rouvrir »)", (await dansToile(page, (r) => r.querySelector(".poignee .plier").textContent)).includes("Trajet vers Musée des Beaux-Arts"));
  check("feuille repliée : la pastille « Maison → … · 27 min » est sur la carte", await dansToile(page, (r) => { const p = r.querySelector(".trajet-pastille"); return !p.hidden && !!p.offsetParent && p.textContent.includes("Maison → Musée des Beaux-Arts · transports 27 min") && p.getBoundingClientRect().height >= 88; }));
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  check("un toucher la rouvre, telle qu'elle était (le trajet choisi compris)", await dansToile(page, (r) => !!r.querySelector(".feuille").offsetParent && r.querySelector(".feuille .heures").textContent.includes("14:08") && r.querySelector(".trajet-pastille").hidden));
  await toucher(page, (r) => r.querySelector(".feuille .tete .n"));
  check("toucher l'en-tête replie aussi", await dansToile(page, (r) => !r.querySelector(".feuille").offsetParent));
  await toucher(page, (r) => r.querySelector(".trajet-pastille"));
  check("la pastille rouvre l'itinéraire", await dansToile(page, (r) => !!r.querySelector(".feuille").offsetParent && r.querySelector(".feuille .tete .n").textContent.startsWith("Maison → Musée")));

  // ----- la croix de l'itinéraire : la fiche s'en va, le trajet reste ; puis fiche du lieu → résultats → recherche -----
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  check("la croix de l'itinéraire dégage la carte : plus de feuille ouverte, la pastille du trajet est là", await dansToile(page, (r) => !r.querySelector(".feuille").offsetParent && !r.querySelector(".trajet-pastille").hidden && r.querySelector(".bas-ex").getBoundingClientRect().height < 120));
  check("dessous, la fiche du lieu attend, repliée (« Musée des Beaux-Arts · Rouvrir »)", (await dansToile(page, (r) => r.querySelector(".poignee .plier").textContent)).startsWith("Musée des Beaux-ArtsRouvrir"));
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  check("un toucher rouvre la fiche du lieu", (await dansToile(page, (r) => r.querySelector(".feuille .tete .n").textContent)) === "Musée des Beaux-Arts" && await dansToile(page, (r) => !!r.querySelector(".feuille .depuis") && !!r.querySelector(".feuille").offsetParent));
  check("le trajet n'est pas effacé : sa pastille reste", await dansToile(page, (r) => !r.querySelector(".trajet-pastille").hidden));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  check("la croix de la fiche revient aux résultats", await dansToile(page, (r) => r.querySelector(".feuille").hidden && r.querySelectorAll(".resultats button").length === 3));
  await toucher(page, (r) => r.querySelector(".poignee .fermer-res"));
  check("la croix des résultats rend la recherche et les raccourcis, seule", await dansToile(page, (r) => r.querySelector(".feuille").hidden && r.querySelector(".resultats").hidden && r.querySelector(".poignee").hidden && !r.querySelector(".cherche").hidden && !r.querySelector(".raccourcis").hidden));
  check("le trajet attend toujours (pastille), tout fermé", await dansToile(page, (r) => !r.querySelector(".trajet-pastille").hidden));

  // ----- quitter l'Explorer et y revenir : le trajet est encore là ; « Effacer le trajet » l'efface -----
  await accueil(page);
  await page.waitForTimeout(600);
  await versExplorer(page);
  check("Accueil puis Explorer : la pastille du trajet est toujours là", await dansToile(page, (r) => { const p = r.querySelector(".trajet-pastille"); return !p.hidden && !!p.offsetParent; }));
  await toucher(page, (r) => r.querySelector(".trajet-pastille"));
  await page.waitForTimeout(300);
  check("elle rouvre l'itinéraire, le trajet choisi gardé", (await dansToile(page, (r) => r.querySelector(".feuille .heures").textContent)).includes("14:08"));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Effacer le trajet"));
  check("« Effacer le trajet » : plus de pastille, la recherche revient", await dansToile(page, (r) => r.querySelector(".trajet-pastille").hidden && r.querySelector(".feuille").hidden && !r.querySelector(".cherche").hidden));
  check("le Nginx du mur n'aurait rien refusé", site.refusNginx.length === 0);

  // ----- « Gardés » et l'arrêt épinglé sur l'accueil -----
  await toucher(page, (r) => [...r.querySelectorAll(".raccourcis button")].find((b) => b.textContent === "Gardés"));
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
  await toucher(page, (r) => [...r.querySelectorAll(".raccourcis button")].find((b) => b.textContent === "Pharmacies"));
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
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(600);
  await versExplorer(page);
  const C = "document.querySelector('igor-toile').shadowRoot.querySelector('.carte-mur igor-gps-card')";
  const pret = await attendre(page, `(() => { const c = ${C}; return !!(c && c.map && c.mapboxCfg && c.map.loaded && c.map.loaded()); })()`, 20000);
  check("la carte du mur est dessinée par le vrai mapbox-gl", pret);
  await page.waitForTimeout(1200);
  const dansCarte = (fn, arg) => page.evaluate(([f, a, C]) => new Function("c", "a", "return (" + f + ")(c, a)")(eval(C), a), [fn.toString(), arg, C]);
  const ouvertes = () => dansCarte((c) => [...c.shadowRoot.querySelectorAll(".pvig, .mappick, #panel, .mapboxgl-popup")].filter((e) => { const r = e.getBoundingClientRect(); return !e.hidden && getComputedStyle(e).display !== "none" && r.width > 0 && r.height > 0; }).length);

  // La position, c'est la maison : géolocalisation du navigateur jamais demandée, carte centrée sur la maison.
  const ici = await dansCarte((c) => { const k = c.map.getCenter(); return { geo: window.__geo, sur: window.isSecureContext, lat: k.lat, lon: k.lng, pos: c.pos, conf: c.config.local_gps }; });
  check("la géolocalisation du navigateur n'est jamais demandée sur le mur (" + ici.geo + " demande)", ici.sur === true && ici.geo === 0);
  check("la carte est centrée sur la maison, pas sur la position du navigateur (" + ici.lat.toFixed(3) + ", " + ici.lon.toFixed(3) + ")", Math.abs(ici.lat - 45.76) < 0.01 && Math.abs(ici.lon - 4.84) < 0.01 && Array.isArray(ici.pos) && Math.abs(ici.pos[1] - 45.76) < 0.001 && Math.abs(ici.pos[0] - 4.84) < 0.001);

  // Les pictogrammes : demandés « mdi.nom » (le Nginx du mur refuse « : » et « %3A »), tous tracés.
  const sansTrace = () => dansCarte((c) => [...c.shadowRoot.querySelectorAll("ha-icon")].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !(i.shadowRoot.querySelector("path").getAttribute("d") || "").startsWith("M"); }).map((i) => i.getAttribute("icon")));
  await attendre(page, `(() => { const c = ${C}; return [...c.shadowRoot.querySelectorAll("#dside ha-icon")].every((i) => (i.shadowRoot.querySelector("path").getAttribute("d") || "").startsWith("M")); })()`, 5000);
  const vides = await sansTrace();
  check("tous les pictogrammes visibles de la carte ont leur tracé" + (vides.length ? " (vides : " + vides.join(", ") + ")" : ""), vides.length === 0);
  check("les pictogrammes sont demandés avec un point (« mdi.home »), rien que le Nginx refuserait", site.icones.includes("mdi.home") && site.icones.every((n) => /^[a-z]+\.[a-z0-9-]+$/.test(n)) && site.refusNginx.length === 0);

  // Les boutons de droite : Nord, 2D/3D et Maison ; ni « Ma position » ni « Recentrer ».
  const boutons = await dansCarte((c) => [...c.shadowRoot.querySelectorAll("#dside button")].filter((b) => getComputedStyle(b).display !== "none").map((b) => { const r = b.getBoundingClientRect(), ap = getComputedStyle(b, "::after"); return { id: b.id, w: r.width, h: r.height, picto: !!b.querySelector("ha-icon") || !!b.querySelector("b"), libelle: (b.querySelector("small") ? b.querySelector("small").textContent : ap.content.replace(/"/g, "")), taille: parseFloat(b.querySelector("small") ? getComputedStyle(b.querySelector("small")).fontSize : ap.fontSize), fond: getComputedStyle(b).backgroundColor, matiere: getComputedStyle(b).backgroundImage }; }));
  check("boutons de la carte : Nord, 2D/3D, Satellite, lumière, Maison, et eux seuls (" + boutons.map((b) => b.id).join(", ") + ")", boutons.map((b) => b.id).join(",") === "orient,vue3d,murfond,murlumiere,murmaison");
  check("boutons de la carte : 88 px au moins, un pictogramme et un libellé lisible (16 px au moins)", boutons.every((b) => b.w >= 88 && b.h >= 88 && b.picto && b.libelle && b.libelle !== "none" && b.taille >= 16));
  // Matière 175 : le bouton rond en relief du mur (la bosse, un dégradé de deux couleurs pleines).
  check("boutons de la carte : opaques", boutons.every((b) => /^rgb\(/.test(b.fond) || /^linear-gradient\(145deg, rgb\([^a]*\), rgb\([^a]*\)\)$/.test(b.matiere)));
  check("l'attribution de Mapbox est masquée (choix de l'utilisateur ; ses liens sortiraient du kiosque)", await dansCarte((c) => c.config.hide_attribution === true && [...c.shadowRoot.querySelectorAll(".mapboxgl-ctrl-attrib, .mapboxgl-ctrl-logo, a[href]")].every((e) => { const r = e.getBoundingClientRect(); return r.width === 0 || r.height === 0; })));
  // Matière 175 : ce qui flotte sur la carte est du verre fumé dense (MATIERE.flottant), opaque à 96 % sous son voile.
  check("les panneaux du mur sont opaques (verre fumé dense, 90 % au moins)", await dansToile(page, (r) => [".passe", ".cherche", ".raccourcis button"].every((q) => { const m = /^rgba?\(([^)]*)\)$/.exec(getComputedStyle(r.querySelector(".explorer " + q)).backgroundColor), v = m ? m[1].split(",").map(Number) : []; return v.length === 3 || v[3] >= 0.9; })));
  // Le fond : Mapbox Standard à ses couleurs, éclairé selon l'heure à la maison (jamais le thème « Igor » toujours de nuit).
  const fond = await dansCarte((c) => ({ theme: c.themeGet(), lumiere: c.lightGet(), preset: c.mbPreset, palette: Object.keys(c.mbPalette()).length, style: c.mapboxCfg && c.mapboxCfg.style, attendu: (() => { const h = new Date().getHours(); return h < 6 || h >= 21 ? "night" : h < 8 ? "dawn" : h < 18 ? "day" : "dusk"; })() }));
  check("fond du mur : Mapbox Standard à ses couleurs, lumière automatique (" + fond.preset + "), pas le thème toujours de nuit", fond.theme === "mapbox" && fond.lumiere === "auto" && fond.palette === 0 && fond.preset === fond.attendu && fond.style === "mapbox://styles/mapbox/standard");
  // La lumière au doigt : Auto → Jour → Nuit → Auto, appliquée tout de suite et gardée sur le mur.
  const bl = await dansCarte((c) => { const r = c.shadowRoot.querySelector("#murlumiere").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const lumiere = () => dansCarte((c) => ({ l: c.shadowRoot.querySelector("#murlumiere").getAttribute("data-l"), preset: c.mbPreset, carte: c.map.getConfigProperty("basemap", "lightPreset"), garde: localStorage.getItem("igor.mur.lumiere") }));
  await page.mouse.click(bl.x, bl.y); await page.waitForTimeout(300);
  const jour = await lumiere();
  await page.mouse.click(bl.x, bl.y); await page.waitForTimeout(300);
  const nuit = await lumiere();
  await page.mouse.click(bl.x, bl.y); await page.waitForTimeout(300);
  const auto = await lumiere();
  check("lumière au doigt : Jour (clair), Nuit (sombre), puis Auto ; gardée sur le mur", jour.l === "Jour" && jour.preset === "day" && jour.garde === "day" && nuit.l === "Nuit" && nuit.preset === "night" && nuit.garde === "night" && auto.l === "Auto" && auto.preset === fond.attendu && auto.garde === "auto");
  // La voiture garée devant la maison : son repère à côté de celui de la maison (au doigt : 64 px).
  await attendre(page, `(() => { const c = ${C}; return !!c.shadowRoot.querySelector(".carmk"); })()`, 8000);
  const reperes = await dansCarte((c) => { const v = c.shadowRoot.querySelector(".carmk"), m = c.shadowRoot.querySelector(".homemk"); if (!v || !m) return null; const a = v.querySelector("i").getBoundingClientRect(), b = m.querySelector(".hm-ic").getBoundingClientRect(); return { v: { x: a.left + a.width / 2, y: a.top + a.height / 2, w: a.width }, m: { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width }, police: parseFloat(getComputedStyle(v.querySelector("span")).fontSize) }; });
  check("la voiture garée a son repère sur la carte du mur, à côté de la maison, lisible", !!reperes && reperes.v.w >= 64 && reperes.m.w >= 64 && reperes.police >= 18 && Math.abs(reperes.v.x - reperes.m.x) >= 50);
  await capture(page, "explorer-carte-repos.png");
  if (reperes) {
    await page.mouse.click(reperes.v.x, reperes.v.y);
    await page.waitForTimeout(700);
    check("toucher la voiture : sa fiche du mur, aucune fiche de la carte", (await dansToile(page, (r) => (r.querySelector(".feuille .tete .n") || {}).textContent)) === "Votre voiture" && (await ouvertes()) === 0);
    await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  }

  // Un toucher sur la carte vide : rien de la carte ne s'ouvre (ni bulle « Nouvel itinéraire », ni fiche, ni panneau).
  await page.mouse.click(420, 760);
  await page.waitForTimeout(700);
  check("toucher la carte vide : aucune bulle ni fiche de la carte, aucune feuille", (await ouvertes()) === 0 && await dansToile(page, (r) => r.querySelector(".feuille").hidden));

  // Un lieu et un arrêt posés dans les calques de lieux de la carte, là où le doigt va toucher.
  await dansCarte((c, nom) => {
    const m = c.map, a = m.unproject([420, 760]), b = m.unproject([640, 1000]);
    m.addSource("banc-lieux", { type: "geojson", data: { type: "FeatureCollection", features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [a.lng, a.lat] }, properties: { name: "Café du Banc", subclass: "cafe", class: "amenity", id: "n42" } },
      { type: "Feature", geometry: { type: "Point", coordinates: [b.lng, b.lat] }, properties: { name: nom, subclass: "bus_stop", class: "highway", id: "n43" } }] } });
    // Le calque des lieux de la carte (« igor-lieux-db », que lit son placeAt), redessiné en ronds sur ces deux points.
    if (m.getLayer("igor-lieux-db")) m.removeLayer("igor-lieux-db");
    m.addLayer({ id: "igor-lieux-db", type: "circle", source: "banc-lieux", paint: { "circle-radius": 16, "circle-color": "#e2a94a" } });
    window.__banc = { a: [a.lng, a.lat], b: [b.lng, b.lat] };
  }, ARRET_CARTE);
  await page.waitForTimeout(800);
  const ou = (k) => dansCarte((c, k) => { const p = c.map.project(window.__banc[k]), r = c.map.getCanvas().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; }, k);
  let pt = await ou("a");
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(900);
  check("toucher un lieu sur la carte : la fiche DU MUR s'ouvre", (await dansToile(page, (r) => !r.querySelector(".feuille").hidden && r.querySelector(".feuille .tete .n") ? r.querySelector(".feuille .tete .n").textContent : "")) === "Café du Banc");
  check("toucher un lieu sur la carte : aucune bulle ni fiche de la carte", (await ouvertes()) === 0);
  check("la fiche dit la sorte du lieu en français (« Café »), pas le mot d'OpenStreetMap", /^Caf[ée]/i.test(await dansToile(page, (r) => r.querySelector(".feuille .tete .s").textContent)));
  check("la fiche ouverte depuis la carte se ferme d'une croix (« × », premier niveau)", (await dansToile(page, (r) => r.querySelector(".feuille .tete .x").innerHTML)).includes("M6 6l12 12"));
  await page.waitForTimeout(700);
  // Le cadrage tient compte de la hauteur réelle de la feuille : le lieu est dans la bande de carte visible.
  const bande = await dansToile(page, (r) => ({ haut: r.querySelector(".haut-ex").getBoundingClientRect().bottom, bas: r.querySelector(".bas-ex").getBoundingClientRect().top }));
  pt = await ou("a");
  check("le lieu ouvert est cadré dans la carte visible, au-dessus de la feuille (y " + Math.round(pt.y) + ", feuille à " + Math.round(bande.bas) + ")", pt.y > bande.haut && pt.y < bande.bas - 20);
  await capture(page, "explorer-carte-lieu.png");

  // Replier pour voir la carte, puis toucher l'arrêt : sa fiche remplace celle du lieu (pas d'empilement).
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  await page.waitForTimeout(300);
  pt = await ou("b");
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(900);
  const arretCarte = await dansToile(page, (r) => ({ nom: r.querySelector(".feuille .tete .n").textContent, departs: !!r.querySelector(".feuille .departs"), x: r.querySelector(".feuille .tete .x").innerHTML, vue: !!r.querySelector(".feuille").offsetParent }));
  check("toucher un arrêt sur la carte : la fiche d'arrêt du mur, à la place de celle du lieu", arretCarte.nom === ARRET_CARTE && arretCarte.departs && arretCarte.x.includes("M6 6l12 12") && arretCarte.vue);
  const passage = site.geoAppels.find((a) => a.chemin === "transit" && a.q.includes("quai"));
  check("un nom avec ' ( ) ! * part encodé : le Nginx du mur ne refuse rien", !!passage && !/['()!*]/.test(passage.q) && site.refusNginx.length === 0);
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  check("sa croix ferme tout depuis le premier niveau", await dansToile(page, (r) => r.querySelector(".feuille").hidden && !r.querySelector(".cherche").hidden));

  // Les résultats numérotés sur la carte, puis le trajet : tracé, gardé replié, gardé après la croix, gardé après Accueil.
  await chercher(page, "arts");
  await page.waitForTimeout(900);
  check("recherche : de petites épingles sans chiffre sur la carte (cible d'au moins 56 px)", await dansCarte((c) => { const n = [...c.shadowRoot.querySelectorAll(".igor-mur-num")]; return n.length === 3 && n.every((b) => b.getBoundingClientRect().width >= 56 && !/\d/.test(b.textContent) && !!b.querySelector("canvas")); }));
  // L'inclinaison donnée à deux doigts reste : pendant le geste (zoom du pincement), à son bout, et après un suivi/rafraîchissement.
  check("inclinaison : gardée pendant et après un geste à deux doigts, et après un rafraîchissement", await dansCarte(async (c) => {
    c.map.jumpTo({ pitch: 50 });
    c.map.fire("zoom", { originalEvent: { type: "touchmove" } });
    const pendant = c.map.getPitch();
    c.map.fire("zoomend", { originalEvent: { type: "touchend" } });
    c.map.fire("pitchend", { originalEvent: { type: "touchend" } });
    await new Promise((r) => setTimeout(r, 700));
    const apres = c.map.getPitch();
    c.viewKey = null; if (c.hass) c.hass = c.hass;
    await new Promise((r) => setTimeout(r, 1200));
    const refresh = c.map.getPitch();
    c.map.jumpTo({ pitch: 0 });
    return Math.abs(pendant - 50) < 1 && Math.abs(apres - 50) < 1 && Math.abs(refresh - 50) < 1;
  }));
  // Le filtre des lieux : « Lieux » > « Tout masquer » coupe les lieux de la carte (réglage gardé sur le mur), « Tout afficher » les rend.
  await toucher(page, (r) => [...r.querySelectorAll(".raccourcis button")].find((b) => b.textContent === "Lieux"));
  await page.waitForTimeout(300);
  check("filtre : les familles de la carte et « Tout masquer »", await dansToile(page, (r) => { const f = r.querySelector(".filtre-lieux"); return !f.hidden && f.querySelectorAll(".fg button").length === 9 && f.textContent.includes("Manger et boire") && f.textContent.includes("Tout masquer"); }));
  await toucher(page, (r) => [...r.querySelectorAll(".filtre-lieux .tout")].find((b) => b.textContent === "Tout masquer"));
  await page.waitForTimeout(400);
  check("filtre : tout masqué, les lieux sont cachés et le choix est gardé", await dansCarte((c) => c.poiOff === true && (!c.map.getLayer("igor-lieux") || c.map.getLayoutProperty("igor-lieux", "visibility") === "none")) && (await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("igor-place-fam-off") || "{}")).length)) === 9);
  await toucher(page, (r) => [...r.querySelectorAll(".filtre-lieux .tout")].find((b) => b.textContent === "Tout afficher"));
  await page.waitForTimeout(400);
  check("filtre : tout affiché, les lieux reviennent", await dansCarte((c) => c.poiOff === false && c.placesOn() === true));
  await toucher(page, (r) => r.querySelector(".filtre-lieux .fx"));
  const num = await dansCarte((c) => { const r = c.shadowRoot.querySelector(".igor-mur-num").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const bandeRes = await dansToile(page, (r) => r.querySelector(".bas-ex").getBoundingClientRect().top);
  check("recherche : les numéros sont cadrés au-dessus de la liste", num.y < bandeRes);
  await page.mouse.click(num.x, num.y);
  await page.waitForTimeout(700);
  check("un numéro touché sur la carte ouvre la fiche du mur, sans bulle de la carte", (await dansToile(page, (r) => r.querySelector(".feuille .tete .n").textContent)) === "Musée des Beaux-Arts" && (await ouvertes()) === 0);
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Itinéraire"));
  await page.waitForTimeout(900);
  const trace = () => dansCarte((c) => !!c.map.getSource("igor-mur-trajet") && !!c.map.getLayer("igor-mur-trajet-ligne") && !!c.map.getLayer("igor-mur-trajet-marche"));
  check("itinéraire : le trajet est tracé sur la carte", await trace());
  check("itinéraire : un point à chaque station du parcours, avec son nom", await dansCarte((c) => { const s = c.map.getSource("igor-mur-stations"); const d = s && s._data; const n = d && d.features ? d.features.map((f) => f.properties.nom) : []; return !!c.map.getLayer("igor-mur-stations") && n.join("|") === "Cordeliers|Bellecour|Hôtel de Ville"; }));
  const depart = site.geoAppels.filter((a) => a.chemin === "call/route").pop();
  check("itinéraire : il part de la maison, la géolocalisation toujours pas demandée", !!depart && depart.b.from[0] === 45.76 && depart.b.from[1] === 4.84 && (await page.evaluate(() => window.__geo)) === 0);
  // La capture après le glissement de la carte (prise pendant, le moteur logiciel du banc la rend noire).
  await dansCarte((c) => new Promise((ok) => { if (!c.map.isMoving()) return ok(); c.map.once("moveend", ok); }));
  await page.waitForTimeout(600);
  // Feuille haute ouverte, la capture de la page entière rend la carte vide sur ce banc (moteur logiciel) alors que
  // le moteur l'a bien dessinée : la bande de carte est donc aussi capturée seule, où elle paraît telle quelle.
  await page.screenshot({ path: new URL("./sortie/explorer-carte-itineraire-bande.png", import.meta.url).pathname, clip: { x: 0, y: 0, width: 1080, height: 700 } });
  await capture(page, "explorer-carte-itineraire.png");
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  await page.waitForTimeout(900);
  check("replier garde le trajet, la pastille « Trajet vers … » paraît", (await trace()) && await dansToile(page, (r) => !r.querySelector(".feuille").offsetParent && !r.querySelector(".trajet-pastille").hidden));
  // Replié, le trajet entier est visible entre la pastille et la poignée.
  const vis = await dansCarte((c) => { const r = c.map.getCanvas().getBoundingClientRect(); return [[4.84, 45.76], [4.8336, 45.767]].map((p) => { const q = c.map.project(p); return { x: r.left + q.x, y: r.top + q.y }; }); });
  const bande2 = await dansToile(page, (r) => ({ haut: r.querySelector(".haut-ex").getBoundingClientRect().bottom, bas: r.querySelector(".bas-ex").getBoundingClientRect().top }));
  check("replié : le trajet entier tient dans la carte dégagée", vis.every((p) => p.y > bande2.haut && p.y < bande2.bas && p.x > 0 && p.x < 1080 - 130));
  await capture(page, "explorer-carte-replie.png");
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  check("rouvrir : la feuille revient, le trajet aussi", (await trace()) && await dansToile(page, (r) => !!r.querySelector(".feuille").offsetParent && r.querySelector(".feuille").textContent.includes("14:04 → 14:26")));
  // Feuille ouverte : le trajet entier est cadré dans la carte restée visible au-dessus d'elle.
  await page.waitForTimeout(900);
  const visO = await dansCarte((c) => { const r = c.map.getCanvas().getBoundingClientRect(); return [[4.84, 45.76], [4.8336, 45.767]].map((p) => { const q = c.map.project(p); return { x: r.left + q.x, y: r.top + q.y }; }); });
  const bandeO = await dansToile(page, (r) => ({ haut: r.querySelector(".haut-ex").getBoundingClientRect().bottom, bas: r.querySelector(".bas-ex").getBoundingClientRect().top }));
  check("fiche ouverte : le trajet entier est cadré au-dessus de la fiche (elle commence à " + Math.round(bandeO.bas) + " px)", bandeO.bas - bandeO.haut >= 240 && visO.every((p) => p.y > bandeO.haut && p.y < bandeO.bas && p.x > 0 && p.x < 1080 - 130));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  await page.waitForTimeout(900);
  const visX = await dansCarte((c) => { const r = c.map.getCanvas().getBoundingClientRect(); return [[4.84, 45.76], [4.8336, 45.767]].map((p) => { const q = c.map.project(p); return { x: r.left + q.x, y: r.top + q.y }; }); });
  const bandeX = await dansToile(page, (r) => ({ haut: r.querySelector(".haut-ex").getBoundingClientRect().bottom, bas: r.querySelector(".bas-ex").getBoundingClientRect().top, feuille: !!r.querySelector(".feuille").offsetParent, pastille: r.querySelector(".trajet-pastille").textContent }));
  check("la croix de l'itinéraire : la fiche s'en va, le trajet reste tracé et la carte le montre en entier", (await trace()) && !bandeX.feuille && bandeX.bas > 1400 && visX.every((p) => p.y > bandeX.haut && p.y < bandeX.bas));
  check("sa pastille « Maison → Musée des Beaux-Arts · transports 22 min » est là pour rouvrir la fiche", bandeX.pastille.startsWith("Maison → Musée des Beaux-Arts · transports 22 min"));
  await capture(page, "explorer-carte-croix.png");
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  await toucher(page, (r) => r.querySelector(".poignee .fermer-res"));
  check("tout fermé : le trajet reste tracé, les numéros des résultats sont retirés", (await trace()) && await dansCarte((c) => c.shadowRoot.querySelectorAll(".igor-mur-num").length === 0));
  await accueil(page);
  await page.waitForTimeout(700);
  await versExplorer(page);
  await page.waitForTimeout(500);
  check("Accueil puis Explorer : le trajet est toujours tracé, sa pastille visible", (await trace()) && await dansToile(page, (r) => !r.querySelector(".trajet-pastille").hidden));
  await capture(page, "explorer-carte-retour.png");
  // Le fond de carte rechargé (jour, nuit, secours) emporte les tracés : le trajet gardé revient.
  await dansCarte((c) => { c.map.setStyle({ version: 8, sources: {}, layers: [{ id: "fond", type: "background", paint: { "background-color": "#203050" } }] }); });
  await attendre(page, `(() => { const c = ${C}; return !!c.map.getSource("igor-mur-trajet"); })()`, 5000);
  check("le fond de carte rechargé : le trajet est remis", await trace());
  // Plan ou Satellite, au doigt : la carte repart sur l'autre fond, au même endroit, le trajet remis.
  // (L'écran finit de glisser avant qu'on vise un bouton : le rendu logiciel du banc peut le ralentir.)
  await attendre(page, `(() => { const c = ${C}; return Math.abs(c.getBoundingClientRect().left) < 1; })()`, 5000);
  await page.waitForTimeout(300);
  const vueAvant = await dansCarte((c) => { const k = c.map.getCenter(); return { lat: k.lat, lon: k.lng, z: c.map.getZoom() }; });
  const bf = await dansCarte((c) => { const b = c.shadowRoot.querySelector("#murfond"), r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: b.getAttribute("data-l") }; });
  await page.mouse.click(bf.x, bf.y);
  await attendre(page, `(() => { const c = ${C}; return !!(c.map && c.mapboxCfg && c.mapboxCfg.style === "mapbox://styles/mapbox/standard-satellite" && c.map.loaded() && c.map.getSource("igor-mur-trajet")); })()`, 20000);
  const sat = await dansCarte((c) => { const k = c.map.getCenter(); return { style: c.mapboxCfg && c.mapboxCfg.style, garde: localStorage.getItem("igor.mur.fond"), l: c.shadowRoot.querySelector("#murfond").getAttribute("data-l"), lat: k.lat, lon: k.lng, z: c.map.getZoom() }; });
  check("« Satellite » : la carte passe à Mapbox Standard Satellite, le choix est gardé sur le mur", bf.l === "Satellite" && sat.style === "mapbox://styles/mapbox/standard-satellite" && sat.garde === "satellite" && sat.l === "Plan");
  check("fond changé : la carte reste où l'on regardait, le trajet est remis", Math.abs(sat.lat - vueAvant.lat) < 0.002 && Math.abs(sat.lon - vueAvant.lon) < 0.002 && Math.abs(sat.z - vueAvant.z) < 0.3 && (await trace()));
  check("fond changé : la géolocalisation toujours pas demandée", (await page.evaluate(() => window.__geo)) === 0);
  await capture(page, "explorer-carte-satellite.png");
  await page.mouse.click(bf.x, bf.y);
  await attendre(page, `(() => { const c = ${C}; return !!(c.map && c.mapboxCfg && c.mapboxCfg.style === "mapbox://styles/mapbox/standard" && c.map.loaded() && c.map.getSource("igor-mur-trajet")); })()`, 20000);
  check("« Plan » : retour à Mapbox Standard", await dansCarte((c) => c.mapboxCfg.style === "mapbox://styles/mapbox/standard" && localStorage.getItem("igor.mur.fond") === "plan"));
  // Le bouton « Maison » recentre sur la maison, sans rien effacer.
  await dansCarte((c) => c.map.jumpTo({ center: [4.90, 45.80] }));
  const bm = await dansCarte((c) => { const r = c.shadowRoot.querySelector("#murmaison").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.click(bm.x, bm.y);
  await page.waitForTimeout(900);
  const ctr = await dansCarte((c) => { const p = c.map.project([4.84, 45.76]), r = c.map.getCanvas().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; });
  check("« Maison » recentre la carte sur la maison (dans la carte visible), le trajet reste", ctr.x > 200 && ctr.x < 880 && ctr.y > 150 && ctr.y < 1450 && (await trace()));
  await toucher(page, (r) => r.querySelector(".trajet-pastille"));
  await page.waitForTimeout(500);
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Effacer le trajet"));
  await page.waitForTimeout(300);
  check("« Effacer le trajet » l'efface de la carte, et sa pastille", !(await trace()) && await dansToile(page, (r) => r.querySelector(".trajet-pastille").hidden));
  // Un trajet venu d'une pièce (« Ouvrir l'Explorer », événement « trajet-mur ») : il devient le trajet gardé.
  await dansToile(page, (r) => { r.dispatchEvent(new CustomEvent("trajet-mur", { detail: { itineraire: { a: "Gare de la Pièce", minutes: 12, tracé: [{ pied: true, coords: [[4.84, 45.76], [4.842, 45.762]] }, { couleur: "#3366cc", coords: [[4.842, 45.762], [4.85, 45.77]] }] } } })); });
  await page.waitForTimeout(400);
  check("un trajet venu d'une pièce est tracé et gardé, avec sa pastille « Maison → Gare de la Pièce · 12 min »", (await trace()) && (await dansToile(page, (r) => { const p = r.querySelector(".trajet-pastille"); return !p.hidden && p.textContent.startsWith("Maison → Gare de la Pièce · 12 min"); })));
  check("aucune fenêtre ouverte hors du kiosque, aucun lien suivi", site.fenetres === 0 && page.url().endsWith("/site/app/mur/"));
  check("aucune erreur dans la page (avec la carte)", !site.erreurs);
  if (process.argv.includes("--dehors")) console.log("adresses extérieures demandées par la page : " + ([...new Set(site.dehors)].join(", ") || "aucune"));
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
