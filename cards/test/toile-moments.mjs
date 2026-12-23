// Essai de l'accueil composé (« En ce moment ») et de la barre à quatre boutons (tâche 12, mur autonome).
// Le site est simulé (GET /toile/accueil, POST /toile/moment/repondre, /pieces/agir) ; la vraie page 1080 × 1920.
//   node cards/test/toile-moments.mjs     (capture : cards/test/sortie/accueil-compose.png)
import { mkdirSync } from "node:fs";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, attendre, capture, ACCUEIL, SORTIE } from "./toile-banc.mjs";

mkdirSync(SORTIE, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();

// Les boutons ont la forme réelle du cœur (en-ce-moment.ts, propositions.ts) : la page n'en ajoute aucun.
const BOUTONS = {
  sonnette: [{ libelle: "Ignorer", choix: "non" }],
  alerte: [{ libelle: "Voir", choix: "oui" }, { libelle: "Plus tard", choix: "plus_tard" }],
  fin: [{ libelle: "OK", choix: "non" }],
  proposition: [{ libelle: "Oui", choix: "oui" }, { libelle: "Non", choix: "non" }, { libelle: "Plus tard", choix: "plus_tard" }],
  bientot: [], en_cours: [], epingle: [{ libelle: "Retirer", choix: "non" }],
};
const M = (id, genre, titre, extra = {}) => ({ id, genre, titre, icone: "mdi:x", boutons: (BOUTONS[genre] || BOUTONS.proposition).map((b) => ({ ...b })), ...extra });
const CINQ = [
  M("sonnette-aaaaaaaaaaaa", "sonnette", "On sonne à l'entrée", { sous_titre: "Il y a une minute" }),
  M("alerte-bbbbbbbbbbbb", "alerte", "Fumée au garage"),
  M("fin-cccccccccccc", "fin", "La lessive est finie"),
  M("bientot-dddddddddddd", "bientot", "Dentiste dans 40 min"),
  M("en_cours-eeeeeeeeeeee", "en_cours", "Musique : un titre"),
];
const PROP = M("proposition-ffffffffffff", "proposition", "Départ dans 40 min", { sous_titre: "Voir les passages ?" });
const accueilAvec = (moments, autres = 0, plus = {}) => ({ ...ACCUEIL, moments, autres, ...plus });
const textes = (page, sel) => dansToile(page, (r, s) => [...r.querySelectorAll(s)].filter((e) => e.offsetParent).map((e) => e.textContent.trim()), sel);

// Le site : un journal des réponses, et la réponse choisie par l'essai.
function routes(s) {
  return (p, m, corps) => {
    if (p === "/toile/moment/repondre" && m === "POST") { s.reponses.push(corps); const r = s.repondre(corps); return r; }
    if (p === "/toile/fiche" && m === "GET") { s.fiches++; return [200, { piece: { id: "pFFFFFFFFFF", type: "fiche", sorte: "native", titre: "Entrée", ref: {}, donnees: { titre: "Entrée", lignes: [], boutons: [] } } }]; }
    return undefined;
  };
}
const nouveau = (extra = {}) => ({ reponses: [], fiches: 0, repondre: () => [200, { ok: true }], ...extra });

// ----- cinq moments : trois cartes et « et 1 autre » ; « Oui » -----
{
  const s = nouveau();
  const { page, site, context } = await ouvrirMur(browser, { accueil: accueilAvec(CINQ), routes: routes(s) });
  // Comme le vrai site : le moment répondu n'est plus rendu à la relecture suivante.
  s.repondre = (c) => { site.accueil = accueilAvec(CINQ.filter((m) => m.id !== c.id)); return [200, { ok: true }]; };
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  const cartes = await textes(page, ".pan.accueil .moments .moment .titre");
  check("cinq moments : trois cartes", cartes.length === 3);
  check("la sonnette passe en tête de l'accueil", cartes[0] === "On sonne à l'entrée");
  // Le rendez-vous proche est déjà dans la carte « Aujourd'hui » : il ne revient pas dans les moments.
  check("« et 1 autre »", (await textes(page, ".moments .autres")).join() === "et 1 autre");
  check("chaque bouton de carte a un texte et fait 56 px au moins", await dansToile(page, (r) => [...r.querySelectorAll(".moments .moment button")].every((b) => b.textContent.trim() && b.getBoundingClientRect().height >= 56)));
  check("« Aujourd'hui » et « Épinglé » restent sous les moments (croquis 175)", await dansToile(page, (r) => !r.querySelector(".carte.agenda").hidden && !r.querySelector(".pan.accueil .carte.epingles").hidden));
  check("les boutons sont exactement ceux du cœur : sonnette [Ignorer], alerte [Voir, Plus tard], fin [OK]", JSON.stringify(await dansToile(page, (r) => [...r.querySelectorAll(".pan.accueil .moments .moment")].map((c) => [...c.querySelectorAll("button")].map((b) => b.textContent.trim())))) === JSON.stringify([["Ignorer"], ["Voir", "Plus tard"], ["OK"]]));
  await capture(page, "accueil-compose.png");
  await toucher(page, (r) => [...r.querySelectorAll(".moments .moment")][1].querySelector("button"));
  await page.waitForTimeout(300);
  check("« Oui » envoie {id, choix: \"oui\"}", s.reponses.length === 1 && JSON.stringify(s.reponses[0]) === JSON.stringify({ id: "alerte-bbbbbbbbbbbb", choix: "oui" }));
  check("la carte répondue disparaît", (await textes(page, ".pan.accueil .moments .moment .titre")).indexOf("Fumée au garage") < 0);
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ----- « et N autres » : un moment en plus de la liste de trois, autres donné par le site -----
{
  const s = nouveau();
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec(CINQ.slice(0, 3), 1), routes: routes(s) });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  check("« et 1 autre » au singulier", (await textes(page, ".moments .autres")).join() === "et 1 autre");
  await toucher(page, (r) => r.querySelector(".moments .autres"));
  check("« et N autres » ouvre la liste (un panneau)", await dansToile(page, (r) => !!r.querySelector(".moments .tous") && !r.querySelector(".moments .tous").hidden));
  await context.close();
}

