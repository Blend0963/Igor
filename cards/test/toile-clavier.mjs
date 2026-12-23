// Essai du clavier d'Igor dans la page du mur (T9b, puis le clavier flottant du croquis 129) : AZERTY, accents
// par appui long, page 123, trois mots proposés, phrases fréquentes, poignée, taille, Valider, Fermer, Accueil.
//   node cards/test/toile-clavier.mjs
import { playwright, check, bilan, ouvrirMur, mode, dansToile, toucher, centre, attendre, capture, accueil, PLAN_DEUX } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan: PLAN_DEUX } });
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "toile");
await page.waitForTimeout(500);

const clavierOuvert = () => dansToile(page, (r) => { const k = r.querySelector("igor-clavier"); return !!k && !k.hidden && !!k.offsetParent; });
const champ = () => dansToile(page, (r) => r.querySelector(".demander .champ").value);
// Le clavier s'ouvre en glissant : une place lue pendant l'ouverture n'est plus celle de la touche l'instant d'après (la
// touche se dérobe sous le pointeur immobile, « pointerleave », et l'appui long s'annule). On attend la fin de ce glissement,
// pas une durée ; les animations sans fin sont laissées.
const pose = () => page.evaluate(() => Promise.all(document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier").getAnimations().filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))).then(() => 0));
const touche = async (t) => {
  await pose();
  const b = await page.evaluate((t) => { const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier"); const e = [...k.shadowRoot.querySelectorAll("button")].find((x) => x.dataset.k === t); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, t);
  if (!b) throw new Error("touche absente : " + t);
  await page.mouse.click(b.x, b.y);
};
// L'appui long sur une lettre, puis l'accent choisi dans la bulle.
const accent = async (lettre, a) => {
  await pose();
  const b = await page.evaluate((t) => { const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier"); const e = [...k.shadowRoot.querySelectorAll(".corps button")].find((x) => x.dataset.k === t); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, lettre);
  await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
  await touche(a);
};
const dansClavier = (fn) => page.evaluate((f) => { const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier"); return new Function("k", "return (" + f + ")(k)")(k); }, fn.toString());

// Sans oreille (ce banc n'en a pas), « Demander à Igor » ouvre le champ, dans la barre, et le clavier au-dessus.
// (Avec une oreille, il la fait écouter : toile-demande.mjs.)
await toucher(page, (r) => r.querySelector(".barre .demande"));
check("« Demander à Igor » ouvre le champ", await dansToile(page, (r) => !!r.querySelector(".demander").offsetParent));
check("le clavier s'ouvre avec le champ", await clavierOuvert());
await toucher(page, (r) => r.querySelector(".demander .fermer-demande"));
check("« Fermer » du champ referme champ et clavier", !(await clavierOuvert()) && (await dansToile(page, (r) => !r.querySelector(".demander").offsetParent)));
await page.waitForTimeout(650); // la barre revient
await toucher(page, (r) => r.querySelector(".barre .demande"));
await toucher(page, (r) => r.querySelector(".demander .champ"));
check("toucher le champ ouvre le clavier", await clavierOuvert());
check("le champ ne fait pas venir un autre clavier (inputmode none)", (await dansToile(page, (r) => r.querySelector(".demander .champ").getAttribute("inputmode"))) === "none");

await touche("m"); await accent("e", "é"); await touche("t"); await accent("e", "é"); await touche("o"); await touche(" ");
await accent("c", "ç"); await touche("a"); await touche(" ");
await touche("123"); await touche("2");
check("appui long : « é », « ç » ; page 123 : « 2 »", (await champ()) === "météo ça 2");
await touche("ABC");
await touche("⌫");
check("effacer retire le dernier caractère", (await champ()) === "météo ça ");
await touche("⇧"); await touche("a");
check("majuscule : une lettre en capitale", (await champ()) === "météo ça A");

// Le champ reste visible au-dessus du clavier, et le clavier ne couvre jamais la barre du bas.
await page.waitForTimeout(500); // la fin de l'animation d'ouverture (0,22 s)
const bc = await centre(page, (r) => r.querySelector(".demander .champ"));
const bk = await page.evaluate(() => { const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier").getBoundingClientRect(); return { top: k.top, bottom: k.bottom }; });
const bb = await page.evaluate(() => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre").getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; });
check("le champ est sous le clavier, à l'écran", bc.y - bc.h / 2 >= bk.bottom - 1 && bc.y + bc.h / 2 <= 1920);
check("le clavier ne couvre pas la barre du bas (clavier " + Math.round(bk.top) + "–" + Math.round(bk.bottom) + ", barre " + Math.round(bb.top) + "–" + Math.round(bb.bottom) + ")", bk.bottom <= bb.top + 1 && bb.bottom <= 1920);
check("les touches font au moins 64 px", await page.evaluate(() => [...document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier").shadowRoot.querySelectorAll("button")].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 64 && r.width >= 64; })));
await capture(page, "toile-clavier.png");

// Trois mots proposés : ceux de la maison d'abord, puis la liste livrée avec la page.
await page.evaluate(() => { window.IgorMotsMaison = ["Salon bleu", "Salle de bain"]; });
for (let i = 0; i < 12; i++) await touche("⌫");
await touche("s"); await touche("a");
const mots = await dansClavier((k) => [...k.shadowRoot.querySelectorAll(".mots button")].map((b) => b.textContent));
check("trois mots proposés, la maison d'abord (" + mots.join(", ") + ")", mots.length === 3 && mots[0] === "salon" && mots[1] === "salle");
await page.evaluate(() => { const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier"); const b = k.shadowRoot.querySelector(".mots button"); const r = b.getBoundingClientRect(); window.__mot = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.click(...(await page.evaluate(() => [window.__mot.x, window.__mot.y])));
check("un mot proposé complète le mot en cours", (await champ()) === "salon ");
// Champ vide : les phrases fréquentes.
for (let i = 0; i < 8; i++) await touche("⌫");
const phrases = await dansClavier((k) => [...k.shadowRoot.querySelectorAll(".mots button.freq")].map((b) => b.textContent));
check("champ vide : des phrases fréquentes", phrases.length >= 1);
// La taille : S, M, L, gardée sur le mur ; la poignée le fait flotter ; un double toucher le recolle.
await page.evaluate(() => { const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier"); const c = k.shadowRoot.querySelector(".coin"); c.click(); });
check("le coin change la taille (L → S) et la garde", (await dansClavier((k) => k.shadowRoot.querySelector(".coin").textContent)) === "S" && JSON.parse(await page.evaluate(() => localStorage.getItem("igor.mur.clavier"))).taille === "S");
// Le temps que la dernière touche se relève (l'appui l'enfonce de 3 %, croquis 176).
await page.waitForTimeout(450);
check("taille S : touches d'au moins 64 px", await dansClavier((k) => [...k.shadowRoot.querySelectorAll("button")].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 64 && r.width >= 64; })));
// Aucune touche ne sort du cadre du clavier : S, M et L, collé et flottant, lettres et chiffres.
{
  const dehors = await page.evaluate(() => {
    const k = document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier"), avant = JSON.stringify(k.reglage), page0 = k.page, rate = [];
    for (const flottant of [false, true]) for (const taille of ["S", "M", "L"]) for (const pg of ["abc", "123"]) {
      Object.assign(k.reglage, { taille, flottant, x: 40, y: 600 }); k.page = pg; k.dessinerTouches(); k.appliquerPlace();
      const c = k.getBoundingClientRect();
      for (const b of k.shadowRoot.querySelectorAll("button")) {
        const r = b.getBoundingClientRect();
        if (r.left < c.left - 0.5 || r.right > c.right + 0.5 || r.top < c.top - 0.5 || r.bottom > c.bottom + 0.5 || r.width < 64 || r.height < 64) rate.push(taille + (flottant ? " flottant " : " collé ") + pg + " « " + b.textContent + " »");
      }
      if (c.left < 0 || c.right > 1080) rate.push(taille + (flottant ? " flottant" : " collé") + " : le clavier sort de l'écran");
    }
    k.reglage = JSON.parse(avant); k.page = page0; k.dessinerTouches(); k.appliquerPlace();
    return rate;
  });
  check("aucune touche ne sort du cadre (S, M, L ; collé et flottant ; lettres et chiffres)" + (dehors.length ? " : " + dehors.slice(0, 6).join(", ") : ""), dehors.length === 0);
}
const pg = await dansClavier((k) => { const r = k.shadowRoot.querySelector(".poignee").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.move(pg.x, pg.y); await page.mouse.down(); await page.mouse.move(pg.x + 80, pg.y - 500, { steps: 8 }); await page.mouse.up();
check("la poignée fait flotter le clavier", await dansClavier((k) => k.hasAttribute("flottant") && k.getBoundingClientRect().top < 1300));
await capture(page, "toile-clavier-flottant.png");
const pg2 = await dansClavier((k) => { const r = k.shadowRoot.querySelector(".poignee").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.click(pg2.x, pg2.y); await page.mouse.click(pg2.x, pg2.y);
check("un double toucher sur la poignée le recolle en bas", await dansClavier((k) => !k.hasAttribute("flottant")));
for (let i = 0; i < 2; i++) await page.evaluate(() => document.querySelector("igor-toile").shadowRoot.querySelector("igor-clavier").shadowRoot.querySelector(".coin").click());

// Accueil, clavier ouvert : la croix du champ, puis Accueil.
await accueil(page);
check("Accueil (clavier ouvert) : veille, clavier et champ fermés", (await mode(page)) === "veille" && !(await clavierOuvert()) && (await dansToile(page, (r) => !r.querySelector(".demander").offsetParent)));

// Toucher hors du champ ferme le clavier ; Valider envoie la demande.
await toucher(page, (r) => r.querySelector(".barre .demande"));
await toucher(page, (r) => r.querySelector(".demander .champ"));
// Un point vide de la page.
await page.mouse.click(200, 900);
check("toucher hors du champ ferme le clavier", !(await clavierOuvert()));
await toucher(page, (r) => r.querySelector(".demander .champ"));
for (const k of ["l", "a", " ", "m"]) await touche(k);
await accent("e", "é"); await touche("t"); await accent("e", "é"); await touche("o");
site.plan = { phrase: "Voici la météo.", niveau: 1, raison: "compris par Igor · sans Mistral", pieces: [{ type: "meteo" }] };
await touche("Valider");
await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent === "Voici la météo.", 4000);
check("« Valider » envoie la demande", site.demandes.length === 1 && site.demandes[0].question === "la météo");
check("après l'envoi, le clavier est fermé et la toile affiche la réponse", !(await clavierOuvert()) && (await mode(page)) === "toile");
check("la demande est gardée sur le mur (30 jours)", JSON.parse(await page.evaluate(() => localStorage.getItem("igor.mur.demandes")))[0].t === "la météo");
// Le champ est resté pour la suite. La correction automatique : « commenr » + espace devient « comment » ; un retour arrière la défait ; un mot connu reste.
await toucher(page, (r) => r.querySelector(".demander .champ"));
await page.waitForTimeout(400);
for (const k of "commenr") await touche(k);
check("trois suggestions au plus au-dessus du clavier, la correction d'abord", await dansClavier((k) => { const b = [...k.shadowRoot.querySelectorAll(".mots button")]; return b.length >= 1 && b.length <= 3 && b[0].textContent === "comment"; }));
await touche(" ");
check("correction à l'espace : « commenr » devient « comment »", (await champ()) === "comment ");
await touche("⌫");
check("retour arrière juste après : le mot tapé revient", (await champ()) === "commenr ");
await touche("⌫"); for (let i = 0; i < 6; i++) await touche("⌫");
for (const k of "maison") await touche(k);
await touche(" ");
check("un mot connu n'est pas corrigé", (await champ()) === "maison ");
for (let i = 0; i < 7; i++) await touche("⌫");
await toucher(page, (r) => r.querySelector(".demander .fermer-demande"));
await page.waitForTimeout(650);
// Une phrase fréquente part tout de suite.
await toucher(page, (r) => r.querySelector(".barre .demande"));
await toucher(page, (r) => r.querySelector(".demander .champ"));
const freq = await dansClavier((k) => { const b = k.shadowRoot.querySelector(".mots button.freq"); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, t: b.textContent }; });
await page.mouse.click(freq.x, freq.y);
await page.waitForTimeout(300);
check("une phrase fréquente part tout de suite (" + freq.t + ")", site.demandes.length === 2 && site.demandes[1].question === freq.t);
check("aucune erreur dans la page", !site.erreurs);

await context.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
