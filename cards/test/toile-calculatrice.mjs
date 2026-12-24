// Essai de la calculatrice du mur (L7 : « ouvre une calculatrice sur le mur », dit au téléphone).
// L'analyseur maison (sans eval ni Function), la pièce telle que le serveur la publie à distance (contrat v1 :
// {id, type, sorte, ref: {expression}, donnees}), les touches, et une capture 1080×1920.
//   node cards/test/toile-calculatrice.mjs
import fs from "node:fs";
import path from "node:path";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, SORTIE } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const CAPTURES = process.env.CAPTURES_L7 || "";

// ---------- l'analyseur : priorités, parenthèses, %, virgule, division par zéro, entrées hostiles ----------
{
  const { page, context } = await ouvrirMur(browser, {});
  await attendre(page, () => !!window.IgorToile);
  const calc = (e) => page.evaluate((x) => window.IgorToile.calculer(x), e);
  const cas = [
    // priorités
    ["2 + 3 × 4 − 6 ÷ 2", "11"], ["10 − 4 − 3", "3"], ["100 ÷ 10 ÷ 2", "5"], ["2 × 3 + 4 × 5", "26"], ["8 / 2 * 4", "16"],
    // parenthèses
    ["(1 + 2) × (3 + 4)", "21"], ["2 × (3 + (4 − 1))", "12"], ["((2))", "2"], ["(2 + 3", "impossible"], ["2 + 3)", "impossible"], ["()", "impossible"],
    // signes
    ["−3 + 5", "2"], ["2 × −3", "−6"], ["-(2 + 3)", "−5"],
    // pourcentages
    ["100 + 10 %", "110"], ["80 − 25 %", "60"], ["200 × 10 %", "20"], ["50 %", "0,5"], ["(100 + 10 %) × 2", "220"],
    // virgule et point, milliers
    ["0,5 × 3", "1,5"], ["1.5 + 1,5", "3"], ["1 000,5 + 0,5", "1 001"], ["0,1 + 0,2", "0,3"], ["1,2,3", "impossible"],
    // division par zéro
    ["1 ÷ 0", "impossible"], ["5 ÷ (2 − 2)", "impossible"], ["0 ÷ 5", "0"],
    // entrées hostiles ou vides
    ["", "impossible"], ["alert(1)", "impossible"], ["constructor", "impossible"], ["2 ++ ", "impossible"], ["1e5", "impossible"], ["__proto__", "impossible"],
  ];
  for (const [e, attendu] of cas) {
    const r = await calc(e);
    check(`« ${e} » = ${attendu}`, r === attendu);
    if (r !== attendu) console.log(`        obtenu : ${r}`);
  }
  check("aucun eval ni Function dans l'analyseur (source)", await page.evaluate(() => !/\beval\s*\(|\bFunction\s*\(|new Function/.test(window.IgorToile.calculer.toString())));
  // La source entière du morceau, dans le fichier livré : ni eval ni Function.
  const livre = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "../../nives/rootfs/opt/nives/frontend/igor-wall.js"), "utf8");
  const debut = livre.indexOf("// ----- la pièce « calculatrice » de la toile -----");
  const fin = livre.indexOf('customElements.define("igor-piece-calculatrice"', debut);
  const morceau = debut >= 0 && fin > debut ? livre.slice(debut, fin) : "";
  check("le morceau de la calculatrice est dans le fichier livré", morceau.length > 1000);
  check("le morceau n'appelle ni eval ni Function", !/\beval\s*\(|\bFunction\s*\(/.test(morceau));
  await context.close();
}

// ---------- la pièce publiée à distance (contrat v1), ses touches ----------
{
  const plan = {
    v: 1, phrase: "Voici la calculatrice sur le mur.", niveau: 2, raison: "demandé à Igor d'ailleurs (téléphone, fil ou voix)", suite: [],
    pieces: [{ id: "pCalcAAAAAA", type: "calculatrice", sorte: "native", ref: {}, donnees: {}, cout: { niveau: 2, centimes: 0 } }],
  };
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(800);
  const calc = (f) => dansToile(page, `(r) => { const p = r.querySelector(".piece[data-type=calculatrice] .contenu > *"); return p && (${f})(p.shadowRoot); }`);
  check("la pièce v1 du serveur dessine la calculatrice", (await calc("(c) => c.querySelectorAll('.touches button').length")) === 20);
  check("elle part de 0", (await calc("(c) => c.querySelector('.resultat').textContent")) === "0");
  const taper = async (k) => {
    await toucher(page, (r, x) => [...r.querySelector(".piece[data-type=calculatrice] .contenu > *").shadowRoot.querySelectorAll("button")].find((b) => b.dataset.k === x), k);
    await page.waitForTimeout(60);
  };
  for (const k of ["( )", "1", "2", "+", "3", "( )", "×"]) await taper(k);
  check("en cours de saisie : « … » après un opérateur", (await calc("(c) => c.querySelector('.resultat').textContent")) === "…");
  for (const k of ["2", ",", "5"]) await taper(k);
  check("(12 + 3) × 2,5 = 37,5", (await calc("(c) => c.querySelector('.resultat').textContent")) === "37,5");
  await taper("=");
  check("« = » garde le résultat et montre le calcul", (await calc("(c) => c.querySelector('.expr').textContent")).includes("× 2,5"));
  for (const k of ["÷", "0"]) await taper(k);
  check("÷ 0 : « impossible », sans planter", (await calc("(c) => c.querySelector('.resultat').textContent")) === "impossible");
  await taper("C");
  check("C remet à zéro", (await calc("(c) => c.querySelector('.resultat').textContent")) === "0");
  const tailles = await calc("(c) => [...c.querySelectorAll('.touches button')].map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); })");
  check(`touches d'au moins 56 px (la plus petite : ${Math.round(Math.min(...tailles))} px)`, tailles.every((t) => t >= 56));
  const bord = await calc("(c) => [...c.querySelectorAll('.touches button')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= 1080; })");
  check("aucune touche coupée au bord", bord === true);
  // Une capture avec un calcul à l'écran.
  for (const k of ["1", "4", "5", "0", "×", "1", "2", "−", "3", "%"]) await taper(k);
  check("1 450 × 12 − 3 % = 16 878", (await calc("(c) => c.querySelector('.resultat').textContent")) === "16 878");
  await page.waitForTimeout(400);
  fs.mkdirSync(SORTIE, { recursive: true });
  const nom = path.join(SORTIE, "L7-calculatrice.png");
  await page.screenshot({ path: nom });
  if (CAPTURES) fs.copyFileSync(nom, path.join(CAPTURES, "L7-calculatrice.png"));
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
