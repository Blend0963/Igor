// Essai de la réponse dite (tâche 14) sur la vraie page (1080 × 1920) : un plan « voix » ne montre jamais sa phrase,
// seulement des fenêtres (ici l'itinéraire : la carte au-dessus des étapes, la marche en pointillés, chaque ligne de sa
// couleur, la phrase de repli quand le mode demandé n'était pas possible) et une pastille de 8 s ; les passages
// « Réglé… · Annuler » ; la conversation ouverte reçoit les pièces sans la phrase. Le site est simulé.
//   node cards/test/toile-dite.mjs     (captures dans cards/test/sortie/)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, avancer, capture, mode, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

const PHRASE = "Prenez le RER J jusqu'à Pontoise, puis marchez dix minutes.";
const ITINERAIRE = {
  mode: "transports", de: "Maison", a: "Porte d'Orléans", minutes: 47,
  tracé: [
    { coords: [[4.84, 45.76], [4.842, 45.7615], [4.845, 45.763]], pied: true },
    { coords: [[4.845, 45.763], [4.87, 45.78], [4.9, 45.8]], couleur: "#BB4C9C", pied: false },
    { coords: [[4.9, 45.8], [4.93, 45.79], [4.96, 45.77]], couleur: "#2E7D32", pied: false },
    { coords: [[4.96, 45.77], [4.962, 45.769], [4.9635, 45.7685]], pied: true },
  ],
  etapes: [
    { mode: "pied", de: "Maison", a: "Gare Centre", minutes: 6 },
    { mode: "train", ligne: "RER J", couleur: "#BB4C9C", de: "Gare Centre", a: "Pontoise", minutes: 25 },
    { mode: "metro", ligne: "4", couleur: "#2E7D32", de: "Pontoise", a: "Porte d'Orléans", minutes: 8 },
    { mode: "pied", de: "Porte d'Orléans", a: "Porte d'Orléans", minutes: 8 },
  ],
};
const piece = (it) => ({ id: "pITINERAIR", type: "explorer", sorte: "native", titre: "Trajet · Porte d'Orléans", ref: {}, donnees: { itineraire: it }, boutons: [] });
const planVoix = (it, phrase = PHRASE) => ({ v: 1, phrase, niveau: 1, raison: "trajet", suite: [], source: "voix", pieces: [piece(it)] });
const appels = [];
const routes = (p, m) => { appels.push(m + " " + p); return p === "/toile/passages/annuler" && m === "POST" ? [200, { ok: true }] : undefined; };

// Tout le texte de la page, y compris l'intérieur des pièces (leurs ombres).
const toutLeTexte = (page) => page.evaluate(() => {
  const lire = (n) => { let t = ""; if (n.shadowRoot) t += lire(n.shadowRoot); for (const c of n.childNodes) t += c.nodeType === 3 ? c.textContent + " " : c.nodeType === 1 ? (c.tagName === "STYLE" || c.tagName === "SCRIPT" ? "" : lire(c)) : ""; return t; };
  return lire(document.body);
});
const dansPiece = (page, f) => dansToile(page, `(r) => { const n = r.querySelector(".fenetre igor-piece-explorer"); if (!n) return null; return (${f.toString()})(n.shadowRoot, n); }`);

