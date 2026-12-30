// Essai du réseau en blocs (toile-reseau-blocs.js), le module partagé du mur et de la page Homelab du PC : les fonctions
// pures (disposition, bloc choisi, débits, fiche), puis le rendu dans Chromium, seul avec le moteur (toile-maquette.js),
// comme dans la page fermée du PC (mêmes interdits : ni style écrit, ni réseau). Données inventées ; WebGL logiciel.
//   node cards/test/toile-reseau-blocs.mjs     (captures blocs-*.png dans cards/test/sortie/, ou dans $CAPTURES)
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { playwright, check, bilan, SORTIE } from "./toile-banc.mjs";

const ici = path.dirname(fileURLToPath(import.meta.url)), DOSSIER = process.env.CAPTURES || SORTIE;
const lire = (f) => readFileSync(path.join(ici, "../src/wall/toile", f), "utf8");
const MOTEUR = lire("toile-maquette.js"), MODULE = lire("toile-reseau-blocs.js");
const PURES = "reseauBlocsVues, reseauBlocsServeurs, reseauBlocsDisposer, reseauBlocsEclaire, reseauBlocsAppareils, reseauBlocsFiche, reseauBlocsDit, reseauBlocsTrait";
const F = vm.runInNewContext("(function () {" + MODULE + "\nreturn { " + PURES + " }; })()", {});
const clair = (x) => JSON.parse(JSON.stringify(x));

// ---------- les données inventées ----------
const D = (recu, envoye = 0) => ({ recu, envoye });
const MACHINES = [["vm-modeles", 86, "alerte"], ["vm-conteneurs", 34], ["vm-coeur", 27], ["vm-maison", 22], ["vm-relais", 18], ["ct-filtre", 11], ["vm-son", 9], ["vm-garde", 6], ["vm-coffre", 2], ["vm-atelier", 0, "off"]];
const RESEAUX = [["Serveur", 31, 10], ["Maison", 6.2, 3], ["Objets", .4, 8], ["Vidéo", 8.2, 1], ["Invités", 0, 0]];
export function maison(o = {}) {
  const nz = o.reseaux ?? 5, noms = [...RESEAUX, ["Télétravail", 2.5, 2], ["Atelier", 12, 4], ["Un réseau au nom vraiment très long", 3, 6], ["Essais", 0, 1], ["Jeux", 18, 2], ["Imprimantes", .02, 1], ["Sauvegarde", 40, 1]].slice(0, nz);
  const ns = o.serveurs ?? 1, nm = o.machines ?? 10, machines = Array.from({ length: nm }, (_, i) => { const [nom, cpu, etat] = MACHINES[i] || [i % 5 ? "machine-" + i : "machine-au-nom-interminable-" + i, i * 7 % 100, "on"]; return { id: "h_m" + i, nom, type: "vm", zone: "z0", etat: etat || "on", cpu, hote: i < nm - 2 * (ns - 1) ? "h_noeud" : "h_noeud" + (1 + (i % (ns - 1))), entites: [] }; });
  const eq = Array.from({ length: o.equipements ?? 1 }, (_, i) => ({ id: "r_eq" + i, nom: ["Commutateur", "Borne du salon", "Borne de l'étage", "Commutateur du bureau", "Répéteur", "Commutateur de l'atelier"][i], etat: i === 2 ? "off" : "on" }));
  const elements = [{ id: "h_noeud", nom: "noeud-a", type: "hote", zone: "z0", etat: "on", cpu: 34, entites: [] }, ...machines, ...Array.from({ length: 5 }, (_, i) => ({ id: "h_ct" + i, nom: "conteneur-" + i, type: "ct", hote: "h_m1", zone: "z0", etat: "on", entites: [] })),
    ...noms.flatMap(([, , n], z) => Array.from({ length: n }, (_, i) => ({ id: "r_" + z + "_" + i, nom: "Appareil " + (i + 1), type: "appareil", zone: "z" + z, etat: i ? "on" : "off", entites: [], ...(i % 2 ? { wifi: { signal: -50 - i } } : {}) }))), ...eq.map((e) => ({ ...e, type: "reseau", zone: "z0", entites: [] }))];
  const recu = noms.reduce((s, n) => s + n[1], 0), internet = { fibre: { nom: "Internet", etat: "on", active: true, debit: D(38, 4), delai: 8.2, perte: 0 }, mobile: { nom: "4G", etat: "on", active: false }, tunnel: { nom: "Tunnel VPN", etat: "on", active: false, debit: D(1, 2.8) } };
  const schema = { internet: Object.fromEntries((o.sorties || ["fibre", "mobile", "tunnel"]).map((k) => [k, internet[k]])), routeur: { nom: "OPNsense", debit: D(recu, 0), refus: 312, cpu: 12, memoire: 41 }, equipements: eq, wifi: { n: 11 }, serveur: { id: "h_noeud", nom: "noeud-a", etat: "on", cpu: 34, machines: nm, aVoir: 1 },
    reseaux: noms.map(([nom, d, n], i) => ({ id: "z" + i, nom, appareils: n, debit: D(d) })), echanges: [] };
  if (ns > 1) { schema.serveurs = Array.from({ length: ns }, (_, i) => ({ id: "h_noeud" + (i || ""), nom: "noeud-" + "abcdef"[i], etat: i === 3 ? "off" : "on", machines: elements.filter((e) => e.type === "vm" && e.hote === "h_noeud" + (i || "")).length, aVoir: i ? 0 : 1 }));
    schema.serveurs.slice(1).forEach((x) => elements.push({ id: x.id, nom: x.nom, type: "hote", zone: "z0", etat: x.etat, entites: [] })); schema.serveur = schema.serveurs[0]; }
  if ((o.sans || []).includes("serveur")) delete schema.serveurs;
  (o.sans || []).forEach((k) => { delete schema[k]; });
  return { schema, zones: noms.map(([nom], i) => ({ id: "z" + i, nom })), elements };
}

