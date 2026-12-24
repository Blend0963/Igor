// Essai de la maison au centre du mur (croquis 193) : la maquette, ses pastilles, la fiche d'une lampe, « Placer », la nuit,
// la réponse d'Igor, et tout ce qui peut manquer (pas de plan, WebGL refusé ou perdu). Plan et appareils inventés.
//   node cards/test/toile-maquette.mjs     (captures maquette-*.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, PLAN_ESSAI, ARGS_CARTE, ACCUEIL } from "./toile-banc.mjs";
const { chromium } = playwright();
const browser = await chromium.launch({ args: ARGS_CARTE });
const T0 = new Date("2026-12-23T19:32:10"), J = (n) => n.padEnd(22, "x");
// Sept lampes (plus que les quatre du croquis), un volet, une enceinte, une télé ; une lampe et un thermostat à placer.
const liste = [...Array.from({ length: 7 }, (_, i) => ["light.l" + i, "Lampe " + i, 200 + (i % 3) * 230, 220 + i * 145, 165, i % 2 ? "off" : "on"]), ["cover.v", "Volet", 500, 123, 130, "closed"], ["media_player.e", "Enceinte", 800, 400, 90, "playing"], ["media_player.t", "Télé", 200, 480, 90, "off"], ["light.neuve", "Lampe à poser"], ["climate.c", "Thermostat"]];
const plan = () => ({ ...PLAN_ESSAI, emplacements: Object.fromEntries(liste.filter((x) => x[2]).map(([e, , x, y, z]) => [e, { x, y, z }])) });
const appareils = () => liste.map(([entite, nom, , , , etat = "off"]) => ({ entite, nom, domaine: entite.split(".")[0], etat, ...(etat === "on" ? { niveau: 80, couleur: "#ffb05c" } : {}), jetons: { basculer: J("b-" + entite.replace(".", "-")) } }));
const OPTIONS = { entite: "light.l0", titre: "Lampe 0", groupes: [{ genre: "curseur", libelle: "Intensité", min: 1, max: 100, valeur: 80, jeton: J("int") }, { genre: "couleurs", libelle: "Couleur", couleurs: [], jeton: J("coul") }] };
const ouvrir = async (o = {}) => { const m = await ouvrirMur(browser, { horloge: T0, planMaison: plan(), appareilsPlan: appareils(), options: OPTIONS, agir: () => [200, { ok: true }], accueil: { ...ACCUEIL, moments: [], autres: 0 }, states: {}, ...o }); await m.page.clock.resume(); await m.page.waitForTimeout(3000); return m; };
const puce = (page, e) => dansToile(page, (r, q) => { const n = r.querySelector('.puce[data-entite="' + q + '"]'); if (!n || n.hidden) return null; const b = n.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, on: n.classList.contains("on") }; }, e);
const images = (page) => page.evaluate(() => document.querySelector("igor-toile").veille.plan.moteur().images());
// La maquette a fini de bouger et de calculer ses lumières (lent ici : le dessin 3D du banc est fait par le processeur).
const calme = async (page) => { let a = -1, n = 0; for (let i = 0; i < 60 && n < 3; i++) { const b = await images(page); n = a === b ? n + 1 : 0; a = b; await page.waitForTimeout(400); } };
// Un geste au doigt, de a vers b.
const glisser = async (page, a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.waitForTimeout(150); for (let i = 1; i <= 8; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await page.waitForTimeout(60); } await page.waitForTimeout(400); await page.mouse.up(); await page.waitForTimeout(500); await calme(page); };

