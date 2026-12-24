// Essai de la page Sport du mur (croquis 193) : le relief et son tracé en maquette, le profil que le doigt suit, les tuiles,
// les autres séances, la page complète du site. Tout est inventé : la colline et la boucle sont celles du croquis.
//   node cards/test/toile-sport.mjs     (captures sport-*.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, PLAN_ESSAI, ARGS_CARTE, ACCUEIL, ORIGINE } from "./toile-banc.mjs";
const { chromium } = playwright();
const T0 = new Date("2026-12-23T19:32:10"), J = 86400000;
// Le terrain et la boucle du croquis (pages.js), rangés comme les rend site/montre-relief.ts.
const alt = (x, y) => { const u = (x - 622) / 420, v = (y - 871) / 700; return 40 + 170 * Math.exp(-((u + .35) ** 2 * 3 + (v + .45) ** 2 * 5)) + 120 * Math.exp(-((u - .55) ** 2 * 5 + (v - .15) ** 2 * 4)) + 90 * Math.exp(-((u + .5) ** 2 * 6 + (v - .7) ** 2 * 7)) + 14 * Math.sin(u * 7) * Math.cos(v * 9); };
const NX = 56, NY = 92, metresDe = (x, y) => Math.round(210 + alt(x, y) * 2);
const TRACE = Array.from({ length: 240 }, (_, i) => { const a = i / 239 * 2 * Math.PI, x = 622 + 290 * Math.cos(a) * (1 + .16 * Math.sin(3 * a)), y = 871 + 500 * Math.sin(a) * (1 + .1 * Math.cos(5 * a)); return [(x - 198) / 849, (y - 172) / 1398, 12.5 * i / 239, metresDe(x, y)]; });
const RELIEF = { nx: NX, ny: NY, alt: Array.from({ length: (NX + 1) * (NY + 1) }, (_, k) => metresDe(198 + (k % (NX + 1)) * 849 / NX, 172 + Math.floor(k / (NX + 1)) * 1398 / NY)) };
const seance = (id, jours, activite, o = {}) => ({ id, activite, sport: activite, nom: null, debut: T0.getTime() - jours * J, dureeS: 11520, distanceM: 12500, dPlus: 480, poulsMoy: 131, gps: true, ...o });
const SEANCES = [seance("s-1", 3, "randonnee"), seance("s-2", 6, "course", { dureeS: 2650, distanceM: 8200, dPlus: 60, poulsMoy: 152 }), seance("s-3", 9, "musculation", { sport: "salle", gps: false, dureeS: 1800, distanceM: null, dPlus: null, poulsMoy: null }), seance("s-4", 12, "velo", { distanceM: 40250, dPlus: 0 })];
const vrai = (page, f, ms) => attendre(page, new Function("return (" + f.toString() + ")(document.querySelector('igor-toile').shadowRoot)"), ms || 6000);
const texte = (page, sel) => dansToile(page, (r, s) => { const n = r.querySelector(s); return n ? n.textContent : null; }, sel);
const visible = (page, sel) => dansToile(page, (r, s) => { const n = r.querySelector(s); return !!n && n.getBoundingClientRect().height > 0 && getComputedStyle(n).visibility !== "hidden"; }, sel);
const pas = (page) => dansToile(page, (r) => { const b = r.querySelector(".sport-mur .sp-pas").getBoundingClientRect(); return [b.x + 17, b.y + 17]; });
// Le nombre d'images dessinées par tous les dessins 3D de la page (compté dans WebGL même).
const compteur = () => { window.__dessins = 0; window.__envois = 0; const P = WebGLRenderingContext.prototype, d = P.drawArrays, b = P.bufferData; P.drawArrays = function (...a) { window.__dessins++; const c = this.canvas, q = c.closest && c.closest('.sport-mur') ? 'sport' : (c.parentElement ? c.parentElement.className : 'hors page') + '/' + c.className; (window.__qui = window.__qui || {})[q] = (window.__qui[q] || 0) + 1; return d.apply(this, a); }; P.bufferData = function (...a) { window.__envois++; return b.apply(this, a); }; };
const dessins = (page) => page.evaluate(() => window.__dessins);
async function ouvrir(browser, o = {}) {
  const etat = { seances: [200, { seances: SEANCES, suite: SEANCES[3].debut, records: [] }], relief: () => [200, { gps: true, cadre: { largeurM: 4100, tourne: false }, trace: TRACE, relief: RELIEF }], appels: [] };
  const routes = (p, m, _c, url) => {
    if (!p.startsWith("/moi/montre/")) return undefined;
    etat.appels.push(m + " " + p + (url && url.search || ""));
    if (p === "/moi/montre/seances") return url.searchParams.get("avant") ? [200, { seances: [seance("s-9", 40, "trail", { nom: "Le tour du lac inventé" })], suite: null }] : etat.seances;
    const r = /^\/moi\/montre\/seance\/([a-z0-9-]+)\/relief$/.exec(p);
    return r ? etat.relief(r[1]) : [404, { error: "introuvable" }];
  };
  const m = await ouvrirMur(browser, { horloge: T0, planMaison: PLAN_ESSAI, accueil: { ...ACCUEIL, moments: [], autres: 0 }, states: {}, init: compteur, routes, ...o });
  await m.page.route(ORIGINE + "/site/app/mur/onglets/**", (route) => {
    const nom = new URL(route.request().url()).pathname.split("/").pop();
    if (nom === "activites.json") return route.fulfill({ json: { types: [["randonnee", "Randonnée"], ["course", "Course à pied"], ["musculation", "Musculation"], ["velo", "Vélo"], ["trail", "Trail"]].map(([cle, n]) => ({ cle, nom: n })) } });
    return route.fulfill({ contentType: "text/html", body: "<!doctype html><p>la page du site</p>" });
  });
  await m.page.clock.resume(); await m.page.waitForTimeout(1200);
  return Object.assign(m, { essai: etat });
}
// Le nombre d'images une fois la maquette posée (le rendu logiciel du banc est lent) ; -1 : elle ne se pose jamais.
const posee = async (page) => { for (let i = 0; i < 12; i++) { const n = await dessins(page); await page.waitForTimeout(1500); if ((await dessins(page)) === n) return n; } return -1; };
const aller = (page) => page.evaluate(() => window.igorMur.ouvrirOnglet("sport"));
const fin = async (m, nom) => { check(nom + " : aucune erreur de la page, rien de refusé, rien au dehors", !m.site.erreurs && !m.site.refusNginx.length && !m.site.dehors.length); await m.context.close(); };

