// Le terminal, les fichiers, Igor à côté et la configuration de la page « Homelab », dans Chromium, avec un faux igor-poste et un faux
// terminal (poste-faux.mjs). Le vrai terminal (natif), le vrai igor-poste et le vrai service n'y sont PAS : c'est le contrat qui est essayé.
//   NODE_PATH=$(npm root -g) node pages-homelab-terminal.mjs            IGOR_SEUL=<mot> : seulement les parties dont le nom le contient
import { createRequire } from "node:module";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fauxPoste, CADRE, elements, MACHINES } from "./poste-faux.mjs";
import { donnees } from "./donnees-fictives.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const ici = dirname(fileURLToPath(import.meta.url)), PAGES = process.env.IGOR_PAGES || join(ici, "..", "page", "pages"), SORTIE = join(ici, "..", "banc", "captures"), POLICES = join(ici, "..", "..", "..", "nives", "rootfs", "opt", "nives", "frontend", "fonts");
mkdirSync(SORTIE, { recursive: true });
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };
const POLITIQUE = /POLITIQUE = \(b"([^"]+)"\s+b"([^"]+)"\)/.exec(readFileSync(join(ici, "..", "igor_fenetre", "hote.py"), "utf8")), CSP = (POLITIQUE[1] + POLITIQUE[2]).replaceAll("igor://maison", "'self'");
const TABLE = JSON.parse(readFileSync(join(PAGES, "pages.json"), "utf8"));
// Chaque fenêtre a SA table (igor_fenetre/table.py) : une page d'une autre fenêtre n'y est qu'un renvoi, sans document.
const TABLE_JS = (fenetre) => "window.IgorTable = " + JSON.stringify(TABLE.map((p) => ({ nom: p.nom, libelle: p.libelle, titre: p.titre, rang: p.rang, groupe: p.groupe, ...(p.document && (p.fenetre || "pages") === fenetre ? { document: p.document } : { renvoi: p.renvoi || "igor-fenetre" }) }))) + ";\n";
const MIENS = ["poste", "terminal", "fichiers", "aide", "config"].map((n) => `<script src="homelab-${n}.js"></script>`).join("\n");
// Tant que homelab.html ne charge pas ces fichiers, un cadre réduit tient lieu de page.
let html = readFileSync(join(PAGES, "homelab.html"), "utf8"); const VRAIE = html.includes("homelab-terminal.js");
if (!VRAIE) html = html.replace('<link rel="stylesheet" href="homelab.css">', '$&\n<link rel="stylesheet" href="homelab-terminal.css">').replace(/<script src="homelab-blocs[\s\S]*<script src="homelab\.js"><\/script>/, `<script src="cadre-avant.js"></script>\n${MIENS}\n<script src="cadre.js"></script>`);
console.log(VRAIE ? "La vraie page" : "Un cadre réduit (homelab.html ne charge pas encore le terminal)");

let rate = 0, passe = 0;
const check = (quoi, ok, detail) => { if (ok) passe++; else rate++; if (!ok || process.env.IGOR_TOUT) console.log((ok ? "  ok   " : "  RATÉ ") + quoi + (ok || detail === undefined ? "" : "  →  " + JSON.stringify(detail))); };
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ----- le service d'Igor : ce qui lui est demandé est noté, pour vérifier que rien d'igor-poste ne lui arrive autrement -----
function service() {
  const D = donnees(), S = { D, appels: [], aide: null, procedures: [{ id: "p1", nom: "Ajouter un disque", etapes: [{ commande: "lsblk", modifie: false }, { commande: "sudo mount /dev/sdb1 /mnt", modifie: true }] }, { id: "p2", nom: "Renouveler le certificat", etapes: [{ commande: "sudo certbot renew", modifie: true }] }] };
  D.homelab.elements = elements(); D.homelab.nouveaux = [];
  S.repondre = async (texte) => {
    const d = JSON.parse(texte), c = d.commande; S.appels.push(d);
    if (c === "homelab") return { ok: true, ...D.homelab };
    const l = { homelab_trafic: "homelabTrafic", homelab_reseau: "homelabReseau", homelab_dns: "homelabDns", homelab_regles: "homelabRegles" }[c];
    if (l) return { ok: true, ...D[l] };
    if (c !== "homelab_aide") return { ok: true };
    if (d.quoi === "procedures") return { ok: true, procedures: S.procedures };
    if (d.quoi === "procedure_ajouter") { S.procedures.push({ id: "p" + (S.procedures.length + 1), nom: d.nom, etapes: d.etapes.map((x) => ({ commande: x, modifie: false })) }); return { ok: true }; }
    if (d.quoi === "procedure_retirer") { S.procedures = S.procedures.filter((p) => p.id !== d.id); return { ok: true }; }
    if (d.quoi === "instantane") { await new Promise((r) => setTimeout(r, S.lent || 0)); return S.instantane || { ok: true, nom: "igor-1" }; }
    if (S.aideLent) await new Promise((r) => setTimeout(r, S.aideLent));
    if (S.aideErreur) return { ok: false, erreur: S.aideErreur };
    return { ok: true, texte: "Le dossier des données appartient à un autre compte. Trois étapes, à valider une par une.", etapes: [{ commande: "docker compose logs --tail 50", modifie: false }, { commande: "sudo chown -R 1000:1000 donnees", modifie: true }, { commande: "docker compose restart", modifie: true }] };
  };
  S.dites = () => S.appels.filter((d) => d.commande === "homelab_aide" && d.quoi !== "procedures");
  return S;
}

const navigateur = await chromium.launch();
async function ouvrir(depart = {}, taille = { width: 1440, height: 900 }, avant = "terminal") {
  const S = service(), contexte = await navigateur.newContext({ viewport: taille, deviceScaleFactor: 1.5, locale: "fr-FR", timezoneId: "Europe/Paris" }), page = await contexte.newPage(), erreurs = [], dehors = [];
  await page.addInitScript(fauxPoste(depart)); await page.exposeFunction("__service", async (t) => JSON.stringify(await S.repondre(t)));
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url()), nom = u.pathname.slice(1), rend = (sorte, body) => route.fulfill({ status: 200, contentType: TYPES[sorte], body, headers: { "Content-Security-Policy": CSP } });
    if (u.origin !== "http://pages.essai") { dehors.push(u.href); return route.abort(); }
    if (/^__polices\/[a-z0-9-]+\.woff2$/.test(nom)) return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(join(POLICES, nom.slice(10))) });
    if (nom === "homelab.html") return rend("html", html);
    if (nom === "table.js") return rend("js", TABLE_JS("homelab"));
    if (nom === "qwebchannel.js") return rend("js", "");
    if (nom === "cadre-avant.js") return rend("js", "window.IgorHomelab = { vues: {}, dom: {}, etat: { onglet: 'terminal', h: null, choix: null } };");
    if (nom === "cadre.js") return rend("js", CADRE);
    if (!/^[a-z-]+\.(js|css)$/.test(nom) || !existsSync(join(PAGES, nom))) { dehors.push(u.href); return route.abort(); }
    rend(nom.split(".").pop(), readFileSync(join(PAGES, nom)));
  });
  page.on("pageerror", (e) => erreurs.push(String(e))); page.on("console", (m) => { if (m.type() === "error") erreurs.push(m.text()); });
  await page.goto("http://pages.essai/homelab.html");
  await page.evaluate(async (l) => { for (const [famille, fichier, weight] of l) document.fonts.add(await new FontFace(famille, "url(/__polices/" + fichier + ")", { weight }).load()); }, [["Barlow", "barlow-latin-300-normal.woff2", "300"], ["Barlow", "barlow-latin-400-normal.woff2", "400"], ["Barlow", "barlow-latin-500-normal.woff2", "500"], ["Rubik", "rubik-latin-400-normal.woff2", "400"], ["Rubik", "rubik-latin-500-normal.woff2", "500"]]);
  await page.waitForFunction("window.__poste.prets > 0");
  if (erreurs.length) console.log("  erreurs au chargement :", erreurs, dehors);
  if (avant) await page.evaluate((o) => window.IgorHomelab.ouvrir(o), avant);
  const o = { page, S, erreurs, dehors, contexte };
  o.pause = (ms = 160) => page.waitForTimeout(ms);
  o.poste = (f, x) => page.evaluate(f, x);
  o.recus = async (n = 0) => (await page.evaluate("window.__poste.recus")).filter((q) => !/^(fichiers|cles_ici)$/.test(q.commande)).slice(n);
  o.nb = () => page.evaluate("window.__poste.recus.filter(function (q) { return !/^(fichiers|cles_ici)$/.test(q.commande); }).length");
  o.b = (nom, ou = "body") => page.locator(ou + " button").filter({ hasText: new RegExp("^\\s*" + nom.replace(/[.*+?()[\]\\]/g, "\\$&") + "\\s*$") });
  o.r = (nom, ou = "") => page.locator(ou + ` button[aria-label="${nom}"]`);
  o.cadre = () => page.evaluate("window.__poste.cadres.at(-1)");
  o.changer = async (nom, plus) => { await page.evaluate(([a, b]) => window.__poste.changer(a, b), [nom, plus]); await o.pause(); };
  o.capture = async (nom) => { await o.pause(450); await page.screenshot({ path: join(SORTIE, "pages-homelab-" + nom + ".png") }); console.log("  (capture pages-homelab-" + nom + ".png)"); };
  // Le cadre demandé est celui du trou, au pixel près ; et la page n'a rien posé dessus.
  o.pose = async (nom) => {
    await o.pause(420);
    const v = await page.evaluate(() => { const t = document.querySelector(".trou"), r = t && t.getBoundingClientRect(), c = window.__poste.cadres.at(-1); return { r: r && [r.left, r.top, r.right, r.bottom], c, L: innerWidth, H: innerHeight }; }), c = v.c, r = v.r;
    check("Placement (" + nom + ") : le terminal est exactement dans son trou, dans la fenêtre", !!c && !!r && Math.abs(c.x - r[0]) <= .5 && Math.abs(c.y - r[1]) <= .5 && Math.abs(c.x + c.l - r[2]) <= .5 && Math.abs(c.y + c.h - r[3]) <= .5 && c.l > 200 && c.h > 80 && c.x + c.l <= v.L && c.y + c.h <= v.H, v);
  };
  // Ni bloc hors de la fenêtre, ni texte coupé net, ni ascenseur.
  o.tient = async (nom) => {
    const f = await page.evaluate(() => { const fautes = [], L = innerWidth, H = innerHeight; if (document.documentElement.scrollWidth > L + 1) fautes.push("page"); document.querySelectorAll(".hT, .hT *").forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest("svg")) return; let x = false, y = false; for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (p !== e && s.overflowX !== "visible") x = true; if (p !== e && s.overflowY !== "visible") y = true; }
      if ((!x && (r.right > L + 1 || r.left < -1)) || (!y && r.bottom > H + 1)) fautes.push(e.className + " " + Math.round(r.right) + "x" + Math.round(r.bottom)); const s = getComputedStyle(e); if (e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && s.overflowX === "visible" && s.display !== "inline" && !e.closest(".ongs, .ges, .chem")) fautes.push("déborde " + e.tagName + "." + e.className + " " + e.textContent.slice(0, 40)); }); return fautes.slice(0, 6); });
    check("Rien ne déborde (" + nom + ")", f.length === 0, f);
  };
  o.fin = async (nom) => { check(nom + " : aucune erreur, aucune requête sortie", erreurs.length === 0 && dehors.length === 0, { erreurs, dehors }); check(nom + " : aucune donnée d'igor-poste au service sans un geste", S.appels.every((d) => !/^(poste|terminal)/.test(d.commande))); await contexte.close(); };
  await o.pause(300);
  return o;
}
const PARTIES = [];
const partie = (nom, f) => PARTIES.push([nom, f]);

