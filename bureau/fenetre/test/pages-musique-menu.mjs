// Le menu à trois points d'un titre, les playlists d'Igor, le cœur plein et les podcasts suivis (0.136.0). Noms inventés.
export async function menu({ service, element, ouvrir, attendre, capture, deborde, check }) {
  const LISTE = (i, nom) => ({ uri: "igor://playlist/" + String(i).padStart(12, "0"), type: "playlist", nom, artiste: "", album: "", duree: null, image: null, favori: false });
  for (const taille of [{ width: 1440, height: 900 }, { width: 1024, height: 700 }, { width: 480, height: 800 }]) {
    const w = taille.width, S = service(), miennes = ["Route du sud", "Dimanche", "Pour courir", "Les soirs d'orage et leurs longues avenues", "Vitres baissées", "Hiver", "Grand large", "Cuisine", "Révisions"].map((n, i) => LISTE(i, n));
    let gardes = [], reponse = { ok: true };
    const titres = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => element(i));
    S.contrat = {
      musique_liste: (d) => ({ ok: true, elements: d.type === "playlist" ? [...miennes, element(2, "playlist")] : d.type === "podcast" ? [...gardes, element(5, "podcast")].map((x) => ({ ...x, favori: true, propose: false })).concat([0, 1, 3].map((i) => element(i, "podcast")).filter((x) => !gardes.some((y) => y.uri === x.uri)).map((x) => ({ ...x, propose: true }))) : d.type === "track" ? titres : [] }),
      musique_podcasts: () => ({ ok: true, podcasts: gardes }), musique_podcast: (d) => { gardes = d.retirer ? gardes.filter((x) => x.uri !== d.uri) : [element(+d.uri.split("/").at(-1), "podcast"), ...gardes]; return { ok: true }; },
      musique_playlist: () => reponse, musique_contenu: () => ({ ok: true, titre: "", elements: titres.slice(0, 3), total: 5, suite: 3 }),
      musique_chercher: (d) => ({ ok: true, trouve: { premier: null, meilleurs: [], titres: [], albums: [], artistes: d.type === "artist" && d.q === "Les Peupliers" ? [{ ...element(2, "artist"), nom: "Les Peupliers du Nord" }, { ...element(3, "artist"), nom: "LES PEUPLIERS" }] : [], playlists: [], radios: [], podcasts: [] } }),
      musique_artiste: () => ({ ok: true, artiste: { nom: "Les Peupliers", image: null, meilleurs: titres, albums: [], singles: [], apparitions: [], proches: [] } }), musique_apropos: () => ({ ok: true, texte: "", source: "" }),
    };
    const o = await ouvrir(S, "musique.html", taille), p = o.page, calme = async (ms) => { await attendre(p, ms || 500); await p.waitForTimeout(250); await attendre(p, 100); }, M = p.locator(".mu-menu:not(.part)"), choix = (t) => M.locator(".mu-choix", { hasText: t });
    const noms = async () => (await M.locator(".mu-choix").allInnerTexts()).map((t) => t.trim()).join("|"), mot = () => p.locator("#mot").innerText(), dernier = (c) => S.dits(c).at(-1), ici = () => p.evaluate(() => document.activeElement.innerText.trim());
    const dedans = () => M.evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 9.5 && r.top >= 9.5 && r.right <= innerWidth - 9.5 && r.bottom <= innerHeight - 9.5; });
    const ligne = (i) => p.locator(".mu-pose.ligne").nth(i), ouvrirMenu = async (i) => { await ligne(i).locator(".mu-trois").click(); await p.waitForTimeout(220); };
    await calme(); await p.locator(".mu-sections [data-s=track]").click(); await calme();

    await ouvrirMenu(3);
    check("Menu : ce qu'un titre propose, à " + w, await noms() === "Écouter après|Lancer un mix|Ajouter à une playlist|Voir l'artiste" && await dedans() && (await deborde(p)).length === 0, [await noms(), await deborde(p)]);
    await capture(p, "musique-menu-" + w);
    await ligne(3).locator(".mu-trois").click(); await attendre(p, 200); check("Menu : les trois points le referment, à " + w, await p.locator(".mu-menu").count() === 0);
    // Le dernier de la page : au-dessus du bouton s'il le faut, jamais hors de la fenêtre.
    await ligne(7).scrollIntoViewIfNeeded(); await calme(); await ouvrirMenu(7); check("Menu : entier dans la fenêtre depuis la dernière ligne, à " + w, await dedans());
    await p.mouse.click(4, taille.height / 2); await attendre(p, 200); check("Menu : un clic dehors le ferme, à " + w, await p.locator(".mu-menu").count() === 0);
    // Au clavier.
    await ligne(3).locator(".mu-trois").focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(200);
    const suite = [await ici()]; for (const k of ["ArrowDown", "Tab", "ArrowUp", "End", "ArrowDown", "Home", "ArrowUp"]) { await p.keyboard.press(k); suite.push(await ici()); }
    check("Menu : il se parcourt au clavier, à " + w, suite.join("|") === "Écouter après|Lancer un mix|Ajouter à une playlist|Lancer un mix|Voir l'artiste|Écouter après|Écouter après|Voir l'artiste", suite);
    await p.keyboard.press("Escape"); await attendre(p, 200);
    check("Menu : Échap ferme le menu seul et rend le clavier au bouton, à " + w, await p.locator(".mu-menu").count() === 0 && await p.locator(".mu-lig").count() === 8 && await p.evaluate(() => document.activeElement.classList.contains("mu-trois")));
    await ouvrirMenu(3); await choix("Écouter après").click(); await attendre(p, 200); check("Menu : écouter après, à " + w, dernier("musique_agir").mode === "next" && dernier("musique_agir").uri === "library://track/3" && await mot() === "Écouté après : Retour");

    // Les playlists d'Igor.
    await ouvrirMenu(3); await p.keyboard.press("End"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("ArrowRight"); await calme();
    check("Menu : les playlists d'Igor, elles seules, à " + w, await noms() === ["Ajouter à une playlist", "Nouvelle playlist", ...miennes.map((x) => x.nom)].join("|") && await dedans() && await ici() === "Nouvelle playlist", await noms());
    const fondu = await p.locator(".mu-choisir").evaluate((e) => [e.scrollHeight > e.clientHeight, (getComputedStyle(e).maskImage || getComputedStyle(e).webkitMaskImage) !== "none"]);
    check("Menu : la liste qui continue s'estompe, à " + w, fondu.every(Boolean), fondu); await p.waitForTimeout(250); await capture(p, "musique-menu-playlists-" + w);
    await p.keyboard.press("ArrowLeft"); check("Menu : flèche gauche revient au premier volet, à " + w, (await noms()).startsWith("Écouter après"));
    await choix("Ajouter à une playlist").click(); await calme(); await choix("Pour courir").click(); await attendre(p, 200);
    check("Menu : le titre part avec ce qu'il faut pour l'afficher, à " + w, JSON.stringify(dernier("musique_playlist").titre) === JSON.stringify({ uri: "library://track/3", nom: "Retour", artiste: "Les Peupliers", duree: 230, image: titres[3].image }) && dernier("musique_playlist").uri === miennes[2].uri && await mot() === "Ajouté à « Pour courir »" && await p.locator(".mu-menu").count() === 0, dernier("musique_playlist"));
    reponse = { ok: false, erreur: "deja" }; await ouvrirMenu(3); await choix("Ajouter à une playlist").click(); await calme(); await choix("Pour courir").click(); await attendre(p, 200);
    check("Menu : déjà dans cette playlist, à " + w, await mot() === "Déjà dans cette playlist." && !await p.locator("#mot.ko").isVisible());
    reponse = { ok: false, erreur: "pleine" }; await ouvrirMenu(3); await choix("Ajouter à une playlist").click(); await calme(); await choix("Nouvelle playlist").click(); await p.keyboard.type("  Bord <de> mer "); check("Menu : le champ du nom est dans le menu, au-dessus de ses boutons, à " + w, await M.evaluate((e) => { const m = e.getBoundingClientRect(), n = e.querySelector("input").getBoundingClientRect(), b = e.querySelector(".mu-fin").getBoundingClientRect(); return n.left >= m.left && n.right <= m.right && n.top > m.top + 40 && n.bottom <= b.top; })); await capture(p, "musique-menu-nouvelle-" + w); await M.locator(".b", { hasText: "Annuler" }).click(); await calme(); check("Menu : annuler revient aux playlists, à " + w, await ici() === "Nouvelle playlist" && !S.dits("musique_playlist").at(-1).nom); await choix("Nouvelle playlist").click(); await p.keyboard.type("  Bord <de> mer "); await p.keyboard.press("Enter"); await attendre(p, 100);
    check("Menu : une création refusée garde le nom saisi, à " + w, await mot() === "Liste pleine" && await M.locator(".mu-saisie").inputValue() === "  Bord <de> mer " && await dedans());
    reponse = { ok: true, uri: miennes[0].uri }; await M.locator(".b", { hasText: "Créer" }).click(); await attendre(p, 200);
    check("Menu : une nouvelle playlist naît avec le titre, à " + w, dernier("musique_playlist").nom === "Bord de mer" && dernier("musique_playlist").titre.nom === "Retour" && !("uri" in dernier("musique_playlist")) && await p.locator(".mu-menu").count() === 0, dernier("musique_playlist"));

    // L'artiste, retrouvé par son nom exact.
    await ouvrirMenu(3); await choix("Voir l'artiste").click(); await calme();
    check("Menu : la page de l'artiste du même nom s'ouvre, à " + w, dernier("musique_artiste").uri === "library://artist/3" && (await p.locator(".mu-bandeau h1").innerText()) === "LES PEUPLIERS");
    await p.keyboard.press("Escape"); await calme(); await ouvrirMenu(2); await choix("Voir l'artiste").click(); await calme(); check("Menu : un artiste inconnu est dit, sans quitter la page, à " + w, await mot() === "Artiste introuvable" && await p.locator(".mu-bandeau").count() === 0);

    // Une playlist d'Igor ouverte.
    await p.locator(".mu-sections [data-s=playlist]").click(); await calme(); await p.locator(".mu-c", { hasText: "Dimanche" }).click(); await calme(); reponse = { ok: true };
    await ouvrirMenu(1); check("Menu : dans une playlist d'Igor, retirer, à " + w, await noms() === "Écouter après|Lancer un mix|Ajouter à une playlist|Ajouter aux favoris|Voir l'artiste|Retirer de la playlist|Supprimer la playlist" && await dedans(), await noms()); await choix("Retirer de la playlist").click(); await attendre(p, 200);
    check("Menu : le titre retiré s'efface, la suite se demande un rang plus tôt, à " + w, dernier("musique_playlist").retirer === "library://track/1" && await p.locator(".mu-lig").count() === 2 && (await p.locator(".mu-suite .dim").innerText()) === "2 sur 4" && (await deborde(p)).length === 0, await p.locator(".mu-suite").innerText());
    await capture(p, "musique-playlist-igor-" + w); await p.locator(".mu-suite .b").click(); await calme(); check("Menu : rang de la suite, à " + w, dernier("musique_contenu").depuis === 2, dernier("musique_contenu"));
    await ouvrirMenu(0); await choix("Supprimer la playlist").click(); await attendre(p, 100); const jamais = dernier("musique_playlist").supprimer; check("Menu : supprimer la playlist demande un second appui, à " + w, jamais === undefined && await choix("Confirmer").count() === 1 && await dedans()); await p.keyboard.press("Escape"); await attendre(p, 200);
    check("Playlist : son nom avant le bouton qui la supprime, à " + w, await p.evaluate(() => { const g = document.querySelector(".mu-album > .g").getBoundingClientRect(), b = document.querySelector(".mu-sup").getBoundingClientRect(); return b.left >= g.right || b.top >= g.bottom; }));
    const sup = p.locator(".mu-album .b").last(); await sup.click(); await attendre(p, 100); const avant = dernier("musique_playlist").supprimer; await sup.click(); await calme();
    check("Playlist : supprimer se fait en deux temps et revient aux playlists, à " + w, avant === undefined && dernier("musique_playlist").supprimer === true && dernier("musique_playlist").uri === miennes[1].uri && await p.locator(".mu-album").count() === 0);
    await p.locator(".mu-c", { hasText: "Nationale 12" }).click(); await calme(); await ouvrirMenu(1); check("Menu : une autre playlist ne se change pas, à " + w, !(await noms()).includes("Retirer") && await p.locator(".mu-album .b", { hasText: "Supprimer" }).count() === 0); await p.keyboard.press("Escape");

    // Les podcasts suivis et proposés.
    await p.locator(".mu-sections [data-s=podcast]").click(); await calme(); const blocs = async () => (await p.locator(".mu-bloc").evaluateAll((l) => l.map((b) => b.querySelector("h3").textContent + " " + b.querySelectorAll(".mu-coeur.on").length + "/" + b.querySelectorAll(".mu-coeur").length))).join("|");
    check("Podcasts : suivis puis populaires, cœurs pleins et vides, à " + w, await blocs() === "Podcasts suivis 1/1|Podcasts populaires 0/3", await blocs());
    check("Podcasts : celui de Music Assistant est plein et inactif, à " + w, await p.locator("[title='Suivi dans Music Assistant']").isDisabled());
    await p.locator("[title='Suivre']").nth(1).click(); await calme(); check("Podcasts : suivre, à " + w, dernier("musique_podcast").uri === "library://podcast/1" && dernier("musique_podcast").nom === "Marée basse" && await blocs() === "Podcasts suivis 2/2|Podcasts populaires 0/2" && await mot() === "Ajouté : Marée basse", [dernier("musique_podcast"), await blocs()]);
    check("Cœur : une forme pleine et violette, à " + w, await p.locator(".mu-sur.on .ic").first().evaluate((e) => getComputedStyle(e).fill === "rgb(196, 168, 238)") && await p.locator(".mu-sur:not(.on) .ic").first().evaluate((e) => getComputedStyle(e).fill === "none"));
    await capture(p, "musique-podcasts-" + w); await p.locator("[title='Suivi']").click(); await calme(); check("Podcasts : ne plus suivre, à " + w, dernier("musique_podcast").retirer === true && await blocs() === "Podcasts suivis 1/1|Podcasts populaires 0/3");
    await p.locator(".mu-sections [data-s=radio]").click(); await calme(); check("Cœur : les stations de la maison sont pleines, à " + w, await p.locator("[title='Retirer des stations'].on").count() === 1);

    // Le morceau en cours : le cœur, et le menu qui sait l'aimer.
    if (w === 480) { await p.locator(".mu-ouvrir").click(); await calme(); }
    const coeur = p.locator(".mu-qui .mu-coeur"), cote = p.locator(".mu-qui .mu-trois"); check("Cœur : vide tant que ce n'est pas un favori, à " + w, await coeur.getAttribute("aria-label") === "Ajouter aux favoris" && await coeur.isEnabled() && !await coeur.evaluate((e) => e.classList.contains("on")));
    await cote.click(); await p.waitForTimeout(200); check("Menu : ce qui joue peut rejoindre les favoris, à " + w, await noms() === "Écouter après|Lancer un mix|Ajouter à une playlist|Ajouter aux favoris|Voir l'artiste" && await dedans(), await noms());
    S.contrat.musique_agir = () => ({ ok: false, erreur: "conflit" }); await choix("Ajouter aux favoris").click(); await calme(200); check("Cœur : un ajout refusé le laisse vide, à " + w, await coeur.isEnabled()); delete S.contrat.musique_agir;
    await cote.click(); await choix("Ajouter aux favoris").click(); await calme(200); check("Cœur : plein et inactif après l'ajout, à " + w, dernier("musique_agir").geste === "favori" && await coeur.isDisabled() && await coeur.getAttribute("aria-label") === "Dans les favoris" && await coeur.locator(".ic").evaluate((e) => getComputedStyle(e).fill === "rgb(196, 168, 238)") && await coeur.evaluate((e) => getComputedStyle(e).opacity === "1"));
    await cote.click(); await p.waitForTimeout(220); check("Menu : déjà dans les favoris, à " + w, await choix("Dans les favoris").isDisabled()); await capture(p, "musique-coeur-" + w); await p.keyboard.press("Escape");
    S.m.enceintes[4].titre = "Nationale 12"; S.file.courant = element(2); await calme(4000); check("Cœur : un autre titre, le cœur se vide, à " + w, await coeur.isEnabled());
    S.m.enceintes[4].titre = "Retour"; S.file.courant = element(3); S.favori = true; await calme(4000); check("Cœur : le site dit que c'est un favori, à " + w, await coeur.getAttribute("title") === "Dans les favoris" && await coeur.isDisabled());
    check("Menu : aucune erreur ni refus, à " + w, o.erreurs.length === 0 && S.refuses.length === 0, { e: o.erreurs, r: S.refuses }); await o.contexte.close();
  }
}
