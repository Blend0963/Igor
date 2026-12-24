// Essai de la conversation plein écran (tâche 13) sur la vraie page (1080 × 1920) : le cœur simulé sert `en_cours`
// en trois relectures (0, 1, 2 pièces) pendant que la demande est en vol ; la silhouette, les pièces qui arrivent,
// la publication qui ne double rien, l'affinage (badge « recomposée », l'ancienne en une ligne), les 3 gestes sous
// chaque pièce, le repli au bout de 2 min sans geste, la barre toujours cliquable.
//   node cards/test/toile-conversation.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, avancer, capture, mode, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const texte = (id, titre, corps) => ({ id, type: "texte", sorte: "native", titre, ref: { corps }, donnees: {}, boutons: [] });
const A = texte("pAAAAAAAAAA", "Les abonnements", "Internet, musique, nom de domaine : 56 € par mois.");
// Une carte simple, avec un texte à côté : elle reste dans le fil (l'Explorer ne s'ouvre que si la carte est seule).
const B = { id: "pBBBBBBBBBB", type: "explorer", sorte: "native", titre: "Autour de la maison", ref: {}, donnees: { centre: { lat: 45.76, lon: 4.84 }, zoom: 14, maison: true }, boutons: [] };
const plan = (pieces, phrase) => ({ v: 1, phrase, niveau: 2, raison: "essai", suite: [], pieces });

const nb = (page, sel) => dansToile(page, `(r, s) => r.querySelectorAll(s).length`, sel);
const present = (page, sel) => nb(page, sel).then((n) => n > 0);
const questionner = async (page, q) => {
  await toucher(page, (r) => r.querySelector(".barre .demande"));
  await page.fill("igor-toile >> textarea.champ", q).catch(() => {});
  await dansToile(page, `(r, q) => { const c = r.querySelector(".demander .champ"); c.value = q; r.querySelector(".demander .envoyer").click(); }`, q);
};

// ---------- le fil se construit sous vos yeux ----------
{
  const etatDe = (pieces) => ({ mode: "veille", version: 1, en_cours: { demande: "d1", pieces } });
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  const final = plan([A, B], "Voici vos abonnements, et la carte.");
  // La réponse n'arrive qu'après ~6 s ; le cœur publie entre-temps ses pièces une à une.
  site.repondre = async () => [200, { plan: final, recent_id: "rec-1" }, 6000];
  site.etat = etatDe([]);
  let relectures = 0;
  page.on("request", (rq) => { if (rq.url().endsWith("/toile/etat")) relectures++; });
  await questionner(page, "Compare mes abonnements");
  await page.waitForTimeout(1500);
  check("la conversation s'ouvre : « Igor regarde… » et une silhouette grise avant la première pièce", /Igor regarde/.test(await dansToile(page, `(r) => (r.querySelector(".regarde") || {}).textContent || ""`)) && (await present(page, ".pile .silhouette, .pile .attente")) && (await nb(page, ".pile .piece")) === 0);
  check("la question posée est visible", /Compare mes abonnements/.test(await dansToile(page, `(r) => r.querySelector(".dem .q").textContent`)));
  site.etat = etatDe([A]);
  check("1re relecture : une pièce, la silhouette part", await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 4000) && !(await present(page, ".pile .silhouette")));
  check("« Igor regarde… » reste tant que le tour dure", /Igor regarde/.test(await dansToile(page, `(r) => r.querySelector(".regarde").textContent`)));
  await dansToile(page, `(r) => { r.querySelector(".pile .piece").dataset.marque = "1"; }`);
  site.etat = etatDe([A, B]);
  check("2e relecture : deux pièces, la première n'est pas refaite", await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 2, 4000) && (await dansToile(page, `(r) => r.querySelector(".pile .piece").dataset.marque`)) === "1");
  await capture(page, "conversation-fil.png");
  // Relire une troisième fois la même chose n'ajoute rien.
  await page.waitForTimeout(1300);
  check("relire les mêmes pièces n'en ajoute pas", (await nb(page, ".pile .piece")) === 2);
  // La publication finale (fin du tour).
  check("la fin du tour : la phrase, toujours deux pièces (rien n'est doublé), la pièce déjà là n'est pas refaite", await attendre(page, () => /carte/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".phrase").textContent), 8000)
    && (await nb(page, ".pile .piece")) === 2 && (await dansToile(page, `(r) => r.querySelector(".pile .piece").dataset.marque`)) === "1");
  check("« Igor regarde… » disparaît à la publication", !(await present(page, ".regarde:not([hidden])")));
  check("pendant la demande (~6 s), la page relisait /toile/etat chaque seconde (au moins 5 fois)", relectures >= 5);

  // Sous chaque pièce : Épingler ; « Plein écran » a disparu en 0.90.2.
  const boutons = await dansToile(page, `(r) => [...r.querySelectorAll(".pile .piece")].map((p) => [...p.querySelectorAll(".p-actions button")].map((b) => b.textContent).join("|"))`);
  check("sous la pièce texte : Épingler seul (0.90.2) ; sous la carte, rien (elle a sa propre rangée)", boutons[0] === "Épingler" && boutons[1] === "");
  await toucher(page, (r) => r.querySelectorAll(".pile .piece")[0].querySelector(".p-actions button"));
  await page.waitForTimeout(300);
  const ep = site.gestesRecents.filter((g) => g[0] === "epingle");
  check("Épingler : POST /toile/recents/epingle {id: recent_id, oui: true}", ep.length === 1 && ep[0][1].id === "rec-1" && ep[0][1].oui === true);

  // La demande était écrite : le champ est là pour la suite ; sa croix rend la barre, visible et cliquable.
  check("la réponse arrivée, le champ revient pour la suite", await dansToile(page, `(r) => !!r.querySelector(".demander").offsetParent && r.querySelector("igor-clavier").hidden`));
  await toucher(page, (r) => r.querySelector(".demander .fermer-demande"));
  await page.waitForTimeout(650);
  const barre = await dansToile(page, `(r) => { const q = r.querySelector(".barre .accueil").getBoundingClientRect(); const e = r.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!(e && e.closest(".accueil")); }`);
  check("la barre reste visible et cliquable sous la conversation", barre);
  const couvre = await dansToile(page, `(r) => { const v = r.querySelector(".vue").getBoundingClientRect(); const b = r.querySelector(".barre").getBoundingClientRect(); return v.top === 0 && v.left === 0 && Math.round(v.width) === 1080 && v.bottom <= b.top; }`);
  check("la conversation couvre tout sauf la barre", couvre);
  await toucher(page, (r) => r.querySelector(".barre .accueil"));
  await page.waitForTimeout(400);
  check("Accueil ferme la conversation et les fenêtres", (await mode(page)) === "veille" && (await nb(page, ".fenetre")) === 0);
}

