// Essai : les bâtiments de l'Explorer du mur sont prêts AVANT qu'on y arrive, et la mémoire reste bornée.
// Une ville sans fin et très serrée (explorer-tuiles.mjs), le processeur ralenti 4 et 6 fois par Chromium. Ici la carte
// graphique est imitée par le processeur : chaque image coûte une demi-seconde, ce qui ne dit RIEN du vrai mur. Pendant les
// mesures, les ordres de dessin sont donc avalés (`__muet`) : reste le travail de la page sur le fil principal (préparer,
// envoyer, déplacer), qui est ce qui fait saccader un glissement quand il dure. L'envoi à la vraie carte graphique n'est pas mesuré.
//   node cards/test/toile-explorer-fluide.mjs            node … --fichier=/chemin/igor-wall.js   mesure une autre version, sans juger
import fs from "node:fs";
import { playwright, check, bilan, ouvrirMur, accueil, MOTEUR_CARTE, ARGS_CARTE } from "./toile-banc.mjs";
import { DISPO, dense, servir } from "./explorer-tuiles.mjs";
if (!MOTEUR_CARTE || !DISPO) { console.log("mapbox-gl absent (npm install dans cards/) : essai non lancé."); process.exit(2); }
const autre = (process.argv.find((a) => a.startsWith("--fichier=")) || "").slice(10);
const browser = await playwright().chromium.launch({ args: ARGS_CARTE });
const tuile = dense();
const E = (page, f, a) => page.evaluate(([f, a]) => { const x = document.querySelector("igor-toile").shadowRoot.querySelector(".carte-mur").exb; return new Function("x", "a", "return (" + f + ")(x, a)")(x, a); }, [f.toString(), a]);
const pret = async (page, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { await page.waitForTimeout(300); if (await E(page, (x) => !!x && !!x.map && x.map.loaded() && !x.map.isMoving() && !x.camera().suit() && !!x.bloc() && x.bloc().etat().tuiles > 0 && !x.bloc().etat().attente)) return true; } return false; };
const MUET = () => { for (const k of ["drawArrays", "drawElements", "drawElementsInstanced", "drawArraysInstanced"]) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function () { if (!window.__muet) return f.apply(this, arguments); }; } };
async function ouvrir(opts = {}) {
  const o = await ouvrirMur(browser, { carte: true, geo: () => null, init: MUET, ...opts });
  if (autre) await o.page.route(/mur\/cartes\.js/, (r) => r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(autre, "utf8") }));
  const reseau = await servir(o.page, tuile);
  if (autre) await o.page.reload();
  await accueil(o.page); await o.page.evaluate(() => document.querySelector("igor-toile").veille.aller("explorer"));
  return { ...o, reseau };
}
// Glisse de `dx` pixels par seconde pendant `ms`, à vitesse constante, et mesure les images et les longues tâches.
const glisser = (page, dx, ms) => E(page, (x, a) => new Promise((fin) => {
  const l = [], t = []; let d = performance.now(), sol = 0, n = 0;
  const o = new PerformanceObserver((e) => e.getEntries().forEach((k) => t.push(k.duration))); o.observe({ entryTypes: ["longtask"] });
  const im = () =>  { const m = performance.now(); l.push(m - d); d = m; n++; const s = x.bloc().etat(); if (s.pretes === false || (s.pretes === undefined && s.attente)) sol++; };
  x.map.on("render", im);
  x.map.once("moveend", () => setTimeout(() => { x.map.off("render", im); o.disconnect(); l.shift(); l.sort((p, q) => p - q); fin({ images: n, mediane: Math.round(l[l.length >> 1]), longue: Math.round(l[l.length - 1]), tache: Math.round(Math.max(0, ...t)), taches: t.length, bloque: Math.round(t.reduce((p, q) => p + q - 50, 0)), sol, etat: x.bloc().etat() }); }, 200));
  x.map.panBy([a.dx * a.ms / 1000, 0], { duration: a.ms, easing: (k) => k, essential: true });
}), { dx, ms });
const lire = (m) => `${m.images} images, médiane ${m.mediane} ms, la plus longue ${m.longue} ms ; tâche la plus longue ${m.tache} ms, ${m.taches} de plus de 50 ms (${m.bloque} ms de trop) ; images avec un carreau manquant : ${m.sol}`;