// ----- zéro moment : aucune carte vide, des raccourcis -----
{
  const { page, site, context } = await ouvrirMur(browser, { accueil: accueilAvec([]), passages: { etat: "aucun" }, agenda: [] });
  await page.waitForTimeout(900);
  const etat = await dansToile(page, (r) => ({
    moments: [...r.querySelectorAll(".pan.accueil .moments")].some((e) => e.offsetParent),
    vides: [...r.querySelectorAll(".pan.accueil .carte")].filter((c) => c.offsetParent && !c.querySelector(":scope > div:not(.t)")?.childElementCount && !c.textContent.replace(c.querySelector(".t")?.textContent || "", "").trim()).length,
    passages: [...r.querySelectorAll(".pan.accueil .carte.passages")].some((e) => e.offsetParent),
    raccourcis: [...r.querySelectorAll(".pan.accueil .bas button")].filter((e) => e.offsetParent).map((e) => e.textContent.trim()),
  }));
  check("zéro moment : aucune zone « En ce moment »", !etat.moments);
  check("zéro moment : aucune carte vide", etat.vides === 0);
  check("passages « aucun » : la carte est absente", !etat.passages);
  check("les raccourcis : Tout éteindre, Explorer, Minuteur (et Musique quand elle est réglée)", etat.raccourcis.some((t) => t.startsWith("Tout éteindre")) && etat.raccourcis.includes("Explorer") && etat.raccourcis.includes("Minuteur"));
  check("aucune erreur de la page", !site.erreurs);
  await context.close();
}

