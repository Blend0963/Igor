// Essai de la feuille d'options de la Maison du mur (1080 × 1920, conception du mur complet L1) : l'appui long sur
// une ligne d'appareil ouvre la feuille ; ses curseurs, couleurs et préréglages envoient une valeur avec un jeton,
// ses boutons un jeton ; les rangées passent à la ligne ; un appareil sans contrôle n'a aucun bouton. Le site est
// simulé (noms génériques).
//   node cards/test/toile-options.mjs     (captures L1-*.png dans cards/test/sortie/, ou dans $CAPTURES)
import path from "node:path";
import { playwright, check, bilan, ouvrirMur, dansToile, toucher, centre, attendre, SORTIE } from "./toile-banc.mjs";

const { chromium } = playwright();
const browser = await chromium.launch();
const DOSSIER = process.env.CAPTURES || SORTIE;
const capture = (page, nom) => page.screenshot({ path: path.join(DOSSIER, nom) });
const glisser = async (page, x1, y1, x2, y2) => { await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(400); };
const J = (c) => c.repeat(22);

const maison = {
  pieces: [
    { id: "salon", nom: "Salon", appareils: [
      { entite: "light.bandeau", nom: "Bandeau", domaine: "light", etat: "on", onglet: "lumieres", niveau: 60, options: "reglages", jetons: { basculer: J("a"), n30: J("b"), n60: J("c"), n100: J("d") } },
      { entite: "media_player.projecteur", nom: "Vidéoprojecteur", domaine: "media_player", etat: "on", onglet: "tele", options: "source", jetons: { eteindre: J("e") } },
      { entite: "media_player.console", nom: "Console de jeu", domaine: "media_player", etat: "on", onglet: "tele", joue: "Un jeu de course", jetons: {} },
      { entite: "media_player.enceinte", nom: "Enceinte", domaine: "media_player", etat: "playing", onglet: "tele", niveau: 42, options: "reglages", joue: "Un morceau · Un groupe", jetons: { eteindre: J("f"), lecture: J("g"), plus: J("h"), moins: J("i") } },
    ], groupes: {} },
  ],
};
const OPTIONS = {
  "light.bandeau": { entite: "light.bandeau", titre: "Bandeau", etat: "on", faits: [], groupes: [
    { genre: "boutons", libelle: "Lumière", boutons: [{ libelle: "Allumer", jeton: J("A"), choisi: true }, { libelle: "Éteindre", jeton: J("B") }] },
    { genre: "curseur", libelle: "Intensité", min: 1, max: 100, pas: 1, valeur: 60, unite: "%", jeton: J("C") },
    { genre: "curseur", libelle: "Chaleur du blanc", min: 2200, max: 6000, pas: 50, valeur: 3000, unite: "K", jeton: J("D") },
    { genre: "couleurs", libelle: "Couleur", couleurs: [[255, 255, 255], [255, 197, 143], [255, 120, 80], [255, 60, 60], [255, 90, 200], [150, 100, 255], [70, 130, 255], [70, 220, 230], [90, 220, 120], [230, 220, 80]], jeton: J("E") },
    { genre: "boutons", libelle: "Effet", boutons: ["Arc-en-ciel", "Respiration", "Bougie", "Feu de cheminée", "Aurore", "Clignotement lent"].map((x, i) => ({ libelle: x, jeton: J(String.fromCharCode(70 + i)) })) },
  ] },
  "media_player.projecteur": { entite: "media_player.projecteur", titre: "Vidéoprojecteur", etat: "on", faits: [], groupes: [
    { genre: "boutons", libelle: "Appareil", boutons: [{ libelle: "Allumer", jeton: J("P"), choisi: true }, { libelle: "Éteindre", jeton: J("Q") }] },
    { genre: "boutons", libelle: "Source", boutons: ["HDMI 1 · Lecteur de salon", "HDMI 2 · Console", "HDMI 3", "Ordinateur (VGA)", "Vidéo composite", "Réseau", "USB", "Miroir sans fil"].map((x, i) => ({ libelle: x, jeton: J(String.fromCharCode(97 + i)), ...(i === 1 ? { choisi: true } : {}) })) },
  ] },
  "media_player.enceinte": { entite: "media_player.enceinte", titre: "Enceinte", etat: "playing", faits: [{ libelle: "Titre", valeur: "Un morceau" }, { libelle: "Artiste", valeur: "Un groupe" }], groupes: [
    { genre: "boutons", libelle: "Lecture", boutons: [{ libelle: "Précédent", jeton: J("R") }, { libelle: "Pause", jeton: J("S"), choisi: true }, { libelle: "Suivant", jeton: J("T") }] },
    { genre: "curseur", libelle: "Volume", min: 0, max: 100, pas: 1, valeur: 42, unite: "%", diviseur: 100, jeton: J("U") },
    { genre: "choix", libelle: "Mode", jeton: J("V"), choix: [{ libelle: "Musique", valeur: "musique", choisi: true }, { libelle: "Film", valeur: "film", choisi: false }, { libelle: "Voix", valeur: "voix", choisi: false }] },
  ] },
};
let lectures = 0, perime = true;
const routes = (chemin, m, corps, url) => {
  if (chemin === "/toile/options" && m === "GET") {
    lectures++;
    const o = OPTIONS[url.searchParams.get("e")];
    // Après un « bouton périmé », la feuille relue donne un jeton neuf au volume.
    if (o && o.entite === "media_player.enceinte" && !perime) return [200, { options: { ...o, groupes: o.groupes.map((g) => (g.libelle === "Volume" ? { ...g, jeton: J("W") } : g)) } }];
    return o ? [200, { options: o }] : [404, { error: "appareil inconnu" }];
  }
  return undefined;
};
const agir = (b) => {
  if (b.jeton === J("U") && perime) { perime = false; return [404, { ok: false, error: "bouton périmé" }]; }
  return [200, { ok: true, etats: [] }];
};
const { page, site } = await ouvrirMur(browser, { maison, routes, agir });
await attendre(page, () => !!document.querySelector("igor-toile"));
await page.waitForTimeout(500);
await glisser(page, 200, 900, 900, 880);
await page.waitForTimeout(500);
await toucher(page, (r) => r.querySelector('.piece-tuile[data-piece="salon"]'));
await page.waitForTimeout(300);
await toucher(page, (r) => r.querySelector('.pan.maison .onglets button[data-onglet="tele"]'));
await page.waitForTimeout(300);

