  // ===== le mouvement du mur (croquis 176, « le mouvement, en verre et relief ») : une pièce commune par effet =====
  // Ce qu'on touche s'enfonce, ce qui s'allume devient du verre, ce qui s'ouvre vient de là où l'on a touché.
  // Quatre durées et une seule courbe : MOUVEMENT (toile-matiere.js). Aucun écran ne refait un effet chez lui :
  //  - mouvementAppui(hote)                 posé UNE fois sur la toile : tout bouton du mur s'enfonce (120 ms), puis
  //                                         ressort avec un léger rebond (220 ms) ; la lueur d'un bouton s'éteint avec lui ;
  //  - mouvementDevient(noeud, classe)      une tuile qui vient de changer d'état (relief ↔ verre) : fondu de 220 ms ;
  //  - mouvementSelecteur()                 la pastille d'un segment glisse vers le nouveau choix (220 ms) ;
  //  - MOUVEMENT_CSS                        `m-page` (une page arrive par la droite), `m-panneau` (un panneau se lève),
  //                                         `m-monte` (la feuille monte du bas) : 320 ms ; `m-respire` (l'œil qui écoute) ;
  //  - mouvementFeuille(racine, fond, feuille)  l'écran derrière recule ; rend la fonction qui fait redescendre ;
  //  - mouvementRetour(racine)              l'écran retrouvé revient par la gauche (320 ms).
  // RÈGLES : `transform` et `opacity` SEULEMENT (l'ordinateur du mur) : une ombre ne s'anime jamais, c'est un calque posé
  // sur la pièce, avec son ombre fixe, dont l'opacité change. Aucune animation ne retarde une action : l'ordre part au
  // toucher, l'effet se joue à côté. Mouvement réduit : tout devient un simple fondu.
  var MOUVEMENT_CSS = [
    "@keyframes m-page { from { opacity: 0; transform: translateX(64px); } }",
    "@keyframes m-panneau { from { opacity: 0; transform: translateY(48px); } }",
    "@keyframes m-monte { from { transform: translateY(100%); } }",
    "@keyframes m-fondu { from { opacity: 0; } }",
    // L'œil grossit de 8 % autour de son centre (son origine est en haut à gauche, pour le trajet depuis la pilule).
    "@keyframes m-respire { 50% { transform: translate(-4%, -4%) scale(1.08); } }",
    "@media (prefers-reduced-motion: reduce) {",
    "  @keyframes m-page { from { opacity: 0; } } @keyframes m-panneau { from { opacity: 0; } } @keyframes m-monte { from { opacity: 0; } } @keyframes m-respire { from { opacity: 1; } }",
    "}"
  ].join("\n");
  // Une entrée : « animation: … ; » pour une règle CSS. `backwards` : à la fin, l'écran retrouve sa propre transformation
  // (la vitre le recule quand une fenêtre passe devant).
  function mouvementEntree(nom) { return "animation: " + nom + " " + MOUVEMENT.feuille + "ms " + MOUVEMENT.courbe + " backwards;"; }
  function mouvementReduit() { try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }
  // Joue des images sur un nœud ; `fin` est appelée une fois, même si l'animation est coupée ou impossible.
  function mouvementJouer(n, images, duree, fin, plus) {
    var fait = false, bout = function () { if (fait) return; fait = true; if (fin) fin(); };
    if (!n.animate) { bout(); return null; }
    var a = n.animate(images, Object.assign({ duration: duree, easing: MOUVEMENT.courbe }, plus || {}));
    a.finished.then(bout, bout);
    return a;
  }
  // Un calque sur une pièce : sa bordure comprise, jamais touchable, hors de la lecture d'écran. Un élément à part
  // (`m-calque`) : aucune règle d'écran (« button > span », « i »…) ne le prend pour un des siens.
  function mouvementCalque(n, style) {
    var c = document.createElement("m-calque"), b = getComputedStyle(n);
    c.setAttribute("aria-hidden", "true");
    c.style.cssText = "position:absolute;display:block;box-sizing:border-box;pointer-events:none;border:0;margin:0;"
      + "left:-" + b.borderLeftWidth + ";right:-" + b.borderRightWidth + ";top:-" + b.borderTopWidth + ";bottom:-" + b.borderBottomWidth + ";border-radius:" + b.borderRadius + ";" + (style || "");
    return c;
  }

  // ----- l'appui -----
  // Un seul écouteur pour tout le mur, pièces comprises (leurs racines d'ombre sont ouvertes). Un bouton posé à plat
  // sur sa plaque (la tuile d'un appareil) la désigne par `data-appui="plaque"` : c'est elle qui s'enfonce.
  function mouvementAppui(hote) {
    var enCours = new Map();
    function bouton(e) {
      var chemin = e.composedPath ? e.composedPath() : [e.target];
      for (var i = 0; i < chemin.length && chemin[i] !== hote; i++) {
        var n = chemin[i];
        if (n.nodeType === 1 && (n.localName === "button" || n.getAttribute("role") === "button")) return n.disabled ? null : n.dataset.appui === "plaque" && n.parentElement ? n.parentElement : n;
      }
      return null;
    }
    function descendre(n) {
      var s = getComputedStyle(n), reduit = mouvementReduit(), relief = s.boxShadow !== "none", animations = [], calques = [];
      var parent = n.parentElement, repere = null;
      var avant = { position: n.style.position, ombre: n.style.boxShadow };
      if (s.position === "static") n.style.position = "relative";
      var tenir = { fill: "forwards" };
      var creux = 0.97;
      // Son ombre (et la lueur du bouton ambre) passe sur un calque qui s'éteint, le creux monte à la place : c'est
      // « sorti » qui devient « enfoncé ». Une pièce qui découpe son contenu rognerait l'ombre : le calque se pose alors
      // juste derrière elle, à la même place.
      if (relief) {
        var lueur = mouvementCalque(n, "box-shadow:" + s.boxShadow + ";");
        if (s.overflowX === "visible") n.appendChild(lueur);
        else if (parent) {
          if (getComputedStyle(parent).position === "static") { repere = parent.style.position; parent.style.position = "relative"; }
          lueur.style.left = n.offsetLeft + "px"; lueur.style.top = n.offsetTop + "px"; lueur.style.right = lueur.style.bottom = "auto";
          lueur.style.width = n.offsetWidth + "px"; lueur.style.height = n.offsetHeight + "px";
          parent.insertBefore(lueur, n);
        }
        n.style.boxShadow = "none"; calques.push(lueur);
        animations.push(mouvementJouer(lueur, [{ opacity: 1 }, { opacity: 0 }], MOUVEMENT.appui, null, tenir));
      }
      // Une gorge plus fine pour une petite touche : l'ombre du creux ne doit pas en noyer le dessin.
      var petit = Math.min(n.offsetWidth, n.offsetHeight) < 110;
      var gorge = mouvementCalque(n, "background:rgba(0,0,0,.16);box-shadow:" + (petit ? "inset 5px 5px 11px var(--t-lo), inset -4px -4px 9px var(--t-hi)" : "var(--t-gorge)") + ";opacity:0;");
      // Une ligne à plat, sans rayon : le creux a tout de même des coins doux.
      if (parseFloat(s.borderTopLeftRadius) === 0) gorge.style.borderRadius = "16px";
      n.appendChild(gorge); calques.push(gorge);
      animations.push(mouvementJouer(gorge, [{ opacity: 0 }, { opacity: 1 }], MOUVEMENT.appui, null, tenir));
      // `add` : un bouton déjà placé par une transformation la garde.
      var bas = reduit ? null : mouvementJouer(n, [{ transform: "scale(1)" }, { transform: "scale(" + creux + ")" }], MOUVEMENT.appui, null, { fill: "forwards", composite: "add" });
      if (bas) animations.push(bas);
      var o = { leve: false, fini: false };
      function ranger() {
        if (o.fini) return;
        o.fini = true; enCours.delete(n);
        animations.forEach(function (a) { if (a) a.cancel(); });
        calques.forEach(function (c) { c.remove(); });
        n.style.position = avant.position; n.style.boxShadow = avant.ombre;
        if (repere != null && parent) parent.style.position = repere;
      }
      // Un appui bref va jusqu'au fond avant de ressortir : l'action, elle, est déjà partie.
      function remonter() {
        if (o.fini) return;
        calques.forEach(function (c, i) {
          var creuxLa = i === calques.length - 1;
          animations.push(mouvementJouer(c, [{ opacity: creuxLa ? 1 : 0 }, { opacity: creuxLa ? 0 : 1 }], MOUVEMENT.etat, null, tenir));
        });
        if (bas) animations.push(mouvementJouer(n, [{ transform: "scale(" + creux + ")", easing: MOUVEMENT.courbe }, { transform: "scale(1.02)", offset: 0.55, easing: MOUVEMENT.courbe }, { transform: "scale(1)" }], MOUVEMENT.etat, ranger, { easing: "linear", composite: "add" }), bas.cancel());
        else setTimeout(ranger, MOUVEMENT.etat);
      }
      o.lever = function () {
        if (o.leve) return;
        o.leve = true;
        var a = animations[0];
        if (a) a.finished.then(remonter, ranger); else ranger();
      };
      o.ranger = ranger;
      return o;
    }
    hote.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return;
      var n = bouton(e);
      if (!n) return;
      if (enCours.has(n)) enCours.get(n).ranger();
      var o = descendre(n);
      o.x = e.clientX; o.y = e.clientY; o.doigt = e.pointerId;
      enCours.set(n, o);
    }, { capture: true, passive: true });
    // Le doigt qui part (défiler, glisser d'un écran à l'autre) n'appuie plus : la pièce ressort tout de suite.
    window.addEventListener("pointermove", function (e) {
      enCours.forEach(function (o) { if (!o.leve && o.doigt === e.pointerId && Math.hypot(e.clientX - o.x, e.clientY - o.y) > 14) o.lever(); });
    }, { capture: true, passive: true });
    // Le lâcher (ou le défilement du navigateur) remonte tout ce qui est enfoncé.
    ["pointerup", "pointercancel"].forEach(function (t) {
      window.addEventListener(t, function () { enCours.forEach(function (o) { o.lever(); }); }, { capture: true, passive: true });
    });
  }

  // ----- un chiffre qui change, des barres qui poussent -----
  // Le nouveau texte arrive en montant de 10 px, en fondu ; rien au premier affichage ni quand il ne change pas.
  function mouvementChiffre(n) { mouvementJouer(n, [mouvementReduit() ? { opacity: 0 } : { opacity: 0, transform: "translateY(10px)" }, {}], MOUVEMENT.etat); }
  // Les barres (la pluie des deux heures) poussent du bas, l'une après l'autre.
  function mouvementBarres(boite) {
    Array.prototype.forEach.call(boite.children, function (b, i) {
      b.style.transformOrigin = "50% 100%";
      mouvementJouer(b, [mouvementReduit() ? { opacity: 0 } : { transform: "scaleY(0)" }, {}], MOUVEMENT.feuille, null, { delay: Math.min(i, 12) * 20, fill: "backwards" });
    });
  }

  // ----- la tuile qui devient du verre (ou redevient du relief) -----
  // `n` porte déjà son nouvel état, que la maison vient de confirmer ; `classe` : celle qui fait l'état allumé. L'ancienne
  // matière est relue (la classe basculée un instant, avant tout dessin), posée en calque sous le texte, et s'efface.
  // `couleur` : la couleur `--c` d'avant, quand elle était posée sur la tuile elle-même.
  function mouvementDevient(n, classe, couleur) {
    if (!n.isConnected || !n.animate) return;
    var c0 = n.style.getPropertyValue("--c");
    n.classList.toggle(classe);
    if (couleur) n.style.setProperty("--c", couleur);
    var s = getComputedStyle(n), avant = "background:" + s.background + ";box-shadow:" + s.boxShadow + ";border:" + s.borderTopWidth + " solid " + s.borderTopColor + ";";
    n.classList.toggle(classe);
    if (c0) n.style.setProperty("--c", c0); else n.style.removeProperty("--c");
    var calque = mouvementCalque(n, "z-index:-1;" + avant), position = n.style.position, isolation = n.style.isolation;
    if (getComputedStyle(n).position === "static") n.style.position = "relative";
    n.style.isolation = "isolate";
    n.appendChild(calque);
    mouvementJouer(calque, [{ opacity: 1 }, { opacity: 0 }], MOUVEMENT.etat, function () { calque.remove(); n.style.isolation = isolation; if (!n.querySelector(":scope > m-calque")) n.style.position = position; });
  }
  // La mémoire d'une liste d'appareils redessinée à chaque lecture : `dessine(cle, noeud, classe, allume, couleur)` joue le
  // passage quand l'état de `cle` a changé depuis le dessin d'avant. `page` : ce que la liste montre ; en changer oublie tout
  // (un appareil qu'on découvre dans une autre pièce ne vient pas de s'allumer).
  function mouvementEtats() {
    var page = null, connus = {};
    return {
      page: function (p) { if (p !== page) { page = p; connus = {}; } },
      dessine: function (cle, n, classe, allume, couleur) {
        var a = connus[cle];
        connus[cle] = { allume: !!allume, couleur: couleur || "" };
        if (a && a.allume !== !!allume) mouvementDevient(n, classe, a.couleur);
      },
      oublier: function () { page = null; connus = {}; }
    };
  }

  // ----- le sélecteur -----
  // `glisser(segment, choisi, cle)` à chaque dessin du segment, qu'il soit gardé ou refait : quand `cle` change, une pastille
  // de la même matière va de l'ancienne place à la nouvelle, au fond du creux, sous les mots.
  function mouvementSelecteur() {
    var avant = null;
    return function (segment, choisi, cle) {
      // Le segment devient le repère de ses boutons (les places se lisent dans lui, même quand il défile).
      segment.style.position = "relative"; segment.style.isolation = "isolate";
      var p = choisi && choisi.offsetWidth ? { cle: cle, x: choisi.offsetLeft, y: choisi.offsetTop, l: choisi.offsetWidth, h: choisi.offsetHeight } : null;
      var a = avant;
      avant = p;
      if (!a || !p || a.cle === cle || !segment.animate) return;
      Array.prototype.forEach.call(segment.querySelectorAll(":scope > m-calque"), function (x) { x.remove(); });
      var s = getComputedStyle(choisi), pastille = document.createElement("m-calque");
      pastille.setAttribute("aria-hidden", "true");
      pastille.style.cssText = "position:absolute;display:block;box-sizing:border-box;pointer-events:none;z-index:-1;margin:0;padding:0;min-width:0;min-height:0;transform-origin:0 0;"
        + "left:" + p.x + "px;top:" + p.y + "px;width:" + p.l + "px;height:" + p.h + "px;border-radius:" + s.borderRadius + ";background:" + s.background + ";box-shadow:" + s.boxShadow + ";";
      choisi.style.background = "transparent"; choisi.style.boxShadow = "none";
      segment.appendChild(pastille);
      var images = mouvementReduit() ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ transform: "translate(" + (a.x - p.x) + "px," + (a.y - p.y) + "px) scale(" + a.l / p.l + "," + a.h / p.h + ")" }, { transform: "none" }];
      mouvementJouer(pastille, images, MOUVEMENT.etat, function () { pastille.remove(); choisi.style.background = ""; choisi.style.boxShadow = ""; });
    };
  }

  // ----- la feuille et les pages -----
  // L'écran du dessus parmi ceux de la toile (jamais la barre, une fenêtre ni un bandeau).
  function mouvementEcran(racine) {
    var l = [".grille-tout", ".onglet-mur", ".ecran-b2", ".homelab", ".vue", ".mur-invite", ".ecrans"];
    for (var i = 0; i < l.length; i++) {
      var n = racine.querySelector(l[i]);
      if (n && !n.hidden && n.offsetWidth && getComputedStyle(n).visibility !== "hidden") return n;
    }
    return null;
  }
  // La feuille d'options : elle monte par la feuille de style (`m-monte`), l'écran derrière recule. Rend la fonction qui la
  // fait redescendre puis l'enlève ; pendant ce temps, elle ne reçoit plus aucun toucher.
  function mouvementFeuille(racine, fond, feuille) {
    var derriere = mouvementReduit() ? null : mouvementEcran(racine), recul = null;
    if (derriere) recul = mouvementJouer(derriere, [{ transform: "none" }, { transform: "scale(.97)" }], MOUVEMENT.feuille, null, { fill: "forwards" });
    return function () {
      fond.style.pointerEvents = "none"; fond.setAttribute("aria-hidden", "true");
      if (recul) { mouvementJouer(derriere, [{ transform: "scale(.97)" }, { transform: "none" }], MOUVEMENT.feuille); recul.cancel(); recul = null; }
      if (!mouvementReduit()) mouvementJouer(feuille, [{ transform: "none" }, { transform: "translateY(100%)" }], MOUVEMENT.feuille, null, { fill: "forwards" });
      // Le voile seul s'efface (`::before`) : sur le fond entier, le verre de la feuille perdrait son flou en descendant.
      mouvementJouer(fond, [{ opacity: 1 }, { opacity: 0 }], MOUVEMENT.feuille, function () { fond.remove(); }, mouvementReduit() ? { fill: "forwards" } : { fill: "forwards", pseudoElement: "::before" });
    };
  }
  // « Retour » ou « Fermer » : la page part aussitôt ; celle d'avant, déjà au doigt, revient par la gauche.
  function mouvementRetour(racine) {
    var n = mouvementEcran(racine);
    if (n) mouvementJouer(n, [mouvementReduit() ? { opacity: 0 } : { opacity: 0, transform: "translateX(-64px)" }, {}], MOUVEMENT.feuille);
  }
