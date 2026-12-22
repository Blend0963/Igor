// Essai du mode discussion sur la vraie page du mur (1080 × 1920, croquis 160 v2) : rester appuyé 0,6 s sur
// « Demander à Igor » ouvre la discussion (seulement avec l'oreille), le bouton suit l'état rapporté par l'oreille
// (« On discute · Finir la discussion », traînée du silence), un toucher la ferme, la fin montre un message de 4 s.
// Le site est simulé.
//   node cards/test/toile-discussion.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, centre, avancer, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const DEBUT = new Date("2026-12-21T15:00:00");
const ordres = [];
let refus = 0;
const routes = (p, m, corps) => {
  if (p === "/toile/discussion" && m === "POST" && refus) return [refus, { error: "no ear" }];
  if (p === "/toile/discussion" && m === "POST") { ordres.push(typeof corps === "string" ? JSON.parse(corps) : corps || {}); return [200, { ok: true }]; }
  return undefined;
};
const DEM = (r) => r.querySelector(".barre .demande");
const demandeOuverte = (page) => dansToile(page, `(r) => !r.querySelector(".demander").hidden`);
const disc = (page) => dansToile(page, `(r) => r.querySelector(".barre .demande").classList.contains("disc")`);

async function appuyer(page, ms) {
  const b = await centre(page, DEM);
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  await avancer(page, ms, 100);
  await page.mouse.up();
  await avancer(page, 300, 100);
}

const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1, discussion: { presente: true, actif: false } }, horloge: DEBUT, routes });
await avancer(page, 3000, 500);

// ---------- un toucher court : le champ, comme avant ----------
await appuyer(page, 150);
check("un toucher court ouvre le champ « Demander à Igor »", await demandeOuverte(page));
check("… et n'envoie aucun ordre", ordres.length === 0);
await dansToile(page, `(r) => { const b = r.querySelector(".demander .bt button:not(.envoyer)") || r.querySelector(".demander .bt button"); if (b) b.click(); }`);
await avancer(page, 500, 100);

// ---------- l'appui long ----------
const b0 = await centre(page, DEM);
await page.mouse.move(b0.x, b0.y);
await page.mouse.down();
await avancer(page, 300, 100);
check("pendant l'appui, l'anneau se remplit", await dansToile(page, `(r) => { const a = r.querySelector(".barre .demande .anneau"); return !!a && !a.hidden && a.classList.contains("charge"); }`));
await capture(page, "discussion-1-anneau.png");
await avancer(page, 400, 100);
await page.mouse.up();
await avancer(page, 400, 100);
check("appui long : ordre { actif: true } envoyé une fois", ordres.length === 1 && ordres[0].actif === true && Object.keys(ordres[0]).length === 1);
check("… sans ouvrir le champ", !(await demandeOuverte(page)));
check("… le bouton ne change pas avant l'état réel de l'oreille", !(await disc(page)));

// ---------- l'oreille rapporte la discussion ----------
const t0 = DEBUT.getTime() + 5000;
site.etat = { mode: "veille", version: 2, discussion: { presente: true, actif: true, jusqua: Date.now() + 1e9 } };
site.etat.discussion.jusqua = (await page.evaluate(() => Date.now())) + 120000;
await avancer(page, 2500, 500);
check("discussion ouverte : le bouton passe en « Finir la discussion »", await disc(page));
const vu = await dansToile(page, `(r) => { const d = r.querySelector(".barre .demande"); const t = d.querySelector(".disc-t"); const s = getComputedStyle(d); return { texte: t ? t.innerText : "", stop: getComputedStyle(d.querySelector(".stop")).display, lib: getComputedStyle(d.querySelector(".lib")).display, bord: s.borderTopColor, oeil: getComputedStyle(d.querySelector(".oeil")).borderTopColor, w: d.querySelector(".reste i").style.width }; }`);
check("… « ON DISCUTE » et « Finir la discussion »", /ON DISCUTE/.test(vu.texte) && /Finir la discussion/.test(vu.texte));
check("… le carré d'arrêt est là, « Demander à Igor » caché", vu.stop === "block" && vu.lib === "none");
check("… bordure verte, œil rouge", /127, 199, 154/.test(vu.bord) && /229, 50, 59/.test(vu.oeil));
check("… la traînée du silence est presque pleine", parseFloat(vu.w) > 95);
await capture(page, "discussion-2-on-discute.png");
await avancer(page, 60000, 1000);
const w2 = parseFloat(await dansToile(page, `(r) => r.querySelector(".barre .demande .reste i").style.width`));
check("… la traînée se vide avec le silence (≈ moitié après 1 min)", w2 > 40 && w2 < 60);

