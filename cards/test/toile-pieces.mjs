// Essai des pièces natives de la toile (T9) : calculatrice, minuteur, tableau, texte, fabriquerPiece.
//   node cards/test/toile-pieces.mjs
import { playwright, check, bilan, ouvrirMur, mode, dansToile, toucher, attendre, avancer, capture, accueil } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();

// ---------- calculatrice : l'analyseur ----------
{
  const { page, context } = await ouvrirMur(browser, {});
  await attendre(page, () => !!window.IgorToile);
  const calc = (e) => page.evaluate((x) => window.IgorToile.calculer(x), e);
  check("1 450 × 12 − 3 % = 16 878", (await calc("1 450 × 12 − 3 %")) === "16 878");
  check("2+3×4 = 14", (await calc("2+3×4")) === "14");
  check("1÷0 : impossible", (await calc("1÷0")) === "impossible");
  check("alert(1) : impossible", (await calc("alert(1)")) === "impossible");
  check("(2+3)×4 = 20", (await calc("(2+3)×4")) === "20");
  check("virgule décimale : 1,5 + 2,25 = 3,75", (await calc("1,5 + 2,25")) === "3,75");
  check("50 % = 0,5", (await calc("50 %")) === "0,5");
  check("200 × 10 % = 20", (await calc("200 × 10 %")) === "20");
  check("0,1 + 0,2 = 0,3 (sans les décimales parasites)", (await calc("0,1 + 0,2")) === "0,3");
  check("minuteur : 600 s affiche 10:00", await page.evaluate(() => { const e = window.IgorToile.fabriquerPiece({ type: "minuteur", secondes: 600, nom: "essai" }, null); document.body.appendChild(e); const t = e.shadowRoot.querySelector(".reste").textContent; e.fermer(); e.remove(); return t === "10:00"; }));
  check("parenthèse non fermée : impossible", (await calc("(2+3")) === "impossible");
  check("aucun eval dans les pièces (source)", await page.evaluate(() => !/\beval\s*\(|new Function/.test(window.IgorToile.calculer.toString())));
  await context.close();
}

// ---------- calculatrice et minuteur dans la toile (horloge simulée) ----------
{
  const plan = { phrase: "La calculatrice, et un minuteur de 10 minutes pour le gratin.", niveau: 1, raison: "compris par Igor · sans Mistral", pieces: [
    { type: "calculatrice", expression: "1 450 x 12 - 3 %" }, { type: "minuteur", secondes: 600, nom: "gratin" }] };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan }, horloge: new Date("2026-12-12T18:00:00") });
  await avancer(page, 2500, 500);
  check("la toile montre la calculatrice et le minuteur", (await mode(page)) === "toile" && (await dansToile(page, (r) => [...r.querySelectorAll(".pile .piece")].map((p) => p.dataset.type).join(","))) === "calculatrice,minuteur");
  const calc = (f) => dansToile(page, `(r) => { const c = r.querySelector(".piece[data-type=calculatrice] .contenu > *").shadowRoot; return (${f})(c); }`);
  check("la calculatrice part de l'expression du plan", (await calc("(c) => c.querySelector('.resultat').textContent")) === "16 878");
  // Au doigt : C, 7, ×, 6, =
  for (const k of ["C", "7", "×", "6", "="]) {
    await page.evaluate((k) => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".piece[data-type=calculatrice] .contenu > *").shadowRoot; const b = [...c.querySelectorAll("button")].find((x) => x.dataset.k === k); const r = b.getBoundingClientRect(); window.__pt = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, k);
    const pt = await page.evaluate(() => window.__pt);
    await page.mouse.click(pt.x, pt.y);
  }
  check("au doigt : 7 × 6 = 42", (await calc("(c) => c.querySelector('.resultat').textContent")) === "42");
  const min = (f) => dansToile(page, `(r) => { const c = r.querySelector(".piece[data-type=minuteur] .contenu > *").shadowRoot; return (${f})(c); }`);
  check("minuteur : au départ, à peine entamé (2,5 s plus tard : 9:58)", /^9:5\d$/.test(await min("(c) => c.querySelector('.reste').textContent")));
  check("minuteur : son nom est affiché", (await min("(c) => c.textContent")).includes("gratin"));
  await avancer(page, 125000, 2000);
  check("minuteur : le décompte descend", /^7:5\d$/.test(await min("(c) => c.querySelector('.reste').textContent")));
  await capture(page, "toile-minuteur.png");
  // Rechargement : l'heure de fin est gardée.
  await page.reload();
  await avancer(page, 2500, 500);
  check("minuteur : survit au rechargement de la page", /^7:[45]\d$/.test(await min("(c) => c.querySelector('.reste').textContent")));
  site.etat = { mode: "veille", version: 2 };
  await avancer(page, 4000, 1000);
  check("minuteur en cours : la veille ne le cache pas", (await mode(page)) === "toile");
  await avancer(page, 480000, 2000);
  check("horloge avancée de 600 s : « Fini »", (await min("(c) => c.querySelector('.reste').textContent")) === "Fini");
  check("à la fin, un son court est joué", await page.evaluate(() => (window.__igorSon || 0) >= 1));
  await accueil(page);
  check("Accueil depuis le minuteur fini : la veille", (await mode(page)) === "veille");
  await context.close();
}

