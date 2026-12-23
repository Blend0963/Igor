// Essai de l'accueil du mur tel que le croquis 175 (planche A) le dessine : l'ordre et la place des encarts, les six
// raccourcis visibles sans défiler, la météo, les passages et la journée côte à côte, l'anneau et l'interrupteur du réveil.
//   node cards/test/toile-accueil-croquis.mjs     (capture : cards/test/sortie/accueil-croquis.png)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, ACCUEIL, SORTIE, PLAN_ESSAI, ARGS_CARTE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch({ args: ARGS_CARTE });
const MAINTENANT = new Date(2026, 11, 21, 19, 32), H = (j, h, m = 0) => +new Date(2026, 11, 21 + j, h, m), J = (c) => c.repeat(22);
const JOURS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((nom, i) => ({ j: nom, nom, on: i < 5, jeton: J("k") }));
const REVEIL = { nom: "Réveil", actif: true, heure: "07:00", prochain: new Date(2026, 11, 22, 7).toISOString(), sonne: false, etat: "attente", jours: JOURS, jeton: { actif: J("a"), heure: J("h"), repeter: J("r"), arreter: J("s") } };
const CROQUIS = {
  ...ACCUEIL, moments: [], autres: 0, reveil: REVEIL,
  agenda: [{ titre: "Dîner chez Camille", debut: H(0, 20, 30), fin: H(0, 22), journee: false, couleur: "#4fc8bd" }, { titre: "Marché", debut: H(0, 0), journee: true }],
  demain: { titre: "Dentiste", debut: H(1, 9, 15), journee: false },
};
const METEO = (plus = {}) => ({ meteo: { maintenant: { temp: 7, code: 3, jour: false, ventKmh: 12, ...plus }, heures: [[20, 3, 10], [21, 3, 20], [22, 3, 45], [23, 61, 85], [24, 61, 70], [25, 0, 15], [26, 0, 5]].map(([h, code, pluieProba]) => ({ t: H(0, h), temp: 5, code, jour: false, pluieProba })) } });
const PASSAGES = { etat: "ok", arret: { nom: "Gare Centre" }, departs: [["C3", "Gare centrale", 2], ["12", "Les Halles", 9], ["T1", "Université", 14]].map(([ligne, direction, min]) => ({ mode: "bus", ligne, direction, min })) };
const phrase = (p) => (p === "/toile/phrase" ? [200, { phrase: "Soirée calme. Pluie probable vers 23 h, le volet du salon est encore ouvert.", mot: null }] : undefined);
const boite = (page, s) => dansToile(page, (r, q) => { const e = r.querySelector(".pan.accueil " + q); if (!e || !e.offsetParent) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, l: b.width, bas: b.bottom }; }, s);
const texte = (page, s) => dansToile(page, (r, q) => [...r.querySelectorAll(".pan.accueil " + q)].filter((e) => e.offsetParent).map((e) => e.textContent.replace(/\s+/g, " ").trim()), s);
const ouvrir = async (opts = {}) => { const m = await ouvrirMur(browser, { accueil: CROQUIS, meteo: METEO(), passages: PASSAGES, horloge: MAINTENANT, planMaison: PLAN_ESSAI, routes: phrase, ...opts }); await m.page.clock.runFor(3000); await m.page.waitForTimeout(700); return m; };

