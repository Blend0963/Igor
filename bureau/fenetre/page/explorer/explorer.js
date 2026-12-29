// La fenêtre « Explorer » d'Igor sur le PC (croquis 222, version B) : la recherche, les familles, la fiche d'un lieu, le
// trajet, l'envoi au téléphone. Page EMBARQUÉE : elle ne connaît que le pont de l'hôte (ses huit commandes) ; la carte
// (carte.js) ne joint que Mapbox. Tout texte reçu est posé par `textContent`. Votre position est celle du téléphone,
// demandée quand vous l'appelez, gardée dans cette page seulement, effacée quand l'écran se verrouille.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var F = window.IgorFamilles, icone = window.IgorPictos.icone;
  var ECHELLES = ["Quartier", "Ville", "Pays", "La Terre"];
  var MODES = { pied: ["À pied", "pedestrian"], transports: ["Transports", "transit"], velo: ["À vélo", "bicycle"], voiture: ["En voiture", "car"] };
  var ORDRE = ["pied", "transports", "velo", "voiture"], BLEU = "#25a9dc";
  var ERREURS = {
    hors_ligne: "Maison hors ligne", pas_le_droit: "Action non autorisée", refuse: "Ordinateur non appairé", trop_de_demandes: "Igor est occupé", occupe: "Igor est occupé",
    service_absent: "Service d'Igor arrêté", sans_carte: "Clé de la carte absente", sans_position: "Position du téléphone inconnue", aucun_telephone: "Aucun téléphone appairé", verrouille: "Écran verrouillé"
  };
  var E = { famille: null, lieux: [], choisi: null, trajet: null, mode: null, position: null, tour: 0, reperes: [], autour: null };
  var pont = null, carte = null, minuterieMot = 0, minuterieReperes = 0, minuterieAutour = 0, bougee = false;

  // ----- la fabrique -----
  function el(quoi, classe, texte) { var n = document.createElement(quoi); if (classe) n.className = classe; if (texte !== undefined) n.textContent = texte; return n; }
  function bouton(classe, picto, texte, faire) { var b = el("button", classe); b.type = "button"; if (picto) b.appendChild(icone(picto)); if (texte) b.appendChild(document.createTextNode(texte)); b.addEventListener("click", faire); return b; }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function dire(texte) { clearTimeout(minuterieMot); $("mot").textContent = texte; $("mot").hidden = false; minuterieMot = setTimeout(function () { $("mot").hidden = true; }, 4000); }
  function erreur(r) { dire(ERREURS[r.erreur] || "Échec de l'action"); }
  function nombre(v, mini, maxi) { return typeof v === "number" && isFinite(v) && v >= mini && v <= maxi; }
  function distance(m) { return m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace(".", ",") + " km"; }
  function duree(min) { return min < 60 ? min + " min" : Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0"); }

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
          token: r.token, pret: function () { document.body.dataset.carte = "prete"; },
          bouge: function (v) { marquerEchelle(v.rang); suivreFamille(v); }, toucher: function (l) { choisir(l); }, tourne: function (cap) { $("nord").firstChild.style.transform = "rotate(" + (-cap) + "deg)"; },
          refuse: function () { exception("carte_refusee"); }, perdue: function () { exception("carte_perdue"); }
        });
        lireReperes(true);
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
  // La maison, la voiture arrêtée, le travail, les lieux gardés : relus chaque minute (la voiture bouge). À l'ouverture, la
  // carte va chez vous, sauf si vous êtes déjà parti ailleurs.
  function lireReperes(ouverture) {
    clearTimeout(minuterieReperes); minuterieReperes = setTimeout(lireReperes, 60000);
    if (document.hidden) return;
    var c = carte;
    demander("explorer_reperes").then(function (r) {
      if (!carte || carte !== c || !r.ok) return;
      E.reperes = window.IgorCarte.reperesDe(r); carte.reperes(E.reperes);
      if (ouverture === true && r.maison && !bougee && !E.choisi && !E.famille) carte.aller(r.maison.lat, r.maison.lon, 15.6, false);
    });
  }
  function fermerCarte() { if (carte) { var c = carte; carte = null; try { c.fermer(); } catch (e) { /* déjà partie */ } } }
  function toutVider() {
    E.tour++; E.famille = E.choisi = E.trajet = E.mode = E.position = null; E.lieux = []; E.reperes = []; E.autour = null; bougee = false; clearTimeout(minuterieReperes); clearTimeout(minuterieAutour);
    fermerCarte(); $("q").value = ""; vider($("liste")).hidden = true; vider($("fiche")).hidden = true; $("mot").hidden = true; $("fond").className = $("relief").className = ""; dessinerFamilles();
  }

  // ----- la recherche et les familles -----
  function dessinerFamilles() {
    var f = vider($("familles"));
    F.FAMILLES.forEach(function (x) {
      var b = bouton(E.famille === x.cle ? "on" : "", x.cle, x.nom, function () { choisirFamille(E.famille === x.cle ? null : x.cle); });
      b.style.setProperty("--k", x.rvb); b.setAttribute("aria-pressed", E.famille === x.cle ? "true" : "false"); f.appendChild(b);
    });
  }
  function choisirFamille(nom) {
    var tour = ++E.tour;
    E.famille = nom; E.autour = null; E.lieux = []; dessinerFamilles(); fermerListe(); fermerFiche();
    if (!carte) return;
    carte.famille(nom, []);
    if (!nom) return;
    // Vue de trop haut, « autour » ne veut rien dire : on va d'abord là où vous êtes.
    var avant = carte.vue().rang > 1 ? situer(true) : Promise.resolve(null);
    avant.then(function (p) {
      if (tour !== E.tour || !carte || p === false) return;
      lireAutour(p ? { lat: p.lat, lon: p.lon, rayon: 1500 } : carte.vue(), true);
    });
  }
  // Les lieux d'Igor de la famille choisie, autour de ce qu'on regarde : ils s'ajoutent à ceux de la carte.
  function lireAutour(v, dire_) {
    var nom = E.famille, c = carte; E.autour = v;
    demander("explorer_autour", { famille: nom, lat: v.lat, lon: v.lon, rayon: v.rayon }).then(function (r) {
      if (nom !== E.famille || !carte || carte !== c || E.autour !== v) return;
      if (!r.ok) { if (dire_) erreur(r); return; }
      if (dire_ && !r.lieux.length) dire("Aucun lieu ici");
      E.lieux = r.lieux.map(function (l) { return Object.assign(l, { famille: nom, cle: "geo:" + (l.id || l.lat + "," + l.lon) }); });
      carte.famille(nom, E.lieux);
    });
  }
  function suivreFamille(v) {
    clearTimeout(minuterieAutour);
    if (!E.famille || !E.autour || v.rang > 1 || F.metres(E.autour, v) < Math.max(300, E.autour.rayon / 2) && v.rayon < E.autour.rayon * 1.8) return;
    minuterieAutour = setTimeout(function () { if (carte && E.famille) lireAutour(carte.vue(), false); }, 900);
  }
  function fermerListe() { vider($("liste")).hidden = true; }
  function rechercher(ev) {
    ev.preventDefault();
    var q = $("q").value.trim(), tour = ++E.tour; bougee = true;
    if (q.length < 2 || !carte) return;
    var v = E.position && carte.vue().rang > 1 ? E.position : carte.vue();
    demander("explorer_chercher", { q: q, lat: v.lat, lon: v.lon }).then(function (r) {
      if (tour !== E.tour) return;
      if (!r.ok) { erreur(r); return; }
      if (!r.lieux.length) { fermerListe(); dire("Aucun résultat"); return; }
      lister(r.lieux.slice(0, 12).map(function (x) { var f = F.familleDe(x.sorte); return Object.assign(x, { famille: f && f.cle, trouve: true, cle: "geo:" + (x.id || x.lat + "," + x.lon) }); }));
    });
  }
  function lister(lieux) {
    var l = vider($("liste"));
    lieux.forEach(function (x) {
      var f = x.famille && F.trouver(x.famille);
      var b = bouton("li", x.picto || x.famille || "voir", "", function () { E.famille = null; dessinerFamilles(); fermerListe(); if (carte) carte.famille(null, []); choisir(x, true); }), s = el("span");
      b.style.setProperty("--k", x.repere ? "255, 190, 110" : f ? f.rvb : "181, 175, 165");
      s.appendChild(el("b", "", x.nom)); if (x.adresse) s.appendChild(el("small", "", x.adresse));
      b.appendChild(s);
      if (E.position) b.appendChild(el("i", "", distance(F.metres(E.position, x))));
      l.appendChild(b);
    });
    l.hidden = !lieux.length;
  }
  // Le champ vide propose vos lieux : la maison, la voiture, le travail, les lieux gardés.
  function proposer() { if (!$("q").value && carte) lister(E.reperes.slice(0, 12)); }

  // ----- la fiche d'un lieu -----
  function fermerFiche() { E.choisi = E.trajet = null; vider($("fiche")).hidden = true; if (carte) { carte.choisir(null); carte.trajet([]); } }
  function choisir(l, voler) {
    fermerFiche(); fermerListe(); E.choisi = l; bougee = true;
    if (carte) carte.choisir(l);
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
    var f = vider($("fiche")), fam = l.famille && F.trouver(l.famille), genre = F.nomDeSorte(l.sorte) || fam && fam.nom, h = window.IgorHoraires.etat(l.horaires, new Date());
    entete(f);
    if (genre) f.appendChild(el("span", "famille", genre));
    f.appendChild(el("h1", "", l.nom));
    if (E.position) f.appendChild(el("span", "dit", "À " + distance(F.metres(E.position, l))));
    if (h) f.appendChild(el("span", "dit " + (h.k === "sourd" ? "" : h.k), h.text));
    if (nombre(l.depuis, 1, 1e14)) f.appendChild(el("span", "dit", garee(l.depuis)));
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
  function garee(ms) { var d = new Date(ms); return "Garée le " + d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric" }) + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h "); }
  function age(ms) { var min = Math.round((Date.now() - ms) / 60000); return !nombre(ms, 1, 1e14) || min < 2 ? "à l'instant" : min < 60 ? "il y a " + min + " min" : "il y a " + Math.floor(min / 60) + " h"; }
  function envoyer(l, mode) {
    demander("explorer_telephone", { lat: l.lat, lon: l.lon, nom: l.nom, mode: MODES[mode][1] }).then(function (r) { if (r.ok) dire("Envoyé au téléphone"); else erreur(r); });
  }

  // ----- votre position, l'échelle, le fond -----
  function poserPosition(p) { E.position = p; if (carte) carte.ici(p); }
  // Rend la position, ou false si le téléphone ne l'a pas donnée.
  function situer(voler) {
    bougee = true;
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
    $("q").addEventListener("input", function () { if (!$("q").value) proposer(); else fermerListe(); });
    $("q").addEventListener("focus", proposer);
    $("carte").addEventListener("pointerdown", function () { bougee = true; fermerListe(); }); $("carte").addEventListener("wheel", function () { bougee = true; }, { passive: true });
    dessinerFamilles();
    var n = outil("nord", "", "", "Nord", function () { if (carte) carte.nord(); }); n.appendChild(el("i")); n.appendChild(document.createTextNode("Nord"));
    outil("relief", "", "3D", "Relief", function () { if (carte) this.className = carte.relief() ? "on" : ""; });
    outil("viser", "viser", "", "Votre position", function () { if (carte) situer(true); });
    outil("fond", "couches", "", "Satellite", function () { if (carte) this.className = carte.satellite() ? "on" : ""; });
    ECHELLES.forEach(function (t, i) { $("echelles").appendChild(bouton(i === 2 ? "on" : "", "", t, function () { bougee = true; if (carte) carte.echelle(i); })); });
    document.addEventListener("keydown", function (ev) {
      if (ev.ctrlKey && ev.key === "k") { ev.preventDefault(); $("q").focus(); $("q").select(); }
      else if (ev.key === "Escape") { if (!$("liste").hidden) fermerListe(); else if (E.trajet && E.choisi) { E.trajet = null; carte.trajet([]); dessinerFiche(E.choisi); } else fermerFiche(); }
    });
    brancher();
  }
  monter();
})();
