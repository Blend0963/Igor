// Le menu à trois points d'un titre (0.136.0) : ce qu'on peut en faire, puis, dans un second volet, à quelle playlist l'ajouter.
//   M.menu(quoi, plus) rend le bouton ; quoi() : le titre du moment, ou rien ; plus.retirer, plus.supprimer : dans une playlist d'Igor ouverte.
// Un seul menu à la fois, dans la page : elle se vide à la fermeture de la session, et lui avec. `B` : les gestes de musique.js.
window.IgorMenu = function (I, M, B) {
  "use strict";
  var el = I.el, BORD = 10, ESPACE = 6, IGOR = /^igor:\/\/playlist\//;
  var ouvert = null;      // { boite, bouton, x, plus }

  function bouton(quoi, plus) {
    var b = el("button", "mu-nu mu-trois", null, [I.ic("trois")]);
    b.type = "button"; b.title = "Autres actions"; b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-label", "Autres actions" + (quoi() ? " : " + quoi().nom : ""));
    b.addEventListener("click", function () { var x = quoi(), encore = ouvert && ouvert.bouton === b; fermer(); if (x && !encore) ouvrir(b, x, plus || {}); });
    return b;
  }

  function ouvrir(b, x, plus) {
    var boite = el("div", "mu-menu"), moi = ouvert = { boite: boite, bouton: b, x: x, plus: plus };
    boite.setAttribute("role", "menu"); boite.setAttribute("aria-label", x.nom); boite.addEventListener("keydown", touche);
    b.setAttribute("aria-expanded", "true"); b.classList.add("ouvert");
    b.closest(".mu").appendChild(boite); actions(moi);
  }
  // `rendre` : le bouton reprend le clavier.
  function fermer(rendre) {
    var o = ouvert; if (!o) return false;
    ouvert = null; o.bouton.setAttribute("aria-expanded", "false"); o.bouton.classList.remove("ouvert"); o.boite.classList.add("part");
    if (rendre && o.bouton.isConnected) o.bouton.focus();
    setTimeout(function () { o.boite.remove(); }, 160);
    return true;
  }
  // Sous le bouton, bord droit sur bord droit ; au-dessus s'il n'y a pas la place ; toujours entier dans la fenêtre.
  function placer(o) {
    var r = o.bouton.getBoundingClientRect(), l = o.boite.offsetWidth, h = o.boite.offsetHeight, bas = r.bottom + ESPACE;
    if (bas + h > innerHeight - BORD) bas = r.top - ESPACE - h;
    o.boite.style.left = Math.max(BORD, Math.min(innerWidth - BORD - l, r.right - l)) + "px";
    o.boite.style.top = Math.max(BORD, Math.min(innerHeight - BORD - h, bas)) + "px";
  }

  function choix(icone, texte, faire) {
    var b = el("button", "mu-choix", null, [I.ic(icone), el("span", null, texte)]);
    b.type = "button"; b.title = texte; b.setAttribute("role", "menuitem"); if (faire) b.addEventListener("click", faire);
    return b;
  }
  function volet(o, enfants) { var v = el("div", "mu-volet", null, enfants); I.vider(o.boite).appendChild(v); placer(o); var p = items(o)[0]; if (p) p.focus(); return v; }
  function puis(faire) { return function () { fermer(true); faire(); }; }

  function actions(o) {
    var x = o.x, piste = x.type === "track", l = [choix("suite", "Écouter après", puis(function () { B.apres(x); }))];
    if (piste) l.push(choix("mix", "Lancer un mix", puis(function () { B.mix(x); })));
    if (piste) { var p = choix("plus", "Ajouter à une playlist", function () { playlists(o); }); p.setAttribute("aria-haspopup", "menu"); p.appendChild(I.ic("droite")); l.push(p); }
    if (piste && M.joue(x)) {
      var c = choix("coeur", M.aime() ? "Dans les favoris" : "Ajouter aux favoris", puis(function () { if (M.joue(x)) M.aimer(); }));
      c.classList.add("mu-coeur"); c.classList.toggle("on", M.aime()); c.disabled = M.aime(); l.push(c);
    }
    if (x.artiste && !B.chez(x.artiste)) l.push(choix("chanteur", "Voir l'artiste", puis(function () { B.artiste(x.artiste); })));
    if (o.plus.retirer) l.push(choix("fermer", "Retirer de la playlist", puis(o.plus.retirer)));
    if (o.plus.supprimer) l.push(I.deuxTemps(choix("corbeille", "Supprimer la playlist"), "Confirmer", puis(o.plus.supprimer)));
    volet(o, l);
  }

  // ----- le second volet -----
  function playlists(o) {
    var retour = choix("gauche", "Ajouter à une playlist", function () { actions(o); }), neuve = choix("plus", "Nouvelle playlist", function () { nommer(o, neuve); }), liste = el("div", "mu-choisir", null, [I.rien("Chargement")]);
    retour.classList.add("mu-retour"); retour.setAttribute("aria-label", "Revenir");
    volet(o, [retour, neuve, liste]);
    neuve.focus();
    I.demander("musique_liste", { type: "playlist" }).then(function (r) {
      if (ouvert !== o || !liste.isConnected) return;
      var l = r.ok ? r.elements.filter(function (y) { return IGOR.test(y.uri); }) : [];
      liste.classList.add("defile"); I.vider(liste);
      if (!r.ok) liste.appendChild(I.rien(B.phrase(r)));
      l.forEach(function (y) { liste.appendChild(choix("grille", y.nom, I.unique(function () { return ajouter(o, { uri: y.uri }, y.nom); }))); });
      liste.hidden = !liste.firstChild; placer(o);
    });
  }
  function nommer(o, bouton) {
    var nom = I.champ("text", "mu-saisie", "Nom de la playlist"); nom.maxLength = 100; nom.setAttribute("aria-label", "Nom de la playlist");
    var creer = I.unique(function () { var n = nom.value.replace(/[<>\s]+/g, " ").trim(); if (!n) { nom.focus(); return null; } return ajouter(o, { nom: n }, n); });
    nom.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); creer(); } });
    bouton.parentNode.replaceChild(el("div", "mu-neuve", null, [nom, el("div", "mu-fin", null, [I.bouton("Annuler", "", function () { playlists(o); }), I.bouton("Créer", "mu-violet", creer)])]), bouton); placer(o); nom.focus();
  }
  function ajouter(o, d, nom) {
    var x = o.x, s = Math.round(x.duree || 0);
    d.titre = { uri: x.uri, nom: x.nom }; if (x.artiste) d.titre.artiste = x.artiste; if (s > 0 && s <= 86400) d.titre.duree = s; if (x.image) d.titre.image = x.image;
    return M.demander("musique_playlist", d).then(function (r) {
      if (r.ok) I.dire("Ajouté à « " + nom + " »");
      if (ouvert === o && (r.ok || r.erreur === "deja")) fermer(true);
    });
  }

  // ----- le clavier et le dehors -----
  function items(o) { return [].slice.call(o.boite.querySelectorAll("button:not(:disabled), input")); }
  function touche(ev) {
    var o = ouvert, k = ev.key, saisie = ev.target.tagName === "INPUT"; if (!o) return;
    var l = items(o), i = l.indexOf(document.activeElement), va = { ArrowDown: i + 1, ArrowUp: i - 1, Tab: ev.shiftKey ? i - 1 : i + 1 }[k];
    if (!saisie && k === "Home") va = 0;
    if (!saisie && k === "End") va = l.length - 1;
    if (k === "Escape") { ev.preventDefault(); ev.stopPropagation(); fermer(true); return; }
    if (k === "ArrowLeft" && !saisie && !ev.altKey && o.boite.querySelector(".mu-retour")) { ev.preventDefault(); actions(o); return; }
    if (k === "ArrowRight" && !saisie && !ev.altKey && ev.target.getAttribute("aria-haspopup")) { ev.preventDefault(); playlists(o); return; }
    if (va === undefined || !l.length) return;
    ev.preventDefault(); l[(va + l.length) % l.length].focus();
  }
  function dehors(ev) { if (ouvert && !ouvert.boite.contains(ev.target) && !ouvert.bouton.contains(ev.target)) fermer(); }
  document.addEventListener("pointerdown", dehors, true);
  document.addEventListener("scroll", function (ev) { if (ouvert && ev.target !== document && ev.target.contains(ouvert.bouton)) fermer(); }, true);
  window.addEventListener("resize", function () { fermer(); });
  return { bouton: bouton, fermer: fermer };
};