// ---------- la zone verte (croquis 168, A2X) : « Finir » ferme ----------
const zv = await dansToile(page, `(r) => { const z = r.querySelector(".ecoute"); if (!z) return null; const b = z.getBoundingClientRect(); return { etat: z.dataset.etat, lab: z.querySelector(".lab").textContent, h: b.height, barre: r.querySelector(".barre").classList.contains("ecoute-partie"), vitre: r.host.dataset.vitre || "" }; }`);
check("discussion : la pilule s'étire en zone verte « On discute »", zv && zv.etat === "discussion" && /On discute/.test(zv.lab) && zv.h >= 150 && zv.h <= 180, JSON.stringify(zv));
check("… la barre s'efface, la vitre est légère (discussion)", zv && zv.barre && zv.vitre === "discussion", JSON.stringify(zv));
await capture(page, "discussion-2b-zone.png");
const zc = await dansToile(page, `(r) => { const z = r.querySelector(".ecoute"); const b = z.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }`);
await page.mouse.click(zc.x, zc.y);
await avancer(page, 300, 100);
check("un toucher sur la zone (hors « Finir ») ne ferme pas la discussion", ordres.length === 1);
const fb = await centre(page, (r) => r.querySelector(".ecoute .finir"));
await page.mouse.click(fb.x, fb.y);
await avancer(page, 300, 100);
check("« Finir » envoie { actif: false }", ordres.length === 2 && ordres[1].actif === false);
check("… et n'ouvre pas le champ", !(await demandeOuverte(page)));
const fin = await page.evaluate(() => Date.now());
site.etat = { mode: "veille", version: 3, discussion: { presente: true, actif: false, fin: { raison: "mur", a: fin } } };
await avancer(page, 2500, 500);
check("l'oreille a fermé : le bouton redevient « Demander à Igor »", !(await disc(page)));
const toast = await dansToile(page, `(r) => { const t = r.querySelector(".toast-disc"); return t && !t.hidden ? t.textContent : ""; }`);
check("… message « Discussion terminée »", toast === "Discussion terminée");
await capture(page, "discussion-3-terminee.png");
await avancer(page, 4500, 500);
check("… le message part après 4 s", await dansToile(page, `(r) => r.querySelector(".toast-disc").hidden`));

// ---------- la fin par le silence ----------
site.etat = { mode: "veille", version: 4, discussion: { presente: true, actif: true, jusqua: (await page.evaluate(() => Date.now())) + 120000 } };
await avancer(page, 2500, 500);
site.etat = { mode: "veille", version: 5, discussion: { presente: true, actif: false, fin: { raison: "silence", a: await page.evaluate(() => Date.now()) } } };
await avancer(page, 2500, 500);
check("fin par le silence : « Discussion terminée · 2 minutes sans vous entendre »", /2 minutes sans vous entendre/.test(await dansToile(page, `(r) => r.querySelector(".toast-disc").textContent`)));
await capture(page, "discussion-4-silence.png");
await avancer(page, 4500, 500);

// ---------- un refus du cœur : l'anneau se vide tout de suite ----------
refus = 409;
const b1 = await centre(page, DEM);
await page.mouse.move(b1.x, b1.y);
await page.mouse.down();
await avancer(page, 700, 100);
await page.mouse.up();
await avancer(page, 500, 100);
check("ordre refusé par le cœur (409) : l'anneau se vide sans attendre", await dansToile(page, `(r) => r.querySelector(".barre .demande .anneau").hidden`));
refus = 0;

// ---------- sans l'oreille ----------
site.etat = { mode: "veille", version: 6 };
await avancer(page, 2500, 500);
const avant = ordres.length;
await appuyer(page, 900);
check("sans l'oreille, un appui long fait comme un toucher (le champ s'ouvre)", await demandeOuverte(page));
check("… et n'envoie aucun ordre", ordres.length === avant);
check("aucune erreur de la page", !site.erreurs);

await browser.close();
process.exit(bilan() ? 1 : 0);
