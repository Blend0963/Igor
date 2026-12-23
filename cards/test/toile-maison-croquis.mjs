// Essai de la Maison du mur dans la disposition du croquis 175 (planche C) : les tuiles disent l'état vrai (teinte,
// vitesse, position, batterie, source, avancement), et ne disent rien de ce que le site ne sait pas.
//   node cards/test/toile-maison-croquis.mjs
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const J = (c) => c.repeat(22);
const A = (entite, nom, etat, onglet, x = {}) => ({ entite, nom, domaine: entite.split(".")[0], etat, onglet, options: "reglages", jetons: { basculer: J("a") }, ...x });
const maison = { pieces: [
  { id: "salon", nom: "Salon", temperature: 21.4, groupes: { lumieresEteindre: J("q") }, appareils: [
    A("media_player.p", "Vidéoprojecteur", "on", "tele", { source: "HDMI 1", options: "source", jetons: { eteindre: J("e") } }),
    A("cover.v", "Volet", "open", "volets", { niveau: 65, jetons: { ouvrir: J("o"), fermer: J("f") } }),
    A("light.plafonnier", "Plafonnier", "on", "lumieres", { niveau: 62, couleur: "#ffb05c", teinte: "blanc chaud" }),
    A("light.lampe", "Lampe", "off", "lumieres"),
    A("light.muette", "Applique", "on", "lumieres"),
    A("vacuum.a", "Aspirateur", "docked", "autres", { niveau: 100, jetons: { demarrer: J("d") } }),
    A("fan.v", "Ventilateur", "on", "autres", { niveau: 50 }),
    A("lock.e", "Porte", "locked", "securite", { jetons: { deverrouiller: J("k") } }),
    A("media_player.e", "Enceinte", "playing", "tele", { niveau: 42, joue: "Un morceau · Un groupe", avancement: { position: 50, duree: 200 }, jetons: { lecture: J("l") } }),
    A("media_player.f", "Radio", "playing", "tele", { niveau: 20, jetons: { lecture: J("m") } }),
  ] },
  { id: "garage", nom: "Garage", groupes: {}, appareils: [A("cover.g", "Volet du garage", "closed", "volets", { niveau: 0 })] },
] };
const { page, site } = await ouvrirMur(browser, { maison, horloge: new Date("2026-12-21T19:32:00"), agir: () => [200, { ok: true }] });
await page.clock.runFor(1500);
await attendre(page, () => !!document.querySelector("igor-toile"));
await toucher(page, (r) => r.querySelector(".barre .maison"));
for (let i = 0; i < 3; i++) { await page.clock.runFor(1000); await page.waitForTimeout(300); }
const etats = () => dansToile(page, (r) => Object.fromEntries([...r.querySelectorAll(".pan.maison .liste .app")].map((a) => [a.dataset.entite, (a.querySelector(".etat") || {}).textContent || ""])));
const e = await etats();
check("Lumières : lampes, ventilateur, volet, aspirateur, dans cet ordre", Object.keys(e).join() === "light.plafonnier,light.lampe,light.muette,fan.v,cover.v,vacuum.a");
check("l'état est dit comme au croquis", e["light.plafonnier"] === "62 % · blanc chaud" && e["light.lampe"] === "éteinte" && e["fan.v"] === "vitesse 50 %" && e["cover.v"] === "ouvert à 65 %" && e["vacuum.a"] === "à la base · 100 %");
check("rien d'inventé : une lampe sans niveau ni couleur est seulement « allumée », sans barre", e["light.muette"] === "allumée" && await dansToile(page, (r) => !r.querySelector('.app[data-entite="light.muette"] .jauge') && !r.querySelector('.app[data-entite="light.lampe"] .jauge')));
check("la barre d'intensité vaut le niveau", await dansToile(page, (r) => r.querySelector('.app[data-entite="light.plafonnier"] .jauge i').style.transform === "scaleX(0.62)"));
check("trois colonnes, des tuiles de 190 px", await dansToile(page, (r) => { const t = [...r.querySelectorAll(".pan.maison .liste .app")].map((a) => a.getBoundingClientRect()); return Math.abs(t[0].top - t[2].top) < 1 && t[3].top > t[0].bottom && t.every((x) => x.height >= 190 && x.height < 200); }));
check("le résumé : lumières, en lecture, température, volet", (await dansToile(page, (r) => r.querySelector(".pan.maison .resume").textContent)) === "2 lumières allumées · 2 lectures · 21,4° · 1 volet ouvert");
check("les pictogrammes sont au trait, le titre n'en a plus", await dansToile(page, (r) => [...r.querySelectorAll(".pan.maison .liste .app svg")].every((s) => s.classList.contains("i-t")) && !r.querySelector(".pan.maison .m-tete svg")));
check("les gestes de groupe restent, sous les tuiles", await dansToile(page, (r) => { const g = r.querySelector(".pan.maison .groupes"), l = r.querySelector(".pan.maison .liste"); return /Tout éteindre/.test(g.textContent) && g.getBoundingClientRect().top >= l.getBoundingClientRect().bottom; }));
check("la sécurité garde son onglet", await dansToile(page, (r) => !!r.querySelector('.pan.maison .onglets [data-onglet="securite"]')));

await toucher(page, (r) => r.querySelector('.pan.maison .onglets [data-onglet="tele"]'));
await page.clock.runFor(500); await page.waitForTimeout(300);
const t = await etats();
check("Télé et son : la source du projecteur, le morceau et le volume de l'enceinte", t["media_player.p"] === "allumé · HDMI 1" && t["media_player.e"] === "Un morceau · Un groupe · 42 %");
const part = () => dansToile(page, (r) => Number(/scaleX\(([\d.]+)\)/.exec(r.querySelector('.app[data-entite="media_player.e"] .prog i').style.transform)[1]));
const a = await part(); await page.clock.runFor(10000); const b = await part();
check("l'avancement du morceau avance entre deux lectures", a >= 0.25 && b > a && b < 0.45);
check("un lecteur sans position ni durée n'a pas de barre", await dansToile(page, (r) => !r.querySelector('.app[data-entite="media_player.f"] .prog')));
site.agirs.length = 0;
await toucher(page, (r) => [...r.querySelectorAll('.app[data-entite="media_player.p"] .cmd button')].find((x) => x.textContent === "Éteindre"));
await page.waitForTimeout(300);
check("« Éteindre » du projecteur envoie son jeton au premier toucher", site.agirs.length === 1 && site.agirs[0][0].jeton === J("e"));

await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="garage"]'));
await page.clock.runFor(500); await page.waitForTimeout(400);
check("une pièce sans lampe garde son onglet d'origine ; pas de température inventée", await dansToile(page, (r) => !!r.querySelector('.app[data-entite="cover.g"]') && !/°/.test(r.querySelector(".pan.maison .resume").textContent)));
check("aucune erreur de la page", !site.erreurs);
await browser.close();
process.exit(bilan() ? 1 : 0);