partie("onglet", async () => {
  const o = await ouvrir(), { page } = o; await o.pose("onglet, 1440"); await o.tient("onglet");
  for (const [titre, nom] of [["Agenda", "agenda"], ["Maison", "maison"], ["Homelab", null]]) {
    const avant = await o.nb(); await page.locator("#colonne .pg", { hasText: titre }).click(); await o.pause();
    const partis = o.S.appels.filter((d) => d.commande === "ouvrir_page").map((d) => d.vers);
    check("La colonne, « " + titre + " » : " + (nom ? "la fenêtre des pages est demandée" : "déjà là, aucune demande"), nom ? partis[partis.length - 1] === nom : partis.length === 2, partis);
  }
  check("Le clavier est au terminal dès l'ouverture", await o.poste("window.__poste.focus") >= 1);
  await page.evaluate("window.__poste.saisie['vm-services'] = 'docker compose logs --tail 50'; window.__poste.dire()"); await o.capture("terminal");
  await page.locator(".fics button", { hasText: "compose.yaml" }).click(); await o.pause(250); await o.pose("aperçu ouvert"); await o.tient("aperçu"); await o.capture("terminal-apercu");
  check("Un aperçu, ses trois boutons", (await page.locator(".ape .b").allInnerTexts()).join() === "Ouvrir,Télécharger,Supprimer" && (await page.locator(".ape pre").innerText()).includes("exemple/taches"));
  let n = await o.nb(); await o.b("Ouvrir", ".ape").click(); await o.pause();
  check("« Ouvrir » écrit la commande, par igor-poste", memes(await o.recus(n), [{ commande: "editer", nom: "vm-services", chemin: "/home/user/taches/compose.yaml" }]));
  n = await o.nb(); await o.b("Supprimer", ".ape").click(); await o.pause(250);
  check("« Supprimer » demande d'abord, et cache le terminal", await page.locator("#q").count() === 1 && (await o.cadre()) === null && (await page.locator("#q").innerText()).includes("rm compose.yaml")); await o.capture("terminal-supprimer");
  const f = await o.poste("window.__poste.focus"); await o.b("Annuler", "#q").click(); await o.pose("après un dialogue");
  check("« Annuler » : une seule demande est partie, le clavier revient au terminal", (await o.recus(n)).length === 1 && await o.poste("window.__poste.focus") > f);
  n = await o.nb(); await o.b("Télécharger", ".ape").click(); await o.pause();
  check("Un transfert montre son avancement", (await page.locator(".dos").innerText()).includes("37 %")); await o.capture("terminal-transfert");
  await o.b("Annuler", ".dos").click(); await o.pause(); check("Un transfert s'annule", (await o.poste("window.__poste.arrets.length")) === 1 && !(await page.locator(".dos").innerText()).includes("%") && (await page.locator(".ges").innerText()).includes("Annulé"));
  await o.r("Envoyer un fichier").click(); await o.pause(); await o.poste("window.__poste.finir()"); await o.pause(); check("Un envoi finit par une phrase", (await page.locator(".ges").innerText()).includes("photo.jpg : envoyé"));
  n = await o.nb(); await page.locator(".fics button", { hasText: "donnees" }).click(); await o.pause(300);
  check("Un dossier : on y va, dans le terminal aussi", memes(await o.recus(n), [{ commande: "cd", nom: "vm-services", chemin: "/home/user/taches/donnees" }]) && (await page.locator(".chem").innerText()).includes("donnees") && await page.locator(".fics button", { hasText: "taches.db" }).count() === 1);
  await page.locator(".chem button", { hasText: "user" }).click(); await o.pause(300); check("Les miettes ramènent en haut", await page.locator(".fics button", { hasText: "sauve.sh" }).count() === 1);
  await o.changer("vm-services", { etat: "occupe" }); n = await o.nb(); await page.locator(".fics button", { hasText: "nuage" }).click(); await o.pause(300);
  check("Commande en cours : on regarde un dossier sans toucher au terminal", (await o.recus(n)).length === 0 && await page.locator(".fics button").count() > 30); await o.capture("terminal-dossier-long");
  await o.r("Tri : nom").click(); await o.pause(); check("Un long dossier se trie", (await o.r("Tri : date").count()) === 1);
  await o.changer("vm-services", { etat: "invite", dossier: "/home/user/taches" });
  n = await o.nb(); await o.r("Redémarrer taches").click(); await o.pause(); check("Redémarrer un conteneur s'écrit, ne part pas", memes(await o.recus(n), [{ commande: "ecrire", nom: "vm-services", confirme: false, texte: "docker restart taches" }]) && await o.poste("window.__poste.saisie['vm-services']") === "docker restart taches");
  n = await o.nb(); await page.locator(".fiche-t .l", { hasText: "9002" }).locator("button").click(); await o.pause(); check("Un port s'ouvre par son numéro", memes(await o.recus(n), [{ commande: "web", nom: "vm-services", port: 9002 }]));
  await o.poste("window.__poste.entree(1, 'refusé')"); await o.pause(200); check("Une commande en échec propose Igor, et entre dans les récentes", await o.b("Demander à Igor", ".ges").count() === 1 && await page.locator(".fiche-t b.mono", { hasText: "docker restart taches" }).count() === 1);
  await o.poste("window.__poste.refus = { ecrire: 'ligne_occupee' }"); await o.b("Voir le journal", ".ges").click(); await o.pause(); check("Un refus se dit, et la commande se copie", (await page.locator(".ges").innerText()).includes("Ligne déjà commencée") && await o.b("Copier la commande").count() === 1);
  await o.fin("Onglet");
});

