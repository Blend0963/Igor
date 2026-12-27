// Essai de la page embarquée de la fenêtre « Maison », dans Chromium (Playwright), avec un FAUX pont et une maison
// inventée (maison-fictive.mjs). Le vrai pont (QWebChannel de l'hôte) est remplacé par un faux qui a la même forme :
// `pont.demander(n, json)`, signaux `repondu`, `session`, `montrer`. La page est servie avec la politique de l'hôte ;
// toute requête vers autre chose que ses propres fichiers est comptée (il ne doit y en avoir aucune).
//   NODE_PATH=$(npm root -g) node bureau/fenetre/test/page.mjs      captures dans bureau/fenetre/banc/captures/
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
    if (!S.fraiche) return { ok: false, erreur: "hors_ligne" };
    if (d.commande === "maison_appareils") return { ok: true, appareils: APPAREILS };
    if (d.commande === "maison_action") {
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
  S.depuis = (n) => S.appels.slice(n).filter((d) => d.commande !== "maison_vue" && d.commande !== "maison_plan");
  return S;
}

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

// ===== 1. la vue d'ensemble =====
console.log("La vue d'ensemble");
let S = fauxService();
let { page, dehors, erreurs } = await ouvrir(S);
await page.waitForSelector("#pastilles .pa");
check("le plan est dessiné (une toile WebGL) et chaque appareil posé a sa pastille", await page.locator("#maq canvas").count() === 1 && await page.locator("#pastilles .pa").count() === 10, await page.locator("#pastilles .pa").count());
check("la colonne liste les pièces avec leur touche (1 à 4) et leur température", (await page.locator("#pieces .liste .pc").allInnerTexts()).join("|").replace(/\s+/g, " ").includes("1 Salon") && (await page.locator("#pieces .liste .pc em").first().innerText()) === "21,4°");
check("les appareils actifs ont une pastille allumée (deux lampes, le volet ouvert, le chevet, le radiateur)", await page.locator("#pastilles .pa.on").count() === 5, await page.locator("#pastilles .pa.on").count());
check("un nom hostile reste un texte : aucune balise n'est née de lui", await page.locator("img, script:not([src]), iframe").count() === 0 && (await page.locator("#pastilles .pa").evaluateAll((l) => l.map((n) => n.getAttribute("aria-label")))).some((x) => x.startsWith("<img src=x")));
check("l'angle de départ est celui d'une maquette couchée, en paysage", await page.evaluate("document.querySelector('#maq').clientWidth > document.querySelector('#maq').clientHeight"));
check("la serrure est une ligne de lecture (aucun bouton)", await page.locator("#pieces .mpb div.li", { hasText: "Porte" }).count() === 1 && await page.locator("#pieces .mpb button", { hasText: "Porte" }).count() === 0);
const lignes1 = await page.locator("#gestes > *").evaluateAll((l) => [...new Set(l.map((n) => Math.round(n.getBoundingClientRect().top + n.getBoundingClientRect().height / 2)))]);
check("en vue d'ensemble, la rangée du bas tient sur une ligne, avec ses titres « Ambiances » et « Volet » (planche 1)", lignes1.length === 1 && (await page.locator("#gestes .et").allInnerTexts()).join("|").toLowerCase() === "ambiances|volet", lignes1);
check("pas de bouton « Placer » sur un poste sans le droit", await page.locator("#gestes .pil", { hasText: "Placer" }).count() === 0);
await capture(page, "01-vue-ensemble.png");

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
const g = await page.locator("#fiche .cur.am").boundingBox();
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
check("blanc.k absent (lampe en couleur) : la glissière du blanc existe quand même, au milieu", await page.locator("#fiche .cur.blanc").count() === 1 && (await page.locator("#fiche .rgl em").nth(1).innerText()) === "3 100 K");
await page.keyboard.press("Escape");
n = S.appels.length;
await pastille(page, "Établi").click({ force: true }); await page.waitForTimeout(150);
check("un appareil indisponible : le clic ne commande rien, la pastille le dit", S.depuis(n).length === 0 && (await pastille(page, "Établi").innerText()).includes("indisponible depuis 08:12"));
await pastille(page, "Plafonnier").focus(); await page.keyboard.press("Enter"); await page.keyboard.press("Space"); await page.waitForTimeout(150);
check("Entrée ou Espace sur une pastille ne commande rien", S.depuis(n).length === 0, S.depuis(n));

