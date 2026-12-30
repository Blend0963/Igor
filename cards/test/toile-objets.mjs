// Essai des pages « autour d'un objet » du croquis 193 : Son, Réveil (la maquette partagée), Minuteur (le cadran), Musique
// (le disque), Météo (la course du soleil), Bourse (la courbe). Tout est inventé : appareils, cours, météo, titres.
//   node cards/test/toile-objets.mjs [son reveil minuteur musique meteo bourse]     (captures objet-*.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, PLAN_ESSAI, ARGS_CARTE, ACCUEIL } from "./toile-banc.mjs";
const { chromium } = playwright();
const browser = await chromium.launch({ args: ARGS_CARTE });
const T0 = new Date("2026-12-23T19:32:10"), J = (n) => n.padEnd(22, "x");
const voulues = process.argv.slice(2), faire = (n) => !voulues.length || voulues.includes(n);
const plan = { ...PLAN_ESSAI, emplacements: { "light.a": { x: 300, y: 300, z: 165 }, "media_player.e": { x: 800, y: 400, z: 90 }, "media_player.t": { x: 200, y: 480, z: 90 }, "igor.voix": { x: 600, y: 300, z: 90 } } };
const appareils = [["light.a", "Lampe", "on"], ["media_player.e", "Enceinte", "playing"], ["media_player.t", "Télé", "off"]].map(([entite, nom, etat]) => ({ entite, nom, domaine: entite.split(".")[0], etat, jetons: { basculer: J("b-" + entite.replace(".", "-")) } }));
const SON = { v: 1, general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: 22 }, igor: { volume: 70 }, bluetooth: { actif: true, adaptateur: true, recherche: false, trouves: [], appareil: null, appareils: [{ mac: "00:11:22:33:44:55", nom: "Casque d'essai", connecte: false }] } };
const ouvrir = async (o = {}) => { const m = await ouvrirMur(browser, { horloge: T0, planMaison: plan, appareilsPlan: appareils, agir: () => [200, { ok: true }], accueil: { ...ACCUEIL, moments: [], autres: 0 }, states: {}, son: SON, ...o }); await m.page.clock.resume(); await m.page.waitForTimeout(1500); return m; };
const boite = (page, sel) => dansToile(page, (r, s) => { const n = r.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, l: b.width, h: b.height }; }, sel);
const texte = (page, sel) => dansToile(page, (r, s) => { const n = r.querySelector(s); return n ? n.textContent : null; }, sel);
const vrai = (page, f, ms) => attendre(page, new Function("return (" + f.toString() + ")(document.querySelector('igor-toile').shadowRoot)"), ms || 5000);
// Glisser de a à b (parts de la largeur de l'élément) ; `apres` : appelé pendant que le doigt tient encore.
const glisser = async (page, sel, a, b, pendant) => { const g = await boite(page, sel), y = g.y + g.h / 2; await page.mouse.move(g.x + g.l * a, y); await page.mouse.down(); for (let i = 1; i <= 5; i++) await page.mouse.move(g.x + g.l * (a + (b - a) * i / 5), y); if (pendant) await pendant(); await page.mouse.up(); await page.waitForTimeout(250); };
const onglet = (page, id, choix) => page.evaluate(([i, c]) => window.igorMur.ouvrirOnglet(i, c), [id, choix]);
// Au repos (12 s sans geste) : ni animation qui tourne, ni image de la maquette redessinée.
const repos = async (page) => { await page.waitForTimeout(12000); return page.evaluate(async () => {
  const r = document.querySelector("igor-toile").shadowRoot, vues = r.getAnimations().filter((a) => a.playState === "running" && a.effect.target.checkVisibility() && a.effect.target.closest(".pan.son, .pan.reveil, .plan, .onglet-mur, .ecran-b2"));
  const P = WebGLRenderingContext.prototype, d = ["drawElements", "drawArrays"].map((n) => [n, P[n]]); let n = 0;
  d.forEach(([k, f]) => { P[k] = function () { n++; return f.apply(this, arguments); }; });
  await new Promise((ok) => setTimeout(ok, 2000)); d.forEach(([k, f]) => { P[k] = f; });
  return JSON.stringify([vues.map((a) => a.animationName || a.transitionProperty), n]);
}); };
const fin = async (m, nom) => { await capture(m.page, "objet-" + nom + ".png"); check(nom + " : aucune erreur de la page", !m.site.erreurs); await m.context.close(); };
const deborde = (page, sel) => dansToile(page, (r, s) => { const n = r.querySelector(s); return n.scrollWidth > n.clientWidth + 1; }, sel);
let LECTEUR;
const lecteur = () => ({ lecteur: "salon", nom: "Salon", etat: "lecture", titre: "Un titre", artiste: "Une artiste", album: "Un album", position: 121, duree: 545, volume: 38, aleatoire: false, repetition: "off" });
const musique = (gestes) => (p, m, corps) => {
  if (p === "/toile/musique") return [200, { lecteur: "salon", lecteurs: [{ lecteur: "salon", nom: "Salon", etat: "lecture" }, { lecteur: "cuisine", nom: "Cuisine", etat: "repos" }], etat: LECTEUR, file: { suivants: [{ nom: "Le suivant", artiste: "Une artiste", duree: 586 }, { nom: "Celui d'après", artiste: "Une autre" }] } }];
  if (p === "/toile/musique/commande") { gestes.push(corps); if (corps.commande === "basculer") LECTEUR = { ...LECTEUR, etat: LECTEUR.etat === "lecture" ? "pause" : "lecture" }; if (corps.commande === "volume") LECTEUR = { ...LECTEUR, volume: corps.valeur }; return [200, { ok: true, etat: LECTEUR }]; }
  if (p.startsWith("/toile/musique/bibliotheque")) return [200, { elements: [] }];
};