partie("deux", async () => {
  const o = await ouvrir(), { page } = o; let n = await o.nb();
  await o.r("Diviser").click(); await o.pose("deux côte à côte"); check("Diviser : la machine d'à côté", memes(await o.recus(n), [{ commande: "diviser", nom: "noeud-un" }]) && (await page.locator(".en2").innerText()).replace(/\s+/g, " ") === "vm-services Serveur un");
  await o.b("Écrire dans les deux").click(); await o.pause(); check("« Écrire dans les deux » s'allume", await page.locator(".ong button[aria-pressed=true]").innerText() === "Écrire dans les deux"); await o.capture("terminal-deux");
  n = await o.nb(); await o.b("Arrêter", ".ges").click(); await o.pause(250); check("Une commande risquée nomme les deux machines, sans instantané", (await page.locator("#q h3").innerText()) === "Écrire sur vm-services et Serveur un ?" && await o.b("Créer un instantané et écrire").count() === 0);
  await o.poste("window.__poste.etat.actif = 'local'; window.__poste.etat.deux = null; window.__poste.dire()"); await o.pause(200); check("L'onglet change : la question tombe", await page.locator("#q").count() === 0 && (await o.recus(n)).length === 1);
  await page.locator(".ongs button", { hasText: "vm-services" }).click(); await o.pause(200); n = await o.nb(); await o.b("Arrêter", ".ges").click(); await o.pause(200); await o.b("Créer un instantané et écrire").click(); await o.pause(250);
  check("Un instantané, puis la commande écrite", o.S.dites().some((d) => d.quoi === "instantane" && d.machine === "vm-services" && typeof d.id === "string" && d.id !== "") && memes((await o.recus(n)).at(-1), { commande: "ecrire", nom: "vm-services", confirme: true, texte: "docker compose down" }));
  await page.evaluate("window.__poste.saisie = {}"); o.S.lent = 400; n = await o.nb(); await o.b("Arrêter", ".ges").click(); await o.pause(200); await o.b("Créer un instantané et écrire").click(); await page.keyboard.press("Escape"); await o.pause(700);
  check("Échap pendant l'instantané : la commande ne s'écrit pas, et la page le dit", (await o.recus(n)).length === 1 && (await page.locator(".ges").innerText()).includes("Instantané créé, commande non écrite"), [await o.recus(n), await page.locator(".ges").innerText()]);
  await o.fin("Deux");
});

partie("choix", async () => {
  const o = await ouvrir(), { page } = o; await o.r("Nouvel onglet").click(); await o.pause(250);
  check("Le « + » : les machines en cartes, le terminal caché", (await o.cadre()) === null && await page.locator(".chx button").count() === 9 + 3 + 1, await page.locator(".chx button").allInnerTexts());
  check("Une machine arrêtée est sombre", await page.locator(".chx .off", { hasText: "vm-atelier" }).count() === 1); await o.tient("choix"); await o.capture("terminal-choix");
  const n = await o.nb(); await page.locator(".chx button", { hasText: "vm-web" }).click(); await o.pose("après le choix"); check("Une carte ouvre son onglet", memes(await o.recus(n), [{ commande: "ouvrir", nom: "vm-web" }]));
  await o.r("Nouvel onglet").click(); await o.pause(); await page.keyboard.press("Escape"); await o.pose("Échap ferme le choix");
  await page.keyboard.press("Control+Tab"); await o.pause(); check("Ctrl+Tab passe à l'onglet suivant", await o.poste("window.__poste.etat.actif") === "local"); await page.keyboard.press("Control+Shift+Tab"); await o.pause(); check("Ctrl+Maj+Tab revient", await o.poste("window.__poste.etat.actif") === "vm-web");
  await page.keyboard.press("Control+-"); await page.keyboard.press("Control+0"); await o.pause(); check("Ctrl - et 0 changent la taille", memes(await o.poste("window.__poste.tailles"), [-1, 0]));
  await page.keyboard.press("F11"); await o.pose("plein écran"); check("F11 : le plein écran", await page.evaluate("document.body.classList.contains('plein')")); await o.poste("window.__pont.terminalRaccourci('fermer_plein')"); await o.pause(); check("Échap, donné par le terminal, en sort", !(await page.evaluate("document.body.classList.contains('plein')")));
  await o.changer("vm-web", { etat: "occupe" }); await o.r("Fermer l'onglet vm-web").click(); await o.pause(250); check("Fermer pendant une commande se confirme", (await page.locator("#q").innerText()).includes("Une commande est en cours")); await o.b("Fermer", "#q").click(); await o.pause(200); check("… puis ferme", !(await o.poste("window.__poste.etat.onglets.map(function (x) { return x.nom; })")).includes("vm-web"));
  // tout s'atteint au clavier
  await page.locator(".ongs button", { hasText: "vm-services" }).click(); await o.pause(300);
  await page.evaluate("document.querySelector('.ongs button').focus()"); const vus = new Set(); for (let i = 0; i < 90; i++) { await page.keyboard.press("Tab"); vus.add(await page.evaluate("(document.activeElement.getAttribute('aria-label') || document.activeElement.textContent || '').trim()")); }
  check("Tout s'atteint au clavier", ["Diviser", "Plein écran", "Démarrer", "compose.yaml164 o", "Envoyer un fichier", "Redémarrer taches"].every((x) => vus.has(x)), [...vus]);
  await o.fin("Choix");
});

