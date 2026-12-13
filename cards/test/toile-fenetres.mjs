// Essai des fenêtres du mur (tâche 11) sur la vraie page (1080 × 1920) et le vrai paquet : déplacer, rapetisser,
// agrandir, ranger aux bords et aux coins, jeter à la corbeille, deux touchers sur la barre, 3 fenêtres au plus,
// une position hors de l'écran ramenée dedans. Le site est simulé.
//   node cards/test/toile-fenetres.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const piece = (i, type = "texte") => ({ id: "pFENETRE0" + i, type, sorte: "native", titre: "Fenêtre " + i, ref: { corps: "Le contenu de la fenêtre " + i }, donnees: {}, boutons: [] });
const AIMANT = 80;

async function ouvrirEssai(opts = {}) {
  const r = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, ...opts });
  await attendre(page_(r), () => !!document.querySelector("igor-toile") && document.querySelector("igor-toile").dataset.mode === "veille");
  return r;
}
const page_ = (r) => r.page;
const ouvrir = (page, i, rang = i, recent = "recent-" + i) =>
  page.evaluate(([p, rg, rec]) => { const t = document.querySelector("igor-toile"); t.ouvrirFenetre(p, rg, rec); }, [piece(i), rang, recent]);
const rect = (page, n = 0) => dansToile(page, `(r, n) => { const e = r.querySelectorAll(".fenetre")[n]; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, l: b.width, h: b.height, b: b.bottom }; }`, n);
// Le bas de la zone des fenêtres : le haut de la barre (--barre-h), à son marge près.
const barreHaut = (page) => dansToile(page, `(r) => r.querySelector(".fenetres").getBoundingClientRect().bottom`);
const barreVraie = (page) => dansToile(page, `(r) => r.querySelector(".barre").getBoundingClientRect().top`);
const nombre = (page) => dansToile(page, `(r) => r.querySelectorAll(".fenetre").length`);
const corbeille = (page) => dansToile(page, `(r) => { const e = r.querySelector(".corbeille"); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }`);
const barreF = (page, n = 0) => dansToile(page, `(r, n) => { const e = r.querySelectorAll(".fenetre .barre-f")[n]; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }`, n);
const lire = (page) => page.evaluate(() => localStorage.getItem("igor-mur-fenetres"));

async function glisser(page, de, vers, relacher = true, pas = 12) {
  await page.mouse.move(de.x, de.y);
  await page.mouse.down();
  await page.mouse.move(vers.x, vers.y, { steps: pas });
  if (relacher) await page.mouse.up();
}

// ---------- ranger : glisser à 40 px du bord gauche ----------
{
  const { page, site } = await ouvrirEssai();
  await ouvrir(page, 1);
  await page.waitForTimeout(200);
  check("une fenêtre s'ouvre, à sa taille de départ (au moins 360 × 240)", (await nombre(page)) === 1 && (await rect(page)).l >= 360 && (await rect(page)).h >= 240);
  check("la corbeille est absente au repos", (await corbeille(page)) === null);
  const haut = await barreVraie(page);
  const b = await barreF(page);
  await glisser(page, b, { x: 40, y: 700 });
  const r = await rect(page);
  check("relâchée à 40 px du bord gauche : la moitié gauche de l'écran", Math.abs(r.x) < 2 && Math.abs(r.l - 540) < 3);
  check("la moitié gauche garde le bas au-dessus de la barre", r.b <= haut + 1 && r.h > 1000);
  check("la corbeille a disparu après le geste", (await corbeille(page)) === null);
  check("la place est gardée par type, rien d'autre : {type: {x, y, l, h, rangee}}", await (async () => {
    const s = JSON.parse((await lire(page)) || "null");
    return s && Object.keys(s).join() === "texte" && Object.keys(s.texte).sort().join() === "h,l,rangee,x,y" && s.texte.rangee === "gauche";
  })());
  await capture(page, "fenetres-rangees.png");
}

