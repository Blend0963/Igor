// Essai de la page embarquée de la fenêtre « Maison », dans Chromium (Playwright), avec un FAUX pont et une maison
// inventée (maison-fictive.mjs). Le vrai pont (QWebChannel de l'hôte) est remplacé par un faux qui a la même forme :
// `pont.demander(n, json)`, signaux `repondu`, `session`, `montrer`. La page est servie avec la politique de l'hôte ;
// toute requête vers autre chose que ses propres fichiers est comptée (il ne doit y en avoir aucune).
//   NODE_PATH=$(npm root -g) node bureau/fenetre/test/page.mjs      captures dans bureau/fenetre/banc/captures/
import { quartier } from "./quartier.mjs";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PLAN, vue, APPAREILS } from "./maison-fictive.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium ; puis NODE_PATH=$(npm root -g)"); process.exit(2); }

const ici = dirname(fileURLToPath(import.meta.url)), PAGE = join(ici, "..", "page"), SORTIE = join(ici, "..", "banc", "captures");
// Barlow et Rubik du dépôt, ajoutées pour les captures seulement : sur le portable, ce sont celles du système.
const POLICES = join(ici, "..", "..", "..", "nives", "rootfs", "opt", "nives", "frontend", "fonts");
mkdirSync(SORTIE, { recursive: true });
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };
const POLITIQUE = /POLITIQUE = \(b"([^"]+)"\s+b"([^"]+)"\)/.exec(readFileSync(join(ici, "..", "igor_fenetre", "hote.py"), "utf8"));
const CSP = (POLITIQUE[1] + POLITIQUE[2]).replaceAll("igor://maison", "'self'");
const FAUX_PONT = `window.qt = { webChannelTransport: {} };
window.QWebChannel = function (t, pret) {
  function signal() { var l = []; var s = function () { var a = arguments; l.forEach(function (f) { f.apply(null, a); }); }; s.connect = function (f) { l.push(f); }; return s; }
  var pont = { repondu: signal(), session: signal(), montrer: signal(), demander: function (n, texte) { window.__service(texte).then(function (r) { pont.repondu(n, r); }); }, pret: function () { window.__pret = true; } };
  window.__pont = pont; setTimeout(function () { pret({ objects: { pont: pont } }); }, 0);
};`;

let rate = 0, passe = 0;
function check(quoi, ok, detail) { if (ok) passe++; else rate++; console.log((ok ? "  ok   " : "  RATÉ ") + quoi + (ok || detail === undefined ? "" : "  →  " + JSON.stringify(detail))); }

// ----- le faux service : l'état de la maison inventée, et le journal de ce que la page a demandé -----
function fauxService() {
  const S = { vue: vue(), plan: JSON.parse(JSON.stringify(PLAN)), rev: "rev-1", modifiable: false, fraiche: true, erreur: null, appels: [], jetons: 0, essais: 3, conflit: false, sansPlan: false };
  const tuile = (id) => S.vue.pieces.flatMap((p) => p.tuiles).find((x) => x.id === id);
  S.repondre = (texte) => {
    const d = JSON.parse(texte);
    S.appels.push(d);
    if (S.erreur) return { ok: false, erreur: S.erreur };
    if (d.commande === "maison_vue") return { ok: true, vue: S.vue, a: Date.parse("2026-12-27T21:04:00"), fraiche: S.fraiche, ...(S.fraiche ? {} : { hors_tunnel: true }) };
    if (d.commande === "maison_plan") return { ok: true, plan: S.sansPlan ? null : S.plan, rev: S.sansPlan ? null : S.rev, modifiable: S.modifiable && S.fraiche, fraiche: S.fraiche };
    if (d.commande === "maison_fond") return S.sansFond ? { ok: false, erreur: "erreur" } : { ok: true, fond: QUARTIER };
    if (d.commande === "ouvrir_page") return { ok: true };
    if (!S.fraiche) return { ok: false, erreur: "hors_ligne" };
    if (d.commande === "maison_appareils") return { ok: true, appareils: APPAREILS };
    if (d.commande === "maison_action") {
      if (S.refus) return { ok: false, erreur: S.refus };
      const t = tuile(d.id);
      if (d.action === "basculer") { t.actif = !t.actif; t.texte = t.actif ? (t.type === "lampe" ? "70 %" : "ouvert") : (t.type === "lampe" ? "éteinte" : "fermé"); t.valeur = t.actif ? 70 : (t.type === "volet" ? 0 : null); }
      else if (d.quoi === "niveau") { t.valeur = d.valeur; t.actif = d.valeur > 0; t.texte = d.valeur + " %"; }
      else if (d.quoi === "blanc") t.blanc.k = d.valeur;
      else if (d.quoi === "couleur") t.couleur = [[255, 60, 50], [255, 140, 30], [255, 210, 60], [70, 210, 110], [50, 200, 210], [70, 120, 255], [170, 90, 255]][d.valeur];
      return { ok: true, tuile: t };
    }
    if (d.commande === "maison_eteindre") { let n = 0; S.vue.pieces.forEach((p) => p.tuiles.forEach((t) => { if (t.type === "lampe" && t.actif) { t.actif = false; t.texte = "éteinte"; n++; } })); return { ok: true, eteintes: n }; }
    if (d.commande === "maison_ambiance") {
      if (d.id.startsWith("script.") && d.confirme !== "jeton-" + S.jetons) return { ok: false, erreur: "a_confirmer", question: "Lancer « Cinéma » ?", confirme: "jeton-" + ++S.jetons };
      return { ok: true };
    }
    if (d.commande === "maison_alarme") {
      const a = S.vue.securite.alarme;
      if (d.action === "armer") {
        // Comme le site : toujours deux temps, et un jeton refusé (ici le premier, « périmé ») rend une NOUVELLE question.
        if (d.confirme !== "jeton-" + S.jetons || S.jetons < 2) return { ok: false, erreur: "a_confirmer", question: "Armer l'alarme, mode " + d.mode + " ?", confirme: "jeton-" + ++S.jetons };
        a.etat = "armee"; a.mode = d.mode; return { ok: true, alarme: a };
      }
      if (S.essais <= 0) return { ok: false, erreur: "bloque" };
      if (d.code !== "4821") { S.essais--; return { ok: false, erreur: "code_faux", reste: S.essais }; }
      a.etat = "desarmee"; a.mode = null; return { ok: true };
    }
    if (d.commande === "maison_placer") {
      if (S.conflit || d.rev !== S.rev) return { ok: false, erreur: "conflit" };
      Object.entries(d.emplacements || {}).forEach(([id, p]) => { if (p) S.plan.emplacements[id] = p; else delete S.plan.emplacements[id]; });
      (d.meubles || []).forEach((m) => { S.plan.meubles[m.m].boites[m.b].splice(0, 4, ...m.boite); });
      S.rev = "rev-" + (+S.rev.split("-")[1] + 1);
      return { ok: true, rev: S.rev };
    }
    return { ok: false, erreur: "requete_invalide" };
  };
  S.depuis = (n) => S.appels.slice(n).filter((d) => d.commande !== "maison_vue" && d.commande !== "maison_plan" && d.commande !== "maison_fond");
  return S;
}

const QUARTIER = process.env.IGOR_QUARTIER ? JSON.parse(readFileSync(process.env.IGOR_QUARTIER, "utf8")) : quartier(450, false);
const navigateur = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function ouvrir(S, taille) {
  const contexte = await navigateur.newContext({ viewport: taille || { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await contexte.newPage(), dehors = [], erreurs = [];
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== "http://maison.essai") { dehors.push(u.href); return route.abort(); }
    const nom = u.pathname.slice(1) || "index.html";
    if (nom.startsWith("__polices/") && /^__polices\/[a-z0-9-]+\.woff2$/.test(nom)) return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(join(POLICES, nom.slice(10))) });
    if (nom === "qwebchannel.js") return route.fulfill({ status: 200, contentType: TYPES.js, body: FAUX_PONT, headers: { "Content-Security-Policy": CSP } });
    if (!/^[a-z]+\.(html|js|css)$/.test(nom)) { dehors.push(u.href); return route.abort(); }
    let corps; try { corps = readFileSync(join(PAGE, nom)); } catch (e) { dehors.push(u.href); return route.abort(); }
    route.fulfill({ status: 200, contentType: TYPES[nom.split(".").pop()], body: corps, headers: { "Content-Security-Policy": CSP } });
  });
  page.on("pageerror", (e) => erreurs.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") erreurs.push(m.text()); });
  await page.exposeFunction("__service", (texte) => JSON.stringify(S.repondre(texte)));
  await page.goto("http://maison.essai/index.html");
  await page.waitForFunction("window.__pret === true");
    await page.evaluate(async (liste) => { for (const [famille, fichier, poids] of liste) { const f = new FontFace(famille, "url(/__polices/" + fichier + ")", { weight: poids }); document.fonts.add(await f.load()); } },
      [["Barlow", "barlow-latin-300-normal.woff2", "300"], ["Barlow", "barlow-latin-400-normal.woff2", "400"], ["Barlow", "barlow-latin-500-normal.woff2", "500"], ["Rubik", "rubik-latin-400-normal.woff2", "400"], ["Rubik", "rubik-latin-500-normal.woff2", "500"]]).catch(() => {});
  return { page, dehors, erreurs, contexte };
}
const calme = async (page) => { await page.waitForTimeout(250); await page.evaluate("new Promise((ok) => { let a = -1, n = 0; const m = document.querySelector('#maq canvas'); if (!m) return ok(); const t = setInterval(() => { const b = m.toDataURL().length; n = a === b ? n + 1 : 0; a = b; if (n >= 3) { clearInterval(t); ok(); } }, 250); setTimeout(() => { clearInterval(t); ok(); }, 9000); })"); };
const capture = async (page, nom) => { await calme(page); await page.screenshot({ path: join(SORTIE, nom) }); console.log("  (capture " + nom + ")"); };
const pastille = (page, nom) => page.locator('#pastilles .pa[aria-label^="' + nom + '"]');
const relire = (page) => page.evaluate("document.dispatchEvent(new Event('visibilitychange'))").then(() => page.waitForTimeout(300));

