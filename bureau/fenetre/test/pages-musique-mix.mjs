// « Écouter après » et les trois points : toujours visibles sur chaque ligne de titre, près du morceau en cours et sur le meilleur
// résultat ; et le mix, lancé par le menu (le menu lui-même : pages-musique-menu.mjs).
// Titres inventés.
export async function mix({ service, element, ouvrir, attendre, capture, deborde, check }) {
  for (const taille of [{ width: 1440, height: 900 }, { width: 1024, height: 700 }, { width: 480, height: 800 }]) {
    const w = taille.width, titres = [0, 1, 2, 3, 4, 5, 6].map((i) => element(i)), artiste = element(2, "artist"), vide = { meilleurs: [], artistes: [], albums: [], playlists: [], radios: [], podcasts: [] };
    const S = service(); S.contrat = {
      musique_chercher: () => ({ ok: true, trouve: { ...vide, premier: titres[6], titres, artistes: [artiste] } }),
      musique_artiste: () => ({ ok: true, artiste: { nom: "Camille Untel", image: null, meilleurs: titres, albums: [], singles: [], apparitions: [], proches: [] } }), musique_apropos: () => ({ ok: true, texte: "", source: "" }),
    };
    const o = await ouvrir(S, "musique.html", taille), p = o.page, calme = async (ms) => { await attendre(p, ms || 500); await p.waitForTimeout(250); await attendre(p, 100); }, dernier = () => S.dits("musique_agir").at(-1), mot = () => p.locator("#mot").innerText(), mixer = async (b) => { await b.click(); await p.locator(".mu-menu:not(.part) .mu-choix", { hasText: "Lancer un mix" }).click(); await attendre(p, 200); };
    // Chaque ligne : les deux gestes visibles sans survol, dans la ligne ; le titre a au moins la moitié de la place.
    const lignes = async (nom) => {
      await p.mouse.move(2, 2); await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.waitForTimeout(300);
      const l = await p.evaluate(() => [...document.querySelectorAll(".mu-pose.ligne")].map((x) => { const r = x.getBoundingClientRect(), b = ["Écouter après", "Autres actions"].map((t) => x.querySelector(`[title='${t}']`)), g = x.querySelector(".g").getBoundingClientRect(); return b.every((y) => y && getComputedStyle(y).opacity === "1" && y.getBoundingClientRect().width >= 34 && y.getBoundingClientRect().right <= r.right + .5 && y.getBoundingClientRect().left >= g.right) && g.width >= r.width / 2 && getComputedStyle(x.querySelector(".mu-plus")).opacity === "0" ? "" : [g.width, r.width].join("/"); }));
      check(`Mix : ${nom}, les deux gestes toujours visibles à ${w}`, l.length > 0 && l.every((x) => !x) && (await deborde(p)).length === 0, l);
    };
    await calme(); await p.locator(".mu-sections [data-s=track]").click(); await calme(); await lignes("les titres");
    const n = S.dits("musique_agir").length, ligne = p.locator(".mu-pose.ligne").nth(3);
    await mixer(ligne.locator(".mu-trois"));
    check("Mix : le titre part seul, sans mode, à " + w, S.dits("musique_agir").length === n + 1 && dernier().uri === "library://track/3" && dernier().mix === true && !("mode" in dernier()) && await mot() === "Mix : Retour", [dernier(), await mot()]);
    check("Mix : le geste se lit à voix haute, à " + w, await ligne.locator(".mu-trois").getAttribute("aria-label") === "Autres actions : Retour" && await ligne.locator("[title='Écouter après']").getAttribute("aria-label") === "Écouter après : Retour");
    S.contrat.musique_agir = () => ({ ok: true, encours: true }); await calme(); await mixer(ligne.locator(".mu-trois")); check("Mix : en préparation, c'est dit, à " + w, await mot() === "Liste en préparation : Retour", await mot());
    S.contrat.musique_agir = () => ({ ok: false, erreur: "encours" }); await calme(); await mixer(ligne.locator(".mu-trois")); check("Mix : déjà en préparation, ce n'est pas une panne, à " + w, await mot() === "Music Assistant prépare encore la liste", await mot()); delete S.contrat.musique_agir;
    await p.locator(".mu-sections [data-s=album]").click(); await calme(); await p.locator(".mu-c").first().click(); await calme(); await lignes("un album"); check("Mix : le nom de l'album tient en mots entiers à " + w, await p.locator(".mu-album > .g").evaluate((e) => e.clientWidth) >= 150); await capture(p, "musique-mix-contenu-" + w);
    await p.locator(".mu-mil .cherche input").fill("titre"); await calme(700); await lignes("la recherche");
    check("Mix : le meilleur résultat, un titre, a les deux gestes à " + w, (await p.locator(".mu-gestes button").evaluateAll((l) => l.map((b) => b.title))).join("|") === "Écouter après|Autres actions"); await capture(p, "musique-mix-recherche-" + w);
    await mixer(p.locator(".mu-gestes .mu-trois")); check("Mix : depuis le meilleur résultat, sans quitter la recherche, à " + w, dernier().uri === titres[6].uri && dernier().mix === true && await p.locator(".mu-pre").count() === 1);
    await p.locator(".mu-qui-rond").first().click(); await calme(); await lignes("les meilleurs titres"); await p.locator(".mu-tout").first().click(); await calme(); await lignes("tous les meilleurs titres"); await capture(p, "musique-mix-artiste-" + w);
    // Le morceau en cours.
    if (w === 480) { await p.locator(".mu-ouvrir").click(); await calme(); }
    const cote = p.locator(".mu-qui .mu-trois"), places = () => p.locator(".mu-cmd button").evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(); return r.left + r.width / 2; }));
    const c = await places(); check("Mix : près du morceau en cours, les commandes restent centrées à " + w, await cote.isVisible() && c.length === 5 && Math.abs(c[0] + c[4] - 2 * c[2]) < 2 && Math.abs(c[1] + c[3] - 2 * c[2]) < 2, c);
    await capture(p, "musique-mix-en-cours-" + w); await mixer(cote);
    check("Mix : du morceau en cours, à " + w, dernier().uri === "library://track/1" && dernier().mix === true && await cote.getAttribute("aria-label") === "Autres actions : Marée basse", dernier());
    S.file = { ...S.file, courant: { ...element(1, "radio") } }; S.m.enceintes[4].titre = "Une radio"; await calme(4000);
    check("Mix : une radio en cours n'a pas de menu, à " + w, !await cote.isVisible());
    check("Mix : aucune erreur ni refus à " + w, o.erreurs.length === 0 && S.refuses.length === 0, { e: o.erreurs, r: S.refuses }); await o.contexte.close();
  }
}
