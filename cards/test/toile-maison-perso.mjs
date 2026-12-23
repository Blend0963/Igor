// Essai de la Maison à la main (0.90.2, 1080 × 1920) : modifier, masquer, renommer, « Ajouter », le choix qui reste après
// rechargement ; une scène qui ne se lance qu'une fois ; la rangée de l'accueil à hauteur égale ; la feuille d'options.
//   node cards/test/toile-maison-perso.mjs     (captures maison-modifier.png et maison-options.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, MAISON } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const J = (c) => c.repeat(22);
const maison = {
  ...MAISON,
  pieces: [
    { id: "salon", nom: "Salon", appareils: [
      { entite: "light.salon", nom: "Plafonnier", domaine: "light", etat: "on", onglet: "lumieres", niveau: 60, jetons: { basculer: J("a") } },
      { entite: "light.lampe", nom: "Lampe", domaine: "light", etat: "off", onglet: "lumieres", jetons: { basculer: J("e") } },
      { entite: "light.rose", nom: "Lampe rose", domaine: "light", etat: "on", onglet: "lumieres", niveau: 80, couleur: "#ff69b4", jetons: { basculer: J("f") } },
      { entite: "light.chaud", nom: "Blanc chaud", domaine: "light", etat: "on", onglet: "lumieres", niveau: 60, couleur: "#ffa94d", jetons: { basculer: J("g") } },
    ], groupes: {} },
    { id: "scenes", nom: "Scènes", appareils: [
      { entite: "scene.cinema", nom: "Cinéma", domaine: "scene", etat: "idle", onglet: "lumieres", ligneDefaut: false, jetons: { activer: J("s") } },
      { entite: "scene.garde", nom: "Garde", domaine: "scene", etat: "idle", onglet: "lumieres", ligneDefaut: false, jetons: { activer: J("t") } },
    ], groupes: {} },
    { id: "ambiances", nom: "Ambiances", appareils: [
      { entite: "script.film", nom: "Soirée film", domaine: "script", etat: "off", onglet: "autres", masqueDefaut: true, ligneDefaut: false, jetons: { activer: J("t") } },
    ], groupes: {} },
  ],
};
const { page, site } = await ouvrirMur(browser, { maison, agir: (b) => (b.jeton === J("t")
  // Les réponses RÉELLES de POST /pieces/agir (vitest : pieces/agir-routes.test.ts) : une scène touchée au mur, 200 sans question ; une scène lourde, 200 avec « confirmer ».
  ? [200, { ok: false, confirmer: "Lancer « Garde » ?", nonce: "n".repeat(22) }]
  : [200, { ok: true, etats: [{ entite: "scene.cinema", etat: "scening" }] }]) });
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(600);

// 1. La rangée de l'accueil : mêmes hauteurs, même ligne.
const rangee = await dansToile(page, (r) => [...r.querySelectorAll(".accueil .bas .six > *:not([hidden])")].map((n) => { const b = n.querySelector("button") || n; const x = b.getBoundingClientRect(); return [Math.round(x.top), Math.round(x.height)]; }));
check("Accueil : « Tout éteindre » a la hauteur et la ligne de ses voisines", rangee.length >= 3 && rangee.every((x) => x[1] === rangee[0][1]) && rangee.every((x) => Math.abs(x[0] - rangee[0][0]) <= 1));

const versMaison = async () => { await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison")); await page.waitForTimeout(700); };
await versMaison();
// 1b. Couleur réelle des lampes : rose, blanc chaud, et sans couleur (le jaune d'avant).
check("Lampes : la rose est rose, la blanche n'est pas rose, la lampe sans couleur garde le jaune", await dansToile(page, (r) => { const f = (id) => getComputedStyle(r.querySelector('.app[data-entite="' + id + '"] svg')).color; const s = r.querySelector('.app[data-entite="light.salon"]'); return f("light.rose") === "rgb(255, 105, 180)" && f("light.chaud") !== f("light.rose") && s.style.getPropertyValue("--c") === ""; }));
await capture(page, "maison-couleurs.png");
await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="scenes"]'));
await page.waitForTimeout(500);

