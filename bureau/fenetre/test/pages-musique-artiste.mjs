// La recherche groupée et la page d'un artiste (croquis 240), essayées par pages-musique.mjs avec son faux service. Artistes, titres,
// portraits et textes INVENTÉS : ceux du croquis.
const GENS = { camille: ["Camille Untel", 1, "#46324f", "#8c4538", "#f2b27a"], lointains: ["Les Phares Lointains", 3, "#1f4a50", "#3c8a86", "#d6efdf"], groupe: ["Groupe inventé", 3, "#2c2350", "#7f6bb8", "#ffc9a8"],
  peupliers: ["Les Peupliers", 2, "#2f4a35", "#7ea06f", "#eee6b8"], basile: ["Nour et Basile", 2, "#5b2f2a", "#c65b46", "#ffe0a8"] };
// Un portrait en silhouette, dessiné dans le navigateur d'essai.
const dessin = ([, n, a, b, c]) => {
  const k = document.createElement("canvas"), W = 720; k.width = k.height = W; const g = k.getContext("2d");
  let d = g.createLinearGradient(0, 0, W, W); d.addColorStop(0, a); d.addColorStop(1, b); g.fillStyle = d; g.fillRect(0, 0, W, W);
  d = g.createRadialGradient(W * .64, 230, 10, W * .64, 230, 380); d.addColorStop(0, c); d.addColorStop(1, c + "00"); g.fillStyle = d; g.fillRect(0, 0, W, W);
  const tete = (x, y, r, f) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, r * .8, r, 0, 0, 7); g.fill(); g.fillRect(x - r * .34, y + r * .5, r * .68, r); g.beginPath(); g.moveTo(x - r * 2.3, W); g.bezierCurveTo(x - r * 2.2, y + r * 1.7, x - r * .9, y + r * 1.35, x, y + r * 1.3); g.bezierCurveTo(x + r * .9, y + r * 1.35, x + r * 2.2, y + r * 1.7, x + r * 2.3, W); g.fill(); };
  if (n > 1) { tete(190, 330, 86, "#2a2230cc"); tete(550, 340, 82, "#2a2230cc"); }
  tete(360, 300, 112, "#17131c"); g.fillStyle = "#17131c"; g.beginPath();
  if (n === 1) { g.ellipse(350, 262, 122, 124, -.2, Math.PI * .9, Math.PI * 2.15); g.ellipse(266, 350, 46, 130, .1, 0, 7); } else g.ellipse(360, 250, 104, 86, 0, Math.PI, 0);
  g.fill(); return k.toDataURL("image/jpeg", .86).split(",")[1];
};
const image = (n) => n.padEnd(16, "0"), TEXTE = "Camille Untel est une artiste de chanson pop inventée pour cet essai. Un premier album en 2018, puis une tournée de deux ans sur les petites routes.\n" + "Le deuxième disque, écrit au bord de la mer, parle de pluie, de phares et de stations-service ouvertes la nuit. ".repeat(6) + "\n<b>Fin du texte.</b>";
const artiste = (k) => ({ uri: "deezer--a://artist/" + k, type: "artist", nom: GENS[k][0], artiste: "", album: "", duree: null, image: image(k), favori: false });
const piece = (type) => (nom, dessous, img, plus) => ({ uri: `deezer--a://${type}/${nom.length}${img}`, type, nom, artiste: dessous, album: "", duree: null, image: image(img), favori: false, ...plus });
const album = piece("album"), liste = piece("playlist"), radio = piece("radio"), podcast = piece("podcast");
const titre = (nom, qui, disque, img, duree) => ({ ...piece("track")(nom, qui, img), album: disque, duree });
const SIENS = [["Nationale 12", "route", 187], ["Pluie d'été", "pluie", 199], ["Marée basse", "vagues", 178], ["Kiosque", "formes", 206], ["Retour", "arbres", 230], ["Les arcs", "arcs", 244], ["Station-service", "neon", 251]].map(([n, i, d]) => titre(n, "Camille Untel", n, i, d));
const DISQUES = [["Nationale 12", "2026", "route"], ["Pluie d'été", "2023", "pluie"], ["Les arcs", "2021", "arcs"], ["Retour", "2018", "arbres"]].map(([n, annee, i]) => album(n, "Camille Untel", i, { annee }));
const VIDE = { premier: null, meilleurs: [], titres: [], artistes: [], albums: [], playlists: [], radios: [], podcasts: [] };
const ondes = { radios: [radio("Onde inventée", "", "arcs")], podcasts: [podcast("Voix de la route", "", "formes")] };
const REPONSES = {
  camille: { ...VIDE, premier: artiste("camille"), meilleurs: SIENS.slice(0, 5), titres: SIENS, artistes: ["camille", "groupe", "peupliers"].map(artiste), albums: DISQUES, playlists: [liste("Camille Untel, l'essentiel", "42 titres", "route"), liste("Chansons de route", "60 titres", "arbres")], ...ondes },
  "nationale 12": { ...VIDE, premier: SIENS[0], titres: [SIENS[0], SIENS[4], SIENS[6]], artistes: ["camille", "peupliers"].map(artiste), albums: [DISQUES[0], DISQUES[3]], playlists: [liste("Longue route", "38 titres", "route")], ...ondes },
  jazz: { ...VIDE, premier: podcast("Le jazz en dix nuits", "", "arcs"), titres: SIENS.slice(3, 6), albums: [album("Jazz d'hiver", "Orchestre des Aulnaies", "arcs")], ...ondes },
};
const PAGE = { nom: "Camille Untel", image: image("camille"), meilleurs: SIENS, albums: DISQUES, singles: [["Marée basse", "2026", "vagues"], ["Kiosque", "2025", "formes"], ["Station-service", "2024", "neon"]].map(([n, annee, i]) => album(n, "Camille Untel", i, { annee })),
  apparitions: [album("Les phares dans la brume", "Groupe inventé", "phares"), album("Kiosque", "Nour et Basile", "formes"), album("Marée basse", "Les Phares Lointains", "vagues")], proches: ["peupliers", "groupe", "lointains", "basile"].map(artiste) };