// ---------- la pièce minuteur et l'accueil partagent un seul magasin de minuteurs ----------
{
  const plan = { phrase: "Un minuteur de 5 minutes pour les pâtes.", niveau: 1, raison: "", pieces: [{ type: "minuteur", secondes: 300, nom: "pâtes" }] };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan }, horloge: new Date("2026-12-12T18:00:00") });
  await avancer(page, 2500, 500);
  const magasin = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("igor.mur.minuteurs") || "[]"));
  let l = await magasin();
  check("minuteur multiple : la pièce est rangée dans le magasin des minuteurs du mur", l.length === 1 && l[0].nom === "pâtes" && l[0].duree === 300000);
  const min = (f) => dansToile(page, `(r) => { const c = r.querySelector(".piece[data-type=minuteur] .contenu > *").shadowRoot; return (${f})(c); }`);
  await min("(c) => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Pause').click()");
  l = await magasin();
  check("minuteur multiple : « Pause » est gardée dans le magasin", typeof l[0].pause === "number" && l[0].pause > 290000);
  await avancer(page, 30000, 2000);
  check("minuteur multiple : en pause, le décompte ne bouge plus", /^4:5\d$/.test(await min("(c) => c.querySelector('.reste').textContent")));
  await min("(c) => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Reprendre').click()");
  // Le même plan relu (rechargement) retrouve le même minuteur, sans en créer un second.
  await page.reload();
  await avancer(page, 2500, 500);
  check("minuteur multiple : rechargé, toujours un seul minuteur", (await magasin()).length === 1);
  site.etat = { mode: "veille", version: 2 };
  await accueil(page);
  await avancer(page, 2000, 1000);
  check("minuteur multiple : « Accueil » le laisse tourner, il s'affiche à l'accueil", (await magasin()).length === 1 && (await dansToile(page, (r) => r.querySelectorAll(".minuteurs-cours .carte.minut").length)) >= 1);
  const avant = await page.evaluate(() => window.__igorSon || 0);
  await avancer(page, 300000, 5000);
  check("minuteur multiple : à la fin, un seul son, même montré à l'accueil", (await page.evaluate(() => window.__igorSon || 0)) - avant === 1);
  await context.close();
}
{
  const plan = { phrase: "Un minuteur.", niveau: 1, raison: "", pieces: [{ type: "minuteur", secondes: 120, nom: "œufs" }] };
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan }, horloge: new Date("2026-12-12T18:00:00") });
  await avancer(page, 2500, 500);
  await dansToile(page, (r) => r.querySelector(".piece[data-type=minuteur] .fermer").click());
  await avancer(page, 1000, 500);
  check("minuteur multiple : la croix de la pièce l'arrête (retiré du magasin)", (await page.evaluate(() => JSON.parse(sessionStorage.getItem("igor.mur.minuteurs") || "[]").length)) === 0);
  await context.close();
}

