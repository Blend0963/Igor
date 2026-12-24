// Essai des lueurs du fond du mur (croquis 177) : « pas d'information, pas de lueur ».
// En haut, les lampes allumées (leur couleur, trois paliers) ; en bas, ce qui tourne (violet : un média en lecture ; sinon
// sarcelle : un ventilateur) ; rouge en haut et en bas tant qu'une alerte dure (alarme déclenchée, fumée, fuite).
// D'abord la règle (fonction pure, sans navigateur), puis la page : des calques dont seule l'opacité change, en fondu.
//   node cards/test/toile-lueurs.mjs     (captures lueurs-*.png dans cards/test/sortie/, ou dans $CAPTURES)
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, SORTIE, ETATS_MAISON } from "./toile-banc.mjs";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const source = readFileSync(path.join(SRC, "wall/toile/toile-lueurs.js"), "utf8");
const L = new Function(source + "\nreturn { lueurs: toileLueurs, perime: TOILE_LUEURS_PERIME_MS, css: TOILE_LUEURS_CSS, fond: toileLueursFond };")();
const e = (id, state, attributes = {}) => ({ entity_id: id, state, attributes });
const lampes = (n) => Array.from({ length: n }, (_, i) => e("light.l" + i, "on"));
const dit = (etats, plus = {}) => L.lueurs({ etats, age: 0, mode: "veille", ...plus });
const vaut = (r, haut, force, bas) => r.haut === haut && r.force === force && r.bas === bas;

