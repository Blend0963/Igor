// Essai du lot L5 du mur (0.90.0), sur la vraie page (1080 × 1920), le vrai paquet de cartes et un site simulé :
//   1. Markdown et vrais tableaux (shared/markdown-dom.js) dans la phrase de la conversation et la pièce texte,
//      jamais d'innerHTML : un balisage reste du texte, un tableau trop large défile dans son cadre.
//   2. La phrase d'Igor en haut de l'accueil, relue toutes les 10 min, silencieuse en cas de panne.
//   3. La météo de l'accueil s'ouvre en grande fenêtre (window.igorMur.ouvrirOnglet("meteo")).
//   4. Une page qui ne se lit pas s'ouvre d'elle-même sur l'ordinateur du mur, avec une courte mention.
//   5. Le bouton ⏻ : le noir tombe tout de suite, sans accusé de l'agent et sans message d'erreur.
//   node cards/test/toile-l5.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, mode, dansToile, toucher, attendre, avancer, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();
const texte = (page, sel) => dansToile(page, (r, s) => { const e = r.querySelector(s); return e ? e.textContent : ""; }, sel);
const METEO = { etat: "ok", lieu: { id: "maison", nom: "Maison" }, meteo: { maintenant: { temp: 8, code: 2 }, heures: Array.from({ length: 12 }, (_, i) => ({ t: new Date(Date.now() + i * 3600000).toISOString(), temp: 8 + (i % 4), code: 2, pluieProba: 0 })) } };

const TABLEAU = [
  "Voici le comparatif :", "",
  "| Service | Catégorie | Prix | Depuis | Remarque très longue pour forcer le défilement du tableau | Autre colonne large | Encore une colonne large pour dépasser 1080 px |",
  "| --- | --- | ---: | --- | --- | --- | --- |",
  "| Internet | Maison | 39,99 € | 2021 | **fibre** | un texte assez long pour la cellule | encore du texte dans la dernière |",
  "| Musique | Loisirs | 11,99 € | 2022 | *abonnement* | un autre texte assez long | idem |",
  "", "- un point", "- un autre avec `code`", "",
  "<img src=x onerror=window.__pwned=1> et [un lien](https://exemple.test/a)"
].join("\n");
const planTexte = (phrase, corps) => ({ v: 1, phrase, niveau: 2, raison: "essai", suite: [], pieces: [{ id: "pAAAAAAAAA1", type: "texte", titre: "Note", corps }] });

// ========== 1. Markdown et tableaux ==========
{
  const plan = planTexte("Voici le tableau : " + TABLEAU.slice(0, 270), TABLEAU);
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 1, plan } });
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".phrase table"), 6000);
  check("la phrase de la conversation : un vrai <table> (plus de texte brut avec des |)", await dansToile(page, (r) => !!r.querySelector(".phrase table") && !/\|/.test(r.querySelector(".phrase").textContent)));
  await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector("igor-piece-texte"), 6000);
  const t = await dansToile(page, (r) => {
    const p = r.querySelector("igor-piece-texte"); const s = p && p.shadowRoot; if (!s) return null;
    const tb = s.querySelector("table"), w = s.querySelector(".mdr-tableau");
    return { table: !!tb, lignes: s.querySelectorAll("tbody tr").length, ths: s.querySelectorAll("th").length, fort: !!s.querySelector("td strong"), em: !!s.querySelector("td em"), li: s.querySelectorAll("li").length, code: !!s.querySelector("li code"),
      brut: /\|/.test(s.querySelector(".defile").textContent), img: s.querySelectorAll("img").length, lienA: s.querySelectorAll("a").length,
      defile: w ? w.scrollWidth > w.clientWidth : null, largeur: w ? w.clientWidth : 0, ov: w ? getComputedStyle(w).overflowX : "", numerique: [...s.querySelectorAll("td.n")].length };
  });
  check("la pièce texte : un tableau (7 en-têtes, 2 lignes), gras, italique, liste, code en ligne", t && t.table && t.ths === 7 && t.lignes === 2 && t.fort && t.em && t.li === 2 && t.code && !t.brut);
  check("un tableau trop large défile dans son cadre (overflow-x: auto), sans élargir la pièce", t && t.defile === true && t.ov === "auto" && t.largeur <= 1000);
  check("une colonne de prix est alignée comme un nombre", t && t.numerique >= 2);
  check("rien d'injecté : ni <img>, ni balisage interprété, aucun lien cliquable au mur (le libellé reste)", t && t.img === 0 && t.lienA === 0 && (await page.evaluate(() => window.__pwned)) === undefined);
  check("le balisage venu du modèle reste du texte visible", /<img src=x/.test(await dansToile(page, (r) => r.querySelector("igor-piece-texte").shadowRoot.querySelector(".defile").textContent)));
  await capture(page, "L5-tableau.png");
  check("aucune erreur de la page (tableaux)", !site.erreurs);
  await context.close();
}

