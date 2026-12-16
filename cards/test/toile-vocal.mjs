// Le tour dit à l'oreille, rejoué comme le fait le vrai site (/toile/etat, champ `vocal`) : une écoute, la phrase entendue sur LA
// page d'une demande écrite, la pièce au fil du tour, puis le plan publié. Règle : la phrase d'Igor n'apparaît qu'UNE fois (ni
// doublée par la republication du plan, ni dans le fil d'avant : la correction de la 0.90.3 tient pour un tour vocal) ; la phrase
// entendue s'affiche une fois ; un second tour a son propre id.
//   node cards/test/toile-vocal.mjs     (capture vocal.png dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, attendre, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();
const PHRASE = "Il est quatorze heures dix, monsieur, et vous avez un rendez-vous à quinze heures trente avec votre dentiste.";
const ENTENDU = "quelle heure est-il Igor";
const piece = { id: "pAAAAAAAAAA", type: "texte", sorte: "composee", titre: "L'heure", corps: "Quatorze heures dix.", donnees: {} };
const plan = { v: 1, phrase: PHRASE, niveau: 2, raison: "essai", suite: [], pieces: [piece] };
const occurrences = (page, texte) => dansToile(page, (r, p) => {
  const t = (n) => (n.textContent || "").replace(/\s+/g, " ");
  const tout = t(r) + " " + [...r.querySelectorAll("*")].filter((n) => n.shadowRoot).map((n) => t(n.shadowRoot)).join(" ");
  return tout.split(p).length - 1;
}, texte);

const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 } });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");

// 1. « Igor » entendu : l'animation d'écoute, rien d'autre.
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "ecoute" } };
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".pastille-dite"), 5000);
check("l'écoute : la pastille « Igor écoute… » est là", (await dansToile(page, (r) => (r.querySelector(".pastille-dite") || {}).textContent || "")).includes("Igor écoute"));
check("l'écoute : la toile n'est pas ouverte", (await dansToile(page, (r) => r.ownerDocument.querySelector("igor-toile").dataset.mode)) === "veille");

// 2. La phrase entendue : la page d'une demande écrite, « Igor regarde… », puis la pièce du tour.
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "demande", demande: ENTENDU }, en_cours: { demande: "d1", pieces: [] } };
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile", 5000);
check("la demande : la phrase entendue s'affiche (une fois)", (await occurrences(page, "« " + ENTENDU + " »")) === 1);
check("la demande : « Igor regarde… » est là", await dansToile(page, (r) => { const e = r.querySelector(".regarde"); return !!e && !e.hidden; }));
check("la demande : l'écoute est partie", await dansToile(page, (r) => !r.querySelector(".pastille-dite")));
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "demande", demande: ENTENDU }, en_cours: { demande: "d1", pieces: [piece] } };
await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 5000);

// 3. La fin : le plan est publié (source « mur », jetons refaits) ; plusieurs relectures ne doublent rien.
site.etat = { mode: "toile", version: 9, vocal: { id: 1, phase: "fin", demande: ENTENDU }, plan: { ...plan, source: "mur", pieces: [{ ...piece, jeton: "refait" }] }, recent_id: "rec-1" };
await page.waitForTimeout(7000);
check(`la fin : la phrase d'Igor n'apparaît qu'une fois (${await occurrences(page, PHRASE.slice(0, 40))})`, (await occurrences(page, PHRASE.slice(0, 40))) === 1);
check(`la fin : la phrase entendue n'apparaît qu'une fois (${await occurrences(page, ENTENDU)})`, (await occurrences(page, ENTENDU)) === 1);
check("la fin : aucun échange dans le fil d'avant (pas de double)", (await dansToile(page, (r) => r.querySelectorAll(".avant .ech").length)) === 0);
check("la fin : une seule pièce", (await dansToile(page, (r) => r.querySelectorAll(".pile .piece").length)) === 1);
check("la fin : « Igor regarde… » est parti", await dansToile(page, (r) => { const e = r.querySelector(".regarde"); return !e || e.hidden; }));
await capture(page, "vocal.png");

// 3 bis. « Tais-toi » (0.96.0) : la réponse affichée se ferme, retour à l'accueil, aucune page ouverte.
site.etat = { mode: "toile", version: 9, vocal: { id: 5, phase: "silence" } };
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille", 6000);
check("« tais-toi » : la réponse d'Igor est fermée, le mur revient à l'accueil", (await dansToile(page, (r) => r.ownerDocument.querySelector("igor-toile").dataset.mode)) === "veille");

// 4. Un échec : l'erreur d'une demande écrite, avec « Réessayer ».
site.etat = { mode: "toile", version: 10, vocal: { id: 2, phase: "echec", demande: "allume le salon" } };
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".erreur"), 6000);
check("l'échec : l'erreur est dite", (await dansToile(page, (r) => (r.querySelector(".erreur") || {}).textContent || "")).includes("n'a pas pu répondre"));
check("aucune erreur de la page", !site.erreurs);
await page.close();
await browser.close();
bilan();