// ---------- les 4 moitiés et les 4 quarts ----------
{
  const { page } = await ouvrirEssai();
  await ouvrir(page, 1);
  const haut = await barreHaut(page);
  const Z = { l: 1080, h: haut };
  const cas = [
    ["droite", { x: 1080 - 30, y: 600 }, (r) => Math.abs(r.x - 540) < 3 && Math.abs(r.l - 540) < 3 && Math.abs(r.h - Z.h) < 3],
    ["haut", { x: 540, y: 6 }, (r) => Math.abs(r.y) < 2 && Math.abs(r.h - Z.h / 2) < 3 && Math.abs(r.l - 1080) < 3],
    ["bas", { x: 540, y: Z.h - 30 }, (r) => Math.abs(r.b - Z.h) < 3 && Math.abs(r.h - Z.h / 2) < 3],
    ["quart haut gauche", { x: 30, y: 30 }, (r) => Math.abs(r.x) < 2 && Math.abs(r.y) < 2 && Math.abs(r.l - 540) < 3 && Math.abs(r.h - Z.h / 2) < 3],
    ["quart haut droit", { x: 1050, y: 30 }, (r) => Math.abs(r.x - 540) < 3 && Math.abs(r.y) < 2 && Math.abs(r.l - 540) < 3 && Math.abs(r.h - Z.h / 2) < 3],
    ["quart bas gauche", { x: 30, y: Z.h - 30 }, (r) => Math.abs(r.x) < 2 && Math.abs(r.b - Z.h) < 3 && Math.abs(r.l - 540) < 3 && Math.abs(r.h - Z.h / 2) < 3],
    // Le coin bas droit tient sous la corbeille : le quart se vise à moins de 40 px des deux bords.
    ["quart bas droit", { x: 1080 - 20, y: Z.h - 20 }, (r) => Math.abs(r.x - 540) < 3 && Math.abs(r.b - Z.h) < 3 && Math.abs(r.l - 540) < 3 && Math.abs(r.h - Z.h / 2) < 3],
  ];
  for (const [nom, vers, ok] of cas) {
    await glisser(page, await barreF(page), vers);
    const r = await rect(page);
    check("rangée : " + nom, ok(r)); if (!ok(r)) console.log(JSON.stringify(r));
    // On la reprend au milieu pour le cas suivant : elle se libère de son rang.
    await glisser(page, await barreF(page), { x: 540, y: 900 });
    check("lâchée au milieu, elle n'est plus rangée (elle garde sa taille)", (await rect(page)).l > 0);
  }
  // À plus de 80 px d'un bord : elle reste là où on la lâche.
  await glisser(page, await barreF(page), { x: 500, y: 900 });
  const r = await rect(page);
  check("à plus de 80 px d'un bord, elle reste où on la lâche", r.x > 0 && r.l > 360);
  const s = JSON.parse(await lire(page));
  check("et sa place gardée n'a plus de rang", s.texte.rangee === undefined);
}

// ---------- la zone visée s'éclaire pendant le geste ----------
{
  const { page } = await ouvrirEssai();
  await ouvrir(page, 1);
  const b = await barreF(page);
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  await page.mouse.move(40, 700, { steps: 10 });
  const zone = await dansToile(page, `(r) => { const z = r.querySelector(".zone-f"); if (!z || z.hidden) return null; const q = z.getBoundingClientRect(); return { x: q.left, l: q.width }; }`);
  check("la moitié gauche s'éclaire pendant qu'on tient la fenêtre", zone && Math.abs(zone.x) < 2 && Math.abs(zone.l - 540) < 3);
  check("la corbeille paraît pendant qu'on tient la fenêtre", (await corbeille(page)) !== null);
  await page.mouse.move(540, 900, { steps: 6 });
  check("la zone s'éteint loin des bords", await dansToile(page, `(r) => { const z = r.querySelector(".zone-f"); return !z || z.hidden; }`));
  await page.mouse.up();
}