// ----- la règle (chaque ligne de la légende, planche F) -----
check("tout éteint, silencieux : aucune lueur", vaut(dit([e("light.a", "off"), e("media_player.s", "idle"), e("fan.v", "off")]), "", 0, ""));
check("aucun état du tout : aucune lueur", vaut(dit([]), "", 0, ""));
check("1 lampe : ambre en haut, palier 1", vaut(dit(lampes(1)), "ambre", 1, ""));
check("2 lampes : palier 2", vaut(dit(lampes(2)), "ambre", 2, ""));
check("3 lampes : palier 3 (la force du croquis 193 : 0,35 + 0,3 par lampe)", vaut(dit(lampes(3)), "ambre", 3, ""));
check("30 lampes : palier 3, pas davantage", vaut(dit(lampes(30)), "ambre", 3, ""));
check("une lampe indisponible ou éteinte ne compte pas", vaut(dit([e("light.a", "unavailable"), e("light.b", "off"), e("light.c", "unknown")]), "", 0, ""));
check("un interrupteur allumé n'est pas une lampe", vaut(dit([e("switch.prise", "on"), e("input_boolean.x", "on")]), "", 0, ""));
check("un média en lecture : violet en bas", vaut(dit([e("media_player.salon", "playing")]), "", 0, "violet"));
check("un média en pause ou allumé sans lire : rien", vaut(dit([e("media_player.salon", "paused"), e("media_player.tv", "on")]), "", 0, ""));
check("un ventilateur qui tourne, sans média : sarcelle en bas", vaut(dit([e("fan.salon", "on")]), "", 0, "sarcelle"));
check("média et ventilateur : le média l'emporte (une seule couleur en bas)", vaut(dit([e("fan.salon", "on"), e("media_player.salon", "playing")]), "", 0, "violet"));
check("lampes et musique se montrent ensemble (haut et bas indépendants)", vaut(dit([...lampes(2), e("media_player.salon", "playing")]), "ambre", 2, "violet"));
check("lampes et ventilateur ensemble", vaut(dit([...lampes(1), e("fan.salon", "on")]), "ambre", 1, "sarcelle"));
// L'alerte : prioritaire, en haut et en bas.
const tout = [...lampes(6), e("media_player.salon", "playing"), e("fan.salon", "on")];
check("alarme déclenchée : rouge en haut et en bas, devant tout", vaut(dit([...tout, e("alarm_control_panel.maison", "triggered")]), "rouge", 0, "rouge"));
check("alarme armée ou désarmée : pas d'alerte", vaut(dit([e("alarm_control_panel.maison", "armed_away")]), "", 0, "") && vaut(dit([e("alarm_control_panel.maison", "disarmed")]), "", 0, ""));
check("fumée : rouge", vaut(dit([...tout, e("binary_sensor.fumee", "on", { device_class: "smoke" })]), "rouge", 0, "rouge"));
check("fuite d'eau : rouge", vaut(dit([e("binary_sensor.fuite", "on", { device_class: "moisture" })]), "rouge", 0, "rouge"));
check("un détecteur au repos : pas d'alerte", vaut(dit([e("binary_sensor.fumee", "off", { device_class: "smoke" }), e("binary_sensor.fuite", "off", { device_class: "moisture" })]), "", 0, ""));
check("un détecteur d'une autre sorte (porte, mouvement) n'est pas une alerte", vaut(dit([e("binary_sensor.porte", "on", { device_class: "door" }), e("binary_sensor.mvt", "on", { device_class: "motion" }), e("binary_sensor.sans", "on")]), "", 0, ""));
check("l'alerte finie : les lueurs d'avant reviennent", vaut(dit([...lampes(2), e("media_player.salon", "playing"), e("alarm_control_panel.maison", "disarmed")]), "ambre", 2, "violet"));
// Hors connexion, état inconnu, écrans fermés.
check("jamais lu (au chargement) : aucune lueur", vaut(L.lueurs({ etats: null, age: Infinity, mode: "veille" }), "", 0, ""));
check("états trop vieux (hors connexion) : aucune lueur, même avec une alerte", vaut(dit([...tout, e("alarm_control_panel.maison", "triggered")], { age: L.perime + 1 }), "", 0, ""));
check("états encore frais : la lueur reste (une lecture manquée ne l'éteint pas)", vaut(dit(lampes(2), { age: L.perime - 1 }), "ambre", 2, ""));
check("verrou : aucune lueur", vaut(dit(tout, { mode: "verrou" }), "", 0, ""));
check("écran d'alarme : aucune lueur (il est plein écran)", vaut(dit(tout, { mode: "alarme" }), "", 0, ""));
check("mode inconnu : aucune lueur", vaut(dit(tout, { mode: undefined }), "", 0, ""));
check("la réponse d'Igor (mode toile) garde les lueurs", vaut(dit(lampes(1), { mode: "toile" }), "ambre", 1, ""));
check("reconnexion en cours : aucune lueur", vaut(dit(tout, { reco: true }), "", 0, ""));
check("des états mal formés ne cassent rien", vaut(dit([null, 3, {}, { entity_id: 5 }, e("light.a", "on")]), "ambre", 1, "") && vaut(L.lueurs(null), "", 0, "") && vaut(L.lueurs({ etats: "x", age: 0, mode: "veille" }), "", 0, ""));
check("pas de lueur « Igor écoute » : la règle ne lit ni l'écoute ni la voix", !/ecoute|voix|parle/i.test(source.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")));

// La couleur réelle des lampes (demande du 23 décembre 2026).
const rvb = (r) => r.couleurs.map((c) => c.split(",").map(Number));
const bleue = e("light.b", "on", { rgb_color: [0, 60, 255] }), chaude = e("light.c", "on", { color_temp_kelvin: 2700 }), chaude2 = e("light.d", "on", { color_temp_kelvin: 2500 });
check("une lampe bleue : une lueur bleue", (([r, v, b]) => b === 185 && r < 20 && v < 80)(rvb(dit([bleue]))[0]));
check("un blanc chaud : l'ambre du croquis, à peu près", (([r, v, b]) => r === 185 && v > 109 && v < 131 && b > 39 && b < 81)(rvb(dit([chaude]))[0]));
check("une lampe qui ne dit pas sa couleur : l'ambre", dit(lampes(1)).couleurs.join() === "185,118,42");
check("la couleur par teinte et saturation est lue aussi", rvb(dit([e("light.h", "on", { hs_color: [120, 100] })]))[0].join() === "0,185,0");
check("deux couleurs se montrent ensemble, les voisines se fondent, l'ordre des lampes ne compte pas", dit([bleue, chaude, chaude2]).couleurs.length === 2 && dit([bleue, chaude, chaude2]).couleurs.join(";") === dit([chaude2, chaude, bleue]).couleurs.join(";"));
check("trois couleurs au plus", dit([[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 0, 255]].map((c, i) => e("light.x" + i, "on", { rgb_color: c }))).couleurs.length === 3);
check("une lampe éteinte ne donne pas sa couleur ; une couleur mal formée donne l'ambre", dit([{ ...bleue, state: "off" }, ...lampes(1)]).couleurs.join() === "185,118,42" && dit([e("light.z", "on", { rgb_color: ["x", null, "url(1)"] })]).couleurs.join() === "185,118,42");
check("l'alerte reste rouge, sans couleur de lampe", dit([bleue, e("alarm_control_panel.m", "triggered")]).couleurs.length === 0);

// ----- la feuille : des fondus d'opacité seulement -----
const css = L.css;
check("seule l'opacité est animée (jamais un fond)", (css.match(/transition: [a-z-]+/g) || []).every((t) => t === "transition: opacity" || t === "transition: none") && !/@keyframes|animation:/.test(css));
check("la force du croquis 193 : 0,65, 0,95 puis 1, sur 640 px", /force='1'\][^}]*opacity: \.65/.test(css) && /force='2'\][^}]*opacity: \.95/.test(css) && /\.haut \{ top: 0; height: 640px/.test(css));
check("une lampe : l'ellipse du croquis, à 0,42", L.fond(["1,2,3"]) === "radial-gradient(90% 100% at 50% 0%, rgba(1,2,3,.42), transparent 72%)");
check("la réponse d'Igor est rouge, le réveil ambre, l'Explorer bleu ; l'alerte et le verrou passent devant", dit(lampes(1), { mode: "toile" }).page === "reponse" && dit([], { ecran: "reveil" }).page === "reveil" && dit(lampes(1), { ecran: "explorer" }).page === "explorer" && dit([], {}).page === "" && dit([e("alarm_control_panel.m", "triggered")], { mode: "toile" }).page === "" && dit([], { mode: "verrou", ecran: "reveil" }).page === "" && dit([], { reco: true, ecran: "reveil" }).page === "");
check("1,6 s pour tout, 0,6 s pour l'arrivée d'une alerte", /transition: opacity 1\.6s/.test(css) && /transition: opacity 0?\.6s/.test(css));
check("aucun flou", !/backdrop-filter|filter:/.test(css));
check("prefers-reduced-motion est respecté", /prefers-reduced-motion: reduce/.test(css));