// ===== 3. une pièce visée, le clavier =====
console.log("Une pièce visée");
await page.keyboard.press("1"); await calme(page);
const centre = await page.evaluate("(() => { const c = document.querySelector('#maq canvas'), r = c.getBoundingClientRect(); return [r.width, r.height]; })()");
check("touche 1 : le panneau de la pièce s'ouvre à droite, avec ses tuiles", await page.locator("#cote").isVisible() && (await page.locator("#cote .mt b").innerText()) === "Salon" && await page.locator("#cote .tu").count() === 4);
check("les pastilles des autres pièces s'estompent", await page.locator("#pastilles .pa.loin").count() === 6, await page.locator("#pastilles .pa.loin").count());
const p1 = await pastille(page, "Plafonnier").boundingBox(), sc = await page.locator("#maq").boundingBox();
check("la maquette s'est approchée de la pièce (sa lampe est près du centre)", Math.abs(p1.x + 17 - (sc.x + sc.width / 2)) < sc.width * .2 && Math.abs(p1.y + 17 - (sc.y + sc.height / 2)) < sc.height * .25, [p1, sc, centre]);
// Le croquis (planche 2) : la rangée du bas tient sur UNE ligne, sans titres ; l'aide « ? » est en haut à droite.
const lignes = await page.locator("#gestes > *").evaluateAll((l) => [...new Set(l.map((n) => Math.round(n.getBoundingClientRect().top)))]);
check("en vue pièce, la rangée du bas tient sur une seule ligne", lignes.length === 1, lignes);
check("la rangée du bas ne porte ni titre ni « ? » : l'aide est en haut à droite", await page.locator("#gestes .et").count() === 0 && await page.locator("#gestes .pil", { hasText: "?" }).count() === 0 && await page.locator("#haut-droite button[aria-label='Aide : souris et clavier']").count() === 1);
await page.locator("#haut-droite button[aria-label='Aide : souris et clavier']").click(); await page.waitForTimeout(150);
check("« ? » ouvre l'aide « Souris et clavier », et la referme", (await page.locator("#cote .mt b").innerText()) === "Souris et clavier");
await page.locator("#haut-droite button[aria-label='Aide : souris et clavier']").click(); await page.waitForTimeout(150);
check("refermée, le panneau de la pièce revient", (await page.locator("#cote .mt b").innerText()) === "Salon");
await capture(page, "02-piece-visee.png");
n = S.appels.length;
await page.keyboard.press("Control+e"); await page.waitForTimeout(700);
const eteintes = S.depuis(n);
check("Ctrl+E, pièce affichée : ses lampes allumées s'éteignent une à une, sans question, et rien d'autre", eteintes.length === 2 && eteintes.every((d) => d.commande === "maison_action" && d.action === "basculer") && eteintes.map((d) => d.id).sort().join() === "light.essai_lampadaire,light.essai_plafond" && await page.locator("#question").isHidden(), eteintes);
await page.keyboard.press("Escape"); await page.waitForTimeout(150);
check("Échap : toute la maison", await page.locator("#cote").isHidden() && (await page.locator("#haut-gauche").innerText()).includes("Toute la maison"));
n = S.appels.length;
await page.keyboard.press("Control+e"); await page.waitForTimeout(400);
check("Ctrl+E, toute la maison : la route « éteindre » du site, une fois", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_eteindre" }]), S.depuis(n));
await page.keyboard.press("9"); await page.waitForTimeout(100);
check("une touche sans pièce (9) ne fait rien", await page.locator("#cote").isHidden());
await page.evaluate("window.__pont.montrer(3)"); await page.waitForTimeout(200);
check("ouverte avec « --piece 3 » : la troisième pièce", (await page.locator("#cote .mt b").innerText()) === "Chambre");
await page.keyboard.press("Escape");

// ===== 4. les ambiances : scène directe, script à confirmer =====
console.log("Les ambiances");
n = S.appels.length;
await page.locator("#gestes .pil", { hasText: "Soirée" }).click(); await page.waitForTimeout(200);
check("une scène part directement", JSON.stringify(S.depuis(n)) === JSON.stringify([{ commande: "maison_ambiance", id: "scene.essai_soiree" }]) && await page.locator("#question").isHidden(), S.depuis(n));
n = S.appels.length;
await page.locator("#gestes .pil", { hasText: "Cinéma" }).click(); await page.waitForTimeout(200);
check("un script : le site pose sa question, la page la montre", await page.locator("#question").isVisible() && (await page.locator("#question p").innerText()) === "Lancer « Cinéma » ?" && S.depuis(n).length === 1);
await page.locator("#question .pil", { hasText: "Annuler" }).click(); await page.waitForTimeout(150);
check("« Annuler » : rien ne repart", S.depuis(n).length === 1);
await page.locator("#gestes .pil", { hasText: "Cinéma" }).click(); await page.waitForTimeout(200);
await page.locator("#question .pil", { hasText: "Confirmer" }).click(); await page.waitForTimeout(200);
check("« Confirmer » : le même appel repart avec le jeton reçu", S.depuis(n).length === 3 && S.depuis(n)[2].confirme === "jeton-" + S.jetons && S.depuis(n)[2].id === "script.essai_cinema", S.depuis(n));

// ===== 5. l'alarme =====
console.log("L'alarme");
S.jetons = 0; n = S.appels.length;
await page.locator("#pieces .li.alarme").click();
check("le panneau de l'alarme : les modes que la centrale offre, pas de champ de code tant qu'elle est désarmée", await page.locator("#alarme").isVisible() && (await page.locator("#alarme .modes .pil").allInnerTexts()).join().toLowerCase() === "absence,nuit" && await page.locator("#alarme input").count() === 0);
await page.locator("#alarme .modes .pil", { hasText: "nuit" }).click(); await page.waitForTimeout(200);
check("armer : le site pose toujours sa question", await page.locator("#question").isVisible() && (await page.locator("#question p").innerText()) === "Armer l'alarme, mode nuit ?");
await page.locator("#question .pil", { hasText: "Confirmer" }).click(); await page.waitForTimeout(250);
check("un jeton refusé par le site : la question est reposée, l'alarme n'a pas bougé", await page.locator("#question").isVisible() && S.vue.securite.alarme.etat === "desarmee" && S.depuis(n).length === 2);
await page.locator("#question .pil", { hasText: "Confirmer" }).click(); await page.waitForTimeout(500);
check("confirmée : l'alarme est armée, aucun champ « code » n'est allé à la route d'armement", S.vue.securite.alarme.etat === "armee" && S.depuis(n).length === 3 && S.depuis(n).every((d) => !("code" in d)), S.depuis(n));
await relire(page);
const champ = page.locator("#alarme input");
check("armée : le champ du code, masqué, sans saisie automatique", await champ.count() === 1 && await champ.getAttribute("type") === "password" && await champ.getAttribute("autocomplete") === "off");
await champ.fill("12ab34");
check("le champ ne garde que des chiffres", await champ.inputValue() === "1234");
await champ.fill("");
// Le panneau de l'alarme ne recouvre rien d'utile : ni la rangée du bas (« Tout éteindre »), ni les pastilles du haut.
const dessous = await page.evaluate(`(() => { const a = document.querySelector("#alarme").getBoundingClientRect();
  return [...document.querySelectorAll("#gestes > *, #haut-gauche > *, #haut-droite > *")].filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top; }).map((n) => n.textContent); })()`);
check("le panneau de l'alarme ne recouvre aucun bouton (« Tout éteindre » reste libre)", dessous.length === 0 && await page.locator("#gestes .pil", { hasText: "Tout éteindre" }).isVisible(), dessous);
await capture(page, "04-alarme-code.png");
n = S.appels.length;
await champ.fill("1111"); await page.locator("#alarme .code .pil").click(); await page.waitForTimeout(250);
check("code faux : dit, avec les essais restants ; le champ est vidé", (await page.locator("#alarme .msg").innerText()).includes("Code faux. Il reste 2 essais") && await page.locator("#alarme input").inputValue() === "" && S.depuis(n).length === 1 && S.depuis(n)[0].code === "1111");
check("le code n'est nulle part dans la page après l'envoi", !(await page.evaluate("document.documentElement.outerHTML + JSON.stringify(Object.keys(window))")).includes("1111"));
await page.locator("#alarme input").fill("12"); await page.locator("#alarme input").press("Enter"); await page.waitForTimeout(150);
check("un code trop court ne part pas", S.depuis(n).length === 1 && (await page.locator("#alarme .msg").innerText()).includes("4 à 12 chiffres"));
S.essais = 0;
await page.locator("#alarme input").fill("2222"); await page.locator("#alarme input").press("Enter"); await page.waitForTimeout(250);
check("bloqué (trois codes faux) : « trop d'essais, réessayez plus tard »", (await page.locator("#alarme .msg").innerText()).includes("Trop d'essais : réessayez plus tard"));
S.essais = 3;
await page.locator("#alarme input").fill("4821"); await page.locator("#alarme input").press("Enter"); await page.waitForTimeout(500);
check("le bon code : désarmée", S.vue.securite.alarme.etat === "desarmee" && (await page.locator("#alarme .msg").innerText()).includes("désarmée"));
await page.keyboard.press("Escape");
check("Échap ferme le panneau", await page.locator("#alarme").isHidden());
S.vue.securite.alarme = { etat: "desarmee", mode: null, modes: [], desarmable: false }; await relire(page);
await page.locator("#pieces .li.alarme").click();
check("centrale qui exige son code pour armer (modes vides) : aucun bouton d'armement", await page.locator("#alarme .pil").count() === 0 && (await page.locator("#alarme p.dim").first().innerText()).includes("clavier"));
await page.keyboard.press("Escape");
S.vue.securite.alarme = null; await relire(page);
check("alarme protégée (null) : la ligne n'existe pas", await page.locator("#pieces .li.alarme").count() === 0);
check("aucune requête n'est sortie de la page, aucune erreur de script ni de politique", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
await page.context().close();

// ===== 6. « Placer » =====
console.log("Placer");
S = fauxService(); S.modifiable = true;
({ page, dehors, erreurs } = await ouvrir(S));
await page.waitForSelector("#pastilles .pa");
check("administrateur : le bouton « Placer » existe", await page.locator("#gestes .pil", { hasText: "Placer" }).count() === 1);
await page.locator("#gestes .pil", { hasText: "Placer" }).click(); await calme(page);
check("le bandeau, « Annuler », « Terminé », et le bac « À placer » avec les appareils sans place", await page.locator("#bandeau").isVisible() && (await page.locator("#bac").innerText()).includes("Lampe neuve") && (await page.locator("#bac").innerText()).includes("Voix d'Igor"));
await capture(page, "05-placer.png");
n = S.appels.length;
let bo = await pastille(page, "Suspension").boundingBox();
await page.mouse.move(bo.x + 17, bo.y + 17); await page.mouse.down(); await page.mouse.move(bo.x + 60, bo.y + 40, { steps: 4 }); await page.mouse.move(bo.x + 97, bo.y + 57, { steps: 4 }); await page.mouse.up();
const bo2 = await pastille(page, "Suspension").boundingBox();
check("une pastille suit la souris", Math.abs(bo2.x - bo.x - 80) < 6 && Math.abs(bo2.y - bo.y - 40) < 6, [bo, bo2]);
check("rien n'est envoyé tant que « Terminé » n'est pas pressé", S.depuis(n).filter((d) => d.commande !== "maison_appareils").length === 0);
const neuve = await page.locator("#bac .pa").first().boundingBox(), toile = await page.locator("#maq").boundingBox();
await page.mouse.move(neuve.x + 17, neuve.y + 17); await page.mouse.down(); await page.mouse.move(toile.x + toile.width * .5, toile.y + toile.height * .5, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200);
check("un appareil du bac se pose sur la maquette", !(await page.locator("#bac").innerText()).includes("Lampe neuve") && await page.locator('#pastilles .pa[aria-label^="Lampe neuve"]').count() === 1);
await page.locator("#bandeau .pil", { hasText: "Terminé" }).click(); await page.waitForTimeout(500);
const envoi = S.depuis(n).filter((d) => d.commande === "maison_placer");
check("« Terminé » : un seul envoi, avec le rev lu et SEULEMENT ce qui a bougé", envoi.length === 1 && envoi[0].rev === "rev-1" && Object.keys(envoi[0].emplacements).sort().join() === "light.essai_neuve,light.essai_table" && envoi[0].meubles.length === 0 && JSON.stringify(envoi[0]).length < 16000, envoi);
check("la place envoyée est dans le cadre du plan, hauteur gardée", envoi[0].emplacements["light.essai_table"].z === 190 && Math.hypot(envoi[0].emplacements["light.essai_table"].x - 290, envoi[0].emplacements["light.essai_table"].y - 930) > 20 && envoi[0].emplacements["light.essai_table"].x <= 900);
check("on sort du mode, le plan est relu", await page.locator("#bandeau").isHidden() && S.rev === "rev-2");
await page.waitForTimeout(400);
// Le conflit : le plan a changé ailleurs.
await page.locator("#gestes .pil", { hasText: "Placer" }).click(); await calme(page);
bo = await pastille(page, "Chevet").boundingBox();
await page.mouse.move(bo.x + 17, bo.y + 17); await page.mouse.down(); await page.mouse.move(bo.x + 50, bo.y + 30, { steps: 4 }); await page.mouse.up();
S.conflit = true; const avant = JSON.stringify(S.plan);
await page.locator("#bandeau .pil", { hasText: "Terminé" }).click(); await page.waitForTimeout(500);
check("conflit : la fenêtre le dit, rien n'est écrasé", (await page.locator("#mot").innerText()).includes("rien n'a été écrasé") && JSON.stringify(S.plan) === avant);
S.conflit = false;
await page.locator("#gestes .pil", { hasText: "Placer" }).click(); await calme(page);
n = S.appels.length;
bo = await pastille(page, "Chevet").boundingBox();
await page.mouse.move(bo.x + 17, bo.y + 17); await page.mouse.down(); await page.mouse.move(bo.x + 70, bo.y + 30, { steps: 4 }); await page.mouse.up();
await page.locator("#bandeau .pil", { hasText: "Annuler" }).click(); await calme(page);
const bo3 = await pastille(page, "Chevet").boundingBox();
check("« Annuler » : rien n'est envoyé", S.depuis(n).filter((d) => d.commande === "maison_placer").length === 0 && await page.locator("#bandeau").isHidden(), bo3);
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });

