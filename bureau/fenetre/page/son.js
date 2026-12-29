// L'onglet « Son » (croquis 229) : ce qui joue, la bibliothèque de Music Assistant, trois volumes (musique, télé, Igor),
// les enceintes et le Bluetooth. Tout geste passe par `A.agir`, comme le reste de la page ; aucun volume général.
window.IgorSon = function (A) {
  "use strict";
  var D = A.D, el = D.el, icone = D.icone, E = A.E, boite = A.$("salon"), RELIRE_MS = 4000;
  var M = null, son = null, lecteur = null, a = 0, vivant = false, minuterie = 0, tic = 0, erreur = "", genre = "playlist", listes = {}, trouve = null, cherche = "", frappe = 0, passe = 0;
  var GENRES = [["playlist", "Playlists"], ["album", "Albums"], ["radio", "Radios"]];
  var ETATS = { lecture: "En lecture", pause: "En pause", arret: "Arrêtée", indisponible: "Hors ligne" };

  function ici() { return E.onglet === "son" && !!E.vue && E.fraiche && !E.exception && document.visibilityState !== "hidden"; }
  function mmss(s) { s = Math.max(0, Math.floor(s)); return (s >= 3600 ? Math.floor(s / 3600) + ":" + ("0" + Math.floor(s / 60) % 60).slice(-2) : Math.floor(s / 60)) + ":" + ("0" + s % 60).slice(-2); }
  function etat() { return M && M.etat; }
  function position() { var e = etat(); return !e || e.position === null ? 0 : Math.min(e.duree || Infinity, e.position + (e.etat === "lecture" ? (Date.now() - a) / 1000 : 0)); }

  // Une lecture partie avant un geste, ou avant une autre lecture, est périmée : elle n'écrase rien.
  function lire() {
    clearTimeout(minuterie);
    var d = { commande: "maison_musique" }, moi = ++passe;
    if (lecteur) d.lecteur = lecteur;
    return Promise.all([A.images.file(d), A.images.file({ commande: "maison_son" })]).then(function (r) {
      if (!vivant || moi !== passe) return;
      if (r[0].ok) { M = D.musique(r[0].musique); a = Date.now(); erreur = M.etat ? "" : "Aucune enceinte"; }
      else erreur = r[0].erreur === "non_regle" ? "Music Assistant absent" : r[0].erreur === "pas_le_droit" ? "Musique non autorisée sur cet ordinateur" : "Music Assistant hors ligne";
      if (!r[0].ok) { M = null; if (lecteur) lecteur = null; }
      son = r[1].ok ? D.son(r[1].son) : null;
      if (M && M.etat) lister();
      prevoir(RELIRE_MS);
      A.rendre();
    });
  }
  function prevoir(ms) { clearTimeout(minuterie); minuterie = setTimeout(function () { if (vivant) lire(); }, ms); }
  function lister() {
    var g = genre;
    if (listes[g]) return;
    listes[g] = { attend: true, elements: [] };
    A.images.file({ commande: "maison_musique_liste", type: g }).then(function (r) { if (!vivant) { delete listes[g]; return; } listes[g] = { panne: !r.ok, elements: r.ok ? D.elements(r.elements) : [] }; A.rendre(); if (!r.ok) setTimeout(function () { delete listes[g]; }, 15000); });
  }
  function chercher(q) {
    q = q.trim().slice(0, 100);
    if (q === cherche) return;
    cherche = q; trouve = null; A.rendre();
    if (!q) return;
    A.images.file({ commande: "maison_musique_liste", q: q }).then(function (r) {
      if (!vivant || cherche !== q) return;
      var t = r.ok && r.trouve || {};
      trouve = { panne: !r.ok, elements: ["titres", "albums", "playlists", "radios"].reduce(function (l, k) { return l.concat(D.elements(t[k])); }, []) };
      A.rendre();
    });
  }

  function jouer(geste, plus) {
    var e = etat();
    if (!e) return Promise.resolve({ ok: false });
    var d = { commande: "maison_musique_agir", geste: geste, lecteur: e.lecteur };
    Object.keys(plus || {}).forEach(function (k) { d[k] = plus[k]; });
    passe++; prevoir(RELIRE_MS);
    return A.agir(d).then(function (r) { passe++; if (vivant) prevoir(700); return r; });
  }
  // L'état demandé se voit tout de suite ; la relecture suivante tranche.
  function basculer() { var e = etat(), va = e.etat === "lecture" ? "pause" : "lecture"; e.position = position(); a = Date.now(); e.etat = va; A.rendre(); jouer(va).then(function (r) { if (!r.ok) lire(); }); }
  function changerSon(d) { d.commande = "maison_son_agir"; passe++; prevoir(RELIRE_MS); return A.agir(d).then(function (r) { passe++; if (r.ok) son = D.son(r.son); if (vivant) { prevoir(r.ok ? RELIRE_MS : 700); A.rendre(); } return r; }); }

  function rond(picto, nom, classe, faire, libre) { var b = A.bouton("", picto, "rond" + (classe || ""), faire); b.setAttribute("aria-label", nom); b.dataset.cle = nom === "Lire" ? "Pause" : nom; b.disabled = !libre; return b; }
  function carteLecture(deux) {
    var c = el("section", "carte grand"), e = etat(); c.dataset.cle = "lecture";
    if (!e) { c.appendChild(el("div", "voile", null, icone("son"), el("p", "", erreur || "Connexion…"))); deux.appendChild(c); return; }
    var libre = A.peutAgir() && e.etat !== "indisponible", p = el("div", "poc", null, icone("son"));
    if (e.pochette) p.appendChild(A.images.toile({ commande: "maison_musique_image", lecteur: e.lecteur, v: e.pochette }, 560, 560));
    var inf = el("div", "inf", null, el("span", "dim", e.nom), el("b", "ti", e.titre || ETATS[e.etat]), el("span", "dim", [e.artiste, e.album].filter(Boolean).join(" · ")));
    if (e.duree) {
      var g = A.glissiere(position(), 0, e.duree, "niveau fin", mmss, function (v) { e.position = v; a = Date.now(); jouer("position", { valeur: v }); });
      g[0].dataset.entier = ""; g[0].setAttribute("aria-label", "Position");
      inf.appendChild(el("div", "tps", null, g[0], el("div", "rgl dim", null, g[1], el("span", "", mmss(e.duree)))));
    }
    var joue = e.etat === "lecture";
    inf.appendChild(el("div", "cmd", null, rond("precedent", "Précédent", "", function () { jouer("precedent"); }, libre), rond(joue ? "pause" : "jouer", joue ? "Pause" : "Lire", " or gros", basculer, libre),
      rond("suivant", "Suivant", "", function () { jouer("suivant"); }, libre), rond("coeur", "Ajouter aux favoris", "", function () { jouer("favori").then(function (r) { if (r.ok) A.dire("Ajouté aux favoris"); }); }, libre && !!e.titre)));
    c.appendChild(el("div", "joue", null, p, inf));

    var champ = el("input"), s = el("div", "seg"); champ.type = "search"; champ.placeholder = "Rechercher de la musique"; champ.setAttribute("aria-label", "Rechercher de la musique"); champ.setAttribute("maxlength", "100"); champ.setAttribute("autocomplete", "off"); champ.spellcheck = false;
    champ.addEventListener("input", function () { var v = this.value; clearTimeout(frappe); frappe = setTimeout(function () { chercher(v); }, 450); });
    champ.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { clearTimeout(frappe); chercher(this.value); } });
    GENRES.forEach(function (x) { var b = el("button", !cherche && x[0] === genre ? "on" : "", x[1]); b.type = "button"; b.dataset.cle = x[0]; b.onclick = function () { genre = x[0]; cherche = ""; trouve = null; var i = boite.querySelector(".cher input"); if (i) i.value = ""; lister(); A.rendre(); }; s.appendChild(b); });
    c.appendChild(el("div", "rang", null, el("div", "cher", null, icone("loupe"), champ), s));
    var l = cherche ? trouve : listes[genre], corps = el("div", "defile"); corps.dataset.cle = cherche ? "q" + cherche : genre;
    if (l && l.elements.length) {
      var grille = el("div", "albs");
      l.elements.forEach(function (x) {
        var im = el("div", "", null, icone("son")), b = el("button", "alb", null, im, el("b", "", x.nom), el("span", "", x.artiste)); b.type = "button"; b.dataset.cle = x.uri; b.disabled = !libre;
        if (x.image) im.appendChild(A.images.toile({ commande: "maison_musique_image", image: x.image }, 320, 320));
        b.onclick = function () { jouer("jouer", { uri: x.uri, type: x.type }).then(function (r) { if (r.ok) A.dire("Lecture : " + x.nom); }); };
        grille.appendChild(b);
      });
      corps.appendChild(grille);
    } else corps.appendChild(el("p", "rien", !l || l.attend ? "Chargement…" : l.panne ? "Music Assistant hors ligne" : "Aucun résultat"));
    c.appendChild(corps); deux.appendChild(c);
  }
  function volume(vols, nom, v, faire) {
    if (v === null || v === undefined) return;
    var g = A.glissiere(v, 0, 100, "niveau", A.pourcent, faire); g[0].dataset.entier = ""; g[0].setAttribute("aria-label", nom);
    var n = el("div", "vol", null, el("div", "rgl", null, el("b", "", nom), g[1]), g[0]); n.dataset.cle = nom; vols.appendChild(n);
  }
  function carteVolumes(col) {
    var c = el("section", "carte"), vols = el("div", "vols"), e = etat(), couper = null; c.dataset.cle = "volumes";
    if (son && A.peutAgir()) { couper = el("button", "lien", son.muet ? "Rétablir le son" : "Couper le son"); couper.type = "button"; couper.onclick = function () { changerSon({ geste: "muet", muet: !son.muet }); }; }
    c.appendChild(el("div", "ct", null, el("b", "", "Volumes"), couper));
    if (e) volume(vols, "Musique", e.volume, function (v) { e.volume = v; jouer("volume", { valeur: v }); });
    if (son) { volume(vols, "Télé", son.tele, function (v) { changerSon({ geste: "volume", cible: "tele", valeur: v }); }); volume(vols, "Igor", son.igor, function (v) { changerSon({ geste: "volume", cible: "igor", valeur: v }); }); }
    c.appendChild(vols.firstChild ? vols : el("p", "rien", M || son || erreur ? "Aucun volume" : "Connexion…")); col.appendChild(c);
  }
  function carteEnceintes(col) {
    var c = el("section", "carte reste"), corps = el("div", "defile"), e = etat(); c.dataset.cle = "enceintes";
    c.appendChild(el("div", "ct", null, el("b", "", "Enceintes"))); c.appendChild(corps);
    if (!M || !M.lecteurs.length) corps.appendChild(el("p", "rien", "Aucune enceinte"));
    else M.lecteurs.forEach(function (x) {
      var moi = !!e && x.lecteur === e.lecteur, avec = !!e && !moi && e.groupe.indexOf(x.lecteur) >= 0, i = null;
      var nom = el("button", "", null, el("b", "", x.nom), el("span", "", avec ? "Groupée avec " + e.nom : ETATS[x.etat])); nom.type = "button"; nom.setAttribute("aria-pressed", String(moi));
      nom.onclick = function () { if (!moi) { lecteur = x.lecteur; lire(); } };
      if (!moi && e && x.etat !== "indisponible") {
        i = el("button", "inter" + (avec ? " on" : ""), null, el("i")); i.type = "button"; i.disabled = !A.peutAgir(); i.setAttribute("role", "switch"); i.setAttribute("aria-checked", String(avec)); i.setAttribute("aria-label", "Grouper " + x.nom);
        i.onclick = function () { jouer(avec ? "quitter" : "joindre", { avec: x.lecteur }); };
      }
      var n = el("div", "li" + (moi ? " choisi" : ""), null, icone("son"), nom, i); n.dataset.cle = x.lecteur; corps.appendChild(n);
    });
    if (son) {
      var b = son.bluetooth;
      corps.appendChild(el("div", "sous", "Bluetooth"));
      if (!b.actif) corps.appendChild(ligneBt("bt", "Bluetooth", "Désactivé", "Activer", { geste: "bluetooth", action: "allumer" }));
      else if (!b.appareils.length) corps.appendChild(ligneBt("bt", "Bluetooth", "Aucun appareil", "Désactiver", { geste: "bluetooth", action: "eteindre" }));
      else b.appareils.forEach(function (x) { corps.appendChild(ligneBt(x.mac, x.nom, x.connecte ? "Connecté" + (x.batterie !== null ? " · " + Math.round(x.batterie) + " %" : "") : "Déconnecté", x.connecte ? "Déconnecter" : "Connecter", { geste: "bluetooth", action: x.connecte ? "deconnecter" : "connecter", appareil: x.mac })); });
    }
    col.appendChild(c);
  }
  var btEnRoute = "";
  function ligneBt(cle, nom, dit, action, d) {
    var part = btEnRoute === cle, b = A.bouton(part ? "En cours…" : action, "", "pt", function () { if (btEnRoute) return; btEnRoute = cle; A.rendre(); changerSon(d).then(function () { btEnRoute = ""; A.rendre(); }); });
    b.disabled = !A.peutAgir() || !!btEnRoute;
    var n = el("div", "li", null, icone("bluetooth"), el("div", "", null, el("b", "", nom), el("span", "", dit)), b); n.dataset.cle = cle; return n;
  }
  function remplir(b) { var col = el("aside", "col"); carteLecture(b); carteVolumes(col); carteEnceintes(col); b.appendChild(col); }

  // Entre deux lectures, la barre avance seule : seuls sa largeur et son temps changent.
  function avancer() {
    var e = etat(), c = boite.querySelector(".tps .cur"), t = boite.querySelector(".tps em");
    if (!vivant || E.glisse || !e || !e.duree || e.etat !== "lecture" || !c) return;
    c.style.setProperty("--p", (position() / e.duree * 100).toFixed(1) + "%"); t.textContent = mmss(position());
    if (position() >= e.duree) prevoir(600);
  }
  function arreter() { vivant = false; passe++; A.images.lacher(); clearTimeout(minuterie); clearInterval(tic); clearTimeout(frappe); }
  function rendre() {
    var on = ici();
    if (on && !vivant) { vivant = true; tic = setInterval(avancer, 1000); lire(); }
    if (!on && vivant) arreter();
    if (E.onglet !== "son" || !E.vue || E.glisse) return;
    window.IgorFondre.enfants(boite, remplir);
    A.images.peindre(boite);
  }
  return { rendre: rendre, vider: function () { arreter(); M = son = lecteur = trouve = null; listes = {}; cherche = ""; } };
};
