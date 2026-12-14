// Essai d'une réponse d'Igor au mur (0.90.2) : phrase non doublée, lien Markdown coupé rendu en texte, titre coupé à
// la fin d'un mot, rien de fixe dans le contenu, ni « Plein écran » ni boutons en double, tableau lisible (barres, max, total).
//   node cards/test/toile-reponse.mjs     (captures reponse-actus.png et reponse-tableau.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, capture } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const texte = "Voici les actualités du jour, monsieur :\n\n- **Serbie** : des explosions près de Belgrade. ([Euronews](https://www.euronews.com/video/2026/12/13/latest-news-bulletin-dece";
const lignes = Array.from({ length: 24 }, (_, h) => [String(h).padStart(2, "0") + "h", 300 + ((h * 97) % 400) + (h === 19 ? 2000 : 0)]);
const plan = {
  v: 1, phrase: "Voici les actualités du jour, monsieur :\n\n- **Serbie** : des explosions près de Belgrade. ([Euronews](https://www.euronews.com/video/2026/12/13/latest-news-bulletin-dece", niveau: 2, raison: "essai", suite: [],
  pieces: [
    { id: "pAAAAAAAAAA", type: "texte", sorte: "composee", titre: "Actualités", corps: texte, donnees: {} },
    { id: "pBBBBBBBBBB", type: "tableau", sorte: "composee", titre: "Consommation électrique — 13 décembre 2026", colonnes: ["Heure", "Puissance moyenne (W)"], lignes, donnees: {} },
  ],
};
const { page, site } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan } });
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(1200);
const q = (f) => dansToile(page, f);
check("la phrase n'est pas redite en grand quand une pièce texte la reprend", await q((r) => r.querySelector(".phrase").textContent.trim() === ""));
check("lien Markdown coupé : pas d'adresse brute, pas de crochets", await q((r) => !/https?:|\]\(|\[Euronews/.test(r.textContent) || ![...r.querySelectorAll("igor-piece-texte")].some((p) => /https?:|\]\(/.test(p.shadowRoot.textContent))));
check("aucun « Plein écran » nulle part", await q((r) => ![...r.querySelectorAll("button")].some((b) => /Plein écran/.test(b.textContent))));
check("« Épingler » reste, une fois par pièce", (await q((r) => [...r.querySelectorAll(".p-actions .epingler")].length)) === 2);
check("la zone de contenu défile (rien de fixe, rien sous le dock)", await q((r) => { const v = r.querySelector(".vue"); return getComputedStyle(v).overflowY === "auto" && [...r.querySelectorAll(".piece")].every((p) => getComputedStyle(p).position !== "fixed" && getComputedStyle(p).position !== "sticky"); }));
check("le tableau : barres, maximum en évidence, ligne Moyenne", await q((r) => { const t = r.querySelector("igor-piece-tableau").shadowRoot; return t.querySelectorAll("td.max").length === 1 && t.querySelectorAll("td[style*=gradient]").length >= 24 && !!t.querySelector("tr.total"); }));
await capture(page, "reponse-actus.png");
await page.evaluate(() => { const v = document.querySelector("igor-toile").shadowRoot.querySelector(".vue"); v.scrollTop = v.scrollHeight; });
await page.waitForTimeout(300);
await capture(page, "reponse-tableau.png");
check("aucune erreur de la page", !site.erreurs);
// La pièce carte native (0.90.2) : une vignette propre (plus de hachures ni de point rouge), un seul bouton.
{
  const plan2 = { v: 1, phrase: "La carte est ouverte.", niveau: 2, raison: "essai", suite: [], pieces: [{ id: "pCCCCCCCCCC", type: "explorer", sorte: "native", titre: "Carte", ref: {}, donnees: { maison: true, centre: { lat: 45.76, lon: 4.84 }, zoom: 14 } }] };
  const m = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan: plan2 } });
  await attendre(m.page, () => !!document.querySelector("igor-toile"));
  await m.page.waitForTimeout(1200);
  const info = await dansToile(m.page, (r) => { const p = r.querySelector("igor-piece-explorer"), s = p && p.shadowRoot; return { btn: s ? [...s.querySelectorAll("button")].map((b) => b.textContent) : [], plein: [...r.querySelectorAll("button")].some((b) => /Plein/.test(b.textContent)), epingler: r.querySelectorAll(".p-actions").length, rouge: s ? !s.querySelector(".apercu i") : false }; });
  check("carte native : deux boutons (Ouvrir l'Explorer, Envoyer au téléphone), ni Plein écran ni autre rangée", info.btn.join("|") === "Ouvrir l'Explorer|Envoyer au téléphone" && !info.plein && info.epingler === 0);
  check("carte native : plus de point rouge géant", info.rouge);
  await capture(m.page, "carte-native.png");
}
await browser.close();
process.exit(bilan() ? 1 : 0);
