// Les deux signaux de l'oreille au mur (croquis 171, planche E ; 0.103.0) : `voix: {entend, dit}` dans /toile/etat.
// La pupille de l'œil s'ouvre tant qu'une voix est entendue ; « Igor répond » suit la vraie voix d'Igor (elle s'ouvre
// quand il commence à parler et se ferme quand il a fini), au lieu d'une durée estimée. Sans `voix` (une oreille
// d'avant), rien ne change : durée estimée, pupille fixe.
//   node cards/test/toile-voix.mjs   (captures dans cards/test/sortie/, ou dans $CAPTURES si donné)
import { mkdirSync } from "node:fs";
import path from "node:path";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, SORTIE } from "./toile-banc.mjs";

const DOSSIER = process.env.CAPTURES || SORTIE;
mkdirSync(DOSSIER, { recursive: true });
const capture = (page, nom) => page.screenshot({ path: path.join(DOSSIER, nom) });
const { chromium } = playwright();
const browser = await chromium.launch();
const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, routes: (p, m) => (p === "/toile/arreter" && m === "POST" ? [200, { ok: true }] : undefined) });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
await page.waitForTimeout(1000);
const zone = () => dansToile(page, (r) => {
  const z = r.querySelector(".ecoute"), p = z && z.querySelector(".oz i");
  return z ? { etat: z.dataset.etat, entend: z.classList.contains("entend"), pupille: p ? Math.round(p.getBoundingClientRect().width) : 0, lab: z.querySelector(".lab").textContent } : null;
});
const etatZone = (e, ms) => page.waitForFunction((e) => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return (z ? z.dataset.etat : "rien") === e; }, e, { timeout: ms || 5000 }).then(() => true, () => false);

// ---------- la pupille : une voix est entendue ----------
site.etat = { mode: "veille", version: 2, vocal: { id: 10, phase: "ecoute" }, voix: { entend: false, dit: false } };
await etatZone("ecoute");
await page.waitForTimeout(900);
const repos = await zone();
check("écoute, personne ne parle : la pupille au repos", repos && !repos.entend && repos.pupille > 0, JSON.stringify(repos));
await capture(page, "voix-01-ecoute-silence.png");
site.etat = { ...site.etat, version: 3, voix: { entend: true, dit: false } };
const t0 = Date.now();
await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute.entend"), 1500);
const delai = Date.now() - t0;
// Le dessin sans carte graphique est lent (6 images par seconde sous la vitre floutée) : on attend la fin de l'ouverture.
const pupille = (min, max) => page.waitForFunction(([a, b]) => { const p = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute .oz i"), l = p ? Math.round(p.getBoundingClientRect().width) : 0; return l >= a && l <= b; }, [min, max], { timeout: 2500 }).catch(() => {});
await pupille(repos.pupille * 1.55, 99);
const parle = await zone();
check("une voix : la pupille s'ouvre", parle && parle.entend && parle.pupille >= repos.pupille * 1.4, JSON.stringify({ repos, parle }));
check("… en moins d'une seconde (le mur relit vite pendant l'écoute)", delai < 1000, delai + " ms");
await capture(page, "voix-02-ecoute-voix.png");
site.etat = { ...site.etat, version: 4, voix: { entend: false, dit: false } };
await page.waitForTimeout(1300);
await pupille(0, repos.pupille * 1.1);
const tue = await zone();
check("la voix s'arrête : la pupille se referme", tue && !tue.entend && tue.pupille <= repos.pupille * 1.1, JSON.stringify(tue));

// ---------- « Igor répond » : dès que sa voix sort, jusqu'à ce qu'elle finisse ----------
site.etat = { mode: "veille", version: 5, vocal: { id: 10, phase: "demande", demande: "quelle heure est-il" }, voix: { entend: false, dit: false } };
check("la phrase est partie : « Igor réfléchit »", await etatZone("reflechit"));
check("… sans pupille ouverte", !(await zone()).entend);
site.etat = { ...site.etat, version: 6, voix: { entend: false, dit: true } };
check("sa voix commence (le tour n'est pas encore fini) : « Igor répond »", (await etatZone("parle", 2500)) && (await zone()).lab === "Igor répond", JSON.stringify(await zone()));
await capture(page, "voix-03-igor-repond.png");
// La fin du tour : une phrase courte (durée estimée : 2 s), mais Igor parle encore.
site.etat = { mode: "toile", version: 7, vocal: { id: 10, phase: "fin", demande: "quelle heure est-il" }, voix: { entend: false, dit: true },
  plan: { v: 1, phrase: "Il est midi.", pieces: [], suite: [], niveau: 1, raison: "" } };
await page.waitForTimeout(6000);
check("Igor parle encore après la durée estimée : la zone reste", (await zone())?.etat === "parle", JSON.stringify(await zone()));
site.etat = { ...site.etat, version: 8, voix: { entend: false, dit: false } };
const t1 = Date.now();
const fermee = await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return !z || z.classList.contains("rentre"); }, 4000);
check("sa voix finit : la zone se ferme juste après", fermee && Date.now() - t1 < 3500, (Date.now() - t1) + " ms");
await page.waitForTimeout(1500);

