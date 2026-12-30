// La page d'un artiste (croquis 240) : ses meilleurs titres, ses albums, ses singles, ses apparitions, sa présentation, les artistes
// proches. Le nom et l'image déjà connus se voient tout de suite ; la présentation arrive à part, et son échec ne se voit pas.
window.IgorArtiste = function (I, P, M, B, R) {
  "use strict";
  var el = I.el, N = 5, PROCHES = 10;

  // Les premiers d'une liste ; « Tout afficher » montre les autres sur place.
  function partie(titre, l, faire) {
    if (!l.length) return null;
    var ouverte = false, b = R.rubrique(titre, faire(l.slice(0, N)), l.length > N ? function () {
      ouverte = !ouverte; b.replaceChild(faire(ouverte ? l : l.slice(0, N)), b.lastChild); P.peindre(b);
      bouton.textContent = ouverte ? "Réduire" : "Tout afficher"; bouton.setAttribute("aria-label", bouton.textContent + " : " + titre); bouton.setAttribute("aria-expanded", String(ouverte));
    } : null), bouton = b.querySelector(".mu-tout");
    if (bouton) bouton.setAttribute("aria-expanded", "false");
    return b;
  }
  function albums(sous) { return function (l) { return B.grille(l, false, sous); }; }

  function lire(x, hasard) {
    return B.jouer(x).then(function (r) {
      var e = M.courant();
      if (!r.ok || !hasard || !e || !e.lecteur) return;
      // La commande bascule : l'état est relu avant, pour ne pas l'éteindre.
      return I.demander("musique_etat", { lecteur: e.lecteur }).then(function (s) { if (s.ok && !s.aleatoire) { M.etat.aleatoire = true; return M.agir("aleatoire", { valeur: true }); } });
    });
  }
  function portrait(bandeau, image) {
    var c = P.toile({ image: image }, 720, 720, "mu-portrait");
    c.addEventListener("peinte", function () { var t = P.couleur(c), ton = function (k) { return "rgb(" + t.map(function (n) { return Math.round(n * k); }).join(",") + ")"; }; bandeau.style.setProperty("--a", ton(.36)); bandeau.style.setProperty("--b", ton(.6)); });
    bandeau.insertBefore(c, bandeau.firstChild); P.peindre(bandeau);
  }
  function bandeau(x) {
    var ret = B.revenir(), alea = I.bouton("", "mu-rond", I.unique(function () { return lire(x, true); }), "aleatoire"), va = I.bouton("", "mu-lire rond", I.unique(function () { return lire(x, false); }), "lire");
    alea.title = "Lecture aléatoire"; alea.setAttribute("aria-label", "Lecture aléatoire : " + x.nom); va.title = "Lire"; va.setAttribute("aria-label", "Lire : " + x.nom);
    ret.classList.add("mu-ret");
    var b = el("div", "mu-bandeau", null, [ret, el("div", "mu-nom", null, [el("h1", null, x.nom), alea, va])]);
    if (x.image) portrait(b, x.image);
    return b;
  }

  function ouvrir(x, place) {
    var v = B.neuve(B.section(), place || "dessus"), e = M.courant(), haut = v.appendChild(bandeau(x)), attente = v.appendChild(I.rien("Chargement"));
    v.classList.add("mu-cinq");
    I.demander("musique_artiste", { uri: x.uri, nom: x.nom, lecteur: !M.vue.ancien && e && e.lecteur || undefined }).then(function (r) {
      if (v.morte) return;
      attente.remove();
      if (!r.ok) { v.appendChild(B.panne(r, function () { ouvrir(x, "ici"); })); return; }
      var a = r.artiste, propos = el("section", "mu-bloc"), sousTitre = function (y) { return y.album || y.artiste; };
      propos.hidden = true;
      if (!x.image && a.image) portrait(haut, a.image);
      var parties = [partie("Meilleurs titres", a.meilleurs, function (l) { return B.enListe(l, sousTitre); }), partie("Albums", a.albums, albums(function (y) { return y.annee; })),
        partie("Singles et EP", a.singles, albums(function (y) { return y.annee; })), partie("Apparitions", a.apparitions, albums(function (y) { return y.artiste; }))].filter(Boolean);
      parties.concat(propos, a.proches.length ? R.rubrique("Artistes proches", R.ronds(a.proches.slice(0, PROCHES))) : []).forEach(function (b) { v.appendChild(b); });
      if (!parties.length) v.insertBefore(I.rien("Aucun titre disponible"), propos);
      P.peindre(v);
      I.demander("musique_apropos", { uri: x.uri, nom: x.nom }).then(function (s) { if (!v.morte && s.ok && s.texte) presenter(propos, s); });
    });
  }

  // Quatre lignes, et le reste sur place. Un texte, jamais du balisage.
  function presenter(b, s) {
    var texte = el("div", "mu-propos", s.texte), suite = el("button", "mu-lien", "Lire la suite");
    suite.type = "button"; suite.setAttribute("aria-expanded", "false");
    suite.addEventListener("click", function () { var o = texte.classList.toggle("entier"); suite.textContent = o ? "Réduire" : "Lire la suite"; suite.setAttribute("aria-expanded", String(o)); });
    b.appendChild(el("div", "mu-tit", null, [el("h3", null, "À propos")]));
    b.appendChild(el("div", "mu-wiki", null, [texte, el("div", "mu-source", null, [el("span", null, s.source), suite])]));
    b.hidden = false;
    // Le bouton n'est là que s'il reste à lire ; la largeur de la fenêtre en décide.
    new ResizeObserver(function () { if (!texte.classList.contains("entier")) suite.hidden = texte.scrollHeight <= texte.clientHeight + 1; }).observe(texte);
  }
  return { ouvrir: ouvrir };
};
