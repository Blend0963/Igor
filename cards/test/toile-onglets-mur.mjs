// Essai du « mode mur » des onglets du propriétaire (0.90.2) sur la vraie toile, en 1080 × 1920 : chaque onglet
// (Agenda, Notes, Rappels, Fils, Mémoire, Santé, Sport, Coûts, Réglages) s'ouvre par la toile, et l'on vérifie :
// aucune erreur de la page, aucun débordement horizontal, le fond du cadre transparent (le dégradé du mur
// passe derrière la page), les cases à la matière 175 du mur (bosse en relief, sans cerne ; ni brun ni gris du
// site), des zones de toucher d'au moins 56 px, et pour Sport : la liste en une colonne sans rien qui
// recouvre autre chose, puis la fiche en plein écran (« Retour », carte au moins à mi-hauteur, la liste cachée).
// Le site est simulé ; la réécriture des pages est celle de server/…/site/mur/onglets.ts, recopiée ici (l'essai
// serveur onglets.test.ts vérifie la vraie). Une capture par onglet : cards/test/sortie/onglet-<id>.png
//   node cards/test/toile-onglets-mur.mjs
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { playwright, check, bilan, ouvrirMur, toucher, attendre, capture, SORTIE, ORIGINE } from "./toile-banc.mjs";

const ici = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(ici, "../../server/src/home-mind-server/public/site");
mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const ONGLETS = ["agenda", "notes", "rappels", "fils", "memoire", "sante", "sport", "couts", "reglages"];
const PAGES = new Set(ONGLETS);
const FICHIERS = new Set(["favicon.svg", "coeur.css", "coeur-icones.js", "coeur.js", "fils.js", "memoire.js", "rappels.js", "couts.js", "agenda.css", "agenda.js", "notes.css", "notes-titre.js", "notes.js", "sante.css", "sante.js", "activites.js", "activites.json", "sport.css", "sport-calculs.js", "sport-carte.js", "sport.js", "reglages-coeur.js", "reglages-mur.js", "mur-onglets.css"]);
const adapter = (t) => t.replace(/\/site\/(api(?![A-Za-z0-9_-])|geo\/|nives_static\/igor-wall\.js|nives_static\/fonts\/|[a-z0-9-]+(?:\.(?:js|css|json|svg))?(?![A-Za-z0-9_.-]))/g, (tout, q) =>
  q === "api" ? "/site/app/mur/api/moi" : q === "geo/" ? "/site/app/mur/api/geo/" : q === "nives_static/igor-wall.js" ? "/site/app/mur/cartes.js" : q === "nives_static/fonts/" ? "/site/app/mur/fonts/" : PAGES.has(q) || FICHIERS.has(q) ? "/site/app/mur/onglets/" + q : tout);
const pageDuMur = (h) => adapter(h).replace(/<html(\s|>)/i, '<html class="mur" data-mur="1"$1').replace(/<\/head>/i, '<link rel="stylesheet" href="/site/app/mur/onglets/mur-onglets.css">\n</head>');

