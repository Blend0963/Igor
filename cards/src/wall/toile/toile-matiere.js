  // ===== la matière du mur (croquis 175, « verre et relief ») : les pièces communes =====
  // Une seule matière pour tout le mur : des plaques en relief (une bosse éclairée à 145°, deux ombres), des creux
  // (champ, piste de curseur, segment), et du verre fumé teinté pour ce qui est allumé. Les valeurs sont celles de
  // `matiere.css` du croquis ; les variables (`--t-*`) sont dans toile-style.js (TOILE_VARS).
  //
  // MODE D'EMPLOI, pour un écran :
  //  1. Écran existant, sans toucher à ses balises : reprendre la matière dans son sélecteur.
  //       ".maison .app { " + MATIERE.tuile + " }"            la tuile éteinte, en relief
  //       ".maison .app.on { " + MATIERE.verre + " }"         la tuile allumée, en verre
  //     MATIERE.* ne pose que la matière (fond, bordure, ombre, couleur du texte) : jamais de taille ni de marge.
  //     Seules `carte`, `tuile`, `verre` et `feuille` posent aussi leur rayon (`--t-r-*`).
  //  2. Écran neuf : les classes `.m-*` (MATIERE_CSS, déjà dans la feuille de la toile), qui ajoutent les cotes du
  //     croquis (hauteurs de 64 px au moins). Exemple : el("button", "m-pilule m-principal", parent, "Éteindre").
  //  3. La couleur d'une tuile allumée : la variable `--c`, un triplet « r,g,b », posée sur la tuile (dans sa feuille
  //     ou par style.setProperty("--c", …)) : `--c: var(--t-c-ventilateur)` (sarcelle), `--t-c-lumiere`, `--t-c-ecran`,
  //     `--t-c-media`, `--t-c-securite`, ou la couleur vraie d'une lampe (« 255,176,92 »). Sans `--c` : ambre.
  //     La même `--c` teinte `actif`, `pleinCouleur` et la pastille d'un pictogramme.
  //  4. Dans une racine d'ombre (une pièce, le clavier) : seules les variables traversent. Y poser la feuille :
  //       el("style", "", this.shadowRoot, TOILE_VARS + "\n" + toileMatiereCss("t") + …)
  //     Une pièce de `shared/pieces/` (dessinée aussi sur le site, sans le mur) prend PIECES_MATIERE et
  //     PIECES_MATIERE_CSS (pieces-style.js) : les mêmes pièces sur les variables `--p-*`, qui valent celles du mur
  //     sur le mur et restent plates ailleurs.
  //  5. Ce qui flotte par-dessus un contenu (barre, bandeau, question, fenêtre) : `flottant`, jamais un fond
  //     translucide maison. Un titre entre deux cartes : `intertitre` (il porte son espacement). Un conteneur qui
  //     défile avec des pièces en relief : `debord` (la place des ombres, sinon elles sont rognées en un trait).
  //     Un contenu qui défile sous la barre : toileFondu() (sans fond propre), toileFonduDeux() (entre une tête et la
  //     barre) ou TOILE_FONDU_BANDE (avec un fond).
  //     Aucune copie locale de ces pièces : un défaut se corrige ici, pour tous les écrans.
  //  6. « Choisi » : `choisi` (une puce pleine, claire) ou `segmentChoisi` (dans un segment en creux). TOILE_CHOISI
  //     (bordure claire, 13 décembre) reste tel quel pour les écrans pas encore passés à la matière.
  //
  //  7. Ajouts du lot 3 : `flottantDense` (opaque : champ de saisie, menu, clavier, fenêtre), `flottantCouleur` (la zone
  //     d'Igor, teintée par `--c`), `compteur` (pastille d'un nombre), `panne` (le bandeau « ne répond pas », posé par
  //     toilePanne()), `titre` (titre léger), `vide` (état vide), `debordCotes` (un corps qui défile sous un titre).
  //
  // PAS DE TRAIT CLAIR EN HAUT (retours du 22 décembre) : aucune pièce en relief n'a de reflet ni de liseré clair
  // sur son bord du haut ; son relief vient de ses deux ombres, qui doivent avoir la place de se dessiner.
  //
  // PERFORMANCE (l'ordinateur du mur) : seuls la barre du bas, la zone d'Igor, le clavier, le téléphone (page et bandeau) et la feuille de réglages ont un `backdrop-filter` (`flou`) ; le verre est dessiné (dégradés,
  // liseré, ombres) sur la matière. Le flou reste à la vitre (toile-vitre.js) et à ses paliers. Ne jamais animer une
  // ombre ni un fond : `transform` et `opacity` seulement (l'interrupteur glisse par `transform`).
  //
  // LE MOUVEMENT (croquis 176) : quatre durées en ms (l'appui ; un changement d'état ; une feuille, un panneau ou une page ;
  // la transformation d'Igor) et une seule courbe, départ vif et arrivée douce. Les effets sont dans toile-mouvement.js.
  var MOUVEMENT = { appui: 120, etat: 220, feuille: 320, igor: 420, courbe: "cubic-bezier(.2,.8,.2,1)" };
  // `p` : le préfixe des variables (« t » pour la toile, « p » pour les pièces partagées).
  function toileMatiere(p) {
    var v = function (n) { return "var(--" + p + "-" + n + ")"; };
    // La couleur de l'appareil, ambre par défaut.
    var c = "var(--c, " + v("c-ambre") + ")";
    var m = {};
    // Les plaques en relief.
    m.carte = "background: " + v("bosse") + "; border: 1px solid transparent; border-radius: " + v("r-carte") + "; box-shadow: " + v("relief") + ";";
    m.panneau = m.carte;
    m.tuile = "background: " + v("bosse") + "; border: 1px solid transparent; border-radius: " + v("r-tuile") + "; box-shadow: " + v("relief") + ";";
    // La tuile allumée : un verre fumé dessiné (halo de la couleur en haut à gauche, voile, la matière dessous),
    // un liseré et une lueur de la couleur, l'ombre portée. Pas de flou, pas de reflet clair en haut.
    m.verre = "background: radial-gradient(140% 120% at 0% 0%, rgba(" + c + ", .30), rgba(" + c + ", .05) 62%), " + v("verre") + ", " + v("matiere") + ";"
      + " border: 1px solid rgba(" + c + ", .42); border-radius: " + v("r-tuile") + "; box-shadow: " + v("ombre-verre") + ", 0 0 26px -8px rgba(" + c + ", .55);";
    // Sur le verre : le pictogramme et la ligne d'état prennent la couleur.
    m.verreTexte = "color: rgba(" + c + ", .95);";
    // Les boutons : rond ou pilule en relief (la même matière), le principal (ambre plein), le rouge plein
    // (une action à risque, « Stop »), le bouton d'Igor (rouge, avec sa lueur), le contour rouge (éteindre l'écran),
    // l'actif (teinté par `--c`).
    m.bouton = "background: " + v("bosse") + "; border: 1px solid transparent; box-shadow: " + v("relief-doux") + "; color: " + v("fg") + ";";
    m.rond = m.bouton;
    m.pilule = m.bouton;
    m.principal = "background: " + v("or") + "; border: 1px solid transparent; box-shadow: " + v("relief") + ", " + v("or-lueur") + "; color: " + v("or-fg") + ";";
    m.danger = "background: " + v("rouge-plein") + "; border: 1px solid transparent; box-shadow: none; color: #fff;";
    m.igor = "background: " + v("rouge-plein") + "; border: 1px solid transparent; box-shadow: " + v("rouge-lueur") + "; color: #fff;";
    m.contourRouge = "background: transparent; border: 1.5px solid rgba(" + v("c-rouge") + ", .4); box-shadow: none; color: " + v("red") + ";";
    m.actif = "background: rgba(" + c + ", .2); border: 1px solid rgba(" + c + ", .5); box-shadow: none; color: rgb(" + c + ");";
    // Les creux : le champ de saisie, la piste d'un curseur, le fond d'un segment ; le creux fin (une jauge de 5 px).
    m.creux = "background: " + v("creux") + "; border: 1px solid transparent; box-shadow: " + v("gorge") + ";";
    m.creuxFin = "background: " + v("creux") + "; box-shadow: " + v("gorge-fine") + ";";
    m.champ = m.creux + " color: " + v("fg") + ";";
    m.piste = m.creux;
    m.segment = m.creux;
    // Ce qui remplit une piste : neutre, ou de la couleur `--c`.
    m.plein = "background: linear-gradient(90deg, rgba(" + v("c-clair") + ", .16), rgba(" + v("c-clair") + ", .34));";
    m.pleinCouleur = "background: linear-gradient(90deg, rgba(" + c + ", .25), rgba(" + c + ", .7));";
    // Le verre flottant : tout ce qui passe par-dessus un contenu (la barre, un bandeau, une question, une fenêtre).
    // Dense, presque opaque : ce qui est derrière ne gêne jamais la lecture, sans flou.
    m.flottant = "background: " + v("flottant") + "; border: 1px solid " + v("line") + "; box-shadow: " + v("ombre-verre") + "; color: " + v("fg") + ";";
    // Le vrai verre (croquis 175, mur) : flou derrière, teinte légère. Deux pièces seulement, jamais ensemble : la barre du
    // bas et la zone d'Igor qui la remplace. Sans flou possible (ou mur trop lent : `data-verre=plein`, toile-vitre.js),
    // la pièce garde son fond presque opaque : jamais de translucide sans flou.
    m.flou = "backdrop-filter: blur(18px) saturate(1.4);";
    // L'intertitre : l'étiquette et son espacement (la seule pièce qui pose ses marges : c'est sa raison d'être).
    m.intertitre = "margin: " + v("inter-haut") + " 0 " + v("inter-bas") + "; font-family: " + v("font") + "; font-weight: 500; letter-spacing: .18em; text-transform: uppercase; color: " + v("dim") + ";";
    // Un conteneur qui défile ou qui découpe (overflow) et porte des pièces en relief : il garde la place des ombres
    // de chaque côté, sans bouger de place (marge négative égale). À poser avec son `overflow`.
    m.debord = "padding: " + v("marge-ombre") + "; margin: calc(-1 * " + v("marge-ombre") + "); scroll-padding: " + v("marge-ombre") + ";";
    // La feuille du bas (au-dessus d'un voile `--t-voile`) et sa poignée.
    m.feuille = "background: " + v("feuille") + "; border: 0; border-top: 1px solid " + v("feuille-lisere") + "; border-radius: " + v("r-feuille") + " " + v("r-feuille") + " 0 0; box-shadow: " + v("feuille-ombre") + ";";
    m.poignee = "width: 64px; height: 6px; border-radius: 3px; background: " + v("poignee") + ";";
    // Le liseré (le contour d'une puce, d'une barre de verre) et le filet entre deux lignes.
    m.lisere = "border: 1px solid " + v("line") + ";";
    m.filet = "border-top: 1px solid " + v("line") + ";";
    // La puce (une pièce de la Maison, un effet) et « choisi ».
    m.puce = "background: transparent; border: 1px solid " + v("line") + "; box-shadow: none; color: " + v("dim") + ";";
    m.choisi = "background: " + v("fg") + "; border: 1px solid transparent; box-shadow: none; color: " + v("choisi-fg") + ";";
    m.segmentChoisi = "background: " + v("choisi-voile") + "; border: 0; box-shadow: none; color: " + v("fg") + ";";
    // Le texte : l'étiquette en petites capitales espacées, les chiffres fins à chasse fixe.
    m.etiquette = "font-family: " + v("font") + "; font-weight: 500; letter-spacing: .18em; text-transform: uppercase; color: " + v("dim") + ";";
    m.num = "font-family: " + v("num") + "; font-weight: 300; font-feature-settings: 'tnum'; font-variant-numeric: tabular-nums; letter-spacing: -.02em;";
    // ----- Ajouts du lot 3 (22 décembre) : des pièces en plus, celles du dessus ne changent pas. -----
    // Le verre flottant dense : comme `flottant`, mais tout à fait opaque (un champ de saisie, un menu, un clavier,
    // une fenêtre posés sur un contenu dense : rien ne se devine derrière).
    m.flottantDense = "background: " + v("verre") + ", " + v("creux") + "; border: 1px solid " + v("line") + "; box-shadow: " + v("ombre-verre") + "; color: " + v("fg") + ";";
    // Le verre flottant teinté par `--c` (la zone d'Igor : rouge quand il écoute, vert en discussion, ambre quand il
    // réfléchit) : opaque, un voile de la couleur, son liseré. Sans `--c` : ambre.
    m.flottantCouleur = "background: linear-gradient(180deg, rgba(" + c + ", .26), rgba(" + c + ", .09)), " + v("creux") + "; border: 1px solid rgba(" + c + ", .55); box-shadow: " + v("ombre-verre") + "; color: " + v("fg") + ";";
    // La pastille de compteur (le nombre sur une cloche, un onglet) : pleine, de la couleur `--c`, chiffres sombres.
    m.compteur = "background: rgb(" + c + "); border: 0; box-shadow: none; color: " + v("or-fg") + "; font-family: " + v("num") + "; font-weight: 600; font-variant-numeric: tabular-nums; text-align: center;";
    // Le bandeau de panne (« La maison ne répond pas · Réessayer ») : une plaque en relief doux, au liseré ambre ;
    // son point ambre et son bouton sont posés par la feuille qui l'emploie (TOILE_PANNE_CSS).
    m.panne = "background: " + v("bosse") + "; border: 1px solid rgba(" + v("c-ambre") + ", .3); box-shadow: " + v("relief-doux") + "; color: " + v("dim") + ";";
    // Le titre léger (le nom d'un écran, d'une fenêtre, d'une feuille) : graisse 300, clair.
    m.titre = "font-family: " + v("font") + "; font-weight: 300; letter-spacing: -.01em; color: " + v("fg") + ";";
    // Comme `debord`, pour un contenu qui défile sous un titre (le corps d'une pièce) : la place des ombres sur les
    // côtés et en bas seulement, rien au-dessus (le contenu ne remonte pas sur le titre).
    m.debordCotes = "padding-left: " + v("marge-ombre") + "; padding-right: " + v("marge-ombre") + "; margin-left: calc(-1 * " + v("marge-ombre") + "); margin-right: calc(-1 * " + v("marge-ombre") + "); padding-bottom: " + v("marge-ombre") + ";";
    // L'état vide (« Rien ici. ») : un texte discret, jamais une carte.
    m.vide = "background: transparent; border: 0; box-shadow: none; color: " + v("dim") + ";";
    return m;
  }
  // Les classes `.m-*` : la matière et les cotes du croquis (en pixels du mur). `z` : un facteur pour les cotes
  // (« 1 » sur la toile ; une pièce partagée passe « calc(var(--p-z) / 2) », le mur étant au zoom 2).
  function toileMatiereCss(p, z) {
    var m = toileMatiere(p || "t");
    var px = function (n) { return z ? "calc(" + n + "px * " + z + ")" : n + "px"; };
    return [
      ".m-carte { position: relative; padding: " + px(28) + " " + px(32) + "; " + m.carte + " }",
      ".m-panneau { position: relative; padding: " + px(28) + " " + px(32) + "; " + m.panneau + " }",
      ".m-tuile { position: relative; min-height: " + px(148) + "; padding: " + px(22) + " " + px(22) + " " + px(20) + "; overflow: hidden; color: inherit; text-align: left; " + m.tuile + " }",
      ".m-tuile.m-verre, .m-verre { " + m.verre + " }",
      ".m-verre .m-teinte { " + m.verreTexte + " }",
      // Les boutons. `button.m-…` : la base `button` de la toile pose déjà 64 px au moins.
      ".m-rond { display: inline-grid; place-items: center; flex: none; width: " + px(80) + "; height: " + px(80) + "; min-width: 0; min-height: 0; padding: 0; border-radius: 50%; " + m.rond + " }",
      ".m-pilule { display: inline-flex; align-items: center; justify-content: center; gap: " + px(12) + "; min-height: " + px(72) + "; padding: 0 " + px(30) + "; border-radius: " + px(36) + "; font-weight: 500; font-size: " + px(25) + "; " + m.pilule + " }",
      ".m-bloc { display: inline-flex; align-items: center; justify-content: center; gap: " + px(12) + "; min-width: " + px(210) + "; min-height: " + px(92) + "; padding: 0 " + px(30) + "; border-radius: var(--" + (p || "t") + "-r-bloc); font-weight: 500; font-size: " + px(27) + "; " + m.bouton + " }",
      ".m-principal { " + m.principal + " }",
      ".m-danger { " + m.danger + " }",
      ".m-igor { " + m.igor + " }",
      ".m-contour-rouge { " + m.contourRouge + " }",
      ".m-flottant { " + m.flottant + " }",
      ".m-intertitre { font-size: " + px(19) + "; " + m.intertitre + " }",
      ".m-intertitre:first-child { margin-top: 0; }",
      ".m-debord { " + m.debord + " }",
      ".m-actif { " + m.actif + " }",
      // Les creux.
      ".m-creux { " + m.creux + " }",
      ".m-champ { min-height: " + px(72) + "; padding: 0 " + px(26) + "; border-radius: var(--" + (p || "t") + "-r-bloc); font: inherit; font-size: " + px(27) + "; outline: 0; " + m.champ + " }",
      ".m-champ::placeholder { color: var(--" + (p || "t") + "-mute); }",
      ".m-piste { position: relative; height: " + px(64) + "; border-radius: " + px(32) + "; overflow: hidden; " + m.piste + " }",
      ".m-piste > .m-plein { position: absolute; left: 0; top: 0; bottom: 0; width: var(--p, 0%); border-radius: inherit; " + m.plein + " }",
      ".m-piste > .m-plein.m-couleur { " + m.pleinCouleur + " }",
      ".m-jauge { height: " + px(5) + "; " + m.creuxFin + " }",
      ".m-segment { display: inline-flex; gap: " + px(6) + "; padding: " + px(6) + "; border-radius: " + px(40) + "; " + m.segment + " }",
      ".m-segment > * { display: grid; place-items: center; min-width: 0; min-height: " + px(64) + "; padding: 0 " + px(30) + "; border-radius: " + px(32) + "; background: transparent; border: 0; box-shadow: none; font-weight: 500; font-size: " + px(24) + "; color: var(--" + (p || "t") + "-dim); }",
      ".m-segment > .m-choisi { " + m.segmentChoisi + " }",
      // La puce et « choisi ».
      ".m-puce { display: inline-flex; align-items: center; gap: " + px(10) + "; min-height: " + px(64) + "; padding: 0 " + px(26) + "; border-radius: " + px(32) + "; font-weight: 500; font-size: " + px(23) + "; " + m.puce + " }",
      ".m-puce.m-choisi { " + m.choisi + " }",
      // La feuille du bas, sa poignée, son voile.
      ".m-feuille { " + m.feuille + " }",
      ".m-poignee { display: block; margin: 0 auto; " + m.poignee + " }",
      ".m-voile { background: var(--" + (p || "t") + "-voile); }",
      // Liseré, filet, texte.
      ".m-lisere { " + m.lisere + " }",
      ".m-filet { " + m.filet + " }",
      ".m-etiquette { font-size: " + px(19) + "; " + m.etiquette + " }",
      ".m-num { " + m.num + " }",
      // Ajouts du lot 3.
      ".m-flottant-dense { " + m.flottantDense + " }",
      ".m-flottant-couleur { " + m.flottantCouleur + " }",
      ".m-compteur { display: inline-block; min-width: " + px(32) + "; height: " + px(32) + "; padding: 0 " + px(8) + "; border-radius: " + px(16) + "; font-size: " + px(19) + "; line-height: " + px(32) + "; " + m.compteur + " }",
      // Le bandeau de panne commun (`.panne`, toilePanne() dans toile-style.js, qui garde sa disposition) et son bouton.
      ".m-panne, .panne { " + m.panne + " }",
      ".panne button { " + m.pilule + " }",
      ".m-titre { font-size: " + px(52) + "; line-height: 1.1; " + m.titre + " }",
      ".m-debord-cotes { " + m.debordCotes + " }",
      ".m-vide { font-size: " + px(26) + "; " + m.vide + " }",
      // L'interrupteur : un creux, son bouton ; allumé, teinté par `--c` (ambre par défaut). Le bouton glisse par transform.
      ".m-inter { position: relative; flex: none; width: " + px(92) + "; height: " + px(54) + "; min-width: 0; min-height: 0; padding: 0; border-radius: " + px(27) + "; " + m.creux + " }",
      // Dessiné à 54 px (croquis 175), il se touche sur 78.
      ".m-inter::before { content: ''; position: absolute; inset: " + px(-12) + "; }",
      ".m-inter::after { content: ''; position: absolute; left: " + px(5) + "; top: " + px(5) + "; width: " + px(42) + "; height: " + px(42) + "; border-radius: 50%; background: #77726a; box-shadow: 0 4px 10px rgba(0,0,0,.4); transition: transform " + MOUVEMENT.etat + "ms " + MOUVEMENT.courbe + "; }",
      ".m-inter.m-on::after { background: rgb(var(--c, var(--" + (p || "t") + "-c-ambre))); transform: translateX(" + px(38) + "); }",
      "@media (prefers-reduced-motion: reduce) { .m-inter::after { transition: none; } }"
    ].join("\n");
  }
  var MATIERE = toileMatiere("t");
  var MATIERE_CSS = toileMatiereCss("t");
  // Une pièce native de la toile (calculatrice, minuteur, tableau, texte) est aussi dessinée dans un fil du site, hors
  // du mur. Là, elle ne porte pas le relief du mur : ses plaques restent plates, comme avant la matière. La pièce se
  // marque elle-même (`data-plat`) quand elle n'est pas sous <igor-toile> ; sa feuille ajoute TOILE_PLAT_CSS.
  var TOILE_PLAT_CSS = ":host([data-plat]) { --t-bosse: var(--t-card2); --t-relief: 0 0 0 0 transparent; --t-relief-doux: 0 0 0 0 transparent; --t-gorge: 0 0 0 0 transparent; --t-gorge-fine: 0 0 0 0 transparent; --t-or-lueur: 0 0 0 0 transparent; --t-ombre-verre: 0 0 0 0 transparent; }";
  function toilePlatHorsMur(piece) {
    var n = piece, mur = false;
    while (n && !mur) { mur = n.localName === "igor-toile"; n = n.parentNode || n.host; }
    if (mur) delete piece.dataset.plat; else piece.dataset.plat = "1";
  }
  // Le fondu d'un contenu qui défile sous une barre flottante : il passe derrière elle en s'effaçant, sans arête ni
  // bande de fond (le fond du mur n'est plus uni : un dégradé vers une couleur se verrait).
  // toileFondu(hauteur, sous) : pour un conteneur SANS fond propre, un masque ; le contenu s'efface sur `hauteur`,
  // et n'existe plus à `sous` du bas (« 0px », ou la hauteur de la barre).
  function toileFondu(hauteur, sous) {
    var g = "linear-gradient(to bottom, #000 calc(100% - (" + sous + ") - " + hauteur + "), transparent calc(100% - (" + sous + ")))";
    return "-webkit-mask-image: " + g + "; mask-image: " + g + ";";
  }
  // toileFonduDeux(haut, bas) : pour un corps qui défile entre une tête fixe et la barre (un onglet, le Homelab, le
  // Téléphone) ; le contenu s'efface en haut sur `haut` (sous la tête, sans arête) et en bas sur `bas`.
  function toileFonduDeux(haut, bas) {
    var g = "linear-gradient(to bottom, transparent, #000 " + haut + ", #000 calc(100% - " + bas + "), transparent)";
    return "-webkit-mask-image: " + g + "; mask-image: " + g + ";";
  }
  // TOILE_FONDU_BANDE : pour un conteneur qui a son fond (un masque montrerait l'écran de dessous) ; une bande
  // collante au bas du défilement, peinte du vrai fond du mur (calé sur l'écran) et qui s'efface vers le haut.
  var TOILE_FONDU_BANDE = "content: ''; position: sticky; bottom: 0; flex: none; background: var(--t-fond); background-attachment: fixed; -webkit-mask-image: linear-gradient(to bottom, transparent, #000); mask-image: linear-gradient(to bottom, transparent, #000); pointer-events: none; z-index: 5;";
  // Le fondu au-dessus de la barre (0.93.1 pour les écrans de l'accueil, 0.94.0 pour tous les autres) : un écran qui
  // défile s'arrête juste au-dessus de la barre ; sa dernière hauteur s'efface au lieu d'être coupée net. Les écrans de
  // B2 (qui ont leur fond) portent la bande ; la réponse d'Igor, le Homelab et la grande fenêtre d'un onglet
  // (Réglages, Agenda… dans un cadre, Météo, Mises à jour) le masque. Ils gardent assez de marge basse pour que la fin
  // du contenu reste nette. Les fenêtres flottantes, aux coins arrondis, n'atteignent pas le bord : elles n'en ont pas.
  var TOILE_FONDU_CSS = [
    ".ecran-b2 > .bas { padding-bottom: 58px; }",
    ".ecran-b2::after { height: 44px; margin-top: -44px; " + TOILE_FONDU_BANDE + " }",
    // Une réponse défile aussi sous sa tête (l'œil, le mode, la croix, jusqu'à 124 px) : elle s'y efface.
    ".vue { padding-bottom: 56px; -webkit-mask-image: linear-gradient(to bottom, transparent 112px, #000 168px, #000 calc(100% - 48px), transparent); mask-image: linear-gradient(to bottom, transparent 112px, #000 168px, #000 calc(100% - 48px), transparent); }",
    ".homelab .hl-corps { padding-bottom: 48px; " + toileFondu("48px", "0px") + " }",
    ".onglet-mur .o-corps { " + toileFondu("64px", "0px") + " }"
  ].join("\n");
