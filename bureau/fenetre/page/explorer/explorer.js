// La fenêtre « Explorer » d'Igor sur le PC (croquis 222, version B) : la recherche, les familles, la fiche d'un lieu, le
// trajet, l'envoi au téléphone. Page EMBARQUÉE : elle ne connaît que le pont de l'hôte (ses sept commandes) ; la carte
// (carte.js) ne joint que Mapbox. Tout texte reçu est posé par `textContent`. Votre position est celle du téléphone,
// demandée quand vous l'appelez, gardée dans cette page seulement, effacée quand l'écran se verrouille.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var D = {
    loupe: "M10.8 4.5a6.3 6.3 0 1 0 0 12.6a6.3 6.3 0 0 0 0 -12.6M15.5 15.5l5 5", voir: "M12 3.5l2 6 6 2.5-6 2.5-2 6-2-6-6-2.5 6-2.5z",
    transports: "M8 4h8a3 3 0 0 1 3 3v7a3 3 0 0 1 -3 3h-8a3 3 0 0 1 -3 -3v-7a3 3 0 0 1 3 -3zM5 11.5h14M8.5 14.5h.01M15.5 14.5h.01M8 17v2.5M16 17v2.5",
    manger: "M7 3.5v5a2 2 0 0 0 4 0v-5M9 10.5v10M16 3.5c-2 1-2.5 4-2.5 8h2.5zM16 11.5v9", stations: "M6 4h6a1.500 1.500 0 0 1 1.500 1.500v14.500h-9v-14.500a1.500 1.500 0 0 1 1.500 -1.500zM4.500 10h9M13.500 13h2v4a1.500 1.500 0 0 0 3 0V9l-3-3",
    parcs: "M12 3.5a5.5 5.500 0 1 0 0 11a5.500 5.500 0 0 0 0 -11M12 14.5v6", couches: "M12 4l8 4.5-8 4.5-8-4.5zM4 13l8 4.5 8-4.5",
    viser: "M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0 -10M12 3.5v3.5M12 17v3.5M3.5 12H7M17 12h3.500", aller: "M20 4L4 11l6.5 2.5L13 20z",
    pied: "M13 2.700a1.800 1.800 0 1 0 0 3.600a1.800 1.800 0 0 0 0 -3.600M9 21l2.500-6-1.500-3 1-4 3 1.500 3 1.500M12 15l3 6M11 8l-3 2v3",
    voiture: "M4 15.500v-3l2-5h12l2 5v3zM4 12.500h16M7 15.500v2M17 15.500v2", velo: "M6.500 12.500a3.500 3.500 0 1 0 0 7a3.500 3.500 0 0 0 0 -7M17.500 12.500a3.500 3.500 0 1 0 0 7a3.500 3.500 0 0 0 0 -7M6.500 16l4-7h4l3 7M9 12h7",
    telephone: "M9 2.500h6a2.500 2.500 0 0 1 2.500 2.500v14a2.500 2.500 0 0 1 -2.500 2.500h-6a2.500 2.500 0 0 1 -2.500 -2.500v-14a2.500 2.500 0 0 1 2.500 -2.500zM11 18.500h2", croix: "M6 6l12 12M18 6L6 18"
  };
  var FAMILLES = [["voir", "À voir"], ["transports", "Transports"], ["manger", "Manger"], ["stations", "Stations"], ["parcs", "Parcs"]];
  var ECHELLES = ["Quartier", "Ville", "Pays", "La Terre"];
  var MODES = { pied: ["À pied", "pedestrian"], transports: ["Transports", "transit"], velo: ["À vélo", "bicycle"], voiture: ["En voiture", "car"] };
  var ORDRE = ["pied", "transports", "velo", "voiture"], BLEU = "#25a9dc";
  var ERREURS = {
    hors_ligne: "Maison hors ligne", pas_le_droit: "Action non autorisée", refuse: "Ordinateur non appairé", trop_de_demandes: "Igor est occupé", occupe: "Igor est occupé",
    service_absent: "Service d'Igor arrêté", sans_carte: "Clé de la carte absente", sans_position: "Position du téléphone inconnue", aucun_telephone: "Aucun téléphone appairé", verrouille: "Écran verrouillé"
  };
  var E = { famille: null, lieux: [], choisi: null, trajet: null, mode: null, position: null, tour: 0, noeuds: [] };
  var pont = null, carte = null, minuterieMot = 0;

  // ----- la fabrique -----
  function el(quoi, classe, texte) { var n = document.createElement(quoi); if (classe) n.className = classe; if (texte !== undefined) n.textContent = texte; return n; }
  function icone(nom) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", D[nom] || D.voir); s.appendChild(p);
    return s;
  }
  function bouton(classe, picto, texte, faire) { var b = el("button", classe); b.type = "button"; if (picto) b.appendChild(icone(picto)); if (texte) b.appendChild(document.createTextNode(texte)); b.addEventListener("click", faire); return b; }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function dire(texte) { clearTimeout(minuterieMot); $("mot").textContent = texte; $("mot").hidden = false; minuterieMot = setTimeout(function () { $("mot").hidden = true; }, 4000); }
  function erreur(r) { dire(ERREURS[r.erreur] || "Échec de l'action"); }
  function nombre(v, mini, maxi) { return typeof v === "number" && isFinite(v) && v >= mini && v <= maxi; }
  function distance(m) { return m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace(".", ",") + " km"; }
  function duree(min) { return min < 60 ? min + " min" : Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0"); }
  function ecart(a, b) { var r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.sqrt(x * x + y * y) * 6371000; }

  // ----- le pont -----
  function brancher() {
    if (!window.qt || !window.qt.webChannelTransport || typeof window.QWebChannel !== "function") { exception("service_absent"); return; }
    new window.QWebChannel(window.qt.webChannelTransport, function (canal) {
      var p = canal.objects.pont, n = 0, attente = {};
      p.repondu.connect(function (k, texte) {
        var f = attente[k]; delete attente[k];
        if (!f) return;
        var r = null;
        try { r = JSON.parse(texte); } catch (e) { r = null; }
        f(r && typeof r === "object" && !Array.isArray(r) ? r : { ok: false, erreur: "erreur" });
      });
      pont = { demander: function (o) { return new Promise(function (ok) { var k = ++n; attente[k] = ok; p.demander(k, JSON.stringify(o)); }); } };
      p.session.connect(function (verrouillee) { if (verrouillee) toutVider(); else ouvrir(); });
      ouvrir().then(function () { p.pret(); });
    });
  }
  function demander(commande, a) { return pont ? pont.demander(Object.assign({ commande: commande }, a || {})) : Promise.resolve({ ok: false, erreur: "service_absent" }); }

  function ouvrir() {
    if (carte) return Promise.resolve();
    return demander("explorer_carte").then(function (r) {
      if (carte) return;
      if (!r.ok) { exception(r.erreur); return; }
      $("exception").hidden = true;
      try {
        carte = window.IgorCarte.creer($("carte"), {
          token: r.token, style: r.style, pret: function () { document.body.dataset.carte = "prete"; },
          bouge: function (v) { marquerEchelle(v.rang); }, tourne: function (cap) { $("nord").firstChild.style.transform = "rotate(" + (-cap) + "deg)"; },
          refuse: function () { exception("carte_refusee"); }, perdue: function () { exception("carte_perdue"); }
        });
      } catch (e) { carte = null; exception("carte_perdue"); }
    });
  }
  function exception(quoi) {
    toutVider();
    var x = vider($("exception"));
    x.appendChild(el("h2", "", quoi === "carte_refusee" ? "Carte refusée par Mapbox" : quoi === "carte_perdue" ? "Carte indisponible" : ERREURS[quoi] || "Carte indisponible"));
    if (quoi !== "verrouille" && quoi !== "pas_le_droit" && quoi !== "refuse") x.appendChild(bouton("bt", "", "Réessayer", ouvrir));
    x.hidden = false;
  }
  function fermerCarte() { if (carte) { var c = carte; carte = null; try { c.fermer(); } catch (e) { /* déjà partie */ } } }
  function toutVider() {
    E.tour++; E.famille = E.choisi = E.trajet = E.mode = E.position = null; E.lieux = []; E.noeuds = [];
    fermerCarte(); $("q").value = ""; vider($("liste")).hidden = true; vider($("fiche")).hidden = true; $("mot").hidden = true; $("fond").className = $("relief").className = ""; dessinerFamilles();
  }

  // ----- la recherche et les familles -----
  function dessinerFamilles() {
    var f = vider($("familles"));
    FAMILLES.forEach(function (x) {
      var b = bouton(E.famille === x[0] ? "on" : "", x[0], x[1], function () { choisirFamille(E.famille === x[0] ? null : x[0]); });
      b.setAttribute("aria-pressed", E.famille === x[0] ? "true" : "false"); f.appendChild(b);
    });
  }
  function poserLieux(lieux) {
    E.lieux = lieux;
    if (!carte) return;
    E.noeuds = lieux.map(function (l) {
      var n = el("div", "epingle"); n.appendChild(icone(l.famille || "voir")); n.title = l.nom;
      n.addEventListener("click", function (ev) { ev.stopPropagation(); choisir(l); });
      return n;
    });
    carte.epingles(lieux.map(function (l, i) { return { noeud: E.noeuds[i], lat: l.lat, lon: l.lon }; }));
  }
  function choisirFamille(nom) {
    var tour = ++E.tour;
    E.famille = nom; dessinerFamilles(); fermerListe(); fermerFiche();
    if (!nom || !carte) { poserLieux([]); return; }
    // Vue de trop haut, « autour » ne veut rien dire : on va d'abord là où vous êtes.
    var avant = carte.vue().rang > 1 ? situer(true) : Promise.resolve(null);
    avant.then(function (p) {
      if (tour !== E.tour || !carte || p === false) return;
      var v = p ? { lat: p.lat, lon: p.lon, rayon: 1500 } : carte.vue();
      demander("explorer_autour", { famille: nom, lat: v.lat, lon: v.lon, rayon: v.rayon }).then(function (r) {
        if (tour !== E.tour) return;
        if (!r.ok) { erreur(r); return; }
        if (!r.lieux.length) dire("Aucun lieu ici");
        poserLieux(r.lieux.map(function (l) { return Object.assign(l, { famille: nom }); }));
      });
    });
  }
  function fermerListe() { vider($("liste")).hidden = true; }
  function rechercher(ev) {
    ev.preventDefault();
    var q = $("q").value.trim(), tour = ++E.tour;
    if (q.length < 2 || !carte) return;
    var v = E.position && carte.vue().rang > 1 ? E.position : carte.vue();
    demander("explorer_chercher", { q: q, lat: v.lat, lon: v.lon }).then(function (r) {
      if (tour !== E.tour) return;
      if (!r.ok) { erreur(r); return; }
      var l = vider($("liste"));
      if (!r.lieux.length) { fermerListe(); dire("Aucun résultat"); return; }
      r.lieux.slice(0, 12).forEach(function (x) {
        var b = bouton("li", "voir", "", function () { E.famille = null; dessinerFamilles(); fermerListe(); poserLieux([x]); choisir(x, true); }), s = el("span");
        s.appendChild(el("b", "", x.nom)); if (x.adresse) s.appendChild(el("small", "", x.adresse));
        b.appendChild(s);
        if (E.position) b.appendChild(el("i", "", distance(ecart(E.position, x))));
        l.appendChild(b);
      });
      l.hidden = false;
    });
  }

  // ----- la fiche d'un lieu -----
  function fermerFiche() { E.choisi = E.trajet = null; vider($("fiche")).hidden = true; E.noeuds.forEach(function (n) { n.classList.remove("choisie"); }); if (carte) carte.trajet([]); }
  function choisir(l, voler) {
    fermerFiche(); E.choisi = l;
    var i = E.lieux.indexOf(l); if (i >= 0 && E.noeuds[i]) E.noeuds[i].classList.add("choisie");
    if (carte) carte.aller(l.lat, l.lon, Math.max(carte.vue().zoom, voler ? 15.6 : 14), !voler);
    dessinerFiche(l);
    if (l.id && !l.lue) demander("explorer_fiche", { id: l.id }).then(function (r) {
      l.lue = true;
      if (!r.ok) return;
      l.horaires = l.horaires || r.horaires; l.adresse = l.adresse || r.adresse; l.telephone = r.telephone;
      if (E.choisi === l && !E.trajet) dessinerFiche(l);
    });
  }
  function entete(f) { var x = bouton("fermer", "croix", "", function () { fermerFiche(); }); x.setAttribute("aria-label", "Fermer"); f.appendChild(x); }
  function dessinerFiche(l) {
    var f = vider($("fiche")), fam = FAMILLES.filter(function (x) { return x[0] === l.famille; })[0], h = window.IgorHoraires.etat(l.horaires, new Date());
    entete(f);
    if (fam) f.appendChild(el("span", "famille", fam[1]));
    f.appendChild(el("h1", "", l.nom));
    if (E.position) f.appendChild(el("span", "dit", "À " + distance(ecart(E.position, l))));
    if (h) f.appendChild(el("span", "dit " + (h.k === "sourd" ? "" : h.k), h.text));
    if (l.adresse) f.appendChild(el("span", "dit", l.adresse));
    if (l.telephone) f.appendChild(el("span", "dit", l.telephone));
    var b = el("div", "bts");
    b.appendChild(bouton("bt or", "aller", "Y aller", function () { tracer(l); }));
    b.appendChild(bouton("bt", "telephone", "Au téléphone", function () { envoyer(l, "voiture"); }));
    f.appendChild(b); f.hidden = false;
  }

  // ----- le trajet : le départ est le téléphone, choisi par le site -----
  function tracer(l) {
    var tour = ++E.tour, b = $("fiche").querySelector(".or");
    if (b) b.disabled = true;
    demander("explorer_trajet", { lat: l.lat, lon: l.lon, nom: l.nom }).then(function (r) {
      if (tour !== E.tour || E.choisi !== l) return;
      if (b) b.disabled = false;
      if (!r.ok) { erreur(r); return; }
      poserPosition(r.depart); E.trajet = r;
      E.mode = ORDRE.filter(function (m) { return r.modes.some(function (x) { return x.mode === m; }); })[0];
      // À pied jusqu'à une demi-heure ; au-delà, le plus rapide.
      var pied = r.modes.filter(function (x) { return x.mode === "pied"; })[0];
      if (!pied || pied.minutes > 30) E.mode = r.modes.slice().sort(function (a, c) { return a.minutes - c.minutes; })[0].mode;
      dessinerTrajet(l, true);
    });
  }
  function dessinerTrajet(l, tout) {
    var f = vider($("fiche")), m = E.trajet.modes.filter(function (x) { return x.mode === E.mode; })[0];
    var d = el("div", "bout"), s = el("span", "", "Votre position");
    d.appendChild(el("i", "rond ici")); s.appendChild(el("small", "", "Téléphone, " + age(E.trajet.depart.at))); d.appendChild(s); f.appendChild(d);
    var a = el("div", "bout"); a.appendChild(el("i", "rond")); a.appendChild(el("span", "", l.nom));
    var x = bouton("", "croix", "", function () { E.trajet = null; carte.trajet([]); dessinerFiche(l); }); x.setAttribute("aria-label", "Fermer"); a.appendChild(x); f.appendChild(a);
    var g = el("div", "modes");
    ORDRE.forEach(function (nom) {
      var o = E.trajet.modes.filter(function (y) { return y.mode === nom; })[0];
      if (!o) return;
      var b = bouton(nom === E.mode ? "on" : "", nom, duree(o.minutes), function () { E.mode = nom; dessinerTrajet(l, true); });
      b.setAttribute("aria-label", MODES[nom][0] + ", " + duree(o.minutes)); b.setAttribute("aria-pressed", nom === E.mode ? "true" : "false"); g.appendChild(b);
    });
    f.appendChild(g);
    var r = el("div", "resume"); r.appendChild(el("b", "", duree(m.minutes)));
    var suite = m.mode === "transports" ? [m.depart && m.arrivee ? m.depart + " – " + m.arrivee : "", m.changements ? m.changements + (m.changements > 1 ? " changements" : " changement") : "Direct"] : [distance(m.distance), m.retard ? duree(m.retard) + " de bouchons" : ""];
    r.appendChild(el("span", "dit", suite.filter(Boolean).join(" · "))); f.appendChild(r);
    if (m.mode === "transports") m.etapes.forEach(function (e) {
      var n = el("div", "etape"), t = el("span");
      n.appendChild(el("time", "", e.heure || ""));
      if (e.pied) { n.appendChild(icone("pied")); t.textContent = "À pied, " + duree(Math.max(1, Math.round(e.duree / 60))); }
      else {
        var p = el("b", "ligne", e.ligne || "–"); p.style.background = e.couleur || "#4a4a4a"; p.style.color = e.encre || "#ffffff"; n.appendChild(p);
        t.textContent = e.de; t.appendChild(el("small", "", [e.vers ? "Direction " + e.vers : "", e.a ? "Descente à " + e.a : ""].filter(Boolean).join(" · ")));
      }
      n.appendChild(t); f.appendChild(n);
    });
    var b2 = el("div", "bts"); b2.appendChild(bouton("bt or", "telephone", "Envoyer au téléphone", function () { envoyer(l, E.mode); })); f.appendChild(b2);
    f.hidden = false;
    if (tout) carte.trajet(m.mode === "transports" ? m.etapes.filter(function (e) { return e.trace.length > 1; }).map(function (e) { return { trace: e.trace, couleur: e.pied ? "#d8d2c6" : e.couleur || BLEU, pied: e.pied }; }) : [{ trace: m.trace, couleur: BLEU, pied: m.mode === "pied" }]);
  }
  function age(ms) { var min = Math.round((Date.now() - ms) / 60000); return !nombre(ms, 1, 1e14) || min < 2 ? "à l'instant" : min < 60 ? "il y a " + min + " min" : "il y a " + Math.floor(min / 60) + " h"; }
  function envoyer(l, mode) {
    demander("explorer_telephone", { lat: l.lat, lon: l.lon, nom: l.nom, mode: MODES[mode][1] }).then(function (r) { if (r.ok) dire("Envoyé au téléphone"); else erreur(r); });
  }

  // ----- votre position, l'échelle, le fond -----
  function poserPosition(p) { E.position = p; if (carte) carte.ici(p, el("div", "ici")); }
  // Rend la position, ou false si le téléphone ne l'a pas donnée.
  function situer(voler) {
    return demander("explorer_position").then(function (r) {
      if (!carte) return false;
      if (!r.ok) { erreur(r); return false; }
      if (!r.position || !nombre(r.position.lat, -90, 90) || !nombre(r.position.lon, -180, 180)) { dire(ERREURS.sans_position); return false; }
      poserPosition(r.position);
      if (voler) carte.aller(r.position.lat, r.position.lon, 15.6, false);
      return r.position;
    });
  }
  function marquerEchelle(rang) { [].forEach.call($("echelles").children, function (b, i) { b.className = i === rang ? "on" : ""; }); }
  function outil(id, picto, texte, nom, faire) { var b = bouton("", picto, "", faire); b.id = id; if (texte) b.appendChild(el("b", "", texte)); b.setAttribute("aria-label", nom); b.title = nom; $("outils").appendChild(b); return b; }

  function monter() {
    $("recherche").insertBefore(icone("loupe"), $("q")); $("recherche").addEventListener("submit", rechercher);
    $("q").addEventListener("input", function () { if (!$("q").value) fermerListe(); });
    dessinerFamilles();
    var n = outil("nord", "", "", "Nord", function () { if (carte) carte.nord(); }); n.appendChild(el("i")); n.appendChild(document.createTextNode("Nord"));
    outil("relief", "", "3D", "Relief", function () { if (carte) this.className = carte.relief() ? "on" : ""; });
    outil("viser", "viser", "", "Votre position", function () { if (carte) situer(true); });
    outil("fond", "couches", "", "Satellite", function () { if (carte) this.className = carte.satellite() ? "on" : ""; });
    ECHELLES.forEach(function (t, i) { $("echelles").appendChild(bouton(i === 2 ? "on" : "", "", t, function () { if (carte) carte.echelle(i); })); });
    document.addEventListener("keydown", function (ev) {
      if (ev.ctrlKey && ev.key === "k") { ev.preventDefault(); $("q").focus(); $("q").select(); }
      else if (ev.key === "Escape") { if (!$("liste").hidden) fermerListe(); else if (E.trajet && E.choisi) { E.trajet = null; carte.trajet([]); dessinerFiche(E.choisi); } else fermerFiche(); }
    });
    brancher();
  }
  monter();
})();
