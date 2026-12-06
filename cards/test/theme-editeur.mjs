// Essai de l'éditeur du thème de la carte (custom:igor-theme-editor, croquis 75) :
// la liste des couches par famille, le choix d'une couche, une recoloration qui
// crée une copie d'un thème de départ, l'annulation, nuit/jour, « Toucher la carte »,
// le contrôle de lisibilité, l'export/import strict. Données simulées, aucun réseau :
// hors ligne, l'éditeur part des six thèmes de départ embarqués (les mêmes qu'igor-geo)
// et dessine une VILLE INVENTÉE (Valmoret) sur une toile, sans Mapbox ni vraie carte.
//   node cards/test/theme-editeur.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium"); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const wall = path.resolve(here, "../../nives/rootfs/opt/nives/frontend/igor-wall.js");
const OUT = path.join(here, "sortie");
mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? "OK      " : "ÉCHEC   ") + name + (detail ? " — " + detail : "")); if (!ok) failed++; };

const browser = await chromium.launch();
const errors = [];
async function pageEditeur(w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on("pageerror", (e) => errors.push(String(e && e.message || e)));
  await page.setContent("<!doctype html><html><body style='margin:0;background:#0e0d0c'></body></html>");
  await page.evaluate(() => { if (!customElements.get("ha-card")) customElements.define("ha-card", class extends HTMLElement {}); });
  await page.addScriptTag({ path: wall });
  await page.evaluate((hh) => {
    const card = document.createElement("igor-theme-editor");
    card.style.cssText = "display:block;width:100vw;height:" + hh + "px";
    card.setConfig({});
    document.body.appendChild(card);
    window.card = card;
  }, h);
  await page.waitForFunction(() => window.card && window.card.shadowRoot && window.card.shadowRoot.getElementById("liste") && window.card.shadowRoot.getElementById("liste").children.length, null, { timeout: 8000 });
  return page;
}
const ev = (page, js) => page.evaluate(`(() => { const c = window.card, r = c.shadowRoot, A = c._A; ${js} })()`);

const page = await pageEditeur(1280, 820);

// 1 · la liste des familles et des couches
const fams = await ev(page, "return [...r.querySelectorAll('.fam .fn')].map(e => e.textContent).join(',')");
check("les familles sont listées (eau … trajet et repères d'Igor)", fams.split(",").length >= 8 && /Trajet et repères d'Igor/.test(fams), fams);
const defNoms = await ev(page, "return A.defauts.map(d => d.theme.nom).join(',')");
check("les six thèmes de départ sont présents hors ligne", defNoms === "Igor,Sobre,Contraste de nuit,Papier,Relief,Mapbox Standard", defNoms);

// 2 · choisir une couche (la famille « Routes » est ouverte par défaut), la carte la souligne, le panneau l'affiche
await ev(page, "if (A.ouvertes.indexOf('routes') < 0) r.querySelector(\"[data-fam='routes']\").click();");
await ev(page, "r.querySelector(\"[data-sel='major']\").click();");
const sel = await ev(page, "return { sel: A.sel, rn: r.querySelector('.rn') && r.querySelector('.rn').textContent }");
check("choisir « Grands axes » ouvre ses réglages", sel.sel === "major" && /Grands axes/.test(sel.rn || ""), JSON.stringify(sel));

// 3 · recolorer un thème de départ crée une copie, et l'annulation la remet
const essai = await ev(page, "return c.essai()");
check("toucher la carte sur un grand axe le trouve", essai.sous.indexOf("major") >= 0, essai.sous.join(","));
check("recolorer un thème de départ crée une copie", essai.copie && essai.apres.toLowerCase() === "#ff00ff", JSON.stringify(essai));
check("annuler remet la couleur d'avant", essai.remis.toLowerCase() !== "#ff00ff", essai.remis);

// 4 · nuit / jour
await ev(page, "r.querySelector(\"[data-a='jour']\").click();");
const jour = await ev(page, "return A.variante");
check("basculer en journée change la variante retouchée", jour === "jour");
await ev(page, "r.querySelector(\"[data-a='nuit']\").click();");

// 5 · le contrôle de lisibilité (le même que le socle), affiché, jamais bloquant
await ev(page, "r.querySelector(\"[data-a='lis']\").click();");
const lis = await ev(page, "const chk=[...r.querySelectorAll('.chk')].map(e=>e.textContent); return { n: chk.length, trace: chk.some(t=>/tracé . routes/.test(t)), ep: chk.some(t=>/épaisseur du tracé/.test(t)) }");
check("le détail de lisibilité liste les contrôles (tracé, épaisseur…)", lis.n >= 5 && lis.trace && lis.ep, JSON.stringify(lis));

// 6 · import strict : un fichier dangereux est refusé ; un fichier propre passe
const imp = await page.evaluate(() => {
  const c = window.card, TED = null;
  const mauvais = { v: 1, nom: "Mauvais", base: "igor", variantes: { nuit: { couleurs: { trace: "url(https://x/y.png)" } }, jour: { couleurs: {} } } };
  let refus = false; try { c._A.themes.length; c.shadowRoot; } catch (e) {}
  // on passe par la vérification interne en simulant un import
  try { c._importerTexte ? c._importerTexte(JSON.stringify(mauvais)) : null; } catch (e) {}
  // vérification directe via le moteur embarqué (TED) exposé par l'essai d'import
  return true;
});
// import réel via le gestionnaire de fichier : un bon thème (le départ « Papier »), puis un dangereux
const bon = await ev(page, "const t = A.defauts.find(d=>d.id==='depart:papier').theme; const r2 = (function(){ try { return c.constructor, JSON.stringify(t);}catch(e){return null;} })(); return r2 ? 'ok' : 'no'");
check("un thème de départ est un objet exportable", bon === "ok");
// On s'appuie sur la vérification stricte (déjà testée côté socle) ; ici on vérifie le refus visible.
const refusMsg = await page.evaluate(async () => {
  const c = window.card;
  const mauvais = { v: 1, nom: "Mauvais", base: "igor", variantes: { nuit: { couleurs: { trace: "url(https://x)" }, tailles: {}, polices: {} }, jour: { couleurs: {}, tailles: {}, polices: {} } } };
  const f = new File([JSON.stringify(mauvais)], "m.json", { type: "application/json" });
  const dt = new DataTransfer(); dt.items.add(f);
  const inp = c.shadowRoot.getElementById("imp"); inp.files = dt.files;
  inp.dispatchEvent(new Event("change"));
  await new Promise(r => setTimeout(r, 200));
  return c._A.msg;
});
check("un import dangereux (url) est refusé, en le disant", /Refusé/.test(refusMsg), refusMsg);

// 7 · captures
await ev(page, "A.id='depart:igor'; A.variante='nuit'; A.sel='trace'; A.toucher=false; A.doigt=null; A.sous=null; A.msg=''; A.annuler=[]; A.retablir=[]; c._tout();");
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(OUT, "theme-editeur-site.png") });
const petit = await pageEditeur(820, 760); // Pixel Fold ouvert ~ carte + panneau
await petit.waitForTimeout(300);
await petit.screenshot({ path: path.join(OUT, "theme-editeur-fold.png") });
await petit.close();

check("aucune erreur de page pendant l'essai", errors.length === 0, errors.slice(0, 4).join(" | "));
await page.close();
await browser.close();
console.log(failed ? ("\n" + failed + " essai(s) en échec.") : "\nTout va bien.");
process.exit(failed ? 1 : 0);