// ===== Son =====
if (faire("son")) {
  LECTEUR = lecteur(); const gestes = [];
  const m = await ouvrir({ routes: musique(gestes) }), { page, site } = m;
  check("son : le bouton de la barre", await vrai(page, (r) => !r.querySelector(".barre .son").hidden));
  await toucher(page, (r) => r.querySelector(".barre .son")); await page.waitForTimeout(1200);
  check("son : une page du mur, avec la même maquette (une seule, un seul dessin 3D)", await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran === "son" && !!r.querySelector(".pan.son .trou .plan canvas") && r.querySelectorAll(".plan canvas").length === 1));
  check("son : seulement ce qui fait du bruit (enceinte, télé, voix d'Igor)", (await dansToile(page, (r) => [...r.querySelectorAll(".puce")].filter((p) => !p.hidden).map((p) => p.dataset.entite).sort().join())) === "igor.voix,media_player.e,media_player.t");
  check("son : la barre dit où l'on est", await dansToile(page, (r) => getComputedStyle(r.querySelector(".barre .son")).color === "rgb(236, 231, 222)"));
  check("son : la musique dit son titre et son volume", await vrai(page, (r) => /Un titre · Une artiste/.test(r.querySelector(".pan.son").textContent) && [...r.querySelectorAll(".pan.son .col .val")].map((x) => x.textContent).join() === "38,22,70"));
  await page.waitForTimeout(6000);
  check("son : ouvrir la page ne change aucun volume et ne coupe rien", !site.sonGestes.length && !gestes.length);
  await glisser(page, ".pan.son .col:nth-child(1) .glisse", .38, .5, async () => check("son : rien ne part tant que le doigt tient", !gestes.length));
  check("son : la musique, au lâcher, une fois", gestes.length === 1 && gestes[0].commande === "volume" && Math.abs(gestes[0].valeur - 50) <= 1 && gestes[0].lecteur === "salon");
  await glisser(page, ".pan.son .col:nth-child(2) .glisse", .22, .3); await glisser(page, ".pan.son .col:nth-child(3) .glisse", .7, .6);
  check("son : la télé puis la voix d'Igor, chacune la sienne", site.sonGestes.length === 2 && site.sonGestes.map((g) => g[1].cible).join() === "tele,igor" && Math.abs(site.sonGestes[0][1].volume - 30) <= 1);
  // Un défilement commencé sur une glissière (le navigateur reprend le doigt) ne règle rien.
  const avant = site.sonGestes.length;
  await dansToile(page, (r) => { const g = r.querySelector(".pan.son .col:nth-child(2) .glisse"), b = g.getBoundingClientRect(), e = (t, x) => g.dispatchEvent(new PointerEvent(t, { pointerId: 9, clientX: b.x + x, clientY: b.y + 5, bubbles: true })); e("pointerdown", 20); e("pointermove", 300); e("pointercancel", 300); });
  await page.waitForTimeout(300);
  check("son : un geste repris par le défilement ne change rien, la valeur revient", site.sonGestes.length === avant && (await texte(page, ".pan.son .col:nth-child(2) .val")) === "30");
  await toucher(page, (r) => r.querySelector(".pan.son .g3 .muet")); await page.waitForTimeout(400);
  check("son : « Tout couper », puis « Remettre le son »", site.sonGestes.at(-1)[1].muet === true && /Remettre le son/.test(await texte(page, ".pan.son .g3 .muet")));
  await toucher(page, (r) => r.querySelector(".pan.son .g3 .muet")); await page.waitForTimeout(400);
  check("son : remis d'un second toucher", site.sonGestes.at(-1)[1].muet === false);
  await capture(page, "objet-son-page.png");
  { const x = await repos(page); check("son : au repos, rien ne se dessine", x === "[[],0]", x); }
  await toucher(page, (r) => r.querySelector(".pan.son .g3 .casque")); await page.waitForTimeout(700);
  check("son : « Casque » amène aux casques, avec « Connecter »", await dansToile(page, (r) => { const b = r.querySelector(".pan.son .casques .connecter").getBoundingClientRect(); return b.top > 0 && b.bottom < 1760; }));
  check("son : seule la page défile (le tiroir des Récents reste caché)", await dansToile(page, (r) => { let n = r.querySelector(".pan.son").parentElement; while (n) { if (n.scrollTop) return false; n = n.parentElement; } return r.querySelector(".tiroir").getBoundingClientRect().top >= 1900; }));
  await toucher(page, (r) => r.querySelector(".pan.son .g3 .musique")); await page.waitForTimeout(500);
  check("son : « Musique » ouvre la musique", await dansToile(page, (r) => !!r.querySelector(".ecran-b2.musique-b2")));
  await fin(m, "son");
}