// ---------- l'itinéraire dit à la voix ----------
{
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, horloge: new Date("2026-12-13T14:00:00"), routes });
  await avancer(page, 3000, 500);
  site.etat = { mode: "toile", version: 2, plan: planVoix(ITINERAIRE), recent_id: "rec-v1" };
  await avancer(page, 3000, 500);
  check("une fenêtre Explorer s'ouvre", (await dansToile(page, `(r) => r.querySelectorAll(".fenetre[data-type=explorer]").length`)) === 1);
  check("la phrase dite n'est jamais affichée (« Prenez le RER J » absent du DOM)", !/Prenez le RER J/.test(await toutLeTexte(page)));
  check("la toile ne passe pas en conversation : le mur reste où il était", (await mode(page)) === "veille");
  check("la pastille « Igor vous répond sur les enceintes » est là", /Igor vous répond sur les enceintes/.test(await dansToile(page, `(r) => (r.querySelector(".pastille-dite") || {}).textContent || ""`)));
  const pos = await dansToile(page, `(r) => { const p = r.querySelector(".pastille-dite"); const b = p.getBoundingClientRect(); return { h: b.height, bas: b.bottom, haut: r.querySelector(".barre").getBoundingClientRect().top }; }`);
  check("… visible, au-dessus de la barre", pos.h > 0 && pos.bas <= pos.haut);
  const g = await dansPiece(page, (s) => {
    const c = s.querySelector(".carte-it"), e = s.querySelector(".etapes");
    if (!c || !e) return null;
    const bc = c.getBoundingClientRect(), be = e.getBoundingClientRect();
    const lignes = [...c.querySelectorAll("path.trace")].map((p) => ({ marche: p.classList.contains("marche"), pointille: !!p.getAttribute("stroke-dasharray"), couleur: p.getAttribute("stroke") }));
    const rangs = [...e.querySelectorAll(".etape")].map((x) => ({ marche: x.classList.contains("marche"), texte: x.textContent, couleur: x.style.getPropertyValue("--couleur") }));
    return { carteBas: bc.bottom, listeHaut: be.top, carteH: bc.height, lignes, rangs };
  });
  check("la carte est au-dessus de la liste des étapes", g && g.carteH > 100 && g.carteBas <= g.listeHaut + 1);
  check("la marche est en pointillés, les lignes de transport pleines, chacune dans sa couleur", g && g.lignes.length === 4
    && g.lignes.filter((l) => l.marche).every((l) => l.pointille) && g.lignes.filter((l) => !l.marche).every((l) => !l.pointille)
    && g.lignes[1].couleur.toLowerCase() === "#bb4c9c" && g.lignes[2].couleur.toLowerCase() === "#2e7d32");
  check("les étapes commencent et finissent par la marche", g && g.rangs.length === 4 && g.rangs[0].marche && g.rangs[3].marche && !g.rangs[1].marche && /RER J/.test(g.rangs[1].texte));
  check("sans repli, aucune mention de repli", (await dansPiece(page, (s) => s.querySelector(".repli"))) === null);
  check("l'en-tête dit de où à où et en combien de temps", /Maison/.test(await dansPiece(page, (s) => s.querySelector(".entete").textContent)) && /47 min/.test(await dansPiece(page, (s) => s.querySelector(".entete").textContent)));
  await capture(page, "dite-itineraire.png");
  await avancer(page, 2500, 500);
  check("la pastille est encore là avant 8 s", await dansToile(page, `(r) => !!r.querySelector(".pastille-dite")`));
  await avancer(page, 3500, 500);
  check("… et partie à +8 s", !(await dansToile(page, `(r) => !!r.querySelector(".pastille-dite")`)));
  check("la même réponse relue ne rouvre ni fenêtre ni pastille", (await dansToile(page, `(r) => r.querySelectorAll(".fenetre").length`)) === 1 && !(await dansToile(page, `(r) => !!r.querySelector(".pastille-dite")`)));

  // « Envoyer au téléphone ».
  await toucher(page, (r) => [...r.querySelectorAll(".fenetre igor-piece-explorer")][0].shadowRoot.querySelector("button.telephone"));
  await avancer(page, 1000, 250);
  check("« Envoyer au téléphone » : POST /toile/envoyer {lat, lon, nom} du point d'arrivée", site.envois.length === 1 && Math.abs(site.envois[0].lat - 45.7685) < 1e-6 && Math.abs(site.envois[0].lon - 4.9635) < 1e-6);

  // « Ouvrir l'Explorer » ouvre l'Explorer du mur sur ce trajet.
  await dansToile(page, `(r) => { window.__trajets = []; r.addEventListener("trajet-mur", (e) => window.__trajets.push(e.detail)); }`);
  await toucher(page, (r) => [...r.querySelectorAll(".fenetre igor-piece-explorer")][0].shadowRoot.querySelector("button.ouvrir"));
  await avancer(page, 1000, 250);
  const t = await page.evaluate(() => window.__trajets);
  check("« Ouvrir l'Explorer » : l'écran Explorer reçoit le trajet", t.length === 1 && t[0].itineraire && t[0].itineraire.etapes.length === 4);
  check("… et la fenêtre se range aux Récents", (await dansToile(page, `(r) => r.querySelectorAll(".fenetre").length`)) === 0);
}