// ---------- les fonctions pures ----------
const plan = (o, vue, format) => clair(F.reseauBlocsDisposer(maison(o), vue, format));
const boite = (b) => [b.x - b.l / 2, b.y - b.p / 2, b.x + b.l / 2, b.y + b.p / 2];
function propre(p) {
  const r = p.blocs.map(boite), [, , L, H] = p.cadre;
  const dedans = r.every((b) => b[0] >= 10 && b[1] >= 10 && b[2] <= L - 10 && b[3] <= H - 10), libres = r.every((a, i) => r.every((b, j) => j <= i || a[2] + 12 <= b[0] || b[2] + 12 <= a[0] || a[3] + 12 <= b[1] || b[3] + 12 <= a[1]));
  // Un trait ne passe sous un bloc que s'il y mène (ou s'il sort du routeur, par-dessous).
  const bons = p.cables.every((c) => c.pts.slice(1).every((b, i) => { const a = c.pts[i], e = c.epais; const s = [Math.min(a[0], b[0]) - e, Math.min(a[1], b[1]) - e, Math.max(a[0], b[0]) + e, Math.max(a[1], b[1]) + e];
    return p.blocs.every((k, j) => k.id === c.haut || k.id === c.bas || k.id === "opn" || s[2] <= r[j][0] || s[0] >= r[j][2] || s[3] <= r[j][1] || s[1] >= r[j][3]); }));
  const droits = p.cables.every((c) => c.pts.length > 1 && c.pts.slice(1).every((b, i) => b[0] === c.pts[i][0] || b[1] === c.pts[i][1]));
  return { ok: dedans && libres && bons && droits, dedans, libres, bons, droits };
}
let essayes = 0; const fautes = [];
for (const format of ["large", "haut"]) for (const vue of ["echanges", "reseau"]) for (let reseaux = 0; reseaux <= 12; reseaux++) for (let equipements = 0; equipements <= 6; equipements++) for (const sorties of [["fibre", "mobile", "tunnel"], ["fibre"], ["fibre", "tunnel"], []]) for (const sans of [[], ["wifi"], ["serveur"], ["serveur", "wifi"], ["routeur"]]) {
  essayes++; const p = propre(plan({ reseaux, equipements, sorties, sans }, vue, format)); if (!p.ok) fautes.push(JSON.stringify([format, vue, reseaux, equipements, sorties.length, sans, p]));
}
check("disposition : rien ne se couvre, rien ne sort, aucun trait sous un bloc étranger (" + essayes + " maisons)" + (fautes.length ? " " + fautes.length + " : " + fautes.slice(0, 4).join(" ") : ""), !fautes.length);
{ const f = []; let n = 0; for (const format of ["large", "haut"]) for (let serveurs = 1; serveurs <= 6; serveurs++) for (let equipements = 0; equipements <= 6; equipements++) for (const reseaux of [0, 1, 5, 12]) for (const sans of [[], ["wifi"]]) { n++; const x = plan({ serveurs, equipements, reseaux, sans }, "reseau", format), p = propre(x); if (!p.ok || x.blocs.filter((b) => /^h_noeud/.test(b.id)).length !== serveurs) f.push(JSON.stringify([format, serveurs, equipements, reseaux, sans, p])); }
  check("plusieurs serveurs : un bloc chacun, rien ne se couvre (" + n + " maisons) " + f.slice(0, 3).join(" "), !f.length); }
{ const d = maison({ serveurs: 4, machines: 30 }), l = clair(F.reseauBlocsServeurs(d)), n = l.map((s) => F.reseauBlocsDisposer(d, "serveur", "large", s.id).blocs.length);
  check("la vue « Serveur » se choisit par serveur, aucune machine ne manque (" + n + ") ; sans précision ou disparu, le premier ; un cœur ancien n'en donne qu'un", n.join() === l.map((s) => s.machines).join() && n.reduce((a, b) => a + b) === 30 && F.reseauBlocsDisposer(d, "serveur", "haut").blocs.length === n[0] && F.reseauBlocsDisposer(d, "serveur", "haut", "parti").blocs.length === n[0] && clair(F.reseauBlocsServeurs(maison())).length === 1); }
