// Essai des pièces d'Igor dans un fil du site (public/site/fils.html) : la vraie page, le vrai fils.js et le
// vrai paquet de cartes (chargé seulement quand une réponse a une composition) ; le site est simulé.
//   node cards/test/fils-pieces.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { playwright, check, bilan, attendre, SORTIE } from "./toile-banc.mjs";

const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.resolve(ici, "../..");
const PUBLIC = path.join(racine, "server/src/home-mind-server/public/site");
const CARTES = path.join(racine, "nives/rootfs/opt/nives/frontend/igor-wall.js");
const ORIGINE = "http://site.test";
const ID = "11111111-2222-4333-8444-555555555555";
const J = (c) => c.padEnd(22, "A").slice(0, 22);

const composition = { v: 1, phrase: "Quelle lampe ?", question: "pF000000001", pieces: [
  { id: "pF000000001", type: "question", sorte: "question", ref: { question: "Quelle lampe ?", choix: [{ texte: "Salon" }, { texte: "Cuisine" }] }, donnees: {}, vit_jusqua: Date.now() + 60000 },
  { id: "pF000000002", type: "appareils", sorte: "native", titre: "Lumières", ref: {}, donnees: { appareils: [{ entite: "light.salon", nom: "Salon", etat: "off", domaine: "light", jeton: J("Salon") }] } }],
  suite: [{ id: "b1", libelle: "Et la cuisine ?", genre: "demande", texte: "Et la cuisine ?" }] };
const site = { messages: [{ id: "m1", role: "user", texte: "Allume une lampe", a: Date.now() - 60000 }, { id: "m2", role: "assistant", texte: "Laquelle ?", a: Date.now() - 50000, composition }], envois: [], agirs: [], cartes: 0, erreurs: 0 };

const { chromium } = playwright();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (e) => { console.log("ERREUR DE LA PAGE : " + e.message); site.erreurs++; });
await page.route(ORIGINE + "/**", async (route) => {
  const url = new URL(route.request().url()), p = url.pathname, m = route.request().method();
  const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  if (p === "/site/fils") return route.fulfill({ contentType: "text/html", body: readFileSync(path.join(PUBLIC, "fils.html"), "utf8") });
  if (p === "/site/fils.js") return route.fulfill({ contentType: "text/javascript", body: readFileSync(path.join(PUBLIC, "fils.js"), "utf8") });
  if (p === "/site/nives_static/igor-wall.js") { site.cartes++; return route.fulfill({ contentType: "text/javascript", body: readFileSync(CARTES, "utf8") }); }
  if (p === "/site/api/me") return json({ user: "essai", name: "Essai", role: "famille", talk: true });
  if (p === "/site/api/fils/modeles") return json({ error: "non" }, 403);
  if (p === "/site/api/fils/projets") return json({ projets: [] });
  if (p === "/site/api/fils" && m === "GET") return json({ fils: [{ id: ID, titre: "Lampes", modifie: Date.now(), a: Date.now(), mode: "fil", memoire: "partagee", epingle: false, enCours: false }] });
  if (p === `/site/api/fils/${ID}` && m === "GET") return json({ id: ID, titre: "Lampes", mode: "fil", memoire: "partagee", epingle: false, enCours: false, messages: site.messages });
  if (p === `/site/api/fils/${ID}/message` && m === "POST") {
    site.envois.push([JSON.parse(route.request().postData() || "{}"), route.request().headers()]);
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: 'data: {"type":"fin"}\n\n' });
  }
  if (p === "/site/api/pieces/agir" && m === "POST") {
    site.agirs.push([JSON.parse(route.request().postData() || "{}"), route.request().headers()["x-igor-site"]]);
    return json({ ok: true, etats: [{ entite: "light.salon", etat: "on" }] });
  }
  if (p.startsWith("/site/api/")) return json({}, 200);
  return route.fulfill({ status: 404, body: "" });
});
await page.goto(ORIGINE + "/site/fils?fil=" + ID);
const pret = await attendre(page, () => { const c = document.querySelector("igor-composition"); return !!(c && c.shadowRoot && c.shadowRoot.querySelectorAll(".cadre").length === 2); }, 8000);
check("fil : la composition de la réponse est dessinée (2 cadres)", pret);
check("fil : le paquet de cartes est chargé une fois, à la demande", site.cartes === 1);
const dans = (f) => page.evaluate(new Function("return (" + f + ")(document.querySelector('igor-composition').shadowRoot)"));
check("fil : étiquettes question et native", (await dans("(r) => [...r.querySelectorAll('.badge')].map((b) => b.textContent).join(',')")) === "question,native");
// L'appareil ⚡ : /site/api/pieces/agir avec X-Igor-Site.
await page.evaluate(() => document.querySelector("igor-composition").shadowRoot.querySelector(".cadre[data-type=appareils] igor-piece-appareils").shadowRoot.querySelector("button").click());
await page.waitForTimeout(500);
check("fil : un appareil touché passe par /site/api/pieces/agir {jeton}", site.agirs.length === 1 && site.agirs[0][0].jeton === J("Salon") && site.agirs[0][1] === "1");
check("fil : l'état relu s'affiche (allumé)", (await dans("(r) => r.querySelector('igor-piece-appareils').shadowRoot.querySelector('button').textContent")) === "allumé");
await page.screenshot({ path: path.join(SORTIE, "pieces-fil.png") });
// Le choix de la question part comme le message suivant, avec X-Igor-Pieces.
await page.evaluate(() => [...document.querySelector("igor-composition").shadowRoot.querySelector("igor-piece-question").shadowRoot.querySelectorAll(".choix button")].find((b) => b.textContent === "Cuisine").click());
await page.waitForTimeout(800);
const [corps, entetes] = site.envois[0] || [{}, {}];
check("fil : toucher « Cuisine » envoie « Cuisine »", corps.texte === "Cuisine");
check("fil : le message annonce X-Igor-Pieces", String(entetes["x-igor-pieces"] || "").split(",").includes("question"));
check("fil : aucune erreur de la page", site.erreurs === 0);
await browser.close();
process.exit(bilan() ? 1 : 0);