export async function artistes({ service, ouvrir, attendre, capture, deborde, hostile, check, taille }) {
  const S = service(), T = { attend: {} }, portraits = {}, avant = S.repondre;
  const retenue = async (k, r) => { if (T.attend[k]) await T.attend[k]; return r; };
  S.contrat = {
    musique_chercher: (d) => retenue("q:" + d.q, { ok: true, trouve: d.type ? { ...VIDE, [{ track: "titres", artist: "artistes", album: "albums", playlist: "playlists", radio: "radios", podcast: "podcasts" }[d.type]]: d.type === "album" ? [...DISQUES, ...PAGE.singles, ...PAGE.apparitions] : SIENS } : REPONSES[d.q] || VIDE }),
    musique_artiste: (d) => retenue("artiste", { ok: true, artiste: d.uri.endsWith("camille") ? PAGE : { ...PAGE, nom: d.nom, image: null, albums: DISQUES.slice(0, 2), meilleurs: [], singles: [], apparitions: [], proches: [] } }),
    musique_apropos: (d) => retenue("apropos", d.uri.endsWith("camille") ? { ok: true, texte: TEXTE, source: "Wikipédia" } : { ok: false, erreur: "injoignable" }),
  };
  S.repondre = async (n, doc, texte) => {
    const d = JSON.parse(texte), k = d.commande === "musique_image" && (d.image || "").replace(/0+$/, "");
    return k && GENS[k] ? { ok: true, type: "image/jpeg", image: portraits[k] ||= await p.evaluate(dessin, GENS[k]) } : avant(n, doc, texte);
  };
  const o = await ouvrir(S, "musique.html", taille), p = o.page, calme = async (ms) => { await attendre(p, ms || 500); await p.waitForTimeout(300); await attendre(p, 100); };
  const textes = (s) => p.locator(s).allInnerTexts(), chercher = async (q) => { await p.locator(".mu-mil .cherche input").fill(q); await calme(700); }, dernier = (c) => S.dits(c).at(-1);
  const photo = async (nom) => { await p.waitForTimeout(400); await capture(p, nom); }, haut = (y) => p.evaluate((v) => { const d = document.querySelector(".mu-defile"); if (v !== undefined) d.scrollTop = v; return d.scrollTop; }, y);
  const groupes = async () => (await textes(".mu-bloc:visible h3")).join("|"), retenir = (k) => { let ok; T.attend[k] = new Promise((f) => { ok = f; }); return () => { delete T.attend[k]; ok(); }; };
  await calme();
  if (taille) {
    await chercher("camille"); check("Artiste : la recherche ne déborde pas à " + taille.width, (await deborde(p)).length === 0, await deborde(p)); await photo("musique-recherche-" + taille.width);
    await p.locator(".mu-pre").click(); await calme(); check("Artiste : la page ne déborde pas à " + taille.width, (await deborde(p)).length === 0, await deborde(p)); await photo("musique-artiste-" + taille.width);
    await o.contexte.close(); return;
  }

  // ----- la recherche -----
  await p.locator(".mu-sections [data-s=radio]").click(); await calme();
  check("Recherche : la croix n'est là que si le champ est rempli", !await p.locator(".mu-croix").isVisible());
  await chercher("c"); check("Recherche : deux signes au moins", S.dits("musique_chercher").length === 0);
  await chercher("camille");
  check("Recherche : une seule demande, sans genre, même depuis l'onglet Radios", S.dits("musique_chercher").length === 1 && !("type" in dernier("musique_chercher")));
  check("Recherche : l'artiste d'abord, puis les groupes du croquis", await groupes() === "Meilleur résultat|Meilleurs titres|Artistes|Albums|Playlists|Radios et podcasts" && (await textes(".mu-pre")).join().replace(/\s+/g, " ") === "Camille Untel Artiste", await groupes());
  check("Recherche : quatre meilleurs titres, avec leur album", await p.locator(".mu-duo .mu-lig").count() === 4 && (await textes(".mu-duo .mu-lig .g span")).join("|") === "Nationale 12|Pluie d'été|Marée basse|Kiosque");
  check("Recherche : rien ne déborde", (await deborde(p)).length === 0, await deborde(p));
  await photo("musique-recherche-artiste");
  await p.locator(".mu-premier .mu-lire").click(); await calme();
  check("Recherche : lire l'artiste remplace la suite, sans quitter la recherche", dernier("musique_agir").type === "artist" && dernier("musique_agir").mode === "replace" && await p.locator(".mu-pre").count() === 1);
  await haut(9999); const y = await haut(); await p.locator(".mu-tit", { hasText: "Albums" }).locator(".mu-tout").click(); await calme();
  check("Recherche : « Tout afficher » demande ce seul genre", dernier("musique_chercher").type === "album" && await p.locator(".mu-c").count() === 10);
  await p.locator("[title=Revenir]").click(); await calme();
  check("Recherche : revenir retrouve la recherche à sa place", y > 0 && Math.abs(await haut() - y) < 2 && await groupes() === "Meilleur résultat|Meilleurs titres|Artistes|Albums|Playlists|Radios et podcasts", [y, await haut()]);
  await chercher("nationale 12");
  check("Recherche : un titre en premier", (await textes(".mu-pre")).join().replace(/\s+/g, " ") === "Nationale 12 Titre" && (await groupes()).startsWith("Meilleur résultat|Titres|Artistes")); await photo("musique-recherche-titre");
  await p.locator(".mu-duo .mu-lig").nth(1).click(); await calme(); check("Recherche : toucher un titre le lance, sans quitter la page", dernier("musique_agir").uri === SIENS[4].uri && await p.locator(".mu-pre").count() === 1);
  await chercher("jazz"); check("Recherche : un podcast en premier, groupe vide absent", (await textes(".mu-pre")).join().replace(/\s+/g, " ") === "Le jazz en dix nuits Podcast" && await groupes() === "Meilleur résultat|Titres|Albums|Radios et podcasts", await groupes()); await photo("musique-recherche-podcast");
  await p.locator("[title='Ajouter aux stations']").click(); await calme(); check("Recherche : une radio rejoint les stations sans quitter la recherche", dernier("musique_station").nom === "Onde inventée" && await p.locator(".mu-pre").count() === 1);
  await chercher("zzz"); check("Recherche : aucun résultat", (await textes(".mu-defile")).join().trim() === "Aucun résultat"); await photo("musique-recherche-vide");
  const lache = retenir("q:camille"); await chercher("camille"); await photo("musique-recherche-chargement"); await chercher("jazz"); lache(); await calme();
  check("Recherche : une réponse en retard est ignorée", (await textes(".mu-pre b")).join() === "Le jazz en dix nuits");
  const bonne = S.contrat.musique_chercher; S.contrat.musique_chercher = () => ({ ok: false, erreur: "ma_hors_ligne" }); await chercher("panne"); await photo("musique-recherche-echec");
  S.contrat.musique_chercher = bonne; REPONSES.panne = REPONSES.jazz; await p.locator(".mu-defile .b").first().click(); await calme(); check("Recherche : après un échec, la relance suffit", await p.locator(".mu-pre").count() === 1);
  await p.locator(".mu-croix").click(); await calme(); check("Recherche : la croix ramène à l'onglet d'avant", await p.locator(".mu-sections .on").getAttribute("data-s") === "radio" && await groupes() === "Vos stations|Radios", await groupes());

  // ----- la page d'un artiste -----
  await chercher("camille"); const page = retenir("artiste"), propos = retenir("apropos"); await p.locator(".mu-pre").click(); await calme();
  check("Artiste : le nom et l'image se voient avant la réponse", (await textes(".mu-bandeau h1")).join() === "Camille Untel" && await p.locator(".mu-portrait.peinte").count() === 1 && (await textes(".mu-defile")).join().includes("Chargement")); await photo("musique-artiste-chargement");
  page(); await calme();
  check("Artiste : le nom part avec la demande", dernier("musique_artiste").nom === "Camille Untel" && dernier("musique_apropos").nom === "Camille Untel");
  check("Artiste : la présentation ne retarde pas la page", await groupes() === "Meilleurs titres|Albums|Singles et EP|Apparitions|Artistes proches", await groupes());
  propos(); await calme();
  check("Artiste : l'ordre du croquis", await groupes() === "Meilleurs titres|Albums|Singles et EP|Apparitions|À propos|Artistes proches", await groupes());
  check("Artiste : la saisie reste dans le champ", await p.locator(".mu-mil .cherche input").inputValue() === "camille");
  check("Artiste : année sous un album, artiste sous une apparition", (await textes(".mu-c > span:last-child")).join("|") === "2026|2023|2021|2018|2026|2025|2024|Groupe inventé|Nour et Basile|Les Phares Lointains", await textes(".mu-c > span:last-child"));
  check("Artiste : rien ne déborde", (await deborde(p)).length === 0, await deborde(p));
  check("Artiste : la présentation reste un texte, sur quatre lignes", await hostile(p) === 0 && await p.locator(".mu-propos b").count() === 0 && await p.locator(".mu-propos").evaluate((e) => Math.round(e.clientHeight / 22.475)) === 4);
  await photo("musique-artiste-haut"); await haut(560); await photo("musique-artiste-milieu"); await haut(9999); await photo("musique-artiste-bas");
  await p.locator(".mu-lien").click(); await calme(); check("Artiste : lire la suite, puis réduire", await p.locator(".mu-propos").evaluate((e) => e.scrollHeight <= e.clientHeight + 1) && (await textes(".mu-lien")).join() === "Réduire"); await p.locator(".mu-lien").click();
  await haut(0); const n = S.dits("musique_artiste").length; await p.locator(".mu-tout").first().click(); await calme();
  check("Artiste : tous les meilleurs titres, sans nouvelle demande", await p.locator(".mu-lig").count() === 7 && S.dits("musique_artiste").length === n && await p.locator(".mu-tout").count() === 1);
  await haut(120); await p.locator(".mu-lig").nth(2).click(); await calme(); check("Artiste : toucher un titre le lance sans bouger la page", dernier("musique_agir").uri === SIENS[2].uri && await haut() === 120, await haut());
  await haut(0); await p.locator(".mu-nom [title='Lecture aléatoire']").click(); await calme(); const deux = S.dits("musique_agir").slice(-2);
  check("Artiste : la lecture aléatoire lance l'artiste, puis mélange", deux[0].type === "artist" && deux[0].mode === "replace" && deux[1].geste === "aleatoire" && deux[1].valeur === true, deux);
  await haut(9999); const z = await haut(); await p.locator(".mu-qui-rond").nth(1).click(); await calme();
  check("Artiste : un artiste proche ouvre sa page ; les parties vides n'y sont pas", (await textes(".mu-bandeau h1")).join() === "Groupe inventé" && await groupes() === "Albums" && await haut() === 0, await groupes()); await photo("musique-artiste-albums-seuls");
  await p.locator(".mu-c").first().click(); await calme(); check("Artiste : un album s'ouvre par-dessus", (await textes(".mu-album h3")).join() === "Nationale 12");
  await p.keyboard.press("Escape"); await calme(); await p.locator(".mu-ret").click(); await calme();
  check("Artiste : revenir retrouve l'artiste précédent, à sa place", (await textes(".mu-bandeau h1")).join() === "Camille Untel" && Math.abs(await haut() - z) < 2, [z, await haut()]);
  await haut(0); await p.locator(".mu-ret").click(); await calme(); check("Artiste : puis la recherche", await p.locator(".mu-pre").count() === 1);
  const va = S.contrat.musique_artiste; S.contrat.musique_artiste = () => ({ ok: false, erreur: "ma_hors_ligne" }); await p.locator(".mu-pre").click(); await calme();
  check("Artiste : un échec garde le nom et propose de relancer", (await textes(".mu-bandeau h1")).join() === "Camille Untel" && await p.locator(".mu-vue > :not(.mu-bandeau) .b, .mu-vue > .b").count() === 1); await photo("musique-artiste-echec");
  S.contrat.musique_artiste = va; await p.locator(".mu-vue > :not(.mu-bandeau) .b, .mu-vue > .b").click(); await calme(); await p.locator(".mu-ret").click(); await calme();
  check("Artiste : relancer n'ajoute pas de page au retour", await p.locator(".mu-pre").count() === 1);
  // Un artiste que Music Assistant lit encore : ce qui est là se voit, le reste arrive, et ce qu'on lisait ne bouge pas.
  const vides = { image: null, meilleurs: [], singles: [], apparitions: [], proches: [], albums: [] }, passer = async (ms) => { await calme(ms); };
  let rang = 0; S.contrat.musique_artiste = () => { rang++; return rang < 3 ? { ok: true, encours: true, artiste: { ...PAGE, singles: [], apparitions: [], proches: [] } } : { ok: true, artiste: PAGE }; };
  await p.locator(".mu-pre").click(); await calme(); await p.locator(".mu-tout").first().click(); await haut(300);
  check("Artiste : en cours de lecture, ce qui est là se voit déjà", rang === 1 && await groupes() === "Meilleurs titres|Albums|À propos" && await p.locator(".mu-vue > .rien:visible").innerText() === "Chargement", [rang, await groupes()]);
  await passer(1800); await passer(2000); await passer(5000);
  check("Artiste : le reste arrive de lui-même, sans bouger la page ni refermer une liste", rang === 3 && await groupes() === "Meilleurs titres|Albums|Singles et EP|Apparitions|À propos|Artistes proches" && await haut() === 300 && await p.locator(".mu-lig").count() === 7 && await p.locator(".mu-vue > .rien:visible").count() === 0, [rang, await groupes(), await haut()]);
  await haut(0); await p.locator(".mu-ret").click(); await calme();
  rang = 0; S.contrat.musique_artiste = () => { rang++; return { ok: true, encours: true, artiste: { ...PAGE, ...vides } }; }; const nue = S.contrat.musique_apropos; S.contrat.musique_apropos = () => ({ ok: true, texte: "", source: "" });
  await p.locator(".mu-pre").click(); for (let i = 0; i < 60; i++) await attendre(p, 2000);
  check("Artiste : quatre-vingt-dix secondes au plus, puis l'attente se dit", rang >= 40 && rang <= 46 && await p.locator(".mu-vue > :not(.mu-bandeau) .b:visible, .mu-vue > .b:visible").count() === 1, rang);
  await p.locator(".mu-ret").click(); await calme(); const reste = rang; await passer(6000); check("Artiste : page quittée, plus aucune demande", rang === reste);
  S.contrat.musique_artiste = va; S.contrat.musique_apropos = nue;
  check("Artiste : aucune requête sortie, aucune erreur, aucun refus", o.dehors.length === 0 && o.erreurs.length === 0 && S.refuses.length === 0, { d: o.dehors, e: o.erreurs, r: S.refuses });
  await o.contexte.close();
}
