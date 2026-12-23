// Essai du mouvement du mur (croquis 176), sur la vraie page : l'appui est un vrai creux (le relief s'efface, la gorge
// monte, échelle 0,97), pour un bouton, une pilule, une tuile qui découpe son contenu et l'action pleine ; il part au
// doigt posé et s'annule si le doigt défile ; seules `transform` et `opacity` bougent ; « réduire les animations » ne
// garde que des fondus ; « Fermer » et « Retour » se touchent pendant un appel (Homelab, Musique, Bureau, Pages).
//   node cards/test/toile-mouvement.mjs     (captures dans cards/test/sortie/, ou MOUVEMENT_CAPTURES=<dossier>)
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, SORTIE, ETATS_MAISON } from "./toile-banc.mjs";

const DOSSIER = process.env.MOUVEMENT_CAPTURES || SORTIE;
mkdirSync(DOSSIER, { recursive: true });
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/wall/toile");
const { chromium } = playwright();
const browser = await chromium.launch();

// ----- les règles, lues dans la source -----
const mvt = readFileSync(path.join(SRC, "toile-mouvement.js"), "utf8"), mat = readFileSync(path.join(SRC, "toile-matiere.js"), "utf8");
check("quatre durées : 120, 220, 320, 420 ms", /MOUVEMENT = \{ appui: 120, etat: 220, feuille: 320, igor: 420,/.test(mat));
const css = mvt.slice(mvt.indexOf("var MOUVEMENT_CSS"), mvt.indexOf("].join", mvt.indexOf("var MOUVEMENT_CSS")));
const props = [...css.matchAll(/\b([a-z-]+): [^;{}"]+;/g)].map((m) => m[1]);
check("les animations communes ne touchent que transform et opacity", props.length > 5 && props.every((p) => p === "transform" || p === "opacity"));

// ----- l'appui -----
// La pièce repérée, puis ce qu'on voit d'elle : échelle, ombre propre, calques.
const lire = (page, sel) => dansToile(page, (r, s) => {
  const n = r.querySelector(s), c = [...n.querySelectorAll(":scope > m-calque")], avant = n.previousElementSibling, dehors = avant && avant.localName === "m-calque" ? avant : null;
  const o = (e) => (e ? Number(getComputedStyle(e).opacity) : null), g = c.at(-1), l = dehors || (c.length > 1 ? c[0] : null);
  const boite = n.getBoundingClientRect(), lb = l ? l.getBoundingClientRect() : null;
  return { t: getComputedStyle(n).transform, ombre: getComputedStyle(n).boxShadow, calques: c.length + (dehors ? 1 : 0), gorge: o(g), interieure: g ? getComputedStyle(g).boxShadow.includes("inset") : false, relief: o(l), place: lb ? Math.abs(lb.left + lb.width / 2 - boite.left - boite.width / 2) < 2 && Math.abs(lb.top + lb.height / 2 - boite.top - boite.height / 2) < 2 : null };
}, sel);
// Toutes les animations en cours : leurs propriétés et leurs durées.
const espion = `window.__anim = []; const a0 = Element.prototype.animate; Element.prototype.animate = function (k, o) { const a = a0.call(this, k, o); window.__anim.push({ p: [...new Set(a.effect.getKeyframes().flatMap((f) => Object.keys(f)))].filter((x) => !["offset", "computedOffset", "easing", "composite"].includes(x)), d: Number(a.effect.getTiming().duration), n: this.className || this.localName }); return a; };`;
async function mur(opts = {}, reduit = false) {
  const { page, site } = await ouvrirMur(browser, { states: ETATS_MAISON, ...opts });
  await page.evaluate(espion);
  if (reduit) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(3000);
  return { page, site };
}
async function coin(page, sel) {
  await dansToile(page, (r, s) => r.querySelector(s).scrollIntoView({ block: "center" }), sel);
  await page.waitForTimeout(150);
  return dansToile(page, (r, s) => { const b = r.querySelector(s).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }, sel);
}
const clip = (b) => ({ x: Math.max(0, b.x - 36), y: Math.max(0, b.y - 36), width: Math.min(1080 - Math.max(0, b.x - 36), b.w + 72), height: b.h + 72 });
// Pose le doigt sans jamais lever sur la pièce : le doigt glisse loin avant, l'action ne part pas.
async function appuyer(page, sel, nom, fichier) {
  const b = await coin(page, sel);
  await page.screenshot({ path: path.join(DOSSIER, "appui-" + fichier + "-1-repos.png"), clip: clip(b) });
  await page.mouse.move(b.x + Math.min(b.w / 2, 60), b.y + Math.min(b.h / 2, 40)); await page.mouse.down(); await page.waitForTimeout(260);
  const e = await lire(page, sel);
  await page.screenshot({ path: path.join(DOSSIER, "appui-" + fichier + "-2-enfonce.png"), clip: clip(b) });
  check(nom + " : le relief s'efface, le creux est là, échelle 0,97", e.t.startsWith("matrix(0.97,") && e.ombre === "none" && e.gorge === 1 && e.interieure && (e.relief === null || (e.relief === 0 && e.place)));
  await page.mouse.move(b.x + b.w / 2, b.y - 60, { steps: 4 }); await page.waitForTimeout(500);
  const f = await lire(page, sel);
  check(nom + " : le doigt qui part la fait ressortir, sans attendre le lâcher", f.t === "none" && f.calques === 0);
  await page.mouse.up(); await page.waitForTimeout(100);
}
const { page } = await mur();
await appuyer(page, ".accueil .bas .six button", "un raccourci de l'accueil", "raccourci");
await appuyer(page, ".barre .demande", "l'action pleine « Demander à Igor »", "principal");
await toucher(page, (r) => r.querySelector(".barre .maison")); await page.waitForTimeout(700);
await appuyer(page, ".pan.maison .app", "une tuile de la Maison, qui découpe son contenu", "tuile");
await appuyer(page, ".pan.maison .piece-tuile:not(.on)", "une pilule sans relief", "pilule");
const b = await coin(page, ".pan.maison .piece-tuile:not(.on)");
await page.waitForTimeout(300); const deja = await page.evaluate(() => window.__anim.length);
await page.mouse.move(b.x + 40, b.y + 30); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(600);
check("un appui bref va au fond (120 ms) avant de ressortir (220 ms)", JSON.stringify(await page.evaluate((n) => window.__anim.slice(n).filter((a) => a.p.includes("transform") && a.n.includes("piece-tuile")).map((a) => a.d), deja)) === "[120,220]");
await page.waitForTimeout(500);
const anims = await page.evaluate(() => window.__anim);
check("rien d'autre que transform et opacity n'est animé", anims.length > 8 && anims.every((a) => a.p.every((p) => p === "transform" || p === "opacity")));
check("aucune durée hors des quatre, et des 450 ms d'une page qui entre (croquis 193)", anims.every((a) => [120, 220, 320, 420, 450].includes(a.d)));
await page.context().close();

// ----- mouvement réduit -----
{
  const { page } = await mur({}, true);
  const q = await coin(page, ".accueil .bas .six button");
  await page.mouse.move(q.x + 40, q.y + 40); await page.mouse.down(); await page.waitForTimeout(260);
  const e = await lire(page, ".accueil .bas .six button");
  check("« réduire les animations » : le creux vient en fondu, sans rétrécir", e.t === "none" && e.gorge === 1);
  await page.mouse.move(q.x + 40, q.y - 80); await page.mouse.up(); await page.waitForTimeout(400);
  await page.evaluate(() => window.IgorToileB2.ouvrirPages()); await page.waitForTimeout(500);
  await toucher(page, (r) => [...r.querySelectorAll(".ecran-b2 .bas button")].find((x) => x.textContent === "Fermer")); await page.waitForTimeout(200);
  check("« réduire les animations » : que des fondus", (await page.evaluate(() => window.__anim)).every((a) => a.p.every((p) => p === "opacity")));
  await page.context().close();
}

// ----- fermer un écran pendant un appel -----
{
  const T0 = Date.now();
  const telephone = { joignable: true, capacites: { appels: true, contacts: true, journal: true, messages: true }, appel: { etat: "en_cours", nom: "Camille", numero: "06 00 00 00 01", depuis: T0 - 42000 }, igor: { attend: false, muet: false } };
  const bureau = { actif: true, depuis: T0, seance: null, reunion: null, retenues: 0, agenda: { date: "2026-12-23", evenements: [] }, taches: { liste: "n1", nom: "Travail", elements: [] } };
  const { page } = await mur({ routes: (p, m) => p === "/telephone" && m === "GET" ? [200, { telephone }] : p === "/notifications" ? [200, { notifications: [], maison: "ok" }] : p === "/toile/bureau" ? [200, bureau] : p === "/toile/pont" ? [200, { elements: [] }]
    : p === "/toile/pages" ? [200, { epinglees: [], favoris: [], recentes: [], admin: [] }] : p === "/toile/musique" ? [200, { lecteur: "", etat: null, file: { suivants: [], total: 0 }, lecteurs: [] }] : undefined });
  await page.waitForTimeout(1500);
  check("l'appel en cours a son bandeau", await dansToile(page, (r) => { const n = r.querySelector(".bandeau-appel"); return !!n && !n.hidden && n.textContent.includes("Camille"); }));
  const ECRANS = [["homelab", "Homelab", () => window.IgorToileHomelab.ouvrir("dns"), ".homelab", ".homelab .hl-retour", ".homelab .hl-corps"], ["musique", "Musique", () => window.IgorToileMusique.ouvrir(), ".ecran-b2", ".barre .accueil"],
    ["bureau", "Bureau", () => window.IgorToileB2.ouvrirBureau(true), ".ecran-b2", ".ecran-b2 .bas button:last-child"], ["pages", "Pages", () => window.IgorToileB2.ouvrirPages(), ".ecran-b2", ".ecran-b2 .bas button:last-child"]];
  for (const [id, nom, ouvrir, sel, fermer, ferme = sel] of ECRANS) {
    await page.evaluate(ouvrir); await page.waitForTimeout(700);
    const etat = await dansToile(page, (r, [s, f]) => {
      const h = r.querySelector(".bandeau-appel").getBoundingClientRect(), e = r.querySelector(s), t = (e.querySelector("h2") || e.querySelector(".entete .nom")).getBoundingClientRect(); const b = r.querySelector(f);
      e.scrollTop = 1e6; const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, la = r.elementFromPoint(x, y);
      return { sous: t.top >= h.bottom, dessus: la === b || b.contains(la), x, y };
    }, [sel, fermer]);
    await page.evaluate(() => { window.__anim.length = 0; });
    await page.mouse.move(etat.x, etat.y); await page.mouse.down(); await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(DOSSIER, "appel-" + id + "-1-fermer.png") });
    await page.mouse.up(); await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(DOSSIER, "appel-" + id + "-2-ferme.png") });
    check(nom + ", pendant un appel : le titre est sous le bandeau, le bouton se touche et ferme l'écran, l'appel reste", etat.sous && etat.dessus
      && await dansToile(page, (r, s) => { const e = r.querySelector(s); return (!e || e.hidden) && !r.querySelector(".bandeau-appel").hidden; }, ferme));
    if (id !== "bureau" && id !== "musique") check(nom + " : l'écran retrouvé revient par la gauche (320 ms)", (await page.evaluate(() => window.__anim)).some((a) => a.d === 320 && a.p.includes("transform")));
  }
  await page.context().close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