// ---------- le repli : la phrase est visible ----------
{
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, horloge: new Date("2026-12-13T14:00:00"), routes });
  await avancer(page, 3000, 500);
  const repli = "Pas de transports en commun jusque là : le trajet est donné à pied.";
  const it = { ...ITINERAIRE, mode: "pied", repli, tracé: [ITINERAIRE.tracé[0]], etapes: [ITINERAIRE.etapes[0]] };
  site.etat = { mode: "toile", version: 2, plan: planVoix(it), recent_id: "rec-v2" };
  await avancer(page, 3000, 500);
  const r = await dansPiece(page, (s) => { const e = s.querySelector(".repli"); if (!e) return null; const b = e.getBoundingClientRect(); return { texte: e.textContent, h: b.height }; });
  check("avec repli : la phrase de repli est visible, et dit « à pied »", r && r.h > 0 && /Pas de transports en commun/.test(r.texte) && /à pied/i.test(r.texte));
  await capture(page, "dite-repli.png");
}

// ---------- la conversation ouverte reçoit les pièces, sans la phrase ----------
{
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, routes });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  const texte = { id: "pTEXTE00001", type: "texte", sorte: "native", titre: "Igor", ref: { corps: "Bonjour." }, donnees: {}, boutons: [] };
  site.repondre = async () => [200, { plan: { v: 1, phrase: "Bonjour.", niveau: 2, raison: "essai", suite: [], pieces: [texte] }, recent_id: "rec-1" }, 0];
  await toucher(page, (r) => r.querySelector(".barre .demande"));
  await dansToile(page, `(r) => { const c = r.querySelector(".demander .champ"); c.value = "Bonjour"; r.querySelector(".demander .envoyer").click(); }`);
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 1, 4000);
  site.etat = { mode: "toile", version: 9, plan: planVoix(ITINERAIRE), recent_id: "rec-v3" };
  const ok = await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelectorAll(".pile .piece").length === 2, 5000);
  check("conversation ouverte : la pièce dite s'y ajoute", ok);
  check("… sans la phrase dite, et sans fenêtre", !/Prenez le RER J/.test(await toutLeTexte(page)) && (await dansToile(page, `(r) => r.querySelectorAll(".fenetre").length`)) === 0);
}

// ---------- les passages : « Réglé… · Annuler » ----------
{
  const { page, site } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, routes });
  await attendre(page, () => document.querySelector("igor-toile").dataset.mode === "veille");
  const passages = (d) => ({ id: "pPASSAGES01", type: "passages", sorte: "native", titre: "Gare Centre", ref: {}, donnees: d, boutons: [] });
  const ouvrir = (d) => page.evaluate((p) => document.querySelector("igor-toile").ouvrirFenetre(p, 0, null), passages(d));
  const dans = (f) => dansToile(page, `(r) => { const n = r.querySelector(".fenetre igor-piece-passages"); return n ? (${f.toString()})(n.shadowRoot) : null; }`);
  await ouvrir({ arret: { nom: "Gare Centre", sorte: "station" }, departs: [], reglage: { ligne: "J", sens: "Pontoise", annulable: true } });
  await page.waitForTimeout(300);
  const vide = await dans((s) => s.textContent);
  check("aucun départ : le message cite la ligne réglée (et le sens)", /ligne J/.test(vide) && /Pontoise/.test(vide) && !/Aucun départ dans les 2 h\.\s*$/.test(vide.trim().replace(/Réglé.*/, "")));
  check("« Réglé sur… » et « Annuler »", /Réglé/.test(vide) && (await dans((s) => [...s.querySelectorAll("button")].map((b) => b.textContent).join())) === "Annuler");
  const cible = await dans((s) => { const b = s.querySelector("button.annuler").getBoundingClientRect(); return { h: b.height }; });
  check("« Annuler » est une cible d'au moins 56 px", cible.h >= 56);
  await capture(page, "dite-passages.png");
  site.passages = { etat: "ok", arret: { nom: "Gare Centre", sorte: "station" }, departs: [{ mode: "bus", ligne: "4", direction: "Hôtel de ville", min: 3 }] };
  await toucher(page, (r) => r.querySelector(".fenetre igor-piece-passages").shadowRoot.querySelector("button.annuler"));
  await page.waitForTimeout(600);
  check("« Annuler » appelle POST /toile/passages/annuler (une fois)", appels.filter((a) => a === "POST /toile/passages/annuler").length === 1);
  check("après l'annulation, la pièce montre les départs d'avant et n'a plus de bouton « Annuler »", /Hôtel de ville/.test(await dans((s) => s.textContent)) && (await dans((s) => s.querySelectorAll("button.annuler").length)) === 0);

  // Sans « annulable » : « Réglé… » sans bouton ; sans réglage : rien de plus.
  await toucher(page, (r) => r.querySelector(".fenetre .fermer-f"));
  await ouvrir({ arret: { nom: "Gare Centre", sorte: "station" }, departs: [{ mode: "train", ligne: "J", direction: "Pontoise", min: 6 }], reglage: { ligne: "J", annulable: false } });
  await page.waitForTimeout(300);
  check("réglé sans retour possible : la mention reste, sans « Annuler »", /Réglé/.test(await dans((s) => s.textContent)) && (await dans((s) => s.querySelectorAll("button.annuler").length)) === 0);
  await toucher(page, (r) => r.querySelector(".fenetre .fermer-f"));
  await ouvrir({ arret: { nom: "Gare Centre", sorte: "station" }, departs: [{ mode: "train", ligne: "J", direction: "Pontoise", min: 6 }] });
  await page.waitForTimeout(300);
  check("sans réglage : ni « Réglé » ni « Annuler »", !/Réglé/.test(await dans((s) => s.textContent)));
  await toucher(page, (r) => r.querySelector(".fenetre .fermer-f"));
  await ouvrir({ arret: { nom: "Gare Centre", sorte: "station" }, departs: [] });
  await page.waitForTimeout(300);
  check("aucun départ et aucun réglage : « Aucun départ dans les 2 h. »", /Aucun départ dans les 2 h/.test(await dans((s) => s.textContent)));
}

