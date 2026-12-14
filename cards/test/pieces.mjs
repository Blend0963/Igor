// Essai des pièces d'Igor (contrat v1, docs/pieces-igor.md) sur la vraie page du mur et le vrai paquet :
// le format v1 dans la toile (étiquettes, météo et « Réessayer », appareils ⚡, confirmation d'une action
// lourde, boutons ✦ de suite, question), l'en-tête X-Igor-Pieces, le repli et <igor-composition> sur
// chaque exemple du serveur (server/src/home-mind-server/src/pieces/exemples/).
//   node cards/test/pieces.mjs
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { playwright, check, bilan, ouvrirMur, mode, dansToile, toucher, attendre, capture } from "./toile-banc.mjs";

const ici = path.dirname(fileURLToPath(import.meta.url));
const EXEMPLES = path.resolve(ici, "../../server/src/home-mind-server/src/pieces/exemples");
const { chromium } = playwright();
const browser = await chromium.launch();
const J = (c) => c.padEnd(22, "A").slice(0, 22);

const METEO_OK = { etat: "ok", lieu: { id: "maison", nom: "Maison" }, quand: "maintenant", lieux: [{ id: "maison", nom: "Maison" }],
  meteo: { lieu: "Maison", t: Date.now(), departement: null, maintenant: { temp: 8.2, ressentie: 6, code: 3, jour: true, humidite: 80, ventKmh: 12, rafalesKmh: 30 },
    pluie15: [], heures: [{ t: Date.now() + 3600e3, temp: 9, code: 61, jour: true, pluieProba: 70, pluieMm: 1 }], jours: [], air: null, pollens: null, vigilance: null, sources: ["essai"] } };