// ===== Réveil =====
if (faire("reveil")) {
  const R = { nom: "Matin", actif: true, heure: "07:00", prochain: new Date("2026-12-24T07:00:00").toISOString(), sonne: false, jours: [["lun", 1], ["mar", 1], ["mer", 1], ["jeu", 1], ["ven", 1], ["sam", 0], ["dim", 0]].map(([nom, on]) => ({ j: nom, nom, on: !!on, jeton: J("j-" + nom) })), jeton: { actif: J("actif"), heure: J("heure"), repeter: J("rep"), arreter: J("arr") },
    autres: [{ nom: "Repos", heure: "09:15", actif: false, jeton: J("autre") }], matin: { avance: 10, monte: 2, sonnerie: "Oiseaux" } };
  const accueil = { ...ACCUEIL, moments: [], autres: 0, reveil: R };
  const m = await ouvrir({ accueil, agir: (b) => { if (b.jeton === J("heure")) R.heure = b.valeur; if (b.jeton === J("autre")) R.autres[0].actif = !R.autres[0].actif; if (b.jeton === J("actif")) R.actif = !R.actif; return [200, { ok: true }]; } }), { page, site } = m;
  await toucher(page, (r) => r.querySelector(".accueil .carte.reveil .tete")); await page.waitForTimeout(1300);
  check("réveil : la carte de l'accueil ouvre sa page, avec la même maquette et sans pastille", await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran === "reveil" && !!r.querySelector(".pan.reveil .trou .plan canvas") && r.querySelectorAll(".plan canvas").length === 1 && ![...r.querySelectorAll(".puce")].some((p) => !p.hidden)));
  check("réveil : l'heure en grand et « dans 11 h 28 »", (await texte(page, ".pan.reveil .ob-heure")) === "07:00" && /dans 11 h 2[78]/.test(await texte(page, ".pan.reveil .tete-page")));
  check("réveil : sept jours, cinq allumés", await dansToile(page, (r) => r.querySelectorAll(".pan.reveil .jours button").length === 7 && r.querySelectorAll(".pan.reveil .jours .on").length === 5));
  check("réveil : le matin ne dit que ce que le réveil fait vraiment", /Avant la sonnerie/.test(await texte(page, ".pan.reveil .matin")) && /06:50/.test(await texte(page, ".pan.reveil .matin")) && /Oiseaux/.test(await texte(page, ".pan.reveil .matin")) && !/volet|lampe/i.test(await texte(page, ".pan.reveil .matin")));
  const jour = () => page.evaluate(() => document.querySelector("igor-toile").veille.plan.moteur().etat.jour);
  const j0 = await jour();
  await glisser(page, ".pan.reveil .cur", .4, .6, async () => { check("réveil : l'heure suit le doigt, rien ne part encore", (await texte(page, ".pan.reveil .ob-heure")) === "08:00" && !site.agirs.length); check("réveil : le jour monte dans la pièce", (await jour()) > j0); });
  check("réveil : enregistrée au lâcher, une fois", site.agirs.length === 1 && site.agirs[0][0].jeton === J("heure") && site.agirs[0][0].valeur === "08:00");
  // Une heure hors de 5 h à 10 h : à la minute, plus bas sur la page.
  await toucher(page, (r) => r.querySelector(".pan.reveil .ob-heure")); await page.waitForTimeout(700);
  check("réveil : seule la page défile", await dansToile(page, (r) => r.querySelector(".pan.reveil").scrollTop > 200 && r.querySelector(".tiroir").getBoundingClientRect().top >= 1900));
  for (let i = 0; i < 3; i++) await toucher(page, (r) => r.querySelector(".pan.reveil [aria-label='Heures en plus']"));
  await page.waitForTimeout(1600);
  check("réveil : une autre heure (11:00) par + et −, enregistrée seule", site.agirs.at(-1)[0].valeur === "11:00" && (await texte(page, ".pan.reveil .ob-heure")) === "11:00");
  await toucher(page, (r) => r.querySelector(".pan.reveil .jours button:nth-child(6)")); await page.waitForTimeout(300);
  check("réveil : un jour, par son jeton", site.agirs.at(-1)[0].jeton === J("j-sam"));
  await toucher(page, (r) => r.querySelector(".pan.reveil .autres .m-inter")); await page.waitForTimeout(500);
  check("réveil : l'autre réveil se voit et s'allume", /Repos/.test(await texte(page, ".pan.reveil .autres")) && site.agirs.at(-1)[0].jeton === J("autre"));
  { const x = await repos(page); check("reveil : au repos, rien ne se dessine", x === "[[],0]", x); }
  await fin(m, "reveil");
}