check("disposition du serveur : de 1 à 40 machines", ["large", "haut"].every((f) => Array.from({ length: 40 }, (_, i) => i + 1).every((machines) => { const p = plan({ machines }, "serveur", f); return p.blocs.length === machines && propre(p).ok; })));
{ const p = plan({}, "echanges", "large"), b = (id) => p.blocs.find((x) => x.id === id), c = (id) => p.cables.find((x) => x.bas === id || x.haut === id);
  check("identifiants et textes d'« Échanges »", p.blocs.map((x) => x.id).join() === "s:fibre,s:mobile,s:tunnel,opn,z:z0,z:z1,z:z2,z:z3,z:z4" && b("opn").sous.replace(/\u00a0/g, " ") === "45,8 Mbit/s, 312 refus" && b("s:mobile").sous === "En secours" && b("s:mobile").off && b("z:z4").sous === "Aucun échange" && b("z:z4").off);
  check("l'épaisseur, la jauge et les paquets suivent le débit", c("z:z0").epais > c("z:z3").epais && c("z:z3").epais > c("z:z2").epais && c("z:z0").paquets > c("z:z3").paquets && c("z:z2").paquets === 1 && c("z:z4").paquets === 0 && b("z:z0").jauge > 60 && b("z:z4").jauge === 0); }
