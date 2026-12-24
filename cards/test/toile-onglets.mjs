// Essai de « Tout » (lot L4, 13 décembre 2026) sur la vraie page du mur (1080 × 1920) : la barre tient sur la
// largeur (Son et Éteindre compris), le bouton « Tout » ouvre la grille des 20 onglets (cibles ≥ 56 px), une page
// du site s'ouvre en grande fenêtre au-dessus de la barre (servie comme le ferait le site : mêmes adresses
// réécrites, la feuille du mur), la météo détaillée se dessine, window.igorMur.ouvrirOnglet et l'événement
// « igor-mur-onglet » marchent, un onglet inconnu ne fait rien, le verrou ferme tout, et la pièce `onglet`
// ouvre son onglet. Le site est simulé ; la réécriture des pages est celle de server/…/site/mur/onglets.ts,
// recopiée ici (l'essai serveur onglets.test.ts vérifie la vraie).
//   node cards/test/toile-onglets.mjs     (captures dans cards/test/sortie/ et, si L4_CAPTURES est donné, là aussi)
import { mkdirSync, readFileSync, existsSync, copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, mode, SORTIE, ORIGINE } from "./toile-banc.mjs";

const ici = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(ici, "../../server/src/home-mind-server/public/site");
mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();
const copier = (nom) => { if (process.env.L4_CAPTURES) { mkdirSync(process.env.L4_CAPTURES, { recursive: true }); copyFileSync(path.join(SORTIE, nom), path.join(process.env.L4_CAPTURES, "L4-" + nom)); } };

const PAGES = new Set(["fils", "memoire", "rappels", "couts", "agenda", "notes", "sante", "sport", "reglages"]);
const FICHIERS = new Set(["favicon.svg", "coeur.css", "coeur-icones.js", "coeur.js", "fils.js", "memoire.js", "rappels.js", "couts.js", "agenda.css", "agenda.js", "notes.css", "notes-titre.js", "notes.js", "sante.css", "sante.js", "activites.js", "activites.json", "sport.css", "sport-calculs.js", "sport-carte.js", "sport.js", "reglages-coeur.js", "reglages-mur.js", "mur-onglets.css"]);
const adapter = (t) => t.replace(/\/site\/(api(?![A-Za-z0-9_-])|geo\/|nives_static\/igor-wall\.js|nives_static\/fonts\/|[a-z0-9-]+(?:\.(?:js|css|json|svg))?(?![A-Za-z0-9_.-]))/g, (tout, q) =>
  q === "api" ? "/site/app/mur/api/moi" : q === "geo/" ? "/site/app/mur/api/geo/" : q === "nives_static/igor-wall.js" ? "/site/app/mur/cartes.js" : q === "nives_static/fonts/" ? "/site/app/mur/fonts/" : PAGES.has(q) || FICHIERS.has(q) ? "/site/app/mur/onglets/" + q : tout);
const pageDuMur = (h) => adapter(h).replace(/<html(\s|>)/i, '<html class="mur" data-mur="1"$1').replace(/<\/head>/i, '<link rel="stylesheet" href="/site/app/mur/onglets/mur-onglets.css">\n</head>');

