// Essai du verre (croquis 175) : la barre du bas et la zone d'Igor sont translucides AVEC un flou derrière ; quand
// l'ordinateur du mur est trop lent (dernier palier de la vitre), elles redeviennent presque opaques, sans flou.
//   node cards/test/toile-verre.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();
const lire = (page, sel) => dansToile(page, (r, s) => { const c = getComputedStyle(r.querySelector(s)); return { flou: c.backdropFilter, fond: c.backgroundImage + " " + c.backgroundColor }; }, sel);
const etat = (page, e) => page.waitForFunction((x) => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return !!z && z.dataset.etat === x; }, e, { timeout: 6000 }).then(() => true, () => false);
const plan = { v: 1, phrase: "C'est allumé, la lumière du salon est à soixante pour cent, et la lampe reste éteinte comme vous l'aviez laissée.", niveau: 1, raison: "essai", suite: [], pieces: [] };
const TOUR = [
  ["ecoute", { mode: "veille", version: 2, vocal: { id: 9, phase: "ecoute" } }],
  ["reflechit", { mode: "veille", version: 3, vocal: { id: 9, phase: "demande", demande: "allume la lumière du salon" } }],
  ["parle", { mode: "toile", version: 4, vocal: { id: 9, phase: "fin", demande: "allume la lumière du salon" }, plan }],
];
// Une bande de couleurs derrière la barre : le flou se voit sur les captures.
const bande = (page) => dansToile(page, (r) => { const b = document.createElement("div"); b.id = "bande"; b.style.cssText = "position:absolute;left:0;right:0;bottom:0;height:330px;z-index:5;background:repeating-linear-gradient(90deg,#e2a94a 0 60px,#202020 60px 120px,#7c5cd6 120px 180px,#202020 180px 240px)"; r.appendChild(b); });

for (const [nom, palier] of [["verre", 1], ["plein", 3]]) {
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, init: `try { localStorage.setItem("igor-mur-vitre-palier", "${palier}") } catch (e) {}` });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  await bande(page);
  const juste = (x) => (palier === 1 ? /blur\(18px\)/.test(x.flou) && !/0\.96/.test(x.fond) : x.flou === "none" && !/rgba\(32, 32, 32, 0\.55\)/.test(x.fond));
  const b = await lire(page, ".barre");
  check(`${nom} : la barre du bas`, juste(b), JSON.stringify(b));
  await capture(page, `verre-${nom}-barre.png`);
  for (const [e, s] of TOUR) {
    site.etat = s;
    check(`${nom} : la zone d'Igor passe à « ${e} »`, await etat(page, e));
    await page.waitForTimeout(700);
    const z = await lire(page, ".ecoute .fond");
    check(`${nom} : … dans la même matière`, juste(z), JSON.stringify(z));
    await capture(page, `verre-${nom}-${e}.png`);
  }
  // Les panneaux qui flottent (23 décembre) : au dernier palier, plus rien de translucide. On pose de quoi lire leur style,
  // sans ouvrir chaque écran : la règle dépend du seul état du mur (`data-verre`, `data-vitre`).
  const pan = await dansToile(page, (r) => { r.host.dataset.vitre = "fenetre"; const o = [".panneau-son", ".panneau-notifs", ".panneau-tel", ".bandeau-appel", ".opt-feuille"].map((s) => { const e = document.createElement("div"); e.className = s.slice(1); r.appendChild(e); const c = getComputedStyle(e), x = { s, flou: c.backdropFilter, clair: /rgba\(2[04], 2[04], 2[04], 0\.(5|6|76)\)/.test(c.background) }; e.remove(); return x; }); delete r.host.dataset.vitre; return o; });
  check(`${nom} : les panneaux ${palier === 1 ? "sont translucides" : "sont opaques, sans flou"}`, pan.every((x) => (palier === 1 ? x.clair : !x.clair && x.flou === "none")), JSON.stringify(pan));
  check(`${nom} : aucune erreur de la page`, !site.erreurs);
  await context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