partie("etats", async () => {
  const o = await ouvrir({ machines: [...MACHINES] }), { page } = o, bande = () => page.locator(".bande").innerText();
  const CAS = [["connexion", { lien: "connexion", etat: "inconnu" }, "Connexion en cours", ["Annuler"]], ["motdepasse", { lien: "connexion", motDePasse: true }, "Mot de passe demandé", ["Installer la clé"]], ["cle-absente", { lien: "ouverte", etat: "invite", motDePasse: false, cleAbsente: true }, "Clé absente", ["Installer la clé", ""]],
    ["perdue", { lien: "perdue", cleAbsente: false }, "Connexion perdue", ["Reconnecter"]], ["quittee", { lien: "terminee" }, "Session terminée", ["Reconnecter", "Fermer l'onglet"]], ["refusee", { lien: "refusee" }, "Connexion impossible", ["Reconnecter", "Vérifier la connexion"]], ["cle-refusee", { lien: "refusee", cleAbsente: true }, "Clé refusée", ["Installer la clé", "Reconnecter", "Vérifier la connexion"]],
    ["empreinte-changee", { lien: "cle_changee", cleAbsente: false }, "Danger", ["Reconnecter", "Vérifier la connexion"]], ["empreinte-inconnue", { lien: "cle_inconnue" }, "Première connexion", ["Accepter l'empreinte", "Fermer l'onglet"]]];
  for (const [nom, plus, dit, boutons] of CAS) { await o.changer("vm-services", plus); await o.pause(120); check("État " + nom + " : une phrase, un bouton", (await bande()).includes(dit) && memes((await page.locator(".bande button").allInnerTexts()).map((x) => x.trim()), boutons), [await bande(), await page.locator(".bande button").allInnerTexts()]); await o.pose(nom); await o.tient(nom); await o.capture("terminal-etat-" + nom); }
  const n = await o.nb(); await o.b("Accepter l'empreinte").click(); await o.pause(250); check("L'empreinte acceptée est celle qui était affichée", (await o.recus(n))[0].empreinte.startsWith("SHA256:aB3") && !(await page.locator(".bande").isVisible()));
  await o.changer("vm-services", { cleAbsente: true }); await o.b("Installer la clé").click(); await o.pause(250); check("Installer la clé : la commande attend dans Local", await o.poste("window.__poste.etat.actif") === "local" && (await page.locator(".ges").innerText()).includes("Commande écrite dans Local"));
  for (const a of ["desactive", "arrete", "refuse"]) { await o.poste((x) => { window.__poste.absent = x; window.__poste.dire(); }, a); await o.pause(200); check("igor-poste " + a + " : une phrase, la ligne, un bouton", await page.locator(".seul b").count() === 1 && await page.locator(".seul code").count() === 1 && await o.b("Vérifier de nouveau").count() === 1 && (await o.cadre()) === null); await o.tient(a); await o.capture("terminal-absent-" + a); }
  const p = await o.poste("window.__poste.prets"); await o.b("Vérifier de nouveau").click(); await o.pause(2700); check("« Vérifier de nouveau » demande, et répond", await o.poste("window.__poste.prets") > p && (await page.locator(".seul").innerText()).includes("aucun changement"));
  await o.poste("window.__poste.absent = null; window.__poste.dire()"); await o.pose("igor-poste revenu"); await o.fin("États");
  const v = await ouvrir({ ancien: true }); await v.pause(200); check("Une fenêtre plus ancienne le dit", (await v.page.locator(".seul").innerText()).includes("Fenêtre Homelab à mettre à jour")); await v.fin("Ancienne fenêtre");
});

partie("volet", async () => {
  for (const largeur of [1280, 1920]) {
    const o = await ouvrir({}, { width: largeur, height: largeur === 1280 ? 800 : 1080 }, "machines"), { page } = o; await o.pause(300);
    check("Sans terminal demandé, aucun terminal posé (" + largeur + ")", !(await o.cadre()));
    const avant = await o.poste("window.__poste.cadres.length"); await o.poste("window.IgorHomelab.term.ouvrirPour('h_0000000003')"); await o.pose("volet, " + largeur);
    check("Le volet : un seul placement, à la fin de son arrivée (" + largeur + ")", (await o.poste("window.__poste.cadres")).slice(avant).filter(Boolean).length === 1, (await o.poste("window.__poste.cadres")).slice(avant)); await o.tient("volet " + largeur); await o.capture("terminal-volet-" + largeur);
    await page.setViewportSize({ width: largeur - 140, height: 780 }); await o.pose("volet redimensionné, " + largeur);
    await o.poste("window.IgorHomelab.term.aider({ question: 'Pourquoi ce service redémarre ?' })"); await o.pause(500); check("Igor se pose à côté du volet", await page.locator(".a-cote .mu").count() === 1); await o.tient("volet et Igor " + largeur); await o.capture("terminal-volet-igor-" + largeur);
    await o.r("Agrandir").click(); await o.pose("agrandi, " + largeur); check("Agrandir mène à l'onglet Terminal", await o.poste("window.IgorHomelab.etat.onglet") === "terminal");
    await o.poste("window.IgorHomelab.ouvrir('machines')"); await o.pause(300); check("Quitter l'onglet cache le terminal", (await o.cadre()) === null);
    await o.poste("window.IgorHomelab.term.ouvrirPour('opn')"); await o.pose("OPNsense, " + largeur); check("OPNsense a son terminal", await o.poste("window.__poste.etat.actif") === "opnsense"); await o.r("Fermer").first().click(); await o.pause(200); check("Fermer cache tout", (await o.cadre()) === null && await page.locator(".volet").count() === 0);
    await o.fin("Volet " + largeur);
  }
});

partie("plein", async () => {
  for (const [largeur, hauteur] of [[1440, 900], [1920, 1080], [1280, 720]]) {
    const o = await ouvrir({}, { width: largeur, height: hauteur }); await o.r("Plein écran").click(); await o.pose("plein écran, " + largeur); await o.tient("plein écran " + largeur);
    check("À gauche du plein écran : Internet et les machines", await o.page.locator(".mais .carte").count() === 2 && await o.page.locator(".mais .l").count() >= 9); await o.capture("terminal-plein-" + largeur);
    if (largeur === 1440) { const n = await o.nb(); await o.page.locator(".mais .l", { hasText: "vm-sauvegarde" }).click(); await o.pause(300); check("Une machine sans terminal y ouvre le formulaire", await o.page.locator("#q .formu").count() === 1 && (await o.cadre()) === null && (await o.recus(n)).length === 0); await o.page.keyboard.press("Escape"); await o.pose("formulaire fermé"); }
    await o.fin("Plein écran " + largeur);
  }
});