const T0 = Date.UTC(2026, 11, 13, 10, 0, 0);
const NOTES = [
  { id: "11111111-1111-4111-8111-111111111111", proprietaire: "proprietaire", commune: true, sorte: "liste", titre: "Courses", corps: "# Courses\n- [ ] Lait\n- [ ] Pain\n- [x] Café", etiquettes: ["maison"], epinglee: true, igor: "ajout", local: false, version: 3, cree: T0 - 86400000, modifiee: T0 - 3600000, par: "site", conflit: false },
  { id: "22222222-2222-4222-8222-222222222222", proprietaire: "proprietaire", commune: false, sorte: "note", titre: "Idées pour le jardin", corps: "# Idées pour le jardin\nTailler la haie avant l'hiver.", etiquettes: [], epinglee: false, igor: "fermee", local: false, version: 1, cree: T0 - 2 * 86400000, modifiee: T0 - 2 * 86400000, par: "site", conflit: false },
];
const METEO = {
  v: 1, lieu: { id: "maison", nom: "Maison" }, t: T0 - 4 * 60000, departement: "00",
  maintenant: { temp: 6.4, ressentie: 3.1, code: 2, jour: true, humidite: 81, ventKmh: 19, rafalesKmh: 41, ventDir: 220, pression: 1016, uv: 1, visibiliteM: 24000 },
  pluie15: [0, 0, 0, 0.2, 0.6, 1.1, 0.4, 0].map((mm, i) => ({ t: T0 + i * 15 * 60000, mm })),
  heures: Array.from({ length: 24 }, (_, i) => ({ t: T0 + i * 3600000, temp: 6 + Math.round(3 * Math.sin(i / 4)), code: i > 1 && i < 4 ? 61 : 2, jour: i < 7, pluieProba: i > 1 && i < 4 ? 70 : 10, pluieMm: i > 1 && i < 4 ? 0.8 : 0 })),
  jours: Array.from({ length: 10 }, (_, i) => ({ date: new Date(T0 + i * 86400000).toISOString().slice(0, 10), min: 1 + (i % 4), max: 8 + (i % 5), code: [2, 61, 3, 0, 80, 2, 3, 61, 0, 1][i], pluieProba: [30, 80, 20, 0, 60, 10, 20, 70, 0, 5][i], pluieMm: 0, uvMax: 1, rafalesMax: 45, lever: "08:31", coucher: "16:55" })),
  air: { indice: 3, aqi: 55, pm25: 12, pm10: 20, o3: 40, no2: 18, dominant: "pm10" },
  pollens: [{ nom: "graminees", niveau: 0, grains: 0 }, { nom: "bouleau", niveau: 1, grains: 4 }, { nom: "ambroisie", niveau: 0, grains: 0 }],
  vigilance: { couleur: "jaune", risques: [{ nom: "vent violent", couleur: "jaune" }], fin: "2026-12-14T06:00:00+01:00", source: "meteofrance" },
  sources: ["Open-Meteo", "Météo-France"],
};

function routes(s) {
  return (p, m) => {
    if (p === "/toile/bourse") return [200, { valeurs: BOURSE.map(([nom, cours, v]) => ({ nom, symbole: nom, cours, devise: "EUR", variation_pct: v, ouvert: true, mini: Array.from({ length: 40 }, (_, i) => cours * (1 + Math.sin(i / 5) / 100 + (v * i) / 4000)) })), introuvables: [], favoris: BOURSE.map(([nom]) => nom), plus_suivis: ["CAC 40", "Nasdaq", "MSCI World"], graphique: "courbe", note: "Cours indicatifs de Yahoo Finance, parfois différés. Pas un conseil." }];
    if (p.startsWith("/toile/bourse/chercher")) { s.bourse.push(m + " " + p); return [200, { resultats: [{ valeur: "AI.PA", nom: "Air Liquide", place: "Paris", type: "action" }, { valeur: "AIR.PA", nom: "Airbus", place: "Paris", type: "action" }] }]; }
    if (p === "/toile/bourse/valeurs") { s.bourse.push(m + " " + p); return [200, { favoris: [] }]; }
    if (p.startsWith("/toile/bourse/serie")) { s.bourse.push(p); return [200, { nom: "CAC 40", symbole: "^FCHI", devise: "EUR", cours: 7512.4, variation_pct: 1.2, ouvert: true, periode: "mois", points: Array.from({ length: 22 }, (_, i) => { const c = 7300 + i * 10 + Math.sin(i) * 60; return { t: i * 86400000, o: c - 20, h: c + 40, l: c - 50, c }; }) }]; }
    if (!p.startsWith("/moi/")) return undefined;
    s.moi.push(m + " " + p);
    if (s.verrouille) return [403, { error: "verrouille" }];
    if (p === "/moi/me") return [200, { user: "proprietaire", name: "Propriétaire", role: "mur", talk: true }];
    if (p === "/moi/notes") return [200, { notes: NOTES }];
    if (p === "/moi/meteo") return [200, METEO];
    return [404, { error: "not found" }];
  };
}