// ---------- capture de la calculatrice (sans horloge simulée : les animations vont à leur rythme) ----------
{
  const plan = { phrase: "La météo de ce week-end, et la calculatrice.", niveau: 1, raison: "", pieces: [{ type: "meteo" }, { type: "calculatrice", expression: "1 450 x 12 - 3 %" }] };
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(2500);
  check("capture : la calculatrice affiche 16 878", (await dansToile(page, (r) => r.querySelector(".piece[data-type=calculatrice] .contenu > *").shadowRoot.querySelector(".resultat").textContent)) === "16 878");
  await capture(page, "toile-calculatrice.png");
  await context.close();
}

// ---------- tableau : tri, défilement ----------
{
  const lignes = Array.from({ length: 30 }, (_, i) => ["S" + i, "c", (((i * 7) % 30) + 0.5).toFixed(2).replace(".", ",") + " €", 2000 + i]);
  const plan = { phrase: "Un long tableau.", niveau: 2, raison: "essai", pieces: [{ type: "tableau", titre: "Long", colonnes: ["Service", "Catégorie", "Prix", "Depuis"], lignes }] };
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
  await page.waitForTimeout(500);
  const tab = (f) => dansToile(page, `(r) => { const c = r.querySelector(".piece[data-type=tableau] .contenu > *").shadowRoot; return (${f})(c); }`);
  const prix = () => tab("(c) => [...c.querySelectorAll('tbody tr')].map((tr) => parseFloat(tr.children[2].textContent.replace(',', '.')))");
  await toucher(page, (r) => [...r.querySelector(".piece[data-type=tableau] .contenu > *").shadowRoot.querySelectorAll("th")].find((t) => t.textContent.includes("Prix")));
  let p = await prix();
  check("toucher « Prix » trie par ordre croissant", p.every((v, i) => i === 0 || p[i - 1] <= v));
  await toucher(page, (r) => [...r.querySelector(".piece[data-type=tableau] .contenu > *").shadowRoot.querySelectorAll("th")].find((t) => t.textContent.includes("Prix")));
  p = await prix();
  check("retoucher trie par ordre décroissant", p.every((v, i) => i === 0 || p[i - 1] >= v));
  check("le tableau défile (lignes au-delà de la hauteur)", await tab("(c) => { const d = c.querySelector('.defile'); return d.scrollHeight > d.clientHeight; }"));
  check("le tableau est coupé à 50 lignes et 8 colonnes au plus", await page.evaluate(() => {
    const e = window.IgorToile.fabriquerPiece({ type: "tableau", titre: "x", colonnes: Array.from({ length: 12 }, (_, i) => "c" + i), lignes: Array.from({ length: 400 }, () => Array(12).fill(1)) }, null);
    document.body.appendChild(e);
    const ok = e.shadowRoot.querySelectorAll("tbody tr").length === 50 && e.shadowRoot.querySelectorAll("th").length === 8;
    e.remove(); return ok;
  }));
  await context.close();
}

// ---------- fabriquerPiece : cartes existantes ----------
{
  const { page, context } = await ouvrirMur(browser, {});
  await attendre(page, () => !!window.IgorToile);
  const tags = await page.evaluate(() => {
    const h = { states: { "weather.maison": { entity_id: "weather.maison", state: "sunny", attributes: { temperature: 9 } } } };
    const f = (p) => window.IgorToile.fabriquerPiece(p, h);
    const q = (e) => (e.querySelector && e.querySelector("[data-carte]")) || e;
    return {
      meteo: q(f({ type: "meteo" })).localName,
      camera: q(f({ type: "camera", entite: "camera.entree" })).localName,
      graphique: q(f({ type: "graphique", entites: ["sensor.a"], heures: 24 })).localName,
      homelab: q(f({ type: "homelab" })).localName,
      carte: q(f({ type: "carte", id: "x", config: { type: "custom:igor-clock-card" } })).localName,
      inconnu: q(f({ type: "plan-de-vol", url: "http://x" })).localName,
    };
  });
  check("météo : igor-weather-card", tags.meteo === "igor-weather-card");
  check("caméra : igor-camera-card", tags.camera === "igor-camera-card");
  check("graphique : igor-history-card", tags.graphique === "igor-history-card");
  check("home lab : igor-proxmox-card", tags.homelab === "igor-proxmox-card");
  check("carte : la carte du catalogue (IgorSite.createCard)", tags.carte === "igor-clock-card");
  check("type inconnu : « Cette pièce n'existe pas encore ici », jamais d'injection", tags.inconnu === "igor-piece-absente");
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
