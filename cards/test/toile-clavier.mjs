// Essai du clavier d'Igor dans la page du mur (T9b) : AZERTY, accents, chiffres, Valider, Fermer, Accueil.
//   node cards/test/toile-clavier.mjs
import { playwright, check, bilan, ouvrirMur, mode, dansToile, toucher, centre, attendre, capture, accueil, PLAN_DEUX } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan: PLAN_DEUX } });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
await page.waitForTimeout(500);

const clavierOuvert = () => dansToile(page, (r) => { const k = r.querySelector("igor-clavier"); return !!k && !k.hidden && !!k.offsetParent; });
const champ = () => dansToile(page, (r) => r.querySelector(".demander .champ").value);
const touche = async (t) => {
  const b = await page.evaluate((t) => { const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier"); const e = [...k.shadowRoot.querySelectorAll("button")].find((x) => x.dataset.k === t); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, t);
  if (!b) throw new Error("touche absente : " + t);
  await page.mouse.click(b.x, b.y);
};

// « Demander à Igor » (barre du bas) ouvre le champ ; toucher le champ ouvre le clavier.
await toucher(page, (r) => r.querySelector(".barre .demande"));
check("« Demander à Igor » ouvre le champ", await dansToile(page, (r) => !!r.querySelector(".demander").offsetParent));
check("le clavier s'ouvre avec le champ", await clavierOuvert());
await toucher(page, (r) => r.querySelector(".demander .fermer-demande"));
check("« Fermer » du champ referme champ et clavier", !(await clavierOuvert()) && (await dansToile(page, (r) => !r.querySelector(".demander").offsetParent)));
await toucher(page, (r) => r.querySelector(".barre .demande"));
await toucher(page, (r) => r.querySelector(".demander .champ"));
check("toucher le champ ouvre le clavier", await clavierOuvert());
check("le champ ne fait pas venir un autre clavier (inputmode none)", (await dansToile(page, (r) => r.querySelector(".demander .champ").getAttribute("inputmode"))) === "none");

for (const k of ["m", "é", "t", "é", "o", " ", "ç", "a", " ", "2"]) await touche(k);
check("« é », « ç », « 2 » s'écrivent", (await champ()) === "météo ça 2");
await touche("⌫");
check("effacer retire le dernier caractère", (await champ()) === "météo ça ");
await touche("⇧"); await touche("a");
check("majuscule : une lettre en capitale", (await champ()) === "météo ça A");

// Le champ reste visible au-dessus du clavier, et le clavier ne couvre jamais la barre du bas.
await page.waitForTimeout(500); // la fin de l'animation d'ouverture (0,22 s)
const bc = await centre(page, (r) => r.querySelector(".demander .champ"));
const bk = await page.evaluate(() => { const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier").getBoundingClientRect(); return { top: k.top, bottom: k.bottom }; });
const bb = await page.evaluate(() => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre").getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; });
check("le champ est au-dessus du clavier, à l'écran", bc.y + bc.h / 2 <= bk.top + 1 && bc.y - bc.h / 2 >= 0);
check("le clavier ne couvre pas la barre du bas (clavier " + Math.round(bk.top) + "–" + Math.round(bk.bottom) + ", barre " + Math.round(bb.top) + "–" + Math.round(bb.bottom) + ")", bk.bottom <= bb.top + 1 && bb.bottom <= 1920);
check("les touches font au moins 64 px", await page.evaluate(() => [...document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier").shadowRoot.querySelectorAll("button")].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 64 && r.width >= 64; })));
await capture(page, "toile-clavier.png");

// Accueil, clavier ouvert : un seul toucher.
await accueil(page);
check("Accueil (clavier ouvert) : veille, clavier et champ fermés", (await mode(page)) === "veille" && !(await clavierOuvert()) && (await dansToile(page, (r) => !r.querySelector(".demander").offsetParent)));

// Toucher hors du champ ferme le clavier ; Valider envoie la demande.
await toucher(page, (r) => r.querySelector(".barre .demande"));
await toucher(page, (r) => r.querySelector(".demander .champ"));
await page.mouse.click(540, 300);
check("toucher hors du champ ferme le clavier", !(await clavierOuvert()));
await toucher(page, (r) => r.querySelector(".demander .champ"));
for (const k of ["l", "a", " ", "m", "é", "t", "é", "o"]) await touche(k);
site.plan = { phrase: "Voici la météo.", niveau: 1, raison: "compris par Igor · sans Mistral", pieces: [{ type: "meteo" }] };
await touche("Valider");
await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent === "Voici la météo.", 4000);
check("« Valider » envoie la demande", site.demandes.length === 1 && site.demandes[0].question === "la météo");
check("après l'envoi, le clavier est fermé et la toile affiche la réponse", !(await clavierOuvert()) && (await mode(page)) === "toile");
check("aucune erreur dans la page", !site.erreurs);

await context.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
