// Essai du glisser AU DOIGT sur les écrans du mur (0.94.2) : un vrai toucher (CDP Input.dispatchTouchEvent, qui
// passe par la décision de défilement du navigateur, comme l'écran tactile du mur), pas la souris.
//   node cards/test/toile-doigt.mjs
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, RECENTS } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const ecran = (page) => dansToile(page, (r) => { const e = r.querySelector(".ecrans"); return e.hidden ? "caché" : e.dataset.tiroir || e.dataset.ecran; });
async function doigt(page, x1, y1, x2, y2, pas = 12) {
  const cdp = await page.context().newCDPSession(page);
  const t = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
  await t("touchStart", x1, y1);
  for (let i = 1; i <= pas; i++) { await t("touchMove", x1 + ((x2 - x1) * i) / pas, y1 + ((y2 - y1) * i) / pas); await page.waitForTimeout(16); }
  await t("touchEnd");
  await page.waitForTimeout(500);
}

const { page } = await ouvrirMur(browser, { recents: RECENTS, tactile: true });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
await page.waitForTimeout(800);
check("doigt : on part de l'accueil", (await ecran(page)) === "accueil");
await doigt(page, 800, 900, 300, 930);
check("doigt vers la gauche (un peu de travers) : l'Explorer", (await ecran(page)) === "explorer");
await doigt(page, 20, 900, 600, 880);
check("doigt depuis le bord gauche de l'Explorer : l'accueil", (await ecran(page)) === "accueil");
await doigt(page, 300, 900, 850, 900);
check("doigt vers la droite : la Maison", (await ecran(page)) === "maison");
await doigt(page, 850, 900, 300, 900);
check("doigt vers la gauche depuis la Maison : l'accueil", (await ecran(page)) === "accueil");
await doigt(page, 540, 1200, 560, 600);
check("doigt vers le haut : l'accueil reste (0.96.1 : il défile, les Récents ne s'ouvrent plus)", (await ecran(page)) === "accueil");
await browser.close();
process.exit(bilan() ? 1 : 0);