// ===== 7. sans tunnel : la dernière vue estompée =====
console.log("Sans tunnel");
S.fraiche = false; await relire(page); await page.waitForTimeout(300);
check("la dernière vue reste, estompée, avec son heure", await page.locator("#scene.loin").count() === 1 && (await page.locator("#exception").innerText()).includes("dernière vue, à 21:04") && (await page.locator("#exception").innerText()).includes("tunnel"));
check("un seul bouton : « Réessayer » ; plus aucun geste (ni éteindre, ni ambiance, ni Placer, ni alarme)", (await page.locator("button.pil:visible").allInnerTexts()).join() === "Réessayer" && await page.locator("#gestes .pil").count() === 0, await page.locator("button.pil:visible").allInnerTexts());
n = S.appels.length;
await pastille(page, "Plafonnier").click({ force: true }); await page.keyboard.press("Control+e"); await page.keyboard.press("1"); await page.locator("#pieces .li.alarme").click({ force: true }); await page.waitForTimeout(400);
check("clic, Ctrl+E, alarme : AUCUNE commande ne part", S.depuis(n).length === 0, S.depuis(n));
await capture(page, "06-sans-tunnel.png");
S.fraiche = true; n = S.appels.length;
await page.locator("#exception .pil").click(); await page.waitForTimeout(400);
check("« Réessayer » relit ; la maison revenue, tout se rallume", await page.locator("#exception").isHidden() && await page.locator("#scene.loin").count() === 0 && S.appels.slice(n).some((d) => d.commande === "maison_vue"));