// Rien ne déborde : ni la page en largeur, ni un bloc hors de la fenêtre (sauf dans ce qui défile).
const deborde = (page) => page.evaluate(() => {
  const L = document.documentElement.clientWidth, H = document.documentElement.clientHeight, fautes = [];
  if (document.documentElement.scrollWidth > L + 1) fautes.push("page:" + document.documentElement.scrollWidth);
  document.querySelectorAll("body *").forEach((e) => {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest("#pastilles")) return;
    let q = e.parentElement, coupe = false;
    while (q && q !== document.body) { const s = getComputedStyle(q); if (/auto|scroll|hidden/.test(s.overflowX + s.overflowY)) { coupe = true; break; } q = q.parentElement; }
    if (!coupe && (r.right > L + 1 || r.bottom > H + 1 || r.left < -1)) fautes.push(e.tagName + "#" + e.id + "." + e.className + ":" + Math.round(r.right) + "x" + Math.round(r.bottom));
  });
  // Un nom de bouton ou de tuile coupé se verrait aussi : on compare la largeur du texte à celle de sa boîte.
  document.querySelectorAll("h1, .ge b, .seg button, .pi b").forEach((e) => { if (e.offsetWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== "ellipsis") fautes.push("coupé:" + e.textContent); });
  return fautes.slice(0, 5);
});
const onglet = (page, nom) => page.locator("#onglets button", { hasText: nom }).click().then(() => page.waitForTimeout(150));
const piece = (page, nom) => page.locator("#pieces .pi", { hasText: nom }).click().then(() => page.waitForTimeout(150));
const tuile = (page, nom) => page.locator("#cote .tu", { hasText: nom });

