// Le banc de la page embarquée de la fenêtre « Maison » (page.mjs et salon.mjs), dans Chromium (Playwright), avec un FAUX pont et une maison
// inventée (maison-fictive.mjs). Le vrai pont (QWebChannel de l'hôte) est remplacé par un faux qui a la même forme :
// `pont.demander(n, json)`, signaux `repondu`, `session`, `montrer`. La page est servie avec la politique de l'hôte ;
// toute requête vers autre chose que ses propres fichiers est comptée (il ne doit y en avoir aucune).
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PLAN, vue, APPAREILS, salon, repondreSalon } from "./maison-fictive.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { console.error("Playwright est absent : npm install -g playwright && npx playwright install chromium ; puis NODE_PATH=$(npm root -g)"); process.exit(2); }

const ici = dirname(fileURLToPath(import.meta.url)), PAGE = join(ici, "..", "page"), SORTIE = join(ici, "..", "banc", "captures");
// Barlow et Rubik du dépôt, ajoutées pour les captures seulement : sur le portable, ce sont celles du système.
const POLICES = join(ici, "..", "..", "..", "nives", "rootfs", "opt", "nives", "frontend", "fonts");
mkdirSync(SORTIE, { recursive: true });
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };
const POLITIQUE = /POLITIQUE = \(b"([^"]+)"\s+b"([^"]+)"\)/.exec(readFileSync(join(ici, "..", "igor_fenetre", "hote.py"), "utf8"));
const CSP = (POLITIQUE[1] + POLITIQUE[2]).replaceAll("igor://maison", "'self'");
const FAUX_PONT = `window.qt = { webChannelTransport: {} };
window.QWebChannel = function (t, pret) {
  function signal() { var l = []; var s = function () { var a = arguments; l.forEach(function (f) { f.apply(null, a); }); }; s.connect = function (f) { l.push(f); }; return s; }
  var pont = { repondu: signal(), session: signal(), montrer: signal(), demander: function (n, texte) { window.__service(texte).then(function (r) { pont.repondu(n, r); }); }, pret: function () { window.__pret = true; } };
  window.__pont = pont; setTimeout(function () { pret({ objects: { pont: pont } }); }, 0);
};`;

let rate = 0, passe = 0;
export function check(quoi, ok, detail) { if (ok) passe++; else rate++; console.log((ok ? "  ok   " : "  RATÉ ") + quoi + (ok || detail === undefined ? "" : "  →  " + JSON.stringify(detail))); }

// ----- le faux service : l'état de la maison inventée, et le journal de ce que la page a demandé -----
export function fauxService() {
  const S = { vue: vue(), plan: JSON.parse(JSON.stringify(PLAN)), rev: "rev-1", modifiable: false, fraiche: true, erreur: null, appels: [], jetons: 0, essais: 3, conflit: false, sansPlan: false, salon: salon() };
  const tuile = (id) => S.vue.pieces.flatMap((p) => p.tuiles).find((x) => x.id === id);
  S.repondre = (texte) => {
    const d = JSON.parse(texte);
    S.appels.push(d);
    if (S.erreur) return { ok: false, erreur: S.erreur };
    if (d.commande === "maison_vue") return { ok: true, vue: S.vue, a: Date.parse("2026-12-27T21:04:00"), fraiche: S.fraiche, ...(S.fraiche ? {} : { hors_tunnel: true }) };
    if (d.commande === "maison_plan") return { ok: true, plan: S.sansPlan ? null : S.plan, rev: S.sansPlan ? null : S.rev, modifiable: S.modifiable && S.fraiche, fraiche: S.fraiche };
    if (d.commande === "ouvrir_page") return { ok: true };
    if (!S.fraiche) return { ok: false, erreur: "hors_ligne" };
    if (d.commande === "maison_appareils") return { ok: true, appareils: APPAREILS };
    if (d.commande === "maison_action") {
      if (S.refus) return { ok: false, erreur: S.refus };
      const t = tuile(d.id);
      if (d.action === "basculer") { t.actif = !t.actif; t.texte = t.actif ? (t.type === "lampe" ? "70 %" : "ouvert") : (t.type === "lampe" ? "éteinte" : "fermé"); t.valeur = t.actif ? 70 : (t.type === "volet" ? 0 : null); }
      else if (d.quoi === "niveau") { t.valeur = d.valeur; t.actif = d.valeur > 0; t.texte = d.valeur + " %"; }
      else if (d.quoi === "blanc") t.blanc.k = d.valeur;
      else if (d.quoi === "couleur") t.couleur = [[255, 60, 50], [255, 140, 30], [255, 210, 60], [70, 210, 110], [50, 200, 210], [70, 120, 255], [170, 90, 255]][d.valeur];
      return { ok: true, tuile: t };
    }
    if (d.commande === "maison_eteindre") { let n = 0; S.vue.pieces.forEach((p) => p.tuiles.forEach((t) => { if (t.type === "lampe" && t.actif) { t.actif = false; t.texte = "éteinte"; n++; } })); return { ok: true, eteintes: n }; }
    if (d.commande === "maison_ambiance") {
      if (d.id.startsWith("script.") && d.confirme !== "jeton-" + S.jetons) return { ok: false, erreur: "a_confirmer", question: "Lancer « Cinéma » ?", confirme: "jeton-" + ++S.jetons };
      return { ok: true };
    }
    const du = repondreSalon(S, d, IMAGES);
    if (du) return du;
    if (d.commande === "maison_serrure") { const s = S.vue.securite.serrures.find((x) => x.id === d.id); if (d.action === "deverrouiller" && S.refuseSerrure) return { ok: false, erreur: "annule" }; s.etat = d.action === "verrouiller" ? "verrouillee" : "ouverte"; return { ok: true }; }
    if (d.commande === "maison_alarme") {
      const a = S.vue.securite.alarme;
      if (d.action === "armer") {
        a.etat = "armee"; a.mode = d.mode; return { ok: true, alarme: a };
      }
      if (S.essais <= 0) return { ok: false, erreur: "bloque" };
      if (d.code !== "4821") { S.essais--; return { ok: false, erreur: "code_faux", reste: S.essais }; }
      a.etat = "desarmee"; a.mode = null; return { ok: true };
    }
    if (d.commande === "maison_placer") {
      if (S.conflit || d.rev !== S.rev) return { ok: false, erreur: "conflit" };
      Object.entries(d.emplacements || {}).forEach(([id, p]) => { if (p) S.plan.emplacements[id] = p; else delete S.plan.emplacements[id]; });
      (d.meubles || []).forEach((m) => { S.plan.meubles[m.m].boites[m.b].splice(0, 4, ...m.boite); });
      S.rev = "rev-" + (+S.rev.split("-")[1] + 1);
      return { ok: true, rev: S.rev };
    }
    return { ok: false, erreur: "requete_invalide" };
  };
  S.depuis = (n) => S.appels.slice(n).filter((d) => d.commande !== "maison_vue" && d.commande !== "maison_plan");
  return S;
}

const IMAGES = {};
export const navigateur = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
// Deux images inventées (une rue, un damier), dessinées ici : aucune n'est dans le dépôt.
{ const p = await navigateur.newPage(); Object.assign(IMAGES, await p.evaluate(`(() => {
  const c = document.createElement("canvas"), x = c.getContext("2d"); c.width = 1280; c.height = 720;
  let g = x.createLinearGradient(0, 0, 0, 720); g.addColorStop(0, "#5c6b78"); g.addColorStop(.6, "#8d8a80"); g.addColorStop(1, "#4d4a45"); x.fillStyle = g; x.fillRect(0, 0, 1280, 720);
  x.fillStyle = "#3a3d3a"; x.fillRect(120, 180, 420, 340); x.fillStyle = "#6e5a45"; x.fillRect(280, 300, 110, 220); x.fillStyle = "#44503f"; x.fillRect(760, 330, 420, 190);
  const camera = c.toDataURL("image/jpeg", .8).split(",")[1], pochettes = [];
  c.width = c.height = 320;
  for (let i = 0; i < 6; i++) { g = x.createLinearGradient(0, 0, 320, 320); g.addColorStop(0, "hsl(" + i * 55 + ",45%,55%)"); g.addColorStop(1, "hsl(" + (i * 55 + 60) + ",50%,25%)"); x.fillStyle = g; x.fillRect(0, 0, 320, 320); x.fillStyle = "rgba(255,255,255,.25)"; x.beginPath(); x.arc(90 + i * 25, 170, 70, 0, 7); x.fill(); pochettes.push(c.toDataURL("image/jpeg", .8).split(",")[1]); }
  return { camera, pochettes }; })()`)); await p.close(); }
export async function ouvrir(S, taille) {
  const contexte = await navigateur.newContext({ viewport: taille || { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await contexte.newPage(), dehors = [], erreurs = [];
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== "http://maison.essai") { dehors.push(u.href); return route.abort(); }
    const nom = u.pathname.slice(1) || "index.html";
    if (nom.startsWith("__polices/") && /^__polices\/[a-z0-9-]+\.woff2$/.test(nom)) return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(join(POLICES, nom.slice(10))) });
    if (nom === "qwebchannel.js") return route.fulfill({ status: 200, contentType: TYPES.js, body: FAUX_PONT, headers: { "Content-Security-Policy": CSP } });
    if (!/^[a-z]+\.(html|js|css)$/.test(nom)) { dehors.push(u.href); return route.abort(); }
    let corps; try { corps = readFileSync(join(PAGE, nom)); } catch (e) { dehors.push(u.href); return route.abort(); }
    route.fulfill({ status: 200, contentType: TYPES[nom.split(".").pop()], body: corps, headers: { "Content-Security-Policy": CSP } });
  });
  page.on("pageerror", (e) => erreurs.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") erreurs.push(m.text()); });
  await page.exposeFunction("__service", async (texte) => {
    const c = JSON.parse(texte).commande;
    if (S.occupes > 0) { S.occupes--; return '{"ok":false,"erreur":"occupe"}'; }
    const r = JSON.stringify(S.pannes?.[c] ? { ok: false, erreur: S.pannes[c] } : S.repondre(texte));
    if (S.lent?.[c]) await new Promise((ok) => setTimeout(ok, S.lent[c]));
    return r;
  });
  await page.goto("http://maison.essai/index.html");
  await page.waitForFunction("window.__pret === true");
    await page.evaluate(async (liste) => { for (const [famille, fichier, poids] of liste) { const f = new FontFace(famille, "url(/__polices/" + fichier + ")", { weight: poids }); document.fonts.add(await f.load()); } },
      [["Barlow", "barlow-latin-300-normal.woff2", "300"], ["Barlow", "barlow-latin-400-normal.woff2", "400"], ["Barlow", "barlow-latin-500-normal.woff2", "500"], ["Rubik", "rubik-latin-400-normal.woff2", "400"], ["Rubik", "rubik-latin-500-normal.woff2", "500"]]).catch(() => {});
  return { page, dehors, erreurs, contexte };
}
export const calme = async (page) => { await page.waitForTimeout(250); await page.evaluate("new Promise((ok) => { let a = -1, n = 0; const m = document.querySelector('#maq canvas'); if (!m) return ok(); const t = setInterval(() => { const b = m.toDataURL().length; n = a === b ? n + 1 : 0; a = b; if (n >= 3) { clearInterval(t); ok(); } }, 250); setTimeout(() => { clearInterval(t); ok(); }, 9000); })"); };
export const capture = async (page, nom) => { await calme(page); await page.screenshot({ path: join(SORTIE, nom) }); console.log("  (capture " + nom + ")"); };
export const pastille = (page, nom) => page.locator('#pastilles .pa[aria-label^="' + nom + '"]');
export const relire = (page) => page.evaluate("document.dispatchEvent(new Event('visibilitychange'))").then(() => page.waitForTimeout(300));