// ----- l'accueil : la maquette, plus de quatre lampes, rien ne se dessine quand rien ne bouge -----
{
  const { page, site, context } = await ouvrir();
  check("la maquette est dessinée, sans message", await dansToile(page, (r) => !!r.querySelector(".accueil .trou .plan canvas") && r.querySelector(".plan-vide").hidden));
  check("sept lampes ont leur pastille, quatre sont allumées", await dansToile(page, (r) => [...r.querySelectorAll('.puce[data-entite^="light."]')].length === 7 && r.querySelectorAll('.puce[data-entite^="light."].on').length === 4));
  check("sur l'accueil : l'enceinte n'est jamais signalée, la télé est cachée", (await puce(page, "media_player.e")).on === false && (await puce(page, "media_player.t")) === null);
  await calme(page);
  const a = await images(page); await page.waitForTimeout(6500);
  check("au repos, six secondes sans une seule image dessinée", (await images(page)) === a);
  // Un toucher : le jeton de l'appareil ; l'état ne change qu'une fois la maison d'accord.
  site.appareilsPlan = appareils().map((x) => (x.entite === "light.l1" ? { ...x, etat: "on", niveau: 50 } : x));
  await toucher(page, (r) => r.querySelector('.puce[data-entite="light.l1"]')); await page.waitForTimeout(500);
  check("toucher une lampe : son jeton « basculer »", site.agirs.length === 1 && site.agirs[0][0].jeton === J("b-light-l1"));
  check("elle s'allume sur la maquette", (await puce(page, "light.l1")).on);
  check("la maquette se redessine quand une lampe change", (await images(page)) > a);
  // Tourner : le doigt sur le vide de la maquette ; ce n'est pas un changement de page.
  await glisser(page, { x: 940, y: 1100 }, { x: 540, y: 1100 });
  check("tourner la maquette ne change pas de page", await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran === "accueil"));
  await capture(page, "maquette-accueil.png");
  // La fiche d'une lampe, à l'appui long : l'intensité et la couleur, par leurs jetons.
  site.agirs.length = 0;
  const l = await puce(page, "light.l0"); await page.mouse.move(l.x, l.y); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up(); await page.waitForTimeout(800);
  check("l'appui long ouvre la fiche, sans éteindre la lampe", site.agirs.length === 0 && await dansToile(page, (r) => r.querySelector(".fiche-lampe.ouverte .nom").textContent === "Lampe 0" && r.querySelector(".fiche-lampe .val").textContent === "80 %"));
  const g = await dansToile(page, (r) => { const b = r.querySelector(".fiche-lampe .regle").getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, l: b.width }; });
  await page.mouse.click(g.x + g.l * .4, g.y); await page.waitForTimeout(500);
  check("la réglette envoie l'intensité", site.agirs.at(-1)[0].jeton === J("int") && site.agirs.at(-1)[0].valeur === 40);
  await toucher(page, (r) => r.querySelectorAll(".fiche-lampe .teinte")[4]); await page.waitForTimeout(400);
  check("une teinte envoie la couleur", site.agirs.at(-1)[0].jeton === J("coul") && JSON.stringify(site.agirs.at(-1)[0].valeur) === "[98,140,250]");
  await capture(page, "maquette-fiche.png");
  await page.mouse.click(300, 330); await page.waitForTimeout(500);
  check("toucher ailleurs ferme la fiche", await dansToile(page, (r) => !r.querySelector(".fiche-lampe.ouverte")));
  // Le contexte 3D perdu : dit, puis rendu ; les pastilles se cachent pendant ce temps.
  await dansToile(page, (r) => { const c = r.querySelector(".plan canvas"); window.perte = (c.getContext("webgl") || c.getContext("webgl2")).getExtension("WEBGL_lose_context"); window.perte.loseContext(); });
  await page.waitForTimeout(500);
  check("dessin 3D perdu : la page le dit et reste utilisable", await dansToile(page, (r) => !r.querySelector(".plan-vide").hidden && /ne se dessine pas/.test(r.querySelector(".plan-vide").textContent) && !!r.querySelector(".accueil .six button").offsetParent));
  await page.evaluate(() => window.perte.restoreContext()); await page.waitForTimeout(1200);
  check("dessin 3D revenu : la maquette aussi", await dansToile(page, (r) => r.querySelector(".plan-vide").hidden) && !!(await puce(page, "light.l0")));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ----- la commande refusée : dite, et rien ne change -----
{
  const { page, site, context } = await ouvrir({ agir: () => [502, { error: "non" }] });
  await toucher(page, (r) => r.querySelector('.puce[data-entite="light.l1"]')); await page.waitForTimeout(500);
  check("refus : la lampe reste éteinte, l'erreur est dite", !(await puce(page, "light.l1")).on && await dansToile(page, (r) => !!r.querySelector(".plan-mot .err").offsetParent));
  await context.close();
}