{
  const { page, site, reseau, context } = await ouvrir();
  const ok = await pret(page), cdp = await context.newCDPSession(page);
  let e = await E(page, (x) => x.bloc().etat());
  console.log("         au départ : " + JSON.stringify(e) + ", " + reseau.tuiles + " tuiles demandées");
  if (!autre) check("la couronne est prête autour du bloc, par l'ouvrier", ok && e.ouvrier && e.pretes && e.avance > 0);
  await page.evaluate(() => { window.__muet = true; });
  for (const f of [1, 4, 6]) {
    await E(page, (x) => { x.map.jumpTo({ center: [4.84, 45.76] }); }); await pret(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: f });
    const f0 = (await E(page, (x) => x.bloc().etat())).refaits;
    const m = await glisser(page, 330, 1500), r = await glisser(page, -330, 1500);
    console.log(`         processeur /${f}, 500 px aller : ${lire(m)}`); console.log(`         processeur /${f}, 500 px retour : ${lire(r)}`);
    if (!autre) {
      check(`/${f} : zone préparée, aucun carreau manquant à l'aller ni au retour`, m.sol === 0 && r.sol === 0);
      check(`/${f} : aucun maillage refait`, r.etat.refaits === f0);
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }); await pret(page);
  }
  for (const f of [1, 4, 6]) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: f });
    const loin = await glisser(page, (f === 4 ? -1 : 1) * (f === 1 ? 600 : 700), 5000);
    console.log(`         processeur /${f}, plus de 3 000 px d'un trait : ${lire(loin)}`);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }); await pret(page);
  }
  // Longtemps dans la même direction : la mémoire ne monte pas sans fin.
  const avant = reseau.tuiles, a0 = (await E(page, (x) => x.bloc().etat())).avance || 0; let mo = 0, nb = 0;
  for (let i = 0; i < 14; i++) { await glisser(page, 1000, 1000); await pret(page, 20000); e = await E(page, (x) => x.bloc().etat()); mo = Math.max(mo, e.mo || 0); nb = Math.max(nb, e.tuiles); }
  console.log(`         14 000 px plus loin : ${JSON.stringify(e)} ; au plus ${nb} tuiles et ${mo} Mo ; ${reseau.tuiles - avant} requêtes, dont ${(e.avance || 0) - a0} demandées d'avance`);
  if (!autre) check("mémoire bornée après un long trajet", mo <= 80 && nb <= 50 && e.faits > 50);
  await page.evaluate(() => { window.__muet = false; });
  await E(page, (x) => x.map.triggerRepaint()); await page.waitForTimeout(3000);
  const n = await E(page, (x) => new Promise((f) => { let n = 0; const p = () => n++; x.map.on("render", p); setTimeout(() => { x.map.off("render", p); f(n); }, 2500); }));
  check("au repos, rien n'est dessiné (" + n + " image)", n === 0);
  check("aucune erreur de page", !site.erreurs);
  await context.close();
}
if (!autre) { // Un quartier jamais vu, puis des images longues (le dessin logiciel l'est toujours).
  const { page, site, context } = await ouvrir();
  await pret(page);
  await page.evaluate(() => { window.__muet = true; });
  const m = await E(page, (x) => new Promise((f) => { const v = []; x.map.jumpTo({ center: [5.4, 45.9] }); const i = setInterval(() => v.push(x.bloc().etat().montent), 50); setTimeout(() => { clearInterval(i); f(v); }, 6000); }));
  check("un quartier jamais vu : ses bâtiments sortent du sol, puis plus rien ne bouge", Math.max(...m) > 0 && m[m.length - 1] === 0);
  check("la première fois, tout le détail", await E(page, (x) => !x.images().allege()));
  await E(page, (x) => { x.__l = () => { const t = performance.now(); while (performance.now() - t < 45); }; x.map.on("render", x.__l); });
  await glisser(page, 100, 3000);
  const g = await E(page, (x) => new Promise((f) => { const c = x.map.getCanvas(), l = []; x.map.on("render", () => l.push(c.width)); x.map.panBy([200, 0], { duration: 1200 }); setTimeout(() => f({ min: Math.min(...l), fin: c.width, plein: c.clientWidth, allege: x.images().allege(), mesure: x.images().mesure(), dpr: window.devicePixelRatio }), 2600); }));
  console.log("         images de 45 ms : " + JSON.stringify(g));
  check("images longues mesurées : au geste suivant, détail allégé et résolution réduite, pleine au repos", g.allege && g.min < g.plein * 0.75 && g.fin === g.plein && g.dpr === 1 && !site.erreurs);
  await context.close();
}
{ // Préparé d'avance : l'accueil affiché, l'Explorer pas encore ouvert.
  const o = await ouvrirMur(browser, { carte: true, geo: () => null }), reseau = await servir(o.page, tuile);
  await accueil(o.page); await o.page.waitForTimeout(15000);
  const tot = await E(o.page, (x) => !!(x && x.map));
  if (!autre) {
    check("rien pendant les premières secondes de l'accueil", !tot && reseau.tuiles === 0);
    check("puis le premier quartier est préparé sans ouvrir l'Explorer", await pret(o.page, 40000) && await o.page.evaluate(() => !document.querySelector("igor-toile").shadowRoot.querySelector(".explorer").matches(".la, .montre") ));
  }
  if (!autre) {
    // Le quartier prêt, la carte finit ses fondus en quelques images (selon la charge) : on compte après une seconde de calme.
    await E(o.page, (x) => new Promise((f) => { let t = 0; const fin = () => { x.map.off("render", p); clearTimeout(m); f(); }, p = () => { clearTimeout(t); t = setTimeout(fin, 1000); }, m = setTimeout(fin, 15000); x.map.on("render", p); p(); }));
    const n = await E(o.page, (x) => new Promise((f) => { let n = 0; const p = () => n++; x.map.on("render", p); setTimeout(() => { x.map.off("render", p); f(n); }, 4000); }));
    check("puis la carte cachée ne dessine rien derrière l'accueil (" + n + " image)", n === 0);
  }
  await o.context.close();
}
if (!autre) { // L'ouvrier refusé : les tranches prennent le relais, le bloc est le même.
  const { page, site, context } = await ouvrir({ init: () => { const W = window.Worker; let n = 0; window.Worker = function (u, o) { if (new Error().stack.includes("exbAtelier")) throw new Error("refusé"); return new W(u, o); }; window.Worker.prototype = W.prototype; } });
  check("ouvrier refusé : le quartier arrive quand même", await pret(page));
  const e = await E(page, (x) => x.bloc().etat());
  console.log("         " + JSON.stringify(e));
  check("  … préparé ici, par tranches courtes", e.ouvrier === false && e.triangles > 5000 && e.pire < 60 && !site.erreurs);
  await context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
