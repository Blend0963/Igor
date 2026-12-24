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
  await attendre(page, () => { const e = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .veille"); return !!e && e.getBoundingClientRect().width > 0; }, 4000);
  const b = await dansToile(page, (r) => { const e = r.querySelector(".barre .veille"), g = r.querySelector(".du-mur [data-pour=veille]"); if (!e || !g) return null; const x = g.getBoundingClientRect(); return { label: e.getAttribute("aria-label"), w: x.width, h: x.height, svg: !!e.querySelector("svg"), texte: e.textContent.trim() }; });
  check("le bouton « Éteindre l'écran » est au bas de l'accueil (croquis 193)", !!b);
  check("il se lit (aria-label) et porte son pictogramme, sans texte vide", b && b.label === "Éteindre l'écran" && b.svg);
  check("il fait au moins 64 px", b && b.w >= 64 && b.h >= 64);
  await capture(page, "veille-barre.png");
  await toucher(page, (r) => r.querySelector(".barre .veille"));
  check("le toucher demande au site d'éteindre ce mur (POST, corps vide)", await attendre(page, () => true, 300) && s.veilles.length === 1 && s.veilles[0][0] === "POST" && Object.keys(s.veilles[0][1] || {}).length === 0);
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

{
  // 0.90.1 : le noir tombe tout de suite ; l'agent ne répond pas : le noir reste, sans message d'erreur ; un toucher le lève.
  const s = { veilles: [], statut: 503 };
  const { page, site, context } = await ouvrirMur(browser, { routes: routes(s) });
  const noir = () => dansToile(page, (r) => { const n = r.querySelector(".noir-maison"); return !!n && !n.hidden; });
  check("avant le toucher, pas de noir", !(await noir()));
  await toucher(page, (r) => r.querySelector(".barre .veille"));
  check("le noir tombe tout de suite", await attendre(page, () => { const n = document.querySelector("igor-toile").shadowRoot.querySelector(".noir-maison"); return !!n && !n.hidden; }, 1500));
  await page.waitForTimeout(600);
  check("la demande à l'agent part quand même", s.veilles.length === 1);
  check("l'agent refuse : le noir reste, aucun message d'erreur", (await noir()) && await dansToile(page, (r) => { const e = r.querySelector(".barre .veille"); const d = r.querySelector(".veille-dit"); return !e.classList.contains("rate") && (!d || d.hidden || d.textContent === ""); }));
  await page.mouse.click(540, 900);
  check("un toucher rallume", await attendre(page, () => { const n = document.querySelector("igor-toile").shadowRoot.querySelector(".noir-maison"); return !n || n.hidden; }, 1500));
  check("aucune erreur de la page (refus)", !site.erreurs);
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