// ===== 1. la vue d'ensemble =====
console.log("La vue d'ensemble");
let S = fauxService();
let { page, dehors, erreurs } = await ouvrir(S);
await page.waitForSelector("#pastilles .pa");
check("le plan est dessiné (une toile WebGL) et chaque appareil posé a sa pastille", await page.locator("#maq canvas").count() === 1 && await page.locator("#pastilles .pa").count() === 10, await page.locator("#pastilles .pa").count());
check("les pièces sont en haut, « Toutes » d'abord, avec leur température (« – » si elle manque)", (await page.locator("#pieces .pi").allInnerTexts()).map((x) => x.replace(/\s+/g, " ")).join("|") === "Toutes 4 pièces|Salon 21,4°|Séjour 20,9°|Chambre 19,2°|Atelier –", await page.locator("#pieces .pi").allInnerTexts());
check("les appareils actifs ont une pastille allumée (deux lampes, le volet ouvert, le chevet, le radiateur)", await page.locator("#pastilles .pa.on").count() === 5, await page.locator("#pastilles .pa.on").count());
check("un nom hostile reste un texte : aucune balise n'est née de lui", await page.locator("img, script:not([src]), iframe").count() === 0 && (await page.locator("#pastilles .pa").evaluateAll((l) => l.map((n) => n.getAttribute("aria-label")))).some((x) => x.startsWith("<img src=x")));
check("l'angle de départ est celui d'une maquette couchée, en paysage", await page.evaluate("document.querySelector('#maq').clientWidth > document.querySelector('#maq').clientHeight"));
check("la colonne des pages est celle du croquis ; Maison est la page ouverte, les dix autres des boutons", (await page.locator("#menu .pg").allInnerTexts()).join("|") === "Maison|Téléphone|Conversations|Agenda|Notes|Rappels|Bourse|Actualités|Mémoire|Coûts|Réglages" && await page.locator("#menu button").count() === 10 && await page.locator("#menu div.pg.on").count() === 1);
{
  const n = S.appels.length;
  await page.locator("#menu .pg", { hasText: "Conversations" }).click();
  const vues = S.appels.slice(n).filter((d) => d.commande === "ouvrir_page");
  check("une page de la colonne : une demande au service, par son nom, et rien d'autre", JSON.stringify(vues) === JSON.stringify([{ commande: "ouvrir_page", vers: "fils" }]), vues);
}
check("la rangée du bas : tout éteindre, les ambiances, les volets, l'alarme et la porte, sur une ligne", (await page.locator("#gestes .ge b").allInnerTexts()).join("|") === "Tout éteindre|Soirée|Lecture|Cinéma|Fermer les volets|Alarme|Porte" && (await page.locator("#gestes .ge").evaluateAll((l) => new Set(l.map((n) => Math.round(n.getBoundingClientRect().top))).size)) === 1, await page.locator("#gestes .ge b").allInnerTexts());
check("la serrure se lit seulement (aucun bouton), l'alarme dit son état", await page.locator("#gestes div.ge", { hasText: "Porte" }).count() === 1 && await page.locator("#gestes button", { hasText: "Porte" }).count() === 0 && (await page.locator("#gestes .ge", { hasText: "Porte" }).innerText()).includes("Verrouillée") && (await page.locator("#gestes .ge.alarme").innerText()).includes("Désarmée"));
check("sans pièce choisie, la colonne de droite montre toute la maison, pièce par pièce, et la température dehors", await page.locator("#cote .tu").count() === 10 && (await page.locator("#cote .sous").allInnerTexts()).join("|") === "Salon|Séjour|Chambre|Atelier" && (await page.locator("#cote .ct").innerText()).includes("6,5°"));
check("aucun mode d'emploi, aucune touche à l'écran", !/glisser|molette|clic|Échap|Ctrl|Super/i.test(await page.evaluate("document.body.innerText")) && await page.locator("kbd").count() === 0);
check("pas de bouton « Placer » sur un poste sans le droit", await page.locator("#placer").isHidden());
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "01-vue-ensemble.png");

