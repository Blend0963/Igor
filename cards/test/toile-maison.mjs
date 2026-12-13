// Essai de la Maison simplifiée du mur (1080 × 1920) : une tuile par pièce, ses commandes en grand, et l'onglet
// « Réseau et home lab » (une phrase, huit tuiles au plus, trois demandes prêtes). Le site est simulé (noms génériques).
//   node cards/test/toile-maison.mjs     (capture maison-simple.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, MAISON } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const glisser = async (page, x1, y1, x2, y2) => { await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(400); };

const MACHINES = Array.from({ length: 12 }, (_, i) => ({ id: "m" + i, nom: "Machine " + (i + 1), etat: i % 3 === 2 ? "arret" : "marche", maj: i === 4, resume: i % 3 === 2 ? "Arrêtée" : "En marche", details: [] }));
const maison = { ...MAISON, reseau: { id: "reseau", nom: "Réseau et home lab", appareils: [], groupes: {}, synthese: "12 machines, 4 arrêtées.", machines: MACHINES } };
const { page, site } = await ouvrirMur(browser, { maison });
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(500);
await glisser(page, 200, 900, 900, 880);
await page.waitForTimeout(500);

const racine = await dansToile(page, (r) => [...r.querySelectorAll(".pan.maison .piece-tuile")].map((t) => t.textContent));
check("Maison : une tuile par pièce, plus le réseau", racine.length === 3);
check("Maison : chaque tuile a un texte et un résumé", racine.every((t) => t.trim().length > 4));
check("Maison : le résumé du salon dit ses lumières, son volet et sa télé", racine[0].includes("1 lumière allumée") && racine[0].includes("1 volet ouvert") && racine[0].includes("en lecture"));
check("Maison : les tuiles font 56 px au moins", await dansToile(page, (r) => [...r.querySelectorAll(".pan.maison .piece-tuile")].every((t) => t.getBoundingClientRect().height >= 56)));
await capture(page, "maison-simple.png");

await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="salon"]'));
await page.waitForTimeout(300);
check("une pièce touchée : ses commandes en grand, le Plafonnier se commande", await dansToile(page, (r) => { const b = [...r.querySelectorAll('.app[data-entite="light.salon"] button')]; return b.length >= 3 && b.every((x) => x.getBoundingClientRect().height >= 64); }));
check("une pièce ouverte : les tuiles sont cachées, « ‹ Maison » revient", await dansToile(page, (r) => r.querySelector(".pan.maison .pieces").hidden && !!r.querySelector(".pan.maison .retour button")));
await toucher(page, (r) => r.querySelector(".pan.maison .retour button"));
await page.waitForTimeout(200);
check("retour : les tuiles reviennent", await dansToile(page, (r) => !r.querySelector(".pan.maison .pieces").hidden));

await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="reseau"]'));
await page.waitForTimeout(400);
check("Réseau : 12 machines, huit tuiles au plus", (await dansToile(page, (r) => r.querySelectorAll(".pan.maison .machine").length)) === 8);
check("Réseau : une phrase", await dansToile(page, (r) => /12 machines, 4 arrêtées/.test(r.querySelector(".pan.maison .synthese").textContent)));
check("Réseau : les trois demandes prêtes", (await dansToile(page, (r) => [...r.querySelectorAll(".pan.maison .demandes button")].map((b) => b.textContent))).join("|") === "Les machines|Le schéma réseau|Ce qui consomme");
check("Réseau : aucune tuile ni bouton sans texte", await dansToile(page, (r) => [...r.querySelectorAll(".pan.maison .machine, .pan.maison button")].every((b) => b.textContent.trim().length > 0)));
check("Réseau : on dit combien d'autres machines il y a", await dansToile(page, (r) => /et 4 autres/.test(r.querySelector(".pan.maison .reste").textContent)));
await capture(page, "maison-reseau.png");
site.demandes.length = 0;
site.plan = { v: 1, phrase: "Voici le schéma.", niveau: 1, raison: "essai", suite: [], pieces: [] };
await toucher(page, (r) => [...r.querySelectorAll(".pan.maison .demandes button")].find((b) => b.textContent === "Le schéma réseau"));
await page.waitForTimeout(500);
check("« Le schéma réseau » envoie « Fais-moi le schéma réseau » à Igor", site.demandes.length === 1 && site.demandes[0].question === "Fais-moi le schéma réseau");
check("aucune erreur de la page", !site.erreurs);
await browser.close();
process.exit(bilan() ? 1 : 0);
