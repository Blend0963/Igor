// Essai du lot L3 du mur complet : l'Explorer, les trajets et les transports.
//   node cards/test/toile-explorer-l3.mjs
// Données simulées (igor-geo, le site du mur), le vrai moteur mapbox-gl pour la carte (style vide, pas de tuiles).
// Ce qui est vérifié : le trajet en quatre modes (une seule demande au site, la rangée qui passe à la ligne, un mode
// touché montre son tracé, un mode en échec absent), « Envoyer au téléphone » (l'ordre destination avec le mode,
// « Aucun téléphone ne peut recevoir ce trajet »), la fiche d'une station-service (prix et avis d'Igor), la fiche
// d'un arrêt (ligne touchée mise en avant, alerte entière au toucher, entités HTML décodées), les passages de
// l'accueil (pastilles colorées, touchables, repli par igor-geo quand le site ne les donne pas), la bande vide du
// bas retirée, le bandeau de rue absent du mur, les arrêts de la carte en épingles sans texte.
// L'appui long sur la carte : la fiche du point (adresse d'igor-geo, sinon les coordonnées), « Itinéraire jusqu'ici »,
// le glisser et le toucher court sans fiche.
// Captures 1080×1920 dans cards/test/sortie/L3-*.png et A-point.png.
import { playwright, check, bilan, ouvrirMur, dansToile, toucher as toucherBrut, attendre, capture, MOTEUR_CARTE, ARGS_CARTE } from "./toile-banc.mjs";
// Un vrai toucher, l'élément d'abord amené dans la vue (une fiche longue défile, comme au doigt).
async function toucher(page, fn) {
  // Seule la feuille défile (scrollIntoView ferait aussi glisser les écrans, cachés par overflow).
  await dansToile(page, `(r) => { const e = (${fn.toString()})(r), f = e && e.closest && e.closest(".feuille"); if (!f) return; const a = e.getBoundingClientRect(), b = f.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) f.scrollTop += a.top - b.top - (b.height - a.height) / 2; }`);
  await page.waitForTimeout(120);
  return toucherBrut(page, fn);
}

const { chromium } = playwright();
const browser = await chromium.launch({ args: ARGS_CARTE });
const aller = (page, nom) => page.evaluate((n) => document.querySelector("igor-toile").veille.aller(n), nom).then(() => page.waitForTimeout(400));
const ecran = (page) => dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran);

const ALERTE = "Ligne J : travaux &eacute;t&eacute; 2027 &amp; &laquo;&nbsp;bus de remplacement&nbsp;&raquo; entre Ermont et Paris Saint-Lazare, les week-ends du 3 au 25. " +
  "Pr&#233;voyez 20 minutes de plus. Les trains directs sont supprim&#xE9;s ; renseignez-vous avant de partir sur l'application de l'exploitant.";
