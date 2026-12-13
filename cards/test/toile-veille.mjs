// Essai du bouton « Éteindre l'écran » de la barre du mur (13 décembre 2026), sur la vraie page (1080 × 1920) :
// il existe, il se lit, il demande au site d'éteindre ce mur, et un refus du site se dit sans rien casser.
// Le site est simulé ; l'extinction elle-même (le service d'écran du mur) n'est pas essayée ici.
//   node cards/test/toile-veille.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

function routes(s) {
  return (p, m, corps) => {
    if (p === "/toile/ecran/veille") { s.veilles.push([m, corps]); return [s.statut, s.statut === 200 ? { ok: true } : { error: "écran injoignable" }]; }
    return undefined;
  };
}

{
  const s = { veilles: [], statut: 200 };
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s) });
  const b = await dansToile(page, (r) => { const e = r.querySelector(".barre .veille"); if (!e) return null; const x = e.getBoundingClientRect(); return { label: e.getAttribute("aria-label"), w: x.width, h: x.height, svg: !!e.querySelector("svg"), texte: e.textContent.trim() }; });
  check("le bouton « Éteindre l'écran » est dans la barre", !!b);
  check("il se lit (aria-label) et porte son pictogramme, sans texte vide", b && b.label === "Éteindre l'écran" && b.svg);
  check("il fait au moins 88 px", b && b.w >= 88 && b.h >= 88);
  await capture(page, "veille-barre.png");
  await toucher(page, (r) => r.querySelector(".barre .veille"));
  check("le toucher demande au site d'éteindre ce mur (POST, corps vide)", await attendre(page, () => true, 300) && s.veilles.length === 1 && s.veilles[0][0] === "POST" && Object.keys(s.veilles[0][1] || {}).length === 0);
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

{
  const s = { veilles: [], statut: 503 };
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s) });
  await toucher(page, (r) => r.querySelector(".barre .veille"));
  const dit = await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; const e = r.querySelector(".barre .veille"); return e && e.classList.contains("rate") && /ne s'éteint pas/.test(e.getAttribute("aria-label") || ""); }, 2000);
  check("un refus du site se dit sur le bouton (ambre, « L'écran ne s'éteint pas d'ici »)", dit);
  await page.waitForTimeout(4200);
  check("puis le bouton revient à son état normal", await dansToile(page, (r) => { const e = r.querySelector(".barre .veille"); return !e.classList.contains("rate") && e.getAttribute("aria-label") === "Éteindre l'écran"; }));
  check("aucune erreur de la page (refus)", !site.erreurs);
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