// ===== Minuteur =====
if (faire("minuteur")) {
  const m = await ouvrir(), { page } = m;
  await toucher(page, (r) => [...r.querySelectorAll(".accueil .six button")].find((b) => /Minuteur/.test(b.textContent))); await page.waitForTimeout(500);
  check("minuteur : l'accueil ouvre sa page, sans « Fermer »", await dansToile(page, (r) => { const e = r.querySelector(".onglet-mur"); return !e.hidden && !!e.querySelector(".cadran") && !e.querySelector(".o-tete").offsetHeight; }));
  check("minuteur : douze minutes au départ, rien en cours", (await texte(page, ".cadran .ob-min")) === "12" && await dansToile(page, (r) => r.querySelector(".onglet-mur .en-cours").hidden));
  const c = await boite(page, ".cadran"), pt = (min) => { const a = min / 60 * 2 * Math.PI; return [c.x + c.l / 2 + Math.sin(a) * 300, c.y + c.h / 2 - Math.cos(a) * 300]; };
  await page.mouse.move(...pt(12)); await page.mouse.down(); await page.mouse.move(...pt(20)); await page.mouse.move(...pt(25)); await page.mouse.up();
  check("minuteur : l'aiguille suit le doigt (25)", (await texte(page, ".cadran .ob-min")) === "25");
  await toucher(page, (r) => r.querySelector(".onglet-mur .go")); await page.waitForTimeout(300);
  await toucher(page, (r) => [...r.querySelectorAll(".onglet-mur .pil")].find((b) => /Pâtes/.test(b.textContent)));
  check("minuteur : « Pâtes » règle neuf minutes, sans lancer", (await texte(page, ".cadran .ob-min")) === "9" && await dansToile(page, (r) => r.querySelectorAll(".en-cours .li").length === 1));
  await toucher(page, (r) => r.querySelector(".onglet-mur .go")); await page.waitForTimeout(300);
  check("minuteur : les deux courent, avec leur nom et ce qui reste", await dansToile(page, (r) => { const l = [...r.querySelectorAll(".en-cours .li")].map((x) => x.textContent); return l.length === 2 && /Minuteur.*sur 25 min.*(25:00|24:5)/.test(l[0]) && /Pâtes.*sur 9 min.*(09:00|0?8:5)/.test(l[1]); }));
  await capture(page, "objet-minuteur-page.png");
  await toucher(page, (r) => r.querySelector(".en-cours .li .plus")); await page.waitForTimeout(200);
  check("minuteur : « + 1 min »", /25:5|26:00/.test(await texte(page, ".en-cours .li")));
  await toucher(page, (r) => r.querySelector(".en-cours .li .arret")); await page.waitForTimeout(200);
  check("minuteur : arrêté", await dansToile(page, (r) => r.querySelectorAll(".en-cours .li").length === 1));
  await toucher(page, (r) => r.querySelector(".barre .accueil")); await page.waitForTimeout(400);
  check("minuteur : « Accueil » ramène l'accueil, où il court toujours", await dansToile(page, (r) => r.querySelector(".onglet-mur").hidden && !!r.querySelector(".accueil .minut")));
  { const x = await repos(page); check("minuteur : au repos, rien ne se dessine", x === "[[],0]", x); }
  await fin(m, "minuteur");
}