// ---------- la carte seule ouvre l'Explorer ; à côté d'un texte, elle reste dans le fil ----------
for (const [nom, pieces, attendu] of [["une carte seule", [B], true], ["la carte arrive avant le texte", [B, A], false], ["un texte puis la carte", [A, B], false]]) {
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  site.repondre = async () => [200, { plan: plan(pieces, "Voici la carte."), recent_id: "rec-1" }, 4000];
  site.etat = { mode: "veille", version: 1, en_cours: { demande: "d1", pieces: [pieces[0]] } };
  await questionner(page, "Ouvre-moi une carte");
  check(`${nom} : la première pièce arrive dans le fil`, await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 3000));
  await page.waitForTimeout(1000);
  check(`${nom} : rien ne se décide avant la fin de la réponse`, (await mode(page)) === "toile" && (await nb(page, ".pile .piece")) === 1);
  await page.waitForTimeout(4500);
  if (attendu) check(`${nom} : l'Explorer s'ouvre à la fin de la réponse`, (await mode(page)) === "veille" && (await nb(page, ".pile .piece")) === 0);
  else check(`${nom} : la conversation reste, avec ses deux pièces`, (await mode(page)) === "toile" && (await nb(page, ".pile .piece")) === 2);
  await page.close();
}

// ---------- affiner : la pièce recomposée ----------
{
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  site.repondre = async () => [200, { plan: plan([A], "Voici."), recent_id: "rec-1" }, 300];
  site.etat = { mode: "veille", version: 1 };
  await questionner(page, "Mes abonnements");
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 4000);
  check("1er tour : une pièce, sans badge « recomposée »", !(await present(page, ".pile .piece .badge.recomposee")));
  const A2 = { ...A, ref: { corps: "Plus court : 56 € par mois." } };
  site.repondre = async () => [200, { plan: plan([A2], "Plus court."), recent_id: "rec-2" }, 2500];
  site.etat = { mode: "veille", version: 2, en_cours: { demande: "d2", pieces: [A2] } };
  await questionner(page, "Plus court");
  await attendre(page, () => /Plus court : 56/.test(document.querySelector("igor-toile").shadowRoot.querySelector(".pile .piece")?.textContent || "") || document.querySelector("igor-toile").shadowRoot.querySelector(".pile .piece .contenu *")?.shadowRoot?.textContent.includes("Plus court"), 4000);
  check("au même id : la nouvelle pièce remplace l'ancienne (une seule dans la pile)", (await nb(page, ".pile .piece")) === 1);
  check("… avec le badge « recomposée »", (await dansToile(page, `(r) => (r.querySelector(".pile .piece .badge.recomposee") || {}).textContent`)) === "recomposée");
  const avant = await dansToile(page, `(r) => [...r.querySelectorAll(".avant .ech")].map((e) => e.textContent)`);
  check("l'ancienne se replie en une ligne (sa question et son titre)", avant.length === 1 && /Mes abonnements/.test(avant[0]) && /Les abonnements/.test(avant[0]));
  await page.waitForTimeout(3200);
  check("la publication finale ne double rien", (await nb(page, ".pile .piece")) === 1 && (await nb(page, ".pile .piece .badge.recomposee")) === 1);
}