check("une ligne très rapide reste dans son trait", F.reseauBlocsTrait(940, 940).epais <= 20 && F.reseauBlocsTrait(940, 940).paquets <= 5 && F.reseauBlocsTrait(undefined, 50).paquets === 0);
check("un débit se lit", ["", "0 Mbit/s", "< 0,1 Mbit/s", "0,4 Mbit/s", "42 Mbit/s", "312 Mbit/s", "1,2 Gbit/s"].every((t, i) => F.reseauBlocsDit([undefined, 0, .02, .4, 42, 312.4, 1200][i]).replace(/\u00a0/g, " ") === t));
{ const m = maison(); delete m.schema.routeur.debit; delete m.schema.routeur.refus; m.schema.reseaux.forEach((z) => delete z.debit); m.schema.internet.fibre = { nom: "Internet", etat: "inconnu", active: true };
  const p = clair(F.reseauBlocsDisposer(m, "echanges", "large")), t = JSON.stringify(p.blocs.map((b) => b.sous));
  check("rien d'inventé : sans débit, ni chiffre ni jauge ni paquet", !/bit\/s|refus/.test(p.blocs.filter((b) => b.id !== "s:tunnel").map((b) => b.sous).join()) && p.blocs.every((b) => b.jauge === null || b.id === "s:tunnel") && p.cables.every((c) => !c.paquets || c.haut === "s:tunnel") && p.blocs[0].sous === "" && /10\u00a0appareils/.test(t)); }
{ const lit = (vue, id, o) => { const p = F.reseauBlocsDisposer(maison(o), vue, "large"), e = F.reseauBlocsEclaire(p, id); return e && Object.keys(e.blocs).sort().join(); };
  check("choisi : le chemin jusqu'à Internet, par la sortie active", lit("echanges", "z:z2") === "opn,s:fibre,z:z2" && lit("reseau", "z:z2") === "bus,opn,r_eq0,s:fibre,wifi,z:z2" && lit("reseau", "h_noeud") === "h_noeud,opn,s:fibre" && lit("echanges", "s:tunnel") === "opn,s:tunnel");
  check("choisi : OPNsense éclaire ses voisins, une machine reste seule, un bloc absent n'éteint rien", lit("reseau", "opn").split(",").length === 7 && lit("serveur", "h_m1") === "h_m1" && lit("echanges", "h_m1") === null && lit("echanges", null) === null); }
{ const m = maison(), f = (id) => clair(F.reseauBlocsFiche(m, id)), v = (id) => f(id).lignes.map((l) => l.nom + " " + l.valeur).join(" | ").replace(/\u00a0/g, " ");
  check("fiche d'une sortie", f("s:fibre").titre === "Internet" && v("s:fibre") === "État En ligne | Reçu 38 Mbit/s | Envoyé 4 Mbit/s | Délai 8,2 ms | Paquets perdus 0 %" && f("s:fibre").lignes[0].ton === "bon");
  check("fiche d'OPNsense", v("opn") === "Reçu 45,8 Mbit/s | Envoyé 0 Mbit/s | Refus au journal 312 | Processeur 12 % | Mémoire 41 %");
  check("fiche d'un réseau et du Wi-Fi, avec leurs appareils", f("z:z2").sous.replace(/\u00a0/g, " ") === "8 appareils" && F.reseauBlocsAppareils(m, "z:z2").length === 8 && F.reseauBlocsAppareils(m, "z:z2")[7].etat === "off" && f("wifi").titre === "Wi-Fi" && F.reseauBlocsAppareils(m, "wifi").length > 5);
  const n = maison(); n.schema.routeur = { nom: "OPNsense" }; n.schema.internet = { fibre: { nom: "Internet", etat: "off", active: false } };
  check("ce qui n'est pas connu est absent ; une machine ou un inconnu n'a pas de fiche ici", clair(F.reseauBlocsFiche(n, "opn")).lignes.length === 0 && clair(F.reseauBlocsFiche(n, "s:fibre")).lignes.length === 1 && f("h_m1") === null && f("z:absent") === null && F.reseauBlocsFiche({}, "opn") === null); }
