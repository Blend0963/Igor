  // ----- la Musique du mur, au doigt (réparation du 13 décembre 2026) -----
  // Jusqu'ici la musique ne s'ouvrait que par une phrase dite à Igor. Un écran « Musique », posé comme le Bureau
  // et les Pages (toile-b2.js, jamais sur la barre du bas), s'ouvre du doigt depuis : le mini-lecteur de l'accueil
  // (ou le raccourci « Musique » quand rien ne joue), la pièce musique (« Ouvrir la musique ») et le panneau du son.
  // Il montre : ce qui joue (pochette, commandes, volume) et l'enceinte visée ; un champ « Chercher un titre, un
  // artiste, une radio » (GET /toile/musique/chercher, au clavier du mur ; une tuile touchée joue, « + File » ou un
  // appui long l'ajoute à la file) ; la bibliothèque (les onglets de la pièce `bibliotheque`) ; les enceintes.
  // Pas de favori sur un résultat : le site ne sait mettre en favori que le morceau qui joue.
  // Les images sont des identifiants du relais du site ; tout texte passe par el() (textContent).
  // NON ESSAYÉ contre un vrai Music Assistant : le site est simulé dans les essais.
  var TOILE_MUSIQUE_CSS = [
    // La musique en lecture (croquis 175, planche B) : une carte, la pochette (ou la note) dans un cercle violet, le
    // titre, l'artiste et l'enceinte, la barre qui avance pour de vrai, pause et suivant.
    ".accueil .bas .mini-acc { display: flex; align-items: center; gap: 26px; width: 100%; padding: 28px 32px; " + MATIERE.carte + " }",
    ".accueil .bas .mini-acc .ouvrir { flex: 1; min-width: 0; height: auto; min-height: 96px; display: flex; flex-direction: row; justify-content: flex-start; align-items: center; gap: 26px; padding: 0; background: transparent; border: 0; box-shadow: none; text-align: left; border-radius: 48px; }",
    ".accueil .bas .mini-acc .poch { flex: none; width: 96px; height: 96px; border-radius: 50%; display: grid; place-items: center; overflow: hidden; background: rgba(var(--t-c-media), .12); border: 1px solid rgba(var(--t-c-media), .35); color: var(--t-violet); font-size: 40px; }",
    ".accueil .bas .mini-acc .poch img { width: 100%; height: 100%; object-fit: cover; display: block; } .accueil .bas .mini-acc .poch .note { display: grid; place-items: center; }",
    ".accueil .bas .mini-acc .prog { display: block; height: 5px; margin-top: 12px; border-radius: 3px; overflow: hidden; background: rgba(255,255,255,.1); } .accueil .bas .mini-acc .prog[hidden] { display: none; } .accueil .bas .mini-acc .prog b { display: block; width: 100%; height: 100%; border-radius: 3px; background: rgb(var(--t-c-media)); transform-origin: 0 50%; }",
    ".accueil .bas .mini-acc .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; }",
    ".accueil .bas .mini-acc .ti { font: 500 26px/32px var(--t-font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".accueil .bas .mini-acc .ar { font-size: 22px; line-height: 32px; color: var(--t-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".accueil .bas .mini-acc .cercle { flex: none; width: 72px; height: 72px; padding: 0; border-radius: 50%; display: grid; place-items: center; font-size: 30px; " + MATIERE.rond + " }",
    ".musique-b2 .tuile-m .poch .note { display: grid; place-items: center; color: var(--t-red); } .musique-b2 .tuile-m .poch .note svg.i-t { font-size: 84px; stroke-width: 1.4; }",
    ".musique-b2 .puces-b2 { display: flex; gap: 12px; flex-wrap: wrap; }",
    ".musique-b2 .puces-b2 button { min-height: 64px; padding: 0 26px; font-size: 24px; font-weight: 500; border-radius: 32px; " + MATIERE.puce + " }",
    ".musique-b2 .puces-b2 button.on { " + MATIERE.choisi + " }",
    ".musique-b2 .resultats { display: flex; flex-direction: column; gap: 16px; }",
    ".musique-b2 .resultats:empty { display: none; }",
    ".musique-b2 .resultats .st { font-size: 19px; margin-top: 8px; " + MATIERE.etiquette + " }",
    ".musique-b2 .tuiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }",
    ".musique-b2 .tuile-m { display: flex; flex-direction: column; gap: 8px; min-width: 0; }",
    ".musique-b2 .tuile-m .jouer { display: flex; flex-direction: column; align-items: stretch; gap: 6px; min-width: 0; padding: 0; background: transparent; border: 0; box-shadow: none; text-align: left; border-radius: 18px; }",
    ".musique-b2 .tuile-m .poch { width: 100%; aspect-ratio: 1; border-radius: 18px; display: grid; place-items: center; overflow: hidden; " + MATIERE.creux + " } .musique-b2 .tuile-m .poch .note { width: 100%; height: 100%; color: var(--t-violet); }",
    ".musique-b2 .tuile-m .poch img { width: 100%; height: 100%; object-fit: cover; display: block; }",
    ".musique-b2 .tuile-m .poch i { width: 40%; aspect-ratio: 1; border-radius: 50%; border: 6px solid var(--t-red); }",
    ".musique-b2 .tuile-m .n { font-size: 24px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".musique-b2 .tuile-m .a { font-size: 21px; color: var(--t-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 26px; }",
    ".musique-b2 .tuile-m .file { min-height: 64px; padding: 0 8px; font-size: 22px; font-weight: 500; border-radius: 32px; " + MATIERE.puce + " }",
    ".musique-b2 .tuile-m { position: relative; } .musique-b2 .tuile-m .jouer.charge { pointer-events: none; }",
    ".musique-b2 .tuile-m .anneau { position: absolute; left: 0; top: 0; width: 100%; aspect-ratio: 1; border-radius: 18px; background: var(--t-voile); display: grid; place-items: center; }",
    ".musique-b2 .tuile-m .anneau::after { content: ''; width: 34%; aspect-ratio: 1; border-radius: 50%; border: 6px solid rgba(255,255,255,0.25); border-top-color: var(--t-red); animation: tourne 0.9s linear infinite; }",
    "@keyframes tourne { to { transform: rotate(360deg); } }",
    "@media (prefers-reduced-motion: reduce) { .musique-b2 .tuile-m .anneau::after { animation: none; border-right-color: var(--t-red); } }",
    ".panneau-son .bas .musique { margin-left: auto; }"
  ].join("\n");
  var TOILE_MUSIQUE_GENRES = [["titres", "Titres"], ["albums", "Albums"], ["artistes", "Artistes"], ["playlists", "Playlists"], ["radios", "Radios"]];

  function toileMusique(toile, b2) {
    el("style", "", toile.r, TOILE_MUSIQUE_CSS);
    var o = b2.outils;
    var base = function () { return toile.api + "/toile/musique"; };
    var cible = null; // l'enceinte choisie sur l'écran (sinon celle du site)
    // Sans pochette : une note de musique, dans la palette d'Igor.
    // Les commandes de la pièce musique, au trait sur le mur (la pièce est partagée : ailleurs, elle garde les siennes).
    ["precedent", "suivant", "lecture", "pause", "aleatoire", "repetition", "repetitionUn"].forEach(function (n) {
      B2_ICONES[n] = toileTraitSvg(n).replace("<svg ", "<svg style='fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round' ");
    });
    function note(p) { var s = el("span", "note", p); toileTrait("note", s); return s; }
    function pochette(parent, url, trait) {
      var vide = trait ? function (p) { toileTrait(trait, el("span", "note", p)); } : note;
      var p = el("span", "poch", parent);
      if (url) {
        var i = el("img", "", p); i.alt = ""; i.src = url;
        i.addEventListener("error", function () { i.remove(); vide(p); });
      } else vide(p);
      return p;
    }
    function pourquoi(err, defaut) {
      return err === 403 || err === "refuse" ? "Ce mur n'a pas le droit de commander la musique." : err === 503 || err === "non_reglee" ? PIECES_MUSIQUE_NON_REGLEE : err === 429 || err === "limite" ? "Trop de demandes : réessayez dans un instant." : defaut || "La musique ne répond pas.";
    }

    // ===== l'écran =====
    function ouvrir() {
      var e = o.nouvelEcran("musique", "Musique", "musique-b2");
      var ecran = e.ecran;
      var ici = function () { return b2.ouvert() === "musique" && ecran.isConnected; };
      var dire = o.etat(e.corps);
      var alerte = el("div", "", e.corps);
      // Ce qui joue, et l'enceinte visée.
      var joue = el("div", "bloc", e.corps);
      el("div", "t", joue, "Ce qui joue");
      var enceintes = el("div", "puces-b2", joue); enceintes.hidden = true;
      var lecteur = null, groupe = null;
      function lire() {
        o.demander("/toile/musique" + (cible ? "?lecteur=" + encodeURIComponent(cible) : "")).then(function (j) {
          if (!ici()) return;
          toilePanneOter(alerte); dire("");
          var tous = Array.isArray(j.lecteurs) ? j.lecteurs.slice(0, 12) : [];
          var vise = cible || j.lecteur;
          enceintes.replaceChildren();
          enceintes.hidden = tous.length < 2;
          tous.forEach(function (x) {
            var b = o.bouton(enceintes, piecesNomLecteur(x.nom), function () { cible = x.lecteur; lire(); }, x.lecteur === vise ? "on" : "");
            b.setAttribute("aria-pressed", x.lecteur === vise ? "true" : "false");
          });
          if (lecteur) lecteur.remove();
          lecteur = fabriquerPiece({ type: "musique", sorte: "native", donnees: { dire: dire, lecteur: vise, etat: j.etat && j.etat.etat, detail: j.etat, suivants: (j.file && j.file.suivants) || [], dansMusique: true } }, null, toile.contexte());
          lecteur.classList.add("piece-b2");
          joue.appendChild(lecteur);
          // Les enceintes à jouer ensemble (la pièce `enceintes`), quand il y en a plusieurs.
          if (groupe) groupe.remove();
          groupe = null;
          if (tous.length > 1) {
            var chef = tous.filter(function (x) { return x.lecteur === vise; });
            groupe = el("div", "bloc", null);
            el("div", "t", groupe, "Jouer aussi sur");
            var pg = fabriquerPiece({ type: "enceintes", sorte: "native", donnees: { lecteurs: chef.concat(tous.filter(function (x) { return x.lecteur !== vise; })) } }, null, toile.contexte());
            pg.classList.add("piece-b2");
            groupe.appendChild(pg);
            e.corps.appendChild(groupe);
          }
        }, function (s) {
          if (!ici()) return;
          if (s === 403 || s === 503) dire(s === 403 ? "La musique n'est pas permise sur ce mur." : PIECES_MUSIQUE_NON_REGLEE, true);
          else toilePanne(alerte, lire, "La musique ne répond pas");
        });
      }
      // Chercher.
      var cherche = el("div", "bloc", e.corps);
      el("div", "t", cherche, "Chercher un titre, un artiste, une radio");
      o.saisie(cherche, "Chercher un titre, un artiste, une radio", "Chercher", function (v) { chercher(v); });
      var ditCherche = o.etat(cherche);
      var resultats = el("div", "resultats", cherche);
      function jouer(x, mode, tuileEl) {
        var corps = { uri: String(x.uri), mode: mode };
        if (x.type) corps.type = x.type;
        if (cible) corps.lecteur = cible;
        if (tuileEl && tuileEl.classList.contains("charge")) return;
        var fin = tuileEl ? piecesAnneau(tuileEl, function (long) { ditCherche(long ? "Ça prend du temps : la musique tarde à répondre." : ""); }) : function () {};
        o.poster("/toile/musique/jouer", corps).then(function () {
          fin();
          setTimeout(function () { if (ici()) lire(); }, 1500);
        }, function (err) { fin(); ditCherche(pourquoi(err), true); });
      }
      function tuile(parent, x) {
        var t = el("div", "tuile-m", parent);
        var long = null, avale = false;
        var j = o.bouton(t, "", function () { if (avale) { avale = false; return; } jouer(x, "play", j); }, "jouer");
        j.setAttribute("aria-label", "Jouer " + piecesTexte(x.nom, 80));
        pochette(j, x.image ? base() + "/image/" + encodeURIComponent(x.image) : "");
        el("span", "n", j, piecesTexte(x.nom, 80));
        el("span", "a", j, piecesTexte(x.artiste || "", 60));
        // Un appui long ajoute à la file, comme le bouton.
        j.addEventListener("pointerdown", function () { avale = false; long = setTimeout(function () { avale = true; jouer(x, "add", j); }, 650); });
        ["pointerup", "pointerleave", "pointercancel"].forEach(function (n) { j.addEventListener(n, function () { clearTimeout(long); }); });
        o.bouton(t, "+ File", function () { jouer(x, "add", j); }, "file").setAttribute("aria-label", "Ajouter à la file : " + piecesTexte(x.nom, 80));
      }
      function chercher(v) {
        var q = String(v || "").trim().slice(0, 100);
        if (!q) return;
        ditCherche("Je cherche…");
        resultats.replaceChildren();
        o.demander("/toile/musique/chercher?q=" + encodeURIComponent(q)).then(function (r) {
          if (!ici()) return;
          ditCherche("");
          var n = 0;
          TOILE_MUSIQUE_GENRES.forEach(function (g) {
            var l = (Array.isArray(r[g[0]]) ? r[g[0]] : []).filter(function (x) { return x && typeof x.uri === "string" && x.nom; }).slice(0, 8);
            if (!l.length) return;
            n += l.length;
            el("div", "st", resultats, g[1]);
            var grille = el("div", "tuiles", resultats);
            l.forEach(function (x) { tuile(grille, x); });
          });
          if (!n) ditCherche("Rien trouvé pour « " + q + " ».");
        }, function (s) {
          if (!ici()) return;
          ditCherche("");
          if (s === 403 || s === 503 || s === 429) ditCherche(pourquoi(s), true);
          else toilePanne(resultats, function () { chercher(q); }, "La recherche ne répond pas");
        });
      }
      // La bibliothèque (ses onglets chargent seuls).
      var biblio = el("div", "bloc", e.corps);
      el("div", "t", biblio, "Bibliothèque");
      var pb = fabriquerPiece({ type: "bibliotheque", sorte: "native", donnees: {} }, null, toile.contexte());
      pb.classList.add("piece-b2");
      biblio.appendChild(pb);
      o.bouton(e.bas, "Fermer", function () { b2.fermer(); mouvementRetour(toile.r); }, "fort");
      lire();
    }

    // ===== le mini-lecteur de l'accueil : sa case n'existe que quand quelque chose joue =====
    if (window.IgorToileEcrans && window.IgorToileEcrans.enregistrer) {
      window.IgorToileEcrans.enregistrer("mini-lecteur", function (t, montrer) {
        var n = el("div", "mini-acc", null);
        var ouvre = el("button", "ouvrir", n); ouvre.type = "button";
        ouvre.setAttribute("aria-label", "Ouvrir la musique");
        var poch = el("span", "poch", ouvre);
        var tx = el("span", "tx", ouvre), ti = el("span", "ti", tx), ar = el("span", "ar", tx);
        var barre = el("span", "prog", tx), rempli = el("b", "", barre);
        barre.hidden = true;
        var pp = el("button", "pp cercle", n), sv = el("button", "sv cercle", n); pp.type = sv.type = "button";
        toileTrait("suivant", sv); sv.setAttribute("aria-label", "Morceau suivant");
        var etat = null, vuPoch = null, tic = null;
        ouvre.addEventListener("click", ouvrir);
        function avance() {
          if (!etat || typeof etat.duree !== "number" || etat.duree <= 0 || typeof etat.position !== "number") { barre.hidden = true; return; }
          var pos = etat.position + (etat.etat === "lecture" ? (Date.now() - etat.vuA) / 1000 : 0);
          barre.hidden = false; rempli.style.transform = "scaleX(" + Math.max(0, Math.min(1, pos / etat.duree)).toFixed(4) + ")";
        }
        function dessiner(e) {
          etat = Object.assign({}, e, { vuA: Date.now() });
          ti.textContent = piecesTexte(e.titre || "Sans titre", 120);
          // « Un groupe · Enceinte du salon », avec ce que le lecteur donne.
          ar.textContent = [piecesTexte(e.artiste || "", 80), typeof e.nom === "string" && e.nom ? piecesNomLecteur(e.nom) : ""].filter(Boolean).join(" · ");
          var url = e.pochette ? base() + "/pochette?lecteur=" + encodeURIComponent(e.lecteur || "") + "&v=" + encodeURIComponent(e.pochette) : "";
          if (url !== vuPoch) {
            vuPoch = url;
            var neuf = pochette(null, url, "note");
            ouvre.replaceChild(neuf, poch); poch = neuf;
          }
          pp.innerHTML = toileTraitSvg(e.etat === "lecture" ? "pause" : "lecture");
          pp.dataset.icone = e.etat === "lecture" ? "pause" : "lecture";
          pp.setAttribute("aria-label", e.etat === "lecture" ? "Pause" : "Lecture");
          avance(); clearInterval(tic); tic = setInterval(avance, 1000);
        }
        function recu(e) {
          var joue = !!e && (e.etat === "lecture" || e.etat === "pause");
          if (typeof montrer === "function") montrer(joue, true);
          if (joue) dessiner(e);
        }
        function lire() {
          if (toile.mode !== "veille" || b2.ouvert()) return;
          o.demander("/toile/musique").then(function (j) { recu(j && j.etat); }, function (s) {
            // Pas réglée, pas permise, ou un site d'avant : ni mini-lecteur ni raccourci « Musique ».
            if (typeof montrer === "function") montrer(false, !(s === 403 || s === 404 || s === 503));
          });
        }
        function commander(c) {
          var corps = { commande: c };
          if (etat && etat.lecteur) corps.lecteur = etat.lecteur;
          o.poster("/toile/musique/commande", corps).then(function (r) { if (r && r.etat) recu(r.etat); else lire(); }, function (err) { ar.textContent = pourquoi(err); });
        }
        pp.addEventListener("click", function () { commander("basculer"); });
        sv.addEventListener("click", function () { commander("suivant"); });
        setInterval(lire, 5000);
        lire();
        return n;
      });
    }
    // Le panneau du son : « Musique » y mène aussi.
    if (toile.son && toile.son.panneau) {
      var basSon = toile.son.panneau.querySelector(".bas");
      if (basSon) {
        var bm = el("button", "musique", null, "Musique"); bm.type = "button";
        basSon.insertBefore(bm, basSon.lastChild);
        bm.addEventListener("click", ouvrir);
      }
    }
    var api = { ouvrir: ouvrir };
    window.IgorToileMusique = api;
    return api;
  }
