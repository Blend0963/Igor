// Les vignettes du croquis 175 (planche B) : plusieurs minuteurs, chacun sa carte (anneau qui se vide, « + 1 min », la
// croix) ; la musique en lecture (cercle, titre, artiste et enceinte, barre qui avance, pause, suivant) ; le panneau du
// son (étiquette, rangées, Muet à gauche, Musique et Fermer à droite).   node cards/test/toile-vignettes-croquis.mjs
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, avancer, capture } from "./toile-banc.mjs";
const { chromium } = playwright();
const browser = await chromium.launch();
const T0 = new Date(2026, 11, 21, 19, 32);

// ----- les minuteurs -----
{
  const { page, site, context } = await ouvrirMur(browser, { horloge: T0 });
  await page.evaluate((t) => sessionStorage.setItem("igor.mur.minuteurs", JSON.stringify([{ id: "a", fin: t + 252000, duree: 360000, nom: "Pâtes", sonne: false }, { id: "b", fin: t + 3600000, duree: 3600000, nom: "60 min", sonne: false }, { id: "c", fin: t + 5000, duree: 60000, nom: "Œufs", sonne: false }])), await page.evaluate(() => Date.now()));
  await avancer(page, 1000, 500);
  const lire = () => dansToile(page, (r) => [...r.querySelectorAll(".minuteurs-cours .carte.minut")].map((c) => ({ h: c.querySelector(".h").textContent, d: [...c.querySelector(".d").children].map((x) => x.textContent), fini: c.classList.contains("fini"), arc: parseFloat(c.querySelector(".arc").style.strokeDashoffset) })));
  let m = await lire();
  check("trois minuteurs : trois cartes, dans l'ordre", m.length === 3 && m.map((x) => x.d[0]).join() === "Pâtes,Minuteur,Œufs");
  check("le temps en « 04:11 », le nom, « sur 6 min », « sur 1 h »", /^04:1[012]$/.test(m[0].h) && m[0].d[1] === "sur 6 min" && m[1].d[1] === "sur 1 h");
  const avant = m[0].arc;
  await page.evaluate(() => { window.__b = document.querySelector("igor-toile").shadowRoot.querySelector(".carte.minut .bt"); });
  await avancer(page, 10000, 1000);
  m = await lire();
  check("l'anneau se vide", m[0].arc > avant + 5);
  check("la carte ne se reconstruit pas à chaque seconde", await page.evaluate(() => window.__b === document.querySelector("igor-toile").shadowRoot.querySelector(".carte.minut .bt")));
  check("terminé : dit, l'anneau plein", m[2].fini && m[2].d[1] === "terminé" && m[2].h === "00:00" && m[2].arc === 0);
  await capture(page, "vignettes-minuteurs.png");
  await toucher(page, (r) => r.querySelectorAll(".carte.minut .bt")[0]);
  m = await lire();
  check("« + 1 min » : 05:0x, « sur 7 min »", /^0[45]:\d\d$/.test(m[0].h) && m[0].h > "05:00" && m[0].d[1] === "sur 7 min");
  await toucher(page, (r) => r.querySelectorAll(".carte.minut .bt")[2]);
  m = await lire();
  check("« + 1 min » sur un minuteur terminé : il repart pour une minute", !m[2].fini && /^(01:00|00:5\d)$/.test(m[2].h));
  await toucher(page, (r) => r.querySelectorAll(".carte.minut .cercle")[0]);
  check("la croix retire celui-là seulement", (await lire()).map((x) => x.d[0]).join() === "Minuteur,Œufs");
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}
// ----- la musique et le son -----
{
  const etat = { lecteur: "media_player.salon", nom: "Enceinte du salon", etat: "lecture", titre: "Un morceau", artiste: "Un groupe", get position() { return 76 + (Date.now() - depuis) / 1000; }, duree: 200, volume: 28 }, ordres = [], depuis = Date.now();
  const { page, site, context } = await ouvrirMur(browser, { horloge: T0, son: { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: 42 }, bluetooth: {} }, routes: (p, m, c) => {
    if (p === "/toile/musique") return [200, { etat, lecteur: etat.lecteur }];
    if (p === "/toile/musique/commande") { ordres.push(c); return [200, { etat }]; }
  } });
  await avancer(page, 3000, 500);
  const barre = () => dansToile(page, (r) => new DOMMatrix(getComputedStyle(r.querySelector(".mini-acc .prog b")).transform).a);
  check("« Un morceau », « Un groupe · Enceinte du salon »", await dansToile(page, (r) => r.querySelector(".mini-acc .ti").textContent === "Un morceau" && r.querySelector(".mini-acc .ar").textContent === "Un groupe · Enceinte du salon"));
  const b0 = await barre(); await avancer(page, 1000, 1000); const b1 = await barre();
  check("la barre est à la vraie position, et avance", Math.abs(b0 - 0.39) < 0.04 && b1 > b0, b0 + " " + b1);
  await toucher(page, (r) => r.querySelector(".mini-acc .sv")); await page.waitForTimeout(400);
  check("« suivant » part vers le lecteur qui joue", ordres.length === 1 && ordres[0].commande === "suivant" && ordres[0].lecteur === etat.lecteur);
  etat.duree = undefined; await avancer(page, 6000, 1000);
  check("sans durée, pas de barre (rien n'est inventé)", await dansToile(page, (r) => r.querySelector(".mini-acc .prog").hidden));
  await capture(page, "vignettes-musique.png");
  await toucher(page, (r) => r.querySelector(".barre .son")); await avancer(page, 1500, 500);
  const p = await dansToile(page, (r) => { const q = r.querySelector(".panneau-son"), x = (s) => q.querySelector(s).getBoundingClientRect(); return { t: q.querySelector(".t span").textContent, premier: q.firstElementChild.className, l: [...q.querySelectorAll(".col")].filter((c) => !c.hidden).map((c) => c.querySelector(".nom").textContent + " " + c.querySelector(".val").textContent), b: [...q.querySelectorAll(".bas button")].map((b) => b.textContent), vide: x(".bas .musique").left - x(".bas .muet").right }; });
  check("le son : l'étiquette en tête, Télé 42, Musique 28", p.t === "Son de la maison" && p.premier === "t" && p.l.join() === "Télé 42,Musique 28", JSON.stringify(p));
  check("Muet à gauche ; Musique et Fermer à droite", p.b.join() === "Muet,Musique,Fermer" && p.vide > 200);
  await capture(page, "vignettes-son.png");
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