let browser = await chromium.launch({ args: ARGS_CARTE });
{
  const m = await ouvrir(browser), { page, essai } = m;
  await aller(page); await vrai(page, (r) => !!r.querySelector(".sport-mur .sp-profil svg")); await page.waitForTimeout(1500);
  check("le titre et la séance", /^SportDimanche · Randonnée$/.test(await texte(page, ".sport-mur .tete-page")));
  check("les trois grands chiffres", (await texte(page, ".sport-mur .sp-chiffres")) === "12,5 km3:12480 m D+");
  check("les tuiles : cœur, allure, tout voir", (await dansToile(page, (r) => [...r.querySelectorAll(".sport-mur .g3 .tuile")].map((t) => t.innerText.replace(/\s+/g, " ").trim()).join("|"))) === "131 cœur moyen|3,9 km/h allure|Tout voir carte, photos, GPX");
  check("« Avant » : la séance d'avant", (await texte(page, ".sport-mur .sp-avant")) === "AvantCourse à piedjeudi · 8,2 km44:10");
  check("ni titre ni « Fermer » de fenêtre", !(await visible(page, ".onglet-mur .o-tete")));
  check("le relief est dessiné, le tracé dessus", await dansToile(page, (r) => { const c = r.querySelector(".sport-mur .trou canvas"); if (!c) return false; const g = c.getContext("webgl"); return !!g && !g.isContextLost() && c.width > 1000; }));
  check("le profil commence où le croquis le montre", (await texte(page, ".sport-mur .sp-km")) === "km 2,2" && /^\d{3} m d'altitude$/.test(await texte(page, ".sport-mur .sp-alt")));
  await capture(page, "sport-page.png");
  const n0 = await posee(page), e0 = await page.evaluate(() => window.__envois); await page.waitForTimeout(1500);
  check("au repos, aucune image", (await dessins(page)) === n0);
  const b = await dansToile(page, (r) => { const x = r.querySelector(".sport-mur .sp-profil svg").getBoundingClientRect(); return [x.x, x.y, x.width, x.height]; }), avant = await pas(page);
  await page.mouse.move(b[0] + b[2] * .18, b[1] + 70); await page.mouse.down(); await page.mouse.move(b[0] + b[2] * .5, b[1] + 70, { steps: 6 });
  const apres = await pas(page);
  check("le doigt suit le parcours : kilomètre et altitude", /^km 6,[23]$/.test(await texte(page, ".sport-mur .sp-km")));
  check("le pas lumineux avance sur le tracé (" + avant.map(Math.round) + " → " + apres.map(Math.round) + ")", Math.hypot(apres[0] - avant[0], apres[1] - avant[1]) > 150);
  await page.mouse.up(); await page.waitForTimeout(300);
  check("suivre le parcours ne redessine pas le relief", (await dessins(page)) === n0 && (await page.evaluate(() => window.__envois)) === e0);
  // Tourner la maquette : elle bouge, le point reste sur le tracé, et le relief n'est pas rebâti.
  await page.mouse.move(300, 500); await page.mouse.down(); await page.mouse.move(700, 520, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(2500);
  const tournee = await pas(page);
  check("la maquette tourne au doigt, le point avec elle", (await dessins(page)) > n0 && Math.hypot(tournee[0] - apres[0], tournee[1] - apres[1]) > 60);
  check("le relief n'est bâti qu'une fois", (await page.evaluate(() => window.__envois)) === e0);
  await capture(page, "sport-tournee.png");
  check("l'attribution du relief et ce qui est grossi sont écrits", /Copernicus/.test(await texte(page, ".sport-mur .sp-note")) && /grossies \d,\d fois/.test(await texte(page, ".sport-mur .sp-note")));
  check("rien ne déborde", await dansToile(page, (r) => { const n = r.querySelector(".sport-mur"); return n.scrollWidth <= n.clientWidth + 1; }));
  // Une autre séance.
  await toucher(page, (r) => r.querySelector(".sport-mur .sp-avant button")); await page.waitForTimeout(900);
  check("toucher « Avant » change de séance", /Jeudi · Course à pied/.test(await texte(page, ".sport-mur .tete-page")) && (await texte(page, ".sport-mur .sp-chiffres")) === "8,2 km44:10 min60 m D+" && /5:23 \/km/.test(await texte(page, ".sport-mur .g3")));
  check("un seul dessin 3D dans la page", await dansToile(page, (r) => r.querySelectorAll(".sport-mur canvas").length === 1));
  check("la liste a toutes les séances, celle-ci marquée", await dansToile(page, (r) => { const l = [...r.querySelectorAll(".sport-mur .sp-liste .li")]; return l.length === 4 && l.findIndex((x) => x.classList.contains("choisi")) === 1; }));
  await toucher(page, (r) => r.querySelector(".sport-mur .sp-plus")); await page.waitForTimeout(500);
  check("les séances plus anciennes, avec leur nom à elles", /Le tour du lac inventé/.test(await texte(page, ".sport-mur .sp-liste")) && !(await dansToile(page, (r) => !!r.querySelector(".sport-mur .sp-plus"))));
  // Sans GPS.
  const appelsAvant = essai.appels.length;
  await toucher(page, (r) => r.querySelector(".sport-mur .sp-liste [data-seance=s-3]")); await page.waitForTimeout(700);
  check("sans GPS : elle le dit, les chiffres seuls, ni relief ni profil", /sans GPS/.test(await texte(page, ".sport-mur .sp-dit")) && !(await visible(page, ".sport-mur .trou canvas")) && !(await visible(page, ".sport-mur .sp-pas")) && !(await visible(page, ".sport-mur .sp-profil")) && (await texte(page, ".sport-mur .sp-chiffres")) === "30:00 min");
  check("sans mesure : pas de tuile (ni cœur ni allure)", (await dansToile(page, (r) => r.querySelectorAll(".sport-mur .g3 .tuile").length)) === 1);
  check("sans GPS : aucun parcours demandé", !essai.appels.slice(appelsAvant).some((a) => /relief/.test(a)));
  await capture(page, "sport-sans-gps.png");
  await toucher(page, (r) => r.querySelector(".sport-mur .sp-liste [data-seance=s-4]")); await page.waitForTimeout(900);
  check("le vélo : une vitesse ; pas de dénivelé, pas de chiffre inventé", /12,6 km\/h/.test(await texte(page, ".sport-mur .g3")) && (await texte(page, ".sport-mur .sp-chiffres")) === "40,3 km3:12" && await visible(page, ".sport-mur .trou canvas"));
  // La page complète, sur la même séance, et le retour.
  await toucher(page, (r) => [...r.querySelectorAll(".sport-mur .g3 .tuile")].pop()); await page.waitForTimeout(500);
  check("« Tout voir » : la page du site, sur cette séance, avec « Fermer »", await dansToile(page, (r) => { const f = r.querySelector(".onglet-mur iframe"); return !!f && f.src.endsWith("/onglets/sport#seance=s-4") && r.querySelector(".onglet-mur .o-fermer").offsetHeight > 0 && !r.querySelector(".sport-mur"); }));
  await toucher(page, (r) => r.querySelector(".onglet-mur .o-fermer")); await vrai(page, (r) => !!r.querySelector(".sport-mur .sp-profil svg"));
  check("« Fermer » ramène la page Sport, sur la même séance", /Vélo/.test(await texte(page, ".sport-mur .tete-page")));
  await toucher(page, (r) => r.querySelector(".barre .accueil")); await page.waitForTimeout(600);
  check("« Accueil » ferme la page et rend le dessin 3D", await dansToile(page, (r) => r.querySelector(".onglet-mur").hidden && !r.querySelector(".sport-mur")));
  check("la page ne fait que lire", essai.appels.every((a) => a.startsWith("GET ")));
  await fin(m, "séance");
}
{
  const m = await ouvrir(browser), { page, essai } = m;
  essai.relief = () => [200, { gps: true, cadre: { largeurM: 4100, tourne: false }, trace: TRACE.map((p) => [p[0], p[1], p[2], null]), relief: null }];
  await aller(page); await vrai(page, (r) => !!r.querySelector(".sport-mur .sp-profil svg")); await page.waitForTimeout(900);
  check("relief injoignable : dit, le tracé et les chiffres restent", /Le relief ne répond pas/.test(await texte(page, ".sport-mur .sp-dit")) && await visible(page, ".sport-mur .trou canvas") && await visible(page, ".sport-mur .sp-pas") && /12,5/.test(await texte(page, ".sport-mur .sp-chiffres")));
  check("sans aucune altitude : le kilomètre seul, rien d'inventé", (await texte(page, ".sport-mur .sp-alt")) === "" && /km 2,2/.test(await texte(page, ".sport-mur .sp-km")));
  await capture(page, "sport-sans-relief.png");
  essai.relief = () => [200, { gps: true, cadre: { largeurM: 4100, tourne: true }, trace: TRACE.map((p) => [p[0], p[1], p[2], null]), relief: RELIEF }];
  await toucher(page, (r) => r.querySelector(".sport-mur .sp-dit button")); await page.waitForTimeout(900);
  check("« Réessayer » : le relief revient ; sans altimètre, l'altitude est celle du relief, dite telle", !(await visible(page, ".sport-mur .sp-dit")) && /m d'altitude \(relief\)$/.test(await texte(page, ".sport-mur .sp-alt")) && /L'est est au fond/.test(await texte(page, ".sport-mur .sp-note")));
  // La carte graphique perdue, puis rendue.
  await dansToile(page, (r) => { window.__perte = r.querySelector(".sport-mur canvas").getContext("webgl").getExtension("WEBGL_lose_context"); window.__perte.loseContext(); }); await page.waitForTimeout(500);
  check("dessin perdu : le tracé à plat, et la page le dit", /à plat/.test(await texte(page, ".sport-mur .sp-dit")) && await visible(page, ".sport-mur .sp-plat"));
  await page.evaluate(() => window.__perte.restoreContext()); await page.waitForTimeout(900);
  check("dessin rendu : le relief revient seul", !(await visible(page, ".sport-mur .sp-dit")) && !(await visible(page, ".sport-mur .sp-plat")) && await visible(page, ".sport-mur .sp-pas"));
  essai.relief = () => [500, {}];
  await toucher(page, (r) => r.querySelector(".sport-mur .sp-avant button")); await page.waitForTimeout(700);
  check("parcours en panne : les chiffres restent, « Réessayer »", /ne répond pas/.test(await texte(page, ".sport-mur .sp-dit")) && /8,2/.test(await texte(page, ".sport-mur .sp-chiffres")) && !(await visible(page, ".sport-mur canvas")) && await visible(page, ".sport-mur .sp-dit button"));
  for (const [rep, dit] of [[[403, {}], /clé présente/], [[500, {}], /ne répond pas/], [[200, { seances: [], suite: null }], /Aucune séance/]]) {
    essai.seances = rep; await aller(page); await page.waitForTimeout(500);
    check("carnet : " + dit.source, dit.test(await texte(page, ".sport-mur")) && !(await visible(page, ".sport-mur .sp-profil")));
  }
  await fin(m, "pannes");
}
await browser.close();
// Sans WebGL : le tracé à plat.
browser = await chromium.launch({ args: ["--disable-gpu", "--disable-webgl", "--disable-3d-apis"] });
{
  const m = await ouvrir(browser, { init: undefined }), { page } = m;
  await aller(page); await vrai(page, (r) => !!r.querySelector(".sport-mur .sp-profil svg")); await page.waitForTimeout(900);
  check("sans WebGL : le tracé à plat, avec son point, et c'est dit", /à plat/.test(await texte(page, ".sport-mur .sp-dit")) && await visible(page, ".sport-mur .sp-plat") && !(await dansToile(page, (r) => !!r.querySelector(".sport-mur canvas"))));
  const d = await dansToile(page, (r) => { const s = r.querySelector(".sport-mur .sp-plat").getBoundingClientRect(), p = r.querySelector(".sport-mur .sp-pas").getBoundingClientRect(); return [(p.x + 17 - s.x) / s.width, (p.y + 17 - s.y) / s.height]; }), t = TRACE[43];
  check("sans WebGL : le point est sur le tracé", Math.abs(d[0] - t[0]) < .01 && Math.abs(d[1] - t[1]) < .01);
  await capture(page, "sport-sans-webgl.png");
  await fin(m, "sans WebGL");
}
await browser.close();
process.exit(bilan() ? 1 : 0);