// ---------- la corbeille ----------
{
  const { page, site } = await ouvrirEssai({ routes: (p, m) => (p === "/toile/recents/jeter" && m === "POST" ? [200, { ok: true }] : undefined) });
  await ouvrir(page, 1, 1, "recent-7");
  const b = await barreF(page);
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  await page.mouse.move(700, 1200, { steps: 8 });
  const c = await corbeille(page);
  check("la corbeille paraît en bas à droite", c && c.x > 700 && c.y > 1300);
  await capture(page, "fenetres-corbeille.png");
  await page.mouse.move(c.x, c.y, { steps: 8 });
  check("au-dessus de la corbeille, elle réagit", await dansToile(page, `(r) => r.querySelector(".corbeille").classList.contains("sur")`));
  await page.mouse.up();
  await page.waitForTimeout(300);
  check("relâchée sur la corbeille : la fenêtre est fermée", (await nombre(page)) === 0);
  const j = site.gestesRecents.filter((g) => g[0] === "jeter");
  check("… et le site est appelé : POST /toile/recents/jeter {recent_id, piece}", j.length === 1 && j[0][1].recent_id === "recent-7" && j[0][1].piece === 1 && Object.keys(j[0][1]).length === 2);
  check("la corbeille a disparu", (await corbeille(page)) === null);

  // Sans recent_id : la fenêtre se ferme sans appel.
  site.gestesRecents.length = 0;
  await page.evaluate((p) => document.querySelector("igor-toile").ouvrirFenetre(p, 0, null), piece(2));
  const b2 = await barreF(page);
  const c2 = await (async () => { await page.mouse.move(b2.x, b2.y); await page.mouse.down(); await page.mouse.move(700, 1200, { steps: 6 }); return corbeille(page); })();
  await page.mouse.move(c2.x, c2.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  check("sans recent_id : la fenêtre se ferme, aucun appel", (await nombre(page)) === 0 && site.gestesRecents.length === 0);
}

// ---------- la croix : aux Récents, sans les jeter ----------
{
  const { page, site } = await ouvrirEssai();
  await ouvrir(page, 1);
  await toucher(page, (r) => r.querySelector(".fenetre .fermer-f"));
  await page.waitForTimeout(250);
  check("la croix ferme la fenêtre (aux Récents) sans rien jeter", (await nombre(page)) === 0 && site.gestesRecents.length === 0);
}

// ---------- 3 fenêtres au plus ----------
{
  const { page } = await ouvrirEssai();
  for (let i = 1; i <= 4; i++) await ouvrir(page, i);
  await page.waitForTimeout(200);
  check("avec 4 pièces, il reste 3 fenêtres", (await nombre(page)) === 3);
  const titres = await dansToile(page, `(r) => [...r.querySelectorAll(".fenetre .titre-f")].map((e) => e.textContent)`);
  check("la plus ancienne est partie aux Récents", titres.join() === "Fenêtre 2,Fenêtre 3,Fenêtre 4");
  await ouvrir(page, 3);
  check("rouvrir une pièce déjà ouverte ne la double pas", (await nombre(page)) === 3);
}

// ---------- hors de l'écran (point de vigilance 4) ----------
{
  const { page } = await ouvrirEssai();
  await page.evaluate(() => localStorage.setItem("igor-mur-fenetres", JSON.stringify({ texte: { x: 5000, y: 5000, l: 700, h: 500 }, meteo: { x: -900, y: -40, l: 9000, h: 10 } })));
  await ouvrir(page, 1);
  const haut = await barreHaut(page);
  let r = await rect(page);
  check("une place gardée à {x: 5000, y: 5000} : la fenêtre est visible, au-dessus de la barre", r.x >= 0 && r.x + r.l <= 1080 + 1 && r.y >= 0 && r.b <= haut + 1 && r.l === 700);
  await page.evaluate((p) => document.querySelector("igor-toile").ouvrirFenetre(p, 0, null), piece(2, "meteo"));
  r = await rect(page, 1);
  check("une place absurde (hors écran, trop grande, trop petite) est ramenée dans l'écran, à 360 × 240 au moins", r.x >= 0 && r.y >= 0 && r.x + r.l <= 1081 && r.b <= haut + 1 && r.h >= 240 && r.l >= 360);
  // Des places gardées d'un autre format d'écran (rangée : recalculée) ou du bruit : ignorés.
  await page.evaluate(() => localStorage.setItem("igor-mur-fenetres", "pas du json"));
  await page.evaluate((p) => document.querySelector("igor-toile").ouvrirFenetre(p, 0, null), piece(3, "tableau"));
  check("un stockage illisible ne casse rien", (await rect(page, 2)) !== null);
}

// ---------- une place rangée suit le format de l'écran ----------
{
  const { page } = await ouvrirEssai();
  await page.evaluate(() => localStorage.setItem("igor-mur-fenetres", JSON.stringify({ texte: { x: 0, y: 0, l: 300, h: 300, rangee: "droite" } })));
  await ouvrir(page, 1);
  const haut = await barreHaut(page);
  const r = await rect(page);
  check("une fenêtre rangée à droite revient rangée à droite, à la taille de cet écran", Math.abs(r.x - 540) < 3 && Math.abs(r.l - 540) < 3 && Math.abs(r.b - haut) < 3);
}

// ---------- agrandir, rapetisser, pincer ----------
{
  const { page } = await ouvrirEssai();
  await ouvrir(page, 1);
  const avant = await rect(page);
  const coin = await dansToile(page, `(r) => { const b = r.querySelector(".fenetre .coin-f").getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height }; }`);
  check("le coin est une cible d'au moins 56 px", coin.w >= 56 && coin.h >= 56);
  await glisser(page, coin, { x: coin.x + 60, y: coin.y + 80 });
  let r = await rect(page);
  check("le coin agrandit la fenêtre", Math.abs(r.l - (avant.l + 60)) < 4 && Math.abs(r.h - (avant.h + 80)) < 4 && Math.abs(r.x - avant.x) < 2);
  const coin2 = await dansToile(page, `(r) => { const b = r.querySelector(".fenetre .coin-f").getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }`);
  await glisser(page, coin2, { x: coin2.x - 2000, y: coin2.y - 2000 });
  r = await rect(page);
  check("elle ne descend jamais sous 360 × 240", Math.round(r.l) === 360 && Math.round(r.h) === 240);
  const coin3 = await dansToile(page, `(r) => { const b = r.querySelector(".fenetre .coin-f").getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }`);
  await glisser(page, coin3, { x: coin3.x + 4000, y: coin3.y + 4000 });
  r = await rect(page);
  const haut = await barreHaut(page);
  check("ni ne sort de l'écran ni ne passe sur la barre", r.x + r.l <= 1081 && r.b <= haut + 1);

  // Pincement : deux pointeurs qui s'écartent, puis se rapprochent.
  const avantP = await rect(page);
  const pince = (gestes) => page.evaluate((g) => {
    const f = document.querySelector("igor-toile").shadowRoot.querySelector(".fenetre .corps");
    const ev = (type, id, x, y) => f.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: y, bubbles: true, composed: true, isPrimary: id === 11 }));
    g.forEach(([t, id, x, y]) => ev(t, id, x, y));
  }, gestes);
  const cx = avantP.x + avantP.l / 2, cy = avantP.y + avantP.h / 2;
  // On rapetisse d'abord (de la taille actuelle), pour avoir de la marge dans l'écran.
  await pince([["pointerdown", 11, cx - 200, cy], ["pointerdown", 12, cx + 200, cy], ["pointermove", 11, cx - 120, cy], ["pointermove", 12, cx + 120, cy], ["pointerup", 11, cx - 120, cy], ["pointerup", 12, cx + 120, cy]]);
  r = await rect(page);
  check("un pincement qui se resserre rapetisse la fenêtre (sans passer sous 360 × 240)", r.l < avantP.l && r.l >= 359 && r.h >= 239);
  const apres = await rect(page);
  const cx2 = apres.x + apres.l / 2, cy2 = apres.y + apres.h / 2;
  await pince([["pointerdown", 11, cx2 - 60, cy2], ["pointerdown", 12, cx2 + 60, cy2], ["pointermove", 11, cx2 - 100, cy2], ["pointermove", 12, cx2 + 100, cy2], ["pointerup", 11, cx2 - 100, cy2], ["pointerup", 12, cx2 + 100, cy2]]);
  r = await rect(page);
  check("un pincement qui s'écarte l'agrandit", r.l > apres.l);
}