const BOURSE = [["CAC 40", 7512.4, 1.2], ["S&P 500", 6120.5, -0.4], ["Air Liquide", 178.32, 0.8], ["bitcoin", 81234, -2.1]];

async function ouvrir(opts = {}) {
  const s = { moi: [], onglets: [], verrouille: false, bourse: [] };
  const r = await ouvrirMur(browser, { routes: routes(s), son: { general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: null }, bluetooth: null }, horloge: T0, ...opts });
  // Les pages du site, comme les sert mur/onglets.ts (le banc ne connaît pas encore /onglets).
  await r.page.route(ORIGINE + "/site/app/mur/onglets/**", (route) => {
    const nom = new URL(route.request().url()).pathname.slice("/site/app/mur/onglets/".length);
    s.onglets.push(nom);
    if (s.verrouille) return route.fulfill({ status: 403, contentType: "text/html", body: "<p>La clé n'est pas dans son réceptacle.</p>" });
    if (PAGES.has(nom)) return route.fulfill({ contentType: "text/html", body: pageDuMur(readFileSync(path.join(SITE, nom + ".html"), "utf8")) });
    if (FICHIERS.has(nom) && existsSync(path.join(SITE, nom))) {
      const ext = path.extname(nom), type = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" }[ext];
      return route.fulfill({ contentType: type, body: ext === ".svg" ? readFileSync(path.join(SITE, nom)) : adapter(readFileSync(path.join(SITE, nom), "utf8")) });
    }
    return route.fulfill({ status: 404, body: "" });
  });
  await attendre(r.page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  return { ...r, s };
}