// ---------- 2 minutes sans geste : repliée (horloge simulée) ----------
{
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, horloge: new Date("2026-12-13T14:00:00") });
  await avancer(page, 3000, 500);
  site.repondre = async () => [200, { plan: plan([A], "Voici."), recent_id: "rec-1" }, 0];
  await questionner(page, "Mes abonnements");
  await avancer(page, 2000, 500);
  check("la réponse est affichée", (await mode(page)) === "toile" && (await nb(page, ".pile .piece")) === 1);
  await avancer(page, 100000, 1000);
  await dansToile(page, `(r) => r.querySelector(".vue").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }))`);
  await avancer(page, 100000, 1000);
  check("un geste dans l'intervalle prolonge l'attente (200 s en tout, toujours ouverte)", (await mode(page)) === "toile");
  await avancer(page, 30000, 1000);
  check("2 min sans geste : la conversation est repliée", (await mode(page)) === "veille" && !(await present(page, ".vue:not([hidden])")));
}

// ---------- la croix replie ----------
{
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 } });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  site.repondre = async () => [200, { plan: plan([A], "Voici."), recent_id: "rec-1" }, 200];
  await questionner(page, "Mes abonnements");
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 4000);
  const c = await dansToile(page, `(r) => { const b = r.querySelector(".fermer-conv"); if (!b || b.hidden) return null; const q = b.getBoundingClientRect(); return { w: q.width, h: q.height }; }`);
  check("la croix de la conversation est là, d'au moins 56 px", c && c.w >= 56 && c.h >= 56);
  await toucher(page, (r) => r.querySelector(".fermer-conv"));
  await page.waitForTimeout(500);
  check("la croix replie la conversation", (await mode(page)) === "veille");
}

// ---------- une longue réponse qui défile s'efface avant la tête, jamais dessous ----------
{
  const L = texte("pLLLLLLLLLL", "Le point", "Un texte assez long pour remplir la page. ".repeat(90));
  const { page } = await ouvrirMur(browser, { etat: { mode: "toile", version: 2, question: "Fais le point", plan: plan([L, { ...L, id: "pMMMMMMMMMM" }], "Voici le point.") } });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 2, 4000);
  const lire = () => dansToile(page, `(r) => { const v = r.querySelector(".vue"), m = /, 0\\) (\\d+)px, rgb\\(0, 0, 0\\) (\\d+)px/.exec(getComputedStyle(v).maskImage) || []; v.scrollTop = 400; return { defile: v.scrollTop, bas: r.querySelector(".fermer-conv").getBoundingClientRect().bottom, vide: Number(m[1]), plein: Number(m[2]), debut: parseFloat(getComputedStyle(v).paddingTop) }; }`);
  const bon = (z) => z.defile > 300 && z.vide >= z.bas - 16 && z.plein - z.vide >= 48 && z.plein <= z.debut;
  const a = await lire();
  check("conversation : le texte qui défile s'efface sous la tête (l'œil, le mode, la croix se lisent)", bon(a), JSON.stringify(a));
  await page.evaluate(() => { document.querySelector("igor-toile").dataset.ecoute = "parle"; });
  const b = await lire();
  check("pendant qu'Igor parle aussi", bon(b), JSON.stringify(b));
  await capture(page, "conversation-longue.png");
}

await browser.close();
process.exit(bilan() ? 1 : 0);
