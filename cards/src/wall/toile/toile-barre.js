  // ----- la barre du bas de la toile -----
  // Toujours là hors du verrou et de l'alarme : « Accueil » (ramène la veille, d'un seul toucher, quoi qu'il y ait
  // d'ouvert), « Maison » (l'écran de la Maison), « Demander à Igor » (le champ et le clavier), « Son » (toile-son.js),
  // « Tout » (la grille des onglets, toile-onglets.js) et le bouton d'extinction de l'écran (toile-veille.js).
  // 0.90.0, croquis 134 : des pilules icône + libellé à gauche, « Demander à Igor » (rouge, l'œil) tout à droite ;
  // le compteur du jour a quitté la barre (il reste dans Réglages › Le mur). Tout tient sur la largeur du mur
  // (1080 px), « Son » et « Éteindre » compris. Les sélecteurs « .barre > .gauche > … » l'emportent sur ceux de
  // toile-son.js et toile-veille.js.
  var TOILE_BARRE_CSS = [
    ".barre { position: absolute; left: 24px; right: 24px; bottom: 22px; height: calc(var(--barre-h) - 44px); z-index: 150; display: flex; align-items: center; gap: 12px;",
    "  padding: 0 16px 0 19px; border-radius: 60px; box-sizing: border-box; " + MATIERE.flottant + " }",
    // En verre (croquis 175) : ce qui passe dessous se devine, flouté.
    "@supports (backdrop-filter: blur(1px)) { :host(:not([data-verre=plein])) .barre { background: var(--t-verre), rgba(32,32,32,.55); " + MATIERE.flou + " } }",
    ".barre > .gauche { flex: 0 1 auto; min-width: 0; display: flex; align-items: center; gap: 0; }",
    ".barre > .gauche > button { display: inline-flex; flex-direction: row; align-items: center; justify-content: center; gap: 10px; height: 80px; min-width: 80px; padding: 0; font-size: 24px; line-height: 1.1; background: transparent; border: 1px solid transparent; box-shadow: none; border-radius: 44px; color: #a29c92; transition: color .3s; white-space: nowrap; }",
    ".barre > .gauche > button[hidden] { display: none; }",
    ".barre > .gauche > button svg { width: 38px; height: 38px; fill: currentColor; flex: none; }",
    // 0.90.5, croquis 135 : toutes les pilules de gauche en icônes seules (le libellé reste dans le DOM, pour aria-label et les bancs).
    ".barre > .gauche > button { width: 82px; flex: none; padding: 0; border-radius: 50%; }",
    ".barre > .gauche > button > span { display: none; }",
    ".barre > .gauche > .son { position: relative; } .barre > .gauche > .son.joue::after { content: ''; position: absolute; top: 12px; right: 12px; width: 16px; height: 16px; border-radius: 50%; background: var(--t-green); border: 3px solid var(--t-creux); }",
    // La matière (croquis 175, mur A) : la barre est un verre flottant ; ses pictogrammes sont posés à plat, et celui
    // qui est ouvert (« Tout », la cloche, le téléphone) s'éclaire (croquis 193). « Éteindre » garde son contour rouge.
    ".barre > .gauche > button.veille { " + MATIERE.contourRouge + " } .barre > .gauche > button.veille svg { width: 34px; height: 34px; }",
    // L'écran où l'on est : la Maison s'éclaire (croquis 193, l'accueil ne se signale pas), quand rien n'est ouvert par-dessus (`data-ecran`, toile-ecrans.js).
    ":host([data-mode=veille][data-ecran=maison]) .barre > .gauche:not(:has(> .tout.on, > .ouverte)) > button.maison, :host([data-mode=veille][data-ecran=son]) .barre > .gauche:not(:has(> .tout.on, > .ouverte)) > button.son:not(.muet) { color: #ece7de; }",
    // L'ordre du croquis, quel que soit celui où les boutons arrivent ; le téléphone, en plus, vient après le micro.
    ".barre > .gauche > .son { order: 1; } .barre > .gauche > .cloche { order: 2; } .barre > .gauche > .sourdine { order: 3; } .barre > .gauche > .telephone { order: 4; } .barre > .gauche > .page-pastille { order: 5; }",
    ".barre > .gauche > button.tout.on, .barre > .gauche > button.cloche.ouverte, .barre > .gauche > button.telephone.ouverte { color: #ece7de; }",
    // Le micro en sourdine : teinté d'ambre (la pièce « actif »), sans halo.
    ".barre > .gauche > button.sourdine.on { " + MATIERE.actif + " }",
    // 0.93.2 : « Éteindre » passe tout à droite des pilules, juste à gauche de « Demander à Igor » (les autres modules
    // ajoutent leurs boutons après lui : `order` le garde en dernier, la marge automatique le pousse contre « Demander »).
    ".barre > .gauche { flex: 1 1 auto; }",
    ".barre > .gauche > .veille { order: 99; margin-left: auto; }",
    ".barre > .demande { flex: none; margin-left: auto; display: inline-flex; align-items: center; justify-content: center; gap: 18px; height: 88px; padding: 0 34px 0 20px; border-radius: 44px; font-size: 29px; font-weight: 500; line-height: 1.15; text-align: left; white-space: nowrap; " + MATIERE.igor + " }",
    // « On discute » et « En sourdine » (toile-discussion.js, toile-sourdine.js) changent le fond de la pilule : la
    // lueur rouge du bouton d'Igor ne les suit pas.
    ".barre > .demande.disc, .barre > .demande.sourd { box-shadow: none; }",
    ".barre > .demande .insec { white-space: nowrap; }",
    ".barre > .demande .oeil { width: 44px; height: 44px; border-width: 3.5px; border-color: #fff; flex: none; } .barre > .demande .oeil i { width: 16px; height: 16px; background: #fff; }",
    // Croquis 193 : quatre pictogrammes. La cloche, le micro et le téléphone n'y viennent que lorsqu'ils ont quelque chose
    // à dire (une notification non lue, la sourdine, un appel) ; sinon, ils sont au bas de l'accueil avec « Éteindre l'écran ».
    ".barre > .gauche > .veille, .barre > .gauche > .cloche:not(.ouverte):not(:has(.pastille:not([hidden]))), .barre > .gauche > .sourdine:not(.on), .barre > .gauche > .telephone:not(.ouverte):not(.sonne) { display: none; }"
  ].join("\n");
  function toileBarre(parent, actions) {
    var b = el("div", "barre", parent);
    // À gauche : « Accueil », puis le bouton du son (toile-son.js) quand le site le propose.
    var gauche = el("div", "gauche", b);
    var acc = el("button", "accueil", gauche);
    acc.type = "button";
    acc.innerHTML = toileTraitSvg("maison");
    el("span", "", acc, "Accueil");
    acc.setAttribute("aria-label", "Accueil");
    acc.title = "Accueil";
    acc.addEventListener("click", function () { actions.accueil(); });
    // « Maison » : l'écran de la Maison (l'action `maison` que la toile passe : elle ouvre l'écran, sans passer par la fenêtre globale).
    var mai = el("button", "maison", gauche);
    mai.type = "button";
    mai.innerHTML = toileTraitSvg("lampe");
    el("span", "", mai, "Maison");
    mai.setAttribute("aria-label", "Maison");
    mai.title = "Maison";
    mai.addEventListener("click", function () { actions.maison(); });
    // « Tout » : la grille des onglets (toile-onglets.js).
    var tout = el("button", "tout", gauche);
    tout.type = "button";
    tout.innerHTML = toileTraitSvg("grille");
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
      // Les boutons rangés au bas de l'accueil : touchés là-bas, ce sont ceux d'ici qui agissent.
      ranges: function () { return [["cloche", "Notifications", "cloche"], ["sourdine", "Micro", "micro"], ["telephone", "Téléphone", "telephone"], ["veille", "Éteindre l'écran", "marche"]].map(function (x) { return { cls: x[0], texte: x[1], trait: x[2], bouton: gauche.querySelector(":scope > button." + x[0]) }; }).filter(function (x) { return x.bouton && !x.bouton.hidden; }); },
      gauche: gauche,
      tout: tout,
      demande: dem,
      // Le compteur du jour n'est plus dans la barre (croquis 134) : gardé sans effet pour les appels d'avant.
      compteur: function () {}
    };
  }
