// La page « Musique » (croquis 239) : la bibliothèque, les enceintes, ce qui joue. Le service relit tout ce qu'il rend ; les images
// sont dans musique-images.js, la colonne de lecture dans musique-lecture.js, la recherche et la page d'un artiste dans les leurs.
// Sondage : toutes les 3 s quand la musique joue, 10 s sinon ; plus aucun quand la fenêtre ne se voit pas.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, P = window.IgorPochettes(I);
  var SECTIONS = [["ecouter", "Écouter", "lire"], ["track", "Titres", "musique"], ["album", "Albums", "disque"], ["playlist", "Playlists", "grille"], ["radio", "Radios", "radio"], ["podcast", "Podcasts", "micro"], ["favoris", "Favoris", "coeur"]];
  var ICONES = { telephone: "mobile", voiture: "voiture", pc: "pc", maison: "enceinte" }, ETATS = { lecture: "En lecture", pause: "En pause", arret: "Disponible", indisponible: "Hors ligne" };
  var MOTS = { non_regle: "Music Assistant absent", absente: "Enceinte hors ligne", vide: "Aucune musique en cours", change: "La suite a changé", conflit: "Action impossible sur ce titre", encours: "Music Assistant prépare encore la liste", ma_hors_ligne: "Music Assistant hors ligne", deja: "Déjà dans cette playlist.", pleine: "Liste pleine", sans_episodes: "Épisodes indisponibles pour ce podcast" };
  var FINIT_SEUL_MS = 4000;      // Music Assistant achève seul une longue liste : la suite est relue un peu plus tard
  var ENCORE_MS = 2000, ENCORE_MAX = 45, PREPARE_MS = 90000;      // une liste que le site prépare : redemandée tant qu'il le dit
  var racine = null, colonne = null, milieu = null, champ = null, vue = null, pile = [], recherche = null, artiste = null, menu = null, section = "ecouter", onglet = "ecouter", minuterie = 0, tic = 0, tard = 0, passe = 0, frappe = 0, suivi = "", aime = "", etatA = 0, preparee = 0;
  var GARDE = { radio: { commande: "musique_station", liste: "musique_stations", cle: "stations", avec: "Ajouter aux stations", sans: "Retirer des stations" }, podcast: { commande: "musique_podcast", liste: "musique_podcasts", cle: "podcasts", avec: "Suivre", sans: "Suivi" } };
  var gardes = { radio: {}, podcast: {} }, APRES = "Écouté après : ";
  var M = { a: 0, vue: { enceintes: [], joue: null, proposer: null, suite: "proposer", arret: null, paroles: false, ancien: false }, etat: { aleatoire: false, repetition: "off", favori: false }, paroles: undefined, file: undefined, cible: null };

  // ----- ce qui joue, et où -----
  function cle(x) { return x.lecteur || x.genre; }
  M.icone = function (x) { return ICONES[x.genre] || "enceinte"; };
  M.joignable = function (x) { return x.present !== false && x.etat !== "indisponible"; };
  M.dit = function (x) { return M.joignable(x) ? ETATS[x.etat] || "" : ETATS.indisponible; };
  M.courant = function () {
    var v = M.vue;
    if (v.joue !== null && v.enceintes[v.joue]) return v.enceintes[v.joue];
    return v.enceintes.find(function (x) { return cle(x) === M.cible; }) || v.enceintes.find(function (x) { return x.ici && M.joignable(x); }) || v.enceintes.find(M.joignable) || null;
  };
  M.estCourant = function (x) { var e = M.courant(); return !!e && cle(e) === cle(x); };
  M.position = function () { var e = M.courant(); return !e || !e.position ? 0 : Math.min(e.duree || Infinity, e.position + (e.etat === "lecture" ? (Date.now() - M.a) / 1000 : 0)); };
  M.teinter = function (c) { if (racine) racine.style.setProperty("--c", "rgb(" + (c || [118, 98, 160]).join(",") + ")"); };

  // « remplace » : un geste plus récent l'emporte ; ce n'est pas un refus à montrer.
  function erreur(r) { if (r.erreur === "remplace") return; if (MOTS[r.erreur]) I.dire(MOTS[r.erreur], r.erreur === "encours" || r.erreur === "deja" ? "" : "ko"); else I.erreur(r); }
  function phrase(r) { return MOTS[r.erreur] || I.ERREURS[r.erreur] || I.ERREURS.erreur; }
  function panne(r, refaire) { return el("div", "seul", null, [el("b", null, phrase(r)), I.bouton("Réessayer", "", refaire)]); }
  M.demander = function (commande, args) { return I.demander(commande, args).then(function (r) { if (!r.ok) erreur(r); return r; }); };
  M.agir = function (geste, plus) {
    var e = M.courant(), d = { geste: geste, lecteur: e && e.lecteur || undefined };
    Object.keys(plus || {}).forEach(function (k) { d[k] = plus[k]; });
    if (!d.lecteur) { I.dire(MOTS.absente, "ko"); return Promise.resolve({ ok: false }); }
    passe++; prevoir(3000);
    return M.demander("musique_agir", d).then(function (r) { passe++; prevoir(r.ok ? 700 : 100); return r; });
  };
  // Ce qui joue est-il un favori : le site le dit, ou l'ajout vient de réussir. Seul ce qui joue peut l'être d'ici.
  M.joue = function (x) { return !!(suivi && M.file && M.file.courant && M.file.courant.uri === x.uri); };
  M.aime = function () { return !!suivi && (M.etat.favori || aime === suivi); };
  M.aimer = I.unique(function () { var k = suivi; return M.agir("favori").then(function (r) { if (r.ok) { aime = k; I.dire("Ajouté aux favoris"); colonne.montrer(); } }); });
  // L'état demandé se voit tout de suite ; la lecture suivante tranche.
  M.basculer = function () {
    var e = M.courant(); if (!e) return;
    var va = e.etat === "lecture" ? "pause" : "lecture"; e.position = M.position(); M.a = Date.now(); e.etat = va; montrer(); M.agir(va);
  };
  M.aller = function (s) { var e = M.courant(); if (!e) return; e.position = s; M.a = Date.now(); colonne.montrer(); M.agir("position", { valeur: Math.round(s) }); };
  // Toucher une enceinte : la musique y continue ; sans musique, ce sera l'enceinte de la prochaine lecture. Un second choix pendant
  // un déplacement est envoyé aussi : le dernier geste l'emporte.
  M.choisir = function (x) {
    var e = M.courant();
    if (e && cle(e) === cle(x)) return;
    M.cible = cle(x);
    if (M.vue.joue === null) { montrer(); return; }
    if (M.vue.ancien) { I.dire("La musique partout demande un Igor plus récent", "ko"); return; }
    I.dire("Musique en route : " + x.nom); passe++; prevoir(3000);
    M.demander("musique_deplacer", { vers: x.lecteur || x.genre, de: e.lecteur || e.genre }).then(function (r) { passe++; if (r.ok) I.dire(""); return M.relire(); });
  };
  // Music Assistant peut laisser en tête le titre déjà confié à l'enceinte : la suite est relue après le geste, puis encore un peu
  // plus tard, et c'est l'ordre réel qui se montre.
  M.ranger = I.unique(function (de, vers) {
    var f = M.file, e = M.courant(); if (!f || !f.courant || !e) return null;
    var x = f.elements[de], d = { lecteur: e.lecteur, courant: f.courant.uri, uri: x.uri, de: de };
    if (vers !== null) d.vers = vers;
    f.elements.splice(de, 1); if (vers !== null) f.elements.splice(vers, 0, x);
    colonne.montrer();
    return M.demander("musique_ranger", d).then(function (r) { if (r.ok) relirePlusTard(); return r.ok && r.encours ? null : M.relireFile(); });
  });
  function relirePlusTard() { clearTimeout(tard); tard = setTimeout(M.relireFile, FINIT_SEUL_MS); }

  // ----- lire -----
  function visible() { return !!racine && racine.isConnected && document.visibilityState !== "hidden"; }
  M.relire = function () {
    clearTimeout(minuterie);
    if (!visible()) return Promise.resolve();
    var moi = ++passe;
    return I.demander("musique").then(function (r) {
      if (moi !== passe || !visible()) return;
      if (r.ok) { M.vue = r.musique; M.a = Date.now(); suivre(); montrer(); }
      else if (r.erreur === "non_regle" || r.erreur === "ma_hors_ligne") annoncer(MOTS[r.erreur]);
      var e = M.courant(), joue = !!e && e.etat === "lecture";
      prevoir(!r.ok ? 30000 : joue || Date.now() < preparee ? 3000 : 10000);
    });
  };
  function prevoir(ms) { clearTimeout(minuterie); minuterie = setTimeout(M.relire, ms); }
  // Un autre titre, ou une autre enceinte : ses paroles, sa suite, ses réglages. Une fois par titre, jamais à chaque lecture.
  function suivre() {
    var e = M.courant(), k = e && e.titre && e.lecteur ? e.lecteur + "|" + e.titre + "|" + e.artiste : "";
    if (k !== suivi) {
      suivi = k; etatA = 0; M.etat.favori = false; M.paroles = M.file = undefined;
      if (k) { lireParoles(k); M.relireFile(); } else { M.paroles = null; M.file = { elements: [], total: 0, modifiable: false }; }
    }
    if (k && Date.now() - etatA > 20000) { etatA = Date.now(); I.demander("musique_etat", { lecteur: e.lecteur }).then(function (r) { if (r.ok && suivi === k) { M.etat = { aleatoire: r.aleatoire, repetition: r.repetition, favori: r.favori }; colonne.montrer(); } }); }
  }
  function lireParoles(k) {
    if (!M.vue.paroles) { M.paroles = null; return; }
    I.demander("musique_paroles", { lecteur: M.courant().lecteur }).then(function (r) { if (suivi === k) { M.paroles = r.ok ? r.paroles : null; colonne.montrer(); } });
  }
  M.relireFile = function () {
    var e = M.courant(), k = suivi;
    if (!k || !e || M.vue.ancien || !visible()) return Promise.resolve();
    return I.demander("musique_file", { lecteur: e.lecteur }).then(function (r) { if (suivi === k) { M.file = r.ok ? r.file : { elements: [], total: 0, modifiable: false }; colonne.montrer(); } });
  };

  // ----- la page -----
  function annoncer(texte) { var a = racine.querySelector(".mu-annonce"); a.textContent = texte || ""; a.hidden = !texte; }
  function construire() {
    var page = I.vider(document.getElementById("page"));
    suivi = ""; vue = null; pile = [];
    menu = menu || window.IgorMenu(I, M, { apres: function (x) { ajouter(x, "next", APRES); }, mix: lancerMix, artiste: voirArtiste, chez: function (nom) { return !!vue && vue.artiste === nom; }, phrase: phrase });
    M.menu = menu.bouton; colonne = window.IgorLecture(I, P, M);
    var B = { neuve: neuve, revenir: revenir, section: function () { return section; }, image: image, grille: grille, enListe: enListe, jouer: jouer, montrer: ouvrirElement, panne: panne, dormir: dormir, gestes: gestes, accorder: accorder };
    recherche = window.IgorRecherche(I, P, M, B); artiste = window.IgorArtiste(I, P, M, B, recherche);
    var boite = I.recherche(function (q) { clearTimeout(frappe); frappe = setTimeout(function () { chercher(q.slice(0, 100)); }, 450); });
    champ = boite.champ; champ.placeholder = "Titre, artiste, album, podcast"; champ.maxLength = 100; champ.setAttribute("aria-label", "Rechercher de la musique");
    champ.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { clearTimeout(frappe); chercher(champ.value.trim()); } });
    var croix = I.bouton("", "mu-nu mu-croix", function () { champ.value = ""; chercher(""); champ.focus(); }, "fermer"); croix.className = "mu-nu mu-croix"; croix.title = "Effacer la recherche"; croix.setAttribute("aria-label", croix.title);
    boite.appendChild(croix);      // cachée tant que le champ est vide (musique-artiste.css)
    milieu = el("div", "defile mu-defile");
    var gauche = el("nav", "mu-gau", null, [el("h2", null, "Musique"), el("div", "mu-sections", null, SECTIONS.map(function (s) {
      var b = el("button", "mu-s", null, [I.ic(s[2]), el("span", null, s[1])]); b.type = "button"; b.title = s[1]; b.dataset.s = s[0]; b.addEventListener("click", function () { ouvrir(s[0]); }); return b;
    })), el("div", "mu-ou defile")]);
    gauche.setAttribute("aria-label", "Musique");
    racine = page.appendChild(el("div", "mu", null, [gauche, el("section", "mu-mil", null, [boite, el("div", "mu-annonce"), milieu]), colonne.racine, compacte()]));
    M.teinter(null); annoncer("");
    ouvrir(section === "recherche" ? "ecouter" : section);
  }
  // Fenêtre étroite : la lecture tient en une ligne ; un appui l'ouvre en grand, un autre la referme.
  function compacte() {
    var b = el("button", "mu-ouvrir", null, [el("span", "mu-vig"), el("span", "g", null, [el("b"), el("span")])]), l = I.bouton("", "", function () { M.basculer(); }, "lire");
    b.type = "button"; b.setAttribute("aria-label", "Agrandir la lecture"); l.classList.add("mu-lire"); l.setAttribute("aria-label", "Lire ou mettre en pause");
    b.addEventListener("click", function () { racine.classList.toggle("ouverte"); });
    return el("div", "mu-bas", null, [b, l]);
  }
  function montrer() {
    var e = M.courant(), ou = racine.querySelector(".mu-ou"), k = JSON.stringify([M.vue.enceintes.map(function (x) { return [cle(x), x.nom, x.etat, x.present]; }), e && cle(e)]);
    if (ou.dataset.k !== k) {
      ou.dataset.k = k; I.vider(ou);
      M.vue.enceintes.forEach(function (x) {
        var moi = M.estCourant(x), b = el("button", "mu-s" + (moi ? " joue" : ""), null, [I.ic(M.icone(x)), el("span", null, x.nom), moi && x.etat === "lecture" ? el("i", "mu-sp", null, [el("i"), el("i"), el("i"), el("i")]) : null]);
        b.type = "button"; b.title = x.nom + " · " + M.dit(x); b.disabled = !M.joignable(x); b.setAttribute("aria-pressed", String(moi));
        b.addEventListener("click", function () { M.choisir(x); }); ou.appendChild(b);
      });
    }
    annoncer(M.vue.ancien ? "La musique partout demande un Igor plus récent" : "");
    var bas = racine.querySelector(".mu-bas"), v = bas.querySelector(".mu-vig"), kb = e ? [e.lecteur, e.pochette].join("|") : "";
    bas.querySelector("b").textContent = e && e.titre || "Aucune musique"; bas.querySelector(".g span").textContent = e ? e.artiste || e.nom : "";
    var l = bas.querySelector(".mu-lire"), i = e && e.etat === "lecture" ? "pause" : "lire"; l.disabled = !(e && e.titre);
    if (l.dataset.i !== i) { l.dataset.i = i; l.replaceChild(I.ic(i), l.firstChild); }
    if (v.dataset.k !== kb) { v.dataset.k = kb; I.vider(v).appendChild(I.ic("disque")); if (e && e.lecteur && e.pochette) { v.appendChild(P.toile({ lecteur: e.lecteur, v: e.pochette }, 96, 96)); P.peindre(v); } }
    colonne.montrer();
  }

  // ----- la bibliothèque -----
  // Chaque vue a son propre bloc, où elle finit de se charger. « dessus » : la précédente reste telle quelle, à sa place, et le retour
  // la remontre ; « ici » : à la place de la dernière ; sinon, tout repart d'un onglet ou d'une recherche.
  function neuve(s, place) {
    if (place === "dessus") pile.push(vue);
    else { if (vue) vue.morte = true; if (!place) pile.splice(0).forEach(function (v) { v.morte = true; }); }
    if (vue) vue.haut = milieu.scrollTop;
    var v = el("div", "mu-vue"); v.section = s; poser(v); return v;
  }
  function poser(v) {
    vue = v; section = v.section; if (section !== "recherche") onglet = section;
    menu.fermer(); P.lacher(); racine.classList.remove("ouverte");
    racine.querySelectorAll(".mu-sections .mu-s").forEach(function (b) { b.classList.toggle("on", b.dataset.s === section); });
    I.vider(milieu).appendChild(v); milieu.scrollTop = v.haut || 0; P.peindre(v);
  }
  function retour() { if (!pile.length) return false; vue.morte = true; poser(pile.pop()); return true; }
  function revenir() { var b = I.bouton("", "", retour, "gauche"); b.title = "Revenir"; b.setAttribute("aria-label", "Revenir"); return b; }
  function ouvrir(s) {
    clearTimeout(frappe); champ.value = "";
    var moi = neuve(s);
    if (s === "ecouter") ecouter(moi);
    else if (s === "favoris") [["track", "Titres"], ["album", "Albums"], ["playlist", "Playlists"]].forEach(function (t) { bloc(moi, t[1], "musique_liste", { type: t[0], favori: true }, t[0] === "track", t[0] === "track"); });
    else if (s === "radio") radios(moi);
    else if (s === "podcast") podcasts(moi);
    else bloc(moi, SECTIONS.find(function (x) { return x[0] === s; })[1], "musique_liste", { type: s }, s === "track", true);
  }
  function ouvrirElement(x) { if (x.type === "artist") artiste.ouvrir(x); else if (["album", "playlist", "podcast"].indexOf(x.type) >= 0) contenu(x); else jouer(x); }
  // Un titre et ce qu'il annonce. `seul` : le bloc dit aussi quand il est vide ou en panne ; les autres s'effacent.
  function bloc(moi, titre, commande, args, enLignes, seul, faire) {
    var b = moi.appendChild(el("section", "mu-bloc", null, [el("h3", null, titre), I.rien("Chargement")]));
    I.demander(commande, args).then(function (r) {
      if (moi.morte) return;
      var l = r.ok ? r.elements : [];
      if (!l.length && !seul) { b.hidden = true; return; }
      if (faire && r.ok) faire(b, r);
      if (!r.ok) b.replaceChild(panne(r, function () { ouvrir(section); }), b.lastChild);
      else b.replaceChild(!l.length ? I.rien("Aucun élément") : enLignes ? enListe(l) : grille(l), b.lastChild);
      P.peindre(b);
    });
  }
  function ecouter(moi) {
    var tete = moi.appendChild(el("div", "mu-tete"));
    I.demander("musique_selections").then(function (r) {
      if (moi.morte || !r.ok) return;
      r.selections.slice(0, 5).forEach(function (s, i) {
        var b = el("button", i ? "mu-petite" : "mu-grande", null, [i ? null : P.toile(null, 1200, 360, "mu-fond"), el("span", "g", null, [el("span", null, i ? s.sous || s.n + " titres" : "Préparé par Igor"), el("b", null, s.titre)]), i ? null : el("span", "mu-lire rond", null, [I.ic("lire")])]);
        b.type = "button";
        b.addEventListener("click", I.unique(function () { var e = M.courant(); I.dire("Lecture : " + s.titre); return M.demander("musique_selection", { cle: s.cle, vers: e ? e.lecteur || e.genre : undefined }).then(function (x) { if (x.ok) { M.relire(); relirePlusTard(); } }); }));
        tete.appendChild(b);
      });
      illustrer(moi);
    });
    bloc(moi, "Écoutés récemment", "musique_liste", { type: "track", recents: true }, false, true, function (b, r) { moi.fond = (r.elements.find(function (x) { return x.image; }) || {}).image; if (!r.recents) b.firstChild.textContent = "Titres"; illustrer(moi); });
  }
  function illustrer(moi) { var c = moi.querySelector(".mu-fond"); if (c && moi.fond) { c.dataset.demande = JSON.stringify({ image: moi.fond }); P.peindre(moi); } }
  function radios(moi) {
    I.demander("musique_stations").then(function (r) {
      if (moi.morte) return;
      var miennes = r.ok ? r.stations : [];
      if (r.ok) retenir("radio", miennes);
      if (miennes.length) { var b = moi.appendChild(el("section", "mu-bloc", null, [el("h3", null, "Vos stations"), grille(miennes)])); P.peindre(b); }
      bloc(moi, "Radios", "musique_liste", { type: "radio" }, false, !miennes.length);
    });
  }
  // Les podcasts suivis, puis ceux que le site propose. Un podcast suivi ailleurs que chez Igor s'y retire, pas ici : cœur plein, inactif.
  function podcasts(moi) {
    var attente = moi.appendChild(el("section", "mu-bloc", null, [el("h3", null, "Podcasts"), I.rien("Chargement")]));
    Promise.all([I.demander("musique_liste", { type: "podcast" }), I.demander("musique_podcasts")]).then(function (r) {
      if (moi.morte) return;
      if (!r[0].ok) { attente.replaceChild(panne(r[0], function () { ouvrir("podcast"); }), attente.lastChild); return; }
      var l = r[0].elements; retenir("podcast", r[1].ok ? r[1].podcasts : l.filter(function (x) { return x.favori; }));
      var faits = [["Podcasts suivis", l.filter(function (x) { return x.favori; }), true], ["Podcasts populaires", l.filter(function (x) { return !x.favori && x.propose; }), false], ["Podcasts", l.filter(function (x) { return !x.favori && !x.propose; }), false]].filter(function (g) { return g[1].length; });
      if (!faits.length) { attente.replaceChild(I.rien("Aucun podcast"), attente.lastChild); return; }
      attente.remove();
      faits.forEach(function (g) {
        var b = moi.appendChild(el("section", "mu-bloc", null, [el("h3", null, g[0]), grille(g[1])]));
        if (g[2] && r[1].ok) g[1].forEach(function (x, i) { if (!gardes.podcast[x.uri]) ailleurs(b.querySelectorAll(".mu-coeur")[i]); });
      });
      P.peindre(moi);
    });
  }
  function ailleurs(c) { c.classList.add("on"); c.disabled = true; c.title = "Suivi dans Music Assistant"; c.setAttribute("aria-label", c.title); }
  // Deux signes au moins ; champ vidé, l'onglet d'avant revient. Une réponse à une ancienne saisie tombe dans une vue abandonnée.
  function chercher(q) {
    if (!q) { if (section === "recherche" || pile.length) ouvrir(onglet); }
    else if (q.length >= 2) recherche.lancer(q);
  }
  function image(x, cote) { var v = el("span", "mu-vig", null, [I.ic({ radio: "radio", podcast: "micro", podcast_episode: "micro", playlist: "grille", album: "disque", artist: "chanteur" }[x.type] || "musique")]); if (x.image) v.appendChild(P.toile({ image: x.image }, cote, cote)); return v; }
  function grille(l, sous) {
    return el("div", "mu-gr", null, l.map(function (x) {
      var b = el("button", "mu-c", null, [image(x, 320), el("b", null, x.nom), el("span", null, sous ? sous(x) || "" : x.artiste || x.album)]);
      b.type = "button"; b.title = x.nom; b.addEventListener("click", function () { ouvrirElement(x); });
      return GARDE[x.type] ? el("div", "mu-pose", null, [b, garder(x)]) : b;
    }));
  }
  // Le cœur d'une station, d'un podcast : plein, Igor le garde. Ce qu'il garde est relu avec sa page, et par la recherche.
  function retenir(genre, l) { gardes[genre] = {}; l.forEach(function (x) { gardes[genre][x.uri] = true; }); }
  function garder(x) {
    var g = GARDE[x.type], c = el("button", "mu-nu mu-sur mu-coeur", null, [I.ic("coeur")]); c.type = "button";
    c.accorder = function () { var oui = !!gardes[x.type][x.uri]; c.classList.toggle("on", oui); c.title = oui ? g.sans : g.avec; c.setAttribute("aria-pressed", String(oui)); c.setAttribute("aria-label", c.title + " : " + x.nom); };
    c.addEventListener("click", I.unique(function () {
      var oui = !gardes[x.type][x.uri];
      return M.demander(g.commande, oui ? { uri: x.uri, nom: x.nom, image: x.image || undefined } : { uri: x.uri, retirer: true }).then(function (r) {
        if (!r.ok) return;
        gardes[x.type][x.uri] = oui; I.dire((oui ? "Ajouté : " : "Retiré : ") + x.nom);
        if (section === x.type && !pile.length) ouvrir(section); else accorder(vue);
      });
    }));
    c.accorder(); return c;
  }
  function accorder(v, relire) {
    v.querySelectorAll(".mu-sur").forEach(function (c) { c.accorder(); });
    if (relire) Object.keys(GARDE).forEach(function (genre) { I.demander(GARDE[genre].liste).then(function (r) { if (r.ok) { retenir(genre, r[GARDE[genre].cle]); if (!v.morte) accorder(v); } }); });
  }
  // `retirer(x, ligne)`, et `retirer.tout` pour la supprimer : dans une playlist d'Igor ouverte.
  function enListe(l, sous, retirer) {
    return el("div", "mu-liste", null, l.map(function (x) {
      var b = el("button", "mu-lig", null, [image(x, 96), el("div", "g", null, [el("b", null, x.nom), el("span", null, x.type === "podcast_episode" ? leJour(x.date) : sous ? sous(x) : x.artiste)]), el("span", "chif dim", x.duree ? colonne.mmss(x.duree) : "")]);
      b.type = "button"; b.addEventListener("click", function () { jouer(x); });
      var plus = ajout("plus", "Ajouter à la suite", x, "add", "Ajouté : "); plus.classList.add("mu-plus");
      var ligne = el("div", "mu-pose ligne", null, [b, plus].concat(gestes(x, retirer ? { retirer: function () { retirer(x, ligne); }, supprimer: retirer.tout } : null)));
      return ligne;
    }));
  }
  // Ce qu'un titre propose toujours, là où il se montre : « Écouter après », et le reste dans son menu. Un épisode n'en a pas.
  function gestes(x, plus) { return [ajout("suite", "Écouter après", x, "next", APRES), x.type === "track" ? M.menu(function () { return x; }, plus) : null]; }
  // Le titre, puis des titres proches, sans fin. S'il joue déjà, seule la suite change.
  var lancerMix = I.unique(function (x) {
    return M.agir("jouer", { uri: x.uri, type: "track", mix: true }).then(function (r) {
      if (!r.ok) return;
      if (r.encours) preparee = Date.now() + PREPARE_MS;
      I.dire((r.encours ? "Liste en préparation : " : "Mix : ") + x.nom); M.relireFile(); relirePlusTard();
    });
  });
  // Un titre ne donne que le nom de son artiste : la recherche rend sa page, si l'un porte exactement ce nom ; à plusieurs, le premier.
  function memeNom(a, b) { function n(s) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); } return n(a) === n(b); }
  var voirArtiste = I.unique(function (nom) {
    var noms = [nom], seul = nom.split(/\s*[,;\/]\s*|\s+(?:feat|ft)\.?\s+/i)[0], depart = vue; if (seul && seul !== nom) noms.push(seul);
    I.dire("Recherche en cours");
    return (function suite() {
      var n = noms.shift(); if (!n) { I.dire("Artiste introuvable", "ko"); return null; }
      return M.demander("musique_chercher", { q: n.slice(0, 100), type: "artist" }).then(function (r) {
        if (!r.ok) return null;
        var a = r.trouve.artistes.find(function (y) { return memeNom(y.nom, n); });
        if (!a) return suite();
        I.dire(""); if (vue === depart) artiste.ouvrir(a);
      });
    })();
  });
  function leJour(d) { var x = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ""); return x ? I.jour(+new Date(+x[1], x[2] - 1, +x[3])) : ""; }
  function ajout(icone, dit, x, mode, mot) {
    var b = el("button", "mu-nu", null, [I.ic(icone)]); b.type = "button"; b.title = dit; b.setAttribute("aria-label", dit + " : " + x.nom);
    b.addEventListener("click", function () { ajouter(x, mode, mot); });
    return b;
  }
  function ajouter(x, mode, mot) { return M.agir("jouer", { uri: x.uri, type: x.type, mode: mode }).then(function (r) { if (r.ok) { I.dire(mot + x.nom); M.relireFile(); } }); }
  // `encours` : la liste se prépare, la musique partira seule ; l'état est relu de près jusque-là.
  function jouer(x) {
    return M.agir("jouer", { uri: x.uri, type: x.type, mode: x.type === "artist" ? "replace" : undefined }).then(function (r) {
      if (!r.ok) return r;
      if (r.encours) preparee = Date.now() + PREPARE_MS;
      I.dire((r.encours ? "Liste en préparation : " : "Lecture : ") + x.nom); relirePlusTard();
      return r;
    });
  }
  // Une longue liste : le site dit « encours » tant que Music Assistant la lit ; elle est redemandée, 90 s au plus, sans jamais
  // annoncer une panne (`dire` reçoit le mot à montrer). La fenêtre cachée ne demande plus : elle attend d'être revue.
  function dormir(moi) { return new Promise(function (ok) { setTimeout(ok, ENCORE_MS); }).then(function () { return !moi.morte && !visible() ? dormir(moi) : null; }); }
  function lireContenu(moi, d, dire) {
    var fois = ENCORE_MAX;
    return I.demander("musique_contenu", d).then(function suite(r) {
      if (moi.morte || !r.ok || !r.encours) return r;
      if (--fois <= 0) return { ok: false, erreur: "encours" };
      dire("Longue liste en chargement");
      return dormir(moi).then(function () { return !moi.morte ? I.demander("musique_contenu", d).then(suite) : r; });
    });
  }
  function contenu(x, place) {
    var moi = neuve(section, place || "dessus"), e = M.courant(), episodes = x.type === "podcast", sienne = /^igor:\/\/playlist\//.test(x.uri), n = 0, retires = 0, compter = null, vus = {};
    moi.appendChild(el("div", "mu-album", null, [revenir(), image(x, 240), el("div", "g", null, [el("h3", null, x.nom), el("span", null, x.artiste)]), I.bouton("Lire", "mu-violet", function () { jouer(x); }, "lire"), sienne ? I.deuxTemps(I.bouton("Supprimer la playlist", "mu-sup"), "Confirmer", supprimer) : null]));
    var liste = moi.appendChild(el("section", "mu-bloc", null, [el("h3", null, episodes ? "Épisodes" : "Titres"), I.rien("Chargement")]));
    P.peindre(moi);
    function lire(depuis, dire) { return lireContenu(moi, { uri: x.uri, type: x.type, lecteur: !M.vue.ancien && e && e.lecteur || undefined, depuis: depuis || undefined }, dire); }
    function remplacer(corps) { liste.replaceChild(corps, liste.lastChild); P.peindre(liste); }
    lire(0, function (mot) { liste.lastChild.textContent = mot; }).then(function (r) {
      if (moi.morte) return;
      if (!r.ok) remplacer(r.erreur === "sans_episodes" ? I.rien(phrase(r)) : panne(r, function () { contenu(x, "ici"); }));
      else if (!r.elements.length) remplacer(I.rien(episodes ? "Aucun épisode" : "Aucun élément"));
      else { remplacer(enListe(neufs(r.elements), null, sienne && retirer)); laSuite(r); }
    });
    function supprimer() { M.demander("musique_playlist", { uri: x.uri, supprimer: true }).then(function (r) { if (r.ok) { I.dire("Supprimé : " + x.nom); if (!moi.morte) ouvrir(onglet); } }); }
    // Le titre s'efface de la page ; la suite de la liste se demande un rang plus tôt.
    function retirer(y, ligne) {
      M.demander("musique_playlist", { uri: x.uri, retirer: y.uri }).then(function (r) {
        if (!r.ok) return;
        I.dire("Retiré : " + y.nom); retires++; ligne.remove(); if (compter) compter();
        if (!liste.querySelector(".mu-lig")) remplacer(I.rien("Aucun élément"));
      });
    }
    retirer.tout = supprimer;
    // Un épisode illisible décale les rangs du site : le même peut revenir dans la suite. (Une playlist, elle, peut répéter un titre.)
    function neufs(l) { if (episodes) l = l.filter(function (y) { var deja = vus["_" + y.uri]; vus["_" + y.uri] = true; return !deja; }); n += l.length; return l; }
    // Le reste de la liste, 200 à la fois, à la demande.
    function laSuite(r) {
      if (r.suite === null || r.suite === undefined) return;
      var dit = el("span", "dim"); compter = function () { dit.textContent = n - retires + " sur " + (r.total - retires); }; compter();
      var bas = moi.appendChild(el("div", "mu-suite", null, [I.bouton("Afficher la suite", "", I.unique(function () {
        return lire(r.suite - retires, function (mot) { dit.textContent = mot; }).then(function (s) {
          if (moi.morte) return;
          if (!s.ok) { erreur(s); compter(); return; }
          bas.remove();
          var l = neufs(s.elements), plus = enListe(l, null, sienne && retirer);
          if (!l.length) return;
          while (plus.firstChild) liste.lastChild.appendChild(plus.firstChild);
          P.peindre(liste); laSuite(s);
        });
      })), dit]));
    }
  }

  // Aucune minuterie quand la fenêtre ne se voit pas, aucun dessin quand la musique se tait.
  function battre() { var e = M.courant(); if (visible() && e && e.etat === "lecture" && !colonne.glisse()) colonne.avancer(); }
  function reveiller() { clearInterval(tic); tic = 0; if (document.visibilityState !== "hidden") tic = setInterval(battre, 250); }
  document.addEventListener("visibilitychange", function () { reveiller(); if (tic) M.relire(); else clearTimeout(minuterie); });
  reveiller();

  I.page({
    charger: function () { if (!racine || !racine.isConnected) construire(); M.relire(); },
    chercher: function () { champ.focus(); champ.select(); },
    fermer: function () { if (menu.fermer(true)) return; if (racine.classList.contains("ouverte")) racine.classList.remove("ouverte"); else if (!retour() && champ.value) ouvrir(onglet); },
  });
})();