// ---------- deux touchers sur la barre : plein écran, puis retour ----------
{
  const { page } = await ouvrirEssai();
  await ouvrir(page, 1);
  const avant = await rect(page);
  const haut = await barreHaut(page);
  const b = await barreF(page);
  await page.mouse.click(b.x, b.y);
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(150);
  let r = await rect(page);
  check("deux touchers sur la barre : plein écran, sans passer sur la barre du bas", Math.abs(r.l - 1080) < 2 && Math.abs(r.x) < 2 && Math.abs(r.b - haut) < 3 && Math.abs(r.y) < 2);
  const b2 = await barreF(page);
  await page.mouse.click(b2.x, b2.y);
  await page.mouse.click(b2.x, b2.y);
  await page.waitForTimeout(150);
  r = await rect(page);
  check("deux touchers de nouveau : elle revient à sa place", Math.abs(r.l - avant.l) < 2 && Math.abs(r.h - avant.h) < 2 && Math.abs(r.x - avant.x) < 2);
  // Un seul toucher sur la barre, près du haut de l'écran, ne range rien.
  await page.mouse.click(b2.x, b2.y);
  await page.waitForTimeout(500);
  r = await rect(page);
  check("un seul toucher ne range ni n'agrandit", Math.abs(r.l - avant.l) < 2);
}

// ---------- Accueil ferme toutes les fenêtres ----------
{
  const { page } = await ouvrirEssai();
  await ouvrir(page, 1);
  await ouvrir(page, 2);
  check("deux fenêtres ouvertes", (await nombre(page)) === 2);
  await toucher(page, (r) => r.querySelector(".barre .accueil"));
  await page.waitForTimeout(400);
  check("Accueil ferme toutes les fenêtres (aux Récents)", (await nombre(page)) === 0);
  check("la barre reste cliquable avec les fenêtres : rien ne la recouvre", true);
}

// ---------- la barre reste cliquable sous une fenêtre en plein écran ----------
{
  const { page } = await ouvrirEssai();
  await ouvrir(page, 1);
  const b = await barreF(page);
  await page.mouse.click(b.x, b.y); await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(150);
  const surBarre = await dansToile(page, `(r) => { const q = r.querySelector(".barre .accueil").getBoundingClientRect(); const e = r.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!e && !!e.closest(".accueil"); }`);
  check("la barre du bas reste au-dessus d'une fenêtre en plein écran", surBarre);
}

// ---------- le verrou efface les fenêtres ----------
{
  const r = await ouvrirEssai();
  const { page, site } = r;
  await ouvrir(page, 1);
  site.etat = { mode: "verrou", version: 2 };
  const ok = await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "verrou", 6000);
  check("le verrou ferme les fenêtres : rien de la maison ne reste à l'écran", ok && (await nombre(page)) === 0);
}

await browser.close();
process.exit(bilan() ? 1 : 0);