partie("inconnue", async () => {
  const o = await ouvrir({}, undefined, "machines"), { page } = o; await o.pause(300); await o.poste("window.__poste.pause = 60; window.IgorHomelab.term.ouvrirPour('h_0000000010', 'pveversion')"); await o.pause(300);
  const v = await page.locator("#q .formu input").evaluateAll((l) => l.map((x) => x.value));
  check("Une machine inconnue : le formulaire, prérempli de ce qu'Igor sait", memes(v, ["Serveur deux", "192.0.2.3", "root", "22", "8006"]), v); await o.tient("formulaire"); await o.capture("config-dialogue");
  let n = await o.nb(); await o.b("Essayer", "#q").click(); await o.pause(100); check("L'essai se voit étape par étape", await page.locator("#q .etp").count() === 5 && await page.locator("#q .etp.encours").count() >= 1 && await o.b("Arrêter l'essai").count() === 1); await o.pause(700); check("… jusqu'au bout", await page.locator("#q .etp.ok").count() === 5 && (await page.locator("#q").innerText()).includes("Connexion possible")); await o.capture("config-dialogue-reussi"); await o.tient("essai réussi");
  await o.b("Enregistrer", "#q").click(); await o.pose("terminal après l'enregistrement");
  const r = await o.recus(n); check("Essayer, enregistrer, ouvrir, puis la commande demandée", memes(r.map((q) => q.commande), ["essayer", "machine_ecrire", "ouvrir", "ecrire"]) && r[1].machine.igor === "h_0000000010" && r[1].machine.utilisateur === "root" && !("nom" in r[1].machine) && r[3].texte === "pveversion", r);
  await o.poste("window.IgorHomelab.term.aider({ question: 'Pourquoi ?', element: 'h_0000000009' })"); await o.pause(300); check("Demander à Igor sur une machine sans terminal : le formulaire d'abord", await page.locator("#q .formu").count() === 1 && o.S.dites().length === 0);
  await page.locator("#q .formu input").nth(2).fill("admin"); await o.b("Enregistrer", "#q").click(); await o.pause(500); check("… puis la question, sur elle", o.S.dites().length === 1 && o.S.dites()[0].machine === "vm-sauvegarde" && await o.poste("window.__poste.etat.actif") === "vm-sauvegarde", o.S.dites());
  // sans adresse ni compte : la raison, à sa place
  await o.poste("window.IgorHomelab.term.ouvrirPour('h_0000000011')"); await o.pause(300); n = await o.nb(); await o.b("Enregistrer", "#q").click(); await o.pause(); check("Une saisie incomplète dit ce qui manque, et y va", (await page.locator("#q .rge").first().innerText()) === "Adresse à indiquer" && await page.evaluate("document.activeElement.classList.contains('faux')") && (await o.recus(n)).length === 0);
  await o.fin("Machine inconnue");
});

partie("config", async () => {
  const o = await ouvrir({}, undefined, "config"), { page } = o; await o.pause(300);
  check("La configuration : les machines, celles à ajouter, les clés par leur nom", await page.locator(".conf .li2").count() === 9 && await page.locator(".aj").count() === 3 && (await page.locator(".fiche-t").innerText()).includes("id_ed25519"), await page.locator(".aj").allInnerTexts()); check("Aucun terminal sur cette page", !(await o.cadre())); await o.tient("configuration"); await o.capture("config-page");
  check("Aucune clé privée ni aucun secret demandé", await page.locator("input[type=password], textarea").count() === 0);
  await o.poste(() => { window.__poste.essai = (q) => ({ "vm-cartes": { etape: "port", code: "port_ferme" }, "vm-musique": { etape: "cle", code: "cle_refusee" }, "vm-web": { etape: "empreinte", code: "empreinte_changee" }, "vm-filtre": { etape: "empreinte", code: "empreinte_inconnue", plus: { empreinte: "SHA256:" + "aB3".repeat(14) + "x", genre: "ed25519" } } })[q.nom]; });
  await o.b("Tout essayer").click(); await o.pause(1200); const t = await page.locator(".conf").innerText(); check("Tout essayer : chaque machine dit où elle en est", ["Prête", "SSH désactivé", "Clé à installer", "Empreinte modifiée", "Empreinte à accepter"].every((x) => t.includes(x)), t); await o.capture("config-tout-essaye");
  const ligne = (x) => page.locator(".conf .li2", { hasText: x });
  await ligne("vm-cartes").click(); await o.pause(200); check("Port fermé : la marche à suivre par système", await page.locator(".marche .seg button").count() === 3 && await o.b("Corriger le port").count() === 1); await o.b("OPNsense", ".marche").click(); await o.tient("port fermé"); await o.capture("config-port-ferme");
  await ligne("vm-web").click(); await o.pause(200); check("Empreinte changée : le danger, aucun bouton pour l'accepter", (await page.locator(".remede").innerText()).startsWith("Danger") && await o.b("Accepter l'empreinte").count() === 0); await o.capture("config-empreinte-changee");
  await ligne("vm-filtre").click(); await o.pause(200); let n = await o.nb(); await o.b("Accepter l'empreinte").click(); await o.pause(400); check("Empreinte inconnue : affichée, acceptée, l'essai repart", memes((await o.recus(n)).map((q) => q.commande), ["cle_accepter", "essayer"]) && (await page.locator(".fiche-t").innerText()).includes("Connexion possible")); await o.capture("config-machine");
  await ligne("Serveur un").click(); await o.pause(200); check("Une machine de NixOS s'essaie, ne se modifie pas", await page.locator(".formu input:not(:disabled)").count() === 0 && await o.b("Essayer", ".fiche-t").count() === 1 && await o.b("Retirer", ".fiche-t").count() === 0); await o.capture("config-nixos");
  await ligne("ct-dns").click(); await o.pause(200); n = await o.nb(); await page.locator(".formu input").first().fill("Le DNS"); await o.poste("window.__poste.dire()"); await o.pause(200); check("Un nouvel état n'efface pas une saisie", (await page.locator(".formu input").first().inputValue()) === "Le DNS"); await o.b("Enregistrer", ".fiche-t").click(); await o.pause(300);
  const e = (await o.recus(n))[0]; check("Modifier garde le nom et dit l'ancien", e.commande === "machine_ecrire" && e.ancien === "ct-dns" && e.machine.nom === "ct-dns" && e.machine.titre === "Le DNS", e);
  await o.b("Retirer", ".fiche-t").click(); await o.pause(200); check("Retirer se confirme", (await page.locator("#q").innerText()).includes("Aucun changement sur la machine")); await o.b("Retirer", "#q").click(); await o.pause(300); check("… et la retire", await page.locator(".conf .li2").count() === 8);
  n = await o.nb(); await page.locator(".aj", { hasText: "Serveur deux" }).locator(".b").click(); await o.pause(500); check("Ajouter en un clic : enregistrée puis essayée", memes((await o.recus(n)).map((q) => q.commande), ["machine_ecrire", "essayer"]));
  await o.b("Tout sélectionner").click(); await o.pause(250); check("Plusieurs à la fois : ce qui manque est demandé une fois", (await page.locator(".fiche-t h3").innerText()).includes("à ajouter") && await page.locator(".fiche-t input").count() >= 1); await o.tient("ajout groupé"); await o.capture("config-plusieurs");
  n = await o.nb(); for (const x of await page.locator(".fiche-t input").all()) await x.fill((await x.getAttribute("aria-label")).startsWith("Adresse") ? "192.0.2.99" : "admin"); await o.b("Ajouter et essayer").click(); await o.pause(900); const g = (await o.recus(n)).map((q) => q.commande); check("… toutes ajoutées, toutes essayées", g.filter((x) => x === "machine_ecrire").length >= 2 && g.filter((x) => x === "essayer").length === g.filter((x) => x === "machine_ecrire").length, g);
  await o.fin("Configuration");
  const v = await ouvrir({ vide: true, machines: [] }, undefined, "config"); await v.poste("window.__poste.cles = { ok: true, cles: [], agent: false }"); await v.pause(200); await v.poste("window.IgorHomelab.ouvrir('config')"); await v.pause(300); check("Au premier jour : une phrase et un bouton", (await v.page.locator(".conf").innerText()).includes("Aucune machine enregistrée") && await v.page.locator(".aj").count() > 5); await v.tient("premier jour"); await v.capture("config-vide"); await v.poste("window.__poste.absent = 'desactive'; window.__poste.dire()"); await v.pause(200); check("igor-poste désactivé : la ligne à écrire", (await v.page.locator(".plein-c").innerText()).includes("igor.poste.enable = true;")); await v.capture("config-desactive"); await v.fin("Premier jour");
  for (const [code, etape, bouton, ecrit] of [["cle_protegee", "cle", "Écrire la commande dans Local", "ssh-add ~/.ssh/id_ed25519"], ["cle_absente", "cle", "Créer une clé SSH dans Local", "ssh-keygen -t ed25519"], ["adresse_inconnue", "adresse", "Corriger l'adresse"], ["port_muet", "port", "Essayer de nouveau"], ["pas_ssh", "port", "Corriger le port"], ["cle_refusee", "cle", "Installer la clé"]]) {
    const w = await ouvrir({}, undefined, "config"); await w.poste(([c, s]) => { window.__poste.essai = { etape: s, code: c }; }, [code, etape]); await w.page.locator(".conf .li2", { hasText: "vm-services" }).click(); await w.b("Essayer", ".fiche-t").click(); await w.pause(300);
    check("Échec " + code + " : son bouton corrige", await w.b(bouton, ".remede").count() === 1, await w.page.locator(".fiche-t").innerText()); await w.tient(code); await w.capture("config-" + code.replace("_", "-")); await w.b(bouton, ".remede").click(); await w.pause(400); if (ecrit) check("… " + ecrit + " attend dans Local", await w.poste("window.__poste.saisie.local") === ecrit); await w.fin(code);
  }
});