check("les vues proposées suivent ce qui est connu", clair(F.reseauBlocsVues(maison())).map((v) => v[0]).join() === "echanges,reseau,serveur" && clair(F.reseauBlocsVues(maison({ sans: ["routeur"], reseaux: 0 }))).map((v) => v[0]).join() === "reseau,serveur" && F.reseauBlocsVues({}).length === 0);
check("rien d'interdit dans la page fermée du PC", !/innerHTML|url\(|fetch\(|style=|https?:|Storage|\beval\(|new Function|XMLHttpRequest|WebSocket|import\(/.test(MODULE));

// ---------- le rendu ----------
mkdirSync(DOSSIER, { recursive: true });
const { chromium } = playwright(), browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const POLICES = path.join(ici, "../../nives/rootfs/opt/nives/frontend/fonts");
async function ouvrir(l, h, { calme = false, sans = false } = {}) {
  const page = await browser.newPage({ viewport: { width: l, height: h }, deviceScaleFactor: l < 1000 ? 2 : 1, reducedMotion: calme ? "reduce" : "no-preference" });
  page.erreurs = []; page.on("pageerror", (e) => page.erreurs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") page.erreurs.push(m.text()); });
  // La page est servie sous les mêmes règles que celle du PC : aucun style écrit dans la page, aucun réseau.
  await page.route("http://blocs.test/**", (r) => { const p = new URL(r.request().url()).pathname;
    if (p === "/s.css") return r.fulfill({ contentType: "text/css", body: "@font-face { font-family: Barlow; font-weight: 400; src: url(/f/barlow-latin-400-normal.woff2); } @font-face { font-family: Barlow; font-weight: 500; src: url(/f/barlow-latin-500-normal.woff2); } @font-face { font-family: Rubik; font-weight: 400; src: url(/f/rubik-latin-400-normal.woff2); } body { margin: 0; background: #202020; } #b { position: relative; width: 100vw; height: 100vh; }" });
    if (p === "/s.js") return r.fulfill({ contentType: "text/javascript; charset=utf-8", body: (sans ? "HTMLCanvasElement.prototype.getContext = (function (g) { return function (n, o) { return /webgl/.test(n) ? null : g.call(this, n, o); }; })(HTMLCanvasElement.prototype.getContext);" : "") + "window.R = (function () {" + MOTEUR + MODULE + "\nreturn { reseauBlocs, " + PURES + " }; })();" });
    if (p.startsWith("/f/")) { try { return r.fulfill({ contentType: "font/woff2", body: readFileSync(path.join(POLICES, path.basename(p))) }); } catch { return r.fulfill({ status: 204 }); } }
    return r.fulfill({ contentType: "text/html", headers: { "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src data:" }, body: '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/s.css"><div id="b"></div><script src="/s.js"></script>' }); });
  await page.goto("http://blocs.test/"); await page.evaluate(() => { window.choix = []; window.pannes = []; });
  return page;
}
const poser = async (page, d, vue, choisi) => { await page.evaluate(([d, vue, choisi]) => { if (window.v) window.v.detruire(); window.v = window.R.reseauBlocs(document.getElementById("b"), { vue, choisir: (id) => window.choix.push(id), panne: (oui) => window.pannes.push(oui) }); window.v.donnees(d); if (choisi) window.v.choisi(choisi); }, [d, vue, choisi || null]); await page.waitForTimeout(900); };
// Chaque nom : dans la scène, sans couvrir le voisin, et ses textes sans débord (les points de suspension coupent).
const lisible = (page) => page.evaluate(() => { const L = innerWidth, r = [...document.querySelectorAll(".rb-n")].map((n) => n.getBoundingClientRect()); return { n: r.length, dedans: r.every((p) => p.left >= 0 && p.right <= L && p.top >= document.querySelector(".rb-scene").getBoundingClientRect().top && p.bottom <= document.querySelector(".rb-scene").getBoundingClientRect().bottom), libres: r.every((p, i) => r.every((q, j) => j <= i || p.right <= q.left + 1 || q.right <= p.left + 1 || p.bottom <= q.top + 1 || q.bottom <= p.top + 1)), taille: parseFloat(document.querySelector(".rb-noms").style.fontSize), coupes: [...document.querySelectorAll(".rb-n b")].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent) }; });
// La scène entière, défilement compris, en plus de ce que l'on voit.
const shot = (page, nom) => page.screenshot({ path: path.join(DOSSIER, "blocs-" + nom + ".png") });
const FORMATS = [["large", 1280, 900], ["haut", 1080, 960]];
for (const [f, l, h] of FORMATS) {
  const page = await ouvrir(l, h);
  for (const [nom, d, vue, choisi] of [["echanges", maison(), "echanges"], ["echanges-choisi", maison(), "echanges", "z:z2"], ["equipements", maison(), "reseau"], ["equipements-choisi", maison(), "reseau", "z:z2"], ["serveur", maison(), "serveur"], ["serveur-choisi", maison(), "serveur", "h_m1"], ["douze", maison({ reseaux: 12, equipements: 6 }), "echanges"], ["douze-equipements", maison({ reseaux: 12, equipements: 6 }), "reseau"], ["seize", maison({ machines: 16 }), "serveur"], ["trente", maison({ machines: 30 }), "serveur", "h_m29"], ["deux-serveurs", maison({ serveurs: 2, machines: 12 }), "reseau"], ["quatre-serveurs", maison({ serveurs: 4, machines: 30, equipements: 2 }), "reseau"], ["petit", maison({ reseaux: 1, equipements: 0, machines: 2, sorties: ["fibre"], sans: ["wifi"] }), "reseau"], ["petit-echanges", maison({ reseaux: 2, sorties: ["fibre", "tunnel"] }), "echanges"], ["sans-routeur", maison({ reseaux: 3, sorties: [], sans: ["routeur"] }), "reseau"]]) {
    await poser(page, d, vue, choisi); const r = await lisible(page);
    check(f + ", " + nom + " : les noms tiennent dans leurs blocs (" + r.n + ", " + r.taille + " px" + (r.coupes.length ? ", coupés : " + r.coupes.join(" ; ") : "") + ")", r.n > 0 && r.dedans && r.libres && r.taille >= 11 && r.coupes.every((t) => t.length >= 15));
    await shot(page, f + "-" + nom);
  }
  check(f + " : aucune erreur, sous les règles de la page fermée" + (page.erreurs.length ? " " + page.erreurs[0] : ""), !page.erreurs.length);
  await page.close();
}
// ---------- le geste, le clavier, le défilement, la relecture ----------
{
  const page = await ouvrir(1080, 960), pause = (ms) => page.waitForTimeout(ms), choix = () => page.evaluate(() => window.choix.splice(0));
  await poser(page, maison(), "echanges");
  const centre = (id) => page.evaluate((id) => { const r = document.querySelector('.rb-n[data-bloc="' + id + '"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height]; }, id);
  let c = await centre("z:z1"); await page.mouse.click(c[0], c[1]); await pause(200);
  check("toucher un nom choisit son bloc, une seule fois", (await choix()).join() === "z:z1" && await page.evaluate(() => document.querySelector(".rb-n.choisi").dataset.bloc === "z:z1" && document.querySelectorAll(".rb-n.loin").length === 6));
  c = await centre("opn"); await page.mouse.click(c[0] + 120, c[1] + c[2] * .7); await pause(200); check("toucher la tranche d'un bloc aussi", (await choix()).join() === "opn");
  await page.mouse.click(20, 20); await pause(200); check("à côté : plus rien de choisi", JSON.stringify(await choix()) === "[null]" && !(await page.evaluate(() => document.querySelector(".rb-n.choisi"))));
  c = await centre("z:z2"); await page.mouse.move(c[0], c[1]); await page.mouse.down(); await page.mouse.move(c[0] + 160, c[1], { steps: 6 }); await page.mouse.up(); await pause(500);
  const d = await centre("z:z2"); check("glisser depuis un nom tourne la scène, sans rien choisir", !(await choix()).length && Math.hypot(d[0] - c[0], d[1] - c[1]) > 20);
  await page.focus('.rb-n[data-bloc="z:z3"]'); await page.keyboard.press("Enter"); await pause(200); check("au clavier : Entrée", (await choix()).join() === "z:z3");
  await page.evaluate(() => { window.v.choisi("s:fibre"); }); await pause(200); check("choisi depuis la page : le module ne le redit pas", !(await choix()).length && await page.evaluate(() => document.querySelector(".rb-n.choisi").dataset.bloc === "s:fibre"));
  check("un nom dit tout à un lecteur d'écran", await page.evaluate(() => { const n = document.querySelector('.rb-n[data-bloc="s:fibre"]'); return n.tagName === "BUTTON" && /^Internet, 42/.test(n.getAttribute("aria-label")) && n.getAttribute("aria-pressed") === "true"; }));
  // relire : ni nouvelle toile, ni nouveaux boutons quand la forme ne change pas
  await page.evaluate(() => { window.t0 = document.querySelector("canvas"); window.n0 = document.querySelector('.rb-n[data-bloc="z:z1"]'); }); const m = maison(); m.schema.reseaux[1].debit.recu = 9; m.schema.reseaux[1].nom = "Foyer";
  await page.evaluate((d) => window.v.donnees(d), m); await pause(200); check("relire change les textes sur place", await page.evaluate(() => window.t0 === document.querySelector("canvas") && window.n0 === document.querySelector('.rb-n[data-bloc="z:z1"]') && /Foyer/.test(window.n0.innerText) && /9 Mbit/.test(window.n0.innerText.replace(/\u00a0/g, " "))));
  // les paquets : ils bougent, sans image WebGL nouvelle ; ils s'arrêtent cachés
  const encre = () => page.evaluate(() => { const c = document.querySelector(".rb-paquets"), x = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0, s = 0; for (let i = 3; i < x.length; i += 4) if (x[i] > 128) { n++; s += i % 100003; } return n + ":" + s; });
  await page.evaluate(() => { window.v.choisi(null); window.dessins = 0; const p = WebGLRenderingContext.prototype, d = p.drawArrays; p.drawArrays = function () { window.dessins++; return d.apply(this, arguments); }; }); await pause(1200);
  const e1 = await encre(), g1 = await page.evaluate(() => window.dessins); await pause(400); const e2 = await encre();
  check("les petits paquets avancent, la scène n'est pas redessinée", e1 !== e2 && parseInt(e1) > 200 && (await page.evaluate(() => window.dessins)) === g1);
  await page.evaluate(() => { window.v.montrer(false); window.images = 0; const f = window.requestAnimationFrame; window.requestAnimationFrame = function (g) { window.images++; return f(g); }; }); await pause(400);
  check("cachée : plus une image demandée", (await page.evaluate(() => window.images)) === 0 && await page.evaluate(() => document.querySelector(".rb").hidden)); await page.evaluate(() => window.v.montrer(true)); await pause(300);
  // plusieurs serveurs, trente machines : la vue suit le serveur, la scène défile
  await page.evaluate((d) => { window.v.donnees(d); window.v.vue("serveur"); }, maison({ serveurs: 2, machines: 32 })); await pause(900);
  const s = await page.evaluate(() => { const r = document.querySelector(".rb"); return { n: document.querySelectorAll(".rb-n").length, haut: r.scrollHeight, vu: r.clientHeight, suite: r.className, police: parseFloat(document.querySelector(".rb-noms").style.fontSize) }; });
  check("trente machines : la scène s'agrandit et défile, lisible (" + JSON.stringify(s) + ")", s.n === 30 && s.haut > s.vu + 100 && /apres/.test(s.suite) && !/avant/.test(s.suite) && s.police >= 12.5); await shot(page, "haut-trente-defile");
  await page.mouse.move(540, 500); await page.mouse.wheel(0, 3000); await pause(500); check("la molette fait défiler", await page.evaluate(() => { const r = document.querySelector(".rb"); return r.scrollTop > 50 && r.classList.contains("avant") && !r.classList.contains("apres"); })); await shot(page, "haut-trente-bas");
  await page.evaluate(() => { window.v.choisi(document.querySelector(".rb-n").dataset.bloc); }); await pause(400); check("un bloc choisi ailleurs vient à l'écran", await page.evaluate(() => { const r = document.querySelector(".rb-n.choisi").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  await page.evaluate(() => window.v.vue("serveur", "h_noeud1")); await pause(500); check("l'autre serveur : ses deux machines", await page.evaluate(() => document.querySelectorAll(".rb-n").length === 2 && !document.querySelector(".rb").classList.contains("defile")));
  // contexte perdu, puis rendu
  await page.evaluate(() => { window.perte = document.querySelector("canvas").getContext("webgl").getExtension("WEBGL_lose_context"); window.perte.loseContext(); }); await pause(300);
  check("dessin perdu : c'est dit, `dessine` devient faux", await page.evaluate(() => window.pannes.join() === "true" && window.v.dessine === false));
  await page.evaluate(() => window.perte.restoreContext()); await pause(500); check("dessin rendu", await page.evaluate(() => window.pannes.join() === "true,false" && window.v.dessine === true && !document.querySelector(".rb-noms").hidden));
  await page.evaluate(() => { for (let i = 0; i < 20; i++) { const v = window.R.reseauBlocs(document.getElementById("b"), { vue: "echanges" }); v.donnees({ schema: { internet: {}, equipements: [], reseaux: [{ id: "a", nom: "A", appareils: 1 }] }, zones: [], elements: [] }); v.detruire(); } window.v.detruire(); }); await pause(300);
  check("vingt scènes ouvertes et fermées : rien ne reste, aucun contexte perdu en route", await page.evaluate(() => !document.querySelector(".rb")) && !page.erreurs.length);
  await poser(page, { schema: { internet: {}, equipements: [], reseaux: [] }, zones: [], elements: [] }, "echanges"); check("un schéma vide ne montre rien, sans erreur", await page.evaluate(() => !document.querySelector(".rb-n")) && !page.erreurs.length); await page.close();
}
{
  const page = await ouvrir(1080, 960, { calme: true }); await poser(page, maison(), "echanges"); await page.waitForTimeout(4000); await page.evaluate(() => { window.images = 0; const f = window.requestAnimationFrame; window.requestAnimationFrame = function (g) { window.images++; return f(g); }; }); await page.waitForTimeout(400);
  const im = await page.evaluate(() => window.images), la = await page.evaluate(() => { const c = document.querySelector(".rb-paquets"); return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((x) => x); });
  check("mouvements réduits : les paquets sont là, immobiles (" + im + " images)", im === 0 && la); await page.close();
  const sans = await ouvrir(800, 600, { sans: true }); await poser(sans, maison(), "echanges"); check("sans WebGL : `dessine` est faux, rien ne casse", await sans.evaluate(() => window.v.dessine === false && !document.querySelector(".rb-n")) && !sans.erreurs.length); await sans.close();
}
await browser.close();
process.exit(bilan() ? 1 : 0);