// ===== Musique =====
if (faire("musique")) {
  LECTEUR = lecteur(); const gestes = [];
  const m = await ouvrir({ routes: musique(gestes) }), { page } = m;
  await onglet(page, "musique"); await vrai(page, (r) => /Un titre/.test((r.querySelector(".musique-b2") || {}).textContent || ""));
  check("musique : le titre, l'artiste, l'album et l'enceinte", (await texte(page, ".musique-b2 .ob-titre")) === "Un titre" && /Une artiste · Un album/.test(await texte(page, ".musique-b2")) && /Salon/.test(await texte(page, ".musique-b2 .tete-page")));
  check("musique : où l'on en est, et la durée", /2:0\d/.test(await texte(page, ".musique-b2 .temps")) && /9:05/.test(await texte(page, ".musique-b2 .temps")));
  check("musique : la suite, avec la durée quand elle est connue", await dansToile(page, (r) => { const l = [...r.querySelectorAll(".musique-b2 .suite-m .li")].map((x) => x.textContent); return l.length === 2 && /Le suivant.*9:46/.test(l[0]) && !/\d:\d/.test(l[1]); }));
  await page.waitForTimeout(500); check("musique : rien n'est commandé à l'ouverture", !gestes.length);
  for (const n of ["Aléatoire", "Précédent", "Pause", "Suivant", "Boucle"]) { await toucher(page, (r, x) => [...r.querySelectorAll(".musique-b2 .rd")].find((b) => b.getAttribute("aria-label").startsWith(x)), n); await page.waitForTimeout(250); }
  check("musique : les cinq commandes", gestes.map((g) => g.commande).join() === "aleatoire,precedent,basculer,suivant,repetition" && gestes.every((g) => g.lecteur === "salon"));
  gestes.length = 0; await glisser(page, ".musique-b2 .avance .cur", .3, .5);
  check("musique : glisser l'avancement place dans le morceau, au lâcher", gestes.length === 1 && gestes[0].commande === "position" && Math.abs(gestes[0].valeur - 272) <= 3);
  check("musique : en pause, le bouton redevient « Lecture »", await dansToile(page, (r) => r.querySelector(".musique-b2 .rd.gd").getAttribute("aria-label") === "Lecture"));
  check("musique : enceintes, recherche et bibliothèque plus bas sur la page", await dansToile(page, (r) => { const t = r.querySelector(".musique-b2").textContent; return /Cuisine/.test(t) && !!r.querySelector(".musique-b2 .saisie textarea") && /Bibliothèque/.test(t) && !!r.querySelector(".musique-b2 .volume-m .cur"); }));
  check("musique : rien ne déborde", !(await deborde(page, ".musique-b2 .ob")));
  await capture(page, "objet-musique-page.png");
  LECTEUR = { lecteur: "salon", nom: "Salon", etat: "arret" };
  await onglet(page, "musique"); await page.waitForTimeout(700);
  check("musique : quand rien ne joue, elle le dit et n'invente ni durée ni titre", /Rien ne joue/.test(await texte(page, ".musique-b2 .ob-titre")) && await dansToile(page, (r) => !r.querySelector(".musique-b2 .avance").offsetHeight));
  { const x = await repos(page); check("musique : au repos, rien ne se dessine", x === "[[],0]", x); }
  await fin(m, "musique");
}