// ----- la Maison et « Placer » -----
{
  const { page, site, context } = await ouvrir();
  await toucher(page, (r) => r.querySelector(".barre .maison")); await page.waitForTimeout(1500);
  check("la même maquette passe sur la Maison", await dansToile(page, (r) => !!r.querySelector(".pan.maison .trou .plan") && r.querySelectorAll(".plan").length === 1));
  check("une tuile par appareil posé, avec son état", await dansToile(page, (r) => r.querySelectorAll(".pan.maison .g3 .tuile").length === 10 && r.querySelector('.g3 [data-entite="light.l0"] i').textContent === "80 %" && r.querySelector('.g3 [data-entite="cover.v"] i').textContent === "fermé"));
  check("sur la Maison, l'enceinte et la télé se montrent", (await puce(page, "media_player.e")).on && !!(await puce(page, "media_player.t")));
  check("la Maison pièce par pièce est toujours là, dessous", await dansToile(page, (r) => !!r.querySelector(".pan.maison .liste").offsetParent));
  await toucher(page, (r) => r.querySelector(".g3 [data-entite='cover.v']")); await page.waitForTimeout(400);
  check("toucher une tuile agit", site.agirs.at(-1)[0].jeton === J("b-cover-v"));
  await capture(page, "maquette-maison.png");
  site.agirs.length = 0;
  await toucher(page, (r) => r.querySelector(".placer-b")); await calme(page);
  check("« Placer » : deux appareils et la voix d'Igor attendent au bac", await dansToile(page, (r) => [...r.querySelectorAll(".bac")].map((b) => b.textContent).join() === "Lampe à poser,Thermostat,Voix d'Igor"));
  // Une pastille glissée, puis « Annuler » : rien n'est envoyé, tout revient.
  const p0 = await puce(page, "light.l2");
  await glisser(page, p0, { x: p0.x - 90, y: p0.y + 60 });
  const p1 = await puce(page, "light.l2");
  check("la pastille suit le doigt, sans commander la lampe", Math.abs(p1.x - p0.x + 90) < 12 && Math.abs(p1.y - p0.y - 60) < 12 && site.agirs.length === 0);
  await capture(page, "maquette-placer.png");
  await toucher(page, (r) => r.querySelector(".placer .annule")); await page.waitForTimeout(1200);
  check("« Annuler » ramène à la Maison, rien n'est enregistré", site.planEcrits.length === 0 && await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran === "maison"));
  await toucher(page, (r) => r.querySelector(".placer-b")); await calme(page);
  const p2 = await puce(page, "light.l2");
  check("après « Annuler », la lampe est à sa place d'avant", Math.abs(p2.x - p0.x) < 2 && Math.abs(p2.y - p0.y) < 2);
  // Du bac vers le plan.
  const b0 = await dansToile(page, (r) => { const b = r.querySelector(".bac").getBoundingClientRect(); return { x: b.x + 40, y: b.y + 40 }; });
  await glisser(page, b0, { x: 520, y: 800 });
  check("du bac au plan : la lampe est posée, ses hauteurs proposées", !!(await puce(page, "light.neuve")) && await dansToile(page, (r) => [...r.querySelectorAll(".p-choix .seg-p button")].map((b) => b.textContent).join() === "Au plafond,Posée,Au sol"));
  // Loin dehors : elle retourne au bac.
  const h = await puce(page, "light.l6"); await glisser(page, h, { x: 1040, y: 1230 });
  check("lâchée hors du plan, une lampe retourne au bac", (await puce(page, "light.l6")) === null && await dansToile(page, (r) => [...r.querySelectorAll(".bac")].some((b) => b.dataset.entite === "light.l6")));
  // La voix d'Igor (croquis 193) : une pastille du mur, avec l'œil, posée comme un appareil.
  const v0 = await dansToile(page, (r) => { const n = r.querySelector(".bac[data-entite='igor.voix']"); n.parentNode.scrollLeft = 9999; const b = n.getBoundingClientRect(); return { x: b.x + 40, y: b.y + 40 }; });
  await glisser(page, v0, { x: 700, y: 700 }); await capture(page, "maquette-voix.png");
  check("la voix d'Igor se pose sur le plan, rouge, avec l'œil", !!(await puce(page, "igor.voix")) && await dansToile(page, (r) => { const n = r.querySelector(".puce[data-entite='igor.voix']"); return n.classList.contains("on") && n.style.getPropertyValue("--c") === "229,50,59" && !!n.querySelector(".oeil"); }));
  // Les meubles : le canapé se glisse et se tourne, l'évier (fixe) non.
  await toucher(page, (r) => r.querySelectorAll(".placer > .seg-p button")[1]); await page.waitForTimeout(300);
  const ecran = (x, y) => page.evaluate(([x, y]) => { const m = document.querySelector("igor-toile").veille.plan.moteur(), b = m.el.getBoundingClientRect(); let v = null, d = 1e9; for (let i = 0; i <= 100; i++) for (let j = 0; j <= 100; j++) { const c = [b.x + b.width * i / 100, b.y + b.height * j / 100], s = m.sol(c[0], c[1], 0); if (!s) continue; const e = Math.hypot(s[0] - x, s[1] - y); if (e < d) { d = e; v = { x: c[0], y: c[1] }; } } return v; }, [x, y]);
  const evier = await ecran(225, 790); await glisser(page, evier, { x: evier.x + 80, y: evier.y });
  check("un meuble fixe ne se prend pas", await dansToile(page, (r) => !r.querySelector(".p-choix .nom")));
  const canape = await ecran(440, 470); await glisser(page, canape, { x: canape.x + 60, y: canape.y });
  check("le canapé se prend et dit son nom", await dansToile(page, (r) => r.querySelector(".p-choix .nom").textContent === "Canapé"));
  await toucher(page, (r) => r.querySelector(".placer .tourne")); await page.waitForTimeout(400);
  await toucher(page, (r) => r.querySelector(".placer .fini")); await page.waitForTimeout(1200);
  const [e, entete] = site.planEcrits[0] || [{}, ""];
  check("« Terminé » enregistre une fois, avec l'en-tête du site et la révision", site.planEcrits.length === 1 && entete === "1" && e.rev === "rev1");
  check("ce qui part : la lampe neuve posée, l'autre retirée, le canapé déplacé, l'évier inchangé", !!e.emplacements && !!e.emplacements["light.neuve"] && !!e.emplacements["igor.voix"] && !e.emplacements["light.l6"] && e.meubles[0][0][0] !== 330 && JSON.stringify(e.meubles[2][0]) === "[150,744,300,830]");
  check("puis retour à la Maison", await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran === "maison"));
  check("la voix d'Igor ne se montre pas sur la Maison (ni tuile, ni pastille)", (await puce(page, "igor.voix")) === null && await dansToile(page, (r) => !r.querySelector(".g3 [data-entite='igor.voix']")));
  // Un enregistrement refusé se dit, et l'on reste dans « Placer ».
  site.planStatut = 403;
  await toucher(page, (r) => r.querySelector(".placer-b")); await page.waitForTimeout(1200);
  await toucher(page, (r) => r.querySelector(".placer .fini")); await page.waitForTimeout(500);
  check("refusé : « Réservé au propriétaire d'Igor. »", await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran === "placer" && r.querySelector(".placer .p-etat").textContent === "Réservé au propriétaire d'Igor."));
  // Quitter par la barre annule aussi.
  await toucher(page, (r) => r.querySelector(".barre .accueil")); await page.waitForTimeout(900);
  check("quitter par la barre : les pastilles commandent de nouveau", await page.evaluate(() => document.querySelector("igor-toile").veille.plan.places()["light.l2"] !== undefined) && await dansToile(page, (r) => !!r.querySelector(".accueil .trou .plan")));
  check("aucune erreur de la page (Placer)", !site.erreurs);
  await context.close();
}