// ===== le quartier sous la maquette =====
const fondPeint = () => page.evaluate(() => { const c = document.querySelector("#fond canvas"); if (!c) return 0; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n / (c.width * c.height); });
check("le quartier est peint sous la maquette, demandé une seule fois et sans rien dire d'autre", await fondPeint() > .2 && JSON.stringify(S.appels.filter((d) => d.commande === "maison_fond")) === '[{"commande":"maison_fond"}]', await fondPeint());
const avantTour = await page.evaluate(() => document.querySelector("#fond canvas").toDataURL());
await page.locator("body").press("ArrowLeft"); await calme(page);
check("il tourne avec elle", await page.evaluate(() => document.querySelector("#fond canvas").toDataURL()) !== avantTour);
const cout = await page.evaluate(() => { const c = document.querySelector("#fond canvas"), f = { ecran: (x, y) => [.5 + x / 2000, .5 + y / 1400], x: 0, y: 0, parMetre: 3 }; return new Promise((ok) => { let q = null; const vrai = window.IgorFond.peindre; window.IgorFond.peindre = (t, fond, o) => { q = fond; return vrai(t, fond, o); }; dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" })); document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); setTimeout(() => { const a = performance.now(); for (let i = 0; i < 20; i++) { f.x = i; vrai(c, q, f); } c.getContext("2d").getImageData(0, 0, 1, 1); ok((performance.now() - a) / 20); }, 400); }); });
console.log("  (une image du quartier : " + cout.toFixed(1) + " ms ici, sans carte graphique)");
await calme(page);

// ===== 2. les gestes sur une pastille =====
console.log("Les gestes");
let n = S.appels.length;
await pastille(page, "Suspension").click();
await page.waitForTimeout(200);
check("clic sur une pastille : une seule demande, « basculer » de cet appareil", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_action", id: "light.essai_table", action: "basculer" }]), S.depuis(n));
check("la pastille s'allume avec la réponse", await pastille(page, "Suspension").evaluate((e) => e.classList.contains("on")));
n = S.appels.length;
await pastille(page, "Plafonnier").click({ button: "right" });
check("clic droit : la fiche s'ouvre, rien n'est commandé", await page.locator("#fiche").isVisible() && S.depuis(n).length === 0 && (await page.locator("#fiche h3").innerText()).startsWith("Plafonnier"));
check("la fiche offre la luminosité, le blanc et les sept couleurs que la lampe sait faire", await page.locator("#fiche .cur").count() === 2 && await page.locator("#fiche .tt").count() === 7);
await capture(page, "03-fiche-lampe.png");
const g = await page.locator("#fiche .cur.niveau").boundingBox();
await page.mouse.move(g.x + 10, g.y + 5); await page.mouse.down(); await page.mouse.move(g.x + g.width * .3, g.y + 5); await page.mouse.move(g.x + g.width * .5, g.y + 5);
check("glisser la luminosité : rien ne part tant qu'on n'a pas relâché", S.depuis(n).length === 0);
await page.mouse.up(); await page.waitForTimeout(200);
check("au relâcher : une seule demande « regler niveau », valeur entière", S.depuis(n).length === 1 && S.depuis(n)[0].quoi === "niveau" && Math.abs(S.depuis(n)[0].valeur - 50) <= 2 && Number.isInteger(S.depuis(n)[0].valeur), S.depuis(n));
n = S.appels.length;
await page.locator("#fiche .tt").nth(5).click(); await page.waitForTimeout(200);
check("une couleur : son rang dans la palette (5), jamais une couleur libre", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_action", id: "light.essai_plafond", action: "regler", quoi: "couleur", valeur: 5 }]), S.depuis(n));
await page.keyboard.press("Escape");
check("Échap ferme la fiche", await page.locator("#fiche").isHidden());
n = S.appels.length;
const b = await pastille(page, "Chevet").boundingBox();
await page.mouse.move(b.x + 17, b.y + 17); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); await page.waitForTimeout(150);
check("appui long (0,5 s) : la fiche, sans basculer", await page.locator("#fiche").isVisible() && S.depuis(n).length === 0 && (await page.locator("#fiche h3").innerText()).startsWith("Chevet"));
check("blanc.k absent (lampe en couleur) : la glissière du blanc existe quand même, au milieu", await page.locator("#fiche .cur.chaud").count() === 1 && (await page.locator("#fiche .rgl em").nth(1).innerText()) === "3 100 K");
await page.keyboard.press("Escape");
n = S.appels.length;
await pastille(page, "Établi").click({ force: true }); await page.waitForTimeout(150);
check("un appareil hors ligne : le clic ne commande rien, la pastille le dit", S.depuis(n).length === 0 && (await pastille(page, "Établi").innerText()).includes("Hors ligne"));
await tuile(page, "Établi").locator(".inter").click({ force: true }); await tuile(page, "Établi").locator(".nom").click({ force: true }); await page.waitForTimeout(150);
check("sa tuile est atténuée, dit « Hors ligne », et ne commande rien non plus", S.depuis(n).length === 0 && await tuile(page, "Établi").evaluate((e) => e.classList.contains("mort")) && (await tuile(page, "Établi").innerText()).includes("Hors ligne"));
await pastille(page, "Plafonnier").focus(); await page.keyboard.press("Enter"); await page.keyboard.press("Space"); await page.waitForTimeout(150);
check("Entrée ou Espace sur une pastille ne commande rien", S.depuis(n).length === 0, S.depuis(n));

// ===== 2 bis. rien n'est reconstruit : les éléments restent, les transitions se jouent =====
console.log("Les mouvements");
await page.evaluate(() => { window.__tuile = document.querySelectorAll("#cote .tu")[1]; window.__inter = window.__tuile.querySelector(".inter"); window.__pg = document.querySelector("#gestes .ge"); });
await relire(page); await relire(page);
check("une relecture garde la tuile, son interrupteur et les gestes du bas (mêmes éléments)", await page.evaluate(() => window.__tuile === document.querySelectorAll("#cote .tu")[1] && window.__inter.isConnected && window.__pg.isConnected));
{
  const glisse = await page.evaluate(async () => {
    const i = window.__inter, rond = i.querySelector("i"), depart = i.classList.contains("on"), m = [parseFloat(getComputedStyle(rond).marginLeft)];
    i.click(); const aussitot = i.classList.contains("on") !== depart, mot = window.__tuile.querySelector(".nom span").textContent;
    for (const t0 = performance.now(); performance.now() - t0 < 700;) { await new Promise(requestAnimationFrame); m.splice(1, m.length, ...m.slice(1), parseFloat(getComputedStyle(rond).marginLeft)); }
    m.push(parseFloat(getComputedStyle(rond).marginLeft));
    return { aussitot, mot, m, tient: i.isConnected };
  });
  check("un appui sur l'interrupteur se voit tout de suite, et le rond glisse", glisse.aussitot && glisse.tient && /…$/.test(glisse.mot) && glisse.m[0] !== glisse.m.at(-1) && glisse.m.some((x) => x > 1 && x < 16), glisse);
  await page.evaluate(() => window.__inter.click()); await page.waitForTimeout(500);
  S.refus = "igor_indisponible"; const avant = await page.evaluate(() => window.__inter.classList.contains("on"));
  await page.evaluate(() => window.__inter.click()); await page.waitForTimeout(500);
  check("un geste refusé : la tuile revient à son état, et le refus se dit", await page.evaluate(() => window.__inter.classList.contains("on")) === avant && (await page.locator("#mot").innerText()) === "Échec de l'action");
  S.refus = null; Object.assign(S.vue.pieces[0].tuiles[1], { valeur: 40, texte: "40 %" }); await relire(page);
  const ou = () => page.evaluate(() => { const p = document.querySelector("#onglets .pave").getBoundingClientRect(), b = document.querySelector("#onglets .on").getBoundingClientRect(); return [p.left, b.left, p.width, b.width]; });
  const avantOnglet = await ou(); const trajet = await page.evaluate(async () => {
    document.querySelectorAll("#onglets button")[2].click(); const p = document.querySelector("#onglets .pave"), l = [];
    for (const t0 = performance.now(); performance.now() - t0 < 700;) { await new Promise(requestAnimationFrame); l.push(p.getBoundingClientRect().left); }
    return l;
  }); const apres = await ou();
  check("changer d'onglet : le pavé clair glisse jusqu'au nouvel onglet", Math.abs(avantOnglet[0] - avantOnglet[1]) < 1 && trajet.some((x) => x > avantOnglet[0] + 2 && x < apres[0] - 2) && Math.abs(apres[0] - apres[1]) < 1 && Math.abs(apres[2] - apres[3]) < 1, { avantOnglet, trajet, apres });
  await page.evaluate(() => document.querySelectorAll("#onglets button")[0].click()); await page.waitForTimeout(500);
  const bords = () => page.evaluate(() => { const s = getComputedStyle(document.querySelector("#cote .defile")); return [parseFloat(s.getPropertyValue("--bord-haut")), parseFloat(s.getPropertyValue("--bord-bas"))]; });
  const haut = await bords(); await page.evaluate(() => { const d = document.querySelector("#cote .defile"); d.scrollTop = d.scrollHeight; }); await page.waitForTimeout(150); const bas = await bords();
  check("la liste s'efface vers le bas, puis vers le haut une fois au bout : plus de coupure nette", haut[0] === 0 && haut[1] > 20 && bas[0] > 20 && bas[1] < 1, { haut, bas });
  await page.evaluate(() => { document.querySelector("#cote .defile").scrollTop = 0; });
}
{
  const S1 = fauxService(); S1.vue.pieces = [{ nom: "Studio", temperature: 21.4, tuiles: S1.vue.pieces[0].tuiles }];
  const u = await ouvrir(S1); await u.page.waitForSelector("#cote .tu"); await u.page.waitForTimeout(500);
  const mots = await u.page.locator("body").innerText();
  check("une seule pièce : ni « Toutes », ni son nom, ni rangée vide ; la température passe à côté du titre", !/Toutes|Studio/.test(mots) && await u.page.locator("#pieces").isHidden() && (await u.page.locator("#temps").innerText()) === "21,4° · Dehors 6,5°", mots);
  check("une seule pièce : ses tuiles et ses réglages, et le plan commence en haut", await u.page.locator("#cote .tu").count() === 4 && (await u.page.locator("#scene").boundingBox()).y < 100 && (await deborde(u.page)).length === 0, await deborde(u.page));
  await u.page.keyboard.press("1"); await u.page.waitForTimeout(150);
  check("une seule pièce : la touche 1 ne change rien", (await u.page.locator("#cote .tu").count()) === 4 && await u.page.locator("#pastilles .pa.loin").count() === 0);
  await capture(u.page, "maison-une-piece.png");
  await u.contexte.close();
}

// ===== 3. une pièce choisie, ses commandes à droite, le clavier =====
console.log("Une pièce choisie");
await pastille(page, "Suspension").click(); await page.waitForTimeout(200);
// Le dessin seul (sans les pastilles), tel qu'il se voit.
const image = async () => { await page.evaluate("document.getElementById('pastilles').style.display = 'none'"); const i = (await page.locator("#maq").screenshot()).toString("base64"); await page.evaluate("document.getElementById('pastilles').style.display = ''"); return i; };
await calme(page); const entiere = await image();
n = S.appels.length;
await piece(page, "Salon"); await calme(page);
check("clic sur une pièce : elle est choisie (une seule), rien n'est commandé", (await page.locator("#pieces .pi.on").allInnerTexts()).join().includes("Salon") && await page.locator("#pieces .pi.on").count() === 1 && await page.locator("#pieces .pi.on").getAttribute("aria-pressed") === "true" && S.depuis(n).length === 0);
check("ses appareils sont à droite, et eux seuls", (await page.locator("#cote .ct b").innerText()) === "Salon" && (await page.locator("#cote .tu b").allInnerTexts()).join("|") === "Plafonnier|Lampadaire|Volet|Enceinte" && (await page.locator("#cote .tu .nom span").allInnerTexts()).join("|") === "50 %|40 %|Ouvert|Éteinte", await page.locator("#cote .tu .nom span").allInnerTexts());
check("les pastilles des autres pièces s'effacent, le plan reste entier et clair (croquis 226)", await page.locator("#pastilles .pa.loin").count() === 6 && (await image()) === entiere, await page.locator("#pastilles .pa.loin").count());
const cadrePlan = await page.locator("#maq").boundingBox(), posees = await Promise.all(["Plafonnier", "Lampadaire", "Volet", "Enceinte"].map((x) => pastille(page, x).boundingBox()));
check("les quatre pastilles de la pièce tiennent dans le plan", posees.every((q) => q.x > cadrePlan.x && q.y > cadrePlan.y && q.x + q.width < cadrePlan.x + cadrePlan.width && q.y + q.height < cadrePlan.y + cadrePlan.height), posees);
check("les réglages de la première lampe allumée : son intensité et son blanc", (await page.locator("#cote .regle b").allInnerTexts()).join("|") === "Plafonnier|Blanc" && (await page.locator("#cote .regle em").allInnerTexts()).join("|") === "50 %|2 700 K", await page.locator("#cote .regle em").allInnerTexts());
await capture(page, "02-piece-visee.png");
n = S.appels.length;
await tuile(page, "Lampadaire").locator(".nom").click(); await page.waitForTimeout(150);
check("clic sur le nom d'une autre lampe : ses réglages, sans rien commander", (await page.locator("#cote .regle b").allInnerTexts()).join("|") === "Lampadaire" && S.depuis(n).length === 0);
const gl = await page.locator("#cote .cur.niveau").boundingBox();
await page.mouse.move(gl.x + gl.width * .2, gl.y + 9); await page.mouse.down(); await page.mouse.move(gl.x + gl.width * .6, gl.y + 9);
check("à droite aussi, une glissière n'envoie rien avant le relâcher", S.depuis(n).length === 0);
await page.mouse.up(); await page.waitForTimeout(200);
check("puis une seule demande, pour cette lampe", S.depuis(n).length === 1 && S.depuis(n)[0].id === "light.essai_lampadaire" && S.depuis(n)[0].quoi === "niveau" && Math.abs(S.depuis(n)[0].valeur - 60) <= 2, S.depuis(n));
n = S.appels.length;
await tuile(page, "Volet").locator(".inter").click(); await page.waitForTimeout(200);
check("l'interrupteur d'une tuile bascule son appareil, une fois", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_action", id: "cover.essai_volet", action: "basculer" }]) && await tuile(page, "Volet").locator(".inter").getAttribute("aria-checked") === "false", S.depuis(n));
await tuile(page, "Volet").locator(".inter").click(); await page.waitForTimeout(200);
n = S.appels.length;
await tuile(page, "Plafonnier").click({ button: "right" }); await page.waitForTimeout(150);
check("clic droit sur une tuile : la fiche (les couleurs y sont), rien n'est commandé", await page.locator("#fiche .tt").count() === 7 && S.depuis(n).length === 0);
await page.keyboard.press("Escape"); await piece(page, "Toutes"); await page.keyboard.press("1"); await page.waitForTimeout(200);
check("la touche 1 choisit aussi la première pièce", (await page.locator("#cote .ct b").innerText()) === "Salon");
n = S.appels.length;
await page.locator("#cote .ct button", { hasText: "Éteindre" }).dblclick(); await page.waitForTimeout(700);
const eteintes = S.depuis(n);
check("« Éteindre », dans la carte de la pièce : ses lampes allumées s'éteignent une à une, sans question, et rien d'autre", eteintes.length === 2 && eteintes.every((d) => d.commande === "maison_action" && d.action === "basculer") && eteintes.map((d) => d.id).sort().join() === "light.essai_lampadaire,light.essai_plafond" && await page.locator("#question").isHidden(), eteintes);
check("la pièce éteinte, le bouton disparaît", await page.locator("#cote .ct button").count() === 0);
await tuile(page, "Plafonnier").locator(".inter").click(); await page.waitForTimeout(200);
n = S.appels.length;
await page.keyboard.press("Control+e"); await page.waitForTimeout(500);
check("Ctrl+E, pièce choisie : la même chose, pour cette pièce", S.depuis(n).length === 1 && S.depuis(n)[0].id === "light.essai_plafond" && S.depuis(n)[0].action === "basculer", S.depuis(n));
await page.keyboard.press("Escape"); await page.waitForTimeout(150);
check("Échap : toute la maison", (await page.locator("#pieces .pi.on").innerText()).startsWith("Toutes") && await page.locator("#cote .tu").count() === 10);
n = S.appels.length;
await page.keyboard.press("Control+e"); await page.waitForTimeout(400);
check("Ctrl+E, toute la maison : la route « éteindre » du site, une fois", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_eteindre" }]), S.depuis(n));
await page.keyboard.press("9"); await page.waitForTimeout(100);
check("une touche sans pièce (9) ne fait rien", (await page.locator("#pieces .pi.on").innerText()).startsWith("Toutes"));
await page.evaluate("window.__pont.montrer(3)"); await page.waitForTimeout(200);
check("ouverte avec « --piece 3 » : la troisième pièce", (await page.locator("#cote .ct b").innerText()) === "Chambre");
await page.keyboard.press("Escape");

// ===== 3 bis. les filtres : Lumières, Volets, Chauffage, Sécurité =====
console.log("Les filtres");
const noms = () => page.locator("#cote .tu b").allInnerTexts().then((l) => l.join("|"));
const visibles = () => page.locator("#pastilles .pa:not(.loin)").evaluateAll((l) => l.map((e) => e.getAttribute("aria-label").split(",")[0]).sort().join("|"));
check("cinq onglets, « Maison » choisi", (await page.locator("#onglets button").allInnerTexts()).join("|") === "Maison|Lumières|Volets|Chauffage|Sécurité" && (await page.locator("#onglets .on").innerText()) === "Maison");
n = S.appels.length;
await onglet(page, "Lumières");
check("Lumières : les lampes seulement, à droite comme sur le plan", (await noms()) === "Plafonnier|Lampadaire|Suspension|Chevet|Établi" && (await visibles()) === "Chevet|Lampadaire|Plafonnier|Suspension|Établi", [await noms(), await visibles()]);
await capture(page, "09-lumieres.png");
await piece(page, "Salon");
check("avec une pièce : ses lampes seulement", (await noms()) === "Plafonnier|Lampadaire" && (await visibles()) === "Lampadaire|Plafonnier");
await onglet(page, "Volets");
check("Volets, dans la même pièce", (await noms()) === "Volet" && (await visibles()) === "Volet" && (await page.locator("#cote .regle b").allInnerTexts()).join() === "Volet");
await onglet(page, "Chauffage");
check("rien de tel dans la pièce : « Aucun chauffage »", await page.locator("#cote .tu").count() === 0 && (await page.locator("#cote .rien").innerText()) === "Aucun chauffage");
await piece(page, "Toutes");
check("Chauffage, toutes les pièces", (await noms()) === "Radiateur");
await onglet(page, "Sécurité");
check("Sécurité : l'alarme et la porte, aucune pastille ; la porte n'a aucun geste", (await noms()) === "Alarme|Porte" && (await visibles()) === "" && await page.locator("#cote div.tu", { hasText: "Porte" }).locator("button").count() === 0);
await tuile(page, "Alarme").locator(".nom").click(); await page.waitForTimeout(150);
check("l'alarme s'y ouvre", await page.locator("#alarme").isVisible());
await page.keyboard.press("Escape");
await onglet(page, "Maison");
check("changer d'onglet ou de pièce ne commande jamais rien ; « Maison » rend tout", S.depuis(n).length === 0 && await page.locator("#cote .tu").count() === 10, S.depuis(n));

// ===== 4. les ambiances : scène directe, script à confirmer =====
console.log("Les ambiances");
n = S.appels.length;
await page.locator("#gestes button.ge", { hasText: "Soirée" }).click(); await page.waitForTimeout(200);
check("une scène part directement", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_ambiance", id: "scene.essai_soiree" }]) && await page.locator("#question").isHidden(), S.depuis(n));
n = S.appels.length;
await page.locator("#gestes button.ge", { hasText: "Cinéma" }).click(); await page.waitForTimeout(200);
check("un script : le site pose sa question, la page la montre", await page.locator("#question").isVisible() && (await page.locator("#question p").innerText()) === "Lancer « Cinéma » ?" && S.depuis(n).length === 1);
await page.locator("#question .b", { hasText: "Annuler" }).click(); await page.waitForTimeout(150);
check("« Annuler » : rien ne repart", S.depuis(n).length === 1);
await page.locator("#gestes button.ge", { hasText: "Cinéma" }).click(); await page.waitForTimeout(200);
await page.locator("#question .b", { hasText: "Confirmer" }).click(); await page.waitForTimeout(200);
check("« Confirmer » : le même appel repart avec le jeton reçu", S.depuis(n).length === 3 && S.depuis(n)[2].confirme === "jeton-" + S.jetons && S.depuis(n)[2].id === "script.essai_cinema", S.depuis(n));

n = S.appels.length;
await page.locator("#gestes button.ge", { hasText: "Fermer les volets" }).dblclick(); await page.waitForTimeout(400);
check("« Fermer les volets », même d'un double clic : chaque volet ouvert va à 0, une seule fois", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_action", id: "cover.essai_volet", action: "regler", quoi: "niveau", valeur: 0 }]), S.depuis(n));
check("tous fermés, le bouton propose de les ouvrir", await page.locator("#gestes button.ge", { hasText: "Ouvrir les volets" }).count() === 1);
n = S.appels.length;
await page.locator("#gestes button.ge", { hasText: "Tout éteindre" }).click(); await page.waitForTimeout(300);
check("« Tout éteindre » : la route du site, une fois, même quand une pièce est choisie", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_eteindre" }]), S.depuis(n));

// ===== 5. l'alarme =====
console.log("L'alarme");
S.jetons = 0; n = S.appels.length;
await page.locator("#gestes .ge.alarme").click();
check("le panneau de l'alarme : les modes que la centrale offre, pas de champ de code tant qu'elle est désarmée", await page.locator("#alarme").isVisible() && (await page.locator("#alarme .modes .b").allInnerTexts()).join().toLowerCase() === "absence,nuit" && await page.locator("#alarme input").count() === 0);
await page.locator("#alarme .modes .b", { hasText: "Nuit" }).click(); await page.waitForTimeout(200);
check("armer : le site pose toujours sa question", await page.locator("#question").isVisible() && (await page.locator("#question p").innerText()) === "Armer l'alarme, mode nuit ?");
await page.locator("#question .b", { hasText: "Confirmer" }).click(); await page.waitForTimeout(250);
check("un jeton refusé par le site : la question est reposée, l'alarme n'a pas bougé", await page.locator("#question").isVisible() && S.vue.securite.alarme.etat === "desarmee" && S.depuis(n).length === 2);
await page.locator("#question .b", { hasText: "Confirmer" }).click(); await page.waitForTimeout(500);
check("confirmée : l'alarme est armée, aucun champ « code » n'est allé à la route d'armement", S.vue.securite.alarme.etat === "armee" && S.depuis(n).length === 3 && S.depuis(n).every((d) => !("code" in d)), S.depuis(n));
await relire(page);
const champ = page.locator("#alarme input");
check("armée : le champ du code, masqué, sans saisie automatique", await champ.count() === 1 && await champ.getAttribute("type") === "password" && await champ.getAttribute("autocomplete") === "off");
await champ.fill("12ab34");
check("le champ ne garde que des chiffres", await champ.inputValue() === "1234");
await champ.fill("");
// Le panneau de l'alarme ne recouvre rien d'utile : ni la rangée du bas (« Tout éteindre »), ni les pastilles du haut.
const dessous = await page.evaluate(`(() => { const a = document.querySelector("#alarme").getBoundingClientRect();
  return [...document.querySelectorAll("#gestes > *, #pieces > *, #onglets > *")].filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top; }).map((n) => n.textContent); })()`);
check("le panneau de l'alarme ne recouvre aucun bouton (« Tout éteindre » reste libre)", dessous.length === 0 && await page.locator("#gestes .ge", { hasText: "Tout éteindre" }).isVisible(), dessous);
await capture(page, "04-alarme-code.png");
n = S.appels.length;
await champ.fill("1111"); await page.locator("#alarme .code .b").click(); await page.waitForTimeout(250);
check("code faux : dit, avec les essais restants ; le champ est vidé", (await page.locator("#alarme .msg").innerText()).includes("Code incorrect. Il reste 2 essais") && await page.locator("#alarme input").inputValue() === "" && S.depuis(n).length === 1 && S.depuis(n)[0].code === "1111");
check("le code n'est nulle part dans la page après l'envoi", !(await page.evaluate("document.documentElement.outerHTML + JSON.stringify(Object.keys(window))")).includes("1111"));
await page.locator("#alarme input").fill("12"); await page.locator("#alarme input").press("Enter"); await page.waitForTimeout(150);
check("un code trop court ne part pas", S.depuis(n).length === 1 && (await page.locator("#alarme .msg").innerText()).includes("4 à 12 chiffres"));
S.essais = 0;
await page.locator("#alarme input").fill("2222"); await page.locator("#alarme input").press("Enter"); await page.waitForTimeout(250);
check("bloqué (trois codes faux) : « trop d'essais, réessayez plus tard »", (await page.locator("#alarme .msg").innerText()).includes("Trop d'essais"));
S.essais = 3;
await page.locator("#alarme input").fill("4821"); await page.locator("#alarme input").press("Enter"); await page.waitForTimeout(500);
check("le bon code : désarmée", S.vue.securite.alarme.etat === "desarmee" && (await page.locator("#alarme .msg").innerText()).includes("Alarme désarmée"));
await page.keyboard.press("Escape");
check("Échap ferme le panneau", await page.locator("#alarme").isHidden());
S.vue.securite.alarme = { etat: "desarmee", mode: null, modes: [], desarmable: false }; await relire(page);
await page.locator("#gestes .ge.alarme").click();
check("centrale qui exige son code pour armer (modes vides) : aucun bouton d'armement", await page.locator("#alarme .modes, #alarme input, #alarme .b.or").count() === 0 && (await page.locator("#alarme p.dim").first().innerText()).includes("clavier"));
await page.keyboard.press("Escape");
S.vue.securite.alarme = null; await relire(page);
check("alarme protégée (null) : la ligne n'existe pas", await page.locator("#gestes .ge.alarme").count() === 0);
check("aucune requête n'est sortie de la page, aucune erreur de script ni de politique", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
await page.context().close();

// ===== 6. « Placer » =====
console.log("Placer");
S = fauxService(); S.modifiable = true;
({ page, dehors, erreurs } = await ouvrir(S));
await page.waitForSelector("#pastilles .pa");
check("administrateur : le bouton « Placer » existe", await page.locator("#placer").isVisible());
await page.locator("#placer").click(); await calme(page);
check("le bandeau, « Annuler », « Enregistrer », et le bac « À placer » avec les appareils sans place", await page.locator("#bandeau").isVisible() && (await page.locator("#bac").innerText()).includes("Lampe neuve") && (await page.locator("#bac").innerText()).includes("Voix d'Igor"));
await capture(page, "05-placer.png");
n = S.appels.length;
let bo = await pastille(page, "Suspension").boundingBox();
await page.mouse.move(bo.x + 17, bo.y + 17); await page.mouse.down(); await page.mouse.move(bo.x + 60, bo.y + 40, { steps: 4 }); await page.mouse.move(bo.x + 97, bo.y + 57, { steps: 4 }); await page.mouse.up();
const bo2 = await pastille(page, "Suspension").boundingBox();
check("une pastille suit la souris", Math.abs(bo2.x - bo.x - 80) < 6 && Math.abs(bo2.y - bo.y - 40) < 6, [bo, bo2]);
check("rien n'est envoyé tant que « Enregistrer » n'est pas pressé", S.depuis(n).filter((d) => d.commande !== "maison_appareils").length === 0);
const neuve = await page.locator("#bac .pa").first().boundingBox(), toile = await page.locator("#maq").boundingBox();
await page.mouse.move(neuve.x + 17, neuve.y + 17); await page.mouse.down(); await page.mouse.move(toile.x + toile.width * .5, toile.y + toile.height * .5, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200);
check("un appareil du bac se pose sur la maquette", !(await page.locator("#bac").innerText()).includes("Lampe neuve") && await page.locator('#pastilles .pa[aria-label^="Lampe neuve"]').count() === 1);
await page.locator("#bandeau .b", { hasText: "Enregistrer" }).click(); await page.waitForTimeout(500);
const envoi = S.depuis(n).filter((d) => d.commande === "maison_placer");
check("« Enregistrer » : un seul envoi, avec le rev lu et SEULEMENT ce qui a bougé", envoi.length === 1 && envoi[0].rev === "rev-1" && Object.keys(envoi[0].emplacements).sort().join() === "light.essai_neuve,light.essai_table" && envoi[0].meubles.length === 0 && JSON.stringify(envoi[0]).length < 16000, envoi);
check("la place envoyée est dans le cadre du plan, hauteur gardée", envoi[0].emplacements["light.essai_table"].z === 190 && Math.hypot(envoi[0].emplacements["light.essai_table"].x - 290, envoi[0].emplacements["light.essai_table"].y - 930) > 20 && envoi[0].emplacements["light.essai_table"].x <= 900);
check("on sort du mode, le plan est relu", await page.locator("#bandeau").isHidden() && S.rev === "rev-2");
await page.waitForTimeout(400);
// Le conflit : le plan a changé ailleurs.
await page.locator("#placer").click(); await calme(page);
bo = await pastille(page, "Chevet").boundingBox();
await page.mouse.move(bo.x + 17, bo.y + 17); await page.mouse.down(); await page.mouse.move(bo.x + 50, bo.y + 30, { steps: 4 }); await page.mouse.up();
S.conflit = true; const avant = JSON.stringify(S.plan);
await page.locator("#bandeau .b", { hasText: "Enregistrer" }).click(); await page.waitForTimeout(500);
check("conflit : la fenêtre le dit, rien n'est écrasé", (await page.locator("#mot").innerText()).includes("vos changements n'ont pas été enregistrés") && JSON.stringify(S.plan) === avant);
S.conflit = false;
await page.locator("#placer").click(); await calme(page);
n = S.appels.length;
bo = await pastille(page, "Chevet").boundingBox();
await page.mouse.move(bo.x + 17, bo.y + 17); await page.mouse.down(); await page.mouse.move(bo.x + 70, bo.y + 30, { steps: 4 }); await page.mouse.up();
await page.locator("#bandeau .b", { hasText: "Annuler" }).click(); await calme(page);
const bo3 = await pastille(page, "Chevet").boundingBox();
check("« Annuler » : rien n'est envoyé", S.depuis(n).filter((d) => d.commande === "maison_placer").length === 0 && await page.locator("#bandeau").isHidden(), bo3);
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });

// ===== 7. sans tunnel : la dernière vue estompée =====
console.log("Sans tunnel");
S.fraiche = false; await relire(page); await page.waitForTimeout(300);
check("la dernière vue reste, estompée, avec son heure", await page.locator("#scene.loin").count() === 1 && (await page.locator("#exception").innerText()).includes("Dernière vue à 21:04") && (await page.locator("#exception").innerText()).includes("Tunnel déconnecté"));
check("un seul bouton : « Réessayer » ; plus aucun geste (ni éteindre, ni ambiance, ni Placer, ni alarme)", (await page.locator("button.b:visible").allInnerTexts()).join() === "Réessayer" && await page.locator("#gestes button").count() === 0 && await page.locator("#cote button:not(:disabled):visible").count() === 0 && await page.locator("#placer").isHidden(), await page.locator("button.b:visible").allInnerTexts());
n = S.appels.length;
await pastille(page, "Plafonnier").click({ force: true }); await page.keyboard.press("Control+e"); await page.keyboard.press("1"); await page.locator("#gestes .ge.alarme").click({ force: true }); await page.waitForTimeout(400);
check("clic, Ctrl+E, alarme : AUCUNE commande ne part", S.depuis(n).length === 0, S.depuis(n));
await capture(page, "06-sans-tunnel.png");
S.fraiche = true; n = S.appels.length;
await page.locator("#exception .b").click(); await page.waitForTimeout(400);
check("« Réessayer » relit ; la maison revenue, tout se rallume", await page.locator("#exception").isHidden() && await page.locator("#scene.loin").count() === 0 && S.appels.slice(n).some((d) => d.commande === "maison_vue"));

// ===== 8. écran verrouillé, PC sans le droit =====
console.log("Écran verrouillé, sans le droit");
S.erreur = "verrouille"; await page.evaluate("window.__pont.session(true)"); await page.waitForTimeout(300);
const reste = await page.evaluate("document.body.innerText");
check("écran verrouillé : plus rien de la maison dans la page (ni pièce, ni appareil, ni maquette)", !/Salon|Chambre|Plafonnier|Atelier|Porte/.test(reste) && await page.locator("#maq canvas").count() === 0 && await page.locator(".pa").count() === 0 && reste.includes("Écran verrouillé"), reste);
S.erreur = null; await page.evaluate("window.__pont.session(false)"); await page.waitForSelector("#pastilles .pa");
check("déverrouillé : la maison revient", await page.locator("#pastilles .pa").count() >= 10);
S.erreur = "pas_le_droit"; await relire(page);
check("droit retiré : la page se vide et le dit, sans bouton", !/Salon|Plafonnier/.test(await page.evaluate("document.body.innerText")) && (await page.locator("#exception").innerText()).includes("non autorisé") && await page.locator("button.b:visible").count() === 0);
await page.context().close();

// ===== 9. les tailles de fenêtre, et sans plan =====
console.log("Les tailles, sans plan");
for (const [largeur, hauteur, nom] of [[1024, 700, "10-1024x700.png"], [720, 900, "07-demi-ecran.png"], [480, 800, "11-etroit.png"]]) {
  S = fauxService();
  ({ page, dehors, erreurs } = await ouvrir(S, { width: largeur, height: hauteur }));
  await page.waitForSelector("#pastilles .pa");
  check(largeur + "×" + hauteur + " : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
  check(largeur + "×" + hauteur + " : la colonne des pages est en icônes", (await page.locator("#menu").boundingBox()).width < 80 && await page.locator("#menu .pg span").first().isHidden());
  await piece(page, "Salon");
  check(largeur + "×" + hauteur + " : le plan garde une vraie place et la pièce ses commandes", (await page.locator("#maq").boundingBox()).height >= 240 && await page.locator("#cote .tu").count() === 4 && (await deborde(page)).length === 0, [await page.locator("#maq").boundingBox(), await deborde(page)]);
  n = S.appels.length;
  await tuile(page, "Lampadaire").locator(".inter").click(); await page.waitForTimeout(200);
  check(largeur + "×" + hauteur + " : une commande de la pièce s'atteint et part", S.depuis(n).length === 1 && S.depuis(n)[0].id === "light.essai_lampadaire", S.depuis(n));
  await page.locator("main").evaluate((e) => e.scrollTo(0, 0));
  await capture(page, nom);
  check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
  await page.context().close();
}
S = fauxService(); S.sansPlan = true;
({ page, dehors, erreurs } = await ouvrir(S));
await page.waitForSelector("#cote .tu");
check("sans plan : pas de maquette, les appareils en tuiles sur toute la largeur, et « Aucun plan »", await page.locator("#maq canvas").count() === 0 && await page.locator("#cote .tu").count() === 10 && (await page.locator("#sansplan").innerText()) === "Aucun plan" && (await page.locator("#cote").boundingBox()).width > 1100);
n = S.appels.length;
await tuile(page, "Suspension").locator(".inter").click(); await page.waitForTimeout(200);
check("une tuile bascule son appareil", S.depuis(n).length === 1 && S.depuis(n)[0].id === "light.essai_table");
await capture(page, "08-sans-plan.png");
// Un plan douteux (une place hors du cadre) : refusé en entier par la page aussi.
S.sansPlan = false; S.plan.emplacements["light.essai_table"].x = 99999; await page.evaluate("location.reload()"); await page.waitForFunction("window.__pret === true"); await page.waitForTimeout(300);
check("un plan dont une valeur sort des bornes n'est pas dessiné du tout", await page.locator("#maq canvas").count() === 0 && await page.locator("#sansplan").isVisible());
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
// Une réponse hostile du pont : du texte qui n'est pas du JSON, un objet d'une autre forme.
S.repondre = () => "<script>alert(1)</script>";
await page.evaluate("location.reload()"); await page.waitForTimeout(800);
check("une réponse qui n'a pas la forme attendue : la page dit que la maison est hors ligne, rien n'est interprété", (await page.locator("#exception").innerText()).includes("Maison hors ligne") && await page.locator("script:not([src])").count() === 0);
await navigateur.close();
console.log(rate ? "\n" + rate + " essai(s) RATÉ(S) sur " + (rate + passe) + "." : "\nTout passe : " + passe + " essais.");
process.exit(rate ? 1 : 0);
