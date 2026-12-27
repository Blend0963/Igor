// Essai des pages d'Igor en fenêtre, dans Chromium (Playwright), avec un FAUX pont et des données INVENTÉES
// (donnees-fictives.mjs). Le faux pont a la forme du vrai (`demander`, `repondu`, `flux`, `session`, `montrer`, `pret`)
// et fait le même tri : une page n'obtient que les commandes de SON document (pages.json), `accord` et `mot` venus de
// la page sont refusés, et les deux gestes confirmés hors de la page ne partent que si l'essai « répond » à la fenêtre
// du service (S.hote : ce que le service obtient de SA question native, posée hors de la cloison). Les pages sont servies avec la politique de l'hôte ; toute requête vers autre chose est comptée.
//   NODE_PATH=$(npm root -g) node bureau/fenetre/test/pages.mjs      captures dans bureau/fenetre/banc/captures/pages-*.png
// Les polices Barlow et Rubik sont celles du dépôt (cartes), ajoutées pour les captures seulement : sur le portable,
// ce sont celles du système.
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { donnees, MAINTENANT } from "./donnees-fictives.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium ; puis NODE_PATH=$(npm root -g)"); process.exit(2); }

const ici = dirname(fileURLToPath(import.meta.url)), PAGES = join(ici, "..", "page", "pages"), SORTIE = join(ici, "..", "banc", "captures");
const POLICES = join(ici, "..", "..", "..", "nives", "rootfs", "opt", "nives", "frontend", "fonts");
mkdirSync(SORTIE, { recursive: true });
const TABLE = JSON.parse(readFileSync(join(PAGES, "pages.json"), "utf8"));
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };
const POLITIQUE = /POLITIQUE = \(b"([^"]+)"\s+b"([^"]+)"\)/.exec(readFileSync(join(ici, "..", "igor_fenetre", "hote.py"), "utf8"));
const CSP = (POLITIQUE[1] + POLITIQUE[2]).replaceAll("igor://maison", "'self'");
const TABLE_JS = "window.IgorTable = " + JSON.stringify(TABLE.map((p) => (p.document ? { nom: p.nom, libelle: p.libelle, groupe: p.groupe, document: p.document } : { nom: p.nom, libelle: p.libelle, groupe: p.groupe, renvoi: p.renvoi }))) + ";\n";
const FAUX_PONT = `window.qt = { webChannelTransport: {} };
window.QWebChannel = function (t, pret) {
  function signal() { var l = []; var s = function () { var a = arguments; l.forEach(function (f) { f.apply(null, a); }); }; s.connect = function (f) { l.push(f); }; return s; }
  var pont = { repondu: signal(), flux: signal(), session: signal(), montrer: signal(),
    demander: function (n, texte) { window.__service(n, location.pathname.slice(1), texte).then(function (r) { pont.repondu(n, r); }); }, pret: function () { window.__pret = true; } };
  window.__pont = pont; setTimeout(function () { pret({ objects: { pont: pont } }); }, 0);
};`;

let rate = 0, passe = 0;
function check(quoi, ok, detail) { if (ok) passe++; else rate++; console.log((ok ? "  ok   " : "  RATÉ ") + quoi + (ok || detail === undefined ? "" : "  →  " + JSON.stringify(detail))); }

// ----- le faux service (avec le tri de l'hôte et les confirmations hors de la page) -----
function fauxService() {
  const D = donnees(), S = { D, appels: [], refuses: [], erreur: null, hote: { fil_supprimer: false, memoire_effacer_confirmer: null }, flux: null, jeton: false, fusion: "aucune" };
  const permises = Object.fromEntries(TABLE.filter((p) => p.document).map((p) => [p.document, p.commandes]));
  const note = (id) => D.notes.find((n) => n.id === id);
  const resume = (n) => ({ id: n.id, titre: n.titre, sorte: n.sorte, etiquettes: n.etiquettes, epinglee: n.epinglee, commune: n.commune, modifiee: n.modifiee, corbeille: n.corbeille, extrait: n.corps.split("\n").filter((l) => l.trim()).slice(1).join(" · ").slice(0, 140) });
  const entiere = (n) => ({ ...n, modifiable: !n.corbeille && Buffer.byteLength(n.corps) <= 12 * 1024 });
  S.repondre = async (n, document, texte) => {
    const d = JSON.parse(texte);
    if (!(permises[document] || []).includes(d.commande) || "page" in d || "accord" in d || "mot" in d) { S.refuses.push({ document, ...d }); return { ok: false, erreur: "requete_invalide" }; }
    // Les deux gestes confirmés HORS de la page : le service pose sa question ; sans accord, rien n'est fait.
    if (d.commande === "fil_supprimer") { if (S.hote.fil_supprimer !== true) return { ok: false, erreur: "annule" }; d.accord = true; }
    if (d.commande === "memoire_effacer_confirmer") { if (S.hote.memoire_effacer_confirmer !== "EFFACER") return { ok: false, erreur: "annule" }; d.mot = "EFFACER"; }
    S.appels.push({ page: document.replace(".html", ""), ...d });
    if (S.erreur) return { ok: false, erreur: S.erreur };
    const c = d.commande;
    if (c === "fils") return { ok: true, fils: D.fils.filter((f) => !d.q || (f.titre + f.extrait).toLowerCase().includes(d.q.toLowerCase())).sort((a, b) => b.epingle - a.epingle || b.maj - a.maj) };
    if (c === "fil") { const f = D.fils.find((x) => x.id === d.id); if (!f) return { ok: false, erreur: "introuvable" }; return { ok: true, fil: { id: f.id, titre: f.titre, code: f.code, enCours: false, partiel: "", messages: D.messages[f.id] || [], avant: 0, coupe: false } }; }
    if (c === "fil_nouveau") { const id = `${String(D.fils.length + 1).padStart(8, "0")}-2222-4222-8222-222222222222`; D.fils.unshift({ id, titre: "Nouveau fil", maj: MAINTENANT, enCours: false, extrait: "", epingle: false, code: d.mode === "code", messages: 0 }); D.messages[id] = []; return { ok: true, id, code: d.mode === "code" }; }
    if (c === "fil_message") {
      const f = D.fils.find((x) => x.id === d.id), reponse = "Bien reçu : " + d.texte;
      D.messages[d.id].push({ moi: true, texte: d.texte, a: MAINTENANT, etapes: [] });
      for (const e of [{ etat: "Igor cherche…" }, { etape: { outil: "memoire", resume: "deux souvenirs lus" } }, { texte: "Bien reçu : " }, { texte: d.texte }]) { await S.flux(n, JSON.stringify(e)); }
      D.messages[d.id].push({ moi: false, texte: reponse, a: MAINTENANT, etapes: [{ outil: "memoire", resume: "deux souvenirs lus" }] }); f.extrait = reponse; f.maj = MAINTENANT;
      return { ok: true, reponse, interrompu: false };
    }
    if (c === "fil_arreter") return { ok: true };
    if (c === "fil_regler") { const f = D.fils.find((x) => x.id === d.id); if ("titre" in d) f.titre = d.titre; if ("epingle" in d) f.epingle = d.epingle; return { ok: true }; }
    if (c === "fil_supprimer") { D.fils = D.fils.filter((x) => x.id !== d.id); return { ok: true }; }
    if (c === "memoire") return { ok: true, faits: D.faits.filter((f) => (!d.q || f.texte.toLowerCase().includes(d.q.toLowerCase())) && (!d.categorie || f.categorie === d.categorie)), oublies: D.oublies, apprentissage: "explicit", filsSeuls: 0 };
    if (c === "memoire_ajouter") { D.faits.push({ id: "f" + (D.faits.length + 10), texte: d.texte, categorie: d.categorie, a: MAINTENANT, porte: "bureau" }); return { ok: true, id: "f-nouveau" }; }
    if (c === "memoire_corriger") { const f = D.faits.find((x) => x.id === d.id); if (d.texte) f.texte = d.texte; if (d.categorie) f.categorie = d.categorie; return { ok: true, id: f.id }; }
    if (c === "memoire_oublier") { const f = D.faits.find((x) => x.id === d.id); D.faits = D.faits.filter((x) => x !== f); D.oublies.unshift({ id: f.id, texte: f.texte, a: MAINTENANT }); return { ok: true }; }
    if (c === "memoire_rendre") { const f = D.oublies.find((x) => x.id === d.id); D.oublies = D.oublies.filter((x) => x !== f); D.faits.push({ id: f.id, texte: f.texte, categorie: "preference", a: MAINTENANT, porte: "" }); return { ok: true, id: f.id }; }
    if (c === "memoire_effacer") { S.jeton = true; return { ok: true, nombre: D.faits.length }; }
    if (c === "memoire_effacer_confirmer") { if (!S.jeton) return { ok: false, erreur: "expire" }; S.jeton = false; const k = D.faits.length; D.faits = []; return { ok: true, efface: k }; }
    if (c === "agenda_calendriers") return { ok: true, fuseau: "Europe/Paris", calendriers: D.calendriers };
    if (c === "agenda") { const a = Date.parse(d.de + "T00:00:00"), b = Date.parse(d.a + "T23:59:59"); return { ok: true, fuseau: "Europe/Paris", occurrences: D.occurrences.filter((o) => o.debut <= b && (o.fin || o.debut) >= a) }; }
    if (c === "agenda_ajouter") { const o = { id: "e" + (D.occurrences.length + 20), evenement: "x", calendrier: d.calendrier || "cal-perso", titre: d.titre, debut: Date.parse(d.debut.length === 10 ? d.debut + "T00:00" : d.debut), fin: d.fin ? Date.parse(d.fin.length === 10 ? d.fin + "T00:00" : d.fin) + (d.journee ? 86400000 : 0) : null, journee: d.journee === true, lieu: d.lieu || "", notes: d.notes || "", alerteMin: d.alerteMin ?? null, recurrent: false, enAttente: false, lectureSeule: false }; D.occurrences.push(o); return { ok: true, occurrence: o }; }
    if (c === "agenda_modifier") { const o = D.occurrences.find((x) => x.id === d.id); if (!o) return { ok: false, erreur: "introuvable" }; if (d.titre) o.titre = d.titre; if (d.lieu !== undefined) o.lieu = d.lieu; if (d.debut) o.debut = Date.parse(d.debut); if (d.fin) o.fin = Date.parse(d.fin); return { ok: true, occurrence: o }; }
    if (c === "agenda_supprimer") { D.occurrences = D.occurrences.filter((x) => x.id !== d.id); return { ok: true }; }
    if (c === "notes") return { ok: true, notes: D.notes.map(resume).sort((a, b) => a.corbeille - b.corbeille || b.epinglee - a.epinglee || b.modifiee - a.modifiee) };
    if (c === "note") { const x = note(d.id); return x ? { ok: true, note: entiere(x) } : { ok: false, erreur: "introuvable" }; }
    if (c === "note_creer") { const x = { id: "n" + (D.notes.length + 10), titre: d.corps.split("\n")[0].replace(/^#\s*/, ""), sorte: d.sorte || "note", etiquettes: [], epinglee: false, commune: false, modifiee: MAINTENANT, corbeille: false, version: 1, conflit: false, corps: d.corps }; D.notes.push(x); return { ok: true, note: entiere(x) }; }
    if (c === "note_ecrire") { const x = note(d.id); if (S.fusion === "aucune" && d.base !== x.version) return { ok: false, erreur: "conflit" }; x.corps = d.corps; x.titre = d.corps.split("\n")[0].replace(/^#\s*/, ""); x.version++; x.modifiee = MAINTENANT; return { ok: true, note: entiere(x), fusion: S.fusion, copie: S.fusion === "copie" ? "n-copie" : null }; }
    if (c === "note_regler") { const x = note(d.id); if ("epinglee" in d) x.epinglee = d.epinglee; if (d.etiquettes) x.etiquettes = d.etiquettes; return { ok: true, note: entiere(x) }; }
    if (c === "note_jeter") { note(d.id).corbeille = true; return { ok: true }; }
    if (c === "note_restaurer") { const x = note(d.id); x.corbeille = false; return { ok: true, note: entiere(x) }; }
    if (c === "rappels") return { ok: true, rappels: D.rappels };
    if (c === "rappel_creer") { D.rappels.push({ id: "r" + (D.rappels.length + 10), texte: d.texte, quand: d.quand, repete: d.repete || null, ou: d.ou || ["telephone"], etat: "actif", commun: false, sorte: "rappel", resume: false, suspenduJusqua: null, derniereFois: null, erreur: false, condition: false, aMoi: true }); return { ok: true, id: "r-nouveau" }; }
    if (c === "rappel_modifier") { const r = D.rappels.find((x) => x.id === d.id); ["texte", "quand", "repete", "ou", "etat"].forEach((k) => { if (k in d) r[k] = d[k]; }); return { ok: true, rappel: r }; }
    if (c === "rappel_supprimer") { D.rappels = D.rappels.filter((x) => x.id !== d.id); return { ok: true }; }
    if (c === "rappel_essayer") return { ok: true, telephone: true, autoradio: false, maison: true };
    if (c === "bourse") return { ok: true, valeurs: D.valeurs, favoris: D.valeurs.map((v) => v.nom), introuvables: [], periodes: ["jour", "3jours", "semaine", "mois", "6mois", "an", "5ans"] };
    if (c === "bourse_serie") { const v = D.valeurs.find((x) => x.nom === d.nom); return { ok: true, serie: { nom: d.nom, symbole: v.symbole, devise: v.devise, cours: v.cours, variation: v.variation, ouvert: false, periode: d.periode, points: D.points(v.cours) } }; }
    if (c === "bourse_chercher") return { ok: true, resultats: [{ valeur: "Inventée Transports", nom: "Inventée Transports SA", place: "Place fictive", type: "action" }] };
    if (c === "bourse_actus") return { ok: true, actus: D.actusBourse };
    if (c === "bourse_portefeuille") return { ok: true, portefeuille: D.portefeuille };
    if (c === "bourse_suivre") { D.valeurs = d.valeurs.map((nom) => D.valeurs.find((v) => v.nom === nom) || { nom, symbole: "INV.T", cours: 12.3, devise: "EUR", variation: 0.4, ouvert: false, mini: [] }); return { ok: true, favoris: d.valeurs }; }
    if (c === "actualites") return { ok: true, themes: D.themes };
    if (c === "telephone") return d.position ? { ok: true, position: { etat: "fraiche", position: { lat: 12.34601, lon: -23.45702, accuracy: 9, at: MAINTENANT } } } : { ok: true, telephone: D.telephone };
    if (c === "sonner") { D.telephone.sonne = true; return { ok: true, etat: "sonne" }; }
    if (c === "silence") { D.telephone.sonne = false; return { ok: true }; }
    if (c === "attente") { D.telephone.attente = d.active; return { ok: true, attente: d.active }; }
    if (c === "couts") return { ok: true, ...D.couts, ...(d.mois ? { mois: d.mois, enCours: false } : {}) };
    if (c === "couts_tarifs") return { ok: true, tarifs: D.tarifs };
    if (c === "couts_alerte") { D.couts.alerte = d.eur; return { ok: true, alerte: d.eur }; }
    if (c === "reglages") return { ok: true, ...D.reglages };
    if (c === "reglages_cles") return { ok: true, cles: D.cles };
    return { ok: false, erreur: "commande_inconnue" };
  };
  S.depuis = (n, ...lectures) => S.appels.slice(n).filter((d) => !lectures.includes(d.commande));
  return S;
}

const navigateur = await chromium.launch();
async function ouvrir(S, document, taille) {
  const contexte = await navigateur.newContext({ viewport: taille || { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-FR", timezoneId: "Europe/Paris" });
  const page = await contexte.newPage(), dehors = [], erreurs = [];
  await page.clock.install({ time: new Date(MAINTENANT) });
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== "http://pages.essai") { dehors.push(u.href); return route.abort(); }
    const nom = u.pathname.slice(1), entete = { "Content-Security-Policy": CSP };
    if (nom.startsWith("__polices/") && /^__polices\/[a-z0-9-]+\.woff2$/.test(nom)) return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(join(POLICES, nom.slice(10))) });
    if (nom === "qwebchannel.js") return route.fulfill({ status: 200, contentType: TYPES.js, body: FAUX_PONT, headers: entete });
    if (nom === "table.js") return route.fulfill({ status: 200, contentType: TYPES.js, body: TABLE_JS, headers: entete });
    if (!/^[a-z]+\.(html|js|css)$/.test(nom) || !existsSync(join(PAGES, nom))) { dehors.push(u.href); return route.abort(); }
    route.fulfill({ status: 200, contentType: TYPES[nom.split(".").pop()], body: readFileSync(join(PAGES, nom)), headers: entete });
  });
  page.on("pageerror", (e) => erreurs.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") erreurs.push(m.text()); });
  page.on("popup", () => erreurs.push("une fenêtre s'est ouverte"));
  await page.exposeFunction("__service", async (n, doc, texte) => { S.flux = (k, ligne) => page.evaluate(([a, b]) => window.__pont.flux(a, b), [k, ligne]); return JSON.stringify(await S.repondre(n, doc, texte)); });
  page.aller = async (doc) => {
    await page.goto("http://pages.essai/" + doc);
    await page.waitForFunction("window.__pret === true");
    await page.evaluate(async (liste) => { for (const [famille, fichier, poids] of liste) { const f = new FontFace(famille, "url(/__polices/" + fichier + ")", { weight: poids }); document.fonts.add(await f.load()); } },
      [["Barlow", "barlow-latin-300-normal.woff2", "300"], ["Barlow", "barlow-latin-400-normal.woff2", "400"], ["Barlow", "barlow-latin-500-normal.woff2", "500"], ["Rubik", "rubik-latin-400-normal.woff2", "400"], ["Rubik", "rubik-latin-500-normal.woff2", "500"]]).catch(() => {});
    await page.clock.runFor(400);
  };
  await page.aller(document);
  return { page, dehors, erreurs, contexte };
}
const attendre = async (page, ms) => { await page.clock.runFor(ms || 400); await page.waitForTimeout(60); };
const capture = async (page, nom) => { await attendre(page, 100); await page.screenshot({ path: join(SORTIE, "pages-" + nom + ".png") }); console.log("  (capture pages-" + nom + ".png)"); };
// Rien ne déborde : ni la page (pas d'ascenseur horizontal), ni un bloc hors de la fenêtre.
const deborde = (page) => page.evaluate(() => {
  const L = document.documentElement.clientWidth, H = document.documentElement.clientHeight, fautes = [];
  if (document.documentElement.scrollWidth > L + 1) fautes.push("page:" + document.documentElement.scrollWidth);
  document.querySelectorAll("#cadre *").forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return; let p = e.parentElement, coupe = false; while (p && p.id !== "cadre") { const s = getComputedStyle(p); if (/auto|scroll|hidden/.test(s.overflowX + s.overflowY)) { coupe = true; break; } p = p.parentElement; } if (!coupe && (r.right > L + 1 || r.bottom > H + 1 || r.left < -1)) fautes.push(e.tagName + "." + e.className + ":" + Math.round(r.right) + "x" + Math.round(r.bottom)); });
  return fautes.slice(0, 5);
});
const hostile = (page) => page.evaluate(() => document.querySelectorAll("#page img, #page script, #page iframe, #page a, #page object, #page embed, #page [onerror], #page [onclick], #page form").length);
const DEMI = { width: 720, height: 900 };
async function demiEcran(S, document, nom, avant) {
  const o = await ouvrir(S, document, DEMI);
  if (avant) await avant(o.page);
  await attendre(o.page);
  check(nom + " : en demi-écran, rien ne déborde et la colonne est en icônes", (await deborde(o.page)).length === 0 && await o.page.evaluate("document.getElementById('colonne').offsetWidth") === 60, await deborde(o.page));
  await capture(o.page, nom + "-demi");
  check(nom + " (demi-écran) : aucune requête sortie, aucune erreur", o.dehors.length === 0 && o.erreurs.length === 0, { dehors: o.dehors, erreurs: o.erreurs });
  await o.contexte.close();
}

// ===== 1. le socle : la colonne, les raccourcis, les états communs =====
console.log("Le socle commun");
let S = fauxService();
let { page, dehors, erreurs, contexte } = await ouvrir(S, "fils.html");
const lignes = await page.locator("#colonne .pg").evaluateAll((l) => l.map((e) => e.querySelector("b").textContent + (e.tagName === "BUTTON" ? "" : " →" + e.querySelector("kbd").textContent)));
check("la colonne montre les pages qui marchent, et deux renvois qui disent leur raccourci", lignes.length === TABLE.length && lignes.includes("Maison →Super + M") && lignes.includes("Parler à Igor →Super + I") && lignes.includes("Mémoire"), lignes);
check("les groupes sont ceux du croquis", JSON.stringify(await page.locator("#colonne .pages .et").allInnerTexts()).toUpperCase() === JSON.stringify(["MAISON", "DEHORS", "IGOR", "VOUS", "SYSTÈME"]));
check("un renvoi n'est pas un bouton : rien ne se lance d'ici", await page.locator("#colonne button.pg.renvoi").count() === 0);
check("le titre de la fenêtre ne dit jamais ce que la page montre", await page.title() === "Igor");
await page.keyboard.press("Control+2"); await page.waitForURL("**/fils.html").catch(() => {}); await page.waitForFunction("window.__pret === true");
await page.keyboard.press("Control+3"); await page.waitForURL("**/memoire.html"); await page.waitForFunction("window.__pret === true");
check("Ctrl + 3 ouvre la troisième page de la colonne (Mémoire)", page.url().endsWith("/memoire.html"));
await page.keyboard.press("Control+k"); await page.keyboard.type("agen"); await page.keyboard.press("Enter"); await page.waitForURL("**/agenda.html"); await page.waitForFunction("window.__pret === true");
check("Ctrl + K, « agen », Entrée : l'Agenda", page.url().endsWith("/agenda.html"));
await page.keyboard.press("Alt+ArrowRight"); await page.waitForURL("**/notes.html"); await page.waitForFunction("window.__pret === true");
check("Alt + → : la page suivante (Notes)", page.url().endsWith("/notes.html"));
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
// Les états communs.
S.erreur = "hors_ligne"; await page.aller("memoire.html");
check("Igor injoignable : un bandeau le dit, avec « Réessayer », et rien ne part tout seul d'autre qu'une relecture", (await page.locator("#bandeau").innerText()).includes("injoignable") && await page.locator("#bandeau .bt").count() === 1);
await capture(page, "etat-injoignable");
let n = S.appels.length; await page.clock.runFor(31000); await page.waitForTimeout(50);
check("la relecture automatique ne fait que lire", S.appels.length > n && S.appels.slice(n).every((d) => d.commande === "memoire"), S.appels.slice(n));
S.erreur = "pas_le_droit"; await page.aller("memoire.html");
check("PC borné : « Réservé au PC administrateur », et la page est vide", (await page.locator("#page").innerText()).includes("Réservé au PC administrateur") && await page.locator("#page input, #page .bt").count() === 0);
await capture(page, "etat-pc-borne");
S.erreur = null; await page.aller("memoire.html");
await page.evaluate("window.__pont.session(true)");
check("écran verrouillé : la page se vide aussitôt", await page.locator("#page").evaluate((e) => e.childElementCount) === 0);
n = S.appels.length; await page.keyboard.press("F5"); await attendre(page);
check("et plus rien n'est demandé tant qu'elle est verrouillée", S.appels.length === n);
await contexte.close();

// ===== 2. Fils =====
console.log("Fils");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "fils.html"));
check("la liste des fils, le plus récent ouvert", await page.locator(".liste .lg").count() === 4 && (await page.locator(".detail h1").innerText()) === "Week-end à la montagne");
check("le texte riche est fait de nœuds : titre, liste, cases, code, gras", await page.locator(".msg.igor h3, .msg.igor h2").count() >= 1 && await page.locator(".msg.igor ol li").count() === 3 && await page.locator(".msg.igor .case").count() === 2 && await page.locator(".msg.igor pre").count() === 1 && await page.locator(".msg.igor strong").count() === 1);
check("un lien s'affiche (texte et adresse) et n'est pas cliquable ; une image n'est jamais chargée", await hostile(page) === 0 && (await page.locator(".msg.igor .lien").allInnerTexts()).join("|") === "bulletin du massif (https://exemple.invalid/meteo)|[image : photo]", await page.locator(".msg.igor .lien").allInnerTexts());
// Le texte riche est LINÉAIRE : un texte piégé (une longue suite de « [ », de « * », de « ` ») ne gèle pas la fenêtre.
const pieges = await page.evaluate(() => {
  const N = 100000, durees = {};
  for (const [nom, texte] of Object.entries({ crochets: "[".repeat(N), etoiles: "*".repeat(N), accents: "`".repeat(N), images: "![".repeat(N / 2), liens: "[a](".repeat(N / 4), gras: "**a".repeat(N / 3), melange: "[*`!(".repeat(N / 5),
    lignes: ("[".repeat(1999) + "\n").repeat(50) })) {
    const t = performance.now(), f = window.Igor.riche(texte);
    // « en entier » : pour les pièges où rien ne peut se fermer, tout le texte est là, tel quel.
    durees[nom] = [Math.round(performance.now() - t), ["accents", "gras", "melange"].includes(nom) || f.textContent.length === texte.replace(/\n/g, "").length];
  }
  return durees;
});
check("100 Ko de « [ » (et d'autres pièges) rendus en moins de 200 ms chacun, en entier (" + Object.entries(pieges).map((e) => e[0] + " " + e[1][0] + " ms").join(", ") + ")", Object.values(pieges).every((d) => d[0] < 200 && d[1]), pieges);
const borne = await page.evaluate(() => { const f = window.Igor.riche("x".repeat(300000)); return [f.textContent.length, f.lastChild.className, f.lastChild.textContent]; });
check("un texte démesuré est coupé à 200 000 signes, et la page le dit", borne[0] < 200200 && borne[1] === "mini" && borne[2].includes("coupé"), borne);
// Et il rend exactement ce que rendait le motif d'avant (quadratique), sur 3 000 textes tirés au sort.
const ecarts = await page.evaluate(() => {
  const el = window.Igor.el, INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(!\[[^\]\n]*\]\([^)\n]*\))|(\[[^\]\n]+\]\([^)\n]*\))|(\*[^*\s][^*\n]*\*)/g;
  function avant(parent, texte) {
    let dernier = 0, m; INLINE.lastIndex = 0;
    while ((m = INLINE.exec(texte))) {
      if (m.index > dernier) parent.appendChild(document.createTextNode(texte.slice(dernier, m.index)));
      const t = m[0];
      if (m[1]) parent.appendChild(el("code", null, t.slice(1, -1)));
      else if (m[2]) parent.appendChild(el("strong", null, t.slice(2, -2)));
      else if (m[3]) parent.appendChild(el("span", "lien", "[image : " + (t.slice(2, t.indexOf("](")) || "sans légende") + "]"));
      else if (m[4]) { const c = t.indexOf("]("); parent.appendChild(el("span", "lien", t.slice(1, c) + " (" + t.slice(c + 2, -1) + ")")); }
      else parent.appendChild(el("em", null, t.slice(1, -1)));
      dernier = m.index + t.length;
    }
    if (dernier < texte.length) parent.appendChild(document.createTextNode(texte.slice(dernier)));
    return parent;
  }
  let graine = 12345; const hasard = () => (graine = (graine * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, SIGNES = "ab *`[]()!*`[]( ", faux = [];
  const fixes = ["a `code` **gras** *ital* [lien](https://exemple.invalid/x) ![img](x.png) fin", "**a*b**", "[x](", "* pas ital *", "a*b*c", "![](u)", "[]()", "[a]()", "***a***", "``", "`a``b`", "![a](b)[c](d)", "[a](b)](c)", "*a**b**c*", "[[a](b)", "!![a](b)"];
  for (let i = 0; i < 3000 + fixes.length; i++) {
    let t = fixes[i - 3000] || "";
    if (i < 3000) for (let k = 0, n = 1 + Math.floor(hasard() * 40); k < n; k++) t += SIGNES[Math.floor(hasard() * SIGNES.length)];
    const a = avant(el("p"), t).innerHTML, b = window.Igor.riche.enLigne(el("p"), t).innerHTML;
    if (a !== b && faux.length < 3) faux.push([t, a, b]);
  }
  return faux;
});
check("le texte riche linéaire rend la même chose que le motif d'avant", ecarts.length === 0, ecarts);
check("les étapes des outils tiennent en une ligne", (await page.locator(".msg.igor .etape").first().innerText()).replace(/\s+/g, " ") === "meteo prévisions sur deux jours");
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "fils");
n = S.appels.length;
await page.locator(".ecrit textarea").fill("Bonjour Igor"); await page.keyboard.press("Enter"); await attendre(page);
check("Entrée envoie : une seule demande, le fil et le texte", JSON.stringify(S.depuis(n, "fils", "fil")) === JSON.stringify([{ page: "fils", commande: "fil_message", id: S.D.fils.find((f) => f.titre.startsWith("Week")).id, texte: "Bonjour Igor" }]), S.depuis(n, "fils", "fil"));
check("la réponse arrive au fil de l'eau, avec son étape", (await page.locator(".msg.igor").last().innerText()).includes("Bien reçu : Bonjour Igor") && (await page.locator(".msg.igor").last().locator(".etape").innerText()).includes("deux souvenirs lus"));
await page.locator(".ecrit textarea").fill("ligne 1"); await page.keyboard.press("Shift+Enter"); await page.keyboard.type("ligne 2");
check("Maj + Entrée passe à la ligne sans envoyer", (await page.locator(".ecrit textarea").inputValue()) === "ligne 1\nligne 2");
await page.locator(".ecrit textarea").fill("");
// Supprimer : la confirmation est HORS de la page.
n = S.appels.length; S.hote.fil_supprimer = false;
await page.locator(".detail .outils .bt.danger").click(); await attendre(page);
check("supprimer sans l'accord donné dans la fenêtre du service : rien ne part, le fil reste", S.depuis(n, "fils", "fil").length === 0 && await page.locator(".liste .lg").count() === 4 && (await page.locator("#mot").innerText()) === "Annulé.");
check("la page n'a aucune boîte de confirmation à elle pour ce geste", await page.locator("dialog, .confirme, [role=dialog]").count() === 0);
let r = await page.evaluate((id) => new Promise((ok) => { const k = 99001; window.__pont.repondu.connect((m, t) => { if (m === k) ok(t); }); window.__pont.demander(k, JSON.stringify({ commande: "fil_supprimer", id, accord: true })); }), S.D.fils[0].id);
check("une page qui fournit elle-même « accord » est refusée", JSON.parse(r).erreur === "requete_invalide" && S.depuis(n, "fils", "fil").length === 0);
S.hote.fil_supprimer = true;
await page.locator(".detail .outils .bt.danger").click(); await attendre(page);
check("avec l'accord donné au service : le fil est supprimé", S.depuis(n, "fils", "fil").some((d) => d.commande === "fil_supprimer" && d.accord === true) && await page.locator(".liste .lg").count() === 3);
// Igor Code.
await page.locator(".liste .lg", { hasText: "Corriger l'essai" }).click(); await attendre(page);
check("un fil d'Igor Code dit qu'il s'exécute sur la machine de code, jamais sur ce portable", (await page.locator(".note-fixe").innerText()).includes("jamais sur ce portable") && await page.locator(".msg.igor .etape").count() === 3 && await page.locator(".msg.igor pre").count() === 1);
check("Igor Code n'offre ici que du texte : ni terminal, ni fichier, ni bouton d'exécution", await page.locator(".detail input[type=file], .detail .terminal, .detail canvas").count() === 0 && !/exécuter|terminal|lancer/i.test(await page.locator(".detail .outils").innerText() + await page.locator(".ecrit").innerText()));
await capture(page, "fils-igor-code");
n = S.appels.length;
await page.locator(".tete .outils .bt", { hasText: "Igor Code" }).first().click(); await attendre(page);
check("« Igor Code » crée un fil de mode code, rien d'autre", JSON.stringify(S.depuis(n, "fils", "fil")) === JSON.stringify([{ page: "fils", commande: "fil_nouveau", mode: "code" }]), S.depuis(n, "fils", "fil"));
await page.locator(".liste .lg", { hasText: "Titre hostile" }).click(); await attendre(page);
check("un fil hostile reste du texte : aucune balise n'est née de lui", await hostile(page) === 0 && (await page.locator(".detail h1").innerText()).includes("<img") && (await page.locator(".msg.igor .riche").innerText()).includes("<script>"));
n = S.appels.length;
await page.keyboard.press("F2"); await page.locator(".detail .tete input").fill("Un titre propre"); await page.keyboard.press("Enter"); await attendre(page);
check("F2 renomme le fil", S.depuis(n, "fils", "fil").some((d) => d.commande === "fil_regler" && d.titre === "Un titre propre") && (await page.locator(".detail h1").innerText()) === "Un titre propre");
await page.evaluate((id) => window.__pont.montrer("fils", id), S.D.fils.find((f) => f.titre.startsWith("Recette")).id); await attendre(page);
check("« montrer » (un second lancement avec --fil) ouvre ce fil", (await page.locator(".detail h1").innerText()) === "Recette de soupe au potiron");
check("Fils : aucune requête sortie, aucune erreur, aucune commande hors de la page", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 1, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
await demiEcran(fauxService(), "fils.html", "fils");

// ===== 3. Mémoire =====
console.log("Mémoire");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "memoire.html"));
check("les souvenirs, rangés par catégorie", await page.locator(".souvenir").count() === 6 && await page.locator(".defile .entete").count() === 5, [await page.locator(".souvenir").count(), await page.locator(".defile .entete").count()]);
check("un souvenir hostile reste du texte", await hostile(page) === 0 && (await page.locator("#page").innerText()).includes("<img src=x"));
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "memoire");
n = S.appels.length;
await page.keyboard.press("Control+n"); await page.keyboard.type("Aime les promenades au bord de l'eau"); await page.keyboard.press("Enter"); await attendre(page);
check("Ctrl + N puis Entrée : un souvenir est ajouté, dans la catégorie choisie", JSON.stringify(S.depuis(n, "memoire")) === JSON.stringify([{ page: "memoire", commande: "memoire_ajouter", texte: "Aime les promenades au bord de l'eau", categorie: "preference" }]) && await page.locator(".souvenir").count() === 7, S.depuis(n, "memoire"));
n = S.appels.length;
await page.locator(".souvenir", { hasText: "thé" }).locator(".bt.rond").click(); await page.locator(".souvenir input").fill("Préfère le thé vert"); await page.keyboard.press("Enter"); await attendre(page);
check("corriger un souvenir", JSON.stringify(S.depuis(n, "memoire")) === JSON.stringify([{ page: "memoire", commande: "memoire_corriger", id: "f2", texte: "Préfère le thé vert" }]), S.depuis(n, "memoire"));
n = S.appels.length;
const oublier = page.locator(".souvenir", { hasText: "lumière douce" }).locator(".bt", { hasText: "Oublier" });
await oublier.click();
check("oublier se fait en deux temps : le premier appui n'envoie rien", S.depuis(n, "memoire").length === 0 && (await oublier.innerText()) === "Oublier ?");
await oublier.click(); await attendre(page);
check("le second oublie ; « Oubliés » permet de le rendre", S.depuis(n, "memoire").some((d) => d.commande === "memoire_oublier" && d.id === "f3") && (await page.locator(".filtres").innerText()).includes("Oubliés (2)"));
await page.locator(".filtres .bt", { hasText: "Oubliés" }).click(); n = S.appels.length;
await page.locator(".souvenir.oubli", { hasText: "coriandre" }).locator(".bt").click(); await attendre(page);
check("rendre un oubli", S.depuis(n, "memoire").some((d) => d.commande === "memoire_rendre" && d.id === "o1"));
await page.locator("#page > .pied input").first().fill("thé"); await attendre(page, 500);
check("la recherche part vers Igor après un court silence", S.appels.at(-1).commande === "memoire" && S.appels.at(-1).q === "thé" && await page.locator(".souvenir").count() === 1);
await page.locator("#page > .pied input").first().fill(""); await attendre(page, 500);
// Tout effacer : le mot se tape dans la fenêtre du service.
n = S.appels.length; S.hote.memoire_effacer_confirmer = null;
await page.locator(".tete .bt.danger").click(); await attendre(page);
check("« Tout effacer » sans le mot tapé dans la fenêtre du service : rien n'est effacé", !S.depuis(n).some((d) => d.commande === "memoire_effacer_confirmer") && S.D.faits.length > 0 && (await page.locator("#mot").innerText()) === "Annulé.");
check("la page n'offre aucun champ où taper le mot", await page.locator("#page input").count() === 2 && !(await page.locator("#page").innerText()).includes("EFFACER"));
r = await page.evaluate(() => new Promise((ok) => { const k = 99002; window.__pont.repondu.connect((m, t) => { if (m === k) ok(t); }); window.__pont.demander(k, JSON.stringify({ commande: "memoire_effacer_confirmer", mot: "EFFACER" })); }));
check("une page qui fournit elle-même le mot est refusée", JSON.parse(r).erreur === "requete_invalide" && S.D.faits.length > 0);
S.hote.memoire_effacer_confirmer = "EFFACER";
await page.locator(".filtres .bt", { hasText: "Tout" }).click();
await page.locator(".tete .bt.danger").click(); await attendre(page);
check("avec le mot tapé dans la fenêtre du service : la mémoire est effacée", S.D.faits.length === 0 && await page.locator(".souvenir").count() === 0 && (await page.locator(".tete p").innerText()).startsWith("0 souvenir"));
check("Mémoire : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 1, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
await demiEcran(fauxService(), "memoire.html", "memoire");

// ===== 4. Agenda =====
console.log("Agenda");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "agenda.html"));
check("le mois en cours : 42 jours, aujourd'hui marqué et choisi", (await page.locator(".tete h1").innerText()) === "Décembre 2026" && await page.locator(".mois .jr").count() === 42 && (await page.locator(".mois .jr.auj.choisi > b").innerText()) === "27");
check("un jour chargé montre trois événements et « + 1 »", await page.locator(".mois .jr.auj .ev").count() === 4 && (await page.locator(".mois .jr.auj .ev.plus").innerText()) === "+ 1");
check("le jour choisi liste ses événements, dans l'ordre", (await page.locator(".agenda-cote .evl b").allInnerTexts()).join("|") === "Marché|Appeler le plombier|Courses|Cinéma", await page.locator(".agenda-cote .evl b").allInnerTexts());
check("un titre hostile reste du texte", await hostile(page) === 0);
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "agenda");
n = S.appels.length;
await page.keyboard.press("Control+n"); await page.locator(".agenda-cote .form input[type=text]").first().fill("Rendez-vous inventé"); await page.keyboard.press("Enter"); await attendre(page);
check("Ctrl + N, un titre, Entrée : un événement d'une heure, à 9 h, le jour choisi", JSON.stringify(S.depuis(n, "agenda", "agenda_calendriers")) === JSON.stringify([{ page: "agenda", commande: "agenda_ajouter", titre: "Rendez-vous inventé", debut: "2026-12-27T09:00", lieu: "", notes: "", fin: "2026-12-27T10:00", journee: false, calendrier: "cal-perso" }]), S.depuis(n, "agenda", "agenda_calendriers"));
await page.locator(".mois .jr", { hasText: "Point d'équipe" }).last().click(); await page.locator(".agenda-cote .evl").first().click();
check("un événement qui se répète demande la portée", await page.locator(".agenda-cote select").last().evaluate((s) => [...s.options].map((o) => o.value).join(",")) === "celle_ci,suivantes,serie");
await capture(page, "agenda-modifier");
n = S.appels.length;
await page.locator(".agenda-cote .form input[type=text]").first().fill("Point hebdomadaire"); await page.locator(".agenda-cote .pied .bt.fort").click(); await attendre(page);
let m = S.depuis(n, "agenda", "agenda_calendriers")[0];
check("modifier envoie l'identifiant, les champs et la portée", m && m.commande === "agenda_modifier" && m.id === "e4" && m.titre === "Point hebdomadaire" && m.portee === "celle_ci" && m.alerteMin === null, m);
check("une journée entière ne déborde pas sur le lendemain", await page.locator(".mois .jr", { hasText: "Noël" }).count() === 1);
await page.locator(".mois .jr", { hasText: "Noël" }).click(); await page.locator(".agenda-cote .evl").first().click();
check("un calendrier en lecture seule : aucun bouton pour garder ni supprimer", await page.locator(".agenda-cote .pied .bt.fort, .agenda-cote .pied .bt.danger").count() === 0 && await page.locator(".agenda-cote .form input:not([disabled])").count() === 0);
await page.keyboard.press("Escape");
await page.locator(".mois .jr", { hasText: "Dentiste" }).click(); await page.locator(".agenda-cote .evl").first().click(); n = S.appels.length;
const suppr = page.locator(".agenda-cote .pied .bt.danger"); await suppr.click();
check("supprimer un événement se fait en deux temps", S.depuis(n, "agenda").length === 0);
await suppr.click(); await attendre(page);
check("le second appui supprime", JSON.stringify(S.depuis(n, "agenda")) === JSON.stringify([{ page: "agenda", commande: "agenda_supprimer", id: "e5" }]), S.depuis(n, "agenda"));
n = S.appels.length; await page.locator(".tete .outils .bt").nth(2).click(); await attendre(page);
check("le mois suivant demande ses six semaines (moins de cent jours)", (await page.locator(".tete h1").innerText()) === "Janvier 2027" && S.appels.slice(n).some((d) => d.commande === "agenda" && d.de === "2026-12-28" && d.a === "2027-02-07"), S.appels.slice(n));
check("Agenda : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
await demiEcran(fauxService(), "agenda.html", "agenda");

// ===== 5. Notes =====
console.log("Notes");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "notes.html"));
check("la liste des notes (sans la corbeille), l'épinglée ouverte", await page.locator(".liste .lg").count() === 3 && (await page.locator(".detail h1").innerText()) === "Liste de courses");
check("une liste montre ses cases", await page.locator(".note-corps .case").count() === 4 && await page.locator(".note-corps .case.on").count() === 1);
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "notes");
n = S.appels.length;
await page.locator(".note-corps .case").nth(1).click(); await attendre(page);
m = S.depuis(n, "notes", "note")[0];
check("cocher une case réécrit sa ligne, avec la version lue", m && m.commande === "note_ecrire" && m.id === "n1" && m.base === 4 && m.corps.includes("- [x] Potiron") && m.corps.includes("- [ ] Thé vert") && await page.locator(".note-corps .case.on").count() === 2, m);
await page.locator(".detail .outils .bt", { hasText: "Écrire" }).click();
await page.locator("textarea.note-corps").fill("# Liste de courses\n\n- [ ] Farine"); n = S.appels.length;
await capture(page, "notes-ecrire");
await page.locator(".liste .lg", { hasText: "jardin" }).click();
check("quitter une note en cours d'écriture : refusé, rien n'est perdu", (await page.locator("textarea.note-corps").inputValue()).includes("Farine") && (await page.locator("#mot").innerText()).includes("Gardez ou annulez"));
S.fusion = "copie"; await page.keyboard.press("Control+s"); await attendre(page);
m = S.depuis(n, "notes", "note")[0];
check("Ctrl + S garde ; si la note a changé ailleurs, la page dit qu'une copie garde votre version", m && m.commande === "note_ecrire" && m.base === 5 && (await page.locator("#mot").innerText()).includes("copie"), m);
S.fusion = "aucune";
await page.locator(".liste .lg", { hasText: "jardin" }).click(); await attendre(page);
check("une note hostile reste du texte ; son lien ne s'ouvre pas", await hostile(page) === 0 && (await page.locator(".note-corps").innerText()).includes("<script>alert(8)</script>") && (await page.locator(".note-corps .lien").innerText()).includes("exemple.invalid"));
n = S.appels.length;
await page.locator(".etiquettes input").fill("idées"); await page.keyboard.press("Enter"); await attendre(page);
check("ajouter une étiquette", JSON.stringify(S.depuis(n, "notes", "note")) === JSON.stringify([{ page: "notes", commande: "note_regler", id: "n2", etiquettes: ["jardin", "printemps", "idées"] }]), S.depuis(n, "notes", "note"));
await page.locator(".liste .lg", { hasText: "Très longue" }).click(); await attendre(page);
check("une note de plus de 12 Kio se lit, mais ne se modifie pas d'ici (et le dit)", await page.locator(".detail .outils .bt", { hasText: "Écrire" }).count() === 0 && (await page.locator(".note-fixe").innerText()).includes("trop longue"));
n = S.appels.length;
const jeter = page.locator(".detail .outils .bt.danger"); await jeter.click(); await jeter.click(); await attendre(page);
check("jeter (deux temps) met à la corbeille", S.depuis(n, "notes", "note").some((d) => d.commande === "note_jeter" && d.id === "n3"));
await page.locator(".tete .outils .bt", { hasText: "Corbeille" }).first().click(); await attendre(page);
await page.locator(".liste .lg", { hasText: "Vieille note" }).click(); await attendre(page); n = S.appels.length;
await page.locator(".detail .outils .bt", { hasText: "Restaurer" }).click(); await attendre(page);
check("la corbeille permet de restaurer", S.depuis(n, "notes", "note").some((d) => d.commande === "note_restaurer" && d.id === "n4") && S.D.notes.find((x) => x.id === "n4").corbeille === false);
n = S.appels.length; await page.keyboard.press("Control+n"); await attendre(page);
check("Ctrl + N crée une note et l'ouvre en écriture", S.depuis(n, "notes", "note")[0].commande === "note_creer" && await page.locator("textarea.note-corps").count() === 1);
check("Notes : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
await demiEcran(fauxService(), "notes.html", "notes");

// ===== 6. Rappels =====
console.log("Rappels");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "rappels.html"));
check("la liste des rappels, les passés à la fin, avec leur état", await page.locator(".rappel").count() === 4 && (await page.locator(".rappel b").allInnerTexts()).at(-1) === "Arroser les plantes" && (await page.locator(".rappel").first().innerText()).includes("chaque lun."), await page.locator(".rappel").first().innerText());
check("une tâche d'Igor en échec le montre, sans le détail de l'erreur", (await page.locator(".rappel", { hasText: "Résumé du matin" }).innerText()).replace(/\s+/g, " ").toUpperCase().includes("TÂCHE ÉCHEC SUSPENDU"));
n = S.appels.length;
await page.keyboard.press("Control+n"); await page.locator(".agenda-cote textarea").fill("Acheter des timbres");
await page.locator(".agenda-cote input[type=date]").fill("2026-12-29"); await page.locator(".agenda-cote input[type=time]").fill("08:30");
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "rappels");
await page.locator(".agenda-cote .pied .bt.fort").click(); await attendre(page);
check("créer un rappel : le texte, l'instant (heure du portable), où le dire", JSON.stringify(S.depuis(n, "rappels")) === JSON.stringify([{ page: "rappels", commande: "rappel_creer", texte: "Acheter des timbres", quand: Date.parse("2026-12-29T08:30:00+01:00"), ou: ["telephone"] }]), S.depuis(n, "rappels"));
await page.locator(".rappel", { hasText: "garage" }).locator(".bt").click(); n = S.appels.length;
await page.locator(".agenda-cote .pied .bt", { hasText: "Suspendre" }).click(); await attendre(page);
check("suspendre un rappel", JSON.stringify(S.depuis(n, "rappels")) === JSON.stringify([{ page: "rappels", commande: "rappel_modifier", id: "r2", etat: "suspendu" }]), S.depuis(n, "rappels"));
await page.locator(".rappel", { hasText: "garage" }).locator(".bt").click(); n = S.appels.length;
await page.locator(".agenda-cote .pied .bt", { hasText: "Essayer" }).click(); await attendre(page);
check("« Essayer » dit où l'essai a été dit", S.depuis(n, "rappels")[0].commande === "rappel_essayer" && (await page.locator("#mot").innerText()) === "Essai envoyé : Téléphone, Maison.");
await page.locator(".rappel", { hasText: "Résumé du matin" }).locator(".bt").click();
check("une tâche d'Igor se lit ici et se modifie sur le site : pas de « Garder »", await page.locator(".agenda-cote .pied .bt", { hasText: "Garder" }).count() === 0 && await page.locator(".agenda-cote textarea").isDisabled());
await page.keyboard.press("Escape");
await page.locator(".rappel", { hasText: "Arroser" }).locator(".bt").click(); n = S.appels.length;
const sr = page.locator(".agenda-cote .bt.danger"); await sr.click(); await sr.click(); await attendre(page);
check("supprimer un rappel (deux temps)", JSON.stringify(S.depuis(n, "rappels")) === JSON.stringify([{ page: "rappels", commande: "rappel_supprimer", id: "r4" }]) && await page.locator(".rappel").count() === 4, S.depuis(n, "rappels"));
check("Rappels : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
await demiEcran(fauxService(), "rappels.html", "rappels");

// ===== 7. les pages de lecture =====
console.log("Bourse, Actualités, Téléphone, Coûts, Réglages");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "bourse.html"));
await attendre(page);
check("Bourse : les valeurs suivies, une courbe, le portefeuille en lecture", await page.locator(".tuile").count() === 3 && await page.locator("svg.courbe path").count() === 1 && await page.locator(".porte .rang").count() === 3);
check("Bourse : les titres de presse sont du texte, sans lien", await hostile(page) === 0 && (await page.locator(".article b").allInnerTexts()).includes("<b>Titre hostile</b>"));
check("Bourse : aucune commande n'écrit le portefeuille, aucun ordre", !TABLE.find((p) => p.nom === "bourse").commandes.some((c) => /portefeuille_|ordre|achet|vend/.test(c)) && !/acheter|vendre/i.test(await page.locator("#page").innerText()));
check("Bourse : rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "bourse");
n = S.appels.length; await page.locator(".tete input").fill("Inventée"); await page.keyboard.press("Enter"); await attendre(page); await page.locator(".filtres .bt", { hasText: "Inventée Transports" }).click(); await attendre(page);
check("Bourse : chercher puis suivre une valeur", S.appels.slice(n).some((d) => d.commande === "bourse_suivre" && d.valeurs.length === 4 && d.valeurs[3] === "Inventée Transports") && await page.locator(".tuile").count() === 4);
check("Bourse : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
await page.aller("actualites.html");
check("Actualités : les thèmes et leurs titres, en texte, sans aucun lien", await page.locator(".filtres .bt").count() === 2 && await page.locator(".article").count() === 3 && await hostile(page) === 0 && (await page.locator("#page").innerText()).includes("<img src=x"));
check("Actualités : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "actualites");
await page.aller("telephone.html");
check("Téléphone : son état et sa position en chiffres, sans carte", (await page.locator(".carte").innerText()).includes("12.34567, -23.45678") && await page.locator("#page canvas, #page img, #page svg.carte").count() === 0);
n = S.appels.length; await page.locator(".agenda-cote .bt", { hasText: "Faire sonner" }).click(); await attendre(page);
check("Téléphone : « Faire sonner »", S.appels.slice(n)[0].commande === "sonner" && (await page.locator("#mot").innerText()).includes("sonne"));
n = S.appels.length; await page.locator(".agenda-cote .bt", { hasText: "position fraîche" }).click(); await attendre(page);
check("Téléphone : une position fraîche, demandée par un geste", JSON.stringify(S.appels.slice(n)[0]) === JSON.stringify({ page: "telephone", commande: "telephone", position: true }) && (await page.locator(".carte").innerText()).includes("12.34601"));
check("Téléphone : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "telephone");
await page.aller("couts.html"); await attendre(page);
check("Coûts : le total du mois, par porte, par modèle, les tarifs en lecture", (await page.locator(".grand").innerText()) === "8,42 €" && await page.locator(".carte .rang").count() === 7 && await page.locator(".porte .rang").count() === 2);
check("Coûts : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "couts");
n = S.appels.length; await page.locator(".agenda-cote input").fill("20"); await page.keyboard.press("Enter"); await attendre(page);
check("Coûts : le seuil d'alerte, seul réglage modifiable", S.appels.slice(n).some((d) => d.commande === "couts_alerte" && d.eur === 20) && !TABLE.find((p) => p.nom === "couts").commandes.some((c) => /tarif.+(ecrire|regler|modifier)/.test(c)));
await page.aller("reglages.html"); await attendre(page);
check("Réglages : en lecture, aucun champ de saisie dans la page", await page.locator("#page input, #page textarea, #page select, #page [contenteditable]").count() === 0 && await page.locator(".porte .rang").count() === 2);
await page.locator(".liste .lg", { hasText: "Clés et jetons" }).click();
check("Réglages : d'une clé, seulement « Présente » ou « Absente »", (await page.locator(".porte .rang .puce").allInnerTexts()).join("|").toUpperCase() === "PRÉSENTE|ABSENTE|PRÉSENTE|ABSENTE" && await page.locator(".porte .rang .v").count() === 0);
check("Réglages : aucune commande n'écrit", TABLE.find((p) => p.nom === "reglages").commandes.join(",") === "reglages,reglages_cles");
check("Réglages : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "reglages");
check("pages de lecture : aucune requête sortie, aucune erreur, aucune commande hors de la page", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
// Une page ne peut pas se servir des commandes d'une autre : le tri est fait par document.
r = await page.evaluate(() => new Promise((ok) => { const k = 99003; window.__pont.repondu.connect((m2, t) => { if (m2 === k) ok(t); }); window.__pont.demander(k, JSON.stringify({ commande: "memoire" })); }));
check("depuis Réglages, une commande de Mémoire est refusée", JSON.parse(r).ok === false && S.refuses.length === 1);
await contexte.close();
for (const nom of ["bourse", "actualites", "telephone", "couts", "reglages"]) await demiEcran(fauxService(), nom + ".html", nom);

await navigateur.close();
console.log(rate ? "\n" + rate + " essai(s) RATÉ(S) sur " + (rate + passe) + "." : "\nTout passe : " + passe + " essais.");
process.exit(rate ? 1 : 0);