const boutonsDe = (entite) => dansToile(page, (r, e) => [...r.querySelectorAll(`.app[data-entite="${e}"] .cmd button`)].map((b) => b.textContent), entite);
const ouvrirTuile = async (entite) => { await toucher(page, (r, e) => r.querySelector(`.app[data-entite="${e}"] .tuile`), entite); await page.waitForTimeout(200); };
check("une console sans contrôle : aucun bouton, ce qui joue est dit", (await boutonsDe("media_player.console")).length === 0 && await dansToile(page, (r) => /Un jeu de course/.test(r.querySelector('.app[data-entite="media_player.console"] .joue').textContent)));
check("un vidéoprojecteur : « Éteindre » et « Source › », ni Basculer, ni Lecture, ni volume, sans rien toucher (croquis 175)", (await boutonsDe("media_player.projecteur")).join("|") === "Source ›|Éteindre");
check("sa tuile prend toute la largeur, sur une rangée", await dansToile(page, (r) => { const p = r.querySelector('.app[data-entite="media_player.projecteur"]').getBoundingClientRect(), l = r.querySelector(".pan.maison .liste").getBoundingClientRect(); return Math.abs(p.width - l.width) < 1 && p.height < 140; }));
await toucher(page, (r) => r.querySelector('.pan.maison .onglets button[data-onglet="lumieres"]'));
await page.waitForTimeout(200);
await toucher(page, (r) => r.querySelector('.pan.maison .onglets button[data-onglet="tele"]'));
await page.waitForTimeout(200);
await ouvrirTuile("media_player.enceinte");
check("une seule tuile ouverte à la fois", await dansToile(page, (r) => [...r.querySelectorAll(".pan.maison .app.ouverte")].map((a) => a.dataset.entite).join() === "media_player.enceinte"));
check("une enceinte : ses vrais gestes et « Réglages › »", (await boutonsDe("media_player.enceinte")).join("|") === "Éteindre|Lecture / pause|Plus fort|Moins fort|Réglages ›");
check("aucun bouton d'une ligne ne sort de l'écran", await dansToile(page, (r) => [...r.querySelectorAll(".pan.maison .app button")].every((b) => { const x = b.getBoundingClientRect(); return x.right <= 1080 && x.left >= 0 && x.height >= 56; })));
await page.screenshot({ path: path.join(DOSSIER, "L1-maison-lignes.png") });

