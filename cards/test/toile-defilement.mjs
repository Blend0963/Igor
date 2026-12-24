// Essai du défilement (0.90.2) : rangées de Maison bord à bord, sans barre ; le titre part avec la page.
//   node cards/test/toile-defilement.mjs     (capture maison-defile.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, MAISON } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const noms = ["Salon", "Cuisine", "Chambre", "Bureau", "Studio", "Garage", "Entrée", "Jardin", "Cave", "Terrasse"];
const maison = { ...MAISON, pieces: noms.map((n, i) => ({ id: "p" + i, nom: n, appareils: [{ entite: "light.l" + i, nom: "Lampe " + n, domaine: "light", etat: "on", onglet: "lumieres", jetons: { basculer: "a".repeat(22) } }], groupes: {} })) };
const { page, site } = await ouvrirMur(browser, { maison });
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(600);
await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison"));
await page.waitForTimeout(800);
check("rangée des pièces : bord à bord (x = 0 à 1080), sans barre de défilement", await dansToile(page, (r) => { const p = r.querySelector(".maison .pieces"), x = p.getBoundingClientRect(); return Math.round(x.left) === 0 && Math.round(x.right) === 1080 && p.offsetHeight - p.clientHeight === 0 && p.scrollWidth > p.clientWidth; }));
check("au repos la première pastille est sur la marge de 48 px", await dansToile(page, (r) => Math.round(r.querySelector(".maison .piece-tuile").getBoundingClientRect().left) === 48));
await dansToile(page, (r) => { r.querySelector(".maison .pieces").scrollLeft = 300; });
await page.waitForTimeout(300);
await capture(page, "maison-defile.png");
check("défilée, une pastille est coupée par le bord de l'écran, pas par une boîte", await dansToile(page, (r) => { const t = [...r.querySelectorAll(".maison .piece-tuile")].some((b) => b.getBoundingClientRect().left < 0); return t; }));
check("aucune erreur de la page", !site.erreurs);
// L'Explorer : la rangée des catégories au-dessus du dock, même règle que la Maison.
{
  const m = await ouvrirMur(browser, { maison, carte: true });
  await attendre(m.page, () => !!document.querySelector("igor-toile"));
  await m.page.waitForTimeout(600);
  await m.page.evaluate(() => document.querySelector("igor-toile").veille.aller("explorer"));
  await m.page.waitForTimeout(1500);
  check("Explorer : la rangée des catégories part du bord de l'écran et s'arrête à 2D | 3D, sans barre", await dansToile(m.page, (r) => { const p = r.querySelector(".explorer .raccourcis"), x = p.getBoundingClientRect(); return Math.round(x.left) === 0 && x.right <= r.querySelector(".explorer .vues").getBoundingClientRect().left && getComputedStyle(p).scrollbarWidth === "none"; }));
  check("Explorer : au repos la première catégorie est sur la marge de 48 px de la page", await dansToile(m.page, (r) => Math.round(r.querySelector(".explorer .raccourcis button").getBoundingClientRect().left) === 48));
  await dansToile(m.page, (r) => { r.querySelector(".explorer .raccourcis").scrollLeft = 260; });
  await m.page.waitForTimeout(300);
  await capture(m.page, "explorer-categories.png");
  check("Explorer : défilée, une catégorie est coupée par le bord de l'écran", await dansToile(m.page, (r) => [...r.querySelectorAll(".explorer .raccourcis button")].some((b) => b.getBoundingClientRect().left < 0)));
}

await browser.close();
process.exit(bilan() ? 1 : 0);