// ---------- le format v1 dans la toile ----------
{
  const plan = { v: 1, phrase: "Voici la maison.", niveau: 2, raison: "essai", suite: [
    { id: "b1", libelle: "Et demain ?", genre: "demande", texte: "Et demain ?" },
    { id: "b2", libelle: "Ouvrir le portail", genre: "action", jeton: J("Portail") }], pieces: [
    { id: "pA000000001", type: "meteo", sorte: "native", titre: "Météo · Maison", ref: { lieu: "maison" }, donnees: { etat: "indisponible", lieu: { id: "maison", nom: "Maison" }, quand: "maintenant", lieux: [] } },
    { id: "pA000000002", type: "appareils", sorte: "native", titre: "Lumières", ref: { type: "light" }, donnees: { appareils: [
      { entite: "light.salon", nom: "Salon", etat: "on", domaine: "light", jeton: J("Salon") },
      { entite: "light.cuisine", nom: "Cuisine", etat: "off", domaine: "light" }] } },
    { id: "pA000000003", type: "commandes", sorte: "native", ref: {}, donnees: { lignes: [{ entite: "light.salon", nom: "Salon", service: "light.turn_off", avant: "on", apres: "off", ok: true }] },
      boutons: [{ id: "b3", libelle: "Annuler", genre: "action", jeton: J("Annuler") }], vit_jusqua: Date.now() + 30000 }] };
  const agir = (b) => {
    if (b.jeton === J("Salon")) return [200, { ok: true, etats: [{ entite: "light.salon", etat: "off" }] }];
    if (b.jeton === J("Portail") && !b.confirme) return [200, { ok: false, confirmer: "Ouvrir « Portail » ?" }];
    if (b.jeton === J("Portail")) return [200, { ok: true, message: "C'est ouvert." }];
    return [404, { ok: false, error: "bouton périmé" }];
  };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan }, agir, meteo: METEO_OK, plan: { v: 1, phrase: "Demain : pluie.", niveau: 2, raison: "essai", pieces: [], suite: [] } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(1200);
  check("toile : trois cadres meteo, appareils, commandes", (await dansToile(page, (r) => [...r.querySelectorAll(".pile .piece")].map((p) => p.dataset.type).join(","))) === "meteo,appareils,commandes");
  check("toile : étiquettes « native » et titres du serveur", (await dansToile(page, (r) => [...r.querySelectorAll(".piece .badge")].map((b) => b.textContent).join(","))) === "native,native,native"
    && (await dansToile(page, (r) => r.querySelector(".piece .titre").textContent)) === "Météo · Maison");
  const dans = (type, f) => dansToile(page, `(r) => { const c = r.querySelector(".piece[data-type=${type}] .contenu > *").shadowRoot; return (${f})(c); }`);
  check("météo indisponible : « La météo ne répond pas » et « Réessayer »", (await dans("meteo", "(c) => c.textContent")).includes("La météo ne répond pas"));
  await toucher(page, (r) => [...r.querySelector(".piece[data-type=meteo] .contenu > *").shadowRoot.querySelectorAll("button")].find((b) => b.textContent === "Réessayer"));
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".piece[data-type=meteo] .contenu > *").shadowRoot.textContent.includes("8°"));
  check("Réessayer : GET …/toile/meteo?lieu=maison, puis 8° couvert", site.meteos[0] === "maison" && /8°\s*couvert/.test(await dans("meteo", "(c) => c.textContent")));
  // Appareil ⚡ : le jeton part, l'état revient.
  await toucher(page, (r) => r.querySelector(".piece[data-type=appareils] .contenu > *").shadowRoot.querySelector("button"));
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".piece[data-type=appareils] .contenu > *").shadowRoot.querySelector("button").textContent === "éteint");
  check("appareil touché : POST /pieces/agir {jeton} avec X-Igor-Site", site.agirs.length === 1 && site.agirs[0][0].jeton === J("Salon") && site.agirs[0][1] === "1" && !("confirme" in site.agirs[0][0]));
  check("appareil touché : l'état relu s'affiche (éteint)", (await dans("appareils", "(c) => c.querySelector('button').textContent")) === "éteint");
  check("appareil sans jeton : pas de bouton", (await dans("appareils", "(c) => c.querySelectorAll('button').length")) === 1);
  check("commandes : la ligne et le bouton « Annuler » du cadre", (await dans("commandes", "(c) => c.textContent")).includes("allumé → éteint")
    && (await dansToile(page, (r) => r.querySelector(".piece[data-type=commandes] .p-boutons button").textContent)) === "Annuler");
  // Action lourde : la question, puis le même jeton avec confirme: true.
  await toucher(page, (r) => [...r.querySelectorAll(".suite button")].find((b) => b.textContent === "Ouvrir le portail"));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".suite .p-confirmer"));
  check("action lourde : « Ouvrir « Portail » ? » est demandé, rien n'est fait", (await dansToile(page, (r) => r.querySelector(".suite .p-confirmer").textContent)).includes("Ouvrir « Portail » ?") && site.agirs.length === 2);
  await toucher(page, (r) => r.querySelector(".suite .p-confirmer button.oui"));
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".suite .p-etat").textContent === "C'est ouvert.");
  check("Confirmer : le même jeton repart avec confirme: true", site.agirs.length === 3 && site.agirs[2][0].jeton === J("Portail") && site.agirs[2][0].confirme === true);
  check("Confirmer : aucun texte de succès (seuls les échecs parlent), l'action est partie", (await dansToile(page, (r) => r.querySelector(".suite .p-etat").textContent)) === "" && site.agirs.length >= 1);
  await capture(page, "pieces-toile.png");
  // ✦ demande : le texte part comme une question, avec X-Igor-Pieces.
  await toucher(page, (r) => [...r.querySelectorAll(".suite button")].find((b) => b.textContent === "Et demain ?"));
  await attendre(page, () => true, 200);
  await page.waitForTimeout(800);
  const h = site.entetes[0] || {};
  const types = String(h["x-igor-pieces"] || "").split(",");
  check("✦ « Et demain ? » part à /toile/demander", site.demandes.length === 1 && site.demandes[0].question === "Et demain ?");
  check("X-Igor-Pieces annonce les types dessinés", ["meteo", "question", "appareils", "commandes", "formulaire", "graphique-valeurs", "texte", "vignette", "tableau"].every((t) => types.includes(t)) && !types.includes("carte") && types.includes("explorer") && types.includes("passages"));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ---------- la question, le repli, l'injection ----------
{
  const plan = { v: 1, phrase: "Quelle lampe ?", niveau: 2, raison: "essai", suite: [], question: "pQ000000001", pieces: [
    { id: "pQ000000001", type: "question", sorte: "question", ref: { question: "Quelle lampe ?", choix: [{ texte: "Salon" }, { texte: "Cuisine", detail: "au-dessus de l'évier" }] }, donnees: {}, vit_jusqua: Date.now() + 60000 },
    { id: "pQ000000002", type: "plan-de-vol", sorte: "native", titre: "<b>Morceau</b>", ref: {}, donnees: {} },
    { id: "pQ000000003", type: "texte", sorte: "composee", ref: { titre: "Note", corps: "<img src=x onerror=\"window.__pwn=1\"> bonjour" }, donnees: {} }] };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan }, plan: { v: 1, phrase: "C'est allumé.", niveau: 2, raison: "essai", pieces: [], suite: [] } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(1000);
  check("question : étiquette « question » (ambre), les deux choix", (await dansToile(page, (r) => r.querySelector(".piece[data-type=question] .badge").textContent)) === "question"
    && (await dansToile(page, (r) => r.querySelector(".piece[data-type=question] .contenu > *").shadowRoot.querySelectorAll(".choix button").length)) === 2);
  check("repli : « Cette pièce n'existe pas encore ici », le titre en texte", (await dansToile(page, (r) => r.querySelector(".piece[data-type=plan-de-vol] .contenu > *").shadowRoot.textContent)).includes("Cette pièce n'existe pas encore ici (« <b>Morceau</b> »)"));
  check("texte : le balisage du modèle reste du texte", (await dansToile(page, (r) => r.querySelector(".piece[data-type=texte] .contenu > *").shadowRoot.querySelector(".defile").textContent)).startsWith("<img") && !(await page.evaluate(() => window.__pwn)));
  await toucher(page, (r) => [...r.querySelector(".piece[data-type=question] .contenu > *").shadowRoot.querySelectorAll(".choix button")].find((b) => b.textContent.startsWith("Cuisine")));
  await page.waitForTimeout(800);
  check("question : toucher « Cuisine » l'envoie comme la réponse", site.demandes.length === 1 && site.demandes[0].question === "Cuisine");
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ---------- <igor-composition> : chaque exemple du serveur ----------
{
  const exemples = readdirSync(EXEMPLES).filter((f) => f.endsWith(".json")).sort().map((f) => [f, JSON.parse(readFileSync(path.join(EXEMPLES, f), "utf8"))]);
  const { page, site, context } = await ouvrirMur(browser, {});
  await attendre(page, () => !!window.IgorPieces);
  const r = await page.evaluate((liste) => {
    document.querySelector("igor-toile").remove();
    document.body.style.cssText = "overflow:auto;height:auto;padding:16px;background:#131211";
    document.documentElement.style.cssText = "overflow:auto;height:auto";
    const envoyes = [];
    return liste.map(([nom, c]) => {
      const e = document.createElement("igor-composition");
      document.body.appendChild(e);
      e.setComposition(c, { envoyer: (t) => envoyes.push(t), agir: "/site/app/mur/api/pieces/agir", meteo: (l) => "/site/app/mur/api/toile/meteo?lieu=" + l });
      const cadres = [...e.shadowRoot.querySelectorAll(".cadre")];
      return { nom, pieces: c.pieces.length, cadres: cadres.length, absentes: cadres.filter((x) => x.querySelector("igor-piece-absente")).map((x) => x.dataset.type) };
    });
  }, exemples);
  for (const x of r) {
    // L'explorer est désormais une pièce native du mur (piece-explorer.js) : plus aucun repli.
    const attendu = [];
    check(`exemple ${x.nom} : ${x.pieces} pièce(s) dessinée(s)`, x.cadres === x.pieces && JSON.stringify(x.absentes) === JSON.stringify(attendu));
  }
  await page.setViewportSize({ width: 520, height: 1900 });
  await page.waitForTimeout(800);
  await capture(page, "pieces-exemples.png");
  check("exemples : aucune erreur de la page", !site.erreurs);
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