const ARRETS = [
  { id: "n1", name: "Gare Centre", subclass: "station", lat: 45.7605, lon: 4.8405 },
  { id: "n2", name: "Terreaux", subclass: "bus_stop", lat: 45.7672, lon: 4.834 },
];
const DEPARTS = {
  ok: true, enabled: true, source: "prim",
  departures: [
    { mode: "Transilien", line: "J", color: "#CDC83F", text_color: "#000000", direction: "Ermont - Eaubonne", min: 4, realtime: true },
    { mode: "Transilien", line: "J", color: "#CDC83F", text_color: "#000000", direction: "Ermont - Eaubonne", min: 19, realtime: true },
    { mode: "Transilien", line: "J", color: "#CDC83F", text_color: "#000000", direction: "Ermont - Eaubonne", min: 34, realtime: true },
    { mode: "Transilien", line: "J", color: "#CDC83F", text_color: "#000000", direction: "Paris Saint-Lazare", min: 7, realtime: true },
    { mode: "Bus", line: "30", color: "#2E7D32", text_color: "#FFFFFF", direction: "Mairie", min: 2, realtime: true },
  ],
  disruptions: [ALERTE],
};
const STATION = { name: "Station du Centre", address: "Avenue du Banc", lat: 45.7631, lon: 4.8452, kind: "fuel", id: "n77" };
const RESULTATS = [STATION, { name: "Musée des Beaux-Arts", address: "Place des Terreaux", lat: 45.767, lon: 4.8336, kind: "museum", id: "w123" }];
const TRANSPORTS = {
  mode: "transports", minutes: 56,
  options: [
    { trip_s: 3360, duration: 3200, dep: "14:04", arr: "15:00", transfers: 1, walk_min: 9, lines: [{ kind: "train", line: "J", color: "#CDC83F", text_color: "#000000" }],
      legs: [
        { mode: "pedestrian", from: "Maison", to: "Gare Centre", dep: "14:04", duration: 300, distance: 350, coords: [[4.84, 45.76], [4.8405, 45.7605]] },
        { mode: "train", kind: "train", line: "J", color: "#CDC83F", text_color: "#000000", headsign: "Ermont - Eaubonne", from: "Gare Centre", to: "Musée", dep: "14:10", stops: 5, duration: 2700, departure: { name: "Gare Centre", platform: "2", hhmm: "14:10" }, coords: [[4.8405, 45.7605], [4.8336, 45.767]] },
      ] },
    { trip_s: 3900, duration: 3700, dep: "14:12", arr: "15:17", transfers: 0, walk_min: 14, lines: [{ kind: "bus", line: "30", color: "#2E7D32" }], legs: [] },
  ],
};
const MODES = [
  { mode: "voiture", minutes: 18, distance_m: 12400, retard_min: 5, tracé: [[4.84, 45.76], [4.842, 45.764], [4.8336, 45.767]] },
  TRANSPORTS,
  { mode: "pied", minutes: 130, distance_m: 9800, tracé: [[4.84, 45.76], [4.8336, 45.767]] },
  { mode: "velo", minutes: 41, distance_m: 10500, tracé: [[4.84, 45.76], [4.838, 45.7635], [4.8336, 45.767]] },
];
let sansAdresse = false;
function geo(chemin, q, m, b) {
  if (chemin === "call/car_limit" && m === "POST") return [200, sansAdresse ? { enabled: false } : { enabled: true, ok: true, limit: 50, town: "Villebanc", street: "Rue du Banc" }];
  if (chemin === "call/car_search" && m === "POST") return [200, { ok: true, results: RESULTATS }];
  if (chemin === "call/car_fuel" && m === "POST") return [200, { ok: true, stations: [
    { id: "1", lat: 45.7632, lon: 4.8451, brand: "Station du Centre", prices: { gazole: 1.889, e10: 1.769, sp98: 1.919, e85: "x", gplc: 99 }, rupture: { sp95: "temporaire" } },
    { id: "2", lat: 45.78, lon: 4.86, prices: { gazole: 1.5 } },
  ] }];
  if (chemin === "places/near") {
    if ((q.get("s") || "").includes("station")) return [200, { ok: true, places: ARRETS }];
    return [200, { ok: true, places: [] }];
  }
  if (chemin === "places/info") return [200, { ok: true, place: { name: "Station du Centre", opening_hours: "Mo-Su 06:00-22:00" } }];
  if (chemin === "transit") return [200, DEPARTS];
  if (chemin === "call/route") return [400, { error: "le mur passe par /toile/trajet" }];
  return null;
}
// Le site du mur : le trajet en quatre modes (réglable), l'avis d'Igor, les passages.
function nouveauSite() {
  const s = { trajets: [], avis: [], modes: MODES, envois: [], telephones: 1 };
  s.routes = (chemin, m, corps) => {
    if (chemin === "/toile/trajet" && m === "POST") { s.trajets.push(corps); return [200, { ok: true, a: corps.nom, modes: s.modes }]; }
    if (chemin === "/toile/lieu" && m === "POST") { s.avis.push(corps); return [200, { ok: true, text: "Ouverte jusqu'à 22 h ; le gazole y est &lt;moins cher&gt; qu'autour." }]; }
    return undefined;
  };
  return s;
}
async function envoisSurveilles(page, s) {
  await page.route("**/site/app/mur/api/toile/envoyer", (route) => {
    s.envois.push(JSON.parse(route.request().postData() || "{}"));
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, telephones: s.telephones }) });
  });
}
async function chercher(page, q) {
  await page.evaluate((q) => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".cherche textarea"); c.value = q; c.dispatchEvent(new Event("input")); c.dispatchEvent(new CustomEvent("valider")); }, q);
  await page.waitForTimeout(600);
}
const PASSAGES = { etat: "ok", arret: { nom: "Gare Centre", sorte: "station" }, departs: [
  { mode: "train", ligne: "J", direction: "Ermont - Eaubonne", min: 4, couleur: "#CDC83F", texte: "#000000" },
  { mode: "bus", ligne: "30", direction: "Mairie", min: 2, retard: 1, couleur: "#2E7D32", texte: "#FFFFFF" },
  { mode: "tram", ligne: "T1", direction: "Campus", min: 9, couleur: "url(x)" },
] };

