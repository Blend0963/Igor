// Essai des pages d'Igor en fenêtre, dans Chromium (Playwright), avec un FAUX pont et des données INVENTÉES
// (donnees-fictives.mjs). Le faux pont a la forme du vrai (`demander`, `repondu`, `flux`, `session`, `montrer`, `pret`)
// et fait le même tri : une page n'obtient que les commandes de SON document (pages.json), `accord` et `mot` venus de
// la page sont refusés, et les deux gestes confirmés hors de la page ne partent que si l'essai « répond » à la fenêtre
// du service (S.hote : ce que le service obtient de SA question native, posée hors de la cloison). Les pages sont servies avec la politique de l'hôte ; toute requête vers autre chose est comptée.
//   NODE_PATH=$(npm root -g) node bureau/fenetre/test/pages.mjs      captures dans bureau/fenetre/banc/captures/pages-*.png
// Les polices Barlow et Rubik sont celles du dépôt (cartes), ajoutées pour les captures seulement : sur le portable,
// ce sont celles du système.
import { quartier } from "./quartier.mjs";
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
const TABLE_JS = "window.IgorTable = " + JSON.stringify(TABLE.map((p) => ({ nom: p.nom, libelle: p.libelle, titre: p.titre, rang: p.rang, groupe: p.groupe, ...(p.document ? { document: p.document } : { renvoi: p.renvoi }) }))) + ";\n";
const FAUX_PONT = `window.qt = { webChannelTransport: {} };
window.QWebChannel = function (t, pret) {
  function signal() { var l = []; var s = function () { var a = arguments; l.forEach(function (f) { f.apply(null, a); }); }; s.connect = function (f) { l.push(f); }; return s; }
  var pont = { repondu: signal(), flux: signal(), session: signal(), montrer: signal(),
    demander: function (n, texte) { window.__service(n, location.pathname.slice(1), texte).then(function (r) { pont.repondu(n, r); }); }, pret: function () { window.__pret = true; }, placer: function (t) { window.__place = t; } };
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
    if (c === "fil_nouveau") { const id = `${String(D.fils.length + 1).padStart(8, "0")}-2222-4222-8222-222222222222`; D.fils.unshift({ id, titre: "Nouvelle conversation", maj: MAINTENANT, enCours: false, extrait: "", epingle: false, code: d.mode === "code", messages: 0 }); D.messages[id] = []; return { ok: true, id, code: d.mode === "code" }; }
    if (c === "fil_message") {
      if (S.refuse) return { ok: false, erreur: S.refuse };
      const f = D.fils.find((x) => x.id === d.id), reponse = "Bien reçu : " + d.texte;
      D.messages[d.id].push({ moi: true, texte: d.texte, a: MAINTENANT, etapes: [] });
      for (const e of [{ etat: "Igor cherche…" }, { etape: { outil: "memoire", resume: "deux souvenirs lus" } }, { texte: "Bien reçu : " }, { texte: d.texte }]) { await S.flux(n, JSON.stringify(e)); }
      D.messages[d.id].push({ moi: false, texte: reponse, a: MAINTENANT, etapes: [{ outil: "memoire", resume: "deux souvenirs lus" }] }); f.extrait = reponse; f.maj = MAINTENANT;
      return { ok: true, reponse, interrompu: false };
    }
    if (c === "fil_joindre") return S.joindre || { ok: false, erreur: "annule" };
    if (c === "fil_oter") return { ok: true };
    if (c === "dicter") return new Promise((fini) => { S.finDictee = fini; });
    if (c === "dicter_fin") { S.finDictee({ ok: true, texte: "ajoute du pain" }); return { ok: true }; }
    if (c === "lire") return new Promise((fini) => { S.finLecture = fini; });
    if (c === "taire") { if (S.finLecture) S.finLecture({ ok: true }); return { ok: true }; }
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
    if (c === "telephone_fond") { const t = D.telephone.position; return S.sansFond ? { ok: false, erreur: "erreur" } : { ok: true, fond: QUARTIER, a: S.fondA || t.at }; }
    if (c === "sonner") { D.telephone.sonne = true; return { ok: true, etat: "sonne" }; }
    if (c === "silence") { D.telephone.sonne = false; return { ok: true }; }
    if (c === "attente") { D.telephone.attente = d.active; return { ok: true, attente: d.active }; }
    if (c === "couts") return { ok: true, ...D.couts, ...(d.mois ? { mois: d.mois, enCours: false } : {}) };
    if (c === "couts_tarifs") return { ok: true, tarifs: D.tarifs };
    if (c === "couts_alerte") { D.couts.alerte = d.eur; return { ok: true, alerte: d.eur }; }
    if (S.homelabAncien && /^homelab(_reseau|_dns)?$/.test(c)) return { ok: false, erreur: "coeur_ancien" };
    if (c === "homelab") return { ok: true, ...D.homelab };
    if (c === "homelab_reseau") return { ok: true, ...D.homelabReseau };
    if (c === "homelab_dns") { const l = D.homelabDns.requetes.filter((x) => (!d.bloquees || x.etat === "bloquee") && (!d.q || x.domaine.includes(d.q))); return { ok: true, ...D.homelabDns, requetes: l }; }
    if (c === "homelab_agir") return S.refuseHomelab ? { ok: false, erreur: "annule" } : { ok: true };
    if (c === "homelab_activer") return { ok: true, activees: 2 };
    if (c === "homelab_corriger") { const e = S.D.homelab.elements.find((x) => x.id === d.id); if (d.nom) e.nom = d.nom; if (d.type) e.type = d.type; if ("zone" in d) e.zone = d.zone; return { ok: true }; }
    if (c === "reglages") return { ok: true, ...D.reglages };
    if (c === "reglages_cles") return { ok: true, cles: D.cles };
    return { ok: false, erreur: "commande_inconnue" };
  };
  S.depuis = (n, ...lectures) => S.appels.slice(n).filter((d) => !lectures.includes(d.commande));
  return S;
}

const navigateur = await chromium.launch();
const QUARTIER = process.env.IGOR_QUARTIER ? JSON.parse(readFileSync(process.env.IGOR_QUARTIER, "utf8")) : quartier(650, true);
async function ouvrir(S, document, taille) {
  const contexte = await navigateur.newContext({ viewport: taille || { width: 1440, height: 900 }, deviceScaleFactor: +process.env.IGOR_ECHELLE || 1, locale: "fr-FR", timezoneId: "Europe/Paris" });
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
const capture = async (page, nom) => { await attendre(page, 100); await page.evaluate(() => document.querySelectorAll(".defile, .msgs, .note-corps, .g-titres, #colonne").forEach((n) => { n.style.animation = "none"; }));      // horloge figée : le fondu des bords n'y vit pas
  await page.screenshot({ path: join(SORTIE, "pages-" + nom + ".png") }); console.log("  (capture pages-" + nom + ".png)"); };
// Rien ne déborde : ni la page (pas d'ascenseur horizontal), ni un bloc hors de la fenêtre, ni le contenu d'une carte sur
// le côté. En hauteur, seul ce qui est dans une zone qui défile peut dépasser ; en largeur, rien (sauf ce qui défile de
// côté exprès : un segment, un bloc de code).
// L'arrivée d'une page est animée : on mesure la page posée, pas en chemin.
const deborde = (page) => page.evaluate(() => {
  document.getAnimations().forEach((x) => { try { x.finish(); } catch (e) { /* une animation sans fin */ } });
  const L = document.documentElement.clientWidth, H = document.documentElement.clientHeight, fautes = [], nom = (e) => e.tagName + "." + e.className;
  if (document.documentElement.scrollWidth > L + 1) fautes.push("page:" + document.documentElement.scrollWidth);
  document.querySelectorAll("#colonne *, #cadre *").forEach((e) => {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) return;
    let coupeX = false, coupeY = false;
    for (let p = e.parentElement; p && p.id !== "cadre"; p = p.parentElement) { const s = getComputedStyle(p); if (p.matches(".seg, pre") || s.overflowX === "hidden") coupeX = true; if (/auto|scroll|hidden/.test(s.overflowY)) coupeY = true; }
    if ((!coupeX && (r.right > L + 1 || r.left < -1)) || (!coupeY && r.bottom > H + 1)) fautes.push(nom(e) + ":" + Math.round(r.right) + "x" + Math.round(r.bottom));
    if (e.matches(".carte, .defile, .grille, .tete, .form, .pied, .msgs, #page") && e.scrollWidth > e.clientWidth + 1) fautes.push("large " + nom(e) + ":" + e.scrollWidth + ">" + e.clientWidth);
    if (e.matches(".tete, .pied, .saisie, .ct") && e.scrollHeight > e.clientHeight + 14) fautes.push("haut " + nom(e));
  });
  return fautes.slice(0, 5);
});
const hostile = (page) => page.evaluate(() => document.querySelectorAll("#page img, #page script, #page iframe, #page a, #page object, #page embed, #page [onerror], #page [onclick], #page form").length);
// Chaque page aux autres tailles de la fenêtre : moyenne, demi-écran, étroite (la grille de Hyprland).
async function autresTailles(S, document, nom, avant) {
  for (const [mot, taille, large] of [["1024", { width: 1024, height: 700 }, 74], ["demi", { width: 720, height: 900 }, 66], ["etroit", { width: 480, height: 800 }, 66]]) {
    const o = await ouvrir(S, document, taille);
    if (avant) await avant(o.page);
    await attendre(o.page);
    const fautes = await deborde(o.page);
    check(nom + " à " + taille.width + "×" + taille.height + " : rien ne déborde, la colonne est en icônes", fautes.length === 0 && await o.page.evaluate("document.getElementById('colonne').offsetWidth") === large, fautes);
    await capture(o.page, nom + "-" + mot);
    check(nom + " à " + taille.width + "×" + taille.height + " : aucune requête sortie, aucune erreur", o.dehors.length === 0 && o.erreurs.length === 0, { dehors: o.dehors, erreurs: o.erreurs });
    await o.contexte.close();
  }
}

// ===== 0. les conversations : joindre, dicter, lire =====
{
  console.log("Joindre, dicter, lire");
  const S = fauxService(), o = await ouvrir(S, "fils.html"), p = o.page;
  const piece = (n, nom, image) => ({ jeton: String(n).repeat(32), nom, taille: 1234567, image });
  S.joindre = { ok: true, joints: [piece(1, "Facture <b>décembre</b>.pdf", false), piece(2, "salon.jpg", true)] };
  await p.locator(".saisie [title='Joindre un fichier']").click(); await attendre(p);
  check("deux fichiers joints, leur nom en texte brut, leur poids", (await p.locator(".joint").allInnerTexts()).join("|").replace(/\s+/g, " ") === "Facture <b>décembre</b>.pdf 1,2 Mo|salon.jpg 1,2 Mo", await p.locator(".joint").allInnerTexts());
  await capture(p, "fils-joints");
  check("rien ne déborde avec des fichiers joints", (await deborde(p)).length === 0, await deborde(p));
  S.joindre = { ok: true, joints: [piece(3, "a", false), piece(4, "b", false), piece(5, "c", false)] };
  await p.locator(".saisie [title='Joindre un fichier']").click(); await attendre(p);
  check("quatre au plus : le cinquième est rendu au service", await p.locator(".joint").count() === 4 && S.appels.some((d) => d.commande === "fil_oter" && d.jeton === "5".repeat(32)));
  for (let k = 0; k < 2; k++) await p.locator(".joint [title='Retirer']").last().click();
  await p.locator(".saisie textarea").fill("Combien ?"); await p.keyboard.press("Enter"); await attendre(p, 800);
  const parti = S.appels.find((d) => d.commande === "fil_message");
  check("le message part avec les jetons des fichiers restants, sans nom ni contenu", parti && parti.texte === "Combien ?" && parti.joints.join() === ["1".repeat(32), "2".repeat(32)].join(), parti);
  check("les fichiers quittent la saisie", await p.locator(".joint").count() === 0);
  await p.locator(".saisie [title='Dicter']").click(); await attendre(p);
  check("la dictée le dit", await p.locator(".saisie textarea").getAttribute("placeholder") === "Écoute en cours");
  await capture(p, "fils-dictee");
  await p.locator(".saisie [title='Arrêter la dictée']").click(); await attendre(p);
  check("le texte dicté se pose dans le champ, sans partir", await p.locator(".saisie textarea").inputValue() === "ajoute du pain" && S.appels.filter((d) => d.commande === "fil_message").length === 1);
  // Un envoi qui échoue : ses fichiers et son texte reviennent.
  await p.locator(".saisie textarea").fill("");
  S.joindre = { ok: true, joints: [piece(6, "contrat.pdf", false)] }; S.refuse = "hors_ligne";
  await p.locator(".saisie [title='Joindre un fichier']").click(); await attendre(p);
  await p.locator(".saisie textarea").focus(); await p.keyboard.press("Enter"); await attendre(p, 800);
  check("envoi échoué : le fichier est de nouveau joint, et aucun texte inventé n'est posé dans le champ", await p.locator(".joint").count() === 1 && await p.locator(".saisie textarea").inputValue() === "");
  S.refuse = null;
  await p.locator(".lire").last().click(); await attendre(p);
  check("un message d'Igor se lit à voix haute", S.appels.at(-1).commande === "lire" && S.appels.at(-1).texte.startsWith("Bien reçu") && await p.locator(".lire.on").count() === 1, S.appels.at(-1));
  await p.locator(".lire.on").click(); await attendre(p);
  check("un second clic arrête la lecture", S.appels.at(-1).commande === "taire" && await p.locator(".lire.on").count() === 0);
  check("aucun refus, aucune requête sortie, aucune erreur", S.refuses.length === 0 && o.dehors.length === 0 && o.erreurs.length === 0, { r: S.refuses, d: o.dehors, e: o.erreurs });
  await o.contexte.close();
}

// ===== 1. le socle : la colonne, les raccourcis, les états communs =====
console.log("Le socle commun");
let S = fauxService();
let { page, dehors, erreurs, contexte } = await ouvrir(S, "fils.html");
const lignes = await page.locator("#colonne .pg").allInnerTexts();
check("la colonne montre les pages, dans l'ordre et avec les noms du croquis", lignes.join("|") === "Maison|Explorer|Téléphone|Conversations|Agenda|Notes|Rappels|Bourse|Actualités|Mémoire|Coûts|Homelab|Réglages", lignes);
check("ni groupe, ni chiffre, ni touche, ni champ dans la colonne au repos ; « Réglages » est en bas", await page.locator("#colonne .et, #colonne kbd").count() === 0 && !(await page.locator("#cherche-page").isVisible()) && await page.evaluate(() => { const l = [...document.querySelectorAll("#colonne .pg")].map((e) => e.getBoundingClientRect()); return l.at(-1).top - l.at(-2).bottom > 100; }));
check("la page ouverte est creusée, et elle seule", (await page.locator("#colonne .pg.on").allInnerTexts()).join() === "Conversations");
check("Maison est un bouton comme les autres", await page.locator("#colonne button.pg", { hasText: "Maison" }).count() === 1);
check("le titre de la fenêtre ne dit jamais ce que la page montre", await page.title() === "Igor");
await page.keyboard.press("Control+2"); await page.waitForURL("**/fils.html").catch(() => {}); await page.waitForFunction("window.__pret === true");
await page.keyboard.press("Control+3"); await page.waitForURL("**/agenda.html"); await page.waitForFunction("window.__pret === true");
check("Ctrl + 3 ouvre la troisième page de la colonne (Agenda)", page.url().endsWith("/agenda.html"));
await page.keyboard.press("Control+k"); await page.keyboard.type("mémo");
check("Ctrl + K montre la recherche ; Échap la range", await page.locator("#cherche-page").isVisible() && await page.locator("#colonne .pg").count() === 1);
await page.keyboard.press("Escape"); await attendre(page, 50);
check("la colonne revient entière", !(await page.locator("#cherche-page").isVisible()) && await page.locator("#colonne .pg").count() === 13);
await page.keyboard.press("Control+k"); await page.keyboard.type("rappel"); await page.keyboard.press("Enter"); await page.waitForURL("**/rappels.html"); await page.waitForFunction("window.__pret === true");
check("Ctrl + K, « rappel », Entrée : les Rappels", page.url().endsWith("/rappels.html"));
await page.keyboard.press("Alt+ArrowRight"); await page.waitForURL("**/bourse.html"); await page.waitForFunction("window.__pret === true");
check("Alt + → : la page suivante (Bourse)", page.url().endsWith("/bourse.html"));
check("aucune requête n'est sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
// Les états communs.
S.erreur = "hors_ligne"; await page.aller("memoire.html");
check("Igor hors ligne : un bandeau le dit, avec « Réessayer », et rien ne part tout seul d'autre qu'une relecture", (await page.locator("#bandeau").innerText()).includes("Igor est hors ligne") && (await page.locator("#bandeau .b").allInnerTexts()).join() === "Réessayer");
await capture(page, "etat-injoignable");
let n = S.appels.length; await page.clock.runFor(31000); await page.waitForTimeout(50);
check("la relecture automatique ne fait que lire", S.appels.length > n && S.appels.slice(n).every((d) => d.commande === "memoire"), S.appels.slice(n));
S.erreur = "pas_le_droit"; await page.aller("memoire.html");
check("ordinateur borné : « Accès non autorisé », et la page est vide", (await page.locator("#page").innerText()).replace(/\s+/g, " ").trim() === "Accès non autorisé Réessayer" && await page.locator("#page input, #page .carte").count() === 0);
await capture(page, "etat-pc-borne");
S.erreur = null; await page.aller("memoire.html");
await page.evaluate("window.__pont.session(true)");
check("écran verrouillé : la page se vide aussitôt", await page.locator("#page").evaluate((e) => e.childElementCount) === 0);
n = S.appels.length; await page.keyboard.press("F5"); await attendre(page);
check("et plus rien n'est demandé tant qu'elle est verrouillée", S.appels.length === n);
await contexte.close();

// ===== 2. Conversations =====
console.log("Conversations");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "fils.html"));
check("les conversations d'Igor, la première ouverte ; celles d'Igor Code ont leur onglet", await page.locator(".liste .li").count() === 3 && (await page.locator(".tete .seg button.on").innerText()) === "Igor" && (await page.locator(".detail .ct > b").innerText()) === "Week-end à la montagne");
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
await page.locator(".saisie textarea").fill("Bonjour Igor"); await page.keyboard.press("Enter"); await attendre(page);
check("Entrée envoie : une seule demande, le fil et le texte", JSON.stringify(S.depuis(n, "fils", "fil")) === JSON.stringify([{ page: "fils", commande: "fil_message", id: S.D.fils.find((f) => f.titre.startsWith("Week")).id, texte: "Bonjour Igor" }]), S.depuis(n, "fils", "fil"));
check("la réponse arrive au fil de l'eau, avec son étape", (await page.locator(".msg.igor").last().innerText()).includes("Bien reçu : Bonjour Igor") && (await page.locator(".msg.igor").last().locator(".etape").innerText()).includes("deux souvenirs lus"));
await page.locator(".saisie textarea").fill("ligne 1"); await page.keyboard.press("Shift+Enter"); await page.keyboard.type("ligne 2");
check("Maj + Entrée passe à la ligne sans envoyer", (await page.locator(".saisie textarea").inputValue()) === "ligne 1\nligne 2");
await page.locator(".saisie textarea").fill("");
// Supprimer : la confirmation est HORS de la page.
n = S.appels.length; S.hote.fil_supprimer = false;
await page.locator(".detail .act .b[title=Supprimer]").click(); await attendre(page);
check("supprimer sans l'accord donné dans la fenêtre du service : rien ne part, le fil reste", S.depuis(n, "fils", "fil").length === 0 && await page.locator(".liste .li").count() === 3 && (await page.locator("#mot").innerText()) === "Annulé");
check("la page n'a aucune boîte de confirmation à elle pour ce geste", await page.locator("dialog, .confirme, [role=dialog]").count() === 0);
let r = await page.evaluate((id) => new Promise((ok) => { const k = 99001; window.__pont.repondu.connect((m, t) => { if (m === k) ok(t); }); window.__pont.demander(k, JSON.stringify({ commande: "fil_supprimer", id, accord: true })); }), S.D.fils[0].id);
check("une page qui fournit elle-même « accord » est refusée", JSON.parse(r).erreur === "requete_invalide" && S.depuis(n, "fils", "fil").length === 0);
S.hote.fil_supprimer = true;
await page.locator(".detail .act .b[title=Supprimer]").click(); await attendre(page);
check("avec l'accord donné au service : le fil est supprimé", S.depuis(n, "fils", "fil").some((d) => d.commande === "fil_supprimer" && d.accord === true) && await page.locator(".liste .li").count() === 2);
// Igor Code.
await page.locator(".tete .seg button", { hasText: "Igor Code" }).click(); await attendre(page);
check("l'onglet « Igor Code » montre ses conversations et ouvre la première", (await page.locator(".liste .li b").allInnerTexts()).join() === "Corriger l'essai du minuteur" && (await page.locator(".detail .ct > b").innerText()) === "Corriger l'essai du minuteur");
check("une conversation d'Igor Code dit où elle s'exécute", (await page.locator(".detail .serveur").innerText()) === "Exécuté sur le serveur d'Igor Code" && await page.locator(".msg.igor .etape").count() === 3 && await page.locator(".msg.igor pre").count() === 1);
check("Igor Code n'offre ici que du texte : ni terminal, ni fichier, ni bouton d'exécution", await page.locator(".detail input[type=file], .detail .terminal, .detail canvas").count() === 0 && !/exécuter|terminal|lancer/i.test(await page.locator(".detail .act").innerText() + await page.locator(".saisie").innerText()));
await capture(page, "fils-igor-code");
n = S.appels.length;
await page.locator(".tete .b.or", { hasText: "Nouvelle" }).click(); await attendre(page);
check("« Nouvelle », dans l'onglet Igor Code, crée une conversation de mode code, rien d'autre", JSON.stringify(S.depuis(n, "fils", "fil")) === JSON.stringify([{ page: "fils", commande: "fil_nouveau", mode: "code" }]), S.depuis(n, "fils", "fil"));
await page.locator(".tete .seg button").first().click(); await attendre(page);
await page.locator(".liste .li", { hasText: "Titre hostile" }).click(); await attendre(page);
check("un fil hostile reste du texte : aucune balise n'est née de lui", await hostile(page) === 0 && (await page.locator(".detail .ct > b").innerText()).includes("<img") && (await page.locator(".msg.igor .riche").innerText()).includes("<script>"));
n = S.appels.length;
await page.keyboard.press("F2"); await page.locator(".detail .ct input").fill("Un titre propre"); await page.keyboard.press("Enter"); await attendre(page);
check("F2 renomme le fil", S.depuis(n, "fils", "fil").some((d) => d.commande === "fil_regler" && d.titre === "Un titre propre") && (await page.locator(".detail .ct > b").innerText()) === "Un titre propre");
await page.evaluate((id) => window.__pont.montrer("fils", id), S.D.fils.find((f) => f.titre.startsWith("Recette")).id); await attendre(page);
check("« montrer » (un second lancement avec --fil) ouvre ce fil", (await page.locator(".detail .ct > b").innerText()) === "Recette de soupe au potiron");
check("Conversations : aucune requête sortie, aucune erreur, aucune commande hors de la page", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 1, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
// Une réponse mise en page : tableau, graphes, question, composition.
S = fauxService();
const compose = S.D.fils.find((f) => f.titre.startsWith("Recette"));
const chart = (o) => "```chart\n" + JSON.stringify(o) + "\n```";
S.D.fils = [compose]; compose.titre = "La maison en chiffres";
S.D.messages[compose.id] = [
  { moi: true, texte: "Montre-moi l'électricité de la semaine", a: MAINTENANT, etapes: [] },
  { moi: false, a: MAINTENANT, etapes: [], texte: "Voici, avec **le détail** :\n\n| Jour | Consommation | Note |\n|---|--:|---|\n| Lundi | 12,4 kWh | *normal* |\n| Mardi | 1 204 kWh | <img src=x onerror=alert(1)> |\n\n" +
    chart({ type: "bar", title: "Consommation", unit: "kWh", labels: ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."], series: [{ name: "Cette semaine", data: [12, 14, 9, 11, 15, 21, 18] }, { name: "Avant", data: [10, 12, 13, 12, null, 17, 16] }] }) + "\n\n" +
    chart({ type: "chaise", labels: "non" }) + "\n\n```sondage\n" + JSON.stringify({ question: "On continue ?", choix: ["Par pièce", "Par heure"] }) + "\n```" },
  { moi: false, a: MAINTENANT, etapes: [], texte: "Le reste :", composition: { suite: [{ libelle: "Et hier ?", texte: "Montre-moi hier" }], blocs: [
    { t: "graphe", titre: "Température", genre: "area", unite: "°", reperes: ["0 h", "6 h", "12 h", "18 h", "24 h"], series: [{ nom: "Dehors", valeurs: [2, 1, 7, null, 3] }, { nom: "Dedans", valeurs: [19, 18.5, 20, 21, 20] }], boutons: [] },
    { t: "graphe", titre: "Par usage", genre: "pie", unite: "kWh", reperes: ["Chauffage", "Eau", "Cuisine"], series: [{ nom: "", valeurs: [60, 25, 15] }], boutons: [] },
    { t: "graphe", titre: "Production", genre: "stacked", unite: "kWh", reperes: ["Lun.", "Mar.", "Mer."], series: [{ nom: "Toit", valeurs: [3, 5, 2] }, { nom: "Réseau", valeurs: [9, 7, 11] }], boutons: [] },
    { t: "graphe", titre: "Une seule courbe", genre: "line", unite: "W", reperes: ["a", "b", "c"], series: [{ nom: "", valeurs: [1000, 2500, 1800] }], boutons: [] },
    { t: "lignes", titre: "Lampes", grand: "", sous: "", lignes: [{ nom: "Lampe <b>x</b>", detail: "Bureau", etat: "Allumé", actif: true, jeton: "abcdefghijklmnopqrstuv" }, { nom: "Autre", detail: "", etat: "Éteint", actif: false, jeton: "" }], boutons: [] },
    { t: "inconnu", boutons: [] },
    { t: "question", question: "Lesquelles ?", multiple: true, choix: [{ texte: "Salon", detail: "2 lampes" }, { texte: "Cuisine", detail: "" }], boutons: [] }] } },
];
({ page, dehors, erreurs, contexte } = await ouvrir(S, "fils.html"));
const m1 = page.locator(".msg.igor").nth(0), m2 = page.locator(".msg.igor").nth(1);
check("un tableau écrit par Igor devient un tableau, les nombres à droite, rien d'interprété", await m1.locator("thead th").count() === 3 && await m1.locator("tbody tr").count() === 2 && await m1.locator("tbody td.n").count() === 2 && await m1.locator("td em").count() === 1 && (await m1.locator("tbody").innerText()).includes("<img") && await hostile(page) === 0);
check("un graphe écrit par Igor est dessiné ; un graphe illisible reste du texte", await m1.locator("canvas").count() === 1 && await m1.locator("pre").count() === 1);
const teintes = (l) => l.evaluate((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, v = {}; for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 255) { const k = [d[i], d[i + 1], d[i + 2]].join(); v[k] = (v[k] || 0) + 1; } return v; });
let vues = await teintes(m1.locator("canvas"));
check("les deux séries ont leur couleur, et leur nom en légende", vues["201,133,0"] > 200 && vues["25,158,112"] > 200 && (await m1.locator(".legende").innerText()).replace(/\s+/g, " ").includes("Cette semaine"), Object.keys(vues).length);
check("les quatre autres formes se dessinent aussi", (await Promise.all([0, 1, 2, 3].map(async (i) => Object.entries(await teintes(m2.locator("canvas").nth(i))).reduce((a, [k, v]) => { const [r, g, b] = k.split(","); return a + (r > 180 && g > 115 && g < 140 && b < 25 ? v : 0); }, 0)))).every((x) => x > 40));
check("le camembert dit ses parts", (await m2.locator(".rond .legende").innerText()).replace(/\s+/g, " ").includes("Chauffage 60 kWh · 60 %"));
await m1.locator("canvas").scrollIntoViewIfNeeded();
const boite = await m1.locator("canvas").boundingBox();
await page.mouse.move(boite.x + boite.width - 20, boite.y + 60);
check("la souris sur le graphe donne les valeurs du jour", /Dim\. Cette semaine 18\s?kWh Avant 16\s?kWh/.test((await m1.locator(".legende").innerText()).replace(/\s+/g, " ")), await m1.locator(".legende").innerText());
await page.mouse.move(5, 5);
await m1.locator(".graphe .titre .b").click();
check("« Afficher les valeurs » montre les mêmes nombres en tableau", await m1.locator(".graphe tbody tr").count() === 7 && !await m1.locator(".graphe canvas").isVisible() && (await m1.locator(".graphe tbody tr").nth(4).innerText()).includes("–"));
await m1.locator(".graphe .titre .b").click();
await page.locator(".msgs").evaluate((e) => { e.scrollTop = 0; }); await capture(page, "fils-compose-1");
await page.locator(".msgs").evaluate((e) => { e.scrollTop = 620; }); await capture(page, "fils-compose-2");
await page.locator(".msgs").evaluate((e) => { e.scrollTop = e.scrollHeight; }); await capture(page, "fils-compose-3");
check("rien ne déborde avec une réponse mise en page", (await deborde(page)).length === 0, await deborde(page));
n = S.appels.length;
await m2.locator("button.li").click(); await attendre(page);
check("une ligne qui commande envoie son seul jeton", JSON.stringify(S.depuis(n, "fils", "fil")) === JSON.stringify([{ page: "fils", commande: "piece_agir", jeton: "abcdefghijklmnopqrstuv" }]) && await m2.locator("button.li").count() === 1, S.depuis(n, "fils", "fil"));
await m2.locator(".question .choix .b").nth(1).click(); await m2.locator(".question .choix .b").nth(0).click();
n = S.appels.length; await page.locator(".saisie textarea").fill("mon brouillon");
await m2.locator(".question > .b").click(); await attendre(page);
check("une question à plusieurs réponses les envoie ensemble, le brouillon reste", S.depuis(n, "fils", "fil")[0].texte === "Cuisine, Salon" && (await page.locator(".saisie textarea").inputValue()) === "mon brouillon", S.depuis(n, "fils", "fil"));
n = S.appels.length; await m1.locator(".question .choix .b").first().click(); await attendre(page);
check("une question simple répond au premier choix, une seule fois", S.depuis(n, "fils", "fil").length === 1 && S.depuis(n, "fils", "fil")[0].texte === "Par pièce" && await m1.locator(".question .choix .b:enabled").count() === 0);
check("Réponse composée : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0, { dehors, erreurs });
await contexte.close();
await autresTailles(fauxService(), "fils.html", "fils");

// ===== 3. Mémoire =====
console.log("Mémoire");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "memoire.html"));
const comptes = async () => (await page.locator(".categories .li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ")).join("|");
check("les catégories et leur compte, à gauche ; les souvenirs dans cet ordre, à droite", await comptes() === "Tout 6|Identité 1|Préférences 2|Habitudes 1|Appareils 0|Observations 1|Corrections 1|Oubliés 1" && await page.locator(".souvenir").count() === 6 && (await page.locator(".souvenir .g span").allInnerTexts()).join("|") === "Identité · site|Préférences · téléphone|Préférences · voix|Habitudes|Observations · ordinateur|Corrections · téléphone", [await comptes(), await page.locator(".souvenir .g span").allInnerTexts()]);
await page.locator(".categories .li", { hasText: "Préférences" }).click();
check("choisir une catégorie ne montre qu'elle", await page.locator(".souvenir").count() === 2 && (await page.locator(".categories .li.on").innerText()).startsWith("Préférences"));
await page.locator(".categories .li").first().click();
check("un souvenir hostile reste du texte", await hostile(page) === 0 && (await page.locator("#page").innerText()).includes("<img src=x"));
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "memoire");
n = S.appels.length;
await page.keyboard.press("Control+n"); await page.keyboard.type("Aime les promenades au bord de l'eau"); await page.keyboard.press("Enter"); await attendre(page);
check("Ctrl + N puis Entrée : un souvenir est ajouté, dans la catégorie choisie", JSON.stringify(S.depuis(n, "memoire")) === JSON.stringify([{ page: "memoire", commande: "memoire_ajouter", texte: "Aime les promenades au bord de l'eau", categorie: "preference" }]) && await page.locator(".souvenir").count() === 7, S.depuis(n, "memoire"));
await page.keyboard.press("Control+n"); await page.keyboard.type("Texte en cours");
await page.locator("#page .cherche input, .tete input").first().fill("thé"); await page.waitForTimeout(500);
check("une recherche ne perd pas le souvenir en cours d'écriture, ni ne prend le curseur", await page.locator(".saisir input").inputValue() === "Texte en cours" && await page.evaluate("!document.activeElement.closest('.saisir')"));
await page.locator("#page .cherche input, .tete input").first().fill(""); await page.waitForTimeout(500); await page.locator(".saisir input").focus(); await page.keyboard.press("Escape"); await page.waitForTimeout(100);
check("Échap referme la saisie", await page.locator(".saisir").count() === 0);
n = S.appels.length;
await page.locator(".souvenir", { hasText: "thé" }).locator(".b[title=Modifier]").click(); await page.locator(".saisir input").fill("Préfère le thé vert"); await page.keyboard.press("Enter"); await attendre(page);
check("corriger un souvenir", JSON.stringify(S.depuis(n, "memoire")) === JSON.stringify([{ page: "memoire", commande: "memoire_corriger", id: "f2", texte: "Préfère le thé vert" }]), S.depuis(n, "memoire"));
n = S.appels.length;
const oublier = page.locator(".souvenir", { hasText: "lumière douce" }).locator(".b[title=Supprimer]");
await oublier.click();
check("supprimer un souvenir se fait en deux temps : le premier appui n'envoie rien", S.depuis(n, "memoire").length === 0 && (await oublier.innerText()) === "Supprimer ?");
await oublier.click(); await attendre(page);
check("le second supprime ; « Oubliés » permet de le restaurer", S.depuis(n, "memoire").some((d) => d.commande === "memoire_oublier" && d.id === "f3") && (await comptes()).includes("Oubliés 2"));
await page.locator(".categories .li", { hasText: "Oubliés" }).click(); n = S.appels.length;
await page.locator(".souvenir.oubli", { hasText: "coriandre" }).locator(".b", { hasText: "Restaurer" }).click(); await attendre(page);
check("restaurer un souvenir", S.depuis(n, "memoire").some((d) => d.commande === "memoire_rendre" && d.id === "o1"));
await page.locator(".categories .li").first().click(); await page.locator(".tete .cherche input").fill("thé"); await attendre(page, 500);
check("la recherche part vers Igor après un court silence", S.appels.at(-1).commande === "memoire" && S.appels.at(-1).q === "thé" && await page.locator(".souvenir").count() === 1);
await page.locator(".tete .cherche input").fill(""); await attendre(page, 500);
// Tout effacer : le mot se tape dans la fenêtre du service.
n = S.appels.length; S.hote.memoire_effacer_confirmer = null;
await page.locator(".categories .b.danger").click(); await attendre(page);
check("« Tout effacer » sans le mot tapé dans la fenêtre du service : rien n'est effacé", !S.depuis(n).some((d) => d.commande === "memoire_effacer_confirmer") && S.D.faits.length > 0 && (await page.locator("#mot").innerText()) === "Annulé");
check("la page n'offre aucun champ où taper le mot", await page.locator("#page input").count() === 1 && !(await page.locator("#page").innerText()).includes("EFFACER"));
r = await page.evaluate(() => new Promise((ok) => { const k = 99002; window.__pont.repondu.connect((m, t) => { if (m === k) ok(t); }); window.__pont.demander(k, JSON.stringify({ commande: "memoire_effacer_confirmer", mot: "EFFACER" })); }));
check("une page qui fournit elle-même le mot est refusée", JSON.parse(r).erreur === "requete_invalide" && S.D.faits.length > 0);
S.hote.memoire_effacer_confirmer = "EFFACER";
await page.locator(".categories .b.danger").click(); await attendre(page);
check("avec le mot tapé dans la fenêtre du service : la mémoire est effacée", S.D.faits.length === 0 && await page.locator(".souvenir").count() === 0 && (await comptes()).startsWith("Tout 0|") && (await page.locator("#mot").innerText()) === "Mémoire effacée");
check("Mémoire : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 1, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
await autresTailles(fauxService(), "memoire.html", "memoire");

// ===== 4. Agenda =====
console.log("Agenda");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "agenda.html"));
check("le mois en cours : ses cinq semaines, aujourd'hui marqué et choisi", (await page.locator(".tete h1").innerText()) === "Décembre 2026" && await page.locator(".mois .jo").count() === 35 && (await page.locator(".mois .jo.auj.on > b").innerText()) === "27");
check("un jour chargé montre ce qui tient dans sa case, ou dit combien il en manque", await page.locator(".mois .jo.auj i").count() === 4 || (await page.locator(".mois .jo.auj i").count() === 3 && (await page.locator(".mois .jo.auj .plus").innerText()) === "2 autres"), await page.locator(".mois .jo.auj i").allInnerTexts());
check("la carte du jour porte son nom entier", (await page.locator(".cote .ct > b").innerText()) === "Dimanche 27 décembre");
check("le jour choisi liste ses événements, dans l'ordre", (await page.locator(".cote .evenement b").allInnerTexts()).join("|") === "Marché|Appeler le plombier|Courses|Cinéma", await page.locator(".cote .evenement b").allInnerTexts());
check("un titre hostile reste du texte", await hostile(page) === 0);
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "agenda");
n = S.appels.length;
await page.keyboard.press("Control+n"); await page.locator(".cote .form input[type=text]").first().fill("Rendez-vous inventé"); await page.keyboard.press("Enter"); await attendre(page);
check("Ctrl + N, un titre, Entrée : un événement d'une heure, à 9 h, le jour choisi", JSON.stringify(S.depuis(n, "agenda", "agenda_calendriers")) === JSON.stringify([{ page: "agenda", commande: "agenda_ajouter", titre: "Rendez-vous inventé", debut: "2026-12-27T09:00", lieu: "", notes: "", fin: "2026-12-27T10:00", journee: false, calendrier: "cal-perso" }]), S.depuis(n, "agenda", "agenda_calendriers"));
await page.locator(".mois .jo", { hasText: "Point d'équipe" }).last().click(); await page.locator(".cote .evenement").first().click();
check("un événement qui se répète demande la portée", await page.locator(".cote select").last().evaluate((s) => [...s.options].map((o) => o.value).join(",")) === "celle_ci,suivantes,serie");
await capture(page, "agenda-modifier");
n = S.appels.length;
await page.locator(".cote .form input[type=text]").first().fill("Point hebdomadaire"); await page.locator(".cote .pied .b.or").click(); await attendre(page);
let m = S.depuis(n, "agenda", "agenda_calendriers")[0];
check("modifier envoie l'identifiant, les champs et la portée", m && m.commande === "agenda_modifier" && m.id === "e4" && m.titre === "Point hebdomadaire" && m.portee === "celle_ci" && m.alerteMin === null, m);
check("une journée entière ne déborde pas sur le lendemain", await page.locator(".mois .jo", { hasText: "Noël" }).count() === 1);
await page.locator(".mois .jo", { hasText: "Noël" }).click(); await page.locator(".cote .evenement").first().click();
check("un calendrier en lecture seule : aucun bouton pour enregistrer ni supprimer", await page.locator(".cote .pied .b.or, .cote .pied .b.danger").count() === 0 && await page.locator(".cote .form input:not([disabled])").count() === 0);
await page.keyboard.press("Escape");
await page.locator(".mois .jo", { hasText: "Dentiste" }).click(); await page.locator(".cote .evenement").first().click(); n = S.appels.length;
const suppr = page.locator(".cote .pied .b.danger"); await suppr.click();
check("supprimer un événement se fait en deux temps", S.depuis(n, "agenda").length === 0);
await suppr.click(); await attendre(page);
check("le second appui supprime", JSON.stringify(S.depuis(n, "agenda")) === JSON.stringify([{ page: "agenda", commande: "agenda_supprimer", id: "e5" }]), S.depuis(n, "agenda"));
n = S.appels.length; await page.locator(".tete .b[title='Mois suivant']").click(); await attendre(page);
check("le mois suivant demande ses cinq semaines (moins de cent jours)", (await page.locator(".tete h1").innerText()) === "Janvier 2027" && S.appels.slice(n).some((d) => d.commande === "agenda" && d.de === "2026-12-28" && d.a === "2027-01-31"), S.appels.slice(n));
check("Agenda : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
await page.locator(".tete .b[title='Mois suivant']").click(); await page.locator(".tete .b[title='Mois suivant']").click(); for (let i = 0; i < 2; i++) await page.locator(".tete .b[title='Mois suivant']").click(); await attendre(page);
check("un mois à cheval sur six semaines les montre toutes, sans déborder", (await page.locator(".tete h1").innerText()) === "Mai 2027" && await page.locator(".mois .jo").count() === 42 && (await deborde(page)).length === 0, [await page.locator(".tete h1").innerText(), await page.locator(".mois .jo").count()]);
await contexte.close();
await autresTailles(fauxService(), "agenda.html", "agenda");

// ===== 5. Notes =====
console.log("Notes");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "notes.html"));
check("la liste des notes (sans la corbeille), l'épinglée ouverte", await page.locator(".liste .li").count() === 3 && (await page.locator(".detail .ct > b").evaluate((e) => e.firstChild.textContent)) === "Liste de courses");
check("une liste montre ses cases", await page.locator(".note-corps .case").count() === 4 && await page.locator(".note-corps .case.on").count() === 1);
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "notes");
n = S.appels.length;
await page.locator(".note-corps .case").nth(1).click(); await attendre(page);
m = S.depuis(n, "notes", "note")[0];
check("cocher une case réécrit sa ligne, avec la version lue", m && m.commande === "note_ecrire" && m.id === "n1" && m.base === 4 && m.corps.includes("- [x] Potiron") && m.corps.includes("- [ ] Thé vert") && await page.locator(".note-corps .case.on").count() === 2, m);
await page.locator(".detail .act .b[title=Modifier]").click();
await page.locator("textarea.note-corps").fill("# Liste de courses\n\n- [ ] Farine"); n = S.appels.length;
await capture(page, "notes-ecrire");
await page.locator(".liste .li", { hasText: "jardin" }).click();
check("quitter une note en cours d'écriture : refusé, rien n'est perdu", (await page.locator("textarea.note-corps").inputValue()).includes("Farine") && (await page.locator("#mot").innerText()).includes("Modification non enregistrée"));
S.fusion = "copie"; await page.keyboard.press("Control+s"); await attendre(page);
m = S.depuis(n, "notes", "note")[0];
check("Ctrl + S enregistre ; si la note a changé ailleurs, la page dit que votre version est dans une copie", m && m.commande === "note_ecrire" && m.base === 5 && (await page.locator("#mot").innerText()).includes("copie"), m);
S.fusion = "aucune";
await page.locator(".liste .li", { hasText: "jardin" }).click(); await attendre(page);
check("une note hostile reste du texte ; son lien ne s'ouvre pas", await hostile(page) === 0 && (await page.locator(".note-corps").innerText()).includes("<script>alert(8)</script>") && (await page.locator(".note-corps .lien").innerText()).includes("exemple.invalid"));
n = S.appels.length;
await page.locator(".etiquettes input").fill("idées"); await page.keyboard.press("Enter"); await attendre(page);
check("ajouter une étiquette", JSON.stringify(S.depuis(n, "notes", "note")) === JSON.stringify([{ page: "notes", commande: "note_regler", id: "n2", etiquettes: ["jardin", "printemps", "idées"] }]), S.depuis(n, "notes", "note"));
await page.locator(".liste .li", { hasText: "Très longue" }).click(); await attendre(page);
check("une note de plus de 12 Kio se lit, mais ne se modifie pas d'ici (et le dit)", await page.locator(".detail .act .b[title=Modifier]").count() === 0 && (await page.locator(".detail .longue").innerText()) === "Note trop longue : lecture seule");
n = S.appels.length;
const jeter = page.locator(".detail .act .b[title=Supprimer]"); await jeter.click(); await jeter.click(); await attendre(page);
check("supprimer (deux temps) met à la corbeille", S.depuis(n, "notes", "note").some((d) => d.commande === "note_jeter" && d.id === "n3"));
await page.locator(".tete .b", { hasText: "Corbeille" }).click(); await attendre(page);
await page.locator(".liste .li", { hasText: "Vieille note" }).click(); await attendre(page); n = S.appels.length;
await page.locator(".detail .act .b", { hasText: "Restaurer" }).click(); await attendre(page);
check("la corbeille permet de restaurer", S.depuis(n, "notes", "note").some((d) => d.commande === "note_restaurer" && d.id === "n4") && S.D.notes.find((x) => x.id === "n4").corbeille === false);
n = S.appels.length; await page.keyboard.press("Control+n"); await attendre(page);
check("Ctrl + N crée une note et l'ouvre en écriture", S.depuis(n, "notes", "note")[0].commande === "note_creer" && await page.locator("textarea.note-corps").count() === 1);
check("Notes : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
await autresTailles(fauxService(), "notes.html", "notes");

// ===== 6. Rappels =====
console.log("Rappels");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "rappels.html"));
check("la liste des rappels, les passés à la fin, avec leur état", await page.locator(".rappel").count() === 4 && (await page.locator(".rappel b").allInnerTexts()).at(-1) === "Arroser les plantes" && (await page.locator(".rappel .g > span").allInnerTexts())[0] === "Lundi, 7:04 · chaque semaine · Commun" && (await page.locator(".rappel .inter").evaluateAll((l) => l.map((e) => e.getAttribute("aria-checked")))).join() === "true,false,true", await page.locator(".rappel .g > span").allInnerTexts());
check("le premier rappel est ouvert à droite", (await page.locator(".cote .ct > b").innerText()) === "Sortir les poubelles" && (await page.locator(".cote .tous button.on").allInnerTexts()).join() === "Semaine" && (await page.locator(".cote .ou button.on").allInnerTexts()).join() === "Téléphone,Maison");
await page.locator(".rappel", { hasText: "garage" }).locator(".g").click();
check("rien ne déborde à 1440×900, un rappel ouvert", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "rappels");
check("une tâche d'Igor en échec le montre, sans le détail de l'erreur", (await page.locator(".rappel", { hasText: "Résumé du matin" }).innerText()).replace(/\s+/g, " ").includes("Tous les jours, 8:04 · Tâche · Échec"));
n = S.appels.length;
await page.keyboard.press("Control+n"); await page.locator(".cote textarea").fill("Acheter des timbres");
await page.locator(".cote input[aria-label=Date]").fill("31/02/2027"); await page.locator(".cote .b.or").click();
check("une date qui n'existe pas ne part pas", S.depuis(n, "rappels").length === 0 && (await page.locator("#mot").innerText()) === "Date ou heure incorrecte");
await page.locator(".cote input[aria-label=Date]").fill("29.12.26"); await page.locator(".cote input[aria-label=Heure]").fill("8h30"); await page.locator(".cote textarea").click();
check("la date et l'heure s'écrivent à la française, quelle que soit la langue du moteur", (await page.locator(".cote input[aria-label=Date]").inputValue()) === "29/12/2026" && (await page.locator(".cote input[aria-label=Heure]").inputValue()) === "08:30");
check("rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "rappels-nouveau");
await page.locator(".cote .pied .b.or").dblclick(); await attendre(page);
check("créer un rappel : le texte, l'instant (heure du portable), où le dire", JSON.stringify(S.depuis(n, "rappels")) === JSON.stringify([{ page: "rappels", commande: "rappel_creer", texte: "Acheter des timbres", quand: Date.parse("2026-12-29T08:30:00+01:00"), ou: ["telephone"] }]), S.depuis(n, "rappels"));
n = S.appels.length;
await page.locator(".rappel", { hasText: "garage" }).locator(".inter").click(); await attendre(page);
check("l'interrupteur d'un rappel le suspend", JSON.stringify(S.depuis(n, "rappels")) === JSON.stringify([{ page: "rappels", commande: "rappel_modifier", id: "r2", etat: "suspendu" }]), S.depuis(n, "rappels"));
await page.locator(".rappel", { hasText: "garage" }).locator(".g").click(); n = S.appels.length;
await page.locator(".cote .pied .b", { hasText: "Essayer" }).click(); await attendre(page);
check("« Essayer » dit où l'essai a été dit", S.depuis(n, "rappels")[0].commande === "rappel_essayer" && (await page.locator("#mot").innerText()) === "Essai envoyé : Téléphone, Maison");
await page.locator(".rappel", { hasText: "Résumé du matin" }).locator(".g").click();
check("une tâche d'Igor se lit ici et se modifie sur le site : pas de « Enregistrer »", await page.locator(".cote .pied .b", { hasText: "Enregistrer" }).count() === 0 && await page.locator(".cote .seg button:not([disabled])").count() === 0 && await page.locator(".cote textarea").isDisabled());
await page.keyboard.press("Escape");
await page.locator(".rappel", { hasText: "Arroser" }).locator(".g").click(); n = S.appels.length;
const sr = page.locator(".cote .b.danger"); await sr.click(); await sr.click(); await attendre(page);
check("supprimer un rappel (deux temps)", JSON.stringify(S.depuis(n, "rappels")) === JSON.stringify([{ page: "rappels", commande: "rappel_supprimer", id: "r4" }]) && await page.locator(".rappel").count() === 4, S.depuis(n, "rappels"));
n = S.appels.length;
await page.locator(".rappel", { hasText: "garage" }).locator(".g").click(); await page.locator(".cote .tous button", { hasText: "Mois" }).click(); await page.locator(".cote .ou button", { hasText: "Voiture" }).click(); await page.locator(".cote .b.or").click(); await attendre(page);
m = S.depuis(n, "rappels")[0];
check("modifier : la répétition et les appareils choisis partent", m && m.commande === "rappel_modifier" && m.id === "r2" && m.repete.tous === "mois" && m.ou.join() === "telephone,autoradio", m);
check("Rappels : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
await contexte.close();
await autresTailles(fauxService(), "rappels.html", "rappels");

// ===== 7. les pages de lecture =====
console.log("Bourse, Actualités, Téléphone, Coûts, Réglages");
S = fauxService(); ({ page, dehors, erreurs, contexte } = await ouvrir(S, "bourse.html"));
await attendre(page);
check("Bourse : les valeurs suivies, une courbe, le portefeuille en lecture", await page.locator(".valeur").count() === 3 && await page.locator("svg.courbe path").count() === 1 && await page.locator(".avoir").count() === 3 && (await page.locator(".trace .gros").innerText()).replace(/\s/g, " ") === "42,50 €+1,24 %");
check("Bourse : les titres de presse sont du texte, sans lien", await hostile(page) === 0 && (await page.locator(".titre-presse b").allInnerTexts()).includes("<b>Titre hostile</b>"));
check("Bourse : aucune commande n'écrit le portefeuille, aucun ordre", !TABLE.find((p) => p.nom === "bourse").commandes.some((c) => /portefeuille_|ordre|achet|vend/.test(c)) && !/acheter|vendre/i.test(await page.locator("#page").innerText()));
check("Bourse : rien ne déborde à 1440×900", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "bourse");
n = S.appels.length; await page.locator(".tete .b.or").click(); await attendre(page, 50); await page.locator(".valeurs input").fill("Inventée"); await page.keyboard.press("Enter"); await attendre(page); await page.locator(".trouvee", { hasText: "Inventée Transports" }).click(); await attendre(page);
check("Bourse : chercher puis suivre une valeur", S.appels.slice(n).some((d) => d.commande === "bourse_suivre" && d.valeurs.length === 4 && d.valeurs[3] === "Inventée Transports") && await page.locator(".valeur").count() === 4);
n = S.appels.length; await page.locator(".periodes button", { hasText: "1 an" }).click(); await attendre(page);
check("Bourse : une autre période redemande la courbe", S.appels.slice(n).some((d) => d.commande === "bourse_serie" && d.periode === "an" && d.nom === "Inventée Transports"));
n = S.appels.length; const retirer = page.locator(".trace .b[title='Ne plus suivre']"); await retirer.click(); await retirer.click(); await attendre(page);
check("Bourse : ne plus suivre (deux temps)", S.appels.slice(n).some((d) => d.commande === "bourse_suivre" && d.valeurs.length === 3) && await page.locator(".valeur").count() === 3);
check("Bourse : aucune requête sortie, aucune erreur", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
await page.aller("actualites.html");
check("Actualités : les thèmes et leurs titres, en texte, sans aucun lien", await page.locator(".themes button").count() === 2 && await page.locator(".article").count() === 3 && await hostile(page) === 0 && (await page.locator("#page").innerText()).includes("<img src=x"));
await page.locator(".themes button", { hasText: "Sciences" }).click();
check("Actualités : un autre thème montre ses titres", await page.locator(".article").count() === 1);
await page.locator(".themes button").first().click();
check("Actualités : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "actualites");
S.sansFond = true; await page.aller("telephone.html"); await attendre(page);
check("Téléphone : son état et sa position en chiffres, sans fond de carte quand il manque", (await page.locator(".lieu").innerText()).includes("12.34567, -23.45678") && (await page.locator(".etat-tel").innerText()).replace(/\s+/g, " ") === "Joignable Batterie 64 % Sonnerie Vibreur Vu il y a 2 min Précision 18 m" && await page.locator("#page canvas, #page img, #page .lieu svg").count() === 0);
const teintesDe = (p, ou) => p.evaluate((s) => { const c = document.querySelector(s); if (!c) return 0; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, v = new Set(); for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250) v.add(d[i] + "," + d[i + 1] + "," + d[i + 2]); return v.size; }, ou);
S.sansFond = false; S.fondA = 1; await page.aller("telephone.html"); await attendre(page);
check("Téléphone : le quartier d'une autre position n'est jamais montré sous celle-ci", await page.locator(".quartier:not(.nu)").count() === 0);
S.fondA = 0; n = S.appels.length; await page.aller("telephone.html"); await attendre(page);
check("Téléphone : le quartier est peint sous la position, demandé sans aucune coordonnée", await page.locator(".quartier canvas").count() === 1 && await teintesDe(page, ".quartier canvas") > 5 && JSON.stringify(S.appels.slice(n).filter((d) => d.commande === "telephone_fond")) === JSON.stringify([{ page: "telephone", commande: "telephone_fond" }]) && (await page.locator(".coordonnees").innerText()) === "12.34567, -23.45678");
await capture(page, "telephone-quartier");
n = S.appels.length; await page.locator(".pile .b", { hasText: "Faire sonner" }).click(); await attendre(page);
check("Téléphone : « Faire sonner »", S.appels.slice(n)[0].commande === "sonner" && (await page.locator("#mot").innerText()) === "Sonnerie en cours");
n = S.appels.length; await page.locator(".pile .b", { hasText: "Arrêter la sonnerie" }).click(); await attendre(page);
check("Téléphone : pendant la sonnerie, le bouton l'arrête", S.appels.slice(n)[0].commande === "silence" && await page.locator(".pile .b", { hasText: "Faire sonner" }).count() === 1);
n = S.appels.length; await page.locator(".pile .inter").click(); await attendre(page);
check("Téléphone : « Sonner à son retour »", JSON.stringify(S.appels.slice(n)[0]) === JSON.stringify({ page: "telephone", commande: "attente", active: true }) && await page.locator(".pile .inter").getAttribute("aria-checked") === "true");
await page.locator(".pile .inter").click(); await attendre(page);
n = S.appels.length; await page.locator(".pile .b", { hasText: "Actualiser la position" }).click(); await attendre(page);
check("Téléphone : une position fraîche, demandée par un geste", JSON.stringify(S.appels.slice(n)[0]) === JSON.stringify({ page: "telephone", commande: "telephone", position: true }) && (await page.locator(".lieu").innerText()).includes("12.34601"));
check("Téléphone : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "telephone");
await page.aller("couts.html"); await attendre(page);
check("Coûts : le total du mois, par appareil, par modèle, les tarifs en lecture", (await page.locator(".tete h1").innerText()) === "Décembre 2026" && (await page.locator(".gros2").allInnerTexts()).join("|").replace(/\s/g, " ") === "8,42 €|9,67 €|15 €" && await page.locator(".appareils .barre, .modeles .barre").count() === 7 && await page.locator(".tarif").count() === 2 && (await page.locator(".historique .barre > span").allInnerTexts()).join() === "Septembre,Octobre,Novembre,Décembre");
check("Coûts : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "couts");
n = S.appels.length; await page.locator(".alerte .b[title='Modifier l\\'alerte']").click(); await page.locator(".alerte input").fill("20"); await page.keyboard.press("Enter"); await attendre(page);
check("Coûts : le seuil d'alerte, seul réglage modifiable", S.appels.slice(n).some((d) => d.commande === "couts_alerte" && d.eur === 20) && !TABLE.find((p) => p.nom === "couts").commandes.some((c) => /tarif.+(ecrire|regler|modifier)/.test(c)));
S.homelabAncien = true; await page.aller("homelab.html"); await attendre(page);
check("Homelab : un cœur d'Igor d'avant la page le dit, sans « introuvable »", (await page.locator(".g-homelab").innerText()).includes("Le cœur d'Igor est à mettre à jour") && (await page.locator(".g-homelab .li").count()) === 0);
S.homelabAncien = false;
await page.aller("homelab.html"); await attendre(page);
check("Homelab : les machines par genre, leur charge, ce qui est à voir", (await page.locator(".g-homelab .li.sel").count()) === S.D.homelab.elements.length && (await page.locator(".avoir .li").count()) === 2 && (await page.locator(".fiche .ct b").innerText()) === "vm-essai-un");
check("Homelab : rien ne déborde (Machines)", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "homelab-machines");
n = S.appels.length; await page.locator(".gestes .b", { hasText: "Redémarrer" }).click(); await attendre(page);
check("Homelab : une commande part par sa référence, sans question dans la page", JSON.stringify(S.appels.slice(n)[0]) === JSON.stringify({ page: "homelab", commande: "homelab_agir", ref: "c_000000000003" }) && await page.locator("#question, .question").count() === 0);
S.refuseHomelab = true; await page.locator(".gestes .b", { hasText: "Éteindre" }).click(); await attendre(page);
check("Homelab : refusée dans la fenêtre du service, la page le dit et n'insiste pas", (await page.locator("#mot").innerText()) === "Annulé" && S.appels.filter((d) => d.ref === "c_000000000002").length === 1); S.refuseHomelab = false;
await page.locator(".g-homelab .li.sel", { hasText: "conteneur-essai" }).click(); await attendre(page);
n = S.appels.length; await page.locator(".fiche .inter").click(); await attendre(page);
check("Homelab : un interrupteur envoie son sens", JSON.stringify(S.appels.slice(n).filter((d) => d.commande === "homelab_agir")) === JSON.stringify([{ page: "homelab", commande: "homelab_agir", ref: "c_000000000004", sens: "off" }]));
await page.locator(".fiche .b[title='Modifier']").click(); await page.locator(".fiche input").fill("Photos");
await page.clock.runFor(25000); await attendre(page);
check("Homelab : une relecture n'efface pas une saisie", (await page.locator(".fiche input").inputValue()) === "Photos");
await capture(page, "homelab-modifier");
n = S.appels.length; await page.locator(".fiche .b", { hasText: "Enregistrer" }).click(); await attendre(page);
check("Homelab : corriger n'envoie que ce qui change", JSON.stringify(S.appels.slice(n)[0]) === JSON.stringify({ page: "homelab", commande: "homelab_corriger", nom: "Photos", id: "h_0000000004" }) && (await page.locator(".fiche .ct b").innerText()) === "Photos");
await page.locator(".tete .seg button", { hasText: "Réseau" }).click(); await attendre(page);
check("Homelab : le réseau, ses VLAN, ses échanges et le tunnel", (await page.locator(".g-homelab").innerText()).includes("Relancer le tunnel") && (await page.locator(".avec-outils .li").count()) === S.D.homelabReseau.echanges.length);
check("Homelab : rien ne déborde (Réseau)", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "homelab-reseau");
await page.locator(".avec-outils .seg button", { hasText: "Règles" }).click(); await attendre(page);
check("Homelab : les réglages du pare-feu ont un interrupteur, les règles d'automatisation se lisent", (await page.locator(".avec-outils .inter").count()) === S.D.homelab.parefeu.length);
await capture(page, "homelab-regles");
await page.locator(".tete .seg button", { hasText: "DNS" }).click(); await attendre(page);
check("Homelab : le DNS, la part bloquée et les requêtes", (await page.locator(".gros2").innerText()).replace(/\s/g, " ") === "25 %" && (await page.locator(".avec-outils .li").count()) === S.D.homelabDns.requetes.length);
check("Homelab : rien ne déborde (DNS)", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "homelab-dns");
n = S.appels.length; await page.locator(".avec-outils .seg button", { hasText: "Bloquées" }).click(); await attendre(page);
check("Homelab : « Bloquées » se demande au service", S.appels.slice(n).some((d) => d.commande === "homelab_dns" && d.bloquees === true));
await page.aller("reglages.html"); await attendre(page);
check("Réglages : en lecture, aucun champ de saisie dans la page", await page.locator("#page input, #page textarea, #page select, #page [contenteditable]").count() === 0 && await page.locator(".reglage").count() === 2);
await page.locator(".familles .li", { hasText: "Clés" }).click();
check("Réglages : d'une clé, seulement « Présente » ou « Absente »", (await page.locator(".cle .d").allInnerTexts()).join("|") === "Présente|Absente|Présente|Absente" && await page.locator(".reglage").count() === 0);
check("Réglages : aucune commande n'écrit", TABLE.find((p) => p.nom === "reglages").commandes.join(",") === "reglages,reglages_cles");
check("Réglages : rien ne déborde", (await deborde(page)).length === 0, await deborde(page));
await capture(page, "reglages");
check("pages de lecture : aucune requête sortie, aucune erreur, aucune commande hors de la page", dehors.length === 0 && erreurs.length === 0 && S.refuses.length === 0, { dehors, erreurs, refuses: S.refuses });
// Une page ne peut pas se servir des commandes d'une autre : le tri est fait par document.
r = await page.evaluate(() => new Promise((ok) => { const k = 99003; window.__pont.repondu.connect((m2, t) => { if (m2 === k) ok(t); }); window.__pont.demander(k, JSON.stringify({ commande: "memoire" })); }));
check("depuis Réglages, une commande de Mémoire est refusée", JSON.parse(r).ok === false && S.refuses.length === 1);
await contexte.close();
for (const nom of ["bourse", "actualites", "telephone", "couts", "homelab", "reglages"]) await autresTailles(fauxService(), nom + ".html", nom);

await navigateur.close();
console.log(rate ? "\n" + rate + " essai(s) RATÉ(S) sur " + (rate + passe) + "." : "\nTout passe : " + passe + " essais.");
process.exit(rate ? 1 : 0);