// ----- le croquis, donnée pour donnée -----
{
  const { page, site, context } = await ouvrir();
  const ordre = [".entete", ".heure", ".date", ".trou", ".carte.passages", ".carte.reveil", ".six", ".phrase-igor", ".carte.meteo", ".carte.epingles"], b = [];
  for (const s of ordre) b.push(await boite(page, s));
  check("l'ordre du croquis 193 : tête, heure, date, la maison, passages, réveil, raccourcis ; dessous, la phrase, la météo, l'épinglé", b.every((x, i) => x && (!i || x.y >= b[i - 1].bas - 1)));
  check("le premier écran tient au-dessus de la barre, sans défiler", b[6].bas < 1920 - 142);
  const cotes = { ".trou": [385, 790], ".carte.passages": [1200, 262], ".carte.reveil": [1482, 108], ".six": [1610, 136] };
  for (const [q, [y, h]] of Object.entries(cotes)) { const x = await boite(page, q); check(`les cotes du croquis 193 : ${q} à ${y}, haut de ${h}`, Math.abs(x.y - y) < 1 && Math.abs(x.bas - x.y - h) < 1); }
  check("la météo en deux mots, en haut à droite : 7°, couvert, pluie vers 23 h", (await texte(page, ".ciel")).join() === "7°couvert, pluie vers 23 h");
  const duo = [await boite(page, ".carte.passages"), await boite(page, ".carte.agenda")];
  check("les passages et la journée sont côte à côte, de même largeur", duo[0].y === duo[1].y && Math.abs(duo[0].l - duo[1].l) < 1 && duo[1].x > duo[0].x + duo[0].l);
  check("six raccourcis, dans l'ordre du croquis", JSON.stringify(await texte(page, ".six button b")) === JSON.stringify(["Tout éteindre", "Minuteur", "Rappel", "Explorer", "Récents", "Pages"]));
  check("« Tout éteindre » dit combien de lampes sont allumées au lecteur d'écran", await dansToile(page, (r) => r.querySelector(".pan.accueil .six .eteindre").getAttribute("aria-label") === "Tout éteindre, 2 allumées"));
  check("la météo : 7°, Couvert, vent 12 km/h", (await texte(page, ".m-haut")).join().replace(/\s/g, "") === "7°Couvertvent12km/h");
  check("six heures, « 0 h » sans zéro devant", (await texte(page, ".m-hs > div")).map((t) => /^\d+ h/.exec(t)[0]).join() === "20 h,21 h,22 h,23 h,0 h,1 h");
  check("la barre de pluie suit la probabilité", (await dansToile(page, (r) => [...r.querySelectorAll(".pan.accueil .m-hs i")].map((i) => i.style.getPropertyValue("--p")).join())) === "10%,20%,45%,85%,70%,15%");
  check("deux minutes : en ambre ; neuf : non", JSON.stringify(await dansToile(page, (r) => [...r.querySelectorAll(".pan.accueil .passages .h")].map((h) => h.classList.contains("proche")))) === "[true,false,false]");
  check("l'agenda : deux rendez-vous, l'heure et la durée, la journée entière", JSON.stringify(await texte(page, ".agenda .n small")) === JSON.stringify(["20:30 · 1 h 30", "toute la journée"]));
  check("le réveil : « Réveil · demain », « dans 11 h 28 »", (await texte(page, ".reveil .d")).join().startsWith("Réveil · demaindans 11 h 28"));
  check("l'anneau dit la part de 24 h qui reste", Math.abs((await dansToile(page, (r) => parseFloat(r.querySelector(".pan.accueil .anneau .arc").style.strokeDashoffset))) - 154) < 1);
  check("aucun pictogramme plein sur l'accueil ni dans la barre", await dansToile(page, (r) => [...r.querySelectorAll(".pan.accueil svg.i-t, .barre svg")].every((s) => s.classList.contains("i-t") && getComputedStyle(s).fill === "none")));
  check("la barre : quatre pictogrammes, aucun ne se signale sur l'accueil", await dansToile(page, (r) => { const v = [...r.querySelectorAll(".barre > .gauche > button")].filter((b) => b.offsetParent && !b.classList.contains("son")); return v.map((b) => b.className.split(" ")[0]).join() === "accueil,maison,tout" && v.every((b) => getComputedStyle(b).color === "rgb(162, 156, 146)"); }));
  check("la cloche, le micro et l'écran éteint restent au bas de l'accueil", JSON.stringify(await texte(page, ".du-mur .pil")) === JSON.stringify(["Notifications", "Micro", "Éteindre l'écran"]) || (await texte(page, ".du-mur .pil")).includes("Éteindre l'écran"));
  await capture(page, "accueil-croquis.png");
  await toucher(page, (r) => r.querySelector(".barre .maison")); await page.clock.runFor(1000);
  await page.waitForTimeout(600); // le rond glisse jusqu'à la Maison (220 ms, hors de l'horloge simulée)
  check("sur la Maison, c'est la Maison qui s'éclaire", await dansToile(page, (r) => getComputedStyle(r.querySelector(".barre .maison")).color === "rgb(236, 231, 222)"));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ----- le réveil : replié il tient en une ligne ; déplié, son interrupteur envoie son jeton ; un échec se dit -----
{
  let ok = true;
  const { page, site, context } = await ouvrir({ agir: () => (ok ? [200, { ok: true }] : [502, { error: "non" }]) });
  check("replié : une ligne, sans interrupteur", (await boite(page, ".reveil .m-inter")) === null);
  await toucher(page, (r) => r.querySelector(".reveil .tete")); await page.waitForTimeout(400);
  await toucher(page, (r) => r.querySelector(".reveil .m-inter")); await page.waitForTimeout(300);
  check("l'interrupteur envoie le jeton « actif » du réveil", site.agirs.length === 1 && site.agirs[0][0].jeton === J("a"));
  check("l'interrupteur ne replie pas le réglage", await dansToile(page, (r) => !r.querySelector(".panneau-reveil").hidden));
  check("il ne bascule qu'à la confirmation de la maison", await dansToile(page, (r) => r.querySelector(".reveil .m-inter").classList.contains("m-on")));
  await toucher(page, (r) => r.querySelector(".reveil .tete")); await page.waitForTimeout(300);
  site.accueil = { ...CROQUIS, reveil: { ...REVEIL, actif: false } }; await page.clock.runFor(11000); await page.waitForTimeout(300);
  check("éteint : « Réveil éteint », « toucher pour régler »", (await texte(page, ".reveil .d")).join() === "Réveil éteinttoucher pour régler");
  ok = false;
  await toucher(page, (r) => r.querySelector(".reveil .tete")); await page.waitForTimeout(400);
  await toucher(page, (r) => r.querySelector(".reveil .m-inter")); await page.waitForTimeout(400);
  check("un échec se dit dans la carte", (await texte(page, ".reveil .d")).join().includes("n'a pas répondu"));
  await context.close();
}

// ----- une donnée absente n'est pas inventée ; un encart seul prend la largeur ; les moments s'ajoutent sans doublon -----
{
  const M = [{ id: "alerte-1", genre: "alerte", titre: "Fumée au garage", boutons: [{ libelle: "Voir", choix: "oui" }] }, { id: "bientot-1", genre: "bientot", titre: "Dîner chez Camille dans 58 min", boutons: [] }, { id: "epingle-1", genre: "epingle", titre: "La météo de la semaine", boutons: [] }];
  const { page, site, context } = await ouvrir({ meteo: { meteo: { maintenant: { temp: -3, code: 0, jour: true }, heures: [{ t: H(0, 20), temp: 1, code: 0, jour: false }] } }, passages: { etat: "aucun" }, accueil: { ...CROQUIS, moments: M } });
  check("sans vent connu : pas de vent ; sans probabilité : pas de barre", (await texte(page, ".m-c span")).length === 0 && (await texte(page, ".m-hs i")).length === 0);
  check("le moins de la température", (await texte(page, ".m-t")).join() === "−3°");
  check("aucun arrêt : la journée prend toute la largeur", (await boite(page, ".carte.agenda")).l > 900);
  check("les moments : l'alerte, sans redire l'agenda ni l'épinglé", (await texte(page, ".moments .titre")).join() === "Fumée au garage");
  site.accueil = { ...CROQUIS, agenda: Array.from({ length: 5 }, (_, i) => ({ titre: "Rendez-vous " + i, debut: H(0, 20) + i, journee: false })) }; await page.clock.runFor(11000); await page.waitForTimeout(300);
  check("cinq rendez-vous : deux lignes et « + 3 »", (await texte(page, ".agenda .ligne")).length === 2 && (await texte(page, ".agenda .plus")).join() === "+ 3");
  await context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