// ----- le mode invité, ou sans la clé : le plan se regarde, « Placer » n'est pas proposé -----
{
  const { page, context } = await ouvrir({ planModifiable: false });
  await toucher(page, (r) => r.querySelector(".barre .maison")); await page.waitForTimeout(1000);
  check("plan non modifiable : pas de bouton « Placer »", await dansToile(page, (r) => !r.querySelector(".placer-b").offsetParent));
  await context.close();
}

// ----- pas de plan, WebGL refusé -----
{
  const { page, site, context } = await ouvrir({ planMaison: null });
  check("sans plan : l'accueil le dit, le reste est là", await dansToile(page, (r) => /Pas encore de plan/.test(r.querySelector(".plan-vide").textContent) && !!r.querySelector(".accueil .six button").offsetParent && r.querySelectorAll(".puce").length === 0));
  await capture(page, "maquette-sans-plan.png");
  await toucher(page, (r) => r.querySelector(".barre .maison")); await page.waitForTimeout(900);
  check("sans plan : la Maison d'avant, telle quelle", await dansToile(page, (r) => !r.querySelector(".maison .premier").offsetParent && r.querySelector(".m-tete h2").textContent === "Maison"));
  check("aucune erreur de la page (sans plan)", !site.erreurs);
  await context.close();
}
{
  const { page, site, context } = await ouvrir({ init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (n) { return /webgl/.test(n) ? null : g.apply(this, arguments); }; } });
  check("WebGL refusé : dit, avec « Réessayer », l'accueil reste utilisable", await dansToile(page, (r) => /ne se dessine pas/.test(r.querySelector(".plan-vide").textContent) && !!r.querySelector(".plan-vide .pil") && !!r.querySelector(".accueil .six button").offsetParent));
  check("aucune erreur de la page (WebGL refusé)", !site.erreurs);
  await context.close();
}