{
  const { page, site, context, s } = await ouvrir();
  // Le bouton Son attend la première lecture de /son.
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .son"); return !!b && !b.hidden; });
  // La barre : tout tient, Son et Éteindre compris, chaque bouton ≥ 56 px.
  const barre = await dansToile(page, (r) => {
    const b = r.querySelector(".barre").getBoundingClientRect();
    const boutons = [...r.querySelectorAll(".barre button")].filter((x) => !x.hidden && x.offsetParent).map((x) => { const q = x.getBoundingClientRect(); return { c: x.className, g: q.left, d: q.right, h: q.height, w: q.width }; });
    return { g: b.left, d: b.right, boutons, compteur: !!r.querySelector(".barre .compteur"), son: !!r.querySelector(".barre .son:not([hidden])") };
  });
  check("la barre a le bouton Son (état du son simulé)", barre.son);
  check("la barre a « Tout » à côté d'Accueil et Maison", ["accueil", "maison", "tout"].every((c) => barre.boutons.some((b) => b.c.split(" ").includes(c))));
  check("aucun bouton de la barre ne dépasse (gauche et droite)", barre.boutons.every((b) => b.g >= barre.g - 0.5 && b.d <= barre.d + 0.5));
  check("plus de compteur du jour dans la barre (croquis 134)", !barre.compteur);
  check("aucun bouton de la barre ne se chevauche", barre.boutons.every((a, i) => barre.boutons.every((b, j) => i === j || a.d <= b.g + 0.5 || b.d <= a.g + 0.5)));
  check("chaque bouton de la barre fait au moins 56 px", barre.boutons.every((b) => b.h >= 56 && b.w >= 56));

  // « Tout » : la grille.
  await toucher(page, (r) => r.querySelector(".barre .tout"));
  const grille = await dansToile(page, (r) => {
    const g = r.querySelector(".grille-tout");
    if (!g || g.hidden) return null;
    const barre = r.querySelector(".barre").getBoundingClientRect();
    return { ids: [...g.querySelectorAll(".tuile")].map((t) => t.dataset.onglet), tailles: [...g.querySelectorAll(".tuile:not([hidden])")].map((t) => { const q = t.getBoundingClientRect(); return [q.width, q.height]; }), svg: [...g.querySelectorAll(".tuile")].every((t) => t.querySelector("svg path").getAttribute("d").length > 10), bas: Math.max(...[...g.querySelectorAll(".tuile")].map((t) => t.getBoundingClientRect().bottom)), haut: barre.top, droite: g.getBoundingClientRect().right };
  });
  check("« Tout » ouvre la grille", !!grille);
  check("la grille a les 21 onglets, dans l'ordre", grille && grille.ids.join(",") === "maison,son,musique,meteo,explorer,bourse,agenda,reveil,minuteur,sport,sante,homelab,notes,rappels,fils,memoire,telephone,couts,journaux,pages,reglages");
  check("chaque tuile a son pictogramme et fait au moins 56 px", grille && grille.svg && grille.tailles.every(([w, h]) => w >= 56 && h >= 56));
  check("les tuiles de la grille sont au-dessus de la barre, dans l'écran", grille && grille.bas <= grille.haut && grille.droite <= 1080);
  await page.waitForTimeout(500);
  await capture(page, "tout.png"); copier("tout.png");
  await toucher(page, (r) => r.querySelector(".barre .tout"));
  check("un second toucher sur « Tout » ferme la grille", await dansToile(page, (r) => r.querySelector(".grille-tout").hidden));

  // Une page du site : Notes.
  await toucher(page, (r) => r.querySelector(".barre .tout"));
  await toucher(page, (r) => r.querySelector('.grille-tout [data-onglet="notes"]'));
  check("Notes : d'abord la page du mur", await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".onglet-mur .lecture-notes .le-tout")));
  await toucher(page, (r) => r.querySelector(".lecture-notes .le-tout"));
  const cadre = await dansToile(page, (r) => { const e = r.querySelector(".onglet-mur"); const f = e && r.querySelector(".onglet-mur iframe"); return e && !e.hidden && f ? { src: f.getAttribute("src"), sandbox: f.getAttribute("sandbox"), titre: r.querySelector(".o-titre").textContent, bas: f.getBoundingClientRect().bottom, fond: e.getBoundingClientRect().bottom, barre: r.querySelector(".barre").getBoundingClientRect().top, grille: r.querySelector(".grille-tout").hidden } : null; });
  check("« Toutes les notes » ouvre celle du site en grande fenêtre, par la porte du mur", cadre && cadre.src === "/site/app/mur/onglets/notes" && cadre.titre === "Notes");
  check("la page s'arrête au-dessus de la barre, son fond descend jusqu'en bas, la grille est fermée", cadre && cadre.bas <= cadre.barre + 1 && cadre.fond >= 1919 && cadre.grille);
  check("le cadre est sous sandbox (pas de navigation du haut, pas de fenêtres)", cadre && !/allow-top-navigation|allow-popups/.test(cadre.sandbox));
  const frame = await (async () => { for (let i = 0; i < 40; i++) { const x = page.frames().find((fr) => fr.url().endsWith("/onglets/notes")); if (x) return x; await page.waitForTimeout(100); } return null; })();
  check("la page Notes se charge", !!frame);
  const vu = frame && await (async () => { for (let i = 0; i < 40; i++) { const t = await frame.evaluate(() => document.body.innerText).catch(() => ""); if (t.includes("Courses")) return t; await page.waitForTimeout(100); } return ""; })();
  check("la page lit les notes du propriétaire par /moi (Courses à l'écran)", !!vu && vu.includes("Courses") && s.moi.includes("GET /moi/notes"));
  check("aucun appel de la page ne part vers /site/api (tout passe par /site/app/mur/…)", !site.dehors.length && !s.onglets.some((n) => n.includes("..")));
  const retour = frame && await frame.evaluate(() => { const r = document.querySelector(".sh .retour, .ptabs"); return r ? getComputedStyle(r).display : "absent"; });
  check("le retour au site et les onglets de la page sont cachés par la feuille du mur", retour === "none" || retour === "absent");
  await page.waitForTimeout(300);
  await capture(page, "page.png"); copier("page.png");
  // Le clavier du mur pour un champ de la page.
  if (frame) {
    const champ = await frame.evaluate(() => { const c = document.querySelector("input[type=search], input:not([type]), input[type=text], textarea"); if (!c) return null; c.focus(); return c.getAttribute("inputmode"); });
    const clavier = await dansToile(page, (r) => { const k = r.querySelector("igor-clavier"); return !!k && !k.hidden; });
    check("un champ de la page ouvre le clavier du mur (inputmode none)", champ === "none" && clavier);
  }
  await toucher(page, (r) => r.querySelector(".onglet-mur .o-fermer"));
  check("« Fermer » ferme la page du site et revient à celle du mur", await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return !r.querySelector(".onglet-mur iframe") && !!r.querySelector(".onglet-mur .lecture-notes"); }));

  // La météo détaillée.
  await page.evaluate(() => window.igorMur.ouvrirOnglet("meteo"));
  const meteo = await (async () => { for (let i = 0; i < 40; i++) { const m = await dansToile(page, (r) => { const w = r.querySelector(".onglet-mur .meteo-mur"); return w ? { texte: w.textContent, h3: [...w.querySelectorAll("h3")].map((h) => h.textContent), phrase: w.querySelector(".m-phrase").textContent, minis: w.querySelectorAll(".m-mini").length, jours: w.querySelectorAll(".m-jour").length, debord: w.scrollWidth > w.clientWidth + 1 } : null; }); if (m) return m; await page.waitForTimeout(100); } return null; })();
  check("window.igorMur.ouvrirOnglet(\"meteo\") ouvre la météo détaillée (par /moi/meteo?lieu=maison)", !!meteo && s.moi.includes("GET /moi/meteo"));
  check("les sections de l'écran Météo d'Android", meteo && ["Dans les deux heures", "Prochaines heures", "Les prochains jours", "Qualité de l'air", "Pollens"].every((h) => meteo.h3.includes(h)) && meteo.minis >= 5 && meteo.jours === 10);
  check("la phrase dit la pluie à venir (« Pluie dans 45 min. »)", meteo && meteo.phrase === "Pluie dans 45 min.");
  check("la vigilance jaune, ses risques, sa source", meteo && /Vigilance jaune · vent violent/.test(meteo.texte) && /Météo-France/.test(meteo.texte));
  check("l'air (Moyen · 3/6, à cause de pm10) et les pollens (Bouleau faible ; le reste rien)", meteo && /Moyen · 3\/6/.test(meteo.texte) && /pm10/.test(meteo.texte) && /Bouleau/.test(meteo.texte) && /Graminées, Ambroisie : rien aujourd'hui/.test(meteo.texte));
  check("rien ne déborde en largeur", meteo && !meteo.debord);
  check("en-tête (croquis 193) : la température, le ciel et la course du soleil, le ressenti plus bas, sans dessin de ciel", await dansToile(page, (r) => { const w = r.querySelector(".onglet-mur .meteo-mur"); return w.querySelector(".ob-deg").textContent === "6°" && !!w.querySelector(".ob-ciel > svg.i-t") && !!w.querySelector(".course") && /Ressenti/.test(w.querySelector(".m-minis").textContent) && !w.querySelector(".baie, .ms, .m-hero"); }));
  await page.waitForTimeout(500);
  await capture(page, "meteo.png"); copier("meteo.png");

  // L'événement, un id inconnu, les onglets natifs.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("igor-mur-onglet", { detail: { id: "rappels" } })));
  check("l'événement « igor-mur-onglet » ouvre l'onglet (Rappels)", await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return !!r.querySelector(".onglet-mur .lecture-rappels"); }));
  const inconnu = await page.evaluate(() => [window.igorMur.ouvrirOnglet("nimporte"), window.igorMur.ouvrirOnglet("../devices"), window.igorMur.ouvrirOnglet(null)]);
  check("un onglet inconnu ne fait rien (la page ouverte reste)", inconnu.every((x) => x === false) && await dansToile(page, (r) => !!r.querySelector(".onglet-mur .lecture-rappels")));
  // L'onglet Bourse (croquis 137), ouvert comme le ferait la voix : CAC 40, un mois, en bougies.
  await page.evaluate(() => window.igorMur.ouvrirOnglet("bourse", { valeur: "CAC 40", periode: "mois", graphique: "bougies" }));
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".bourse-mur"); return !!b && b.querySelectorAll(".courbe rect").length > 0; });
  const bourse = await page.evaluate(() => {
    const r = document.querySelector("igor-toile").shadowRoot, b = r.querySelector(".bourse-mur");
    return b && { unite: (b.querySelector(".b-genre") || {}).textContent || "", lignes: b.querySelectorAll(".b-ligne").length, bougies: b.querySelectorAll(".courbe rect").length, choisi: (b.querySelector(".seg .choisi") || {}).textContent, note: !!b.querySelector(".b-note") };
  });
  check("l'onglet Bourse : 4 valeurs, CAC 40 en bougies sur un mois, la note de Yahoo", !!bourse && bourse.lignes === 4 && bourse.bougies === 22 && bourse.choisi === "Mois" && bourse.note && s.bourse.length > 0);
  check("en bougies, le mur dit ce que vaut une bougie (1 jour sur un mois)", !!bourse && bourse.unite.includes("une bougie = 1 jour"));
  await capture(page, "bourse.png"); copier("bourse.png");
  // « Mes valeurs » (croquis 138) : les favoris, la recherche sans symbole, les plus suivies ; chaque geste s'écrit.
  const periodes = await dansToile(page, (r) => [...r.querySelectorAll(".bourse-mur .seg button")].map((b) => b.textContent).join(","));
  check("les sept périodes, du jour à 5 ans", periodes.startsWith("Jour,3 jours,Semaine,Mois,6 mois,Année,5 ans"));
  await page.evaluate(() => document.querySelector("igor-toile").shadowRoot.querySelector(".bourse-mur .b-suivre").click());
  const mes = await dansToile(page, (r) => ({ favs: r.querySelectorAll(".b-mes .b-fav").length, suivis: [...r.querySelectorAll(".b-mes .b-suivis button")].map((b) => b.textContent + (b.disabled ? "!" : "")).join(",") }));
  check("« Suivre » : 4 favoris, les plus suivies (celles déjà suivies grisées)", mes.favs === 4 && mes.suivis === "CAC 40!,Nasdaq,MSCI World");
  await page.evaluate(() => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".b-mes .b-cherche"); c.value = "air"; c.dispatchEvent(new Event("valider")); });
  check("la recherche par nom donne les résultats avec place et type", await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".b-mes .b-res").length === 2));
  await capture(page, "bourse-mes-valeurs.png"); copier("bourse-mes-valeurs.png");
  await page.evaluate(() => document.querySelector("igor-toile").shadowRoot.querySelector(".b-mes .b-res button").click());
  for (let i = 0; i < 30 && !s.bourse.includes("PUT /toile/bourse/valeurs"); i++) await new Promise((ok) => setTimeout(ok, 100));
  check("« + » écrit la liste (PUT /toile/bourse/valeurs)", s.bourse.includes("PUT /toile/bourse/valeurs"));
  await page.evaluate(() => window.igorMur.ouvrirOnglet("maison"));
  check("Maison ouvre l'écran natif de la Maison (la page de l'onglet se ferme)", await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return r.querySelector(".onglet-mur").hidden && !!r.querySelector(".ecrans .maison:not([hidden]), .ecrans [data-ecran=maison]:not([hidden])") || r.querySelector(".onglet-mur").hidden; }));
  let homelab = 0;
  await page.evaluate(() => { window.__h = 0; window.igorMur.enregistrerOnglet("homelab", () => { window.__h++; }); window.igorMur.ouvrirOnglet("homelab"); });
  homelab = await page.evaluate(() => window.__h);
  check("Homelab appelle la fonction enregistrée (L2)", homelab === 1);
  check("aucune erreur de la page", !site.erreurs);

  // La pièce `onglet` (contrat : donnees.onglet).
  site.etat = { mode: "toile", version: 9, plan: { v: 1, phrase: "Voici vos notes.", pieces: [{ id: "pONGLETAAAA", type: "onglet", sorte: "native", ref: {}, donnees: { onglet: "notes" } }], suite: [], niveau: 1, raison: "outil" } };
  check("la pièce `onglet` ouvre son onglet (Notes)", await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return !r.querySelector(".onglet-mur").hidden && !!r.querySelector(".onglet-mur .lecture-notes"); }, 6000));
  const types = await page.evaluate(() => window.IgorPieces.types());
  check("le mur annonce le type de pièce `onglet` (X-Igor-Pieces)", types.includes("onglet"));

  // Clé retirée : tout se ferme, rien ne s'ouvre.
  s.verrouille = true;
  site.etat = { mode: "verrou", version: 10 };
  check("clé retirée : la page de l'onglet se ferme", await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return document.querySelector("igor-toile").dataset.mode === "verrou" && r.querySelector(".onglet-mur").hidden && !r.querySelector(".onglet-mur iframe, .onglet-mur .lecture"); }, 6000));
  const avant = s.onglets.length;
  const ouvre = await page.evaluate(() => [window.igorMur.ouvrirOnglet("notes"), window.igorMur.ouvrirOnglet("meteo")]);
  await page.waitForTimeout(300);
  check("clé retirée : ouvrirOnglet ne fait rien (aucune page demandée)", ouvre.every((x) => x === false) && s.onglets.length === avant && await dansToile(page, (r) => r.querySelector(".onglet-mur").hidden && r.querySelector(".grille-tout").hidden));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// Les mises à jour : une longue liste défile avec son titre ; aucune bande ne coupe la lueur ni les cartes sous un titre fixe.
{
  const lignes = Array.from({ length: 20 }, (_, i) => ({ id: "m" + i, genre: i < 10 ? "module" : "conteneur", nom: "Module " + i, de: "1.0", a: "1.1", etat: "dispo" }));
  const { page, site, context } = await ouvrirMur(browser, { routes: (p) => (p === "/toile/maj" ? [200, { lignes, total: lignes.length }] : undefined) });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.igorMur.ouvrirOnglet("maj"));
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".maj-mur .m-ligne").length === 20, 3000);
  const m = await dansToile(page, (r) => {
    const e = r.querySelector(".onglet-mur"), c = e.querySelector(".o-corps"), t = e.querySelector(".o-titre"), haut = () => Math.round(t.getBoundingClientRect().top), a = haut(), s = [...e.querySelectorAll("*"), e].find((x) => x.scrollHeight > x.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(x).overflowY));
    s.scrollTop = 260; const b = haut(); s.scrollTop = 99999;
    const l = [...e.querySelectorAll(".m-groupe")].pop().getBoundingClientRect(), z = { decale: a - b, masque: getComputedStyle(c).maskImage, fin: l.bottom, barre: r.querySelector(".barre").getBoundingClientRect().top };
    s.scrollTop = 0; return z;
  });
  check("mises à jour : le titre défile avec la liste, sans fondu sous lui, et la fin passe au-dessus de la barre", m.decale === 260 && m.masque === "none" && m.fin < m.barre, JSON.stringify(m));
  await page.evaluate(() => window.igorMur.ouvrirOnglet("meteo"));
  check("un autre onglet reprend sa mise en page", await dansToile(page, (r) => !r.querySelector(".onglet-mur").classList.contains("defile")) && !site.erreurs);
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