// ===== Météo =====
const H0 = new Date("2026-12-23T19:00:00").getTime();
const METEO = { lieu: { nom: "Maison" }, t: T0.getTime() - 240000, maintenant: { temp: 7.2, ressentie: 4, code: 3, jour: false, humidite: 81, ventKmh: 19, rafalesKmh: 41, pression: 1016, uv: 0, visibiliteM: 24000 },
  pluie15: [0, .2, .8, 1.1, .4, 0, 0, 0].map((mm, i) => ({ t: H0 + 1800000 + i * 900000, mm })),
  heures: Array.from({ length: 20 }, (_, i) => ({ t: H0 + i * 3600000, temp: 7 - i / 4, code: i === 2 ? 61 : 3, jour: false, pluieProba: i === 2 ? 60 : 10 })),
  jours: Array.from({ length: 9 }, (_, i) => ({ date: "2026-12-" + (23 + i), min: i - 2, max: 6 + i, code: [3, 61, 0, 73][i % 4], pluieProba: 50, lever: "08:36", coucher: "16:58" })),
  air: { indice: 3, dominant: "pm10" }, pollens: [{ nom: "bouleau", niveau: 1 }], vigilance: { couleur: "jaune", risques: [{ nom: "vent violent", couleur: "jaune" }], source: "meteofrance" }, sources: ["Open-Meteo"] };
if (faire("meteo")) {
  const m = await ouvrir({ routes: (p) => (p === "/moi/meteo" ? [200, METEO] : undefined) }), { page } = m;
  await onglet(page, "meteo"); await vrai(page, (r) => !!r.querySelector(".meteo-mur .course")); await page.waitForTimeout(1200); // l'entrée de la fenêtre
  check("météo : la température de maintenant et l'heure", (await texte(page, ".meteo-mur .ob-deg")) === "7°" && /19 h/.test(await texte(page, ".meteo-mur .ob-dit")));
  const x = (h) => h / 23;
  await glisser(page, ".meteo-mur .course", x(19), x(21), async () => check("météo : l'heure suit le doigt, avec ses vraies valeurs", /21 h/.test(await texte(page, ".meteo-mur .ob-dit")) && /60 %/.test(await texte(page, ".meteo-mur .ob-dit"))));
  await glisser(page, ".meteo-mur .course", x(21), x(9), async () => check("météo : le matin est celui de demain", /demain 9 h/.test(await texte(page, ".meteo-mur .ob-dit"))));
  // Vingt heures seulement sont données : 15 h à 18 h n'existent pas ; la page reste sur la dernière connue.
  await glisser(page, ".meteo-mur .course", x(9), x(17), async () => check("météo : une heure sans donnée ne s'invente pas", /demain 14 h/.test(await texte(page, ".meteo-mur .ob-dit"))));
  const h3 = await dansToile(page, (r) => [...r.querySelectorAll(".meteo-mur h3")].map((h) => h.textContent).join("|"));
  check("météo : pluie, jours, heures, air, pollens", ["Dans les deux heures", "Les prochains jours", "Prochaines heures", "Qualité de l'air", "Pollens"].every((t) => h3.includes(t)));
  check("météo : la pluie dit quand elle arrive", /pluie dans \d+ min/i.test(await texte(page, ".meteo-mur .pluie-h")));
  check("météo : la vigilance passe devant la pluie", await dansToile(page, (r) => { const v = r.querySelector(".meteo-mur .m-vig").getBoundingClientRect(), p = r.querySelector(".meteo-mur .pluie-h").getBoundingClientRect(); return v.top < p.top; }));
  check("météo : rien ne déborde", !(await deborde(page, ".onglet-mur .ob")));
  { const x = await repos(page); check("meteo : au repos, rien ne se dessine", x === "[[],0]", x); }
  await fin(m, "meteo");
}

