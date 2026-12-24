  // ----- les Récents du mur (croquis 126, sa page au croquis 193) -----
  // Les compositions des 7 derniers jours (GET /toile/recents), qui montent par-dessous l'accueil. La dernière est en grand :
  // « Rouvrir » (le plan gardé, les données relues, sans rappeler Mistral), « Épingler » (vers l'accueil), « Refaire »
  // (la même question, un nouveau tour), « Oublier ». Toucher une ligne la met en grand, avec les mêmes gestes.
  // Un appui long épingle ou désépingle aussi, sur une ligne comme sur la grande carte.
  var TOILE_RECENTS_CSS = [
    ".ecrans .tiroir { top: 0; padding: 0; border: 0; border-radius: 0; background: var(--t-fond); overscroll-behavior: contain; scrollbar-width: none; }",
    // Une bande du fond, collée en bas : la page s'efface vers la barre sans laisser voir l'accueil dessous.
    ".ecrans .tiroir::after { " + TOILE_FONDU_BANDE + " display: block; height: calc(var(--barre-h) + 64px); margin-top: calc(-1 * (var(--barre-h) + 64px)); -webkit-mask-image: linear-gradient(to bottom, transparent, #000 64px); mask-image: linear-gradient(to bottom, transparent, #000 64px); pointer-events: none; }",
    ".tiroir .rec .gr { flex: none; font-size: 150px; color: rgb(var(--c)); display: grid; place-items: center; } .tiroir .rec .gr svg.i-t { stroke-width: 1.6; }"
  ].join("\n");
  // Le pictogramme et la couleur d'une composition : ceux de sa première pièce.
  function recentsTrait(r) {
    var k = { meteo: ["pluie", OBJET_BLEU], vignette: ["boussole"], explorer: ["boussole"], passages: ["bus", OBJET_BLEU], appareils: ["lampe", OBJET_AMBRE], tableau: ["grille"], minuteur: ["sablier", OBJET_AMBRE], calculatrice: ["mesure"], texte: ["notes"], recette: ["notes"], "graphique-valeurs": ["courbe", OBJET_VERT] };
    return k[(r.pieces[0] || {}).type] || ["recents"];
  }
  function recentsIlYa(t, n) {
    var m = Math.floor(((n == null ? Date.now() : n) - t) / 60000), h = Math.floor(m / 60);
    if (m < 1) return "À l'instant";
    if (h < 1) return "Il y a " + m + " min";
    if (lectureEcart(t, n) === 0) return h === 1 ? "Il y a une heure" : "Il y a " + h + " heures";
    return lectureMaj(lectureQuand(t, n)) + " à " + hhmm(new Date(t));
  }
  var TOILE_TYPES_NOMS = { meteo: "météo", vignette: "carte", explorer: "carte", passages: "passages", appareils: "appareils", tableau: "tableau", minuteur: "minuteur", calculatrice: "calcul", texte: "texte", recette: "recette", "graphique-valeurs": "graphique" };
  function toileRecents(tiroir, toile, nav) {
    var page = toileObjet(tiroir, "Récents", 0), choisi = null, tous = [];
    page.el.classList.add("lecture"); page.haut.style.height = "";
    function geste(chemin, corps) { return toile.poster(toile.api + chemin, corps).then(function (x) { return x.status; }).catch(function () { return 0; }); }
    function nom(r) { return r.question || r.phrase || "Composition"; }
    function sous(r) { return (r.epingle ? "épinglé · " : "") + r.pieces.map(function (p) { return p.titre || TOILE_TYPES_NOMS[p.type] || p.type; }).join(", "); }
    function epingler(r) {
      geste("/toile/recents/epingle", { id: r.id, oui: !r.epingle }).then(function (s) {
        if (s >= 200 && s < 300) { lire(); return; }
        // Le refus se dit sous la grande carte : on y remonte quand le doigt était plus bas.
        page.dire(s === 409 ? "6 épingles au plus." : "Cela n'a pas pu se faire. Réessayez."); tiroir.scrollTop = 0;
      });
    }
    function dessiner(l) {
      tous = l;
      page.haut.replaceChildren(); page.bas.replaceChildren();
      if (!l.length) { lectureRien(page, "Rien depuis 7 jours."); return; }
      var r = l.filter(function (x) { return x.id === choisi; })[0] || l[0], k = recentsTrait(r);
      var c = el("div", "ca feuille rec", lectureGros(page)), g = el("div", "le-rang", c), m = el("div", "le-mots", g); c.dataset.id = r.id;
      if (k[1]) c.style.setProperty("--c", k[1]); else c.style.setProperty("--c", OBJET_GRIS);
      toileTrait(k[0], el("span", "gr", g));
      lectureMots(page, m, recentsIlYa(r.a), nom(r), r.question && r.phrase ? r.phrase : sous(r));
      toileAppuiLong(g, function () { epingler(r); });
      m.lastChild.remove(); lectureBoutons(page, c, [
        ["Rouvrir", function () { toileRouvrir(toile, r.id, page.dit); }],
        [r.epingle ? "Désépingler" : "Épingler", function () { epingler(r); }],
        r.question ? ["Refaire", function () { nav.fermer(); toile.envoyerQuestion(r.question); }] : null,
        ["Oublier", function () { geste("/toile/recents/oublier", { id: r.id }).then(function (s) { if (s >= 200 && s < 300) lire(); else page.dire("Cela n'a pas pu se faire. Réessayez."); }); }]
      ]);
      // Les autres, jour par jour.
      var jours = {}, ordre = [];
      l.forEach(function (x) { if (x === r) return; var e = lectureEcart(x.a), j = e === 0 ? "Aujourd'hui" : lectureMaj(lectureQuand(x.a)); if (!jours[j]) { jours[j] = []; ordre.push(j); } jours[j].push(x); });
      ordre.forEach(function (j) {
        var ca = toileObjetCarte(page.bas, j);
        jours[j].forEach(function (x) { var t = recentsTrait(x), n = lectureLigne(ca, { icone: t[0], c: t[1], titre: nom(x), sous: sous(x), valeur: hhmm(new Date(x.a)) }, function () { choisi = x.id; dessiner(tous); tiroir.scrollTop = 0; }); n.el.classList.add("rec"); n.el.dataset.id = x.id; toileAppuiLong(n.el, function () { epingler(x); }); });
      });
    }
    page.dire = function (t) { if (page.dit) page.dit.textContent = t; };
    function lire() {
      toile.demander_(toile.api + "/toile/recents").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (j) {
        toilePanneOter(page.bas);
        if (j && Array.isArray(j.recents)) dessiner(j.recents);
      }).catch(function () { page.haut.replaceChildren(); page.bas.replaceChildren(); toilePanne(page.bas, lire); });
    }
    return {
      lire: function () { choisi = null; tiroir.scrollTop = 0; lire(); },
      ouvert: function () { return tiroir.classList.contains("ouvert"); },
      oublier: function () { tous = []; page.haut.replaceChildren(); page.bas.replaceChildren(); }
    };
  }