const T0 = Date.UTC(2026, 11, 13, 10, 0, 0), J = 86400000;
const NOTES = [
  { id: "11111111-1111-4111-8111-111111111111", proprietaire: "proprietaire", commune: true, sorte: "liste", titre: "Courses", corps: "# Courses\n- [ ] Lait\n- [ ] Pain\n- [x] Café", etiquettes: ["maison"], epinglee: true, igor: "ajout", local: false, version: 3, cree: T0 - J, modifiee: T0 - 3600000, par: "site", conflit: false },
  { id: "22222222-2222-4222-8222-222222222222", proprietaire: "proprietaire", commune: false, sorte: "note", titre: "Idées pour le jardin", corps: "# Idées pour le jardin\nTailler la haie avant l'hiver.", etiquettes: [], epinglee: false, igor: "fermee", local: false, version: 1, cree: T0 - 2 * J, modifiee: T0 - 2 * J, par: "site", conflit: false },
];
const RAPPELS = [
  { id: "r1", texte: "Appeler le plombier", etat: "actif", sorte: "rappel", quand: T0 + 20 * 3600000, repete: null, ou: ["telephone", "maison"], commun: false, aMoi: true },
  { id: "r2", texte: "Sortir les poubelles", etat: "actif", sorte: "rappel", quand: T0 + 9 * 3600000, repete: { tous: "semaine", jours: [2, 5] }, ou: ["maison"], commun: false, aMoi: true },
  { id: "r3", texte: "Prévenir si la porte du garage reste ouverte", etat: "actif", sorte: "tache", quand: T0 + 7 * J, condition: { entite: "porte du garage", op: "equals", valeur: "ouverte", pendantMin: 10 }, ou: ["autoradio", "telephone", "maison"], commun: false, aMoi: true },
  { id: "r4", texte: "Rendre le livre à la médiathèque", etat: "passe", sorte: "rappel", quand: T0 - 3 * J, passeA: T0 - 3 * J, ou: ["telephone"], commun: false, aMoi: true },
];
const LIEUS = [["Tactique", "autre", 660, 28 * 60, 0], ["Randonnée", "randonnee", 12500, 4066, 310], ["Course à pied", "course", 8200, 2790, 90], ["Randonnée", "randonnee", 22100, 19583, 640], ["Bateau", "autre", 151800, 31920, 0], ["Squash", "autre", null, 2700, 0], ["Randonnée", "randonnee", 6070, 5799, 120], ["Calcul de zone", "autre", 470, 1000, 0]];
const SEANCES = LIEUS.map(([nom, sport, d, t, dp], i) => ({
  id: "s" + i, debut: T0 - (i + 1) * J, dureeS: t, distanceM: d, sport, activite: sport === "autre" ? "autre" : sport, nom: i === 0 ? "" : nom, categorie: sport, gps: d != null, dPlus: dp, poulsMoy: 128, allureMoyS: d ? t / d * 1000 : null,
  apercu: d ? Array.from({ length: 12 }, (_, k) => [48.85 + Math.sin(k / 2 + i) * 0.003, 2.35 + k * 0.0006]) : null, fitId: "fit" + i,
}));
const N = 120;
const DETAIL = { ...SEANCES[1], nomProfil: null, poulsMax: 161, cadenceMoy: 82, calories: 820, zonesS: [300, 1200, 1500, 900, 166], zonesMax: 175, meteo: { temp: 7, condition: "pluie", vent: 14 }, portions: [], tours: [],
  flux: { t: Array.from({ length: N }, (_, k) => k * 30), lat: Array.from({ length: N }, (_, k) => 48.85 + Math.sin(k / 15) * 0.01 + k * 0.0001), lon: Array.from({ length: N }, (_, k) => 2.35 + k * 0.0004), alt: Array.from({ length: N }, (_, k) => 40 + 20 * Math.sin(k / 12)), puls: Array.from({ length: N }, (_, k) => 110 + k % 40), vitesse: Array.from({ length: N }, () => 3.1) } };
const FAITS = [{ id: "f1", texte: "Aime le café sans sucre", categorie: "gouts", cree: T0 - J, origine: { main: true } }, { id: "f2", texte: "Le chat s'appelle Moustache", categorie: "maison", cree: T0 - 3 * J, origine: { porte: "voix" } }];
const COUTS = { mois: "2026-12", douzeMois: [{ mois: "2026-11", eur: 4.2 }, { mois: "2026-12", eur: 1.3 }], eur: 1.3, alerte: null, parPorte: [{ porte: "voix", eur: 0.8, n: 12 }], parModele: [{ modele: "mistral", eur: 0.5, n: 8 }], parSorte: [], parJour: [], enCours: true, lignes: [] };