// ========== 2 et 3. La phrase d'Igor et la météo cliquable ==========
{
  const s = { phrases: 0, statut: 200, texte: "Il fait 8 °C et le ciel est voilé." };
  const routes = (p) => {
    if (p === "/toile/phrase") { s.phrases++; return s.statut === 200 ? [200, { phrase: s.texte, mot: "8 °C" }] : [s.statut, { error: "non" }]; }
    return undefined;
  };
  const { page, site, context } = await ouvrirMur(browser, { horloge: Date.now(), meteo: METEO, routes });
  await avancer(page, 3000, 500);
  const ph = await dansToile(page, (r) => { const e = r.querySelector(".accueil .phrase-igor"); if (!e) return null; const x = e.getBoundingClientRect(), h = r.querySelector(".accueil .heure").getBoundingClientRect(); return { t: e.textContent, mot: (e.querySelector("span") || {}).textContent, sous: x.top > r.querySelector(".accueil .date").getBoundingClientRect().top && h.top < x.top, gris: getComputedStyle(e).color === "rgb(162, 156, 146)" }; });
  check("la phrase d'Igor est sous la date, en gris (croquis 175)", ph && ph.t === "Il fait 8 °C et le ciel est voilé." && ph.mot === "8 °C" && ph.sous && ph.gris);
  check("une seule lecture au départ", s.phrases === 1);
  check("la météo de l'accueil a son pictogramme du ciel, et chaque heure le sien", await dansToile(page, (r) => !!r.querySelector(".accueil .meteo .m-haut > svg.i-t path") && r.querySelectorAll(".accueil .meteo .m-hs > div").length > 0 && [...r.querySelectorAll(".accueil .meteo .m-hs > div")].every((d) => !!d.querySelector("svg path"))));
  s.texte = "Pluie probable vers 15 h.";
  await avancer(page, 9 * 60000, 20000);
  check("pas de relecture avant 10 minutes", s.phrases === 1);
  await avancer(page, 2 * 60000, 20000);
  check("relue après 10 minutes (une seule fois de plus)", s.phrases === 2 && (await texte(page, ".accueil .phrase-igor")) === "Pluie probable vers 15 h.");
  await capture(page, "L5-accueil-phrase.png");
  // La météo s'ouvre en grande fenêtre : le vrai onglet du mur (toile-onglets.js, L4), assemblage 0.90.0.
  const ongletOuvert = () => dansToile(page, (r) => { const e = r.querySelector(".onglet-mur"); const f = r.querySelector(".onglet-mur iframe"); return e && !e.hidden ? { titre: r.querySelector(".onglet-mur .o-titre").textContent, src: f ? f.getAttribute("src") : "" } : null; });
  await toucher(page, (r) => r.querySelector(".accueil .carte.meteo"));
  await page.waitForTimeout(300);
  const om = await ongletOuvert();
  check("toucher la météo ouvre la grande fenêtre Météo (onglet « meteo » de L4)", !!om && om.titre === "Météo" && !om.src);
  await dansToile(page, (r) => r.querySelector(".barre .accueil").click());
  await page.waitForTimeout(200);
  check("Accueil referme la fenêtre de l'onglet", (await ongletOuvert()) === null);
  await page.evaluate(() => { window.__sauve = window.igorMur; delete window.igorMur; });
  await toucher(page, (r) => r.querySelector(".accueil .carte.meteo"));
  check("sans window.igorMur dans la page : rien ne se passe, aucune erreur", !site.erreurs && (await ongletOuvert()) === null);
  await page.evaluate(() => { window.igorMur = window.__sauve; });
  // Heure et date → agenda ; phrase → conversation.
  for (const quoi of [".heure", ".date"]) {
    await toucher(page, (r, q) => r.querySelector(".accueil " + q), quoi);
    await page.waitForTimeout(300);
    const oa = await ongletOuvert();
    check("toucher " + (quoi === ".heure" ? "l'heure" : "la date") + " ouvre l'onglet Agenda (page du propriétaire au mur)", !!oa && await dansToile(page, (r) => !!r.querySelector(".onglet-mur .lecture-agenda")) && !oa.src);
    await dansToile(page, (r) => r.querySelector(".barre .accueil").click());
    await page.waitForTimeout(200);
  }
  await toucher(page, (r) => r.querySelector(".accueil .phrase-igor"));
  check("toucher la phrase d'Igor ouvre la demande avec la phrase comme point de départ", await dansToile(page, (r) => /Pluie probable vers 15 h/.test(r.querySelector(".demander .champ").value) && !r.querySelector(".demander").hidden));
  await dansToile(page, (r) => r.querySelector(".barre .accueil").click());
  // Panne : la phrase d'avant reste, rien ne casse.
  s.statut = 500; s.texte = "autre";
  await avancer(page, 11 * 60000, 30000);
  check("le cœur en panne : repli silencieux (la phrase d'avant reste, aucune erreur)", (await texte(page, ".accueil .phrase-igor")) === "Pluie probable vers 15 h." && !site.erreurs);
  await context.close();
}
{
  const routes = (p) => (p === "/toile/phrase" ? [204, ""] : undefined);
  const { page, site, context } = await ouvrirMur(browser, { meteo: METEO, routes });
  await page.waitForTimeout(1500);
  check("rien à dire (204) : pas de ligne vide, pas d'erreur", (await dansToile(page, (r) => getComputedStyle(r.querySelector(".accueil .phrase-igor")).display)) === "none" && !site.erreurs);
  await context.close();
}

