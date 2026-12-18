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

// 1. « Igor » entendu : le grand œil d'Igor (Regard, croquis 143) couvre l'écran, rien d'autre.
const voix = (page) => dansToile(page, (r) => { const v = r.querySelector(".voix-grand"); if (!v) return null; const b = v.getBoundingClientRect();
  const o = r.querySelector(".voix-oeil"), ob = o && o.getBoundingClientRect(), logo = r.querySelector(".haut .oeil");
  return { phase: v.dataset.phase, texte: v.textContent, largeur: b.width, hauteur: b.height, oeil: !!o && ob.width >= 500, logoCache: getComputedStyle(logo).visibility === "hidden" }; });
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "ecoute" } };
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".voix-grand"), 5000);
await page.waitForTimeout(900); // le vol de l'œil jusqu'au milieu
const ecoute = await voix(page);
check("l'écoute : le grand œil couvre l'écran, « Igor écoute »", ecoute && ecoute.phase === "ecoute" && ecoute.texte.includes("Igor écoute") && ecoute.largeur >= 1000 && ecoute.hauteur >= 1800 && ecoute.oeil, JSON.stringify(ecoute));
check("l'écoute : c'est l'œil du haut à gauche qui est parti au milieu", ecoute && ecoute.logoCache, JSON.stringify(ecoute));
check("l'écoute : plus de petite pastille", await dansToile(page, (r) => !r.querySelector(".pastille-dite")));
check("l'écoute : la toile n'est pas ouverte", (await dansToile(page, (r) => r.ownerDocument.querySelector("igor-toile").dataset.mode)) === "veille");
await capture(page, "vocal-ecoute.png");

// 2. La phrase entendue : la page d'une demande écrite, « Igor regarde… », puis la pièce du tour.
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "demande", demande: ENTENDU }, en_cours: { demande: "d1", pieces: [] } };
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile", 5000);
check("la demande : la phrase entendue s'affiche (une fois)", (await occurrences(page, "« " + ENTENDU + " »")) === 1);
check("la demande : « Igor regarde… » est là", await dansToile(page, (r) => { const e = r.querySelector(".regarde"); return !!e && !e.hidden; }));
const reflechit = await voix(page);
check("la demande : l'œil réfléchit et montre la phrase entendue", reflechit && reflechit.phase === "reflechit" && reflechit.texte.includes("Igor réfléchit") && reflechit.texte.includes(ENTENDU), JSON.stringify(reflechit));
await capture(page, "vocal-reflechit.png");
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".voix-grand"), 5000);
check("la demande : le grand œil s'efface et laisse la page de réponse", !(await voix(page)));
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "demande", demande: ENTENDU }, en_cours: { demande: "d1", pieces: [piece] } };
await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 5000);

// 3. La fin : le plan est publié (source « mur », jetons refaits) ; plusieurs relectures ne doublent rien. Igor parle : son
// œil animé au-dessus de sa phrase, le temps estimé de la dire, puis « c'est fait » (vert) et il s'en va.
const parle = (page) => dansToile(page, (r) => { const o = r.querySelector(".voix-oeil"), pl = r.querySelector(".voix-place"); if (!o) return null;
  const a = o.getBoundingClientRect(), b = pl ? pl.getBoundingClientRect() : null;
  return { etat: o.dataset.etat, surPlace: !!b && Math.abs(a.x + a.width / 2 - (b.x + b.width / 2)) < 4 && Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)) < 4, avantPhrase: !!pl && pl.nextElementSibling === r.querySelector(".phrase") }; });
const logoVisible = (page) => dansToile(page, (r) => getComputedStyle(r.querySelector(".haut .oeil")).visibility !== "hidden");
site.etat = { mode: "toile", version: 9, vocal: { id: 1, phase: "fin", demande: ENTENDU }, plan: { ...plan, source: "mur", pieces: [{ ...piece, jeton: "refait" }] }, recent_id: "rec-1" };
await attendre(page, () => { const o = document.querySelector("igor-toile").shadowRoot.querySelector(".voix-oeil"); return o && o.dataset.etat === "parle"; }, 5000);
await page.waitForTimeout(1500);
const p1 = await parle(page);
check("la fin : Igor parle, l'œil posé au-dessus de sa phrase", p1 && p1.etat === "parle" && p1.surPlace && p1.avantPhrase, JSON.stringify(p1));
await capture(page, "vocal-parle.png");
await attendre(page, () => { const v = document.querySelector("igor-toile").shadowRoot.querySelector(".voix-oeil"); return v && v.dataset.etat === "fait"; }, 12000);
check("la fin : puis « c'est fait »", ((await parle(page)) || {}).etat === "fait");
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".voix-oeil"), 5000);
check("la fin : l'œil reprend sa place en haut à gauche", !(await parle(page)) && (await logoVisible(page)));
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
// « Tais-toi » pendant qu'Igor parle : son œil s'arrête aussitôt.
site.etat = { mode: "veille", version: 9, vocal: { id: 6, phase: "ecoute" } };
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".voix-grand"), 5000);
site.etat = { mode: "toile", version: 9, vocal: { id: 6, phase: "silence" } };
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".voix-grand"), 6000);
await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return !r.querySelector(".voix-oeil") && !r.querySelector(".voix-grand"); }, 3000);
check("« tais-toi » : le grand œil disparaît, l'œil rentre à sa place", !(await voix(page)) && !(await parle(page)) && (await logoVisible(page)));

// 4. Un échec : l'erreur d'une demande écrite, avec « Réessayer ».
site.etat = { mode: "toile", version: 10, vocal: { id: 2, phase: "echec", demande: "allume le salon" } };
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".erreur"), 6000);
await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return !r.querySelector(".voix-oeil") && !r.querySelector(".voix-grand"); }, 3000);
check("l'échec : aucun œil ne reste, le logo est revenu", !(await voix(page)) && !(await parle(page)) && (await logoVisible(page)));
check("l'échec : l'erreur est dite", (await dansToile(page, (r) => (r.querySelector(".erreur") || {}).textContent || "")).includes("n'a pas pu répondre"));
check("aucune erreur de la page", !site.erreurs);
await page.close();
await browser.close();
bilan();