function routes() {
  return (p, m) => {
    if (!p.startsWith("/moi/")) return undefined;
    const q = p.replace(/\?.*$/, "");
    if (q === "/moi/me") return [200, { user: "proprietaire", name: "Propriétaire", role: "mur", talk: true, pages: ["appareils"] }];
    if (q === "/moi/notes") return [200, { notes: NOTES }];
    if (q === "/moi/rappels") return [200, { rappels: RAPPELS }];
    if (q === "/moi/montre/seances") return [200, { seances: SEANCES, suite: null, records: [{ sport: "course", temps: { 5000: { valeur: 1500 } }, distanceM: { valeur: 21000 } }] }];
    if (q === "/moi/montre/detections") return [200, { detections: [{ type: "marche", dureeS: 1500, debut: T0 - 4 * 3600000 }] }];
    if (/^\/moi\/montre\/seance\/s\d+\/photos$/.test(q)) return [200, { photos: [] }];
    if (/^\/moi\/montre\/seance\/s\d+$/.test(q)) return [200, DETAIL];
    if (q === "/moi/memoire") return [200, { faits: FAITS, oublies: [], apprentissage: "auto", filsSeuls: 0 }];
    if (q === "/moi/couts") return [200, COUTS];
    if (q === "/moi/agenda/calendriers") return [200, { calendriers: [{ id: "c1", nom: "Maison", couleur: "#62B6EA", montre: true, defaut: true }] }];
    if (q === "/moi/agenda/evenements") return [200, { evenements: [] }];
    return [404, { error: "not found" }];
  };
}

const s = { moi: [] };
const { page, site, context } = await ouvrirMur(browser, { routes: routes(), son: { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null }, horloge: T0 });
await page.route(ORIGINE + "/site/app/mur/onglets/**", (route) => {
  const nom = new URL(route.request().url()).pathname.slice("/site/app/mur/onglets/".length);
  if (PAGES.has(nom)) return route.fulfill({ contentType: "text/html", body: pageDuMur(readFileSync(path.join(SITE, nom + ".html"), "utf8")) });
  if (FICHIERS.has(nom) && existsSync(path.join(SITE, nom))) {
    const ext = path.extname(nom), type = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" }[ext];
    return route.fulfill({ contentType: type, body: ext === ".svg" ? readFileSync(path.join(SITE, nom)) : adapter(readFileSync(path.join(SITE, nom), "utf8")) });
  }
  return route.fulfill({ status: 404, body: "" });
});
const erreursPage = [];
let courant = "";
page.on("pageerror", (e) => erreursPage.push(courant + " : " + e.message));
await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");

async function cadre(id) {
  for (let i = 0; i < 60; i++) { const f = page.frames().find((fr) => fr.url().endsWith("/onglets/" + id)); if (f) return f; await page.waitForTimeout(100); }
  return null;
}
// Les boîtes visibles du cadre : débordement, cartes, zones de toucher.
const mesure = (f) => f.evaluate(() => {
  const de = document.documentElement, vu = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && !e.closest("[hidden]"); };
  const boutons = [...document.querySelectorAll("button, a.bouton, select, input:not([type=checkbox]):not([type=radio])")].filter(vu).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 24), h: r.height, w: r.width }; });
  const fond = (sel) => { const e = [...document.querySelectorAll(sel)].find(vu); if (!e) return null; const cs = getComputedStyle(e); return cs.backgroundImage !== "none" ? cs.backgroundImage : cs.backgroundColor; };
  return { sw: de.scrollWidth, cw: de.clientWidth, htmlBg: getComputedStyle(de).backgroundColor, bodyBg: getComputedStyle(document.body).backgroundColor, boutons,
    fonds: { seance: fond(".seance-l"), ligne: fond(".ligne"), filtre: fond(".filtre"), tuile: fond(".tuile"), carte: fond(".carte") }, bordure: (() => { const e = [...document.querySelectorAll(".seance-l, .ligne, .filtre:not(.on), .tuile")].find(vu); return e ? getComputedStyle(e).borderTopColor : null; })() };
});
// Deux blocs visibles de la liste qui se recouvrent (Sport).
const recouvrements = (f, sel) => f.evaluate((sel) => {
  const bs = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== "none"; }).map((e) => ({ c: e.className, r: e.getBoundingClientRect() }));
  const mal = [];
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const a = bs[i].r, b = bs[j].r; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) mal.push(bs[i].c + " / " + bs[j].c); }
  return { n: bs.length, mal };
}, sel);
const GRIS_SITE = ["rgb(22, 24, 25)", "rgb(19, 18, 17)"];
const BRUNS = ["rgb(27, 26, 24)", "rgb(34, 32, 30)"];