partie("igor", async () => {
  const o = await ouvrir(), { page } = o; await o.b("Igor", ".ong").click(); await o.pause(300); check("Igor à côté : aucun accès, les procédures", (await page.locator(".fiche-t").innerText()).includes("Aucun accès aux machines") && await page.locator(".fiche-t .l").count() === 2); await o.capture("terminal-igor-vide");
  check("Ouvrir Igor n'envoie rien des machines", o.S.dites().length === 0);
  await page.locator(".join").click(); await o.pause(200); check("La sortie jointe se lit AVANT l'envoi, masquée", (await page.locator(".envoi pre").innerText()).includes("MOT=[masqué]") && (await page.locator(".envoi").innerText()).includes("1 valeur masquée") && o.S.dites().length === 0); await o.tient("sortie jointe"); await o.capture("terminal-igor-joindre");
  await page.locator(".ib input").fill("Le service redémarre sans arrêt"); await page.keyboard.press("Enter"); await o.pause(300);
  const d = o.S.dites()[0]; check("La question part avec la sortie montrée, et rien d'autre", memes(Object.keys(d).sort(), ["commande", "fil", "machine", "question", "quoi", "sorties", "systeme"]) && memes(d.sorties, [{ commande: "docker compose up -d", texte: "Conteneur démarré\nMOT=[masqué]" }]) && d.machine === "vm-services", d);
  let n = await o.nb(); await page.locator(".et .b").first().click(); await o.pause(); check("Une étape s'écrit, ne part pas", memes((await o.recus(n)).map((q) => q.commande), ["ecrire"])); await o.capture("terminal-igor"); await o.tient("Igor");
  await o.poste("window.__poste.entree()"); await o.pause(200); check("Entrée appuyée : l'étape est « Exécutée »", (await page.locator(".et.fait").innerText()).includes("Exécutée"));
  for (let i = 0; i < 2; i++) { await page.locator(".et:not(.fait) .b").first().click(); await o.pause(); await o.poste("window.__poste.entree()"); await o.pause(200); }
  await o.b("Enregistrer la procédure").click(); await o.pause(300); check("Une suite réussie s'enregistre", o.S.procedures.at(-1).etapes.length === 3); await o.capture("terminal-igor-fini");
  await o.poste("window.__poste.sortie = { ok: true, commande: null, texte: 'quelque chose', lignes: 1, masquees: 0, tronquee: false, confidentielle: false, inconnue: true, rang: 9 }"); await o.poste("window.__poste.entree()"); await o.pause(); await page.locator(".join").first().click(); await o.pause(200); check("Une sortie inconnue demande un clic de plus", await o.b("Autoriser l'envoi à Igor").count() === 1); await o.capture("terminal-igor-inconnue");
  await page.locator(".ib input").fill("Et maintenant ?"); await page.keyboard.press("Enter"); await o.pause(300); check("… sans lui, elle ne part pas", o.S.dites().filter((x) => x.quoi === "aide").at(-1).sorties.length === 0);
  await o.poste("window.__poste.sortie = { ok: true, commande: 'cat cle.pem', texte: '', lignes: 0, masquees: 0, tronquee: false, confidentielle: true, inconnue: false, rang: 9 }"); await page.locator(".join").first().click(); await o.pause(200); check("Une sortie confidentielle ne peut pas partir", (await page.locator(".envoi").innerText()).includes("ne part pas") && await o.b("Autoriser l'envoi à Igor").count() === 0);
  o.S.aideErreur = "igor_indisponible"; await page.locator(".ib input").fill("Encore"); await page.keyboard.press("Enter"); await o.pause(300); check("Igor hors ligne : dit, avec « Réessayer »", (await page.locator(".mi.rge").innerText()) === "Igor est hors ligne" && await o.b("Réessayer", ".fiche-t").count() === 1, await page.locator(".fiche-t").innerText());
  await o.poste("window.__pont.session(true)"); await o.pause(200); await o.poste("window.__pont.session(false); window.__pont.pret()"); await o.pause(300); check("L'écran fermé efface la conversation", await page.locator(".mu").count() === 0); await o.fin("Igor");
});

// Au repos, la page ne bouge plus : ni attribut réécrit, ni recherche de ce qui couvre le terminal.
partie("repos", async () => {
  for (const quoi of ["terminal visible", "terminal couvert"]) {
    const o = await ouvrir(); await o.pause(600); if (quoi === "terminal couvert") await o.poste("window.IgorHomelab.term.recouvert(true)"); await o.pause(500);
    const v = await o.poste(async () => { let mutations = 0, regards = 0; const vrai = document.elementFromPoint, m = new MutationObserver((l) => { mutations += l.length; }); document.elementFromPoint = function (...a) { regards++; return vrai.apply(document, a); }; m.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "style"] }); await new Promise((r) => setTimeout(r, 2000)); m.disconnect(); document.elementFromPoint = vrai; return { mutations, regards }; });
    check("Au repos, rien ne tourne (" + quoi + ")", v.mutations === 0 && v.regards === 0, v); await o.fin("Repos");
  }
});

