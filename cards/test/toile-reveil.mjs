// Le réveil sur le mur (0.90.3) : la prochaine sonnerie sur l'Accueil, la fenêtre de réglage (heure, jours,
// activation), la sonnerie en grand avec Répéter / Arrêter sans confirmation, et rien sans réveil.
//   node cards/test/toile-reveil.mjs     (captures reveil-*.png dans cards/test/sortie/)
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const demain = () => { const d = new Date(Date.now() + 86400000); d.setHours(6, 30, 0, 0); return d.toISOString(); };
let R = null; // la vue du réveil, comme la rend GET /toile/accueil
const jetons = () => ({ actif: "A".repeat(22), heure: "H".repeat(22), repeter: "R".repeat(22), arreter: "S".repeat(22) });
const jourJ = (n, nom, on) => ({ j: n, nom, on, jeton: n.slice(0, 1).repeat(22) });
const neuf = () => ({ nom: "Matin", actif: true, heure: "06:30", prochain: demain(), sonne: false, jours: [jourJ("monday", "lun", true), jourJ("tuesday", "mar", true), jourJ("saturday", "sam", false)], jeton: jetons() });
// GET /toile/accueil : le décor de l'essai, avec le réveil lu à chaque réponse.
const accueil = { agenda: [], allumes: { n: 0 }, epingles: [], envoyer: false, moments: [], autres: 0, noir: false, get a() { return Date.now(); }, get reveil() { return R || undefined; } };
const agir = (b) => {
  const j = b.jeton;
  if (j === "H".repeat(22)) { if (!/^\d\d:\d\d$/.test(b.valeur || "")) return [400, { ok: false }]; R = { ...R, heure: b.valeur }; return [200, { ok: true }]; }
  if (b.valeur !== undefined) return [400, { ok: false }];
  if (j === "A".repeat(22)) { R = { ...R, actif: !R.actif }; return [200, { ok: true }]; }
  if (j === "R".repeat(22)) { R = { ...R, sonne: true, etat: "repetition" }; return [200, { ok: true }]; }
  if (j === "S".repeat(22)) { R = { ...R, sonne: false, etat: undefined }; return [200, { ok: true }]; }
  const jour = R.jours.find((x) => x.jeton === j);
  if (jour) { jour.on = !jour.on; return [200, { ok: true }]; }
  return [404, { ok: false }];
};