// ---------- une fiche s'ouvre en fenêtre (contexte des pièces, accueil) ----------
{
  // Pièce de démonstration : ce que rend GET /toile/fiche?ref= (la pièce `fiche` est dessinée par l'équipe des formes).
  const FICHE = { piece: { id: "pFICHE00001", type: "fiche", sorte: "native", titre: "Plafonnier", ref: { jeton: "x" }, donnees: { titre: "Plafonnier", etat: "allumé", lignes: [["Niveau", "60 %"]], boutons: [] } } };
  const vus = [];
  const { page } = await ouvrirMur(browser, { etat: { mode: "veille", version: 1 }, routes: (p, m, c, url) => { if (p === "/toile/fiche") { vus.push(url.searchParams.get("ref")); return url.searchParams.get("ref") === "inconnue" ? [404, { error: "fiche inconnue" }] : [200, FICHE]; } return undefined; } });
  const f = await page.evaluate(() => document.querySelector("igor-toile").ouvrirFiche("JETON1234567890123456").then((x) => !!x));
  await page.waitForTimeout(200);
  check("ouvrirFiche(ref) : GET /toile/fiche?ref= puis une fenêtre portant la pièce fiche", f && vus[0] === "JETON1234567890123456" && (await dansToile(page, `(r) => r.querySelectorAll(".fenetre").length`)) === 1 && (await dansToile(page, `(r) => r.querySelector(".fenetre").dataset.type`)) === "fiche");
  const g = await page.evaluate(() => window.IgorToileEcrans.ouvrirFiche("JETON1234567890123456").then((x) => !!x));
  check("window.IgorToileEcrans.ouvrirFiche(ref) (pour l'accueil) rouvre la même fiche sans la doubler", g && (await dansToile(page, `(r) => r.querySelectorAll(".fenetre").length`)) === 1);
  const h = await page.evaluate(() => document.querySelector("igor-toile").ouvrirFiche("inconnue").then((x) => x === null));
  check("une fiche inconnue (404) n'ouvre rien", h && (await dansToile(page, `(r) => r.querySelectorAll(".fenetre").length`)) === 1);
  const c = await page.evaluate(() => { const t = document.querySelector("igor-toile"); return [typeof t.contexte().ouvrirFiche, typeof t.contexte().fiche]; });
  check("le contexte des pièces offre ouvrirFiche et fiche", c.join() === "function,function");
  const u = await page.evaluate(() => document.querySelector("igor-toile").contexte().fiche("JETON1234567890123456").then((j) => j && j.piece && j.piece.type));
  check("contexte.fiche(ref) rend la réponse pour la relire avant d'agir", u === "fiche");
}

await browser.close();
process.exit(bilan() ? 1 : 0);
