// La colonne « lecture » de la page Musique (croquis 239) : ce qui joue, ses commandes, et dessous une vue au choix : les paroles,
// la suite (réordonnable quand le lecteur le permet), les enceintes (déplacer, volume, écouter ensemble), l'arrêt programmé.
//   M : l'état et les gestes de la page (musique.js). `montrer()` après chaque lecture ; `avancer()` quatre fois par seconde.
window.IgorLecture = function (I, P, M) {
  "use strict";
  var el = I.el, VUES = [["paroles", "Paroles", "paroles"], ["suite", "À suivre", "suite"], ["enceintes", "Enceintes", "enceinte"], ["arret", "Arrêt programmé", "lune"]];
  var vue = "paroles", titre = null, glisse = false, prise = null, ligneIci = -1, lignes = [], vues = {}, dessinee = "";
  var poc = el("div", "mu-poc"), nom = el("h1"), artiste = el("div", "mu-artiste"), coeur = nu("coeur", "Ajouter aux favoris", function () { M.aimer(); }), menu = M.menu(enCours);
  coeur.classList.add("mu-coeur"); menu.hidden = true;
  var barre = I.champ("range", "mu-barre"), ecoule = el("span"), duree = el("span"), corps = el("div", "mu-corps"), halo = el("div", "mu-halo", null, [el("i"), el("i")]);
  var alea = nu("aleatoire", "Lecture aléatoire", function () { M.etat.aleatoire = !M.etat.aleatoire; commandes(); M.agir("aleatoire", { valeur: M.etat.aleatoire }).then(M.relireFile); });
  var rep = nu("repeter", "Répéter", function () { M.etat.repetition = { off: "all", all: "one", one: "off" }[M.etat.repetition] || "all"; commandes(); M.agir("repetition", { valeur: M.etat.repetition }); });
  var prec = rond("precedent", "Titre précédent", function () { M.agir("precedent"); }), suiv = rond("suivant", "Titre suivant", function () { M.agir("suivant"); }), lire = rond("lire", "Lire", function () { M.basculer(); });
  lire.classList.add("mu-lire");
  barre.min = 0; barre.step = 1; barre.setAttribute("aria-label", "Position");
  barre.addEventListener("input", function () { glisse = true; poser(+barre.value); });
  barre.addEventListener("change", function () { glisse = false; M.aller(+barre.value); });
  var choix = el("div", "mu-vues", null, VUES.map(function (v) { var b = vues[v[0]] = nu(v[2], v[1], function () { vue = v[0]; dessinee = ""; montrer(); if (vue === "suite") M.relireFile(); }); return b; }));
  var racine = el("aside", "mu-dro", null, [halo, poc, el("div", "mu-qui", null, [el("div", "g", null, [nom, artiste]), menu, coeur]), el("div", "mu-av", null, [barre, el("div", "mu-temps", null, [ecoule, duree])]),
    el("div", "mu-cmd", null, [alea, prec, lire, suiv, rep]), corps, choix]);

  function nu(icone, dit, action) { var b = I.bouton("", "", action, icone); b.className = "mu-nu"; b.title = dit; b.setAttribute("aria-label", dit); return b; }
  function rond(icone, dit, action) { var b = I.bouton("", "", action, icone); b.classList.add("mu-rond"); b.title = dit; b.setAttribute("aria-label", dit); return b; }
  function mmss(s) { s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ":" + I.deux(m) : m) + ":" + I.deux(s % 60); }
  function poser(s) { var e = M.courant(), d = e && e.duree || 0; barre.style.setProperty("--p", (d ? Math.min(100, s / d * 100) : 0).toFixed(2) + "%"); ecoule.textContent = d ? mmss(s) : ""; }
  function icone(b, nomIcone, dit) { if (b.dataset.i === nomIcone) return; b.dataset.i = nomIcone; b.replaceChild(I.ic(nomIcone), b.firstChild); b.title = dit; b.setAttribute("aria-label", dit); }

  // Le morceau qui joue, si la file le connaît et si c'est un titre : son menu parle de lui.
  function enCours() { var e = M.courant(), c = e && e.titre && M.file && M.file.courant; return c && c.type === "track" && c.uri ? c : null; }
  function commandes() {
    var c = enCours(); menu.hidden = !c; if (c) menu.setAttribute("aria-label", "Autres actions : " + c.nom);
    var e = M.courant(), libre = !!(e && e.lecteur && e.titre && e.etat !== "indisponible");
    [alea, rep, prec, suiv, lire, coeur].forEach(function (b) { b.disabled = !libre; });
    // Un favori ne se retire pas d'ici : Home Assistant ne sait qu'ajouter.
    var aime = libre && M.aime(); coeur.classList.toggle("on", aime); if (aime) coeur.disabled = true; coeur.title = aime ? "Dans les favoris" : "Ajouter aux favoris"; coeur.setAttribute("aria-label", coeur.title);
    alea.classList.toggle("on", M.etat.aleatoire); alea.setAttribute("aria-pressed", String(M.etat.aleatoire));
    rep.classList.toggle("on", M.etat.repetition !== "off"); rep.dataset.un = M.etat.repetition === "one" ? "1" : ""; rep.setAttribute("aria-pressed", String(M.etat.repetition !== "off"));
    icone(lire, e && e.etat === "lecture" ? "pause" : "lire", e && e.etat === "lecture" ? "Mettre en pause" : "Lire");
    barre.disabled = !libre || !e.duree;
  }
  function montrer() {
    var e = M.courant(), cle = e ? [e.lecteur, e.titre, e.pochette].join("|") : "";
    if (cle !== titre) {
      titre = cle; ligneIci = -1; dessinee = "";
      nom.textContent = e && e.titre || "Aucune musique"; nom.title = nom.textContent; artiste.textContent = e ? e.artiste || e.nom : "";
      I.vider(poc).appendChild(I.ic("disque"));
      if (e && e.lecteur && e.pochette) {
        var c = poc.appendChild(P.toile({ lecteur: e.lecteur, v: e.pochette }, 600, 472));
        c.addEventListener("peinte", function () { M.teinter(P.couleur(c)); });
        P.peindre(poc);
      } else M.teinter(null);
    }
    duree.textContent = e && e.duree ? mmss(e.duree) : "";
    barre.max = e && e.duree || 1;
    if (M.vue.ancien && vue !== "enceintes") vue = "enceintes";
    VUES.forEach(function (v) { vues[v[0]].classList.toggle("on", vue === v[0]); vues[v[0]].setAttribute("aria-pressed", String(vue === v[0])); vues[v[0]].hidden = M.vue.ancien && v[0] !== "enceintes"; });
    commandes(); avancer();
    if (!prise) dessinerVue();
  }
  // La vue du bas n'est refaite que si ce qu'elle montre a changé : ni saut, ni perte de place, ni bouton remplacé sous le doigt.
  function dessinerVue() {
    var quoi = { paroles: M.paroles, suite: [M.file, M.etat.aleatoire], enceintes: M.vue.enceintes.map(function (x) { return [x.genre, x.lecteur, x.nom, x.etat, x.present, x.volume, x.groupe]; }).concat([M.vue.joue, M.vue.suite, M.cible]), arret: [M.vue.arret, M.vue.joue] }[vue];
    var cle = vue + JSON.stringify(quoi === undefined ? "attend" : quoi);
    if (cle === dessinee || corps.querySelector("input:active")) return;
    dessinee = cle; lignes = []; ligneIci = -1;
    I.vider(corps); corps.className = "mu-corps " + vue;
    ({ paroles: paroles, suite: suite, enceintes: enceintes, arret: arret })[vue]();
  }

  // ----- les paroles -----
  function paroles() {
    var p = M.paroles, e = M.courant();
    if (!p) { corps.appendChild(I.rien(!e || !e.titre ? "" : p === null ? "Paroles indisponibles" : "Chargement")); return; }
    var f = el("div", "mu-f" + (p.synchro ? "" : " libre"));
    lignes = p.lignes.map(function (l) {
      var b = el(p.synchro ? "button" : "p", "", l.texte || "♪");
      if (p.synchro) { b.type = "button"; b.addEventListener("click", function () { M.aller(l.ms / 1000); }); }
      f.appendChild(b); return b;
    });
    if (!p.synchro) { f.classList.add("defile"); lignes = []; }
    corps.appendChild(f); avancer();
  }
  function avancer() {
    if (!glisse) { barre.value = M.position(); poser(M.position()); }
    if (vue !== "paroles" || !lignes.length || !M.paroles) return;
    var ms = M.position() * 1000 + 150, i = -1;
    M.paroles.lignes.forEach(function (l, k) { if (l.ms <= ms) i = k; });
    if (i === ligneIci && lignes[0].parentNode.style.transform) return;
    if (lignes[ligneIci]) lignes[ligneIci].classList.remove("chantee");
    ligneIci = i;
    if (lignes[i]) lignes[i].classList.add("chantee");
    var b = lignes[Math.max(0, i)];
    b.parentNode.style.transform = "translateY(" + Math.round(corps.clientHeight * .3 - b.offsetTop) + "px)";
  }

  // ----- la suite -----
  function suite() {
    var f = M.file, e = M.courant(), liste = el("div", "defile mu-file");
    if (!f || !f.elements.length) { corps.appendChild(I.rien(f === undefined && e && e.titre ? "Chargement" : "Aucun titre à suivre")); return; }
    f.elements.forEach(function (x, i) {
      var l = el("div", "mu-lig", null, [vignette(x), el("div", "g", null, [el("b", null, x.nom), el("span", null, x.artiste)])]);
      if (f.modifiable) {
        var retirer = nu("fermer", "Retirer", function () { M.ranger(i, null); }), poignee = nu("poignee", "Déplacer", null);
        retirer.setAttribute("aria-label", "Retirer " + x.nom); poignee.setAttribute("aria-label", "Déplacer " + x.nom);
        poignee.classList.add("mu-poignee");
        poignee.addEventListener("pointerdown", function (ev) { prendre(ev, l, i, liste, poignee); });
        poignee.addEventListener("keydown", function (ev) { var v = ev.key === "ArrowUp" ? i - 1 : ev.key === "ArrowDown" ? i + 1 : -1; if (v >= 0 && v < f.elements.length) { ev.preventDefault(); M.ranger(i, v); } });
        l.appendChild(retirer); l.appendChild(poignee);
      } else l.appendChild(el("span", "chif dim", x.duree ? mmss(x.duree) : ""));
      liste.appendChild(l);
    });
    if (!f.modifiable) corps.appendChild(el("div", "mu-note", M.etat.aleatoire ? "Ordre fixe en lecture aléatoire" : "Ordre fixe sur cette enceinte"));
    corps.appendChild(liste); P.peindre(liste);
  }
  function vignette(x) { var v = el("span", "mu-vig", null, [I.ic("musique")]); if (x.image) v.appendChild(P.toile({ image: x.image }, 96, 96)); return v; }
  // La ligne suit le pointeur, les autres lui font place ; le rang n'est envoyé qu'au lâcher.
  function prendre(ev, l, i, liste, poignee) {
    if (ev.button) return;
    ev.preventDefault();
    var h = l.offsetHeight, y0 = ev.clientY, d0 = liste.scrollTop, n = liste.children.length, place = i;
    prise = l; l.classList.add("prise"); poignee.setPointerCapture(ev.pointerId);
    function bouge(e) {
      var r = liste.getBoundingClientRect();
      if (e.clientY < r.top + 30) liste.scrollTop -= 8; else if (e.clientY > r.bottom - 30) liste.scrollTop += 8;
      var dy = e.clientY - y0 + liste.scrollTop - d0;
      place = Math.max(0, Math.min(n - 1, i + Math.round(dy / h)));
      l.style.transform = "translateY(" + dy + "px)";
      [].forEach.call(liste.children, function (x, k) { if (x !== l) x.style.transform = k > i && k <= place ? "translateY(" + -h + "px)" : k < i && k >= place ? "translateY(" + h + "px)" : ""; });
    }
    function fini(e) {
      poignee.removeEventListener("pointermove", bouge); poignee.removeEventListener("pointerup", fini); poignee.removeEventListener("pointercancel", fini);
      prise = null; dessinee = "";
      if (e.type === "pointerup" && place !== i) M.ranger(i, place); else montrer();
    }
    poignee.addEventListener("pointermove", bouge); poignee.addEventListener("pointerup", fini); poignee.addEventListener("pointercancel", fini);
  }

  // ----- les enceintes -----
  function enceintes() {
    var e = M.courant(), liste = el("div", "defile mu-enc"), plusieurs = M.vue.enceintes.filter(function (x) { return x.genre === "maison"; }).length > 1;
    M.vue.enceintes.forEach(function (x) {
      var moi = M.estCourant(x), avec = !moi && !!e && !!x.lecteur && e.genre === "maison" && x.genre === "maison" && (e.groupe || []).indexOf(x.lecteur) >= 0;
      var b = el("button", "mu-e" + (moi ? " on" : ""), null, [I.ic(M.icone(x)), el("div", "g", null, [el("b", null, x.nom), el("span", null, avec ? "Avec " + e.nom : M.dit(x))])]);
      b.type = "button"; b.disabled = !M.joignable(x); b.addEventListener("click", function () { M.choisir(x); });
      var l = el("div", "mu-le", null, [b]);
      if (plusieurs && !moi && e && e.genre === "maison" && x.genre === "maison" && M.joignable(x) && x.lecteur) l.appendChild(I.interrupteur(avec, "Écouter ensemble : " + x.nom, function (v) { M.agir(v ? "joindre" : "quitter", { avec: x.lecteur }); }));
      liste.appendChild(l);
      if (typeof x.volume === "number" && x.lecteur && (moi || avec)) {
        var v = I.champ("range", "mu-barre"); v.min = 0; v.max = 100; v.value = x.volume; v.setAttribute("aria-label", "Volume : " + x.nom); v.style.setProperty("--p", x.volume + "%");
        v.addEventListener("input", function () { v.style.setProperty("--p", v.value + "%"); });
        v.addEventListener("change", function () { x.volume = +v.value; M.agir("volume", { lecteur: x.lecteur, valeur: +v.value }); });
        liste.appendChild(el("label", "mu-vol", null, [I.ic("son"), v]));
      }
    });
    if (plusieurs && e && e.genre === "maison") liste.appendChild(el("div", "mu-note", "Écouter ensemble : un léger décalage est possible"));
    if (!M.vue.ancien) {
      liste.appendChild(el("div", "mu-note", "En changeant d'appareil"));
      liste.appendChild(I.segments([["proposer", "Proposer"], ["auto", "Suivre"], ["jamais", "Jamais"]], M.vue.suite, function (v) { M.vue.suite = v; M.demander("musique_suite", { suite: v }); }));
    }
    corps.appendChild(liste);
  }

  // ----- l'arrêt programmé -----
  function arret() {
    var a = M.vue.arret, liste = el("div", "defile mu-arret");
    function choisir(d) { M.demander("musique_arret", d).then(function (r) { if (r.ok) M.relire(); }); }
    if (a) {
      liste.appendChild(el("div", "mu-grand", a.fin ? "Fin du titre" : "Arrêt à " + I.heure(a.a)));
      liste.appendChild(I.bouton("Annuler l'arrêt", "large", function () { choisir({ annuler: true }); }));
    } else {
      [15, 30, 45, 60].forEach(function (m) { var b = I.bouton("Arrêter dans " + m + " min", "large", function () { choisir({ minutes: m }); }); b.disabled = M.vue.joue === null; liste.appendChild(b); });
      var f = I.bouton("Arrêter à la fin du titre", "large", function () { choisir({ fin: true }); }); f.disabled = M.vue.joue === null; liste.appendChild(f);
    }
    corps.appendChild(liste);
  }
  return { racine: racine, montrer: montrer, avancer: avancer, mmss: mmss, glisse: function () { return glisse || !!prise; } };
};