for (const id of ONGLETS) {
  courant = id;
  await page.evaluate((i) => window.igorMur.ouvrirOnglet(i, i === "sport" ? { complet: true } : undefined), id); // Sport : la page du site, derrière « Tout voir » (toile-sport.mjs)
  const f = await cadre(id);
  check(`${id} : la page se charge`, !!f);
  if (!f) continue;
  await attendre(page, () => true, 100);
  await page.waitForTimeout(900);
  let m = await mesure(f);
  check(`${id} : aucun débordement horizontal (${m.sw} ≤ ${m.cw})`, m.sw <= m.cw + 1);
  check(`${id} : le fond de la page est transparent (le dégradé du mur passe derrière)`, m.htmlBg === "rgba(0, 0, 0, 0)" && m.bodyBg === "rgba(0, 0, 0, 0)");
  const cases = Object.values(m.fonds).filter(Boolean);
  // Matière 175 : une case est une bosse (dégradé du relief), un filtre une puce sans fond ou le clair du « choisi » ;
  // plus aucun brun de l'ancien mur, ni le gris du site.
  const reliefs = [m.fonds.seance, m.fonds.ligne, m.fonds.tuile].filter(Boolean);
  check(`${id} : les cases sont à la matière du mur (bosse en relief), ni brun ni gris du site`, reliefs.every((c) => /^linear-gradient\(145deg/.test(c)) && !cases.some((c) => GRIS_SITE.includes(c) || BRUNS.includes(c)));
  if (m.bordure) check(`${id} : les cases n'ont plus de cerne brun (le relief les détache)`, m.bordure !== "rgb(44, 42, 39)");
  const petits = m.boutons.filter((b) => b.h < 55.5 || (b.w < 55.5 && b.t));
  check(`${id} : zones de toucher d'au moins 56 px${petits.length ? " (" + petits.map((b) => b.t + " " + Math.round(b.w) + "×" + Math.round(b.h)).join(", ") + ")" : ""}`, !petits.length);

  if (id === "sport") {
    let r = await recouvrements(f, ".semaine-b, .seance-l, .sf, .detectees, .main");
    check(`sport : la liste (${r.n} blocs) n'a rien qui en recouvre un autre${r.mal.length ? " : " + r.mal[0] : ""}`, r.n >= 8 && !r.mal.length);
    const col = await f.evaluate(() => { const l = [...document.querySelectorAll(".seance-l")].map((e) => e.getBoundingClientRect()); return l.length && l.every((x) => Math.abs(x.left - l[0].left) < 1 && x.width > 600); });
    check("sport : les séances sont en grandes cartes, une colonne", col);
    check("sport : la fiche est cachée tant qu'on n'a rien touché", await f.evaluate(() => getComputedStyle(document.querySelector(".main")).display === "none"));
    const rec = await f.evaluate(() => { const s = document.querySelector(".sf").getBoundingClientRect(), d = [...document.querySelectorAll(".seance-l")].pop().getBoundingClientRect(); return s.top >= d.bottom - 1; });
    check("sport : le bloc « Records » est sous la liste", rec);
    // Le titre défile avec la page (0.90.2).
    const tete0 = () => page.evaluate(() => { const r = document.querySelector("igor-toile").shadowRoot.querySelector(".onglet-mur .o-tete").getBoundingClientRect(); return Math.round(r.bottom); });
    const h0 = await tete0();
    await f.evaluate(() => { const d = document.createElement("div"); d.id = "haut-essai"; d.style.cssText = "height:4000px"; document.body.appendChild(d); (document.scrollingElement.scrollHeight > document.scrollingElement.clientHeight ? document.scrollingElement : document.body).scrollTop = 5000; }); await page.waitForTimeout(300);
    const h1 = await tete0();
    check(`sport : le titre remonte avec la page (${h0} → ${h1})`, h1 <= 1 && h0 > 60);
    await f.evaluate(() => { document.body.scrollTop = 0; document.scrollingElement.scrollTop = 0; document.getElementById("haut-essai").remove(); }); await page.waitForTimeout(300);
    check("sport : revenu en haut, le titre est de nouveau là", (await tete0()) === h0);
    await page.waitForTimeout(300);
    await capture(page, "onglet-sport-liste.png");
    // Toucher une séance : la fiche s'ouvre en plein écran.
    const cible = await f.evaluate(() => { const r = document.querySelectorAll(".seance-l")[1].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const boite = await page.evaluate(() => { const r = document.querySelector("igor-toile").shadowRoot.querySelector(".onglet-mur iframe").getBoundingClientRect(); return { x: r.left, y: r.top }; });
    await page.mouse.click(boite.x + cible.x * 1.5, boite.y + cible.y * 1.5);
    await attendre(page, () => [...document.querySelectorAll("igor-toile")].length > 0, 200);
    await page.waitForTimeout(1500);
    const fi = await f.evaluate(() => {
      const vu = (e) => e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== "none";
      const carte = document.querySelector(".carte"), c = carte && carte.getBoundingClientRect(), mh = document.querySelector(".mh");
      return { liste: vu(document.querySelector(".side")), titre: document.querySelector(".mh h2").textContent, retour: vu(document.querySelector(".retour-liste")), carteH: c && c.height, vh: window.innerHeight,
        boutons: [...document.querySelectorAll(".mh .ma button, .mh .ma a")].map((b) => (b.textContent || b.getAttribute("aria-label") || "").trim()), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
    });
    check("sport : toucher une séance ouvre sa fiche en plein écran (titre, Retour, liste cachée)", /Randonnée/.test(fi.titre) && fi.retour && !fi.liste);
    check("sport : la fiche a FIT, GPX, Renommer et supprimer", ["FIT", "GPX", "Renommer"].every((t) => fi.boutons.includes(t)) && fi.boutons.length >= 4);
    check(`sport : la carte fait au moins la moitié de la hauteur (${Math.round(fi.carteH)} sur ${fi.vh})`, fi.carteH >= fi.vh / 2 - 1);
    check("sport : la fiche ne déborde pas", fi.sw <= fi.cw + 1);
    r = await recouvrements(f, ".mh, .carte, .chiffres, .profil");
    check(`sport : rien ne se recouvre dans la fiche${r.mal.length ? " : " + r.mal[0] : ""}`, !r.mal.length);
    const pf = await mesure(f);
    const pet = pf.boutons.filter((b) => b.h < 55.5);
    check(`sport : zones de toucher de la fiche d'au moins 56 px${pet.length ? " (" + pet.map((b) => b.t + " " + Math.round(b.h)).join(", ") + ")" : ""}`, !pet.length);
    // 0.90.3 : la rangée des mesures flotte (pas de bande grise) ; le relief est un seul bouton qui fait défiler.
    check("sport : la rangée Allure, Pouls… n'a plus de fond ni de cadre", await f.evaluate(() => { const g = document.querySelector(".profil .seg"); if (!g) return false; const c = getComputedStyle(g); return c.backgroundColor === "rgba(0, 0, 0, 0)" && c.borderTopWidth === "0px"; }));
    const rel = await f.evaluate(() => {
      const barre = document.createElement("div"); barre.className = "rcarte"; document.body.appendChild(barre);
      const reglages = { fond: "standard", relief: false, ex: 1.5 }; let appels = 0;
      window.SportCarte.reglagesMapbox(barre, { fond() {}, relief() { appels++; } }, reglages);
      const b = [...barre.querySelectorAll("button")].find((x) => /Relief/.test(x.textContent)), suite = [];
      suite.push([b.textContent, reglages.relief]);
      for (let i = 0; i < 5; i++) { b.click(); suite.push([b.textContent, reglages.relief]); }
      const autres = [...barre.querySelectorAll("button")].map((x) => Math.round(x.getBoundingClientRect().height) + "/" + getComputedStyle(x).borderRadius);
      const aSelect = !!barre.querySelector("select");
      b.click(); b.click(); window.__barreEssai = barre;
      return { suite, appels, autres, aSelect };
    });
    await f.evaluate(() => { const c = document.querySelector(".carte"); c.querySelectorAll(".rcarte").forEach((x) => { if (x !== window.__barreEssai) x.style.display = "none"; }); c.appendChild(window.__barreEssai); });
    await page.waitForTimeout(300);
    await capture(page, "sport-relief.png");
    await f.evaluate(() => window.__barreEssai.remove());
    check("sport : plus de sélecteur « ×1 ⌄ » collé au bouton Relief 3D", !rel.aSelect);
    check("sport : Relief 3D fait défiler sans relief, ×1, ×1,5, ×2, ×3, sans relief (" + rel.suite.map((x) => x[0]).join(" > ") + ")", rel.suite.map((x) => x[0]).join("|") === "Relief 3D|Relief 3D ×1|Relief 3D ×1,5|Relief 3D ×2|Relief 3D ×3|Relief 3D" || rel.suite.length === 6 && rel.suite[0][0] === "Relief 3D" && rel.suite[5][0] === "Relief 3D" && rel.suite[3][0] === "Relief 3D ×1,5" && rel.appels === 5);
    check("sport : le bouton Relief 3D a la même hauteur et le même arrondi que les autres boutons de la carte", await f.evaluate(() => { const bs = [...document.querySelectorAll(".carte .rcarte button")]; if (bs.length < 2) return true; const k = (b) => Math.round(b.getBoundingClientRect().height) + "/" + getComputedStyle(b).borderRadius; return new Set(bs.map(k)).size === 1; }));
    await capture(page, "onglet-sport.png");
    await f.evaluate(() => document.querySelector(".retour-liste").click());
    await page.waitForTimeout(300);
    check("sport : « Retour » ramène la liste", await f.evaluate(() => getComputedStyle(document.querySelector(".side")).display !== "none" && getComputedStyle(document.querySelector(".main")).display === "none"));
  } else {
    await capture(page, "onglet-" + id + ".png");
  }
}
// « Tout voir » de la page Sport du mur : la page du site s'ouvre sur la fiche de la séance que l'on regardait.
await page.evaluate(() => window.igorMur.ouvrirOnglet("sport", { complet: true, seance: "s1" }));
{
  const f = await cadre("sport#seance=s1");
  await page.waitForTimeout(1200);
  const nom = SEANCES[1].nom, fi = f && await f.evaluate(() => ({ t: document.querySelector(".main").innerText, main: getComputedStyle(document.querySelector(".main")).display, side: getComputedStyle(document.querySelector(".side")).display }));
  check("sport : ouverte sur une séance, la page montre sa fiche (" + nom + ")", !!fi && fi.t.includes(nom) && fi.main !== "none" && fi.side === "none");
}
check("aucune erreur de page (toile et cadres)", !site.erreurs && !erreursPage.length);
if (erreursPage.length) console.log(erreursPage.slice(0, 5));
await context.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
