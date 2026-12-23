// Essai de « Demander à Igor » (croquis 176, demandes du 23 décembre 2026) :
//  - un toucher : le bouton s'étire sur toute la barre, l'oreille est prévenue (POST /toile/ecouter) ; « Igor écoute »
//    seulement quand elle le dit ; sans réponse, « Pas de réponse » ; sans oreille, le champ ;
//  - le bouton clavier de la zone : l'oreille renonce, la page de conversation s'ouvre, le champ dans la barre ; envoyé,
//    « Igor réfléchit », « Igor répond », puis le champ revient pour la suite ;
//  - le rond de l'écran où l'on est glisse d'un pictogramme à l'autre.
//   node cards/test/toile-demande.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, toucher, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();
const ordres = []; let refus = 0, version = 1;
const oreille = { presente: true, actif: false };
const veille = (plus) => ({ mode: "veille", version: ++version, discussion: oreille, ...plus });
const { page, site, context } = await ouvrirMur(browser, { etat: veille(), routes: (p, m, q, corps) => {
  if (p === "/toile/ecouter" && m === "POST") { const c = [q, corps].find((x) => x && (typeof x === "string" ? /actif/.test(x) : "actif" in x)); ordres.push(typeof c === "string" ? JSON.parse(c) : c); return refus ? [refus, { erreur: "sans_oreille" }] : [200, { ok: true }]; }
  if (p === "/toile/arreter" && m === "POST") { ordres.push("arreter"); return [200, { ok: true }]; }
} });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
await page.waitForTimeout(800);
const mode = () => page.evaluate(() => document.querySelector("igor-toile").dataset.mode);
const zone = () => dansToile(page, (r) => { const z = r.querySelector(".ecoute"); if (!z) return null; const b = z.getBoundingClientRect(); return { etat: z.dataset.etat, g: Math.round(b.left), d: Math.round(b.right), h: Math.round(b.height), b: Math.round(b.bottom), lab: z.querySelector(".lab").textContent }; });
const quand = (e, ms) => page.waitForFunction((x) => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return x === null ? !z : !!z && z.dataset.etat === x; }, e, { timeout: ms || 6000 }).then(() => true, () => false);
const visible = (s) => dansToile(page, (r, s) => { const e = r.querySelector(s); return !!e && !e.hidden && !!e.offsetParent; }, s);
const demander = () => toucher(page, (r) => r.querySelector(".barre .demande"));
const auClavier = async () => { await demander(); await quand("appel"); await page.waitForTimeout(500); await toucher(page, (r) => r.querySelector(".ecoute .clav")); await quand("ecrit"); await page.waitForTimeout(700); };
const ecrire = (q) => dansToile(page, (r, q) => { const c = r.querySelector(".demander .champ"); c.value = q; c.dispatchEvent(new Event("input", { bubbles: true })); }, q);

// ---------- un toucher : l'oreille écoute ----------
// La découpe du verre, relevée à chaque image : elle part du bouton et finit à toute la barre.
await dansToile(page, (r) => { window.__c = []; const t = performance.now(); (function i() { const f = r.querySelector(".ecoute .fond"); if (f) window.__c.push(getComputedStyle(f).clipPath); if (performance.now() - t < 1500) requestAnimationFrame(i); })(); });
await demander();
check("aussitôt : la barre s'étire, « Un instant… », rien n'est encore promis", (await quand("appel")) && (await zone()).lab === "Un instant…");
await page.waitForTimeout(700);
await capture(page, "demande-1-appel.png");
await page.waitForTimeout(600);
const g = (await page.evaluate(() => window.__c)).map((x) => { const m = /inset\(([^)]*?)(?: round|\))/.exec(x); const v = m ? m[1].trim().split(/\s+/).map(parseFloat) : []; return v.length === 4 ? v[3] : v.length >= 2 ? v[1] : v[0]; });
check("le verre part du bouton et s'étire jusqu'à toute la barre (" + g[0] + " → " + g[g.length - 1] + " px)", g[0] > 500 && Math.abs(g[g.length - 1]) < 1 && g.some((x) => x > 2 && x < 700));
check("l'ordre est parti à l'oreille ; aucun clavier, aucun champ", JSON.stringify(ordres) === '[{"actif":true}]' && !(await visible("igor-clavier")) && !(await visible(".demander")));
site.etat = veille({ vocal: { id: 1, phase: "ecoute" } });
check("l'oreille le dit : « Igor écoute »", (await quand("ecoute", 2500)) && (await zone()).lab === "Igor écoute" && (await visible(".ecoute .clav")) && (await visible(".ecoute .croix")));
await page.waitForTimeout(500);
await capture(page, "demande-2-ecoute.png");
site.etat = veille({ vocal: { id: 1, phase: "demande", demande: "Quel temps fait-il ?" } });
check("la phrase entendue suit son chemin habituel : « Igor réfléchit »", (await quand("reflechit")) && (await mode()) === "toile");
await toucher(page, (r) => r.querySelector(".ecoute .croix"));
site.etat = veille();
check("× : l'accueil revient", (await quand(null)) && (await mode()) === "veille" && ordres.at(-1) === "arreter");
await page.waitForTimeout(500);