// ===== premier passage : sans carte (fiches, rangée, envois, accueil) =====
{
  const s = nouveauSite();
  const { page, site, context } = await ouvrirMur(browser, { geo, routes: s.routes, passages: PASSAGES });
  await envoisSurveilles(page, s);
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(500);
  // L'Explorer d'abord : il retient la maison (l'accueil s'en sert pour son repli).
  await aller(page, "explorer");

  // ----- la fiche d'une station-service : prix et avis d'Igor -----
  await chercher(page, "station");
  await toucher(page, (r) => r.querySelectorAll(".resultats button")[0]);
  await page.waitForTimeout(900);
  const prix = await dansToile(page, (r) => [...r.querySelectorAll(".feuille .prix div")].map((d) => d.textContent));
  check("station : les prix du flux (gazole 1,889 €/L), la rupture dite, les valeurs fausses non communiquées", prix.length === 6 && prix[0] === "Gazole1,889€/L" && prix[1] === "SP95-E101,769€/L" && prix[2] === "SP95rupture" && prix[3] === "SP981,919€/L" && prix[4] === "SuperéthanolNon communiqué" && prix[5] === "GPLcNon communiqué");
  const appelPrix = site.geoAppels.find((a) => a.chemin === "call/car_fuel");
  check("station : les prix demandés à igor-geo (car_fuel, 1 km) par la porte du mur", !!appelPrix && appelPrix.b.radius_km === 1 && appelPrix.site === "1");
  const avis = await dansToile(page, (r) => { const a = r.querySelector(".feuille .avis"); return a && !a.hidden ? a.textContent : ""; });
  check("station : l'avis d'Igor affiché, entités décodées, en texte", avis.includes("Ouverte jusqu'à 22 h ; le gazole y est <moins cher> qu'autour.") && await dansToile(page, (r) => !r.querySelector(".feuille .avis b, .feuille .avis i:not(.oeil i)")));
  const corpsAvis = s.avis[0] || {};
  check("avis : des faits seulement (v, id, nom, position, sous-classe, distance, horaires), rien d'autre", corpsAvis.v === 1 && corpsAvis.id === "n77" && corpsAvis.nom === "Station du Centre" && corpsAvis.sous_classe === "fuel" && typeof corpsAvis.distance_m === "number" && corpsAvis.mode === "pedestrian" && corpsAvis.tags && corpsAvis.tags.opening_hours === "Mo-Su 06:00-22:00"
    && Object.keys(corpsAvis).every((k) => ["v", "id", "nom", "lat", "lon", "sous_classe", "distance_m", "mode", "tags"].includes(k)));
  check("station : « Itinéraire » en premier", (await dansToile(page, (r) => r.querySelector(".feuille .actions button").textContent)) === "Itinéraire");
  await capture(page, "L3-station.png");

  // ----- l'itinéraire en quatre modes -----
  const routesAvant = site.geoAppels.filter((a) => a.chemin === "call/route").length;
  await toucher(page, (r) => r.querySelector(".feuille .actions button"));
  await page.waitForTimeout(800);
  const modes = await dansToile(page, (r) => [...r.querySelectorAll(".feuille .modes button")].map((b) => { const x = b.getBoundingClientRect(); return { t: b.textContent, h: x.height, w: x.width, l: x.left, r: x.right, on: b.classList.contains("on") }; }));
  check("itinéraire : une rangée de quatre modes, chacun son temps (« Voiture 18 min · Transports 56 min · À pied 2 h 10 · Vélo 41 min »)", modes.map((m) => m.t).join(" | ") === "Voiture18 mindont 5 min de trafic | Transports56 min | À pied2 h 109,8 km | Vélo41 min10,5 km", JSON.stringify(modes.map((m) => m.t)));
  const fiche = await dansToile(page, (r) => { const x = r.querySelector(".feuille").getBoundingClientRect(); return { l: x.left, r: x.right }; });
  check("itinéraire : la rangée passe à la ligne (rien de coupé), cibles de 56 px au moins", modes.every((m) => m.h >= 56 && m.w >= 56 && m.l >= fiche.l && m.r <= fiche.r));
  check("itinéraire : les transports choisis d'abord, leur détail (heures, étapes)", modes[1].on && (await dansToile(page, (r) => r.querySelector(".feuille .heures").textContent)).includes("14:04 → 15:00"));
  check("itinéraire : UNE demande au site (lat, lon, nom), aucune route demandée à igor-geo", s.trajets.length === 1 && s.trajets[0].nom === "Station du Centre" && Object.keys(s.trajets[0]).sort().join(",") === "lat,lon,nom" && site.geoAppels.filter((a) => a.chemin === "call/route").length === routesAvant);
  await capture(page, "L3-itineraire-modes.png");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .modes button")].find((b) => b.dataset.mode === "velo"));
  await page.waitForTimeout(300);
  check("un mode touché : son détail (vélo, 41 min, 10,5 km)", (await dansToile(page, (r) => r.querySelector(".feuille .heures").textContent)) === "Vélo41 min" && (await dansToile(page, (r) => r.querySelector(".feuille .modes button.on").dataset.mode)) === "velo");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Envoyer au téléphone"));
  await page.waitForTimeout(300);
  check("« Envoyer au téléphone » : l'ordre destination avec le mode choisi (vélo → bicycle)", s.envois.length === 1 && s.envois[0].mode === "bicycle" && s.envois[0].nom === "Station du Centre" && s.envois[0].lat === STATION.lat);
  check("… et il le dit : « Envoyé au téléphone. »", (await dansToile(page, (r) => r.querySelector(".feuille .etat").textContent)) === "Envoyé au téléphone.");
  s.telephones = 0;
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .modes button")].find((b) => b.dataset.mode === "voiture"));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Envoyer au téléphone"));
  await page.waitForTimeout(300);
  check("aucun téléphone : « Aucun téléphone ne peut recevoir ce trajet. » (voiture → car), aucun lien", s.envois[1] && s.envois[1].mode === "car" && (await dansToile(page, (r) => r.querySelector(".feuille .etat").textContent)) === "Aucun téléphone ne peut recevoir ce trajet." && !(await dansToile(page, (r) => r.querySelector(".feuille a"))));
  check("la pastille du trajet dit le mode (« voiture 18 min ») une fois la fiche repliée", await (async () => { await toucher(page, (r) => r.querySelector(".poignee .plier")); return (await dansToile(page, (r) => r.querySelector(".trajet-pastille").textContent)).includes("Maison → Station du Centre · voiture 18 min"); })());
  await toucher(page, (r) => r.querySelector(".poignee .plier"));

  // ----- la fiche d'un arrêt : ligne touchée, alerte entière -----
  // La croix de l'itinéraire le replie sur la carte ; la poignée rouvre la fiche du lieu, sa croix les résultats.
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  await toucher(page, (r) => r.querySelector(".poignee .fermer-res"));
  await toucher(page, (r) => [...r.querySelectorAll(".passe .d button")][0]);
  await page.waitForTimeout(800);
  check("bandeau du haut : un passage touché ouvre la fiche de son arrêt, sa ligne mise en avant", (await dansToile(page, (r) => r.querySelector(".feuille .tete .n").textContent)) === "Gare Centre" && await dansToile(page, (r) => !r.querySelector(".feuille .focus").hidden && r.querySelector(".feuille .focus").textContent.includes("Ermont - Eaubonne")));
  check("bandeau du haut : les pastilles aux couleurs des lignes", await dansToile(page, (r) => r.querySelector(".passe .d .pastille").style.background.replace(/\s/g, "") === "rgb(205,200,63)"));
  const focus = await dansToile(page, (r) => [...r.querySelectorAll(".feuille .focus .h span")].map((x) => x.textContent));
  check("ligne mise en avant : tous ses prochains départs (4, 19, 34 min), pas seulement deux", focus.join(",") === "4min,19min,34min");
  const alerte = await dansToile(page, (r) => r.querySelector(".feuille button.alerte").textContent);
  check("alerte : entités HTML décodées (été, &, « … »), rien de brut", alerte.includes("travaux été 2027 & « bus de remplacement »") && !/&[a-z#0-9]+;/i.test(alerte));
  check("alerte : coupée, avec « Toucher pour lire tout »", alerte.includes("…") && alerte.includes("Toucher pour lire tout") && !alerte.includes("l'application de l'exploitant"));
  await toucher(page, (r) => r.querySelector(".feuille button.alerte"));
  check("alerte touchée : le texte entier", (await dansToile(page, (r) => r.querySelector(".feuille button.alerte").textContent)).includes("Les trains directs sont supprimés ; renseignez-vous avant de partir sur l'application de l'exploitant."));
  await capture(page, "L3-arret-ligne.png");
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .departs .d")].find((d) => d.textContent.includes("Mairie")));
  check("une autre ligne touchée : elle passe en avant", await dansToile(page, (r) => r.querySelector(".feuille .focus").textContent.includes("Mairie") && r.querySelector(".feuille .departs .d.on").textContent.includes("Mairie")));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .focus button")].find((b) => b.textContent === "Toutes les lignes"));
  check("« Toutes les lignes » revient au tableau", await dansToile(page, (r) => r.querySelector(".feuille .focus").hidden && !r.querySelector(".feuille .departs .d.on")));

  // ----- l'accueil : pastilles colorées, touchables -----
  await aller(page, "accueil");
  await page.waitForTimeout(600);
  const lignes = await dansToile(page, (r) => [...r.querySelectorAll(".accueil .passages button.ligne")].map((b) => ({ t: b.textContent, fond: b.querySelector(".pastille").style.background.replace(/\s/g, ""), encre: b.querySelector(".pastille").style.color.replace(/\s/g, ""), h: b.getBoundingClientRect().height })));
  check("accueil : chaque passage est un bouton avec la couleur officielle de sa ligne (couleur fausse → celle du mode), texte lisible", lignes.length === 3 && lignes[0].fond === "rgb(205,200,63)" && lignes[0].encre === "rgb(0,0,0)" && lignes[1].fond === "rgb(46,125,50)" && lignes[1].encre === "rgb(255,255,255)" && lignes[2].fond === "rgb(46,156,124)" && lignes[2].encre === "rgb(0,0,0)" && lignes.every((l) => l.h >= 56), JSON.stringify(lignes));
  await capture(page, "L3-accueil-passages.png");
  await toucher(page, (r) => [...r.querySelectorAll(".accueil .passages button.ligne")][1]);
  await page.waitForTimeout(900);
  check("accueil : une ligne touchée ouvre l'Explorer sur la fiche de l'arrêt, cette ligne en avant", (await ecran(page)) === "explorer" && (await dansToile(page, (r) => r.querySelector(".feuille .tete .n").textContent)) === "Gare Centre" && await dansToile(page, (r) => r.querySelector(".feuille .focus").textContent.includes("Mairie")));
  check("aucune erreur dans la page", !site.erreurs);
  await context.close();
}

// ===== l'accueil quand le site ne donne pas les passages : le chemin de la fiche d'Explorer =====
{
  const s = nouveauSite();
  const { page, site, context } = await ouvrirMur(browser, { geo, routes: s.routes, passages: { etat: "indisponible" } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await page.waitForTimeout(500);
  await aller(page, "accueil");
  await page.waitForTimeout(900);
  const titre = await dansToile(page, (r) => r.querySelector(".accueil .passages .t").textContent);
  const lignes = await dansToile(page, (r) => [...r.querySelectorAll(".accueil .passages button.ligne")].map((b) => b.textContent));
  check("repli : les passages de l'arrêt le plus proche, par igor-geo (« Gare Centre »)", titre === "Prochains passages · Gare Centre" && lignes.length >= 3 && lignes.some((l) => l.includes("Ermont - Eaubonne")), JSON.stringify({ titre, lignes }));
  check("repli : la panne n'est pas affichée", !(await dansToile(page, (r) => r.querySelector(".accueil .passages").textContent.includes("ne répondent pas"))));
  // Sans igor-geo non plus : la panne, comme avant.
  await context.close();
  const { page: p2, context: c2 } = await ouvrirMur(browser, { geo: (c) => (c === "places/near" ? [503, { error: "non" }] : null), passages: { etat: "indisponible" } });
  await attendre(p2, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await p2.waitForTimeout(500);
  await aller(p2, "accueil");
  await p2.waitForTimeout(900);
  check("repli impossible : « Les passages ne répondent pas », comme avant", await dansToile(p2, (r) => r.querySelector(".accueil .passages").textContent.includes("Les passages ne répondent pas")));
  check("aucune erreur dans la page (repli)", !site.erreurs);
  await c2.close();
}

// ===== un mode en échec, un site d'avant la route =====
{
  const s = nouveauSite();
  s.modes = MODES.filter((m) => m.mode !== "pied").concat([{ mode: "avion", minutes: 3 }, { mode: "velo", minutes: 1 }, { mode: "voiture" }]);
  const { page, context } = await ouvrirMur(browser, { geo, routes: s.routes });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await aller(page, "explorer");
  await chercher(page, "musée");
  await toucher(page, (r) => r.querySelectorAll(".resultats button")[1]);
  await page.waitForTimeout(500);
  await toucher(page, (r) => r.querySelector(".feuille .actions button"));
  await page.waitForTimeout(600);
  check("un mode en échec est absent ; un mode inconnu ou en double, ignoré", (await dansToile(page, (r) => [...r.querySelectorAll(".feuille .modes button")].map((b) => b.dataset.mode).join(","))) === "voiture,transports,velo");
  s.modes = [];
  await context.close();
}

// ===== second passage : avec la carte =====
if (!MOTEUR_CARTE) check("mapbox-gl est installé (npm install dans cards/) pour les essais de la carte", false);
else {
  const s = nouveauSite();
  const { page, site, context } = await ouvrirMur(browser, { geo, routes: s.routes, carte: true });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await aller(page, "explorer");
  const C = "document.querySelector('igor-toile').shadowRoot.querySelector('.carte-mur igor-gps-card')";
  check("la carte du mur est dessinée par le vrai mapbox-gl", await attendre(page, `(() => { const c = ${C}; return !!(c && c.map && c.map.loaded && c.map.loaded()); })()`, 20000));
  await page.waitForTimeout(800);
  const dansCarte = (fn, arg) => page.evaluate(([f, a, C]) => new Function("c", "a", "return (" + f + ")(c, a)")(eval(C), a), [fn.toString(), arg, C]);

  // Les arrêts : une épingle de leur mode, sans texte (comme l'application), ni bulle ni liste de lignes.
  const arrets = await dansCarte((c) => { c.tlLayers(c.map); const m = c.map, L = m.getLayer("igor-tl-stc"); return { type: L && L.type, min: L && L.minzoom, texte: L ? m.getLayoutProperty("igor-tl-stc", "text-field") : "?", icone: JSON.stringify(m.getLayoutProperty("igor-tl-stc", "icon-image")), stt: !!m.getLayer("igor-tl-stt"), sts: !!m.getLayer("igor-tl-sts") }; });
  check("arrêts de la carte : une épingle de leur mode (symbole), sans texte, plus de bulle ni de liste de lignes", arrets.type === "symbol" && arrets.min === 12.5 && arrets.texte == null && arrets.icone.includes("igl|transport|subway-variant") && arrets.icone.includes("igl|transport|tram") && !arrets.stt && !arrets.sts, JSON.stringify(arrets));

  // La bande vide du bas : la carte et la poignée descendent jusqu'à la barre.
  const bande = await dansToile(page, (r) => ({ pan: Math.round(r.querySelector(".pan.explorer").getBoundingClientRect().bottom), barre: Math.round(r.querySelector(".ecrans").getBoundingClientRect().bottom) }));
  check("plus de bande vide de 96 px : l'écran va jusqu'à la barre (" + bande.pan + " / " + bande.barre + ")", bande.pan === bande.barre);
  // Le bandeau de rue de la carte (la rue de la maison) n'apparaît pas sur le mur, même renseigné.
  await dansCarte((c) => { const s = c.shadowRoot.querySelector("#street"); s.textContent = "Avenue de la Maison"; s.hidden = false; });
  check("le bandeau de rue n'est pas affiché sur le mur (il passait sous la poignée)", await dansCarte((c) => getComputedStyle(c.shadowRoot.querySelector("#street")).display === "none"));

  // Le tracé du mode touché.
  await chercher(page, "station");
  await toucher(page, (r) => r.querySelectorAll(".resultats button")[1]);
  await page.waitForTimeout(500);
  await toucher(page, (r) => r.querySelector(".feuille .actions button"));
  await page.waitForTimeout(900);
  const trace = () => dansCarte((c) => { const s = c.map.getSource("igor-mur-trajet"), d = s && (s._data || (s.serialize && s.serialize().data)); return d && d.features ? d.features.map((f) => f.properties.couleur + (f.properties.marche ? "·marche" : "") + "·" + f.geometry.coordinates.length) : null; });
  const tTransports = await trace();
  check("transports : leurs étapes tracées (marche en pointillés, la ligne J en sa couleur)", JSON.stringify(tTransports) === JSON.stringify(["#e2a94a·marche·2", "#CDC83F·2"]), JSON.stringify(tTransports));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .modes button")].find((b) => b.dataset.mode === "velo"));
  await page.waitForTimeout(500);
  check("vélo touché : son tracé (vert, trois points)", JSON.stringify(await trace()) === JSON.stringify(["#7bc47f·3"]));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .modes button")].find((b) => b.dataset.mode === "pied"));
  await page.waitForTimeout(500);
  check("à pied touché : son tracé en pointillés", JSON.stringify(await trace()) === JSON.stringify(["#ece7de·marche·2"]));
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .modes button")].find((b) => b.dataset.mode === "voiture"));
  await page.waitForTimeout(500);
  check("voiture touchée : son tracé (bleu)", JSON.stringify(await trace()) === JSON.stringify(["#62b6ea·3"]));
  check("toujours une seule demande de trajet au site", s.trajets.length === 1);
  await page.waitForTimeout(600);
  await capture(page, "L3-itineraire-carte.png");
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  await page.waitForTimeout(900);
  await capture(page, "L3-trajet-replie.png");

  // Une station touchée sur la carte (une station du flux sous le doigt) : la fiche du mur avec ses prix.
  // Replié sur l'itinéraire : la poignée rouvre la fiche du lieu (sous l'itinéraire), sa croix les résultats.
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  await toucher(page, (r) => r.querySelector(".poignee .plier"));
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  await toucher(page, (r) => r.querySelector(".poignee .fermer-res"));
  const ou = await dansCarte((c) => {
    c.fluxFuel = [{ id: "flux1", kind: "fuel", p: [4.8452, 45.7631], label: "Station du Banc", brand: "Station du Banc", prices: { gazole: 1.879, sp98: 1.999 }, rupture: { e10: "definitive" } }];
    c.map.jumpTo({ center: [4.8452, 45.7631], zoom: 16 });
    const q = c.map.project([4.8452, 45.7631]), r = c.map.getCanvas().getBoundingClientRect();
    return { x: r.left + q.x, y: r.top + q.y };
  });
  await page.waitForTimeout(400);
  const avantPrix = site.geoAppels.filter((a) => a.chemin === "call/car_fuel").length;
  await page.mouse.click(ou.x, ou.y);
  await page.waitForTimeout(900);
  const pc = await dansToile(page, (r) => ({ n: (r.querySelector(".feuille .tete .n") || {}).textContent, prix: [...r.querySelectorAll(".feuille .prix div")].map((d) => d.textContent) }));
  check("station touchée sur la carte : sa fiche du mur avec les prix déjà lus par la carte", pc.n === "Station du Banc" && pc.prix[0] === "Gazole1,879€/L" && pc.prix[1] === "SP95-E10rupture définitive" && pc.prix[3] === "SP981,999€/L" && site.geoAppels.filter((a) => a.chemin === "call/car_fuel").length === avantPrix, JSON.stringify(pc));
  await capture(page, "L3-station-carte.png");

  // ----- l'appui long sur la carte : la fiche du point touché -----
  // Sur la station même : l'appui long l'emporte, le clic qui suit n'ouvre pas sa fiche.
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  const appuyer = async (x, y, ms, dx) => { await page.mouse.move(x, y); await page.mouse.down(); if (dx) { await page.mouse.move(x + dx / 2, y, { steps: 4 }); await page.mouse.move(x + dx, y, { steps: 4 }); } await page.waitForTimeout(ms); await page.mouse.up(); await page.waitForTimeout(600); };
  const fichePoint = () => dansToile(page, (r) => { const f = r.querySelector(".feuille"); return f && !f.hidden ? { n: (f.querySelector(".tete .n") || {}).textContent, s: (f.querySelector(".tete .s") || {}).textContent, b: [...f.querySelectorAll(".actions button")].map((b) => b.textContent) } : null; });
  const limites = () => site.geoAppels.filter((a) => a.chemin === "call/car_limit");
  // Un glisser lent (le doigt bouge) : la carte bouge, aucune fiche.
  const centreAvant = await dansCarte((c) => c.map.getCenter().lng);
  await appuyer(ou.x, ou.y + 200, 800, 120);
  check("un glisser n'ouvre aucune fiche (la carte a bougé)", (await fichePoint()) === null && (await dansCarte((c) => c.map.getCenter().lng)) !== centreAvant);
  // Un toucher court sur le fond : rien non plus.
  await appuyer(ou.x, ou.y + 200, 100);
  check("un toucher court sur le fond n'ouvre aucune fiche", (await fichePoint()) === null);
  check("ni glisser ni toucher court ne demandent l'adresse", limites().length === 0);
  const ou2 = await dansCarte((c) => { c.map.jumpTo({ center: [4.8452, 45.7631], zoom: 16 }); const q = c.map.project([4.8452, 45.7631]), r = c.map.getCanvas().getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
  await page.waitForTimeout(300);
  await appuyer(ou2.x, ou2.y, 900);
  const fp = await fichePoint();
  check("appui long sur la station : la fiche du point (adresse d'igor-geo), pas celle de la station", fp && fp.n === "Rue du Banc, Villebanc" && /^45,763\d\d N, 4,845\d\d E$/.test(fp.s) && fp.b.filter((x) => x !== "Wikipédia" && x !== "Site web").join("|") === "Itinéraire jusqu'ici|Au téléphone|Plus", JSON.stringify(fp));
  const l1 = limites();
  check("l'adresse est demandée une fois, position au dix-millième", l1.length === 1 && Math.abs(l1[0].b.latitude - 45.7631) < 2e-4 && String(l1[0].b.latitude).split(".")[1].length <= 4, JSON.stringify(l1));
  check("une épingle sur le point", await dansCarte((c) => c.shadowRoot.querySelectorAll(".igor-mur-point").length === 1));
  await capture(page, "A-point.png");
  const avantTrajets = s.trajets.length;
  await toucher(page, (r) => [...r.querySelectorAll(".feuille .actions button")].find((b) => b.textContent === "Itinéraire jusqu'ici"));
  await page.waitForTimeout(800);
  check("« Itinéraire jusqu'ici » : le trajet en quatre modes vers ce point, nommé par son adresse", s.trajets.length === avantTrajets + 1 && s.trajets[s.trajets.length - 1].nom === "Rue du Banc, Villebanc" && Math.abs(s.trajets[s.trajets.length - 1].lat - 45.7631) < 1e-3
    && (await dansToile(page, (r) => r.querySelectorAll(".feuille .modes button").length)) >= 3, JSON.stringify(s.trajets[s.trajets.length - 1]));
  // Sans géocodage inverse (pas de clé TomTom) : les coordonnées arrondies.
  sansAdresse = true;
  await toucher(page, (r) => r.querySelector(".feuille .tete .x"));
  await page.waitForTimeout(300);
  await appuyer(ou2.x + 150, ou2.y - 150, 900);
  const fp2 = await fichePoint();
  check("sans adresse d'igor-geo : « Ce point » et les coordonnées arrondies", fp2 && fp2.n === "Ce point" && /^45,7\d{4} N, 4,8\d{4} E$/.test(fp2.s), JSON.stringify(fp2));
  check("aucune erreur dans la page (avec la carte)", !site.erreurs);
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