// ===== Bourse =====
if (faire("bourse")) {
  const V = [["Société A", 180, .8], ["Fonds B", 95, -.4], ["Indice C", 7512, 1.2]], series = [], envois = [];
  const cours = (nom) => V.find((v) => v[0] === nom || (nom === "FR0000000010" && v[0] === "Fonds non coté D"));
  const ligne = (nom, parts, prixUnitaire) => { const c = cours(nom)[1], v = parts * c, i = parts * prixUnitaire; return { valeur: nom, parts, prixUnitaire, investi: i, valeurActuelle: v, plusValue: v - i, plusValuePct: (v - i) / i * 100, jourPct: cours(nom)[2], devise: "EUR" }; };
  let portefeuille = [200, { ok: true, portefeuille: { lignes: [ligne("Société A", 8, 160), ligne("Fonds B", 10, 100)], total: { investi: 2280, valeur: 2390, plusValue: 110, plusValuePct: 4.82, jourPct: .32 }, manquantes: 0, devise: "EUR" } }];
  const FIN = new Date("2026-12-23T17:35:00").getTime();
  const routes = (p, m, corps, url) => {
    if (p === "/moi/bourse/portefeuille") { if (m !== "GET") envois.push([m, p]); return portefeuille; }
    if (p === "/toile/bourse") return [200, { valeurs: V.map(([nom, c, v]) => ({ nom, symbole: nom === "Fonds non coté D" ? "FR0000000010" : nom, cours: c, devise: "EUR", variation_pct: v, ouvert: false, mini: [c * .98, c * .99, c], ...(nom === "Fonds non coté D" ? { valeur_du: "2026-06-30" } : {}) })), favoris: V.map((v) => v[0]), plus_suivis: ["Indice C"], graphique: "courbe", note: "Cours indicatifs de Yahoo Finance." }];
    if (p === "/toile/bourse/serie") { const nom = url.searchParams.get("nom"), per = url.searchParams.get("periode"), c = cours(nom)[1]; series.push(nom + ":" + per); return [200, { nom: cours(nom)[0], ...(cours(nom)[0] === "Fonds non coté D" ? { valeur_du: "2026-06-30" } : {}), devise: "EUR", cours: c, variation_pct: cours(nom)[2], ouvert: false, periode: per, points: Array.from({ length: 31 }, (_, i) => { const x = c * (.9 + i / 300); return { t: FIN - (30 - i) * 86400000, o: x, h: x + 1, l: x - 1, c: x }; }) }]; }
  };
  const m = await ouvrir({ routes }), { page } = m;
  await onglet(page, "bourse"); await vrai(page, (r) => /2\s390/.test((r.querySelector(".bourse-mur .ob-val") || {}).textContent || ""));
  check("bourse : mon portefeuille et sa valeur", /Mon portefeuille/.test(await texte(page, ".bourse-mur")) && /2\s390 €/.test(await texte(page, ".bourse-mur .ob-val")));
  check("bourse : marché fermé, avec l'heure du dernier cours", /Marché fermé · 17:35/.test(await texte(page, ".bourse-mur .tete-page")));
  check("bourse : les parts et le prix de revient de chaque ligne", /8 parts · revient à 160,00 €/.test(await texte(page, ".bourse-mur .b-liste")) && /10 parts/.test(await texte(page, ".bourse-mur .b-liste")));
  check("bourse : l'investi et la plus-value de l'ensemble", /investi 2\s280 €/.test(await texte(page, ".bourse-mur .b-carte")) && /\+\s?110/.test(await texte(page, ".bourse-mur .b-carte")));
  check("bourse : une valeur seulement suivie n'a pas de parts", await dansToile(page, (r) => { const l = [...r.querySelectorAll(".bourse-mur .b-ligne")].find((x) => /Indice C/.test(x.textContent)); return !!l && !/part/.test(l.textContent); }));
  await vrai(page, (r) => !!r.querySelector(".bourse-mur .courbe path"));
  // La pastille du choix glisse d'une période à l'autre (la rangée est refaite à chaque dessin).
  await page.evaluate(() => { window.__pas = 0; const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { if (this.localName === "m-calque" && Array.isArray(k) && /translate/.test(k[0].transform || "")) window.__pas++; return a.call(this, k, o); }; });
  await toucher(page, (r) => [...r.querySelectorAll(".bourse-mur .seg button")].find((b) => b.textContent === "Jour")); await page.waitForTimeout(600);
  check("bourse : le choix de la période glisse, une seule fois", (await page.evaluate(() => window.__pas)) === 1, await page.evaluate(() => window.__pas));
  check("bourse : la variation du jour est celle du site", /0,3 % aujourd'hui/.test(await texte(page, ".bourse-mur .ob-var")));
  await toucher(page, (r) => [...r.querySelectorAll(".bourse-mur .seg button")].find((b) => b.textContent === "Mois")); await page.waitForTimeout(600);
  check("bourse : sept périodes ; le mois lit la série de chaque ligne", await dansToile(page, (r) => r.querySelectorAll(".bourse-mur .seg button").length === 7) && series.includes("Société A:mois") && series.includes("Fonds B:mois"));
  check("bourse : la variation du mois, calculée sur la courbe", /11,1 % sur un mois/.test(await texte(page, ".bourse-mur .ob-var")));
  await glisser(page, ".bourse-mur .courbe", .9, .5, async () => check("bourse : le doigt lit le passé", /il y a 15 jours/.test(await texte(page, ".bourse-mur .ob-var")) && !/2\s390/.test(await texte(page, ".bourse-mur .ob-val"))));
  check("bourse : au lâcher, retour à aujourd'hui", /2\s390/.test(await texte(page, ".bourse-mur .ob-val")));
  await capture(page, "objet-bourse-page.png");
  await toucher(page, (r) => r.querySelector(".bourse-mur .b-ligne")); await page.waitForTimeout(600);
  check("bourse : une ligne touchée prend le centre, avec son détail", /Société A/.test(await texte(page, ".bourse-mur .ob-nom")) && /180,00 €/.test(await texte(page, ".bourse-mur .ob-val")) && /Plus-value/.test(await texte(page, ".bourse-mur .b-detail")));
  await toucher(page, (r) => r.querySelector(".bourse-mur .b-genre")); await page.waitForTimeout(400);
  check("bourse : les bougies, et ce que vaut l'une d'elles", await dansToile(page, (r) => r.querySelectorAll(".bourse-mur .courbe rect").length > 5) && /une bougie = 1 jour/.test(await texte(page, ".bourse-mur")));
  await toucher(page, (r) => r.querySelector(".bourse-mur .b-ligne.choisi")); await page.waitForTimeout(600);
  check("bourse : touchée encore, elle rend le portefeuille", /Mon portefeuille/.test(await texte(page, ".bourse-mur .ob-nom")));
  await toucher(page, (r) => r.querySelector(".bourse-mur .b-suivre")); await page.waitForTimeout(400);
  check("bourse : « Suivre » ouvre la liste des valeurs suivies", await dansToile(page, (r) => r.querySelectorAll(".b-mes .b-fav").length === 3));
  check("bourse : le mur n'écrit jamais le portefeuille", !envois.length);
  // Un fonds non coté, gardé par son code : une seule ligne, avec ses parts et le jour de sa valeur, sans parler de marché.
  V.push(["Fonds non coté D", 120.5, 0]);
  portefeuille[1].portefeuille.lignes.push({ ...ligne("Fonds non coté D", 5, 100), valeur: "FR0000000010" });
  await onglet(page, "bourse"); await page.waitForTimeout(900);
  check("bourse : un fonds gardé par son code n'a qu'une ligne, à son nom, avec ses parts", await dansToile(page, (r) => { const l = [...r.querySelectorAll(".bourse-mur .b-ligne")].filter((x) => /Fonds non coté D|FR0000000010/.test(x.textContent)); return l.length === 1 && /Fonds non coté D/.test(l[0].textContent) && /5 parts/.test(l[0].textContent); }));
  await toucher(page, (r) => [...r.querySelectorAll(".bourse-mur .b-ligne")].find((x) => /Fonds non coté D/.test(x.textContent))); await page.waitForTimeout(600);
  check("bourse : le fonds dit le jour de sa valeur", /Valeur du 30 juin 2026/.test(await texte(page, ".bourse-mur .tete-page")) && !/Marché/.test(await texte(page, ".bourse-mur .tete-page")) && /Plus-value/.test(await texte(page, ".bourse-mur .b-detail")) && await dansToile(page, (r) => /Fonds non coté D/.test((r.querySelector(".bourse-mur .b-ligne.choisi") || {}).textContent || "")));
  await capture(page, "objet-bourse-fonds.png");
  // Sans portefeuille (refusé, ou vide) : la page montre la première valeur suivie, sans rien inventer.
  portefeuille = [403, { error: "réservé" }];
  await onglet(page, "bourse"); await page.waitForTimeout(900);
  check("bourse : sans portefeuille, la première valeur suivie", (await texte(page, ".bourse-mur .ob-nom")) === "Société A" && !/portefeuille|part/i.test(await texte(page, ".bourse-mur")));
  { const x = await repos(page); check("bourse : au repos, rien ne se dessine", x === "[[],0]", x); }
  await fin(m, "bourse");
}
await browser.close();
process.exit(bilan() ? 1 : 0);