// La source d'un projecteur : le bouton « Source › » ouvre la feuille.
await toucher(page, (r) => [...r.querySelectorAll('.app[data-entite="media_player.projecteur"] button')].find((b) => /Source/.test(b.textContent)));
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".opt-feuille .opt-groupe"));
check("la feuille du projecteur : la source seulement (et allumer/éteindre)", (await dansToile(page, (r) => [...r.querySelectorAll(".opt-groupe")].map((g) => g.dataset.groupe))).join("|") === "Source|Appareil");
check("huit sources aux noms longs : passent à la ligne, rien ne sort de la feuille, cibles ≥ 64 px (la puce fait 58 px, sa zone de toucher 70)", await dansToile(page, (r) => {
  const f = r.querySelector(".opt-feuille").getBoundingClientRect();
  const bs = [...r.querySelectorAll('.opt-groupe[data-groupe="Source"] button')];
  const lignes = new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top)));
  return bs.length === 8 && lignes.size >= 2 && bs.every((b) => { const x = b.getBoundingClientRect(); return x.right <= f.right + 0.5 && x.left >= f.left - 0.5 && x.height - parseFloat(getComputedStyle(b, "::after").top) * 2 >= 64; });
}));
check("la source choisie est marquée", await dansToile(page, (r) => r.querySelector('.opt-groupe[data-groupe="Source"] button.choisi').textContent === "HDMI 2 · Console"));
await capture(page, "L1-options-source.png");
site.agirs.length = 0;
await toucher(page, (r) => [...r.querySelectorAll('.opt-groupe[data-groupe="Source"] button')].find((b) => b.textContent === "HDMI 3"));
await page.waitForTimeout(400);
check("toucher une source envoie son jeton, sans valeur", site.agirs.length === 1 && site.agirs[0][0].jeton === J("c") && !("valeur" in site.agirs[0][0]));
await toucher(page, (r) => r.querySelector(".opt-tete .fermer"));
await page.waitForTimeout(700);
check("« Fermer » ferme la feuille", await dansToile(page, (r) => !r.querySelector(".opt-fond")));

