// Essai de l'encart « Actualités » de l'accueil du mur (chantier « IA locale », lot 1), sur la vraie page
// (1080 × 1920), le vrai paquet de cartes et un site simulé :
//   1. trois onglets (AFP, France Info, Sport), les titres du premier ouvert, l'heure à gauche ;
//   2. un toucher sur un onglet change la liste, sans nouvelle lecture ;
//   3. relu toutes les 10 minutes seulement (pas à chaque retour sur l'accueil) ;
//   4. site en panne : le bandeau « Réessayer » ; l'appui relit et la carte revient ;
//   5. rien à montrer (aucun thème) : la carte reste cachée ; un titre est du texte, jamais du balisage.
//   node cards/test/toile-actualites.mjs     (capture : cards/test/sortie/accueil-actualites.png)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, avancer, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const T = Date.now();
const titres = (pref, n) => Array.from({ length: n }, (_, i) => ({ titre: `${pref} numéro ${i + 1} : un titre assez long pour tenir sur deux lignes dans l'encart du mur`, quand: new Date(T - (i + 1) * 20 * 60000).toISOString(), source: pref }));
const NORMAL = { themes: [
  { id: "afp", nom: "AFP", titres: titres("AFP", 6) },
  { id: "general", nom: "France Info", titres: titres("France Info", 6) },
  { id: "sport", nom: "Sport", titres: titres("L'Équipe", 3) },
] };
const s = { lus: 0, reponse: [200, NORMAL] };
const routes = (p) => (p === "/toile/actualites" ? (s.lus++, s.reponse) : undefined);
const carte = (page) => dansToile(page, (r) => {
  const c = r.querySelector(".accueil .carte.actualites");
  if (!c || c.hidden) return null;
  const vis = (e) => e.offsetParent !== null;
  return {
    onglets: [...c.querySelectorAll(".onglets button")].map((b) => ({ t: b.textContent, choisi: b.classList.contains("choisi"), h: b.getBoundingClientRect().height })),
    lignes: [...c.querySelectorAll(".actu")].filter(vis).map((l) => ({ h: l.querySelector(".h").textContent, t: l.querySelector(".tt").textContent })),
    panne: !!c.querySelector(".panne"),
    bas: c.getBoundingClientRect().bottom, haut: c.getBoundingClientRect().top,
  };
});

// ----- 1 à 3 : les onglets, le changement, la relecture -----
{
  const { page, site, context } = await ouvrirMur(browser, { horloge: Date.now(), routes });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.actualites:not([hidden]) .actu"));
  const c = await carte(page);
  check("trois onglets : AFP, France Info, Sport", c && c.onglets.map((o) => o.t).join("|") === "AFP|France Info|Sport");
  check("le premier est ouvert", c && c.onglets[0].choisi && !c.onglets[1].choisi);
  check("six titres de l'AFP, l'heure à gauche", c && c.lignes.length === 6 && /^\d\d:\d\d$/.test(c.lignes[0].h) && /^AFP numéro 1/.test(c.lignes[0].t));
  check("chaque onglet se touche du doigt (64 px au moins)", c && c.onglets.every((o) => o.h >= 64));
  await capture(page, "accueil-actualites.png");
  await toucher(page, (r) => r.querySelectorAll(".accueil .carte.actualites .onglets button")[2]);
  await page.waitForTimeout(150);
  const d = await carte(page);
  check("Sport : trois titres de L'Équipe, onglet choisi", d && d.lignes.length === 3 && /^L'Équipe numéro 1/.test(d.lignes[0].t) && d.onglets[2].choisi && !d.onglets[0].choisi);
  check("changer d'onglet ne relit pas", s.lus === 1);
  await avancer(page, 11 * 60000, 30000);
  await page.waitForTimeout(300);
  check("relu après 10 minutes", s.lus >= 2);
  const e = await carte(page);
  check("l'onglet choisi est gardé après la relecture", e && e.onglets[2].choisi);
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ----- 4 : en panne, puis rétabli -----
{
  s.lus = 0; s.reponse = [502, { error: "actualités indisponibles" }];
  const { page, site, context } = await ouvrirMur(browser, { routes });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.actualites .panne"));
  const c = await carte(page);
  check("en panne : la carte le dit et propose de réessayer", c && c.panne);
  s.reponse = [200, NORMAL];
  await toucher(page, (r) => r.querySelector(".accueil .carte.actualites .panne button"));
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.actualites .actu"));
  const d = await carte(page);
  check("« Réessayer » relit : les titres reviennent, plus de bandeau", d && d.lignes.length === 6 && !d.panne);
  check("aucune erreur de la page (panne)", !site.erreurs);
  await context.close();
}

// ----- 5 : vide, et du balisage reste du texte -----
{
  s.reponse = [200, { themes: [] }];
  const v = await ouvrirMur(browser, { routes });
  await v.page.waitForTimeout(1500);
  check("aucun thème : la carte reste cachée", await dansToile(v.page, (r) => r.querySelector(".accueil .carte.actualites").hidden));
  await v.context.close();
  s.reponse = [404, { error: "not found" }];
  const x = await ouvrirMur(browser, { routes });
  await x.page.waitForTimeout(1500);
  check("route absente (404) : la carte reste cachée, sans bandeau de panne", await dansToile(x.page, (r) => r.querySelector(".accueil .carte.actualites").hidden && !r.querySelector(".accueil .carte.actualites .panne")));
  await x.context.close();
  s.reponse = [200, { themes: [{ id: "afp", nom: "AFP", titres: [{ titre: "<img src=x onerror=alert(1)> Titre piégé", quand: null, source: "AFP" }] }] }];
  const w = await ouvrirMur(browser, { routes });
  await attendre(w.page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.actualites:not([hidden]) .actu"));
  const c = await carte(w.page);
  check("un titre balisé reste du texte, sans heure quand elle manque", c && c.lignes[0].t.startsWith("<img src=x") && c.lignes[0].h === "");
  check("aucune balise injectée", !(await dansToile(w.page, (r) => !!r.querySelector(".accueil .carte.actualites img"))));
  check("aucune erreur de la page (balisage)", !w.site.erreurs && !w.site.dialogues);
  await w.context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