// Un essai ne vaut que pour ce qui a été essayé.
partie("perime", async () => {
  const o = await ouvrir({}, undefined, "config"), { page } = o, ligne = (x) => page.locator(".conf .li2", { hasText: x }), adresse = page.locator(".formu input").nth(1), dit = () => page.locator(".fiche-t").innerText(); await o.pause(300);
  await ligne("ct-dns").click(); await o.pause(200); await o.b("Essayer", ".fiche-t").click(); await o.pause(300); check("Essai réussi : la machine est prête", (await ligne("ct-dns").innerText()).includes("Prête") && (await dit()).includes("Connexion possible"));
  await adresse.fill("192.0.2.77"); await o.pause(); check("Adresse changée après l'essai : le résultat s'efface", !(await dit()).includes("Connexion possible"));
  await o.b("Enregistrer", ".fiche-t").click(); await o.pause(400); check("… et la machine enregistrée reste à essayer", (await ligne("ct-dns").innerText()).includes("À essayer") && (await ligne("ct-dns").innerText()).includes("192.0.2.77"), await ligne("ct-dns").innerText());
  await o.poste("window.__poste.pause = 80"); await o.b("Essayer", ".fiche-t").click(); await o.pause(120); let arrets = await o.poste("window.__poste.arrets.length"); await adresse.fill("192.0.2.78"); await o.pause(700);
  check("Adresse changée pendant l'essai : il s'arrête et ne dit plus rien", (await o.poste("window.__poste.arrets.length")) === arrets + 1 && !(await dit()).includes("Connexion possible") && await page.locator(".etp").count() === 0 && await o.b("Essayer", ".fiche-t").count() === 1, await dit());
  await o.b("Enregistrer", ".fiche-t").click(); await o.pause(400); check("… et rien n'est dit prêt", (await ligne("ct-dns").innerText()).includes("À essayer"), await ligne("ct-dns").innerText());
  await o.b("Essayer", ".fiche-t").click(); await o.pause(700); await page.locator(".formu input").first().fill("Le DNS"); await o.pause(); check("Un nom changé n'efface pas l'essai", (await dit()).includes("Connexion possible")); await o.b("Enregistrer", ".fiche-t").click(); await o.pause(300); check("… qui reste acquis une fois enregistré", (await ligne("Le DNS").innerText()).includes("Prête"));
  // le formulaire quitté : l'essai s'arrête avec lui
  await o.b("Essayer", ".fiche-t").click(); await o.pause(120); arrets = await o.poste("window.__poste.arrets.length"); await ligne("vm-atelier").click(); await o.pause(700); check("Une autre machine choisie : l'essai en cours s'arrête", (await o.poste("window.__poste.arrets.length")) === arrets + 1 && (await ligne("Le DNS").innerText()).includes("À essayer"), await ligne("Le DNS").innerText());
  await o.b("Essayer", ".fiche-t").click(); await o.pause(120); arrets = await o.poste("window.__poste.arrets.length"); await o.poste("window.IgorHomelab.ouvrir('machines')"); await o.pause(200); check("La page quittée : l'essai en cours s'arrête", (await o.poste("window.__poste.arrets.length")) === arrets + 1);
  await o.poste("window.IgorHomelab.term.ouvrirPour('h_0000000010')"); await o.pause(300); await o.b("Essayer", "#q").click(); await o.pause(120); arrets = await o.poste("window.__poste.arrets.length"); await page.keyboard.press("Escape"); await o.pause(200); check("Le dialogue fermé par Échap : l'essai en cours s'arrête", await page.locator("#q").count() === 0 && (await o.poste("window.__poste.arrets.length")) === arrets + 1);
  // « Tout essayer » n'appartient à aucun formulaire
  await o.poste("window.IgorHomelab.ouvrir('config')"); await o.pause(300); await o.b("Tout essayer").click(); await o.pause(100); arrets = await o.poste("window.__poste.arrets.length"); await ligne("vm-services").click(); await o.pause(100); await ligne("vm-web").click(); await o.pause(2200); check("« Tout essayer » continue quand on passe d'une machine à l'autre", (await o.poste("window.__poste.arrets.length")) === arrets && await page.locator(".conf .li2", { hasText: /Prête|Connectée/ }).count() === 9 && (await dit()).includes("Connexion possible"), await page.locator(".conf").innerText());
  // un double clic n'ajoute qu'une fois
  await o.poste("window.__poste.pause = 5"); let n = await o.nb(); await page.locator(".aj", { hasText: "Serveur deux" }).locator(".b").evaluate((b) => { b.click(); b.click(); }); await o.pause(400); check("Double clic sur « Ajouter » : une seule machine, aucune erreur", (await o.recus(n)).filter((q) => q.commande === "machine_ecrire").length === 1, await o.recus(n));
  await page.locator(".formu input").first().fill("Serveur bis"); n = await o.nb(); await o.b("Enregistrer", ".fiche-t").evaluate((b) => { b.click(); b.click(); }); await o.pause(400); check("Double clic sur « Enregistrer » : un seul envoi", (await o.recus(n)).filter((q) => q.commande === "machine_ecrire").length === 1);
  await o.fin("Essai périmé");
});

// Depuis la Configuration, ce que la recherche ouvre se voit.
partie("depuis-config", async () => {
  for (const [sorte, vu] of [["vm-cartes", ".trou"], ["Local", ".trou"], ["Ajouter un disque", ".trou"]]) {
    const o = await ouvrir(), { page } = o; await o.poste("window.IgorHomelab.term.igor = true; window.IgorHomelab.term.dessiner()"); await o.pause(200); await o.poste("window.IgorHomelab.term.igor = false; window.IgorHomelab.ouvrir('config')"); await o.pause(300);
    await o.poste((x) => window.IgorHomelab.term.rechercher(x).filter((l) => l.nom === x)[0].action(), sorte); await o.pause(500);
    check("Depuis la Configuration, « " + sorte + " » ouvre l'onglet Terminal", await o.poste("window.IgorHomelab.etat.onglet") === "terminal" && await page.locator(vu).count() === 1 && !!(await o.cadre()), await o.poste("window.IgorHomelab.etat.onglet"));
    if (sorte === "Ajouter un disque") check("… avec la procédure", (await page.locator(".fiche-t").innerText()).includes("sudo mount /dev/sdb1 /mnt")); await o.fin(sorte);
  }
});

