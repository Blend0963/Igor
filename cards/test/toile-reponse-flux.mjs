// Le flux réel d'une réponse d'Igor au mur, rejoué dans l'ordre : la question, des relectures de /toile/etat qui rendent
// les pièces au fil du tour (en_cours), la réponse de /toile/demander, puis /toile/etat qui republie le même plan SOUS UNE
// AUTRE FORME (champ « source », jetons refaits : c'est ce que fait le vrai site). Règle : le texte d'Igor pour ce tour
// n'apparaît qu'UNE fois à l'écran (ni en grand et en petit, ni dans le fil d'avant), pour chaque type de pièce.
//   node cards/test/toile-reponse-flux.mjs     (capture reponse-flux.png dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();
const PHRASE = "Voici les données de la nuit, monsieur : la consommation est stable autour de 620 W en soirée, chute vers 300 W après minuit, puis pic à plus de 2,5 kW au réveil.";
const lignes = Array.from({ length: 12 }, (_, h) => [String(h).padStart(2, "0") + "h", 300 + ((h * 97) % 400)]);
const PIECES = {
  texte: { id: "pAAAAAAAAAA", type: "texte", sorte: "composee", titre: "Consommation électrique — nuit du 13 au 14 décembre 2026", corps: "Détail de la nuit.", donnees: {} },
  tableau: { id: "pBBBBBBBBBB", type: "tableau", sorte: "composee", titre: "Consommation électrique — nuit du 13 au 14 décembre 2026", colonnes: ["Heure", "Puissance moyenne (W)"], lignes, donnees: {} },
  calculatrice: { id: "pCCCCCCCCCC", type: "calculatrice", sorte: "native", titre: "Calculatrice", ref: {}, donnees: {}, boutons: [] },
};
const occurrences = (page) => dansToile(page, (r, p) => {
  const t = (n) => (n.textContent || "").replace(/\s+/g, " ");
  const tout = t(r) + " " + [...r.querySelectorAll("*")].filter((n) => n.shadowRoot).map((n) => t(n.shadowRoot)).join(" ");
  return tout.split(p.slice(0, 40)).length - 1;
}, PHRASE);

for (const [type, piece] of Object.entries(PIECES)) {
  const plan = { v: 1, phrase: PHRASE, niveau: 2, raison: "essai", suite: [], pieces: [piece] };
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  // La réponse n'arrive qu'après ~5 s ; le cœur publie entre-temps la pièce (en_cours), puis le plan, autrement écrit.
  site.repondre = async () => {
    setTimeout(() => { site.etat = { mode: "toile", version: 9, source: "mur", plan: { ...plan, source: "mur", pieces: [{ ...piece, jeton: "refait" }] } }; }, 5300);
    return [200, { plan, recent_id: "rec-1" }, 5000];
  };
  site.etat = { mode: "veille", version: 1, en_cours: { demande: "d1", pieces: [] } };
  await toucher(page, (r) => r.querySelector(".barre .demande"));
  await dansToile(page, `(r) => { const c = r.querySelector(".demander .champ"); c.value = "fais moi tableau et graph pour test"; r.querySelector(".demander .envoyer").click(); }`);
  await page.waitForTimeout(1500);
  site.etat = { mode: "veille", version: 1, en_cours: { demande: "d1", pieces: [piece] } };
  await attendre(page, () => document.querySelectorAll("igor-toile").length === 1 && document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 4000);
  // Fin du tour, puis plusieurs relectures du plan republié.
  await page.waitForTimeout(5500);
  await page.waitForTimeout(3500);
  check(`${type} : le texte d'Igor n'apparaît qu'une fois à l'écran (${await occurrences(page)} fois)`, (await occurrences(page)) === 1);
  check(`${type} : un seul échange dans le fil au plus, jamais le même tour deux fois`, (await dansToile(page, (r) => r.querySelectorAll(".avant .ech").length)) === 0);
  check(`${type} : « Igor regarde… » est parti`, await dansToile(page, (r) => { const e = r.querySelector(".regarde"); return !e || e.hidden; }));
  check(`${type} : une seule pièce à l'écran`, (await dansToile(page, (r) => r.querySelectorAll(".pile .piece").length)) === 1);
  if (type === "tableau") await capture(page, "reponse-flux.png");
  check(`${type} : aucune erreur de la page`, !site.erreurs);
  await page.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