// ----- la page -----
const { chromium } = playwright();
const browser = await chromium.launch();
const DOSSIER = process.env.CAPTURES || SORTIE;
const etats = (plus) => { const o = { ...ETATS_MAISON }; plus.forEach((x) => { o[x.entity_id] = { ...x, last_changed: new Date().toISOString() }; }); return o; };
const op = (page) => dansToile(page, `(r) => { const o = {}; r.querySelectorAll(".lueurs i").forEach((i) => { const n = i.className.replace(" montre", ""); o[n] = Math.max(o[n] || 0, +getComputedStyle(i).opacity); }); return o; }`);
const cible = (page) => dansToile(page, `(r) => { const h = r.host.dataset; return [h.lueurHaut || "", h.lueurForce || "", h.lueurBas || ""].join("/"); }`);
const pose = (page, ms) => page.waitForTimeout(ms);
{
  const { page, site, context } = await ouvrirMur(browser, {});
  site.states = etats([]);
  await attendre(page, () => document.querySelector("igor-toile")?.shadowRoot?.querySelector(".lueurs"));
  const calques = await dansToile(page, `(r) => { const b = r.querySelector(".lueurs"), s = getComputedStyle(b); return { n: b.querySelectorAll("i").length, premier: r.firstElementChild.nextElementSibling === b || r.children[1] === b, pe: s.pointerEvents, z: s.zIndex, fond: getComputedStyle(r.host).backgroundImage }; }`);
  check("neuf calques (deux pour les lampes, la réponse, le réveil, l'Explorer, rouge ; violet, sarcelle, rouge), derrière tout, qui ne prennent aucun toucher", calques.n === 9 && calques.pe === "none" && calques.z === "-1");
  check("le fond du mur n'a plus de halo fixe (la matière unie)", calques.fond === "none");
  await pose(page, 1500);
  let o = await op(page);
  check("maison éteinte : toutes les lueurs à zéro", Object.values(o).every((v) => v === 0) && (await cible(page)) === "//");
  await page.screenshot({ path: path.join(DOSSIER, "lueurs-1-eteinte.png") });

  // Deux lampes : la lueur monte en fondu (pas d'un coup).
  site.states = etats([e("light.salon", "on"), e("light.cuisine", "on")]);
  await attendre(page, () => document.querySelector("igor-toile").dataset.lueurHaut === "ambre", 9000);
  await pose(page, 300);
  o = await op(page);
  check("la lueur ambre monte en fondu (ni à zéro ni à sa force 300 ms après)", o["haut ambre"] > 0 && o["haut ambre"] < 0.8 && (await cible(page)) === "ambre/2/");
  await pose(page, 2200);
  o = await op(page);
  const palier2 = o["haut ambre"];
  check("puis tient son palier (2 lampes : 0,95), le bas reste nu", Math.abs(palier2 - .95) < .001 && o["bas violet"] === 0 && o["bas sarcelle"] === 0 && o["haut rouge"] === 0);
  await page.screenshot({ path: path.join(DOSSIER, "lueurs-2-lumieres.png") });

  // La musique s'ajoute en bas.
  site.states = etats([e("light.salon", "on"), e("light.cuisine", "on"), e("media_player.salon", "playing")]);
  await attendre(page, () => document.querySelector("igor-toile").dataset.lueurBas === "violet", 9000);
  await pose(page, 2400);
  o = await op(page);
  check("lumières + musique : ambre en haut, violet en bas", o["haut ambre"] === palier2 && o["bas violet"] === 1 && o["bas sarcelle"] === 0);
  await page.screenshot({ path: path.join(DOSSIER, "lueurs-3-lumieres-musique.png") });

  // La musique s'arrête, le ventilateur tourne : le violet et la sarcelle se croisent, sans saut.
  site.states = etats([e("light.salon", "on"), e("light.cuisine", "on"), e("fan.salon", "on")]);
  await attendre(page, () => document.querySelector("igor-toile").dataset.lueurBas === "sarcelle", 9000);
  await pose(page, 700);
  o = await op(page);
  check("violet → sarcelle : un fondu croisé (les deux en chemin)", o["bas violet"] > 0 && o["bas violet"] < 1 && o["bas sarcelle"] > 0 && o["bas sarcelle"] < 1);
  // Deux changements qui se suivent, le second avant la fin du premier fondu (la règle est rejouée à la main, les
  // lectures étant espacées de 5 s) : chaque calque repart de la valeur où il est, sans saut.
  await pose(page, 2300);
  await page.evaluate(() => { document.querySelector("igor-toile").dataset.lueurBas = "violet"; });
  await pose(page, 700);
  const milieu = await op(page);
  await page.evaluate(() => { document.querySelector("igor-toile").dataset.lueurBas = "sarcelle"; });
  await pose(page, 60);
  o = await op(page);
  check("un changement pendant un fondu : pas de saut (chaque calque repart de sa valeur)", milieu["bas violet"] > 0.05 && milieu["bas violet"] < 0.95 && Math.abs(o["bas violet"] - milieu["bas violet"]) < 0.12 && Math.abs(o["bas sarcelle"] - milieu["bas sarcelle"]) < 0.12);
  await pose(page, 2300);
  site.states = etats([e("light.salon", "on"), e("light.cuisine", "on"), e("media_player.salon", "playing")]);
  await attendre(page, () => document.querySelector("igor-toile").dataset.lueurBas === "violet", 9000);
  await pose(page, 2300);

  // L'alerte : rouge en haut et en bas, vite ; les autres s'effacent.
  site.states = etats([e("light.salon", "on"), e("light.cuisine", "on"), e("media_player.salon", "playing"), e("binary_sensor.fumee_cuisine", "on", { device_class: "smoke" })]);
  await attendre(page, () => document.querySelector("igor-toile").dataset.lueurHaut === "rouge", 9000);
  await pose(page, 900);
  o = await op(page);
  check("l'alerte arrive en 0,6 s (rouge plein en haut et en bas)", o["haut rouge"] === 1 && o["bas rouge"] === 1);
  await pose(page, 1500);
  o = await op(page);
  check("pendant l'alerte, ni ambre ni violet", o["haut ambre"] === 0 && o["bas violet"] === 0 && o["bas sarcelle"] === 0);
  await page.screenshot({ path: path.join(DOSSIER, "lueurs-4-alerte.png") });

  // L'alerte finie : 1,6 s pour partir.
  site.states = etats([e("light.salon", "on"), e("light.cuisine", "on"), e("media_player.salon", "playing")]);
  await attendre(page, () => document.querySelector("igor-toile").dataset.lueurHaut === "ambre", 9000);
  await pose(page, 900);
  o = await op(page);
  check("l'alerte part en 1,6 s (encore visible à 0,9 s)", o["haut rouge"] > 0 && o["haut rouge"] < 1);
  await pose(page, 1600);

  // Hors connexion : la maison ne répond plus ; passé le délai, les lueurs s'éteignent en fondu.
  site.statesPanne = true;
  await pose(page, 8000);
  check("une ou deux lectures manquées : la lueur reste", (await cible(page)) === "ambre/2/violet");
  await attendre(page, () => !document.querySelector("igor-toile").dataset.lueurHaut, L.perime + 8000);
  await pose(page, 300);
  o = await op(page);
  check("hors connexion : les lueurs s'éteignent en fondu (en chemin à 300 ms)", o["haut ambre"] > 0 && o["haut ambre"] < palier2 && (await cible(page)) === "//");
  await pose(page, 2300);
  o = await op(page);
  check("puis le fond est nu", Object.values(o).every((v) => v === 0));
  // La connexion revient : la lueur remonte depuis zéro.
  site.statesPanne = false;
  await attendre(page, () => document.querySelector("igor-toile").dataset.lueurHaut === "ambre", 9000);
  await pose(page, 300);
  o = await op(page);
  check("au retour de la connexion : la lueur remonte en fondu", o["haut ambre"] > 0 && o["haut ambre"] < palier2);
  await pose(page, 2200);

  // Le verrou reste noir.
  site.etat = { mode: "verrou", version: 9 };
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "verrou", 6000);
  check("verrou : plus de lueur demandée", (await cible(page)) === "//");
  await pose(page, 2400);
  const px = await page.screenshot({ clip: { x: 500, y: 4, width: 4, height: 4 } });
  check("verrou : le haut de l'écran est noir", (await page.evaluate(async (b64) => { const i = new Image(); i.src = "data:image/png;base64," + b64; await i.decode(); const c = document.createElement("canvas"); c.width = c.height = 4; const x = c.getContext("2d"); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, 1, 1).data; return d[0] < 12 && d[1] < 12 && d[2] < 12; }, px.toString("base64"))));
  await context.close();
}
// Au chargement, la maison déjà allumée : la lueur part de zéro et monte (jamais affichée d'un coup).
{
  // Le départ de chaque fondu, noté quand il naît (une mesure à la montre dépend de la charge de la machine).
  const departs = () => {
    window.__departs = {};
    const creer = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (o) {
      const r = creer.call(this, o);
      if (this.localName === "igor-toile") r.addEventListener("transitionrun", (ev) => {
        const i = ev.target, n = i.className.replace(" montre", "");
        if (ev.propertyName !== "opacity" || !i.closest(".lueurs") || window.__departs[n]) return;
        const t = i.getAnimations().find((x) => x.transitionProperty === "opacity"), k = t && t.effect.getKeyframes();
        window.__departs[n] = k && { de: +k[0].opacity, a: +k[k.length - 1].opacity, ms: t.effect.getTiming().duration };
      });
      return r;
    };
  };
  const { page, context } = await ouvrirMur(browser, { init: departs, states: etats([e("light.salon", "on"), e("light.a", "on"), e("light.b", "on"), e("light.c", "on"), e("light.d", "on"), e("fan.salon", "on")]) });
  await attendre(page, () => document.querySelector("igor-toile")?.dataset.lueurHaut === "ambre", 9000);
  await attendre(page, () => window.__departs["haut ambre"] && window.__departs["bas sarcelle"], 3000);
  const o = await page.evaluate(() => window.__departs), monte = (x) => !!x && x.de === 0 && x.a > 0.5 && x.ms >= 400;
  check("au chargement : la lueur monte depuis zéro", monte(o["haut ambre"]) && monte(o["bas sarcelle"]), JSON.stringify(o));
  await pose(page, 2300);
  const o2 = await op(page);
  check("5 lampes : le palier fort ; ventilateur seul : sarcelle", o2["haut ambre"] === 1 && o2["bas sarcelle"] === 1 && o2["bas violet"] === 0);
  await page.screenshot({ path: path.join(DOSSIER, "lueurs-5-fort-ventilateur.png") });
  await context.close();
}
// Les lampes changent de couleur : un fondu croisé entre les deux calques des lampes, jamais un saut.
{
  const { page, site, context } = await ouvrirMur(browser, { states: etats([chaude]) });
  const deux = () => dansToile(page, `(r) => [...r.querySelectorAll(".lueurs .ambre")].map((i) => ({ o: +getComputedStyle(i).opacity, f: i.style.background }))`);
  await attendre(page, () => document.querySelector("igor-toile")?.dataset.lueurHaut === "ambre", 9000);
  await pose(page, 2300);
  site.states = etats([bleue]);
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".lueurs .ambre")[1].classList.contains("montre"), 9000);
  await pose(page, 700);
  const c = await deux();
  check("ambre → bleu : les deux calques se croisent", c.every((x) => x.o > 0.02 && x.o < 0.63) && c[1].f.includes(", 185, "));
  await pose(page, 1700);
  site.states = etats([bleue, chaude, e("light.v", "on", { rgb_color: [255, 0, 80] })]);
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".lueurs .ambre")[0].classList.contains("montre"), 9000);
  await pose(page, 2300);
  const m = await deux();
  check("plusieurs couleurs : un mélange, un seul calque visible", m[1].o === 0 && m[0].o > 0.5 && m[0].f.split("radial-gradient").length === 4);
  await page.screenshot({ path: path.join(DOSSIER, "lueurs-6-melange.png") });
  await context.close();
}
// Mouvement réduit : pas de fondu, la lueur change d'un coup (aucune animation).
{
  const { page, context } = await ouvrirMur(browser, { states: etats([e("light.salon", "on")]), init: undefined });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await attendre(page, () => document.querySelector("igor-toile")?.dataset.lueurHaut === "ambre", 9000);
  const d = await dansToile(page, `(r) => getComputedStyle(r.querySelector(".lueurs i")).transitionDuration`);
  check("mouvement réduit : aucune transition", d === "0s");
  await context.close();
}
// Pendant une réponse d'Igor, rien d'opaque ne couvre la lueur (la réponse n'a pas de fond à elle).
{
  const { page, site, context } = await ouvrirMur(browser, { states: etats([e("light.salon", "on"), e("light.lampe", "on")]) });
  site.etat = { mode: "toile", version: 9, plan: { v: 1, phrase: "C'est allumé.", niveau: 1, raison: "essai", suite: [], pieces: [], source: "mur" } };
  await attendre(page, () => document.querySelector("igor-toile")?.mode === "toile", 9000);
  await page.waitForTimeout(400);
  const vue = await dansToile(page, `(r) => { const v = r.querySelector(".vue"), c = getComputedStyle(v); return !v.hidden && c.backgroundColor === "rgba(0, 0, 0, 0)" && c.backgroundImage === "none"; }`);
  await page.waitForTimeout(2000);
  const o = await op(page);
  check("une réponse d'Igor : la lueur est la sienne, rouge, rien d'opaque ne la couvre (croquis 193)", vue && Math.abs(o["haut reponse"] - .75) < .001 && o["haut ambre"] === 0);
  site.states = etats([e("light.salon", "on"), e("alarm_control_panel.maison", "triggered")]);
  await attendre(page, () => document.querySelector("igor-toile").dataset.lueurHaut === "rouge", 9000); await page.waitForTimeout(1900);
  check("une alerte passe devant la lueur de la réponse", (await op(page))["haut rouge"] === 1 && (await op(page))["haut reponse"] === 0);
  await context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
