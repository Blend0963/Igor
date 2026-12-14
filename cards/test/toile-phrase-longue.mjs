// La phrase d'Igor en tête de l'Accueil (0.90.3) : toujours entière, jamais de « … », rien ne chevauche l'horloge.
//   node cards/test/toile-phrase-longue.mjs     (capture accueil-phrase-longue.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, capture } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const LONGUE = "Votre homelab utilise actuellement 13,1 % de ressources pour Nextcloud, contre 2,7 % d'habitude à cette heure ; le reste de la machine est calme et aucune sauvegarde n'est en cours cette nuit, et les disques restent largement sous leur seuil habituel.";
for (const [nom, texte] of [["longue (" + LONGUE.length + " caractères)", LONGUE], ["courte", "Pluie probable vers 15 h."]]) {
  const { page, site } = await ouvrirMur(browser, { routes: (p) => (p === "/toile/phrase" ? [200, { phrase: texte, mot: null }] : undefined) });
  await attendre(page, () => !!document.querySelector("igor-toile"));
  await page.waitForTimeout(1800);
  const m = await dansToile(page, (r) => {
    const e = r.querySelector(".accueil .phrase-igor"), h = r.querySelector(".accueil .heure");
    if (!e) return null;
    const x = e.getBoundingClientRect(), y = h.getBoundingClientRect(), c = getComputedStyle(e);
    return { t: e.textContent, fs: c.fontSize, clamp: c.webkitLineClamp, ov: c.textOverflow, h: x.height, sh: e.scrollHeight, ch: e.clientHeight, chevauche: !(x.top >= y.bottom - 1 || x.bottom <= y.top + 1) };
  });
  check(`${nom} : la phrase est affichée en entier, sans « … »`, !!m && m.t === texte && !/…|\.\.\.$/.test(m.t));
  check(`${nom} : ni coupe de lignes ni points de suspension en CSS`, !!m && (m.clamp === "none" || m.clamp === "") && m.ov !== "ellipsis" && m.sh <= m.ch + 1);
  check(`${nom} : rien ne chevauche l'horloge`, !!m && !m.chevauche);
  if (texte === LONGUE) await capture(page, "accueil-phrase-longue.png");
  check(`${nom} : aucune erreur de la page`, !site.erreurs);
  await page.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