// L'appui long sur la ligne d'une lumière (onglet Lumières).
await toucher(page, (r) => r.querySelector('.pan.maison .onglets button[data-onglet="lumieres"]'));
await page.waitForTimeout(300);
site.agirs.length = 0;
const b = await centre(page, (r) => r.querySelector('.app[data-entite="light.bandeau"] button'));
await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.waitForTimeout(750); await page.mouse.up();
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".opt-feuille .opt-groupe"));
check("l'appui long (600 ms) ouvre la feuille, même posé sur un bouton", await dansToile(page, (r) => !!r.querySelector(".opt-feuille")));
check("le lâcher de l'appui long n'a pas touché le bouton dessous", site.agirs.length === 0);
check("la feuille de la lumière : boutons, intensité, blanc, couleurs, effets", (await dansToile(page, (r) => [...r.querySelectorAll(".opt-groupe")].map((g) => g.dataset.groupe))).join("|") === "Intensité|Chaleur du blanc|Couleur|Effet|Lumière");
check("un seul grand bouton d'allumage, en bas, qui propose l'autre état", await dansToile(page, (r) => { const b = [...r.querySelectorAll('.opt-groupe[data-groupe="Lumière"] button')]; return b.length === 1 && b[0].textContent === "Éteindre" && b[0].getBoundingClientRect().width > 900; }));
check("la tête : le rond de l'appareil, la pièce et l'état", await dansToile(page, (r) => !!r.querySelector(".opt-tete .rond svg") && r.querySelector(".opt-tete .e").textContent === "Salon · allumé"));
check("curseurs larges (≥ 56 px de haut, presque toute la largeur)", await dansToile(page, (r) => [...r.querySelectorAll(".opt-curseur")].every((c) => { const x = c.getBoundingClientRect(); return x.height >= 56 && x.width >= 900; })));
check("toutes les cibles font au moins 56 px", await dansToile(page, (r) => [...r.querySelectorAll(".opt-feuille button")].every((x) => x.getBoundingClientRect().height >= 56 && x.getBoundingClientRect().width >= 56)));
check("les effets passent à la ligne sans sortir de l'écran", await dansToile(page, (r) => [...r.querySelectorAll('.opt-groupe[data-groupe="Effet"] button')].every((x) => x.getBoundingClientRect().right <= 1080)));
await page.waitForTimeout(700);
check("la barre du mur reste visible sur la feuille, et rien de la feuille n'est dessous (croquis 175)", await dansToile(page, (r) => { const f = r.querySelector(".opt-feuille"), b = r.querySelector(".barre").getBoundingClientRect(); f.scrollTop = f.scrollHeight; const s = r.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); const ok = [...f.querySelectorAll("button, input")].every((x) => x.getBoundingClientRect().bottom <= b.top + 1) && !!s && !!s.closest(".barre"); f.scrollTop = 0; return ok; }));
{ const v = await dansToile(page, (r) => { const c = getComputedStyle(r.querySelector(".opt-feuille")); return { flou: c.backdropFilter, fond: c.background, derriere: r.host.style.getPropertyValue("--vitre-flou") }; }); check("la feuille est en verre fumé et flouté", /rgba\(2[04], 2[04], 2[04], 0\.[56]\)/.test(v.fond) && /blur\(18px\)/.test(v.flou), JSON.stringify(v)); }
await capture(page, "L1-options-lumiere.png");
await dansToile(page, (r) => { const c = r.querySelector('.opt-groupe[data-groupe="Intensité"] input'); c.value = "35"; c.dispatchEvent(new Event("input")); c.dispatchEvent(new Event("change")); });
await page.waitForTimeout(300);
check("le curseur d'intensité envoie {jeton, valeur: 35}", JSON.stringify(site.agirs.map((x) => x[0])) === JSON.stringify([{ jeton: J("C"), valeur: 35 }]));
check("le curseur montre sa valeur", await dansToile(page, (r) => /35 %/.test(r.querySelector('.opt-groupe[data-groupe="Intensité"] .l').textContent)));
await toucher(page, (r) => r.querySelectorAll('.opt-couleurs button')[3]);
await page.waitForTimeout(300);
check("une couleur envoie {jeton, valeur: [r, g, b]}", JSON.stringify(site.agirs[1][0]) === JSON.stringify({ jeton: J("E"), valeur: [255, 60, 60] }));
await toucher(page, (r) => [...r.querySelectorAll('.opt-groupe[data-groupe="Lumière"] button')].find((x) => x.textContent === "Éteindre"));
await page.waitForTimeout(300);
check("« Éteindre » envoie son seul jeton", JSON.stringify(site.agirs[2][0]) === JSON.stringify({ jeton: J("B") }));
// Toucher le fond ferme la feuille.
await page.mouse.click(540, 40);
await page.waitForTimeout(700);
check("toucher le fond ferme la feuille", await dansToile(page, (r) => !r.querySelector(".opt-fond")));