// ----- la nuit : la maison éteinte garde l'heure et la maquette ; un toucher réveille sans rien commander -----
{
  const { page, site, context } = await ouvrir({ accueil: { ...ACCUEIL, moments: [], autres: 0, noir: true } });
  await page.waitForTimeout(1500);
  check("maison éteinte : l'heure et la maquette en veilleuse", await dansToile(page, (r) => { const n = r.querySelector(".noir-maison"); return !n.hidden && n.classList.contains("veilleuse") && !!n.querySelector(".trou .plan") && /^\d\d:\d\d$/.test(n.querySelector(".h").textContent); }));
  await capture(page, "maquette-nuit.png");
  const l = await puce(page, "light.l0"); await page.mouse.click(l ? l.x : 500, l ? l.y : 1000); await page.waitForTimeout(900);
  check("le premier toucher réveille le mur sans toucher la lampe dessous", site.agirs.length === 0 && await dansToile(page, (r) => r.querySelector(".noir-maison").hidden && !!r.querySelector(".accueil .trou .plan")));
  await toucher(page, (r) => r.querySelector(".barre .veille")); await page.waitForTimeout(700);
  check("⏻ : l'écran au noir complet, sans heure", await dansToile(page, (r) => { const n = r.querySelector(".noir-maison"); return !n.hidden && getComputedStyle(n).backgroundColor === "rgb(0, 0, 0)" && !n.querySelector(".h").offsetParent; }));
  check("aucune erreur de la page (nuit)", !site.erreurs);
  await context.close();
}

// ----- la réponse d'Igor : ce qui a VRAIMENT changé -----
{
  const { page, site, context } = await ouvrir({ plan: { v: 1, phrase: "C'est fait.", pieces: [], suite: [{ genre: "action", libelle: "Annuler", jeton: J("ann") }], niveau: 2, raison: "" } });
  await page.evaluate(() => document.querySelector("igor-toile").envoyerQuestion("Éteins la lampe 0"));
  site.appareilsPlan = appareils().map((x) => (x.entite === "light.l0" ? { ...x, etat: "off", niveau: undefined } : x));
  await page.waitForTimeout(3000);
  check("la réponse sans pièce vient autour de la maquette", await dansToile(page, (r) => r.querySelector(".vue").classList.contains("avec-plan") && !!r.querySelector(".vue > .trou .plan") && r.querySelector(".vue > .phrase").textContent.trim() === "C'est fait."));
  check("« Ce qui a changé » : l'état d'avant et celui d'après, rien d'autre", await dansToile(page, (r) => [...r.querySelectorAll(".change .li")].map((l) => l.textContent).join("|") === "Lampe 080 % avantéteinte"));
  await capture(page, "maquette-reponse.png");
  await toucher(page, (r) => r.querySelector(".fermer-conv")); await page.waitForTimeout(1000);
  check("fermer : la maquette retourne à l'accueil", await dansToile(page, (r) => !!r.querySelector(".accueil .trou .plan") && !r.querySelector(".vue.avec-plan")));
  await page.evaluate(() => document.querySelector("igor-toile").envoyerQuestion("Quelle heure est-il ?")); await page.waitForTimeout(3000);
  await page.waitForTimeout(100);
  check("rien n'a changé : pas de carte vide", await dansToile(page, (r) => !r.querySelector(".change").offsetParent));
  check("aucune erreur de la page (réponse)", !site.erreurs);
  await context.close();
}
// Deux lampes changent (l'une baisse, l'autre s'éteint) : les deux se disent, et le restent après les lectures suivantes des états.
{
  const st = (e, on, n) => ({ entity_id: e, state: on ? "on" : "off", attributes: on ? { brightness: Math.round(n * 2.55) } : {} });
  const { page, site, context } = await ouvrir({ states: { a: st("light.l0", 1, 80), b: st("light.l2", 1, 80) }, plan: { v: 1, phrase: "C'est fait.", pieces: [], suite: [], niveau: 2, raison: "" } });
  await page.evaluate(() => document.querySelector("igor-toile").envoyerQuestion("Ambiance de lecture"));
  site.appareilsPlan = appareils().map((x) => (x.entite === "light.l0" ? { ...x, niveau: 40 } : x.entite === "light.l2" ? { ...x, etat: "off", niveau: undefined } : x));
  site.states = { a: st("light.l0", 1, 40), b: st("light.l2", 0) };
  const dites = () => dansToile(page, (r) => [...r.querySelectorAll(".change .li")].map((l) => l.textContent).join("|"));
  await page.waitForTimeout(3000); const d1 = await dites(); await page.waitForTimeout(6000);
  check("« Ce qui a changé » : l'intensité baissée ET la lampe éteinte", d1 === "Lampe 080 % avant40 %|Lampe 280 % avantéteinte" && (await dites()) === d1);
  await context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