// Ce qu'on demande à Igor ne se perd pas, et ce qui part se voit.
partie("renvoi", async () => {
  const o = await ouvrir(), { page } = o, aides = () => o.S.dites().filter((x) => x.quoi === "aide"); await o.b("Igor", ".ong").click(); await o.pause(300);
  check("Ce qui part avec la question est écrit avant l'envoi", (await page.locator(".ib .avec").innerText()) === "Envoyé avec : vm-services, Debian 13");
  o.S.aideErreur = "igor_indisponible"; await page.locator(".join").click(); await o.pause(200); await page.locator(".ib input").fill("Pourquoi ?"); await page.keyboard.press("Enter"); await o.pause(300);
  check("Envoi raté : la question et sa sortie restent visibles", await page.locator(".mu").count() === 1 && (await page.locator(".fiche-t .mj").first().innerText()).includes("docker compose up -d") && await page.locator(".join").count() === 1);
  o.S.aideErreur = null; await page.locator(".ib input").fill("Brouillon"); await o.b("Réessayer", ".fiche-t").click(); await o.pause(300); const l = aides(); check("« Réessayer » renvoie la même question avec sa sortie", l.length === 2 && memes(l[1], l[0]) && l[1].sorties.length === 1 && await page.locator(".mu").count() === 1, l);
  check("… sans effacer ce qui s'écrivait ; la sortie partie ne se propose plus", (await page.locator(".ib input").inputValue()) === "Brouillon" && await page.locator(".join").count() === 0); check("Le titre et le système envoyés sont ceux qui sont écrits", (await page.locator(".ib .avec").innerText()) === "Envoyé avec : " + l[1].machine + ", " + l[1].systeme);
  // une question pendant une réponse
  await page.locator(".ib input").fill(""); o.S.aideLent = 700; await page.locator(".ib input").fill("Première"); await page.keyboard.press("Enter"); await o.pause(100); await o.poste("window.IgorHomelab.term.aider({ question: 'Deuxième', element: 'h_0000000002' })"); await o.pause(200);
  check("Une question pendant une réponse : dans le champ, et c'est dit", (await page.locator(".ib input").inputValue()) === "Deuxième" && (await page.locator(".ges").innerText()).includes("Réponse d'Igor en cours") && aides().length === 3, [await page.locator(".ib input").inputValue(), await page.locator(".ges").innerText()]);
  await o.pause(800); check("… elle y reste après la réponse", (await page.locator(".ib input").inputValue()) === "Deuxième" && !(await page.locator(".ges").innerText()).includes("Réponse d'Igor en cours")); await o.capture("terminal-igor-attente"); await page.locator(".ib input").focus(); o.S.aideLent = 0; await page.keyboard.press("Enter"); await o.pause(300); check("… et part ensuite", aides().at(-1).question === "Deuxième");
  // une étape qui échoue n'est pas « Exécutée »
  const etapes = page.locator(".ets").last().locator(".et"); await etapes.nth(0).locator(".b").click(); await o.pause(); await o.poste("window.__poste.entree(1)"); await o.pause(200);
  check("Étape finie en erreur : « Échec », et elle peut se réécrire", (await etapes.nth(0).innerText()).includes("Échec") && !(await etapes.nth(0).innerText()).includes("Exécutée") && await etapes.nth(0).locator(".b").count() === 1, await etapes.nth(0).innerText()); await o.capture("terminal-igor-echec");
  await etapes.nth(0).locator(".b").click(); await o.pause(); await o.poste("window.__poste.entree(130)"); await o.pause(200); check("… interrompue : dite telle", (await etapes.nth(0).innerText()).includes("Interrompue"));
  await etapes.nth(0).locator(".b").click(); await o.pause(); await o.poste("window.__poste.entree(null)"); await o.pause(200); check("… sans résultat connu : dit tel", (await etapes.nth(0).innerText()).includes("Résultat inconnu"));
  for (let i = 0; i < 3; i++) { await etapes.nth(i).locator(".b").click(); await o.pause(); await o.poste("window.__poste.entree()"); await o.pause(200); } check("… réussie : « Exécutée »", (await etapes.nth(0).innerText()).includes("Exécutée"));
  await o.b("Enregistrer la procédure").evaluate((b) => { b.click(); b.click(); }); await o.pause(300); check("Double clic sur « Enregistrer la procédure » : une seule", o.S.dites().filter((x) => x.quoi === "procedure_ajouter").length === 1);
  await o.poste("window.IgorHomelab.term.aider({ question: 'Et ici ?', element: 'h_0000000003' })"); await o.pause(500); const der = aides().at(-1); check("Partie avant que le système soit connu : la question dit ce qui est parti avec elle", (await page.locator(".mu + .avec").innerText()) === "Envoyé avec : " + der.machine + ", " + der.systeme && (await page.locator(".ib .avec").innerText()) === "Envoyé avec : vm-cartes, Debian 13", der);
  await o.fin("Renvoi");
});

partie("tunnel", async () => {
  const o = await ouvrir(), { page } = o; await o.r("Plein écran").click(); await o.pause(300);
  for (const [etat, debit, mot] of [["off", null, "Arrêté"], ["lent", null, "Lente"], ["on", null, "En marche"], ["inconnu", null, ""]]) {
    await o.poste(([e, d]) => { const h = window.IgorHomelab.etat.h, t = h.passerelles.find((p) => p.genre === "tunnel"); t.etat = e; t.debit = d; window.IgorHomelab.term.dessiner(); }, [etat, debit]); await o.pause(100);
    const dit = await page.locator(".mais .carte").first().locator(".l .v").allInnerTexts(); check("Tunnel " + etat + " : « " + mot + " »", (dit[0] || "") === mot, dit);
  }
  await o.fin("Tunnel");
});

partie("hostile", async () => {
  const o = await ouvrir(), { page } = o; await o.poste("window.__poste.etat.machines[0].titre = '<b onclick=alert(1)>x</b>'; window.__poste.etat.onglets[1].titre = '<b onclick=alert(1)>x</b>'; window.__poste.changer('vm-services', { dossier: '/hostile', conteneurs: [{ nom: '<img src=x>', marche: true }], derniere: { rang: 7, commande: '<script>1</script>', code: 0 } })"); await o.pause(400);
  const n = await page.evaluate("document.querySelectorAll('.hT img, .hT script, .hT [onclick], .hT iframe, .hT a').length"); check("Un nom retourné par un signe invisible se voit", (await page.locator(".fics").innerText()).includes("\ufffdgpj.exe")); check("Des noms hostiles restent du texte", n === 0 && await page.locator(".fics button").count() === 6, n);
  await page.locator(".fics button", { hasText: "fausse" }).click(); await o.pause(); check("Un nom illisible ne s'utilise pas, et le dit", (await page.locator(".ges").innerText()).includes("Nom de fichier non lisible"));
  await page.locator(".fics button", { hasText: "onerror" }).click(); await o.pause(200); check("Un contenu hostile reste du texte", (await page.locator(".ape pre").innerText()).includes("<script>") && !(await page.evaluate("window.__pirate"))); await o.tient("noms hostiles"); await o.capture("terminal-hostile"); await o.fin("Hostile");
});

partie("tailles", async () => {
  for (const [l, h] of [[1100, 760], [720, 900], [2560, 1440]]) { const o = await ouvrir({}, { width: l, height: h }); await o.pose("onglet, " + l); await o.tient("onglet " + l); await o.capture("terminal-" + l); await o.poste("window.IgorHomelab.ouvrir('config')"); await o.pause(300); await o.tient("configuration " + l); await o.capture("config-" + l); await o.fin("Taille " + l); }
});

for (const [nom, f] of PARTIES) if (!process.env.IGOR_SEUL || process.env.IGOR_SEUL.split(",").some((x) => nom.includes(x))) { console.log("— " + nom); try { await f(); } catch (e) { check(nom + " va jusqu'au bout", false, String(e).slice(0, 400)); } }
await navigateur.close(); console.log(passe + " passés, " + rate + " ratés"); process.exit(rate ? 1 : 0);
