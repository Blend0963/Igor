// Essai du voile du bouton ⏻ (0.90.2) : il couvre tout l'écran, dock compris ; un toucher le lève sans toucher le bouton dessous.
//   node cards/test/toile-noir.mjs     (capture noir-dock.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const { page, site } = await ouvrirMur(browser, {});
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(600);
// Le dock (0.90.2) : Maison = une ampoule, Tout = neuf tuiles, Accueil inchangé ; capture du dock.
check("Dock : trois pictogrammes différents pour Accueil, Maison, Tout", await dansToile(page, (r) => { const d = ["accueil", "maison", "tout"].map((c) => r.querySelector(".barre ." + c + " path").getAttribute("d")); return new Set(d).size === 3; }));
await page.screenshot({ path: new URL("./sortie/dock.png", import.meta.url).pathname, clip: { x: 0, y: 1760, width: 1080, height: 160 } });
await toucher(page, (r) => r.querySelector(".barre .veille"));
await page.waitForTimeout(800);
check("le voile est levé sur tout l'écran", await dansToile(page, (r) => { const n = r.querySelector(".noir-maison"); const x = n && n.getBoundingClientRect(); return !!n && !n.hidden && x.width >= 1080 && x.height >= 1920; }));
check("le dock est sous le voile (rien du dock n'est touchable)", await dansToile(page, (r) => { const b = r.querySelector(".barre .accueil").getBoundingClientRect(); const e = r.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!e && e.classList.contains("noir-maison"); }));
await capture(page, "noir-dock.png"); 
const avant = await dansToile(page, (r) => r.querySelector(".barre .accueil").className);
await page.mouse.click(120, 1840);
await page.waitForTimeout(600);
check("un toucher sur le dock lève le voile", await dansToile(page, (r) => r.querySelector(".noir-maison").hidden));
check("ce toucher n'a déclenché aucun bouton dessous", site.agirs.length === 0 && (await dansToile(page, (r) => !r.querySelector(".pan.maison.on") )) );
check("aucune erreur de la page", !site.erreurs);
await browser.close();
process.exit(bilan() ? 1 : 0);