// L'enceinte : le volume (0..100 montré, 0..1 envoyé), un jeton périmé relu, un préréglage.
await toucher(page, (r) => r.querySelector('.pan.maison .onglets button[data-onglet="tele"]'));
await page.waitForTimeout(300);
site.agirs.length = 0; // la tuile de l'enceinte est restée ouverte
await toucher(page, (r) => [...r.querySelectorAll('.app[data-entite="media_player.enceinte"] button')].find((x) => /Réglages/.test(x.textContent)));
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector('.opt-groupe[data-groupe="Volume"]'));
await dansToile(page, (r) => { const c = r.querySelector('.opt-groupe[data-groupe="Volume"] input'); c.value = "42"; c.dispatchEvent(new Event("input")); c.dispatchEvent(new Event("change")); });
await page.waitForTimeout(600);
check("volume : 0,42 envoyé ; jeton périmé → feuille relue et valeur renvoyée avec le jeton neuf", JSON.stringify(site.agirs.map((x) => x[0])) === JSON.stringify([{ jeton: J("U"), valeur: 0.42 }, { jeton: J("W"), valeur: 0.42 }]));
await toucher(page, (r) => [...r.querySelectorAll('.opt-groupe[data-groupe="Mode"] button')].find((x) => x.textContent === "Film"));
await page.waitForTimeout(300);
check("un préréglage envoie sa valeur", JSON.stringify(site.agirs[2][0]) === JSON.stringify({ jeton: J("V"), valeur: "film" }));
check("ce qui joue est dit dans la feuille", await dansToile(page, (r) => /Un morceau/.test(r.querySelector(".opt-faits").textContent)));
await capture(page, "L1-options-enceinte.png");
await toucher(page, (r) => r.querySelector(".opt-tete .fermer"));
await page.waitForTimeout(200);

// Assemblage : la Maison ouverte depuis « Tout » (L4) est celle-ci (lignes et feuille d'options), et la feuille
// (fond compris) ne passe jamais sous la barre refaite par L4.
await toucher(page, (r) => r.querySelector(".barre .accueil"));
await page.waitForTimeout(300);
await toucher(page, (r) => r.querySelector(".barre .tout"));
await toucher(page, (r) => r.querySelector('.grille-tout [data-onglet="maison"]'));
await page.waitForTimeout(400);
check("« Tout » › Maison ouvre la Maison des options (lignes de la télé, « Réglages › »)", await dansToile(page, (r) => r.querySelector(".grille-tout").hidden && !!r.querySelector('.pan.maison .onglets button[data-onglet="tele"]')));
await toucher(page, (r) => r.querySelector('.pan.maison .onglets button[data-onglet="tele"]'));
await page.waitForTimeout(300);
if (!(await dansToile(page, (r) => r.querySelector('.app[data-entite="media_player.enceinte"]').classList.contains("ouverte")))) await ouvrirTuile("media_player.enceinte");
await toucher(page, (r) => [...r.querySelectorAll('.app[data-entite="media_player.enceinte"] button')].find((x) => /Réglages/.test(x.textContent)));
await attendre(page, () => !!document.querySelector("igor-toile").shadowRoot.querySelector(".opt-feuille .opt-groupe"));
await page.waitForTimeout(700);
check("depuis « Tout » : la barre reste touchable sur la feuille, aucun bouton n'est dessous", await dansToile(page, (r) => {
  const b = r.querySelector(".barre").getBoundingClientRect(), f = r.querySelector(".opt-feuille");
  f.scrollTop = f.scrollHeight;
  const dessus = r.elementFromPoint(b.left + 60, b.top + b.height / 2), dernier = Math.max(...[...f.querySelectorAll("button, input")].map((x) => x.getBoundingClientRect().bottom));
  f.scrollTop = 0;
  return dernier <= b.top + 1 && !!dessus && !!dessus.closest(".barre");
}));
await toucher(page, (r) => r.querySelector(".opt-tete .fermer"));
check("la feuille est relue de temps en temps, jamais en boucle", lectures >= 3 && lectures < 20);
check("aucune erreur de la page", !site.erreurs);
check("rien n'est parti hors du site", site.dehors.length === 0);
await browser.close();
process.exit(bilan() ? 1 : 0);