// ===== 8. écran verrouillé, PC sans le droit =====
console.log("Écran verrouillé, sans le droit");
S.erreur = "verrouille"; await page.evaluate("window.__pont.session(true)"); await page.waitForTimeout(300);
const reste = await page.evaluate("document.body.innerText");
check("écran verrouillé : plus rien de la maison dans la page (ni pièce, ni appareil, ni maquette)", !/Salon|Chambre|Plafonnier|Atelier|Porte/.test(reste) && await page.locator("#maq canvas").count() === 0 && await page.locator(".pa").count() === 0 && reste.includes("verrouillé"), reste);
S.erreur = null; await page.evaluate("window.__pont.session(false)"); await page.waitForSelector("#pastilles .pa");
check("déverrouillé : la maison revient", await page.locator("#pastilles .pa").count() >= 10);
S.erreur = "pas_le_droit"; await relire(page);
check("droit retiré : la page se vide et le dit, sans bouton", !/Salon|Plafonnier/.test(await page.evaluate("document.body.innerText")) && (await page.locator("#exception").innerText()).includes("pas le droit") && await page.locator("button.pil:visible").count() === 0);
await page.context().close();

// ===== 9. le demi-écran, et sans plan =====
console.log("Demi-écran, sans plan");
S = fauxService();
({ page, dehors, erreurs } = await ouvrir(S, { width: 720, height: 900 }));
await page.waitForSelector("#pastilles .pa");
check("demi-écran : la liste des pièces devient une colonne de touches", (await page.locator("#pieces").boundingBox()).width < 70 && await page.locator("#pieces .pc b").first().isHidden());
await page.keyboard.press("1");
await capture(page, "07-demi-ecran.png");
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
await page.context().close();
S = fauxService(); S.sansPlan = true;
({ page, dehors, erreurs } = await ouvrir(S));
await page.waitForSelector("#sansplan .tu");
check("sans plan : pas de maquette, les appareils en tuiles, et la marche à suivre", await page.locator("#maq canvas").count() === 0 && await page.locator("#sansplan .tu").count() === 10 && (await page.locator("#sansplan h2").innerText()).includes("Aucun plan"));
n = S.appels.length;
await page.locator("#sansplan .tu", { hasText: "Suspension" }).click(); await page.waitForTimeout(200);
check("une tuile bascule son appareil", S.depuis(n).length === 1 && S.depuis(n)[0].id === "light.essai_table");
await capture(page, "08-sans-plan.png");
// Un plan douteux (une place hors du cadre) : refusé en entier par la page aussi.
S.sansPlan = false; S.plan.emplacements["light.essai_table"].x = 99999; await page.evaluate("location.reload()"); await page.waitForFunction("window.__pret === true"); await page.waitForTimeout(300);
check("un plan dont une valeur sort des bornes n'est pas dessiné du tout", await page.locator("#maq canvas").count() === 0 && await page.locator("#sansplan").isVisible());
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
// Une réponse hostile du pont : du texte qui n'est pas du JSON, un objet d'une autre forme.
S.repondre = () => "<script>alert(1)</script>";
await page.evaluate("location.reload()"); await page.waitForTimeout(800);
check("une réponse qui n'a pas la forme attendue : la page dit que la maison est injoignable, rien n'est interprété", (await page.locator("#exception").innerText()).includes("injoignable") && await page.locator("script:not([src])").count() === 0);
await navigateur.close();
console.log(rate ? "\n" + rate + " essai(s) RATÉ(S) sur " + (rate + passe) + "." : "\nTout passe : " + passe + " essais.");
process.exit(rate ? 1 : 0);