// ----- la barre : Accueil, Maison, Demander à Igor, Son, et la veille -----
{
  const son = { v: 1, general: { volume: 40, muet: false, sortie: "enceintes" }, tele: { volume: 20 }, bluetooth: { actif: false, appareil: null } };
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([]), son });
  await attendre(page, () => { const b = document.querySelector("igor-toile").shadowRoot.querySelector(".barre .son"); return !!b && !b.hidden; });
  const bts = await dansToile(page, (r) => [...r.querySelectorAll(".barre button")].filter((b) => b.offsetParent).map((b) => ({ t: b.textContent.trim(), a: b.getAttribute("aria-label") || "", h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width, bas: b.getBoundingClientRect().bottom, droite: b.getBoundingClientRect().right })));
  const textesBarre = bts.filter((b) => b.t).map((b) => b.t);
  check("la barre : Accueil, Maison, Tout, Demander à Igor, Volume", ["Accueil", "Maison", "Tout", "Demander à Igor", "Volume"].every((t) => textesBarre.some((x) => x.startsWith(t))));
  check("la barre : cinq boutons exactement ; la sourdine et la veille sont au bas de l'accueil (croquis 193)", bts.length === 5 && await dansToile(page, (r) => ["sourdine", "veille"].every((c) => !!r.querySelector(".du-mur [data-pour=" + c + "]"))));
  check("la barre : chaque bouton a un texte", bts.every((b) => b.t));
  check("la barre : chaque bouton fait 56 px au moins et reste dans l'écran", bts.every((b) => b.h >= 56 && b.w >= 56 && b.droite <= 1080 && b.bas <= 1920));
  check("plus de rangée « ‹ Maison · Récents · Explorer › » ni de bascule Maison / Travail", await dansToile(page, (r) => !r.querySelector(".rangee") && !r.querySelector(".bascule")));
  await capture(page, "barre-quatre-boutons.png");
  await toucher(page, (r) => [...r.querySelectorAll(".barre button")].find((b) => b.textContent.trim() === "Maison"));
  await page.waitForTimeout(500);
  check("« Maison » ouvre l'écran de la Maison", (await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran)) === "maison");
  await toucher(page, (r) => r.querySelector(".barre .accueil"));
  await page.waitForTimeout(500);
  check("« Accueil » ramène l'accueil", (await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran)) === "accueil");
  await context.close();
}

// ----- la sonnette passe devant la conversation -----
{
  const s = nouveau();
  const plan = { phrase: "Voici la météo.", niveau: 2, raison: "essai", pieces: [{ type: "texte", corps: "Une réponse." }] };
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 3, plan }, accueil: accueilAvec(CINQ), routes: routes(s) });
  const vu = await attendre(page, () => { const e = document.querySelector("igor-toile").shadowRoot.querySelector(".sonnette-voile"); return e && !e.hidden && e.offsetParent; }, 6000);
  check("conversation ouverte : la sonnette passe devant", vu);
  check("la sonnette ne montre qu'elle (une carte), devant la conversation", await dansToile(page, (r) => r.querySelectorAll(".sonnette-voile .moment").length === 1 && r.querySelector(".sonnette-voile").textContent.includes("On sonne")));
  check("le voile de la sonnette laisse la barre au doigt", await dansToile(page, (r) => { const v = r.querySelector(".sonnette-voile").getBoundingClientRect(), b = r.querySelector(".barre").getBoundingClientRect(); return v.bottom <= b.top + 1; }));
  await toucher(page, (r) => r.querySelector(".sonnette-voile .moment button"));
  await page.waitForTimeout(400);
  check("« Ignorer » sur la sonnette : la réponse part, le voile se ferme", s.reponses.length === 1 && s.reponses[0].choix === "non" && await dansToile(page, (r) => r.querySelector(".sonnette-voile").hidden));
  await context.close();
}