// 2. Une scène : trois touchers, un seul lancement, aucune confirmation ni ligne d'état.
check("Maison : les Ambiances (vides) n'ont pas de pilule", !(await dansToile(page, (r) => !!r.querySelector('.piece-tuile[data-piece="ambiances"]'))));
check("Scène : aucune ligne d'état sous son nom", await dansToile(page, (r) => !r.querySelector('.app[data-entite="scene.cinema"] .etat')));
site.agirs.length = 0;
for (let i = 0; i < 3; i++) { await toucher(page, (r) => r.querySelector('.app[data-entite="scene.cinema"] .tuile')); await page.waitForTimeout(80); }
await page.waitForTimeout(500);
check("Scène : trois touchers, un seul lancement, aucune confirmation", site.agirs.length === 1 && (await dansToile(page, (r) => !r.querySelector(".p-confirmer"))));
check("Scène : rien d'affiché au toucher (ni question, ni « Fait. »)", await dansToile(page, (r) => !/Lancer|Confirmer|Fait/.test(r.querySelector(".maison").innerText)));
await capture(page, "scene-sans-confirmation.png");
// Si la route répond « confirmer » (une scène lourde), la toile montre la question : elle n'en ajoute jamais d'elle-même.
await toucher(page, (r) => r.querySelector('.app[data-entite="scene.garde"] .tuile'));
await page.waitForTimeout(500);
check("Scène lourde : la question de la route s'affiche, seulement dans ce cas", await dansToile(page, (r) => /Lancer « Garde » \?/.test(r.querySelector(".maison").innerText)));

// 3. Modifier : renommer, masquer, ajouter.
await toucher(page, (r) => r.querySelector(".maison .m-modif"));
await page.waitForTimeout(600);
check("Modifier : le bouton devient « Terminé », la pilule Ambiances apparaît", await dansToile(page, (r) => r.querySelector(".maison .m-modif").textContent === "Terminé" && !!r.querySelector('.piece-tuile[data-piece="ambiances"]')));
await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="salon"]'));
await page.waitForTimeout(500);
await dansToile(page, (r) => { const c = r.querySelector('input[data-nom="light.lampe"]'); c.value = "Liseuse"; c.dispatchEvent(new Event("change", { bubbles: true })); });
await page.waitForTimeout(600);
await toucher(page, (r) => r.querySelector('.app[data-entite="light.salon"] button[data-action="masquer"]'));
await page.waitForTimeout(600);
check("Modifier : renommée, la lampe s'appelle « Liseuse »", await dansToile(page, (r) => r.querySelector('input[data-nom="light.lampe"]')?.value === "Liseuse"));
check("Modifier : le plafonnier masqué n'est plus une tuile mais figure dans « Ajouter »", await dansToile(page, (r) => !r.querySelector('.app[data-entite="light.salon"]') && !!r.querySelector('.ajouter button[data-ajouter="light.salon"]')));
await capture(page, "maison-modifier.png");
await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="ambiances"]'));
await page.waitForTimeout(500);
await toucher(page, (r) => r.querySelector('.ajouter button[data-ajouter="script.film"]'));
await page.waitForTimeout(600);
check("Ajouter : le script proposé est remis à l'écran", await dansToile(page, (r) => !!r.querySelector('.app[data-entite="script.film"]')));
await toucher(page, (r) => r.querySelector(".maison .m-modif"));
await page.waitForTimeout(500);

// 4. Recharger : le choix reste.
await page.reload();
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(600);
await versMaison();
const noms = await dansToile(page, (r) => [...r.querySelectorAll(".maison .app .nom")].map((n) => n.textContent));
check("Recharger : « Liseuse » reste, le plafonnier reste masqué", noms.includes("Liseuse") && !noms.includes("Plafonnier"));
check("Recharger : les choix sont gardés par le site (un seul réglage)", Object.keys(site.perso).sort().join() === "light.lampe,light.salon,script.film");

// 5. La feuille d'options : jusqu'au bas de l'écran, sans date ni « Lancer » en double.
await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="scenes"]'));
await page.waitForTimeout(500);
const b = await dansToile(page, (r) => { const x = r.querySelector('.app[data-entite="scene.cinema"] .tuile').getBoundingClientRect(); return { x: x.x + x.width / 2, y: x.y + x.height / 2 }; });
await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up();
await page.waitForTimeout(600);
check("Options : la feuille descend jusqu'au bas de l'écran", await dansToile(page, (r) => { const f = r.querySelector(".opt-fond"); return !!f && Math.round(f.getBoundingClientRect().bottom) >= 1920; }));
check("Options : « Lancer » une seule fois, sans date en sous-titre", await dansToile(page, (r) => { const f = r.querySelector(".opt-feuille"); return !!f && f.textContent.split("Lancer").length === 2 && !/\d{4}-\d\d/.test(f.textContent); }));
check("Options : le titre est le nom de la tuile (« Cinéma »), pas celui du serveur", await dansToile(page, (r) => r.querySelector(".opt-tete h3").textContent === "Cinéma"));
await capture(page, "maison-options.png");
check("aucune erreur de la page", !site.erreurs);
await browser.close();
process.exit(bilan() ? 1 : 0);