// ---------- une réponse déjà dite quand le tour finit : pas de zone qui traîne ----------
site.etat = { mode: "veille", version: 9, vocal: { id: 11, phase: "demande", demande: "merci" }, voix: { entend: false, dit: true } };
await etatZone("parle", 4000);
site.etat = { ...site.etat, version: 10, voix: { entend: false, dit: false } };
await page.waitForTimeout(1200);
site.etat = { mode: "toile", version: 11, vocal: { id: 11, phase: "fin", demande: "merci" }, voix: { entend: false, dit: false },
  plan: { v: 1, phrase: "Avec plaisir, c'est toujours un plaisir de vous aider à la maison.", pieces: [], suite: [], niveau: 1, raison: "" } };
const vite = await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return !z || z.classList.contains("rentre"); }, 3500);
check("réponse déjà dite quand le tour finit : la zone ne reste pas la durée estimée", vite);
await page.waitForTimeout(1500);

// ---------- l'oreille se tait pendant la réponse (le cœur a redémarré) : la zone ne reste pas ----------
site.etat = { mode: "veille", version: 20, vocal: { id: 13, phase: "demande", demande: "bonsoir" }, voix: { entend: false, dit: true } };
await etatZone("parle", 4000);
site.etat = { mode: "toile", version: 21, vocal: { id: 13, phase: "fin", demande: "bonsoir" }, plan: { v: 1, phrase: "Bonsoir.", pieces: [], suite: [], niveau: 1, raison: "" } };
const perdue = await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return !z || z.classList.contains("rentre"); }, 6000);
check("`voix` disparaît pendant « Igor répond » : la zone se ferme quand même", perdue);
await page.waitForTimeout(1500);

// ---------- une oreille d'avant (pas de `voix`) : comme avant ----------
site.etat = { mode: "veille", version: 12, vocal: { id: 12, phase: "ecoute" } };
await etatZone("ecoute");
await page.waitForTimeout(600);
check("sans `voix` : pupille au repos", !(await zone()).entend);
site.etat = { mode: "veille", version: 13, vocal: { id: 12, phase: "demande", demande: "bonjour" } };
await etatZone("reflechit");
site.etat = { mode: "toile", version: 14, vocal: { id: 12, phase: "fin", demande: "bonjour" }, plan: { v: 1, phrase: "Bonjour.", pieces: [], suite: [], niveau: 1, raison: "" } };
check("sans `voix` : « Igor répond » à la fin du tour", await etatZone("parle"));
const t2 = Date.now();
const estimee = await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return !z || z.classList.contains("rentre"); }, 7000);
check("sans `voix` : la zone se ferme à la durée estimée", estimee && Date.now() - t2 > 2500, (Date.now() - t2) + " ms");

check("aucune erreur de la page", !site.erreurs, JSON.stringify(site.erreurs));
await page.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