// ----- la sonnette reste visible et touchable au-dessus de la conversation plein écran et des fenêtres -----
{
  const s = nouveau();
  const plan = { phrase: "Voici la météo.", niveau: 2, raison: "essai", pieces: [{ type: "texte", corps: "Une réponse." }] };
  const { page, context } = await ouvrirMur(browser, { etat: { mode: "toile", version: 3, plan }, accueil: accueilAvec(CINQ), routes: routes(s) });
  await attendre(page, () => { const e = document.querySelector("igor-toile").shadowRoot.querySelector(".sonnette-voile"); return e && !e.hidden && e.offsetParent; }, 6000);
  const piece = (i) => ({ id: "pf" + i, type: "texte", titre: "Fenêtre " + i, corps: "Contenu " + i });
  await page.evaluate((ps) => { const t = document.querySelector("igor-toile"); t.ouvrirFenetre(ps[0], 0, null); t.ouvrirFenetre(ps[1], 1, null); }, [piece(1), piece(2)]);
  await page.waitForTimeout(400);
  // Le point central du bouton de la sonnette est bien celui du voile : rien (conversation, fenêtre) ne passe devant.
  const devant = () => dansToile(page, (r) => {
    const b = r.querySelector(".sonnette-voile .moment button"); if (!b) return "pas de bouton";
    const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
    const e = r.elementFromPoint(x, y);
    return !!e && !!e.closest(".sonnette-voile");
  });
  check("la sonnette est au-dessus de la conversation et de deux fenêtres", (await devant()) === true);
  await page.evaluate(() => { const t = document.querySelector("igor-toile"); const f = t.fenetres; if (f && f.chaque) f.chaque((x) => { if (f.basculerPlein) try { f.basculerPlein(x); } catch (e) {} }); });
  await page.waitForTimeout(400);
  check("la sonnette reste au-dessus d'une fenêtre en plein écran", (await devant()) === true);
  await toucher(page, (r) => r.querySelector(".sonnette-voile .moment button"));
  await page.waitForTimeout(400);
  check("« Ignorer » touché par-dessus les fenêtres : la réponse part", s.reponses.length === 1 && s.reponses[0].choix === "non");
  await capture(page, "sonnette-devant-fenetres.png");
  await context.close();
}

// ----- le second toucher d'une action lourde -----
{
  const s = nouveau({ repondre: () => [200, { ok: false, confirmer: "Ouvrir le portail ?", nonce: "n-123", jeton: "P".repeat(22) }] });
  const agir = (b) => (b.confirme ? [200, { ok: true, message: "Portail ouvert." }] : [200, { ok: false, confirmer: "Ouvrir le portail ?", nonce: "n-123" }]);
  const { page, site, context } = await ouvrirMur(browser, { accueil: accueilAvec([CINQ[0]]), routes: routes(s), agir });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  await toucher(page, (r) => r.querySelector(".pan.accueil .moments .moment button"));
  await page.waitForTimeout(400);
  check("action lourde : la question du second toucher s'affiche", (await textes(page, ".confirmer .q")).join().includes("Ouvrir le portail"));
  check("action lourde : rien n'est parti avant le second toucher", site.agirs.length === 0);
  await toucher(page, (r) => [...r.querySelectorAll(".confirmer button")].find((b) => b.textContent === "Confirmer"));
  await page.waitForTimeout(400);
  check("second toucher : /pieces/agir reçoit le jeton, le nonce et la confirmation", site.agirs.length === 1 && site.agirs[0][0].jeton === "P".repeat(22) && site.agirs[0][0].confirme === true && site.agirs[0][0].nonce === "n-123");
  await context.close();
}
{
  const s = nouveau({ repondre: () => [200, { ok: false, confirmer: "Ouvrir le portail ?", nonce: "n-9", jeton: "P".repeat(22) }] });
  const { page, site, context } = await ouvrirMur(browser, { accueil: accueilAvec([CINQ[0]]), routes: routes(s), agir: () => [200, { ok: true }] });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  await toucher(page, (r) => r.querySelector(".pan.accueil .moments .moment button"));
  await page.waitForTimeout(300);
  await toucher(page, (r) => [...r.querySelectorAll(".confirmer button")].find((b) => b.textContent === "Annuler"));
  await page.waitForTimeout(300);
  check("second toucher refusé : rien n'est fait, la carte reste", site.agirs.length === 0 && (await textes(page, ".pan.accueil .moments .moment")).length === 1);
  await context.close();
}

// ----- un « Oui » déjà en cours (409) -----
{
  const s = nouveau({ repondre: () => [409, { error: "déjà en cours" }] });
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([CINQ[2]]), routes: routes(s) });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  await toucher(page, (r) => r.querySelector(".pan.accueil .moments .moment button"));
  await page.waitForTimeout(300);
  check("409 : « Déjà en cours »", (await textes(page, ".moments .moment .p-etat")).join().includes("Déjà en cours"));
  check("409 : la carte reste", (await textes(page, ".pan.accueil .moments .moment")).length === 1);
  await page.waitForTimeout(3300);
  check("« Déjà en cours » s'efface après 3 s", !(await textes(page, ".moments .moment .p-etat")).join().includes("Déjà en cours"));
  await context.close();
}