await demander();
check("l'oreille ne répond pas : la barre revient en le disant", (await quand("arrete", 8000)) && /Pas de réponse/.test(await dansToile(page, (r) => r.querySelector(".ecoute .arret").textContent)) && (await quand(null)));
refus = 409;
await page.waitForTimeout(400); await demander();
check("refusé par le cœur : le champ s'ouvre et dit pourquoi", (await quand("ecrit")) && /ne peut pas écouter/.test(await dansToile(page, (r) => r.querySelector(".demander .sur").textContent)));
refus = 0;
await page.waitForTimeout(400);
await toucher(page, (r) => r.querySelector(".demander .fermer-demande"));
check("× sur une page restée vide : l'accueil", (await quand(null)) && (await mode()) === "veille");
await page.waitForTimeout(500);

// ---------- le clavier ----------
ordres.length = 0;
await auClavier();
check("le bouton clavier : l'oreille renonce", JSON.stringify(ordres) === '[{"actif":true},{"actif":false}]');
check("la page de conversation s'ouvre, le champ dans la barre, le clavier au-dessus", (await mode()) === "toile" && (await visible(".page-vide")) && (await visible(".demander .champ")) && (await page.waitForFunction(() => { const r = document.querySelector("igor-toile").shadowRoot, k = r.querySelector("igor-clavier"), e = r.querySelector(".ecoute"); return !k.hidden && k.getBoundingClientRect().bottom <= e.getBoundingClientRect().top; }, null, { timeout: 3000 }).then(() => true, () => false)));
const z = await zone();
check("le champ prend la place de la barre", z && z.g === 24 && z.d === 1056 && z.b === 1896);
await capture(page, "demande-3-clavier.png");
await ecrire("Rappelle-moi demain matin à huit heures de sortir les poubelles jaunes, puis de téléphoner au garage pour la révision, et de prendre du pain en rentrant le soir");
await page.waitForTimeout(150);
const l = await zone();
check("un texte long : la zone grandit et le clavier monte", l.h > 200 && l.b === 1896 && (await dansToile(page, (r) => r.querySelector("igor-clavier").getBoundingClientRect().bottom <= r.querySelector(".ecoute").getBoundingClientRect().top)));
site.etat = veille({ vocal: { id: 5, phase: "ecoute" } });
await page.waitForTimeout(2600);
check("« Igor » entendu pendant qu'on écrit : le texte n'est pas effacé", (await zone()).etat === "ecrit" && (await visible(".demander")));
site.etat = veille();

// ---------- la demande et sa réponse ----------
let lacher = null;
const piece = { id: "p1", type: "texte", titre: "Dehors", donnees: { corps: "Huit degrés, ciel voilé." } };
site.repondre = () => new Promise((ok) => { lacher = () => ok([200, { plan: { v: 1, phrase: "Il fait 8 degrés.", niveau: 1, raison: "essai", suite: [], pieces: [piece] } }]); });
await ecrire("Quel temps fait-il ?");
await toucher(page, (r) => r.querySelector(".demander .envoyer"));
check("envoyé : « Igor réfléchit », la question dessous", (await quand("reflechit")) && (await zone()).lab === "Igor réfléchit" && /Quel temps/.test(await dansToile(page, (r) => r.querySelector(".ecoute .qui").textContent)) && !(await visible(".demander")));
site.etat = veille({ en_cours: { pieces: [piece] } });
check("la première pièce arrive : « Igor répond »", (await quand("parle")) && (await zone()).lab === "Igor répond");
lacher();
check("la réponse est là : le champ revient pour la suite, clavier fermé", (await quand("ecrit")) && (await visible(".demander .champ")) && !(await visible("igor-clavier")) && /8 degrés/.test(await dansToile(page, (r) => r.querySelector(".phrase").textContent)));
site.etat = veille();
await page.waitForTimeout(500);
await capture(page, "demande-4-suite.png");
await toucher(page, (r) => r.querySelector(".demander .champ"));
check("toucher le champ rouvre le clavier, la réponse reste", (await visible("igor-clavier")) && /8 degrés/.test(await dansToile(page, (r) => r.querySelector(".phrase").textContent)));
await toucher(page, (r) => r.querySelector(".demander .fermer-demande"));
check("× du champ : la barre revient, la réponse reste", (await quand(null)) && (await mode()) === "toile");
await page.waitForTimeout(500);
await toucher(page, (r) => r.querySelector(".barre .accueil"));
await page.waitForTimeout(700);