// ========== 4. Une page demandée part à l'ordinateur (0.94.0 : plus de lecteur dans le mur) ==========
{
  const s = { ouverts: [] };
  const routes = (p, m, corps) => {
    if (p === "/toile/pages" && m === "GET") return [200, { epinglees: [], recentes: [], admin: [] }];
    if (p === "/toile/pages/ouvrir" && m === "POST") { s.ouverts.push(corps); return [200, { envoye: true }]; }
    if (p === "/toile/pages/etat") return [200, { ouverte: s.ouverts.length > 0, url: (s.ouverts[0] || {}).url, site: "exemple.test" }];
    return undefined;
  };
  const { page, site, context } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, routes });
  await attendre(page, () => !!window.IgorToileB2, 6000);
  await page.evaluate((u) => window.IgorToileB2.ouvrirPage(u), "https://exemple.test/appli");
  await page.waitForTimeout(700);
  check("une page demandée : une seule ouverture sur l'ordinateur du mur, sans lecteur", s.ouverts.length === 1 && s.ouverts[0].url === "https://exemple.test/appli" && !(await dansToile(page, (r) => !!r.querySelector(".lecture-b2, .non-lisible"))));
  check("la pastille de la page apparaît dans la barre", await dansToile(page, (r) => { const p = r.querySelector(".barre .page-pastille"); return !!p && !p.hidden; }));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ========== 4 bis. Les cartes « En ce moment » sont des boutons ==========
{
  const accueil = { a: Date.now(), agenda: [], allumes: { n: 0 }, epingles: [], envoyer: false, nuit: { active: false, eteindre: false, restes: [] },
    moments: [
      { id: "m1", genre: "en_cours", titre: "Musique en cours", icone: "mdi:play", boutons: [] },
      { id: "m2", genre: "alerte", titre: "Fuite d'eau", icone: "mdi:alert", boutons: [{ libelle: "Voir", choix: "oui" }] },
      { id: "m3", genre: "bientot", titre: "Rendez-vous", icone: "mdi:clock", boutons: [{ libelle: "Plus tard", choix: "plus_tard" }] }] };
  const rep = [];
  const routes = (p, m, corps) => { if (p === "/toile/moment/repondre") { rep.push(corps); return [200, { ok: true }]; } return undefined; };
  const { page, site, context } = await ouvrirMur(browser, { accueil, routes });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { window.__mus = 0; window.IgorToileMusique = { ouvrir: () => window.__mus++ }; });
  await toucher(page, (r) => r.querySelector(".moment[data-genre=en_cours] .tete"));
  check("ce qui joue : toucher la carte ouvre la Musique (par l'onglet « musique » de L4)", (await page.evaluate(() => window.__mus)) === 1 && await page.evaluate(() => typeof window.igorMur.ouvrirOnglet === "function"));
  await toucher(page, (r) => r.querySelector(".moment[data-genre=alerte] .tete"));
  await page.waitForTimeout(300);
  check("une alerte : toucher la carte revient à son bouton « Voir »", rep.length === 1 && rep[0].id === "m2");
  check("une carte sans « Voir » n'est pas un faux bouton", await dansToile(page, (r) => !r.querySelector(".moment[data-genre=bientot] .tete").hasAttribute("role")));
  await capture(page, "L5-accueil-moments.png");
  check("aucune erreur de la page (moments)", !site.erreurs);
  await context.close();
}

