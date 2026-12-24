  // ----- « Tout » : les onglets du mur (conception « le mur complet », lot L4) -----
  // Un bouton « Tout » de la barre ouvre la grille des onglets (contrat-onglets : maison, homelab, explorer,
  // musique, meteo, agenda, notes, rappels, fils, memoire, sante, sport, couts, reglages, pages, bourse, son, reveil, minuteur). Chaque onglet
  // s'ouvre en grande fenêtre au-dessus de la barre : les pages du propriétaire sont celles du site, servies par
  // la porte du mur (/site/app/mur/onglets/<page>, clé présente seulement : le serveur refuse sinon) dans un
  // cadre de 720 px agrandi (mise en page du téléphone, cibles plus grandes) ; Maison, Explorer, Musique, Pages
  // et Homelab ouvrent l'écran du mur ; Météo, sa météo détaillée (toile-meteo.js) ; Sport, sa page (toile-sport.js),
  // et les pages à lire (toile-lecture.js) : Agenda, Notes, Rappels, Conversations, Mémoire, Santé, Coûts, Journaux, Réglages. Elles ont
  // leur page au mur (croquis 193), d'où l'on ouvre celle du site (choix.complet), et « Fermer » en revient.
  // API : window.igorMur.ouvrirOnglet(id), window.igorMur.enregistrerOnglet(id, fn) (Homelab, fourni par L2),
  // l'événement « igor-mur-onglet » (detail.id), la pièce `onglet` (donnees.onglet). Un id inconnu : rien ;
  // verrou ou alarme : rien.
  // Les pictogrammes des onglets : ceux de la famille au trait (toile-traits.js).
  var ONGLETS_ICONES = { maison: "maison", homelab: "serveur", explorer: "boussole", musique: "note", meteo: "nuage", agenda: "agenda", notes: "notes", rappels: "cloche",
    fils: "bulle", memoire: "couches", sante: "coeur", sport: "chrono", journaux: "journal", telephone: "telephone", couts: "depenses", reglages: "reglages", pages: "pages", tout: "grille", maj: "arrivee", bourse: "courbe", son: "son", reveil: "reveil", minuteur: "sablier" };
  // 0.94.0 : l'écran « Mises à jour » (toile-maj.js) n'est pas une tuile de la grille : sa ligne vient en bas de « Tout ».
  var ONGLET_MAJ = ["maj", "Mises à jour", null];
  // [id, libellé, page du site ou null (écran du mur)], dans l'ordre de la grille du croquis 193.
  var ONGLETS_MUR = [
    ["maison", "Maison", null], ["son", "Son", null], ["musique", "Musique", null],
    ["meteo", "Météo", null], ["explorer", "Explorer", null], ["bourse", "Bourse", null],
    ["agenda", "Agenda", "agenda"], ["reveil", "Réveil", null], ["minuteur", "Minuteur", null],
    ["sport", "Sport", "sport"], ["sante", "Santé", "sante"], ["homelab", "Machines", null],
    ["notes", "Notes", "notes"], ["rappels", "Rappels", "rappels"], ["fils", "Conversations", "fils"],
    ["memoire", "Mémoire", "memoire"], ["telephone", "Téléphone", null], ["couts", "Coûts", "couts"],
    ["journaux", "Journaux", "journaux"], ["pages", "Pages", null], ["reglages", "Réglages", "reglages"]
  ];
  // Les pages « autour d'un objet » (croquis 193, toile-objet.js) : elles ont leur propre titre et leur lueur.
  var ONGLETS_OBJET = { meteo: 1, bourse: 1, minuteur: 1, sport: 1 };
  function ongletNatif(id) { return !!(ONGLETS_OBJET[id] || LECTURE_PAGES[id]); }
  var ONGLETS_ZOOM = 1.5;
  var TOILE_ONGLETS_CSS = [
    // 0.94.1 : la grille et les onglets descendent jusqu'en bas, sous la barre qui flotte : le fondu de l'écran de
    // dessous ne se voit plus autour de la barre.
    // La grille « Tout » du croquis 193 : le titre des pages, des tuiles de 178 px, le pictogramme au-dessus du mot.
    ".grille-tout { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 140; background: var(--t-fond); padding: 52px 48px calc(var(--barre-h) + 24px); display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: auto; grid-auto-rows: 178px; align-content: start; gap: 20px; overflow-y: auto; " + mouvementEntree("m-panneau") + " }",
    ".grille-tout[hidden], .grille-tout .tuile[hidden] { display: none; }",
    ".grille-tout .g-tete { grid-column: 1 / -1; height: 108px; display: flex; align-items: flex-start; } .grille-tout .g-tete h2 { margin: 0; font: 300 58px/80px var(--t-font); color: var(--t-fg); }",
    ".grille-tout .tuile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 0; font: 400 26px/32px var(--t-font); min-width: 0; " + MATIERE.tuile + " color: #d8d2c8; }",
    ".grille-tout .tuile .pic { display: grid; place-items: center; color: #b8b2a7; font-size: 46px; flex: none; }",
    // La lueur des lampes (toile-lueurs.js) derrière la grille et les pages qui n'ont pas la leur : ces écrans couvrent celle du fond.
    ".grille-tout::before, .onglet-mur::before, .ecrans .tiroir::before, .pages-b2::before, .page-mur::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 640px; z-index: -1; pointer-events: none; background: var(--lueur-lampes, none); opacity: var(--lueur-lampes-o, 0); } .onglet-mur:has(.lueur-page)::before { display: none; }",
    ".onglet-mur { position: absolute; left: 0; right: 0; top: 0; bottom: 0; padding-bottom: var(--barre-h); box-sizing: border-box; z-index: 115; background: var(--t-fond); display: flex; flex-direction: column; " + mouvementEntree("m-page") + " }",
    ".onglet-mur[hidden] { display: none; }",
    ".onglet-mur { overflow: hidden; } .onglet-mur .o-tete { flex: none; display: flex; align-items: center; gap: 18px; min-height: 128px; padding: 28px 48px 20px; }",
    ".onglet-mur .o-titre { " + TOILE_TITRE + " flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".onglet-mur .o-tete button { flex: none; min-height: 80px; min-width: 80px; padding: 0 30px; border-radius: 40px; font-size: 26px; font-weight: 500; " + MATIERE.pilule + " }",
    // Le corps défile entre la tête et la barre : il s'efface en haut et en bas (plus précis que la règle commune).
    "div.onglet-mur > .o-corps { " + toileFonduDeux("28px", "64px") + " }",
    // Les mises à jour : toute la page défile, titre compris. Un fondu sous un titre fixe y coupait net la lueur et les cartes.
    ".onglet-mur.defile { display: block; padding-bottom: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none; } div.onglet-mur.defile > .o-corps { min-height: calc(100% - 128px); overflow: visible; -webkit-mask-image: none; mask-image: none; }",
    ".onglet-mur.defile::after { " + TOILE_FONDU_BANDE + " display: block; height: calc(var(--barre-h) + 64px); margin-top: calc(-1 * (var(--barre-h) + 64px)); -webkit-mask-image: linear-gradient(to bottom, transparent, #000 64px); mask-image: linear-gradient(to bottom, transparent, #000 64px); pointer-events: none; }",
    // Un bandeau de panne posé seul dans le cadre garde les marges de l'écran (rien ne touche les bords, rien sous le fondu).
    ".onglet-mur > .o-corps > .panne { margin: 36px 48px 0; }",
    ".onglet-mur .o-corps { position: relative; flex: 1; min-height: 0; overflow: hidden; }",
    ".onglet-mur .o-corps iframe { position: absolute; left: 0; top: 0; border: 0; background: transparent; color-scheme: normal; width: calc(100% / " + ONGLETS_ZOOM + "); height: calc(100% / " + ONGLETS_ZOOM + "); transform: scale(" + ONGLETS_ZOOM + "); transform-origin: 0 0; }",
    ".piece-onglet { display: flex; align-items: center; gap: 16px; padding: 16px 20px; font-size: 26px; }",
    ".piece-onglet button { min-height: 72px; padding: 0 26px; border-radius: 36px; font-size: 24px; font-weight: 500; " + MATIERE.pilule + " }"
  ].join("\n");
  function ongletsSvg(id, parent) { return toileTrait(ONGLETS_ICONES[id] || "grille", parent); }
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
    var tete = el("div", "o-tete", ecran), titre = el("div", "o-titre", tete);
    var fermerB = el("button", "o-fermer", tete, "Fermer"); fermerB.type = "button";
    var corps = el("div", "o-corps", ecran);
    var courant = null;
    // Ce qui referme la page ouverte (un dessin 3D rend sa mémoire), et où mène « Fermer » quand ce n'est pas l'accueil.
    var quitter = null, retour = null;
    function partir() { var f = quitter; quitter = retour = null; if (f) f(); }
    var gTete = el("div", "g-tete", grille);
    el("h2", "", gTete, "Tout");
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
      partir();
      corps.replaceChildren();
      ecran.hidden = true; courant = null;
    }
    fermerB.addEventListener("click", function () { var o = retour; if (o) { ouvrir(o[0], o[1]); return; } fermerEcran(); mouvementRetour(r); });
    function basculerGrille() {
      if (ferme()) return;
      if (!grille.hidden) { fermerGrille(); return; }
      toile.fermerTout();
      // Le son ne se propose que si ce mur y a droit.
      grille.querySelector("[data-onglet=son]").hidden = !(toile.son && toile.son.permis());
      grille.querySelector("[data-onglet=telephone]").hidden = !(toile.telephone && !toile.telephone.bouton.hidden);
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
      var h = tete.offsetHeight || 128;
      w.addEventListener("scroll", function (ev) {
        var t = ev.target, st = t && t.scrollingElement ? t.scrollingElement.scrollTop : t && typeof t.scrollTop === "number" ? t.scrollTop : (w.scrollY || 0);
        tete.style.marginTop = -Math.min(Math.max(0, st) * ONGLETS_ZOOM, h) + "px";
      }, { capture: true, passive: true });
    }
    function montrerEcran(o, duSite) {
      tete.style.marginTop = "";
      toile.fermerTout();
      fermerGrille(); partir();
      corps.replaceChildren(); corps.scrollTop = 0;
      ecran.classList.toggle("objet", !duSite && ongletNatif(o[0]));
      ecran.classList.toggle("defile", o[0] === "maj"); ecran.scrollTop = 0;
      titre.textContent = o[1];
      courant = o[0];
      ecran.hidden = false;
    }
    function ouvrir(id, choix) {
      var o = ongletDe(String(id || ""));
      if (!o || ferme()) return false;
      // Un autre onglet passe devant l'écran Homelab (L2) : on le ferme plutôt que de le laisser dessous.
      if (o[0] !== "homelab" && window.IgorToileHomelab && window.IgorToileHomelab.fermer) window.IgorToileHomelab.fermer();
      if (o[0] === "sport" && !(choix && choix.complet)) { montrerEcran(o); quitter = toileSportPage(corps, toile, choix); return true; }
      if (LECTURE_PAGES[o[0]] && !(choix && choix.complet)) { montrerEcran(o); quitter = toileLecture(corps, toile, o[0]); return true; }
      if (o[2]) {
        montrerEcran(o, true);
        var cadre = el("iframe", "", corps);
        cadre.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads");
        cadre.setAttribute("title", o[1]);
        cadre.setAttribute("referrerpolicy", "no-referrer");
        cadre.addEventListener("load", function () { brancherClavier(cadre); suivreDefilement(cadre); });
        // La page Sport du site s'ouvre sur la séance que l'on regardait ; « Fermer » y ramène.
        var seance = o[0] === "sport" && typeof choix.seance === "string" && /^[a-z0-9_-]{1,80}$/.test(choix.seance) ? choix.seance : null;
        if (ongletNatif(o[0])) retour = [o[0], seance ? { seance: seance } : null];
        cadre.src = toile.base + "/onglets/" + o[2] + (seance ? "#seance=" + seance : lectureLien(o[0], choix));
        return true;
      }
      if (o[0] === "meteo") { montrerEcran(o); toileMeteoDetail(corps, toile); return true; }
      if (o[0] === "maj") { montrerEcran(o); toileMajDessiner(corps, toile); return true; }
      if (o[0] === "minuteur") { montrerEcran(o); toileMinuteurPage(corps); return true; }
      if (o[0] === "bourse") { montrerEcran(o); toileBourseDessiner(corps, toile, choix); return true; }
      fermerEcran(); fermerGrille();
      if (o[0] === "telephone") { if (!toile.telephone || toile.telephone.bouton.hidden) return false; toile.telephone.ouvrir(); return true; }
      if (o[0] === "son" && !(toile.son && toile.son.permis())) { toile.accueil(); return false; }
      if (o[0] === "maison" || o[0] === "explorer" || o[0] === "son" || o[0] === "reveil") { toile.accueil(); toile.veille.aller(o[0]); return true; }
      if (o[0] === "musique" && window.IgorToileMusique && window.IgorToileMusique.ouvrir) { toile.fermerTout(); window.IgorToileMusique.ouvrir(); return true; }
      if (o[0] === "pages" && window.IgorToileB2 && window.IgorToileB2.ouvrirPages) { toile.fermerTout(); window.IgorToileB2.ouvrirPages(); return true; }
      if (o[0] === "homelab") {
        toile.fermerTout();
        if (typeof enregistres.homelab === "function") { try { enregistres.homelab(); return true; } catch (e) { igorFault(null, e); } }
        // L'écran Homelab du mur (toile-homelab.js, L2) : la page Machines, puis Serveur, DNS, Monde, Bavards.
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
        ongletsSvg(o[0], n).style.fontSize = "40px";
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
