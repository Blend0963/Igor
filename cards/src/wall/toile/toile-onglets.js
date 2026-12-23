  // ----- « Tout » : les onglets du mur (conception « le mur complet », lot L4) -----
  // Un bouton « Tout » de la barre ouvre la grille des onglets (contrat-onglets : maison, homelab, explorer,
  // musique, meteo, agenda, notes, rappels, fils, memoire, sante, sport, couts, reglages, pages, bourse). Chaque onglet
  // s'ouvre en grande fenêtre au-dessus de la barre : les pages du propriétaire sont celles du site, servies par
  // la porte du mur (/site/app/mur/onglets/<page>, clé présente seulement : le serveur refuse sinon) dans un
  // cadre de 720 px agrandi (mise en page du téléphone, cibles plus grandes) ; Maison, Explorer, Musique, Pages
  // et Homelab ouvrent l'écran du mur ; Météo, sa météo détaillée (toile-meteo.js).
  // API : window.igorMur.ouvrirOnglet(id), window.igorMur.enregistrerOnglet(id, fn) (Homelab, fourni par L2),
  // l'événement « igor-mur-onglet » (detail.id), la pièce `onglet` (donnees.onglet). Un id inconnu : rien ;
  // verrou ou alarme : rien.
  // Les pictogrammes des onglets : ceux du croquis 134 (0.90.0), pleins, sur 24 × 24 (règle de remplissage
  // « evenodd » pour les jours : calendrier, notes, boussole…).
  var ONGLETS_ICONES = {
    maison: "M12 3 2 12h3v8h5v-6h4v6h5v-8h3z",
    homelab: "M3 4h18v6H3zm0 10h18v6H3zM6 6v2h2V6zm0 10v2h2v-2z",
    explorer: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.5 5.5-2.6 6.4-6.4 2.6 2.6-6.4z",
    musique: "M9 3v11.3A3.5 3.5 0 1 0 11 17V8h7V3z",
    meteo: "M7.5 18h10.5a3.75 3.75 0 0 0 .375-7.5 5.625 5.625 0 0 0-10.875-1.125A4.3125 4.3125 0 0 0 7.5 18z",
    agenda: "M7 2h2v2h6V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3zm-2 7v10h14V9z",
    notes: "M5 3h10l4 4v14H5zm2 6v2h10V9zm0 4v2h10v-2z",
    rappels: "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11a6 6 0 0 0-5-5.9V4a1 1 0 0 0-2 0v1.1A6 6 0 0 0 6 11v5l-2 2v1h16v-1z",
    fils: "M4 4h16v12H9l-5 4z",
    memoire: "M12 2 2 7l10 5 10-5zM3.5 11 2 12l10 5 10-5-1.5-1L12 15zm0 5L2 17l10 5 10-5-1.5-1L12 20z",
    sante: "M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z",
    sport: "M9 2h6v2H9zM12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm-1 3h2v5h-2z",
    journaux: "M5 4h14v2H5zm0 4h14v2H5zm0 4h10v2H5zm0 4h14v2H5z",
    couts: "M12 3C7 3 4 4.5 4 6.5v3C4 11.5 7 13 12 13s8-1.5 8-3.5v-3C20 4.5 17 3 12 3zM4 12v3c0 2 3 3.5 8 3.5s8-1.5 8-3.5v-3c0 2-3 3.5-8 3.5S4 14 4 12z",
    reglages: "M3 6h10v2H3zm14 0h4v2h-4zM13 4h3v6h-3zM3 16h4v2H3zm8 0h10v2H11zM7 14h3v6H7z",
    pages: "M3 4h18v16H3zm2 4v10h14V8z",
    tout: "M4 4h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4zM4 10h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4zM4 16h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4z",
    maj: "M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z",
    bourse: "M3 3h2v16h16v2H3zm4 12 4-5 3 3 5-7 1.6 1.2-6.4 9-3-3-2.6 3.3z"
  };
  // 0.94.0 : l'écran « Mises à jour » (toile-maj.js) n'est pas une tuile de la grille : sa ligne vient en bas de « Tout ».
  var ONGLET_MAJ = ["maj", "Mises à jour", null];
  // [id, libellé, page du site ou null (écran du mur)], dans l'ordre de la grille.
  var ONGLETS_MUR = [
    ["maison", "Maison", null], ["homelab", "Homelab", null], ["explorer", "Explorer", null],
    ["musique", "Musique", null], ["meteo", "Météo", null], ["agenda", "Agenda", "agenda"],
    ["notes", "Notes", "notes"], ["rappels", "Rappels", "rappels"], ["fils", "Fils", "fils"],
    ["memoire", "Mémoire", "memoire"], ["sante", "Santé", "sante"], ["sport", "Sport", "sport"],
    ["couts", "Coûts", "couts"], ["journaux", "Journaux", "journaux"], ["reglages", "Réglages", "reglages"], ["pages", "Pages", null],
    ["bourse", "Bourse", null]
  ];
  var ONGLETS_ZOOM = 1.5;
  // Le fondu d'un corps qui défile entre une tête fixe et la barre : le contenu s'efface en haut (sous la tête, sans
  // arête) et en bas (au-dessus de la barre). toileFondu() (toile-matiere.js) ne fait que le bas : à verser au socle.
  function ongletsFondu(haut, bas) {
    var g = "linear-gradient(to bottom, transparent, #000 " + haut + ", #000 calc(100% - " + bas + "), transparent)";
    return "-webkit-mask-image: " + g + "; mask-image: " + g + ";";
  }
  var TOILE_ONGLETS_CSS = [
    // 0.94.1 : la grille et les onglets descendent jusqu'en bas, sous la barre qui flotte : le fondu de l'écran de
    // dessous ne se voit plus autour de la barre.
    // La grille « Tout » du croquis 134 : un écran au-dessus des autres (jusqu'à la barre), son titre et sa croix,
    // des tuiles hautes avec le pictogramme dans une pastille carrée.
    // La matière (croquis 175, déduite de l'accueil : non dessinée) : chaque tuile est une plaque en relief, son
    // pictogramme dans un creux ; la croix est un rond en relief. Les marges de 40 px laissent la place des ombres.
    ".grille-tout { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 140; background: var(--t-fond); padding: 32px 40px calc(var(--barre-h) + 24px); display: grid; grid-template-columns: repeat(3, 1fr); grid-auto-rows: minmax(150px, 236px); align-content: start; gap: 20px; overflow-y: auto; animation: fondu 0.2s both; }",
    ".grille-tout[hidden] { display: none; }",
    ".grille-tout .g-tete { grid-column: 1 / -1; display: flex; align-items: center; gap: 16px; min-height: 92px; padding: 0 0 0 4px; }",
    ".grille-tout .g-tete svg { width: 40px; height: 40px; fill: var(--t-dim); flex: none; }",
    ".grille-tout .g-tete h2 { margin: 0; flex: 1; font: 500 44px var(--t-num); }",
    ".grille-tout .g-tete button { width: 80px; height: 80px; border-radius: 50%; font-size: 44px; line-height: 1; padding: 0; " + MATIERE.rond + " color: var(--t-dim); }",
    ".grille-tout .tuile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px; min-height: 150px; padding: 12px 8px; font-size: 34px; min-width: 0; " + MATIERE.tuile + " color: var(--t-fg); }",
    ".grille-tout .tuile .pic { display: grid; place-items: center; width: 104px; height: 104px; border-radius: var(--t-r-bloc); color: var(--t-dim); flex: none; " + MATIERE.creux + " }",
    ".grille-tout .tuile svg { width: 60px; height: 60px; fill: currentColor; }",
    ".onglet-mur { position: absolute; left: 0; right: 0; top: 0; bottom: 0; padding-bottom: var(--barre-h); box-sizing: border-box; z-index: 115; background: var(--t-fond); display: flex; flex-direction: column; animation: fondu 0.2s both; }",
    ".onglet-mur[hidden] { display: none; }",
    ".onglet-mur { overflow: hidden; } .onglet-mur .o-tete { flex: none; display: flex; align-items: center; gap: 18px; min-height: 104px; padding: 12px 32px; }",
    ".onglet-mur .o-tete svg { width: 44px; height: 44px; fill: currentColor; flex: none; }",
    ".onglet-mur .o-titre { font-size: 36px; font-weight: 500; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".onglet-mur .o-tete button { flex: none; min-height: 80px; min-width: 80px; padding: 0 30px; border-radius: 40px; font-size: 26px; font-weight: 500; " + MATIERE.pilule + " }",
    // Le corps défile entre la tête et la barre : il s'efface en haut et en bas (plus précis que la règle commune).
    "div.onglet-mur > .o-corps { " + ongletsFondu("28px", "64px") + " }",
    // Un bandeau de panne posé seul dans le cadre garde les marges de l'écran (rien ne touche les bords, rien sous le fondu).
    ".onglet-mur > .o-corps > .panne { margin: 36px 40px 0; }",
    ".onglet-mur .o-corps { position: relative; flex: 1; min-height: 0; overflow: hidden; }",
    ".onglet-mur .o-corps iframe { position: absolute; left: 0; top: 0; border: 0; background: transparent; color-scheme: normal; width: calc(100% / " + ONGLETS_ZOOM + "); height: calc(100% / " + ONGLETS_ZOOM + "); transform: scale(" + ONGLETS_ZOOM + "); transform-origin: 0 0; }",
    ".piece-onglet { display: flex; align-items: center; gap: 16px; padding: 16px 20px; font-size: 26px; }",
    ".piece-onglet button { min-height: 72px; padding: 0 26px; border-radius: 36px; font-size: 24px; font-weight: 500; " + MATIERE.pilule + " }"
  ].join("\n");
  function ongletsSvg(id, parent) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", ONGLETS_ICONES[id] || ONGLETS_ICONES.tout);
    p.setAttribute("fill-rule", "evenodd");
    s.appendChild(p);
    if (parent) parent.appendChild(s);
    return s;
  }
  function ongletDe(id) {
    for (var i = 0; i < ONGLETS_MUR.length; i++) if (ONGLETS_MUR[i][0] === id) return ONGLETS_MUR[i];
    return id === "maj" ? ONGLET_MAJ : null;
  }
  // Les champs de texte d'une page du site : le clavier du mur (clavier-flottant.js), pas celui du système.
  var ONGLETS_CHAMPS = /^(text|search|email|url|tel|password|number|)$/;
  function ongletsChampTexte(t) {
    if (!t || !t.tagName) return false;
    if (t.tagName === "TEXTAREA") return !t.readOnly && !t.disabled;
    return t.tagName === "INPUT" && ONGLETS_CHAMPS.test(String(t.getAttribute("type") || "").toLowerCase()) && !t.readOnly && !t.disabled;
  }
  function toileOnglets(toile) {
    var r = toile.r;
    var enregistres = {};
    var grille = el("div", "grille-tout", r); grille.hidden = true;
    grille.setAttribute("role", "dialog"); grille.setAttribute("aria-label", "Tous les onglets");
    var ecran = el("div", "onglet-mur", r); ecran.hidden = true;
    var tete = el("div", "o-tete", ecran), icone = el("span", "", tete), titre = el("div", "o-titre", tete);
    var fermerB = el("button", "o-fermer", tete, "Fermer"); fermerB.type = "button";
    var corps = el("div", "o-corps", ecran);
    var courant = null;
    var gTete = el("div", "g-tete", grille);
    ongletsSvg("tout", gTete);
    el("h2", "", gTete, "Tout");
    var gFermer = el("button", "g-fermer", gTete, "×"); gFermer.type = "button";
    gFermer.setAttribute("aria-label", "Fermer");
    gFermer.addEventListener("click", function () { fermerGrille(); });
    ONGLETS_MUR.forEach(function (o) {
      var b = el("button", "tuile", grille); b.type = "button";
      b.setAttribute("data-onglet", o[0]);
      ongletsSvg(o[0], el("span", "pic", b));
      el("span", "", b, o[1]);
      b.addEventListener("click", function () { ouvrir(o[0]); });
    });
    // La ligne « Mises à jour » avec son nombre, sous les tuiles : montrée seulement quand le site sert /toile/maj (clé présente).
    var ligneMaj = el("button", "ligne-maj", grille); ligneMaj.type = "button"; ligneMaj.hidden = true;
    ligneMaj.setAttribute("data-onglet", "maj");
    ongletsSvg("maj", ligneMaj);
    el("span", "", ligneMaj, "Mises à jour");
    var nombreMaj = el("b", "", ligneMaj, "0");
    ligneMaj.addEventListener("click", function () { ouvrir("maj"); });
    function lireNombreMaj() {
      toileMajNombreLire(toile, function (n) {
        ligneMaj.hidden = n === null;
        if (n === null) return;
        nombreMaj.textContent = n ? String(n) : "à jour"; nombreMaj.classList.toggle("zero", !n);
        ligneMaj.setAttribute("aria-label", n ? "Mises à jour, " + n : "Mises à jour, tout est à jour");
      });
    }
    var ferme = function () { return toile.mode === "verrou" || toile.mode === "alarme" || !toile.mode; };
    var bouton = function (on) { if (toile.barre && toile.barre.tout) toile.barre.tout.classList.toggle("on", on); };
    function fermerGrille() { grille.hidden = true; bouton(false); }
    function fermerEcran() {
      if (toile.clavier && !toile.clavier.hidden && toile.clavier.champ && !toile.r.contains(toile.clavier.champ)) toile.clavier.fermer();
      corps.replaceChildren();
      ecran.hidden = true; courant = null;
    }
    fermerB.addEventListener("click", fermerEcran);
    function basculerGrille() {
      if (ferme()) return;
      if (!grille.hidden) { fermerGrille(); return; }
      toile.fermerTout();
      grille.hidden = false; bouton(true);
      lireNombreMaj();
    }
    // Le clavier du mur pour les champs de la page (même origine) : focus → inputmode none + clavier flottant.
    function brancherClavier(cadre) {
      var doc;
      try { doc = cadre.contentDocument; } catch (e) { doc = null; }
      if (!doc) return;
      doc.addEventListener("focusin", function (e) {
        var c = e.target;
        if (!ongletsChampTexte(c) || !toile.clavier) return;
        c.setAttribute("inputmode", "none");
        if (!c.__igorValider) {
          c.__igorValider = true;
          c.addEventListener("valider", function () {
            if (c.tagName === "TEXTAREA") return;
            var f = c.form;
            if (f && f.requestSubmit) { try { f.requestSubmit(); return; } catch (x) { /* rien */ } }
            var K = c.ownerDocument.defaultView.KeyboardEvent;
            c.dispatchEvent(new K("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
          });
        }
        toile.clavier.ouvrir(c);
        setTimeout(function () { try { c.scrollIntoView({ block: "center" }); } catch (x) { /* rien */ } }, 50);
      });
    }
    // 0.90.2 : le titre de la page défile avec elle (il remonte d'autant que la page, puis laisse la place au contenu).
    function suivreDefilement(cadre) {
      var w; try { w = cadre.contentWindow; w.document; } catch (e) { return; }
      var h = tete.offsetHeight || 104;
      w.addEventListener("scroll", function (ev) {
        var t = ev.target, st = t && t.scrollingElement ? t.scrollingElement.scrollTop : t && typeof t.scrollTop === "number" ? t.scrollTop : (w.scrollY || 0);
        tete.style.marginTop = -Math.min(Math.max(0, st) * ONGLETS_ZOOM, h) + "px";
      }, { capture: true, passive: true });
    }
    function montrerEcran(o) {
      tete.style.marginTop = "";
      toile.fermerTout();
      fermerGrille();
      corps.replaceChildren();
      icone.replaceChildren(); ongletsSvg(o[0], icone);
      titre.textContent = o[1];
      courant = o[0];
      ecran.hidden = false;
    }
    function ouvrir(id, choix) {
      var o = ongletDe(String(id || ""));
      if (!o || ferme()) return false;
      // Un autre onglet passe devant l'écran Homelab (L2) : on le ferme plutôt que de le laisser dessous.
      if (o[0] !== "homelab" && window.IgorToileHomelab && window.IgorToileHomelab.fermer) window.IgorToileHomelab.fermer();
      if (o[2]) {
        montrerEcran(o);
        var cadre = el("iframe", "", corps);
        cadre.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads");
        cadre.setAttribute("title", o[1]);
        cadre.setAttribute("referrerpolicy", "no-referrer");
        cadre.addEventListener("load", function () { brancherClavier(cadre); suivreDefilement(cadre); });
        cadre.src = toile.base + "/onglets/" + o[2];
        return true;
      }
      if (o[0] === "meteo") { montrerEcran(o); toileMeteoDetail(corps, toile); return true; }
      if (o[0] === "maj") { montrerEcran(o); toileMajDessiner(corps, toile); return true; }
      if (o[0] === "bourse") { montrerEcran(o); toileBourseDessiner(corps, toile, choix); return true; }
      fermerEcran(); fermerGrille();
      if (o[0] === "maison" || o[0] === "explorer") { toile.accueil(); toile.veille.aller(o[0]); return true; }
      if (o[0] === "musique" && window.IgorToileMusique && window.IgorToileMusique.ouvrir) { toile.fermerTout(); window.IgorToileMusique.ouvrir(); return true; }
      if (o[0] === "pages" && window.IgorToileB2 && window.IgorToileB2.ouvrirPages) { toile.fermerTout(); window.IgorToileB2.ouvrirPages(); return true; }
      if (o[0] === "homelab") {
        toile.fermerTout();
        if (typeof enregistres.homelab === "function") { try { enregistres.homelab(); return true; } catch (e) { igorFault(null, e); } }
        // L'écran Homelab du mur (toile-homelab.js, L2) : Machines, Réseau, DNS, Monde, Bavards.
        if (window.IgorToileHomelab && window.IgorToileHomelab.ouvrir) { try { window.IgorToileHomelab.ouvrir(); return true; } catch (e) { igorFault(null, e); } }
        // Repli : la pièce native « home lab » en grande fenêtre.
        toile.ouvrirFenetre({ type: "homelab", sorte: "native", titre: "Home lab" }, null, null, { plein: true });
        return true;
      }
      return false;
    }
    var api = {
      ouvrir: ouvrir,
      basculerGrille: basculerGrille,
      fermer: function () { fermerGrille(); fermerEcran(); },
      fermerGrille: fermerGrille,
      courant: function () { return courant; }
    };
    window.igorMur = Object.assign(window.igorMur || {}, {
      ouvrirOnglet: function (id, choix) { return ouvrir(id, choix); },
      enregistrerOnglet: function (id, fn) { if (ongletDe(String(id)) && typeof fn === "function") { enregistres[id] = fn; return true; } return false; },
      onglets: function () { return ONGLETS_MUR.map(function (o) { return o[0]; }); }
    });
    window.addEventListener("igor-mur-onglet", function (e) { if (e && e.detail && typeof e.detail.id === "string") ouvrir(e.detail.id); });
    // La pièce `onglet` (contrat-onglets, rendu L4) : ouvre l'onglet une fois par pièce, laisse « Rouvrir ».
    var dejaOuvertes = {};
    if (window.IgorPieces && window.IgorPieces.enregistrer) {
      window.IgorPieces.enregistrer("onglet", function (p) {
        var d = (p && p.donnees) || (p && p.ref) || {}, id = String(d.onglet || ""), o = ongletDe(id);
        var n = document.createElement("div"); n.className = "piece-onglet";
        if (!o) { el("span", "", n, "Cet onglet n'existe pas ici"); return n; }
        ongletsSvg(o[0], n).style.cssText = "width:40px;height:40px;fill:currentColor";
        el("span", "", n, o[1]);
        // La Bourse s'ouvre sur la valeur, la période et le graphique demandés (croquis 137).
        var choix = o[0] === "bourse" ? { valeur: d.valeur, periode: d.periode, graphique: d.graphique } : null;
        if (choix && typeof d.valeur === "string" && d.valeur) el("span", "", n, "· " + d.valeur);
        var b = el("button", "", n, "Ouvrir"); b.type = "button";
        b.addEventListener("click", function () { ouvrir(o[0], choix); });
        var cle = String((p && p.id) || "") + ":" + o[0];
        if (!dejaOuvertes[cle]) { dejaOuvertes[cle] = true; setTimeout(function () { ouvrir(o[0], choix); }, 0); }
        return n;
      });
    }
    return api;
  }