// ========== 5. Le bouton ⏻ ==========
{
  const s = { statut: 504 };
  const routes = (p) => (p === "/toile/ecran/veille" ? [s.statut, s.statut === 200 ? { ok: true, accuse: true } : { error: "sans accusé" }] : undefined);
  const { page, site, context } = await ouvrirMur(browser, { routes });
  // L'accueil se met en place au chargement (le bouton descend puis remonte) : on touche quand il ne bouge plus.
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".du-mur [data-pour=veille]"), y = b ? b.getBoundingClientRect().top : -1; window.__stable = y >= 0 && y === window.__y ? (window.__stable || 0) + 1 : 0; window.__y = y; return window.__stable > 30; }, 8000);
  await toucher(page, (r) => r.querySelector(".barre .veille"));
  // 0.90.1 : le noir tombe tout de suite et reste sans accusé de l'agent (le détail est dans toile-veille.mjs).
  check("sans accusé de l'agent (504) : le noir tombe", await attendre(page, () => { const n = document.querySelector("igor-toile").shadowRoot.querySelector(".noir-maison"); return !!n && !n.hidden; }, 3000));
  check("sans accusé de l'agent : aucun message d'erreur", await dansToile(page, (r) => { const e = r.querySelector(".barre .veille"); const d = r.querySelector(".veille-dit"); return !e.classList.contains("rate") && (!d || d.hidden || d.textContent === ""); }));
  await capture(page, "L5-veille-sans-reponse.png");
  check("aucune erreur de la page (⏻)", !site.erreurs);
  await context.close();
}
// ========== La maison en chiffres (sous la météo) ==========
{
  const T = Date.now();
  const CHIFFRES = { puissance: { nom: "Compteur", valeur: 1250, unite: "W", points: Array.from({ length: 300 }, (_, i) => [T - 86400000 + i * 288000, 400 + Math.round(600 * Math.abs(Math.sin(i / 25)))]) }, energie: { jour: { kwh: 6.4, eur: 1.23 }, semaine: { kwh: 41.2 }, mois: { kwh: 180.5, eur: 34.1 } }, interieur: [] };
  const s = { c: CHIFFRES, lus: 0 };
  const routes = (p) => (p === "/toile/chiffres" ? (s.lus++, [200, s.c]) : undefined);
  const { page, site, context } = await ouvrirMur(browser, { meteo: METEO, routes });
  await page.waitForTimeout(1500);
  const c = await dansToile(page, (r) => { const e = r.querySelector(".accueil .carte.chiffres"); const m = r.querySelector(".accueil .carte.meteo"); if (!e || e.hidden) return null; return { t: e.textContent, courbe: !!e.querySelector("svg.courbe path.l"), sous: e.getBoundingClientRect().top > m.getBoundingClientRect().top, h: e.querySelector("svg.courbe").getBoundingClientRect().height }; });
  check("« La maison en chiffres » sous la météo : puissance, courbe de 24 h, jour / semaine / mois", !!c && c.sous && c.courbe && /1,25kW/.test(c.t.replace(/\s/g, "")) && /6,4 kWh · 1,23 €/.test(c.t) && /Semaine 41,2 kWh/.test(c.t) && /180,5 kWh · 34,10 €/.test(c.t));
  check("sans capteur d'intérieur : pas de ligne de pièces", !(await dansToile(page, (r) => !!r.querySelector(".accueil .chiffres .pieces-c"))));
  await capture(page, "A-chiffres.png");
  await toucher(page, (r) => r.querySelector(".accueil .carte.chiffres"));
  await page.waitForTimeout(200);
  check("un toucher agrandit la courbe", (await dansToile(page, (r) => r.querySelector(".accueil .chiffres svg.courbe").getBoundingClientRect().height)) > c.h * 2);
  await capture(page, "A-chiffres-grand.png");
  check("aucune erreur de la page (chiffres)", !site.erreurs);
  await context.close();
  s.c = { energie: {}, interieur: [] };
  const v = await ouvrirMur(browser, { meteo: METEO, routes });
  await v.page.waitForTimeout(1500);
  check("rien à montrer : la carte reste cachée", await dansToile(v.page, (r) => r.querySelector(".accueil .carte.chiffres").hidden));
  await v.context.close();
  s.c = { ...CHIFFRES, interieur: [{ piece: "Salon", temperature: 20.5, humidite: 51 }] };
  const w = await ouvrirMur(browser, { meteo: METEO, routes });
  await w.page.waitForTimeout(1500);
  check("un capteur d'intérieur ajouté : sa pièce apparaît seule", /Salon 20,5 °C · 51 %/.test(await dansToile(w.page, (r) => r.querySelector(".accueil .chiffres .pieces-c").textContent)));
  await w.context.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
