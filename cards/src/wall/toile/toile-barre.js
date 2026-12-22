  // ----- la barre du bas de la toile -----
  // Toujours là hors du verrou et de l'alarme : « Accueil » (ramène la veille, d'un seul toucher, quoi qu'il y ait
  // d'ouvert), « Maison » (l'écran de la Maison), « Demander à Igor » (le champ et le clavier), « Son » (toile-son.js),
  // « Tout » (la grille des onglets, toile-onglets.js) et le bouton d'extinction de l'écran (toile-veille.js).
  // 0.90.0, croquis 134 : des pilules icône + libellé à gauche, « Demander à Igor » (rouge, l'œil) tout à droite ;
  // le compteur du jour a quitté la barre (il reste dans Réglages › Le mur). Tout tient sur la largeur du mur
  // (1080 px), « Son » et « Éteindre » compris. Les sélecteurs « .barre > .gauche > … » l'emportent sur ceux de
  // toile-son.js et toile-veille.js.
  var TOILE_BARRE_CSS = [
    ".barre { position: absolute; left: 24px; right: 24px; bottom: 24px; height: calc(var(--barre-h) - 48px); z-index: 150; display: flex; align-items: center; gap: 12px;",
    "  padding: 0 14px; border-radius: 58px; box-sizing: border-box; " + MATIERE.flottant + " }",
    ".barre > .gauche { flex: 0 1 auto; min-width: 0; display: flex; align-items: center; gap: 8px; }",
    ".barre > .gauche > button { display: inline-flex; flex-direction: row; align-items: center; justify-content: center; gap: 10px; height: 88px; min-width: 88px; padding: 0 18px; font-size: 24px; line-height: 1.1; background: transparent; border: 1px solid transparent; box-shadow: none; border-radius: 44px; color: var(--t-dim); white-space: nowrap; }",
    ".barre > .gauche > button[hidden] { display: none; }",
    ".barre > .gauche > button svg { width: 30px; height: 30px; fill: currentColor; flex: none; }",
    // 0.90.5, croquis 135 : toutes les pilules de gauche en icônes seules (le libellé reste dans le DOM, pour aria-label et les bancs).
    ".barre > .gauche > button { width: 88px; flex: none; padding: 0; border-radius: 44px; }",
    ".barre > .gauche > button > span { display: none; }",
    ".barre > .gauche > .son { position: relative; } .barre > .gauche > .son.joue::after { content: ''; position: absolute; top: 12px; right: 12px; width: 16px; height: 16px; border-radius: 50%; background: var(--t-green); border: 3px solid var(--t-creux); }",
    // La matière (croquis 175, mur A) : la barre est un verre flottant ; ses pictogrammes sont posés à plat, et celui
    // qui est ouvert (« Tout », la cloche, le téléphone) devient un rond en relief. « Éteindre » garde son contour rouge.
    ".barre > .gauche > button.veille { " + MATIERE.contourRouge + " }",
    ".barre > .gauche > button.tout.on, .barre > .gauche > button.cloche.ouverte, .barre > .gauche > button.telephone.ouverte { " + MATIERE.rond + " }",
    // Le micro en sourdine : teinté d'ambre (la pièce « actif »), sans halo.
    ".barre > .gauche > button.sourdine.on { " + MATIERE.actif + " }",
    // 0.93.2 : « Éteindre » passe tout à droite des pilules, juste à gauche de « Demander à Igor » (les autres modules
    // ajoutent leurs boutons après lui : `order` le garde en dernier, la marge automatique le pousse contre « Demander »).
    ".barre > .gauche { flex: 1 1 auto; }",
    ".barre > .gauche > .veille { order: 99; margin-left: auto; }",
    ".barre > .demande { flex: none; margin-left: auto; display: inline-flex; align-items: center; justify-content: center; gap: 12px; height: 96px; padding: 0 22px 0 18px; border-radius: 48px; font-size: 24px; font-weight: 500; line-height: 1.15; text-align: left; white-space: nowrap; " + MATIERE.igor + " }",
    // « On discute » et « En sourdine » (toile-discussion.js, toile-sourdine.js) changent le fond de la pilule : la
    // lueur rouge du bouton d'Igor ne les suit pas.
    ".barre > .demande.disc, .barre > .demande.sourd { box-shadow: none; }",
    ".barre > .demande .insec { white-space: nowrap; }",
    ".barre > .demande .oeil { width: 32px; height: 32px; border-color: #fff; flex: none; } .barre > .demande .oeil i { background: #fff; }"
  ].join("\n");
  function toileBarre(parent, actions) {
    var b = el("div", "barre", parent);
    // À gauche : « Accueil », puis le bouton du son (toile-son.js) quand le site le propose.
    var gauche = el("div", "gauche", b);
    var acc = el("button", "accueil", gauche);
    acc.type = "button";
    acc.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3z'/></svg>";
    el("span", "", acc, "Accueil");
    acc.setAttribute("aria-label", "Accueil");
    acc.title = "Accueil";
    acc.addEventListener("click", function () { actions.accueil(); });
    // « Maison » : l'écran de la Maison (l'action `maison` que la toile passe : elle ouvre l'écran, sans passer par la fenêtre globale).
    var mai = el("button", "maison", gauche);
    mai.type = "button";
    mai.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2zM9 19h6v1.5a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 20.5z'/></svg>";
    el("span", "", mai, "Maison");
    mai.setAttribute("aria-label", "Maison");
    mai.title = "Maison";
    mai.addEventListener("click", function () { actions.maison(); });
    // « Tout » : la grille des onglets (toile-onglets.js).
    var tout = el("button", "tout", gauche);
    tout.type = "button";
    tout.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='" + ONGLETS_ICONES.tout + "'/></svg>";
    el("span", "", tout, "Tout");
    tout.setAttribute("aria-label", "Tous les onglets");
    tout.title = "Tous les onglets";
    tout.addEventListener("click", function () { if (actions.tout) actions.tout(); });
    var dem = el("button", "demande", b);
    dem.type = "button";
    toileOeil(dem, false);
    var demT = el("span", "lib", dem, "Demander ");
    el("span", "insec", demT, "à Igor");
    dem.addEventListener("click", function () { actions.demander(); });
    return {
      el: b,
      gauche: gauche,
      tout: tout,
      demande: dem,
      // Le compteur du jour n'est plus dans la barre (croquis 134) : gardé sans effet pour les appels d'avant.
      compteur: function () {}
    };
  }
