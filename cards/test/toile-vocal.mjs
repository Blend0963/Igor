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

let arrets = 0;
const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, routes: (p, m) => { if (p === "/toile/arreter" && m === "POST") { arrets++; return [200, { ok: true }]; } return undefined; } });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");

// 1. « Igor » entendu : la pilule s'étire en zone d'écoute (A2, croquis 168), le mur passe derrière la vitre.
const ZONE = () => document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute:not(.rentre)");
const zone = (page) => dansToile(page, (r) => { const z = r.querySelector(".ecoute:not(.rentre)"); if (!z) return null; const b = z.getBoundingClientRect();
  return { etat: z.dataset.etat, texte: z.textContent, x: b.x, largeur: b.width, hauteur: b.height, bas: window.innerHeight - b.bottom,
    barre: r.querySelector(".barre").classList.contains("ecoute-partie"), vitre: r.host.dataset.vitre || "" }; });
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "ecoute" } };
await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; const z = r.querySelector(".ecoute"); return z && z.dataset.etat === "ecoute"; }, 5000);
await page.waitForTimeout(900); // le ressort de la pilule
const ecoute = await zone(page);
check("l'écoute : la zone rouge en bas, « Igor écoute », × Annuler", ecoute && ecoute.etat === "ecoute" && /Igor écoute/i.test(ecoute.texte) && ecoute.largeur >= 1000 && ecoute.hauteur >= 120 && ecoute.hauteur <= 140 && ecoute.bas >= 20 && ecoute.bas <= 28, JSON.stringify(ecoute));
check("l'écoute : la barre s'est dissoute, le mur est derrière la vitre « igor »", ecoute && ecoute.barre && ecoute.vitre === "igor", JSON.stringify(ecoute));
check("l'écoute : plus de grand voile plein écran ni de petite pastille", await dansToile(page, (r) => !r.querySelector(".voix-grand") && !r.querySelector(".pastille-dite")));
check("l'écoute : la toile n'est pas ouverte", (await dansToile(page, (r) => r.host.dataset.mode)) === "veille");
await capture(page, "vocal-ecoute.png");

// 2. La phrase entendue : la page d'une demande écrite, « Igor regarde… », puis la pièce du tour.
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "demande", demande: ENTENDU }, en_cours: { demande: "d1", pieces: [] } };
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile", 5000);
check("la demande : « Igor regarde… » est là", await dansToile(page, (r) => { const e = r.querySelector(".regarde"); return !!e && !e.hidden; }));
const reflechit = await zone(page);
check("la demande : la zone réfléchit (ambre) et montre la phrase entendue", reflechit && reflechit.etat === "reflechit" && /Igor réfléchit/i.test(reflechit.texte) && reflechit.texte.includes(ENTENDU), JSON.stringify(reflechit));
await capture(page, "vocal-reflechit.png");
site.etat = { mode: "veille", version: 1, vocal: { id: 1, phase: "demande", demande: ENTENDU }, en_cours: { demande: "d1", pieces: [piece] } };
await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 5000);

// 3. La fin : le plan est publié (source « mur », jetons refaits) ; plusieurs relectures ne doublent rien. Igor parle : la vitre
// se lève (la réponse se lit), la zone devient « Igor répond » avec ■ Stop, le temps estimé de la dire, puis elle rentre.
site.etat = { mode: "toile", version: 9, vocal: { id: 1, phase: "fin", demande: ENTENDU }, plan: { ...plan, source: "mur", pieces: [{ ...piece, jeton: "refait" }] }, recent_id: "rec-1" };
await attendre(page, () => { const z = document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"); return z && z.dataset.etat === "parle"; }, 5000);
await page.waitForTimeout(900);
const p1 = await zone(page);
check("la fin : « Igor répond » et un grand Stop, la vitre levée", p1 && p1.etat === "parle" && /Stop/.test(p1.texte) && p1.vitre === "", JSON.stringify(p1));
await capture(page, "vocal-parle.png");
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"), 14000);
check("la fin : la zone rentre, la barre revient", !(await zone(page)) && !(await dansToile(page, (r) => r.querySelector(".barre").classList.contains("ecoute-partie"))));
check(`la fin : la phrase d'Igor n'apparaît qu'une fois (${await occurrences(page, PHRASE.slice(0, 40))})`, (await occurrences(page, PHRASE.slice(0, 40))) === 1);
check(`la fin : la phrase entendue n'apparaît qu'une fois (${await occurrences(page, ENTENDU)})`, (await occurrences(page, ENTENDU)) === 1);
check("la fin : aucun échange dans le fil d'avant (pas de double)", (await dansToile(page, (r) => r.querySelectorAll(".avant .ech").length)) === 0);
check("la fin : une seule pièce", (await dansToile(page, (r) => r.querySelectorAll(".pile .piece").length)) === 1);
check("la fin : « Igor regarde… » est parti", await dansToile(page, (r) => { const e = r.querySelector(".regarde"); return !e || e.hidden; }));
await capture(page, "vocal.png");

// 3 bis. « Tais-toi » (0.96.0) : la réponse affichée se ferme, retour à l'accueil, aucune page ouverte.
site.etat = { mode: "toile", version: 9, vocal: { id: 5, phase: "silence" } };
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille", 6000);
check("« tais-toi » : la réponse d'Igor est fermée, le mur revient à l'accueil", (await dansToile(page, (r) => r.host.dataset.mode)) === "veille");
site.etat = { mode: "veille", version: 9, vocal: { id: 6, phase: "ecoute" } };
await attendre(page, ZONE, 5000);
site.etat = { mode: "toile", version: 9, vocal: { id: 6, phase: "silence" } };
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"), 6000);
check("« tais-toi » : la zone rentre aussitôt, la vitre est levée", !(await zone(page)) && (await dansToile(page, (r) => !r.host.dataset.vitre)));

// 3 ter. Annuler pendant l'écoute : un toucher sur la zone → POST /toile/arreter, « Annulé » 1,5 s dans la pilule.
site.etat = { mode: "veille", version: 9, vocal: { id: 7, phase: "ecoute" } };
await attendre(page, ZONE, 5000);
await page.waitForTimeout(700);
const zc = await dansToile(page, (r) => { const b = r.querySelector(".ecoute .croix").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
await page.mouse.click(zc.x, zc.y);
await page.waitForTimeout(700);
check("× : la demande d'arrêt part au site", arrets === 1, String(arrets));
const annule = await dansToile(page, (r) => { const z = r.querySelector(".ecoute"); return z ? { etat: z.dataset.etat, t: z.querySelector(".arret").textContent } : null; });
check("× : « Annulé » reste dans la pilule", annule && annule.etat === "arrete" && annule.t === "Annulé", JSON.stringify(annule));
await capture(page, "vocal-annule.png");
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute"), 4000);
check("× : puis la pilule revient", !(await dansToile(page, (r) => !!r.querySelector(".ecoute"))));

// 4. Un échec : l'erreur d'une demande écrite, avec « Réessayer ».
site.etat = { mode: "toile", version: 10, vocal: { id: 2, phase: "echec", demande: "allume le salon" } };
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".erreur"), 6000);
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".ecoute:not(.rentre)"), 3000);
check("l'échec : aucune zone ne reste ouverte", !(await zone(page)));
check("l'échec : l'erreur est dite", (await dansToile(page, (r) => (r.querySelector(".erreur") || {}).textContent || "")).includes("n'a pas pu répondre"));
check("aucune erreur de la page", !site.erreurs);
await page.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
