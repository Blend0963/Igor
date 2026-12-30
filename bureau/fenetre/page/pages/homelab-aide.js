// Homelab, Igor à côté du terminal. Il n'a AUCUN accès aux machines : il lit ce que la personne joint (la sortie d'une commande,
// déjà masquée par igor-poste et MONTRÉE telle qu'elle partira) et propose des commandes, à écrire puis à valider soi-même.
// Seul ce fichier porte quelque chose d'igor-poste au service d'Igor : une sortie jointe d'un clic, le titre de la machine et
// son système. Une réponse d'Igor est une donnée : du texte, jamais une action.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, P = H.poste, K = H.pt, T = H.term, el = K.el, b = K.b, rd = K.rd;
  var tours = {}, sortie = null, attend = "", vue = "", ouverte = "", procedures = null, lues = false, saisie = "", focus = false, numero = 0, prete = false;
  var A = H.aide = {};

  function nom() { var o = T.actif(); return o ? o.nom : ""; }
  function ajouter(n, t) { t.n = ++numero; tours[n] = (tours[n] || []).concat([t]).slice(-40); bas = true; }
  var bas = false, envoyees = {};      // la dernière sortie jointe, par machine : elle ne se propose pas deux fois
  // Une sortie dont la commande n'est pas connue ne part pas sans un clic de plus.
  function joignable(s) { return !!s && !s.confidentielle && (!s.inconnue || s.permise === true); }
  function dite(s) {
    if (s.confidentielle) return "Sortie confidentielle : elle ne part pas";
    return K.pluriel(s.lignes, "ligne") + (s.masquees > 0 ? ", " + (s.masquees > 1 ? s.masquees + " valeurs masquées" : "1 valeur masquée") : "") + (s.tronquee ? ", la fin seulement" : "");
  }

  // ----- demander -----
  A.joindre = function () {
    var n = nom();
    P.appel("sortie", { nom: n }).then(function (r) { if (n !== nom()) return; if (r.ok) { sortie = Object.assign({ machine: n }, r); bas = true; } else T.dire(P.phrase(r.erreur)); T.dessiner(); });
  };
  A.demander = function (question, n) {
    n = n || nom(); question = String(question || "").trim();
    if (!question || attend || !P.etat) { if (question && !attend) saisie = question; T.dessiner(); return; }
    var m = P.machine(n), o = P.onglet(n), s = sortie && sortie.machine === n && joignable(sortie) ? sortie : null;
    var avant = (tours[n] || []).filter(function (t) { return t.texte; }).slice(-12).map(function (t) { return { de: t.moi ? "moi" : "igor", texte: t.texte.slice(0, 2000) }; });
    vue = ""; ajouter(n, { moi: true, texte: question, sortie: s });
    if (sortie && !s && sortie.machine === n) T.dire("Question envoyée sans la sortie");
    if (s && o && o.derniere) envoyees[n] = o.derniere.rang;
    sortie = null; attend = n; saisie = ""; T.dessiner();
    I.demander("homelab_aide", { quoi: "aide", question: question.slice(0, 1000), machine: ((o && o.titre) || (m && m.titre) || n).slice(0, 60), systeme: ((o && o.systeme) || (((o || m || {}).genre) === "freebsd" ? "FreeBSD" : "Linux")).slice(0, 60),
      sorties: s ? [{ commande: s.commande || "", texte: s.texte }] : [], fil: avant }).then(function (r) {
      attend = "";
      ajouter(n, r.ok ? { texte: r.texte || "", etapes: Array.isArray(r.etapes) ? r.etapes : [] } : { faute: P.phrase(r.erreur), question: question });
      T.dessiner();
    });
  };
  function lireProcedures() { lues = true; I.demander("homelab_aide", { quoi: "procedures" }).then(function (r) { procedures = r.ok ? r.procedures || [] : null; prete = true; T.dessiner(); }); }
  A.procedures = function () { return procedures || []; };
  A.ouvrirProcedure = function (id) { vue = "procedures"; ouverte = id; };
  A.prendre = function () { focus = true; T.dessiner(); };
  // Échap : revenir en arrière dans la colonne, puis la fermer.
  A.reculer = function () { if (vue) vue = ""; else T.igor = false; return true; };
  function enregistrer(n, i) {
    var l = tours[n], t = l[i], q = i > 0 && l[i - 1].moi ? l[i - 1].texte : "Procédure";
    I.demander("homelab_aide", { quoi: "procedure_ajouter", nom: q.slice(0, 60), etapes: t.etapes.map(function (e) { return e.commande; }) }).then(function (r) { if (r.ok) { t.rangee = true; lireProcedures(); } T.dire(r.ok ? "Procédure enregistrée" : P.phrase(r.erreur)); T.dessiner(); });
  }
  function supprimer(p) {
    K.dialogue("Supprimer la procédure ?", [el("p", null, p.nom)], [b("Annuler", H.fermerDialogue), b("Supprimer", function () { H.fermerDialogue(); I.demander("homelab_aide", { quoi: "procedure_retirer", id: p.id }).then(function (r) { if (r.ok) { ouverte = ""; lireProcedures(); } else T.dire(P.phrase(r.erreur)); }); }, "danger")]);
  }

  // ----- dessiner -----
  function etape(e, i, l) {
    var f = T.faite(e.commande), cours = !f && l.slice(0, i).every(function (x) { return T.faite(x.commande); });
    return el("div", "et" + (f ? " fait" : cours ? " cur" : ""), null, [el("code", "lisible", e.commande), el("div", null, null, [el("span", e.modifie && !f ? "amb" : "", f ? "Exécutée" : e.modifie ? "Modifie" : "Lecture"), f ? null : K.cle(b("Écrire", function () { T.ecrire(e.commande, true); }, "pt" + (cours ? " cl2" : "")), "e:" + i + e.commande)])]);
  }
  function jointe(s) { return el("div", "mj", null, [K.ic("texte"), el("div", null, null, [el("b", null, s.commande || "Sortie du terminal"), el("small", null, dite(s))])]); }
  function dialogue(n) {
    var l = tours[n] || [];
    return l.reduce(function (r, t, i) {
      if (t.moi) { if (t.texte) r.push(el("div", "mu lisible", t.texte)); if (t.sortie) r.push(jointe(t.sortie)); return r; }
      if (t.faute) { r.push(el("div", "mi rge", t.faute)); if (i === l.length - 1) r.push(K.cle(b("Réessayer", function () { tours[n] = l.slice(0, i - 1); A.demander(t.question, n); }, "pt"), "re")); return r; }
      if (t.texte) r.push(el("div", "mi lisible", t.texte));
      if (t.etapes.length) r.push(el("div", "ets", null, t.etapes.map(etape)));
      return r;
    }, []).concat(attend === n ? [el("div", "mi dx", "Réponse en cours")] : []);
  }
  function listeProcedures() {
    if (!prete) return [el("p", "dx", "Lecture des procédures")];
    if (!procedures) return [el("p", "dx", "Procédures non accessibles"), b("Réessayer", lireProcedures, "pt")];
    if (!procedures.length) return [el("p", "dx", "Aucune procédure enregistrée")];
    return procedures.map(function (p) { return K.cle(K.l(p.nom, K.pluriel(p.etapes.length, "étape"), null, "", function () { vue = "procedures"; ouverte = p.id; T.dessiner(); }), "p:" + p.id); });
  }
  // La sortie qui partira avec la question : la commande, le compte, et le texte EXACT.
  function aJoindre(h, n) {
    var o = T.actif(), s = sortie && sortie.machine === n ? sortie : null;
    if (!s) {
      if (o && o.derniere && envoyees[n] !== o.derniere.rang) h.appendChild(K.cle(K.clic(el("button", "join", null, [K.ic("plus"), el("span", null, "Joindre la sortie"), el("small", null, o.derniere.commande || "")]), A.joindre), "joindre"));
      return;
    }
    var croix = rd("croix", "Retirer la sortie", function () { sortie = null; T.dessiner(); }); croix.className = "x";
    var bloc = el("div", "envoi", null, [el("div", "tete-e", null, [jointe(s), croix])]);
    if (s.texte) { var pre = K.bords(el("pre", "lisible", s.texte)); pre.dataset.defile = "envoi"; bloc.appendChild(pre); }
    if (s.inconnue && !s.confidentielle && !s.permise) bloc.appendChild(K.gst([el("small", "dx", "Commande non reconnue : texte à vérifier avant l'envoi"), b("Autoriser l'envoi à Igor", function () { s.permise = true; T.dessiner(); }, "pt cl2")]));
    h.appendChild(bloc);
  }
  A.dessiner = function (h) {
    var n = nom(), o = T.actif(), l = tours[n] || [], p = vue === "procedures" ? A.procedures().filter(function (x) { return x.id === ouverte; })[0] : null, derniere = l[l.length - 1];
    if (!lues) lireProcedures();
    if (!h.aide) {
      h.dit = null; K.vider(h); h.aide = { tete: h.appendChild(el("div", "tete-i")), corps: h.appendChild(K.defile("aide", [])), bas: h.appendChild(el("div", "ib")) };
      var c = h.aide.champ = el("input"); c.placeholder = "Demander à Igor"; c.setAttribute("aria-label", "Demander à Igor"); c.maxLength = 1000; c.autocomplete = "off"; c.spellcheck = false; c.value = saisie;
      c.addEventListener("input", function () { saisie = c.value; });
      c.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && c.value.trim()) { if (attend) T.dire("Réponse d'Igor en cours"); else A.demander(c.value); } });
      h.aide.outils = h.aide.bas.appendChild(el("div", "outils")); h.aide.bas.appendChild(c);
    }
    var a = h.aide;
    K.poser(a.tete, [p && p.nom, n, l.length > 0], function () {
      var x = rd("croix", "Fermer", function () { if (p) vue = ""; else T.igor = false; T.dessiner(); if (!T.igor) T.clavier(); }); x.className = "x";
      var neuve = l.length && !p ? rd("plus", "Nouvelle question", function () { delete tours[n]; sortie = null; A.prendre(); }) : null; if (neuve) neuve.className = "x";
      a.tete.appendChild(el("div", "tt", null, [p ? el("h3", null, p.nom) : el("h3", "ih", null, [K.oeil(), document.createTextNode("Igor")]), el("div", "ra", null, [neuve, x])])); a.tete.appendChild(el("p", "sous", p ? K.pluriel(p.etapes.length, "étape") : "Aucun accès aux machines"));
    });
    var faites = (p ? p.etapes : [].concat.apply([], l.map(function (t) { return t.etapes || []; }))).map(function (e) { return T.faite(e.commande); });
    var neuf = K.poser(a.corps, [n, vue, ouverte, l.length, numero, attend, prete, procedures, faites], function () {
      (p ? [el("div", "ets", null, p.etapes.map(etape)), K.gst([b("Supprimer la procédure", function () { supprimer(p); }, "pt")])]
        : l.length || attend === n ? dialogue(n) : [K.st("Procédures")].concat(listeProcedures())).forEach(function (x) { a.corps.appendChild(x); });
      a.corps.bords();
    });
    var suite = derniere && !derniere.moi && !p && (derniere.etapes || []).length > 1 && !derniere.rangee && derniere.etapes.every(function (e) { return T.faite(e.commande); });
    K.poser(a.outils, [n, sortie, o && o.derniere && o.derniere.rang, suite, !!p, l.length], function () {
      if (p) return;
      if (suite) a.outils.appendChild(K.gst([b("Enregistrer la procédure", function () { enregistrer(n, l.length - 1); }, "cl2")]));
      aJoindre(a.outils, n);
    });
    a.bas.hidden = !!p;
    if (a.champ.value !== saisie) a.champ.value = saisie;
    if (bas && neuf) { bas = false; requestAnimationFrame(function () { a.corps.scrollTop = a.corps.scrollHeight; }); }
    if (focus) { focus = false; a.champ.focus(); }
  };
  // L'écran se ferme : ce qu'on a dit à Igor et la sortie jointe s'effacent d'ici.
  P.suivre("session", function (fermee) { if (fermee) { tours = {}; sortie = null; saisie = ""; } });
})();