// 1. Un réveil réglé : la carte de l'Accueil dit la prochaine sonnerie.
R = neuf();
const { page, site } = await ouvrirMur(browser, { accueil, agir });
await attendre(page, () => !!document.querySelector("igor-toile"));
check("Accueil : la carte du réveil est là, avec l'heure et « demain à 06:30 »", await attendre(page, () => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil"); return !!c && !c.hidden && /06:30/.test(c.textContent) && /demain à 06:30/.test(c.textContent); }, 6000));
await capture(page, "reveil-accueil.png");

// 2. La fenêtre de réglage : l'heure (+1 h, +5 min), un jour, l'activation.
await toucher(page, (r) => r.querySelector(".accueil .carte.reveil .tete"));
check("Fenêtre : ouverte, l'heure réglée y est", await attendre(page, () => { const f = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .panneau-reveil"); return !!f && !f.hidden && /06/.test(f.textContent) && /30/.test(f.textContent); }));
await toucher(page, (r) => r.querySelector(".panneau-reveil [aria-label='Heures en plus']"));
await toucher(page, (r) => r.querySelector(".panneau-reveil [aria-label='Minutes en plus']"));
check("Fenêtre : 07 h 35 après +1 h et +5 min", await dansToile(page, (r) => /07\s*:\s*35|07.*35/.test(r.querySelector(".panneau-reveil .reglage").textContent.replace(/[+−]/g, ""))));
await capture(page, "reveil-reglage.png");
await toucher(page, (r) => [...r.querySelectorAll(".panneau-reveil button")].find((b) => /Enregistrer/.test(b.textContent)));
check("Heure : envoyée « 07:35 » avec le jeton de l'heure", await attendre(page, () => true) && site.agirs.some(([b]) => b.jeton === "H".repeat(22) && b.valeur === "07:35"));
await toucher(page, (r) => [...r.querySelectorAll(".panneau-reveil .jours button")].find((b) => b.textContent === "sam"));
check("Jour : « sam » allumé par son jeton", await attendre(page, () => [...document.querySelector("igor-toile").shadowRoot.querySelectorAll(".panneau-reveil .jours button")].some((b) => b.textContent === "sam" && b.classList.contains("on")), 8000) && R.jours[2].on);
await toucher(page, (r) => r.querySelector(".panneau-reveil button.actif"));
check("Activation : éteint par le jeton de l'activation, la carte dit « Éteint »", await attendre(page, () => /Éteint/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil").textContent), 8000) && R.actif === false);
check("Aucune confirmation posée pour ces réglages", await dansToile(page, (r) => !r.querySelector(".p-confirmer")));
check("Encart : le réglage est dans la carte, pas en panneau flottant", await dansToile(page, (r) => { const f = r.querySelector(".accueil .carte.reveil .panneau-reveil"); return !!f && getComputedStyle(f).position !== "absolute" && f.getBoundingClientRect().height < 600; }));
await toucher(page, (r) => [...r.querySelectorAll(".panneau-reveil button")].find((b) => b.textContent === "Fermer"));
check("Fermer : le réglage se replie, la carte reste", await dansToile(page, (r) => r.querySelector(".accueil .carte.reveil .panneau-reveil").hidden && !r.querySelector(".accueil .carte.reveil").hidden));

// 3. La sonnerie : en grand, Répéter puis Arrêter, sans confirmation.
R = { ...R, actif: true, sonne: true, etat: "sonne" };
check("Sonnerie : l'écran géant apparaît avec « Répéter » et « Arrêter »", await attendre(page, () => { const f = document.querySelector("igor-toile").shadowRoot.querySelector(".reveil-sonne"); return !!f && !f.hidden && /Répéter/.test(f.textContent) && /Arrêter/.test(f.textContent); }, 15000));
await capture(page, "reveil-sonnerie.png");
const avant = site.agirs.length;
await toucher(page, (r) => [...r.querySelectorAll(".reveil-sonne button")].find((b) => b.textContent === "Répéter"));
check("Répéter : le jeton « répéter » part, sans confirmation, l'écran se retire", await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".reveil-sonne").hidden) && site.agirs.slice(avant).some(([b]) => b.jeton === "R".repeat(22)) && (await dansToile(page, (r) => !r.querySelector(".p-confirmer"))));
check("Répétition : la carte de l'Accueil dit « En répétition »", await attendre(page, () => /En répétition/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil").textContent), 15000));
R = { ...R, sonne: true, etat: "sonne" };
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".reveil-sonne").hidden, 15000);
await toucher(page, (r) => [...r.querySelectorAll(".reveil-sonne button")].find((b) => b.textContent === "Arrêter"));
check("Arrêter : le jeton « arrêter » part, la sonnerie est finie", await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".reveil-sonne").hidden) && R.sonne === false && site.agirs.some(([b]) => b.jeton === "S".repeat(22)));
check("Aucune erreur de la page", !site.erreurs);
await page.close();

// 4. Pas de réveil : ni carte ni écran.
R = null;
const sans = await ouvrirMur(browser, { accueil, agir });
await attendre(sans.page, () => !!document.querySelector("igor-toile"));
await sans.page.waitForTimeout(1800);
check("Sans réveil : aucune carte, aucun écran de sonnerie", await dansToile(sans.page, (r) => { const c = r.querySelector(".accueil .carte.reveil"); const f = r.querySelector(".reveil-sonne"); return (!c || c.hidden) && (!f || f.hidden); }));
await sans.page.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
