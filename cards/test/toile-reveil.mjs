// Le réveil sur le mur (0.90.3) : la prochaine sonnerie sur l'Accueil, la page Réveil (heure, jours,
// activation), la sonnerie DANS la carte (« Réveil en cours », Répéter / Arrêter sans confirmation, jamais d'écran
// en grand ; « Arrêter » met aussi la musique en pause), et rien sans réveil.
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
  if (j === "P".repeat(22)) return [200, { ok: true }];
  const jour = R.jours.find((x) => x.jeton === j);
  if (jour) { jour.on = !jour.on; return [200, { ok: true }]; }
  return [404, { ok: false }];
};

// 1. Un réveil réglé : la carte de l'Accueil dit la prochaine sonnerie.
R = neuf();
const { page, site } = await ouvrirMur(browser, { accueil, agir });
await attendre(page, () => !!document.querySelector("igor-toile"));
check("Accueil : la carte du réveil est là, avec l'heure et « Réveil · demain »", await attendre(page, () => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil"); return !!c && !c.hidden && /06:30/.test(c.textContent) && /· demain/.test(c.textContent); }, 6000));
await capture(page, "reveil-accueil.png");

// 2. La page Réveil : l'heure à la minute (+1 h, +5 min), un jour, l'activation.
await toucher(page, (r) => r.querySelector(".accueil .carte.reveil .tete"));
check("Page : ouverte, l'heure réglée y est", await attendre(page, () => { const r = document.querySelector("igor-toile").shadowRoot; return r.querySelector(".ecrans").dataset.ecran === "reveil" && r.querySelector(".pan.reveil .ob-heure").textContent === "06:30"; }));
await toucher(page, (r) => r.querySelector(".pan.reveil [aria-label='Heures en plus']"));
await toucher(page, (r) => r.querySelector(".pan.reveil [aria-label='Minutes en plus']"));
check("Page : 07:35 après +1 h et +5 min", await dansToile(page, (r) => r.querySelector(".pan.reveil .ob-heure").textContent === "07:35" && [...r.querySelectorAll(".pan.reveil .exact b")].map((b) => b.textContent).join() === "07,35"));
await capture(page, "reveil-reglage.png");
check("Heure : rien ne part pendant que l'on règle", !site.agirs.some(([b]) => b.jeton === "H".repeat(22)));
await page.waitForTimeout(1700);
check("Heure : enregistrée seule après un court repos, une seule fois, « 07:35 »", site.agirs.filter(([b]) => b.jeton === "H".repeat(22)).length === 1 && site.agirs.some(([b]) => b.jeton === "H".repeat(22) && b.valeur === "07:35"));
await toucher(page, (r) => [...r.querySelectorAll(".pan.reveil .jours button")].find((b) => b.getAttribute("aria-label") === "sam"));
check("Jour : « sam » allumé par son jeton", await attendre(page, () => [...document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pan.reveil .jours button")].some((b) => b.getAttribute("aria-label") === "sam" && b.classList.contains("on")), 8000) && R.jours[2].on);
await dansToile(page, (r) => { r.querySelector(".pan.reveil").scrollTop = 0; });
await toucher(page, (r) => r.querySelector(".pan.reveil .m-inter"));
check("Activation : éteint par le jeton de l'activation, la page dit « Éteint »", await attendre(page, () => /Éteint/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".pan.reveil .tete-page").textContent), 8000) && R.actif === false);
check("Aucune confirmation posée pour ces réglages", await dansToile(page, (r) => !r.querySelector(".p-confirmer")));
// Quittée avant la fin du repos : l'heure part tout de suite, rien ne se perd.
await toucher(page, (r) => r.querySelector(".pan.reveil [aria-label='Heures en plus']"));
await toucher(page, (r) => r.querySelector(".barre .accueil"));
await page.waitForTimeout(600);
check("Quittée aussitôt : l'heure réglée est enregistrée (08:35)", site.agirs.filter(([b]) => b.jeton === "H".repeat(22)).at(-1)[0].valeur === "08:35");

// 2 bis. Un échec d'enregistrement se dit, et l'heure affichée redevient celle du réveil.
{
  const x = await ouvrirMur(browser, { accueil, agir: (b) => (b.jeton === "H".repeat(22) ? [502, { ok: false }] : agir(b)) });
  R = neuf();
  await attendre(x.page, () => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil"); return !!c && !c.hidden; }, 8000);
  await toucher(x.page, (r) => r.querySelector(".accueil .carte.reveil .tete .anneau"));
  await attendre(x.page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".pan.reveil .ob-heure").textContent === "06:30", 12000);
  await toucher(x.page, (r) => r.querySelector(".pan.reveil [aria-label='Heures en plus']"));
  check("Échec : « Heure non enregistrée, le réveil reste à 06:30 », et 06:30 est affiché", await attendre(x.page, () => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".pan.reveil"); return /Heure non enregistrée, le réveil reste à 06:30/.test(c.querySelector(".tete-page").textContent) && c.querySelector(".ob-heure").textContent === "06:30"; }, 6000));
  await x.page.close();
}

// 3. La sonnerie : dans la carte de l'Accueil, jamais en grand ; Répéter puis Arrêter (+ pause), sans confirmation.
R = { ...R, actif: true, sonne: true, etat: "sonne", depuis: new Date(Date.now() - 40000).toISOString(), jeton: { ...jetons(), pause: "P".repeat(22) } };
check("Sonnerie : la carte dit « Réveil en cours » avec « Répéter » et « Arrêter »", await attendre(page, () => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil"); const r = c && c.querySelector(".sonne-r"); return !!r && !r.hidden && /Réveil en cours/.test(c.textContent) && /depuis [456]\d s|depuis 1 min/.test(c.textContent) && /Répéter/.test(r.textContent) && /Arrêter/.test(r.textContent); }, 15000));
check("Sonnerie : aucun écran en grand, la carte reste un encart (moins de 400 px de haut)", await dansToile(page, (r) => !r.querySelector(".reveil-sonne") && r.querySelector(".accueil .carte.reveil").getBoundingClientRect().height < 400));
await capture(page, "reveil-sonnerie.png");
const avant = site.agirs.length;
await toucher(page, (r) => [...r.querySelectorAll(".accueil .carte.reveil .sonne-r button")].find((b) => b.textContent === "Répéter"));
check("Répéter : le jeton « répéter » part, sans confirmation, sans pause de la musique", await attendre(page, () => true) && site.agirs.slice(avant).some(([b]) => b.jeton === "R".repeat(22)) && !site.agirs.slice(avant).some(([b]) => b.jeton === "P".repeat(22)) && (await dansToile(page, (r) => !r.querySelector(".p-confirmer"))));
check("Répétition : la carte dit « en répétition », les boutons de sonnerie se retirent", await attendre(page, () => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil"); return /en répétition/.test(c.textContent) && c.querySelector(".sonne-r").hidden; }, 15000));
R = { ...R, sonne: true, etat: "sonne" };
await attendre(page, () => !document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil .sonne-r").hidden, 15000);
const avant2 = site.agirs.length;
await toucher(page, (r) => [...r.querySelectorAll(".accueil .carte.reveil .sonne-r button")].find((b) => b.textContent === "Arrêter"));
for (let k = 0; k < 40 && site.agirs.length < avant2 + 2; k++) await page.waitForTimeout(100);
check("Arrêter : le jeton « arrêter » part, puis celui de la pause de la musique", R.sonne === false && site.agirs.slice(avant2).map(([b]) => b.jeton).join(",") === ["S".repeat(22), "P".repeat(22)].join(","));
check("Après l'arrêt : la carte reprend son état ordinaire", await attendre(page, () => { const c = document.querySelector("igor-toile").shadowRoot.querySelector(".accueil .carte.reveil"); return c.querySelector(".sonne-r").hidden && !/Réveil en cours/.test(c.textContent); }, 15000));
check("Aucune erreur de la page", !site.erreurs);
await page.close();

// 4. Pas de réveil : ni carte ni écran.
R = null;
const sans = await ouvrirMur(browser, { accueil, agir });
await attendre(sans.page, () => !!document.querySelector("igor-toile"));
await sans.page.waitForTimeout(1800);
check("Sans réveil : aucune carte", await dansToile(sans.page, (r) => { const c = r.querySelector(".accueil .carte.reveil"); return !c || c.hidden; }));
await sans.page.close();
await browser.close();
process.exit(bilan() ? 1 : 0);
