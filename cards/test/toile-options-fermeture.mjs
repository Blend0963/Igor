// Essai de la feuille d'options du mur (21 décembre) : sans geste, elle se ferme d'elle-même et le mur revient à ses
// boutons ; un geste dans la feuille repousse l'échéance. Le site est simulé (noms génériques).
//   node cards/test/toile-options-fermeture.mjs
import path from "node:path";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, centre, attendre, SORTIE } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const DOSSIER = process.env.CAPTURES || SORTIE;
const capture = (page, nom) => page.screenshot({ path: path.join(DOSSIER, nom) });
const glisser = async (page, x1, y1, x2, y2) => { await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(400); };
const J = (c) => c.repeat(22);

const maison = {
  pieces: [
    { id: "salon", nom: "Salon", appareils: [
      { entite: "light.bandeau", nom: "Bandeau", domaine: "light", etat: "on", onglet: "lumieres", niveau: 60, options: "reglages", jetons: { basculer: J("a"), n30: J("b"), n60: J("c"), n100: J("d") } },
      { entite: "media_player.projecteur", nom: "Vidéoprojecteur", domaine: "media_player", etat: "on", onglet: "tele", options: "source", jetons: { eteindre: J("e") } },
      { entite: "media_player.console", nom: "Console de jeu", domaine: "media_player", etat: "on", onglet: "tele", joue: "Un jeu de course", jetons: {} },
      { entite: "media_player.enceinte", nom: "Enceinte", domaine: "media_player", etat: "playing", onglet: "tele", niveau: 42, options: "reglages", joue: "Un morceau · Un groupe", jetons: { eteindre: J("f"), lecture: J("g"), plus: J("h"), moins: J("i") } },
    ], groupes: {} },
  ],
};
const OPTIONS = {
  "light.bandeau": { entite: "light.bandeau", titre: "Bandeau", etat: "on", faits: [], groupes: [
    { genre: "boutons", libelle: "Lumière", boutons: [{ libelle: "Allumer", jeton: J("A"), choisi: true }, { libelle: "Éteindre", jeton: J("B") }] },
    { genre: "curseur", libelle: "Intensité", min: 1, max: 100, pas: 1, valeur: 60, unite: "%", jeton: J("C") },
    { genre: "curseur", libelle: "Chaleur du blanc", min: 2200, max: 6000, pas: 50, valeur: 3000, unite: "K", jeton: J("D") },
    { genre: "couleurs", libelle: "Couleur", couleurs: [[255, 255, 255], [255, 197, 143], [255, 120, 80], [255, 60, 60], [255, 90, 200], [150, 100, 255], [70, 130, 255], [70, 220, 230], [90, 220, 120], [230, 220, 80]], jeton: J("E") },
    { genre: "boutons", libelle: "Effet", boutons: ["Arc-en-ciel", "Respiration", "Bougie", "Feu de cheminée", "Aurore", "Clignotement lent"].map((x, i) => ({ libelle: x, jeton: J(String.fromCharCode(70 + i)) })) },
  ] },
  "media_player.projecteur": { entite: "media_player.projecteur", titre: "Vidéoprojecteur", etat: "on", faits: [], groupes: [
    { genre: "boutons", libelle: "Appareil", boutons: [{ libelle: "Allumer", jeton: J("P"), choisi: true }, { libelle: "Éteindre", jeton: J("Q") }] },
    { genre: "boutons", libelle: "Source", boutons: ["HDMI 1 · Lecteur de salon", "HDMI 2 · Console", "HDMI 3", "Ordinateur (VGA)", "Vidéo composite", "Réseau", "USB", "Miroir sans fil"].map((x, i) => ({ libelle: x, jeton: J(String.fromCharCode(97 + i)), ...(i === 1 ? { choisi: true } : {}) })) },
  ] },
  "media_player.enceinte": { entite: "media_player.enceinte", titre: "Enceinte", etat: "playing", faits: [{ libelle: "Titre", valeur: "Un morceau" }, { libelle: "Artiste", valeur: "Un groupe" }], groupes: [
    { genre: "boutons", libelle: "Lecture", boutons: [{ libelle: "Précédent", jeton: J("R") }, { libelle: "Pause", jeton: J("S"), choisi: true }, { libelle: "Suivant", jeton: J("T") }] },
    { genre: "curseur", libelle: "Volume", min: 0, max: 100, pas: 1, valeur: 42, unite: "%", diviseur: 100, jeton: J("U") },
    { genre: "choix", libelle: "Mode", jeton: J("V"), choix: [{ libelle: "Musique", valeur: "musique", choisi: true }, { libelle: "Film", valeur: "film", choisi: false }, { libelle: "Voix", valeur: "voix", choisi: false }] },
  ] },
};
let lectures = 0, perime = true;
const routes = (chemin, m, corps, url) => {
  if (chemin === "/toile/options" && m === "GET") {
    lectures++;
    const o = OPTIONS[url.searchParams.get("e")];
    // Après un « bouton périmé », la feuille relue donne un jeton neuf au volume.
    if (o && o.entite === "media_player.enceinte" && !perime) return [200, { options: { ...o, groupes: o.groupes.map((g) => (g.libelle === "Volume" ? { ...g, jeton: J("W") } : g)) } }];
    return o ? [200, { options: o }] : [404, { error: "appareil inconnu" }];
  }
  return undefined;
};
const agir = (b) => {
  if (b.jeton === J("U") && perime) { perime = false; return [404, { ok: false, error: "bouton périmé" }]; }
  return [200, { ok: true, etats: [] }];
};
const { page, site } = await ouvrirMur(browser, { maison, routes, agir });
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(500);
await glisser(page, 200, 900, 900, 880);
await page.waitForTimeout(500);
await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="salon"]'));
await page.waitForTimeout(300);
await toucher(page, (r) => r.querySelector('.pan.maison .onglets button[data-onglet="tele"]'));
await page.waitForTimeout(300);

// Délai raccourci pour l'essai (20 s sur le mur).
await page.evaluate(() => { document.querySelector("igor-toile").optionsInactifMs = 1500; });
await toucher(page, (r) => r.querySelector('.app[data-entite="media_player.projecteur"] .tuile'));
await page.waitForTimeout(200);
await toucher(page, (r) => [...r.querySelectorAll('.app[data-entite="media_player.projecteur"] button')].find((b) => /Source/.test(b.textContent)));
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".opt-feuille .opt-groupe"));
await page.waitForTimeout(1000);
await toucher(page, (r) => r.querySelector(".opt-feuille .opt-tete .t"));
await page.waitForTimeout(1000);
check("un geste dans la feuille la garde ouverte", await dansToile(page, (r) => !!r.querySelector(".opt-feuille")));
await page.waitForTimeout(1200);
check("sans geste, la feuille se ferme d'elle-même", await dansToile(page, (r) => !r.querySelector(".opt-feuille")));
check("le mur revient à ses boutons (la Maison est toujours là)", await dansToile(page, (r) => !!r.querySelector('.app[data-entite="media_player.projecteur"]')));
check("aucune erreur de la page", !site.erreurs);
await browser.close();
process.exit(bilan() ? 1 : 0);