// Rien ne déborde : ni la page en largeur, ni un bloc hors de la fenêtre (sauf dans ce qui défile).
export const deborde = (page) => page.evaluate(() => {
  const L = document.documentElement.clientWidth, H = document.documentElement.clientHeight, fautes = [];
  if (document.documentElement.scrollWidth > L + 1) fautes.push("page:" + document.documentElement.scrollWidth);
  document.querySelectorAll("body *").forEach((e) => {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest("#pastilles")) return;
    let q = e.parentElement, coupe = false;
    while (q && q !== document.body) { const s = getComputedStyle(q); if (/auto|scroll|hidden/.test(s.overflowX + s.overflowY)) { coupe = true; break; } q = q.parentElement; }
    if (!coupe && (r.right > L + 1 || r.bottom > H + 1 || r.left < -1)) fautes.push(e.tagName + "#" + e.id + "." + e.className + ":" + Math.round(r.right) + "x" + Math.round(r.bottom));
  });
  // Un nom de bouton ou de tuile coupé se verrait aussi : on compare la largeur du texte à celle de sa boîte.
  document.querySelectorAll("h1, .ge b, .seg button, .pi b").forEach((e) => { if (e.offsetWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== "ellipsis") fautes.push("coupé:" + e.textContent); });
  return fautes.slice(0, 5);
});
export const onglet = (page, nom) => page.locator("#onglets").getByRole("button", { name: nom, exact: true }).click().then(() => page.waitForTimeout(150));
export const piece = (page, nom) => page.locator("#pieces .pi", { hasText: nom }).click().then(() => page.waitForTimeout(150));
export const tuile = (page, nom) => page.locator("#cote .tu", { hasText: nom });
export async function finir() {
  await navigateur.close();
  console.log(rate ? "\n" + rate + " essai(s) RATÉ(S) sur " + (rate + passe) + "." : "\nTout passe : " + passe + " essais.");
  process.exit(rate ? 1 : 0);
}
