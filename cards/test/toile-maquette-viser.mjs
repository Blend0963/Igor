// Essai des deux ajouts du moteur de la maquette (fenêtre « Maison » du PC) : viser(x, y) et foyer(boite).
// Le mur ne les appelle pas : sans appel, puis après viser() et foyer(), il dessine la même image qu'avant. Plan inventé.
//   node cards/test/toile-maquette-viser.mjs     (captures maquette-viser-*.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, capture, PLAN_ESSAI, ARGS_CARTE, ACCUEIL } from "./toile-banc.mjs";
const { chromium } = playwright();
const browser = await chromium.launch({ args: ARGS_CARTE });
const plan = { ...PLAN_ESSAI, emplacements: { "light.a": { x: 300, y: 300, z: 150 }, "light.b": { x: 600, y: 1000, z: 150 } } };
const appareils = [["light.a", "Lampe A", "on"], ["light.b", "Lampe B", "on"]].map(([entite, nom, etat]) => ({ entite, nom, domaine: "light", etat, niveau: 80, couleur: "#ffb05c", jetons: { basculer: ("b-" + entite.replace(".", "-")).padEnd(22, "x") } }));
const { page, site, context } = await ouvrirMur(browser, { horloge: new Date("2026-12-23T19:32:10"), planMaison: plan, appareilsPlan: appareils, agir: () => [200, { ok: true }], accueil: { ...ACCUEIL, moments: [], autres: 0 }, states: {} });
await page.clock.resume(); await page.waitForTimeout(3000);
const M = "document.querySelector('igor-toile').veille.plan.moteur()";
const images = () => page.evaluate(M + ".images()");
const calme = async () => { let a = -1, n = 0; for (let i = 0; i < 80 && n < 3; i++) { const b = await images(); n = a === b ? n + 1 : 0; a = b; await page.waitForTimeout(400); } };
const cadre = () => dansToile(page, (r) => { const b = r.querySelector(".plan canvas").getBoundingClientRect(); return { x: b.x, y: b.y, l: b.width, h: b.height }; });
// Le point du plan sous le centre de la toile, et un point du plan sur l'écran.
const centre = () => page.evaluate("(() => { const m = " + M + ", b = m.el.getBoundingClientRect(); return m.sol(b.left + b.width / 2, b.top + b.height / 2); })()");
// Le dessin seul (la toile WebGL, sans les pastilles posées par-dessus) : relu dans la page, juste après une image.
const dessin = () => page.evaluate("new Promise((ok) => { const m = " + M + "; m.redessine(); requestAnimationFrame(() => requestAnimationFrame(() => { m.redessine(); requestAnimationFrame(() => { const c = document.createElement('canvas'); c.width = m.el.width; c.height = m.el.height; const x = c.getContext('2d'); x.drawImage(m.el, 0, 0); ok(Array.from(x.getImageData(0, 0, c.width, c.height).data)); }); })); })");
// La teinte du dessin en un point du plan (au sol).
const point = (px, x, y, l) => { const i = (Math.round(y) * l + Math.round(x)) * 4; return px[i] + px[i + 1] + px[i + 2]; };
const ou = (x, y) => page.evaluate("(() => { const m = " + M + ", b = m.el.getBoundingClientRect(); let mieux = null; for (let j = 4; j < b.height; j += 4) for (let i = 4; i < b.width; i += 4) { const s = m.sol(b.left + i, b.top + j); if (!s) continue; const d = Math.hypot(s[0] - " + x + ", s[1] - " + y + "); if (!mieux || d < mieux[0]) mieux = [d, i * m.el.width / b.width, j * m.el.height / b.height]; } return mieux; })()");
const largeur = () => page.evaluate(M + ".el.width");
const egal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

await calme();
const avant = await dessin();
check("les deux fonctions existent sur le moteur", await page.evaluate("typeof " + M + ".viser === 'function' && typeof " + M + ".foyer === 'function'"));
check("le dessin est stable au repos (deux lectures identiques)", egal(avant, await dessin()));
const c0 = await centre();

// ----- viser -----
await page.evaluate(M + ".etat.retour = false; " + M + ".viser(300, 420)"); await calme();
let c = await centre();
check("viser(300, 420) : le point sous le centre de la toile est (300, 420)", Math.abs(c[0] - 300) < 2 && Math.abs(c[1] - 420) < 2);
await page.evaluate(M + ".aller(1.1, .7, 1.8)"); await calme();
c = await centre();
check("on tourne et on zoome AUTOUR du point visé : il reste au centre", Math.abs(c[0] - 300) < 2 && Math.abs(c[1] - 420) < 2);
await capture(page, "maquette-viser-piece.png");
await page.evaluate(M + ".viser(99999, -5)"); await calme();
c = await centre();
check("un point hors du plan est ramené dans le cadre", c[0] <= PLAN_ESSAI.cadre[2] + 2 && c[1] >= PLAN_ESSAI.cadre[1] - 2);
await page.evaluate(M + ".viser(NaN, 3); "); await calme();
await page.evaluate("(() => { const m = " + M + ", a = m.angle(); m.viser(); })()");
// Retour à l'angle de départ du mur.
await page.evaluate("(() => { const m = " + M + "; m.aller(-.62, .86, 1); })()"); await calme();
c = await centre();
check("viser() revient au centre, comme avant", Math.abs(c[0] - c0[0]) < 1 && Math.abs(c[1] - c0[1]) < 1);

// ----- foyer -----
const l = await largeur(), dedans = await ou(400, 400), dehors = await ou(500, 1100);
const a1 = point(avant, dedans[1], dedans[2], l), a2 = point(avant, dehors[1], dehors[2], l);
await page.evaluate(M + ".foyer([146, 146, 854, 740])"); await calme();
const f = await dessin();
check("foyer(boîte) : un point hors de la boîte est plus sombre", point(f, dehors[1], dehors[2], l) < a2 * .6 && a2 > 30);
check("foyer(boîte) : un point dans la boîte ne change pas", point(f, dedans[1], dedans[2], l) === a1);
await capture(page, "maquette-foyer.png");
await page.evaluate(M + ".foyer()"); await calme();

// ----- le mur inchangé -----
check("après viser() et foyer() : la même image qu'au départ, au pixel près", egal(avant, await dessin()));
check("aucune erreur de la page", !site.erreurs);
await context.close(); await browser.close();
process.exit(bilan() ? 1 : 0);