// ----- « Oui » suit `ouvrir` -----
{
  const s = nouveau({ repondre: () => [200, { ok: true, ouvrir: { ecran: "explorer" } }] });
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([PROP]), routes: routes(s) });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  await toucher(page, (r) => r.querySelector(".pan.accueil .moments .moment button"));
  await page.waitForTimeout(600);
  check("ouvrir « explorer » : l'Explorer s'ouvre", (await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran)) === "explorer");
  await context.close();
}
{
  const s = nouveau({ repondre: () => [200, { ok: true, ouvrir: { ecran: "passages" } }] });
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([PROP]), routes: routes(s) });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  await toucher(page, (r) => r.querySelector(".pan.accueil .moments .moment button"));
  await page.waitForTimeout(600);
  check("ouvrir « passages » : l'écran qui montre les passages (l'Explorer)", (await dansToile(page, (r) => r.querySelector(".ecrans").dataset.ecran)) === "explorer");
  await context.close();
}
{
  const s = nouveau({ repondre: () => [200, { ok: true, ouvrir: { ecran: "fiche", ref: "R".repeat(22) } }] });
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([CINQ[1]]), routes: routes(s) });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  await page.evaluate(() => { window.__fiches = []; document.querySelector("igor-toile").ouvrirFiche = (ref) => window.__fiches.push(ref); });
  await toucher(page, (r) => r.querySelector(".pan.accueil .moments .moment button"));
  await page.waitForTimeout(500);
  check("ouvrir « fiche » : la fenêtre modulable (ouvrirFiche de la toile) reçoit la référence", (await page.evaluate(() => window.__fiches)).join() === "R".repeat(22));
  await context.close();
}
{
  const s = nouveau({ repondre: () => [200, { ok: true, ouvrir: { ecran: "fiche", ref: "R".repeat(22) } }] });
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([CINQ[1]]), routes: routes(s) });
  await attendre(page, () => document.querySelector("igor-toile").shadowRoot.querySelector(".moments .moment"));
  await toucher(page, (r) => r.querySelector(".pan.accueil .moments .moment button"));
  await page.waitForTimeout(800);
  check("ouvrir « fiche » sans fenêtre modulable : la fiche est lue (GET /toile/fiche) et montrée", s.fiches === 1);
  await context.close();
}

// ----- les passages, chemin des arrêts épinglés (groupes) : « Aucun départ » cite la ligne réglée -----
{
  const geo = (c) => (c.startsWith("transit") ? [200, { enabled: true, ok: true, stop: { name: "Gare Centre" }, departures: [], reglage: { ligne: "T1", annulable: true } }] : null);
  const stockage = { "igor.mur.arret": JSON.stringify({ nom: "Gare Centre", lat: 48.85, lon: 2.35 }) };
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([]), geo, stockage });
  await page.waitForTimeout(1200);
  check("passages épinglés : « Aucun départ de la ligne T1 dans les 2 h. »", (await textes(page, ".carte.passages .vide")).join() === "Aucun départ de la ligne T1 dans les 2 h.");
  await context.close();
}
{
  const geo = (c) => (c.startsWith("transit") ? [200, { enabled: true, ok: true, stop: { name: "Gare Centre" }, departures: [] }] : null);
  const stockage = { "igor.mur.arret": JSON.stringify({ nom: "Gare Centre", lat: 48.85, lon: 2.35 }) };
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([]), geo, stockage });
  await page.waitForTimeout(1200);
  check("passages épinglés sans ligne réglée : « Aucun départ dans les 2 h. »", (await textes(page, ".carte.passages .vide")).join() === "Aucun départ dans les 2 h.");
  await context.close();
}

// ----- les passages : « Aucun départ » cite la ligne réglée -----
{
  const { page, context } = await ouvrirMur(browser, { accueil: accueilAvec([]), passages: { etat: "ok", arret: { nom: "Gare Centre", sorte: "station" }, departs: [], reglage: { ligne: "T1", annulable: true } } });
  await page.waitForTimeout(900);
  check("passages : « Aucun départ de la ligne T1 dans les 2 h. »", (await textes(page, ".carte.passages .vide")).join() === "Aucun départ de la ligne T1 dans les 2 h.");
  await context.close();
}

await browser.close();
process.exit(bilan() ? 1 : 0);
