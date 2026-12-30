// Aucune ligne ni pochette coupée net dans la page « Musique » : tout ce qui défile s'efface en haut dès qu'on a défilé, en bas tant
// qu'il reste une suite, et seulement là. Mesuré sur le style calculé à chaque position (au bord, à quelques pixels, au milieu, au bout),
// dans toutes les vues et aux trois tailles, puis sur les pixels. Données inventées.
export async function bords({ service, element, ouvrir, attendre, check, capture }) {
  const tas = (n, type) => Array.from({ length: n }, (_, i) => ({ ...element(i % 8, type), uri: `library://${type}/${i}`, nom: "Élément " + (i + 1) }));
  // Rend les fautes : [zone, position, en haut, attendu, en bas, attendu], et combien de zones débordaient vraiment.
  const mesurer = (p) => p.evaluate(async () => {
    const fautes = [], vues = [];
    for (const d of document.querySelectorAll(".mu .defile")) {
      const max = d.scrollHeight - d.clientHeight, avant = d.scrollTop, nom = d.className;
      if (!d.offsetParent || !d.clientHeight) continue;
      if (max > 0) vues.push(nom);
      for (const y of [...new Set([0, 10, 60, Math.round(max / 2), max - 10, max].filter((v) => v >= 0 && v <= max))]) {
        // L'évènement « scroll », pas une image : l'horloge de l'essai avance sans que le navigateur ait dessiné.
        if (d.scrollTop !== y) { const vu = new Promise((f) => d.addEventListener("scroll", f, { once: true })); d.scrollTop = y; await vu; }
        const s = getComputedStyle(d), h = parseFloat(s.getPropertyValue("--bord-haut")), b = parseFloat(s.getPropertyValue("--bord-bas")), t = parseFloat(s.getPropertyValue("--fondu-bas")) || 34;
        const veut = [Math.min(34, d.scrollTop), Math.min(t, max - d.scrollTop)];
        if (Math.abs(h - veut[0]) > 1.5 || Math.abs(b - veut[1]) > 2.5 || !s.maskImage.includes("gradient")) fautes.push([nom, y, h, veut[0], b, veut[1]]);
      }
      d.scrollTop = avant;
    }
    // Un masque fixe (celui des paroles synchronisées) ne se pose jamais sur une liste qui défile.
    document.querySelectorAll(".mu-corps > .defile").forEach((d) => { if (getComputedStyle(d.parentNode).maskImage !== "none") fautes.push([d.className, "masque double"]); });
    return { fautes, vues };
  });
  // La première rangée de pixels sous le champ et la dernière de la vue : le fond, à peu de chose près.
  const nettes = async (p) => {
    const r = await p.evaluate(() => { const b = document.querySelector(".mu-defile").getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; });
    const lire = async (y) => { const png = (await p.screenshot({ clip: { x: r.x, y, width: r.width, height: 1 } })).toString("base64"); return p.evaluate(async (s) => { const o = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), i = await createImageBitmap(new Blob([o], { type: "image/png" })), c = document.createElement("canvas"); c.width = i.width; c.height = 1; const g = c.getContext("2d"); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, 1).data; let e = 0; for (let k = 0; k < d.length; k += 4) e = Math.max(e, Math.abs(d[k] - d[0]), Math.abs(d[k + 1] - d[1]), Math.abs(d[k + 2] - d[2])); return e; }, png); };
    return [await lire(Math.ceil(r.y)), await lire(Math.floor(r.y + r.height) - 1)];
  };
  for (const [taille, calme] of [[{ width: 1440, height: 900 }], [{ width: 1024, height: 700 }], [{ width: 480, height: 800 }], [{ width: 1440, height: 900 }, true]]) {
    const S = service((s) => { s.file = { courant: element(1), elements: tas(60, "track"), total: 60, modifiable: true }; }), proches = tas(8, "artist"), albums = tas(9, "album"), titres = tas(8, "track");
    S.contrat = {
      musique_liste: (d) => ({ ok: true, recents: !!d.recents, elements: tas(200, d.type) }), musique_stations: () => ({ ok: true, stations: tas(12, "radio") }),
      musique_contenu: () => ({ ok: true, titre: "", elements: tas(200, "track"), total: 200, suite: null }),
      musique_chercher: () => ({ ok: true, trouve: { premier: proches[0], meilleurs: titres.slice(0, 5), titres, artistes: proches, albums, playlists: tas(8, "playlist"), radios: tas(8, "radio"), podcasts: tas(8, "podcast") } }),
      musique_artiste: () => ({ ok: true, artiste: { nom: "Élément 1", image: null, meilleurs: titres, albums, singles: albums, apparitions: albums, proches } }),
      musique_apropos: () => ({ ok: true, texte: "Un texte inventé, assez long pour l'essai. ".repeat(20), source: "Wikipédia" }),
    };
    const o = await ouvrir(S, "musique.html", taille), p = o.page, dort = async (ms) => { await attendre(p, ms || 500); await p.waitForTimeout(250); await attendre(p, 100); }, mot = taille.width + (calme ? " (mouvements réduits)" : "");
    if (calme) await p.emulateMedia({ reducedMotion: "reduce" });
    const voir = async (nom, zone = "mu-defile") => { const r = await mesurer(p); check(`Bords : ${nom} à ${mot}`, r.fautes.length === 0 && r.vues.some((v) => v.includes(zone)), r); };
    await dort(); await voir("Écouter");
    for (const [cle, nom] of [["track", "les titres"], ["album", "les albums"], ["radio", "les radios"], ["favoris", "les favoris"]]) {
      await p.locator(`.mu-sections [data-s=${cle}]`).click(); await dort(); await voir(nom);
      if (cle === "radio" && !calme) await capture(p, "musique-radios-" + taille.width);
    }
    await p.locator(".mu-sections [data-s=playlist]").click(); await dort(); await p.locator(".mu-c").first().click(); await dort(); await voir("le contenu d'une playlist");
    await p.locator(".mu-mil .cherche input").fill("camille"); await dort(700); await voir("la recherche");
    await p.locator(".mu-pre").click(); await dort(); await voir("la page d'un artiste");
    await p.evaluate(() => { document.querySelector(".mu-defile").scrollTop = 420; }); await p.waitForTimeout(100); const px = await nettes(p);
    check("Bords : défilé, rien n'est peint au ras du champ ni du bas, à " + mot, px[0] <= 8 && px[1] <= 8, px);
    // Défilé jusqu'au bout, puis une vue neuve, sans y toucher : le haut est net, le bas s'efface. C'est l'image qui le dit.
    await p.evaluate(() => { const d = document.querySelector(".mu-defile"); d.scrollTop = d.scrollHeight; }); await p.waitForTimeout(100); await p.locator(".mu-sections [data-s=album]").click(); await dort();
    const etat = await p.locator(".mu-defile").evaluate((d) => { const s = getComputedStyle(d); return [d.scrollTop, s.getPropertyValue("--bord-haut"), s.getPropertyValue("--bord-bas")].join("|"); }), neuf = await nettes(p);
    check("Bords : une vue neuve est nette en haut, effacée en bas, à " + mot, etat === "0|0px|70px" && neuf[1] <= 8, [etat, neuf]);
    if (taille.width === 480) { await p.locator(".mu-ouvrir").click(); await dort(); }
    await p.locator(".mu-vues [title='À suivre']").click(); await dort(); await voir("la suite", "mu-file");
    S.contrat.musique_paroles = () => ({ ok: true, paroles: { titre: "Marée basse", synchro: false, lignes: Array.from({ length: 60 }, (_, i) => ({ ms: 0, texte: "Ligne inventée " + (i + 1) })) } });
    S.m.enceintes[4].titre = "Autre titre"; await dort(4000); await p.locator(".mu-vues [title='Paroles']").click(); await dort(); await voir("des paroles non synchronisées", "libre");
    check("Bords : aucune erreur à " + mot, o.erreurs.length === 0, o.erreurs); await o.contexte.close();
  }
}
