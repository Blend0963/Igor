// La recherche de la page « Musique » (croquis 240) : une seule pour tout, quel que soit l'onglet. Le meilleur résultat, quel que soit
// son genre, puis chaque groupe à sa place ; un groupe vide ne se montre pas. `B` : les pièces de musique.js.
window.IgorRecherche = function (I, P, M, B) {
  "use strict";
  var el = I.el, UNE_RANGEE = 5, TITRES = 4;
  var GENRES = { artist: "Artiste", track: "Titre", album: "Album", playlist: "Playlist", podcast: "Podcast", radio: "Radio", podcast_episode: "Épisode" };
  var GROUPES = [["titres", "Titres", ["track"]], ["artistes", "Artistes", ["artist"]], ["albums", "Albums", ["album"]], ["playlists", "Playlists", ["playlist"]], ["ondes", "Radios et podcasts", ["radio", "podcast"]]];
  var LISTES = { track: "titres", artist: "artistes", album: "albums", playlist: "playlists", radio: "radios", podcast: "podcasts" };

  // Un titre, « Tout afficher » s'il y a plus à voir, et le groupe.
  function rubrique(titre, corps, tout) {
    var b = null;
    if (tout) { b = el("button", "mu-tout", "Tout afficher"); b.type = "button"; b.setAttribute("aria-label", "Tout afficher : " + titre); b.addEventListener("click", tout); }
    return el("section", "mu-bloc", null, [el("div", "mu-tit", null, [el("h3", null, titre), b]), corps]);
  }
  // Les artistes en rond, sur une rangée.
  function ronds(l) {
    return el("div", "mu-ro", null, l.map(function (x) {
      var b = el("button", "mu-qui-rond", null, [B.image(x, 208), el("b", null, x.nom)]);
      b.type = "button"; b.title = x.nom; b.addEventListener("click", function () { B.montrer(x); }); return b;
    }));
  }
  function sous(x) { return x.type === "radio" || x.type === "podcast" ? x.artiste || GENRES[x.type] : x.artiste || x.album; }
  function corps(genre, l) { return genre === "titres" ? B.enListe(l) : genre === "artistes" ? ronds(l) : B.grille(l, sous); }

  function premier(x) {
    var lire = I.bouton("", "mu-lire rond", function () { B.jouer(x); }, "lire");
    lire.setAttribute("aria-label", "Lire : " + x.nom); lire.title = "Lire";
    var b = el("button", "mu-pre", null, [B.image(x, 244), el("b", null, x.nom), el("span", null, GENRES[x.type])]);
    b.type = "button"; b.title = x.nom; b.addEventListener("click", function () { B.montrer(x); });
    return el("section", "mu-bloc mu-meilleur", null, [el("div", "mu-tit", null, [el("h3", null, "Meilleur résultat")]), el("div", "mu-premier" + (x.type === "artist" ? " artiste" : ""), null, [b, lire, x.type === "track" ? el("div", "mu-gestes", null, B.gestes(x)) : null])]);
  }

  function lancer(q) {
    var v = B.neuve("recherche");
    v.classList.add("mu-cinq"); v.appendChild(I.rien("Recherche en cours"));
    I.demander("musique_chercher", { q: q }).then(function (r) {
      if (v.morte) return;
      I.vider(v);
      if (!r.ok) { v.appendChild(B.panne(r, function () { lancer(q); })); return; }
      var t = r.trouve, artiste = t.premier && t.premier.type === "artist" && t.meilleurs.length ? t.premier : null, duo = null;
      t.ondes = t.radios.concat(t.podcasts);
      if (t.ondes.length > UNE_RANGEE && t.podcasts.length) t.ondes = t.radios.slice(0, Math.max(3, UNE_RANGEE - t.podcasts.length)).concat(t.podcasts);
      if (t.premier) duo = v.appendChild(el("div", "mu-duo", null, [premier(t.premier)]));
      GROUPES.forEach(function (g) {
        var l = g[0] === "titres" && artiste ? t.meilleurs : t[g[0]];
        if (!l.length) return;
        var b = g[0] === "titres" && artiste ? rubrique("Meilleurs titres", B.enListe(l.slice(0, TITRES), function (x) { return x.album || x.artiste; }), function () { B.montrer(artiste); })
          : rubrique(g[1], corps(g[0], l.slice(0, g[0] === "titres" ? TITRES : UNE_RANGEE)), function () { tout(g, q); });
        (g[0] === "titres" && duo || v).appendChild(b);
      });
      if (!v.firstChild) v.appendChild(I.rien("Aucun résultat"));
      P.peindre(v); if (v.querySelector(".mu-sur")) B.accorder(v, true);
    });
  }

  // Un groupe en entier, vingt au plus par genre.
  function tout(g, q, place) {
    var v = B.neuve("recherche", place || "dessus"), liste = el("section", "mu-bloc", null, [I.rien("Chargement")]);
    v.classList.add("mu-cinq");
    v.appendChild(el("div", "mu-album", null, [B.revenir(), el("div", "g", null, [el("h3", null, g[1]), el("span", null, q)])])); v.appendChild(liste);
    Promise.all(g[2].map(function (type) { return I.demander("musique_chercher", { q: q, type: type }); })).then(function (rs) {
      if (v.morte) return;
      var l = [], panne = null;
      rs.forEach(function (r, i) { if (r.ok) l = l.concat(r.trouve[LISTES[g[2][i]]]); else panne = r; });
      liste.replaceChild(l.length ? corps(g[0], l) : panne ? B.panne(panne, function () { tout(g, q, "ici"); }) : I.rien("Aucun résultat"), liste.lastChild);
      P.peindre(v);
    });
  }
  return { lancer: lancer, rubrique: rubrique, ronds: ronds };
};