// ---------- × pendant la réflexion ----------
await auClavier(); await ecrire("Une longue question"); await toucher(page, (r) => r.querySelector(".demander .envoyer")); await quand("reflechit");
await page.waitForTimeout(600);
await toucher(page, (r) => r.querySelector(".ecoute .croix"));
check("× : le tour est arrêté au cœur, l'accueil revient", (await quand(null)) && (await mode()) === "veille" && ordres.at(-1) === "arreter");
lacher(); await page.waitForTimeout(1200);
check("la réponse abandonnée ne revient pas", (await mode()) === "veille" && !(await visible(".demander")));

// ---------- une erreur, puis la voix sur un champ resté vide ----------
site.repondre = () => [502, { error: "igor unavailable" }];
await auClavier(); await ecrire("Allume"); await toucher(page, (r) => r.querySelector(".demander .envoyer"));
check("une erreur se lit, le champ est là pour réessayer", (await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".pile .erreur"))) !== false && (await quand("ecrit")));
site.etat = veille({ vocal: { id: 9, phase: "ecoute" } });
check("champ vide, clavier fermé : « Igor » dit à voix haute prend la place", await quand("ecoute", 4000));
site.etat = veille();
await toucher(page, (r) => r.querySelector(".ecoute .croix"));
await quand(null); await page.waitForTimeout(600);

// ---------- le rond qui glisse ----------
const suivre = () => dansToile(page, (r) => { window.__r = []; const t = performance.now(), g = r.querySelector(".barre > .gauche"); (function i() { const m = g.querySelector(":scope > m-calque[aria-hidden]"); if (m) window.__r.push(Math.round(m.getBoundingClientRect().left - g.getBoundingClientRect().left)); if (performance.now() - t < 700) requestAnimationFrame(i); })(); });
const place = (s) => dansToile(page, (r, s) => Math.round(r.querySelector(".barre > .gauche > " + s).getBoundingClientRect().left - r.querySelector(".barre > .gauche").getBoundingClientRect().left), s);
for (const [nom, de, vers] of [["Accueil → Maison", ".accueil", ".maison"], ["Maison → Tout", ".maison", ".tout"], ["Tout → Accueil", ".tout", ".accueil"]]) {
  const a = await place(de), b = await place(vers);
  await suivre();
  await toucher(page, (r, s) => r.querySelector(".barre > .gauche > " + s), vers);
  await page.waitForTimeout(900);
  const x = await page.evaluate(() => window.__r);
  check(nom + " : le rond glisse (" + a + " → " + b + " px, vu à " + [x[0], x[x.length >> 1], x[x.length - 1]].join(", ") + ")", x.length > 2 && x.some((v) => Math.abs(v - b) > 6) && Math.abs(x[x.length - 1] - b) < 12);
  check(nom + " : puis c'est le bouton qui le porte, et lui seul", await dansToile(page, (r, s) => { const g = r.querySelector(".barre > .gauche"); const l = [...g.querySelectorAll(":scope > button")].filter((b) => !b.hidden && !b.classList.contains("veille") && getComputedStyle(b).backgroundImage !== "none"); return !g.querySelector(":scope > m-calque") && l.length === 1 && l[0].matches(s) && getComputedStyle(l[0]).boxShadow !== "none"; }, vers));
}
check("aucune erreur de la page", !site.erreurs, JSON.stringify(site.erreurs || ""));
await context.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
