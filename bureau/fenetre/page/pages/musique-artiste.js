// La page d'un artiste (croquis 240) : ses meilleurs titres, ses albums, ses singles, ses apparitions, sa présentation, les artistes
// proches. Le nom et l'image déjà connus se voient tout de suite ; la présentation arrive à part, et son échec ne se voit pas.
window.IgorArtiste = function (I, P, M, B, R) {
  "use strict";
  var el = I.el, N = 5, PROCHES = 10, ATTENTE_MS = 90000;

  // Les premiers d'une liste ; « Tout afficher » montre les autres sur place. `ouvertes` : celles qui le sont, si la page se complète.
  function partie(titre, l, faire, ouvertes) {
    if (!l.length) return null;
    var b = R.rubrique(titre, el("div"), l.length > N ? function () { ouvertes[titre] = !ouvertes[titre]; poser(); P.peindre(b); } : null), bouton = b.querySelector(".mu-tout");
    function poser() {
      b.replaceChild(faire(ouvertes[titre] ? l : l.slice(0, N)), b.lastChild);
      if (!bouton) return;
      bouton.textContent = ouvertes[titre] ? "Réduire" : "Tout afficher"; bouton.setAttribute("aria-label", bouton.textContent + " : " + titre); bouton.setAttribute("aria-expanded", String(!!ouvertes[titre]));
    }
    poser(); return b;
  }
  function albums(sous) { return function (l) { return B.grille(l, sous); }; }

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
    var v = B.neuve(B.section(), place || "dessus"), e = M.courant(), haut = v.appendChild(bandeau(x)), corps = v.appendChild(el("div", "mu-vue")), attente = v.appendChild(I.rien("Chargement"));
    var d = { uri: x.uri, nom: x.nom, lecteur: !M.vue.ancien && e && e.lecteur || undefined }, propos = el("section", "mu-bloc"), ouvertes = {}, lu = "", fin = Date.now() + ATTENTE_MS;
    v.artiste = x.nom; v.classList.add("mu-cinq"); corps.hidden = propos.hidden = true;
    I.demander("musique_artiste", d).then(function suite(r) {
      if (v.morte) return null;
      var premiere = !lu, encore = r.ok && r.encours && Date.now() < fin;
      if (r.ok) remplir(r.artiste, encore);
      attente.hidden = !encore;
      if (premiere && r.ok) I.demander("musique_apropos", { uri: x.uri, nom: x.nom }).then(function (s) { if (!v.morte && s.ok && s.texte) presenter(propos, s); });
      // Rien à montrer, et plus rien à attendre : la panne se dit. Ce qui est déjà là reste.
      if (!encore && (!r.ok || r.encours) && !corps.querySelector(".mu-lig, .mu-c")) { corps.hidden = true; v.appendChild(B.panne(r.ok ? { ok: false, erreur: "encours" } : r, function () { ouvrir(x, "ici"); })); }
      // Music Assistant lit encore : le reste se redemande, sans toucher à ce qui se lit déjà s'il n'a pas changé.
      return encore ? B.dormir(v).then(function () { return v.morte ? null : I.demander("musique_artiste", d).then(suite); }) : null;
    });
    function remplir(a, encore) {
      var cle = JSON.stringify(a) + !!encore;
      if (cle === lu) return;
      lu = cle; I.vider(corps);
      if (a.image && !haut.querySelector(".mu-portrait")) portrait(haut, a.image);
      var annee = albums(function (y) { return y.annee; });
      var parties = [partie("Meilleurs titres", a.meilleurs, function (l) { return B.enListe(l, function (y) { return y.album || y.artiste; }); }, ouvertes), partie("Albums", a.albums, annee, ouvertes),
        partie("Singles et EP", a.singles, annee, ouvertes), partie("Apparitions", a.apparitions, albums(function (y) { return y.artiste; }), ouvertes)].filter(Boolean);
      if (!parties.length && !encore) parties.push(I.rien("Aucun titre disponible"));
      parties.concat(propos, a.proches.length ? R.rubrique("Artistes proches", R.ronds(a.proches.slice(0, PROCHES))) : []).forEach(function (b) { corps.appendChild(b); });
      corps.hidden = !parties.length && propos.hidden && !a.proches.length;
      P.peindre(v);
    }
  }

  // Quatre lignes, et le reste sur place. Un texte, jamais du balisage.
  function presenter(b, s) {
    var texte = el("div", "mu-propos", s.texte), suite = el("button", "mu-lien", "Lire la suite");
    suite.type = "button"; suite.setAttribute("aria-expanded", "false");
    suite.addEventListener("click", function () { var o = texte.classList.toggle("entier"); suite.textContent = o ? "Réduire" : "Lire la suite"; suite.setAttribute("aria-expanded", String(o)); });
    b.appendChild(el("div", "mu-tit", null, [el("h3", null, "À propos")]));
    b.appendChild(el("div", "mu-wiki", null, [texte, el("div", "mu-source", null, [el("span", null, s.source), suite])]));
    b.hidden = false; if (b.parentNode) b.parentNode.hidden = false;
    // Le bouton n'est là que s'il reste à lire ; la largeur de la fenêtre en décide.
    new ResizeObserver(function () { if (!texte.classList.contains("entier")) suite.hidden = texte.scrollHeight <= texte.clientHeight + 1; }).observe(texte);
  }
  return { ouvrir: ouvrir };
};
