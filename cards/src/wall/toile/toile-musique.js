  // ----- la Musique du mur, au doigt (réparation du 13 décembre 2026) -----
  // Jusqu'ici la musique ne s'ouvrait que par une phrase dite à Igor. Un écran « Musique », posé comme le Bureau
  // et les Pages (toile-b2.js, jamais sur la barre du bas), s'ouvre du doigt depuis : le mini-lecteur de l'accueil
  // (ou le raccourci « Musique » quand rien ne joue), la pièce musique (« Ouvrir la musique ») et la page Son.
  // Il montre (croquis 193) : la pochette et son disque, le titre, l'avancement (glisser place dans le morceau), cinq
  // commandes, la suite ; plus bas, l'enceinte visée, le volume, jouer aussi sur ; un champ « Chercher un titre, un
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
    // La page (croquis 193) : la pochette et son disque, le titre, l'avancement, cinq gros boutons.
    ".ecran-b2.musique-b2 > .entete, .ecran-b2.musique-b2 > .bas:empty { display: none; } .ecran-b2.musique-b2 > .corps { padding: 0; display: block; } .ecran-b2.musique-b2 .ob .bloc { padding: 24px 30px; } .ecran-b2.musique-b2 .ob .bloc > .t { font-size: 18px; } .ecran-b2.musique-b2 .ob .piece-b2 { min-height: 0; }",
    ".musique-b2 .pochette-m { position: absolute; left: 190px; top: 190px; width: 700px; height: 680px; } .musique-b2 .pochette-m .pd { position: absolute; left: 0; top: 20px; width: 620px; height: 620px; border-radius: 34px; z-index: 1; overflow: hidden; background: radial-gradient(60% 55% at 72% 24%,#ffcf8a,transparent 62%),radial-gradient(70% 70% at 18% 84%,#4a2f8f,transparent 70%),linear-gradient(160deg,#c2556e,#40275f); box-shadow: 0 50px 90px rgba(0,0,0,.6),0 0 140px rgba(160,100,220,.28); } .musique-b2 .pochette-m .pd img { width: 100%; height: 100%; object-fit: cover; display: block; }",
    ".musique-b2 .pochette-m .disc { position: absolute; right: -30px; top: 60px; width: 540px; height: 540px; border-radius: 50%; background: radial-gradient(circle,#c2556e 0 13%,#0c0c0c 13.4% 15%,transparent 15%),conic-gradient(from 20deg,rgba(255,255,255,.16),transparent 12%,transparent 38%,rgba(255,255,255,.13) 48%,transparent 60%,transparent 88%,rgba(255,255,255,.16)),repeating-radial-gradient(circle,#0f0f0f 0 5px,#262626 6px 8px); box-shadow: 0 30px 60px rgba(0,0,0,.5); }",
    ".musique-b2 .titre-m { position: absolute; left: 48px; right: 48px; top: 900px; text-align: center; } .musique-b2 .ob-titre { font: 300 58px/70px var(--t-font); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .musique-b2 .titre-m .dim { font-size: 28px; line-height: 34px; margin-top: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".musique-b2 .avance { padding: 0 20px; } .musique-b2 .avance .cur { margin-top: 14px; } .musique-b2 .alerte-m:empty { display: none; } .musique-b2 .avance.sans { visibility: hidden; height: 0; margin: 0 0 -20px; } .musique-b2 .avance .temps { display: flex; justify-content: space-between; font-size: 23px; margin-top: 14px; color: #a29c92; }",
    ".musique-b2 .cmd-m { display: flex; align-items: center; justify-content: center; gap: 34px; margin: 4px 0; } .musique-b2 .rd { width: 104px; height: 104px; min-width: 0; padding: 0; border-radius: 50%; display: grid; place-items: center; " + MATIERE.rond + " } .musique-b2 .rd svg.i-t { width: 42px; height: 42px; } .musique-b2 .rd.on { color: rgb(183,156,240); } .musique-b2 .rd.gd { width: 144px; height: 144px; color: #17111f; background: linear-gradient(145deg,#d3bff5,#9f7fe0); } .musique-b2 .rd.gd svg.i-t { width: 62px; height: 62px; }",
    ".musique-b2 .volume-m .cur { margin: 14px 0 12px; } .musique-b2 .volume-m > h3 { display: flex; justify-content: space-between; } .musique-b2 .volume-m > h3 b { font-size: 24px; color: #c9c3b8; letter-spacing: 0; }"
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
      var page = toileObjet(e.corps, "Musique", 1070, "120,70,150"), dit = "", ditErr = false, enceinte = "";
      // La tête dit l'enceinte ; un refus ou une panne passe devant, jusqu'à la relecture suivante qui aboutit.
      function dire(t, err) { dit = t || ""; ditErr = !!err; page.etat.textContent = dit || enceinte; page.etat.classList.toggle("err", ditErr); }
      var alerte = el("div", "alerte-m", page.bas);
      // ----- ce qui joue -----
      var pm = el("div", "pochette-m", page.haut), pd = el("div", "pd", pm); el("div", "disc", pm);
      var tm = el("div", "titre-m", page.haut), titre = el("div", "ob-titre", tm), sous = el("div", "dim", tm);
      var etat = null, vuA = 0, vuPoch = "", vise = null;
      function ou() { return !etat || typeof etat.position !== "number" ? null : Math.min(etat.duree || Infinity, etat.position + (etat.etat === "lecture" ? (Date.now() - vuA) / 1000 : 0)); }
      function duree(s) { s = Math.floor(s); return Math.floor(s / 60) + ":" + pad(s % 60); }
      function commander(c, valeur) {
        var corps = { commande: c };
        if (vise) corps.lecteur = vise;
        if (valeur != null) corps.valeur = valeur;
        o.poster("/toile/musique/commande", corps).then(function (r) { if (!ici()) return; if (r && r.etat) { dire(""); recevoir(r.etat); } if (/^(suivant|precedent)$/.test(c)) setTimeout(lire, 1200); }, function (err) { if (ici()) { dire(pourquoi(err), true); avancer(); } });
      }
      var av = el("div", "avance", page.bas);
      var barre = toileCurseur(av, "Où en est le morceau", OBJET_VIOLET, {
        sur: function (v) { t0.textContent = duree(v * etat.duree); },
        fin: function (v) { commander("position", Math.round(v * etat.duree)); },
        rendu: function () { avancer(); }
      });
      var temps = el("div", "temps num", av), t0 = el("span", "", temps), t1 = el("span", "", temps);
      function avancer() {
        var p = ou(), la = p != null && etat.duree > 0 && (etat.etat === "lecture" || etat.etat === "pause");
        av.classList.toggle("sans", !la);
        if (!la || barre.tient()) return;
        barre.poser(p / etat.duree); t0.textContent = duree(p); t1.textContent = duree(etat.duree);
      }
      var cmd = el("div", "cmd-m", page.bas), ronds = {};
      [["aleatoire"], ["precedent", "Précédent"], ["basculer"], ["suivant", "Suivant"], ["repetition"]].forEach(function (x) {
        var b = o.bouton(cmd, "", function () { commander(x[0]); }, "rd" + (x[0] === "basculer" ? " gd" : ""));
        ronds[x[0]] = b; if (x[1]) { toileTrait(x[0], b); b.setAttribute("aria-label", x[1]); }
      });
      function rond(n, icone, label, on) {
        var b = ronds[n];
        if (b.dataset.icone !== icone) { b.replaceChildren(); toileTrait(icone, b); b.dataset.icone = icone; }
        b.setAttribute("aria-label", label); b.classList.toggle("on", !!on); if (n !== "basculer") b.setAttribute("aria-pressed", on ? "true" : "false");
      }
      var suite = toileObjetCarte(page.bas, "À suivre", "suite-m");
      var bloc = function (t, cls) { var x = el("div", "bloc" + (cls ? " " + cls : ""), page.suite); el("div", "t", x, t); return x; };
      var ench = bloc("Où l'écouter"), enceintes = el("div", "puces-b2", ench);
      var vol = toileObjetCarte(page.suite, "Volume de la musique", "volume-m"), volTx = el("b", "num", vol.firstChild);
      var volume = toileCurseur(vol, "Volume de la musique", OBJET_VIOLET, {
        sur: function (v) { volTx.textContent = Math.round(v * 100) + " %"; },
        fin: function (v) { commander("volume", Math.round(v * 100)); },
        rendu: function () { recevoir(etat); }
      });
      var zoneGroupe = el("div", "", page.suite), vuGroupe = "";
      zoneGroupe.hidden = true;
      function recevoir(x) {
        etat = x || {}; vuA = Date.now();
        var joue = etat.etat === "lecture" || etat.etat === "pause";
        titre.textContent = joue ? piecesTexte(etat.titre || "Sans titre", 120) : etat.etat === "indisponible" ? "Enceinte indisponible" : "Rien ne joue";
        sous.textContent = joue ? [piecesTexte(etat.artiste || "", 80), piecesTexte(etat.album || "", 80)].filter(Boolean).join(" · ") : "";
        enceinte = etat.nom ? piecesNomLecteur(etat.nom) : ""; if (!dit) dire("");
        // Sans pochette : les couleurs du croquis, rien d'écrit dessus.
        var url = joue && etat.pochette ? base() + "/pochette?lecteur=" + encodeURIComponent(etat.lecteur || vise || "") + "&v=" + encodeURIComponent(etat.pochette) : "";
        if (url !== vuPoch) { vuPoch = url; pd.replaceChildren(); if (url) { var i = el("img", "", pd); i.alt = ""; i.src = url; i.addEventListener("error", function () { i.remove(); }); } }
        var lit = etat.etat === "lecture", rep = etat.repetition;
        rond("basculer", lit ? "pause" : "lecture", lit ? "Pause" : "Lecture");
        rond("aleatoire", "aleatoire", etat.aleatoire ? "Aléatoire : allumé" : "Aléatoire : éteint", etat.aleatoire);
        rond("repetition", rep === "one" ? "repetitionUn" : "repetition", rep === "one" ? "Boucle : ce titre" : rep === "all" ? "Boucle : toute la file" : "Boucle : éteinte", rep === "one" || rep === "all");
        vol.hidden = typeof etat.volume !== "number";
        if (!vol.hidden && !volume.tient()) { volume.poser(etat.volume / 100); volTx.textContent = Math.round(etat.volume) + " %"; }
        avancer();
      }
      function lire() {
        o.demander("/toile/musique" + (cible ? "?lecteur=" + encodeURIComponent(cible) : "")).then(function (j) {
          if (!ici()) return;
          toilePanneOter(alerte); dire("");
          var tous = Array.isArray(j.lecteurs) ? j.lecteurs.slice(0, 12) : [];
          vise = cible || j.lecteur || null;
          recevoir(j.etat);
          enceintes.replaceChildren();
          ench.hidden = tous.length < 2;
          tous.forEach(function (x) {
            var b = o.bouton(enceintes, piecesNomLecteur(x.nom), function () { cible = x.lecteur; lire(); }, x.lecteur === vise ? "on" : "");
            b.setAttribute("aria-pressed", x.lecteur === vise ? "true" : "false");
          });
          while (suite.children[1]) suite.children[1].remove();
          var apres = ((j.file && j.file.suivants) || []).filter(function (x) { return x && x.nom; }).slice(0, 6);
          suite.hidden = !apres.length;
          apres.forEach(function (x) { toileObjetLigne(suite, { titre: piecesTexte(x.nom, 80), sous: piecesTexte(x.artiste || "", 60), valeur: x.duree > 0 ? duree(x.duree) : null }); });
          // Les enceintes à jouer ensemble (la pièce `enceintes`), quand il y en a plusieurs ; refaite seulement si elles changent.
          var liste = tous.filter(function (x) { return x.lecteur === vise; }).concat(tous.filter(function (x) { return x.lecteur !== vise; })), cle = JSON.stringify(liste);
          if (cle !== vuGroupe) {
            vuGroupe = cle; zoneGroupe.replaceChildren(); zoneGroupe.hidden = tous.length < 2;
            if (tous.length > 1) {
              var groupe = el("div", "bloc", zoneGroupe); el("div", "t", groupe, "Jouer aussi sur");
              var pg = fabriquerPiece({ type: "enceintes", sorte: "native", donnees: { lecteurs: liste } }, null, toile.contexte());
              pg.classList.add("piece-b2"); groupe.appendChild(pg);
            }
          }
        }, function (s) {
          if (!ici()) return;
          if (s === 403 || s === 503) dire(s === 403 ? "La musique n'est pas permise sur ce mur." : PIECES_MUSIQUE_NON_REGLEE, true);
          else toilePanne(alerte, lire, "La musique ne répond pas");
        });
      }
      suite.hidden = ench.hidden = vol.hidden = true; av.classList.add("sans");
      var secondes = 0, tic = setInterval(function () { if (!ecran.isConnected) { clearInterval(tic); return; } avancer(); if (++secondes % 5 === 0 && !document.hidden) lire(); }, 1000);
      // Chercher.
      var cherche = bloc("Chercher un titre, un artiste, une radio");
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
      var biblio = bloc("Bibliothèque");
      var pb = fabriquerPiece({ type: "bibliotheque", sorte: "native", donnees: {} }, null, toile.contexte());
      pb.classList.add("piece-b2");
      biblio.appendChild(pb);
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
    var api = { ouvrir: ouvrir };
    window.IgorToileMusique = api;
    return api;
  }
