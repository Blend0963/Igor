  // ----- B2 sur la toile du mur : Bureau, Pages (le mode lecture), mini-lecteur de musique -----
  // Conception du 12 décembre 2026 (croquis 130, 131, 132). Trois écrans posés par-dessus la vue (jamais
  // sur la barre du bas, qui garde « Accueil ») :
  //  - Bureau (variante A, « colonne du jour ») : prochain rendez-vous et « Ouvrir le lien sur l'ordinateur »,
  //    l'agenda du jour, la liste « Travail », la séance (25/5), la réunion (notes Action/Décision), ce qui
  //    joue, ce qui vient de l'ordinateur ; en bas : Dicter une note, Vers l'ordinateur, Séance, Quitter Bureau ;
  //  - Pages : épinglées, favoris, récentes, pages de l'administrateur (ouvertes dans le vrai navigateur),
  //    une adresse ou « cherche-moi… » (recherche sur le web, plafonnée par le site) ;
  //  - la lecture d'une page, servie par le site (texte et images relayées), avec son bandeau en bas :
  //    Retour, Lire, Résumer, Au téléphone, Sur l'ordinateur, Taille, Fermer.
  // Tout texte passe par el() (textContent) ; aucune adresse d'image venue d'ailleurs : seulement les
  // identifiants du relais du site. B1 branche son interrupteur Maison/Travail sur window.IgorToileB2.
  var TOILE_B2_CSS = [
    ".ecran-b2 { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); z-index: 110; background: var(--t-fond); display: flex; flex-direction: column; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; animation: fondu 0.2s both; --igor-zoom: 2; }",
    ".ecran-b2 .entete { flex: none; display: flex; align-items: center; gap: 18px; padding: 22px 40px 12px; min-height: 104px; }",
    ".ecran-b2 .entete .nom { font-size: 40px; font-weight: 600; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".ecran-b2 .entete .dit { color: var(--t-dim); font-size: 24px; }",
    ".ecran-b2 .corps { flex: 1 0 auto; min-height: 0; overflow: visible; padding: 8px 40px 24px; display: flex; flex-direction: column; gap: 20px; touch-action: pan-y; }",
    ".ecran-b2 .bloc { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 24px; padding: 22px 28px; display: flex; flex-direction: column; gap: 14px; }",
    ".ecran-b2 .bloc > .t { color: var(--t-dim); font-size: 24px; letter-spacing: 0.04em; }",
    ".ecran-b2 .grand { font-size: 36px; line-height: 1.25; }",
    ".ecran-b2 .moyen { font-size: 28px; color: var(--t-dim); }",
    ".ecran-b2 .rangee { display: flex; flex-wrap: wrap; gap: 14px; }",
    ".ecran-b2 .rangee button, .ecran-b2 .bas button { font-size: 28px; padding: 0 30px; min-height: 88px; border-radius: 44px; }",
    ".ecran-b2 button.fort { " + TOILE_CHOISI + " }",
    ".ecran-b2 .non-lisible { align-items: flex-start; gap: 18px; padding: 30px 28px; }",
    ".ecran-b2 .bas { flex: none; display: flex; flex-wrap: wrap; gap: 12px; padding: 14px 24px; border-top: 1px solid var(--t-line); }",
    ".ecran-b2 .bas button { flex: 1 1 auto; padding: 0 22px; }",
    ".ecran-b2 .piece-b2 { min-height: 120px; }",
    ".ecran-b2 .chrono { font-family: var(--t-num); font-size: 72px; }",
    ".ecran-b2 .chrono.pause { color: var(--t-green); }",
    ".ecran-b2 .liste-b2 { display: flex; flex-direction: column; }",
    ".ecran-b2 .liste-b2 button { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; text-align: left; background: transparent; border-radius: 0; border-bottom: 1px solid var(--t-line); padding: 18px 4px; min-height: 88px; font-size: 30px; }",
    ".ecran-b2 .liste-b2 button span { color: var(--t-dim); font-size: 22px; }",
    ".ecran-b2 .liste-b2 .vide { color: var(--t-mute); font-size: 26px; padding: 12px 0; }",
    ".ecran-b2 .saisie { display: flex; gap: 14px; align-items: stretch; }",
    ".ecran-b2 .saisie button { flex: none; min-width: 150px; min-height: 96px; padding: 0 26px; font-size: 28px; border-radius: 16px; }",
    ".ecran-b2 .saisie textarea { flex: 1; font: inherit; font-size: 30px; color: var(--t-fg); background: var(--t-card2); border: 2px solid var(--t-line); border-radius: 16px; padding: 14px 18px; min-height: 96px; resize: none; outline: none; user-select: text; -webkit-user-select: text; }",
    ".ecran-b2 .etat-b2 { color: var(--t-dim); font-size: 24px; min-height: 30px; }",
    ".ecran-b2 .etat-b2.err { color: var(--t-amber); }",
    ".ecran-b2 .note-r { font-size: 26px; } .ecran-b2 .note-r b { color: var(--t-amber); font-weight: 600; }",
    // La lecture.
    ".lecture-b2 .corps { --taille: 32px; font-size: var(--taille); line-height: 1.5; user-select: text; -webkit-user-select: text; }",
    ".lecture-b2 .site { color: var(--t-mute); font-size: 22px; }",
    ".lecture-b2 h1, .lecture-b2 h2, .lecture-b2 h3 { margin: 0.4em 0 0.2em; line-height: 1.2; }",
    ".lecture-b2 h1 { font-size: 1.5em; } .lecture-b2 h2 { font-size: 1.25em; } .lecture-b2 h3 { font-size: 1.1em; }",
    ".lecture-b2 p { margin: 0 0 0.7em; } .lecture-b2 p.puce::before { content: '• '; color: var(--t-dim); }",
    ".lecture-b2 p.citation { border-left: 4px solid var(--t-line); padding-left: 18px; color: var(--t-dim); }",
    ".lecture-b2 .lien { color: var(--t-blue); text-decoration: underline; cursor: pointer; }",
    ".lecture-b2 img { max-width: 100%; max-height: 900px; object-fit: contain; border-radius: 16px; display: block; margin: 8px 0 16px; }",
    ".lecture-b2 .resume { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 20px; padding: 18px 24px; font-size: 0.9em; }",
    // La musique seule sur la toile prend toute la hauteur (croquis 132, A : la grande pochette).
    ".pile .piece[data-type=musique]:only-child { flex: 1 1 auto; }",
    // Le mini-lecteur, en tête du panneau du son.
    ".mini-b2 { min-height: 0; --igor-zoom: 2; }",
    ".mini-b2[hidden] { display: none; }"
  ].join("\n");

  var B2_PAS_HTTPS = "Seules les adresses en https s'ouvrent ici (https://…).";
  function toileB2(toile) {
    var r = toile.r;
    el("style", "", r, TOILE_B2_CSS);
    var api = function () { return toile.api; };
    var ecran = null, minuteries = [], quoi = null;

    // ----- ce que les pièces savent faire en plus, ici -----
    var contexteDeBase = toile.contexte.bind(toile);
    toile.contexte = function () {
      var c = contexteDeBase();
      c.musique = api() + "/toile/musique";
      c.toile = api() + "/toile";
      c.lien = function (url) { return ouvrirSurOrdinateur(url); };
      c.lirePage = function (url) { ouvrirPage(url); };
      // L'écran Musique du mur (toile-musique.js) : la pièce musique y mène (« Ouvrir la musique »).
      c.ouvrirMusique = function () { if (window.IgorToileMusique) window.IgorToileMusique.ouvrir(); };
      return c;
    };
    // Le plan d'Igor peut demander un écran (« Igor, je travaille » / « j'ai fini »).
    var afficherDeBase = toile.afficherPlan.bind(toile);
    toile.afficherPlan = function (plan, question) {
      afficherDeBase(plan, question);
      // Une réponse d'Igor se voit toujours : le Bureau, les Pages, la lecture ou la Musique se ferment devant
      // elle, sauf quand le plan vise le Bureau (« Igor, je travaille »).
      if (plan && plan.ecran === "bureau") ouvrirBureau(false);
      else if (quoi) fermer();
      if (plan && (plan.ecran === "bureau" || plan.ecran === "maison")) travailConnu(plan.ecran === "bureau");
    };
    // Verrou ou alarme : rien de B2 ne reste à l'écran.
    var montrerDeBase = toile.montrerMode.bind(toile);
    toile.montrerMode = function (m) {
      if (m === "verrou" || m === "alarme") fermer();
      montrerDeBase(m);
    };

    // Le mode Travail du site, tel que le mur le connaît : la bascule de l'accueil le montre (toile-accueil.js).
    function travailConnu(oui) { if (toile.veille && toile.veille.travail) toile.veille.travail(!!oui); }
    function demander(chemin) {
      return toile.demander_(api() + chemin).then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); });
    }
    function poster(chemin, corps) {
      return toile.poster(api() + chemin, corps).then(function (x) {
        return x.json().catch(function () { return {}; }).then(function (j) { return x.ok ? j : Promise.reject((j && j.error) || x.status); });
      });
    }
    function fermer() {
      minuteries.forEach(clearInterval); minuteries = [];
      if (ecran) ecran.remove();
      ecran = null; quoi = null;
      if (window.speechSynthesis) try { window.speechSynthesis.cancel(); } catch (e) { /* rien */ }
    }
    function nouvelEcran(sorte, titre, classe) {
      fermer();
      toile.fermerTout();
      quoi = sorte;
      ecran = el("div", "ecran-b2" + (classe ? " " + classe : ""), r);
      var t = el("div", "entete", ecran);
      var nom = el("div", "nom", t, titre);
      var dit = el("div", "dit", t, "");
      var corps = el("div", "corps", ecran);
      var bas = el("div", "bas", ecran);
      return { ecran: ecran, nom: nom, dit: dit, corps: corps, bas: bas };
    }
    function bouton(parent, texte, action, cls) {
      var b = el("button", cls || "", parent, texte);
      b.type = "button";
      b.addEventListener("click", action);
      return b;
    }
    function etat(parent) {
      var e = el("div", "etat-b2", parent, "");
      return function (t, err) { e.textContent = t || ""; e.className = "etat-b2" + (err ? " err" : ""); };
    }
    function ouvrirSurOrdinateur(url) {
      return poster("/toile/pages/ouvrir", { url: String(url) }).then(function (j) {
        return j.envoye ? "Ouvert sur l'ordinateur." : "L'ordinateur du mur ne répond pas.";
      }, function (err) { return err === "privee" ? "Cette adresse est privée : elle ne s'ouvre pas d'ici (seulement depuis les pages d'administration)." : "Impossible d'ouvrir cette page."; });
    }
    // Une saisie au clavier flottant du mur (clavier.js), avec son bouton.
    function saisie(parent, invite, libelle, action) {
      var s = el("div", "saisie", parent);
      s.setAttribute("data-clavier-zone", "");
      var champ = el("textarea", "", s);
      champ.setAttribute("inputmode", "none");
      champ.setAttribute("maxlength", "2000");
      champ.setAttribute("rows", "2");
      champ.setAttribute("aria-label", invite);
      champ.placeholder = invite;
      champ.addEventListener("pointerdown", function () { ouvrirClavier(champ); });
      var go = function () { var v = String(champ.value || "").trim(); if (v) action(v, function () { champ.value = ""; }); };
      champ.addEventListener("valider", go);
      bouton(s, libelle, go, "fort");
      return champ;
    }
    function piece(parent, type, donnees, titre) {
      var p = fabriquerPiece({ type: type, sorte: "native", titre: titre, donnees: donnees || {} }, null, toile.contexte());
      p.classList.add("piece-b2");
      parent.appendChild(p);
      return p;
    }

    // ===== le Bureau =====
    function ouvrirBureau(parLaMain) {
      var e = nouvelEcran("bureau", "Bureau");
      var dire = etat(e.corps);
      var alerte = el("div", "", e.corps);
      var prochain = el("div", "bloc", e.corps);
      var seance = el("div", "bloc", e.corps);
      var reunion = el("div", "bloc", e.corps);
      var jour = el("div", "bloc", e.corps);
      var taches = el("div", "bloc", e.corps);
      var joue = el("div", "bloc", e.corps);
      var venu = el("div", "bloc", e.corps);
      var saisieBas = el("div", "bloc", e.corps); saisieBas.hidden = true;
      var dernier = null, finA = 0;

      function dessiner(b) {
        dernier = b;
        toilePanneOter(alerte);
        travailConnu(b.actif);
        var pannes = Array.isArray(b.pannes) ? b.pannes : [];
        e.dit.textContent = b.actif ? "Ne pas déranger" + (b.retenues ? " · " + b.retenues + " annonce" + (b.retenues > 1 ? "s" : "") + " gardée" + (b.retenues > 1 ? "s" : "") : "") : "";
        // Le prochain rendez-vous.
        prochain.replaceChildren();
        el("div", "t", prochain, "Prochain rendez-vous");
        var ev = b.agenda && Array.isArray(b.agenda.evenements) ? b.agenda.evenements : [];
        var p = ev.filter(function (x) { return !x.passe && !x.journee; })[0];
        if (p) {
          el("div", "grand", prochain, piecesTexte(p.debut, 5) + " · " + piecesTexte(p.titre, 120));
          if (p.lieu) el("div", "moyen", prochain, piecesTexte(p.lieu, 80));
          if (p.lien) {
            var rg = el("div", "rangee", prochain);
            bouton(rg, "Ouvrir le lien sur l'ordinateur", function () { ouvrirSurOrdinateur(p.lien).then(function (t) { dire(t); }); }, "fort");
          }
        } else if (pannes.indexOf("agenda") < 0) el("div", "moyen", prochain, "Rien d'autre aujourd'hui.");
        else toilePanne(prochain, relire, "L'agenda ne répond pas");
        // La séance.
        seance.replaceChildren();
        el("div", "t", seance, "Séance de concentration");
        var s = b.seance;
        if (s) {
          finA = Date.now() + s.resteS * 1000;
          var ch = el("div", "chrono" + (s.phase === "pause" ? " pause" : ""), seance, "");
          ch.dataset.chrono = "1";
          el("div", "moyen", seance, (s.phase === "pause" ? "Pause" : "Travail") + " · séance " + s.numero + " · " + s.travail + "/" + s.pause + " min");
          var rs = el("div", "rangee", seance);
          bouton(rs, "Arrêter la séance", function () { poster("/toile/bureau/seance", { action: "fin" }).then(relire, function () { dire("La séance n'a pas pu s'arrêter.", true); }); });
          tic();
        } else {
          finA = 0;
          var rd = el("div", "rangee", seance);
          [[25, 5], [50, 10], [15, 3]].forEach(function (c) {
            bouton(rd, c[0] + " / " + c[1], function () { poster("/toile/bureau/seance", { action: "debut", travail: c[0], pause: c[1] }).then(relire, function () { dire("La séance n'a pas pu commencer.", true); }); });
          });
          el("div", "moyen", seance, "La fin d'une phase est muette : l'écran seul la montre.");
        }
        // La réunion.
        reunion.replaceChildren();
        el("div", "t", reunion, "Réunion");
        if (b.reunion) {
          el("div", "moyen", reunion, "Igor n'écoute pas : vos notes sont horodatées. Commencez par « Action » ou « Décision ».");
          (b.reunion.notes || []).slice(-6).forEach(function (n) {
            var l = el("div", "note-r", reunion);
            var h = new Date(n.a);
            el("b", "", l, String(h.getHours()).padStart(2, "0") + ":" + String(h.getMinutes()).padStart(2, "0") + (n.sorte !== "note" ? " " + (n.sorte === "action" ? "Action" : "Décision") : "") + " ");
            l.appendChild(document.createTextNode(piecesTexte(n.texte, 300)));
          });
          saisie(reunion, "Une note de réunion", "Noter", function (v, vider) {
            poster("/toile/bureau/note", { texte: v }).then(function () { vider(); relire(); }, function () { dire("La note n'est pas passée.", true); });
          });
          var rf = el("div", "rangee", reunion);
          bouton(rf, "Finir la réunion", function () {
            poster("/toile/bureau/reunion", { action: "fin" }).then(function (j) {
              var a = (j.actions || []).length, d = (j.decisions || []).length;
              dire("Réunion finie : " + a + " action" + (a > 1 ? "s" : "") + ", " + d + " décision" + (d > 1 ? "s" : "") + (j.note ? ", compte rendu dans vos notes." : "."));
              dessiner(Object.assign({}, dernier, j, { reunion: null }));
              if (a) {
                var la = el("div", "bloc", e.corps);
                e.corps.insertBefore(la, prochain);
                el("div", "t", la, "Actions de la réunion");
                j.actions.forEach(function (n) { el("div", "note-r", la, "• " + piecesTexte(n.texte, 300)); });
              }
            }, function () { dire("La réunion n'a pas pu se finir.", true); });
          }, "fort");
        } else {
          var rr = el("div", "rangee", reunion);
          bouton(rr, "Commencer une réunion", function () { poster("/toile/bureau/reunion", { action: "debut" }).then(relire, function () { dire("La réunion n'a pas pu commencer.", true); }); });
        }
        // L'agenda du jour et la liste « Travail ».
        jour.replaceChildren(); el("div", "t", jour, "Aujourd'hui");
        if (pannes.indexOf("agenda") >= 0) toilePanne(jour, relire, "L'agenda ne répond pas");
        else piece(jour, "agenda", b.agenda || { evenements: [] }, "Agenda");
        taches.replaceChildren(); el("div", "t", taches, b.taches ? piecesTexte(b.taches.nom, 60) : "Travail");
        var ctxT = toile.contexte();
        ctxT.cocher = function (liste, ligne, coche) {
          return poster("/toile/bureau/tache", { ligne: ligne, coche: coche }).then(function () { return true; }, function () { dire("La tâche n'a pas pu changer.", true); return false; });
        };
        // Pas encore de liste « Travail » : un bouton la crée (une note-liste, ouverte à Igor en ajout).
        ctxT.creerListe = function () {
          return poster("/toile/bureau/liste", {}).then(function (b2) { if (quoi === "bureau") dessiner(b2); return true; }, function (err) {
            dire(err === "non_reglee" ? "Les notes ne sont pas réglées : la liste ne peut pas être créée." : "La liste n'a pas pu être créée.", true);
            return false;
          });
        };
        if (pannes.indexOf("taches") >= 0) { toilePanne(taches, relire, "Les listes ne répondent pas"); return; }
        var pt = fabriquerPiece({ type: "taches", sorte: "native", donnees: b.taches ? { liste: b.taches.liste, nom: b.taches.nom, elements: b.taches.elements } : { liste: null, nom: "Travail", elements: [] } }, null, ctxT);
        pt.classList.add("piece-b2");
        taches.appendChild(pt);
      }
      function tic() {
        if (!ecran || quoi !== "bureau") return;
        var c = ecran.querySelector("[data-chrono]");
        if (!c || !finA) return;
        var s = Math.max(0, Math.round((finA - Date.now()) / 1000));
        c.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
        if (s === 0) setTimeout(relire, 1500);
      }
      function relire() {
        demander("/toile/bureau").then(function (b) { if (quoi === "bureau") dessiner(b); }, bureauEnPanne);
      }
      // « En panne » n'est pas « vide » : le bandeau commun en tête, avec « Réessayer ».
      function bureauEnPanne(s) {
        if (quoi !== "bureau") return;
        if (s === 403) { dire("Le Bureau n'est pas permis sur ce mur.", true); return; }
        toilePanne(alerte, relire, "Le Bureau ne répond pas");
      }
      function lirePont() {
        demander("/toile/pont").then(function (j) {
          venu.replaceChildren(); venu.hidden = false;
          el("div", "t", venu, "Venu de l'ordinateur");
          var l = el("div", "liste-b2", venu);
          var els = Array.isArray(j.elements) ? j.elements.slice(0, 6) : [];
          if (!els.length) el("div", "vide", l, "Rien pour l'instant. Déposez sur la page « Pont » du site.");
          els.forEach(function (x) {
            if (x.sorte === "fichier") {
              var i = el("img", "", l); i.alt = piecesTexte(x.nom || "image", 80); i.src = api() + "/toile/pont/" + encodeURIComponent(x.id) + "/fichier";
              i.style.maxWidth = "100%"; i.style.borderRadius = "16px";
              return;
            }
            var t = piecesTexte(x.texte, 300);
            var b = bouton(l, t, function () {
              if (x.sorte === "lien" && /^https:\/\//.test(String(x.texte))) ouvrirPage(String(x.texte));
            });
            el("span", "", b, x.sorte === "lien" ? "Lien · toucher pour le lire" : "Texte");
          });
        }, function (s) {
          // Pas permis ici : rien à montrer. En panne : le dire, au lieu de cacher le bloc.
          if (s === 403) { venu.hidden = true; return; }
          venu.replaceChildren(); venu.hidden = false;
          el("div", "t", venu, "Venu de l'ordinateur");
          toilePanne(venu, lirePont, "Le pont ne répond pas");
        });
      }
      // Ce qui joue (le mini-lecteur, version compacte).
      el("div", "t", joue, "Ce qui joue");
      piece(joue, "musique", {}, "Musique");
      // En bas.
      var montrerSaisie = function (invite, libelle, action) {
        saisieBas.hidden = false; saisieBas.replaceChildren();
        el("div", "t", saisieBas, invite);
        var champ = saisie(saisieBas, invite, libelle, function (v, vider) { action(v, function () { vider(); saisieBas.hidden = true; }); });
        e.corps.insertBefore(saisieBas, e.corps.firstChild.nextSibling);
        e.corps.scrollTop = 0;
        ouvrirClavier(champ);
      };
      bouton(e.bas, "Dicter une note", function () {
        montrerSaisie("Une note (gardée fermée à Igor)", "Garder", function (v, fini) {
          poster("/toile/bureau/note", { texte: v }).then(function () { fini(); dire("Note gardée."); relire(); }, function () { dire("La note n'a pas pu être gardée.", true); });
        });
      });
      bouton(e.bas, "Vers l'ordinateur", function () {
        montrerSaisie("Un texte ou un lien pour l'ordinateur (page « Pont » du site)", "Envoyer", function (v, fini) {
          poster("/toile/pont", { texte: v }).then(function () { fini(); dire("Posé sur le pont : ouvrez la page « Pont » sur l'ordinateur."); }, function () { dire("Le pont n'a pas pris ce texte.", true); });
        });
      });
      bouton(e.bas, "Séance", function () { e.corps.scrollTop = seance.offsetTop - 20; });
      bouton(e.bas, "Quitter Bureau", function () {
        // Un échec se dit : l'écran ne se ferme pas en laissant croire que le mode Travail est quitté.
        poster("/toile/bureau", { actif: false }).then(function () { travailConnu(false); fermer(); }, function () {
          dire("Le Bureau n'a pas pu être quitté : la maison ne répond pas. « Accueil » ferme cet écran sans quitter le mode Travail.", true);
          e.corps.scrollTop = 0;
        });
      }, "fort");

      (parLaMain ? poster("/toile/bureau", { actif: true }) : demander("/toile/bureau")).then(function (b) { if (quoi === "bureau") dessiner(b); }, bureauEnPanne);
      lirePont();
      minuteries.push(setInterval(tic, 1000));
      minuteries.push(setInterval(relire, 15000));
      minuteries.push(setInterval(lirePont, 30000));
    }

    // ===== les Pages =====
    function ouvrirPages(message) {
      var e = nouvelEcran("pages", "Pages");
      var dire = etat(e.corps);
      if (typeof message === "string" && message) dire(message, true);
      var cherche = el("div", "bloc", e.corps);
      el("div", "t", cherche, "Une adresse, ou ce que vous cherchez");
      var resultats = el("div", "liste-b2", cherche);
      saisie(cherche, "https://… ou « recettes de crêpes »", "Aller", function (v) {
        if (/^https:\/\/\S+$/.test(v)) { ouvrirPage(v); return; }
        // Une adresse d'un autre protocole : le dire. Une adresse sans « https:// » devant : on l'ajoute.
        if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/\s/.test(v)) { dire(B2_PAS_HTTPS, true); return; }
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(v)) { ouvrirPage("https://" + v); return; }
        dire("Je cherche…");
        poster("/toile/page/chercher", { q: v.slice(0, 200) }).then(function (j) {
          dire("");
          resultats.replaceChildren();
          var l = Array.isArray(j.resultats) ? j.resultats : [];
          if (!l.length) el("div", "vide", resultats, "Rien trouvé.");
          l.forEach(function (x) {
            var b = bouton(resultats, piecesTexte(x.titre, 140), function () {
              if (x.video) ouvrirSurOrdinateur(x.url).then(function (t) { dire(t); });
              else ouvrirPage(x.url);
            });
            el("span", "", b, piecesTexte(x.site, 60) + (x.video ? " · vidéo, s'ouvre sur l'ordinateur" : ""));
          });
        }, function (err) {
          dire(err === "plafond" ? "Assez de recherches pour aujourd'hui." : err === "non_reglee" ? "La recherche sur le web n'est pas réglée." : "La recherche ne répond pas.", true);
        });
      });
      var listes = el("div", "bloc", e.corps);
      demander("/toile/pages").then(function (j) {
        [["epinglees", "Épinglées"], ["favoris", "Favoris"], ["recentes", "Récentes"]].forEach(function (s) {
          var l = Array.isArray(j[s[0]]) ? j[s[0]] : [];
          if (!l.length) return;
          el("div", "t", listes, s[1]);
          var ll = el("div", "liste-b2", listes);
          l.slice(0, 12).forEach(function (p) {
            var b = bouton(ll, piecesTexte(p.titre, 120), function () { ouvrirPage(p.url); });
            el("span", "", b, piecesTexte(String(p.url).replace(/^https:\/\/(www\.)?/, "").split("/")[0], 60));
          });
        });
        var adm = Array.isArray(j.admin) ? j.admin : [];
        if (adm.length) {
          el("div", "t", listes, "Pages de la maison (sur l'ordinateur)");
          var la = el("div", "liste-b2", listes);
          adm.forEach(function (p) {
            var b = bouton(la, piecesTexte(p.nom, 60), function () {
              poster("/toile/pages/ouvrir", { id: String(p.id) }).then(function (r2) { dire(r2.envoye ? "Ouvert sur l'ordinateur." : "L'ordinateur du mur ne répond pas.", !r2.envoye); }, function () { dire("Impossible d'ouvrir cette page.", true); });
            });
            el("span", "", b, "Navigateur de l'ordinateur");
          });
        }
        if (!listes.children.length) el("div", "moyen", listes, "Aucune page gardée pour l'instant.");
      }, function (s) {
        if (s === 403) dire("Les pages ne sont pas permises sur ce mur.", true);
        else toilePanne(listes, function () { ouvrirPages(); }, "Les pages gardées ne répondent pas");
      });
      bouton(e.bas, "Fermer", fermer, "fort");
    }

    // ===== la lecture d'une page =====
    var historique = [], autoOuvertes = {};
    function ouvrirPage(url, retour) {
      // Une adresse qui n'est pas en https ne s'ouvre pas : le dire (sur l'écran Pages), au lieu de ne rien faire.
      if (!/^https:\/\/\S+$/.test(String(url))) { ouvrirPages(B2_PAS_HTTPS); return; }
      if (!retour && quoi === "lecture" && ecran && ecran.dataset.url) historique.push(ecran.dataset.url);
      if (quoi !== "lecture") historique = [];
      var e = nouvelEcran("lecture", "Lecture…", "lecture-b2");
      ecran.dataset.url = url;
      var dire = etat(e.corps);
      var taille = Number(window.localStorage && localStorage.getItem("igor.mur.taille")) || 32;
      e.corps.style.setProperty("--taille", taille + "px");
      var page = null;
      bouton(e.bas, "Retour", function () {
        var p = historique.pop();
        if (p) ouvrirPage(p, true); else ouvrirPages();
      });
      var lire = bouton(e.bas, "Lire", function () {
        if (!page || !window.speechSynthesis) return;
        var s = window.speechSynthesis;
        if (s.speaking) { s.cancel(); lire.textContent = "Lire"; return; }
        var u = new SpeechSynthesisUtterance(String(page.texte || "").slice(0, 20000));
        u.lang = page.langue || "fr-FR";
        u.onend = function () { lire.textContent = "Lire"; };
        s.speak(u); lire.textContent = "Arrêter";
      });
      // Sans voix dans ce navigateur, pas de bouton (plutôt qu'un bouton éteint sans explication).
      lire.hidden = !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== "function";
      var deLecture = [lire];
      // Une page qui ne se lit pas (une application, un moteur de recherche, une adresse refusée) : le dire en
      // grand, avec « Ouvrir sur l'ordinateur du mur » en avant, plutôt qu'un squelette de liens.
      var pasLisible = function (pourquoi) {
        deLecture.forEach(function (b) { b.hidden = true; });
        var b = el("div", "bloc non-lisible", e.corps);
        el("div", "grand", b, "Cette page ne se lit pas ici");
        el("div", "moyen", b, pourquoi);
        // 0.90.0 : plutôt que d'attendre un toucher, la page s'ouvre d'elle-même sur l'ordinateur du mur (une seule
        // fois par adresse en 2 min : « Retour » ne la rouvre pas). Une courte mention dit ce qui s'est passé ;
        // le bouton reste, pour réessayer.
        var mention = el("div", "moyen mention-ordi", b);
        var t0 = autoOuvertes[url];
        if (t0 && Date.now() - t0 < 120000) mention.hidden = true;
        else {
          autoOuvertes[url] = Date.now();
          mention.textContent = "Ouverture sur l'ordinateur du mur…";
          ouvrirSurOrdinateur(url).then(function (t) { mention.textContent = t; });
        }
        var rg = el("div", "rangee", b);
        bouton(rg, "Ouvrir sur l'ordinateur du mur", function () { ouvrirSurOrdinateur(url).then(function (t) { dire(t); e.corps.scrollTop = 0; }); }, "fort ouvrir-ordi");
      };
      deLecture.push(bouton(e.bas, "Résumer", function () {
        dire("Igor résume…");
        poster("/toile/page/resumer", { url: url }).then(function (j) {
          dire("");
          var b = el("div", "resume", null, piecesTexte(j.resume, 1500));
          e.corps.insertBefore(b, e.corps.children[2] || null);
        }, function (err) { dire(err === "plafond" ? "Assez de résumés pour aujourd'hui." : err === "non_reglee" ? "Le résumé n'est pas réglé." : "Le résumé n'a pas pu se faire.", true); });
      }));
      bouton(e.bas, "Au téléphone", function () {
        poster("/toile/page/telephone", { url: url }).then(function (j) { dire(j.envoye ? "Envoyé à votre téléphone." : "Aucun téléphone joignable.", !j.envoye); }, function (err) { dire(err === "privee" ? "Cette adresse est privée : elle ne part pas au téléphone." : "L'envoi n'est pas passé.", true); });
      });
      bouton(e.bas, "Sur l'ordinateur", function () { ouvrirSurOrdinateur(url).then(function (t) { dire(t); }); });
      bouton(e.bas, "Épingler", function () {
        poster("/toile/pages", { ou: "epinglees", url: url, titre: page ? String(page.titre).slice(0, 200) : url.slice(0, 200), garder: true }).then(function () { dire("Épinglée."); }, function (err) { dire(err === "trop" ? "Trop de pages épinglées." : "L'épingle n'a pas tenu.", true); });
      });
      deLecture.push(bouton(e.bas, "Taille", function () {
        taille = taille >= 44 ? 26 : taille + 6;
        e.corps.style.setProperty("--taille", taille + "px");
        try { localStorage.setItem("igor.mur.taille", String(taille)); } catch (x) { /* rien */ }
      }));
      bouton(e.bas, "Fermer", fermer, "fort");
      demander("/toile/page?url=" + encodeURIComponent(url)).then(function (j) {
        if (quoi !== "lecture" || !ecran || ecran.dataset.url !== url) return;
        page = j.page;
        e.nom.textContent = piecesTexte(page.titre, 120);
        el("div", "site", e.corps, piecesTexte(page.site, 80));
        if (page.nature === "video") el("div", "moyen", e.corps, "C'est une vidéo : « Sur l'ordinateur » l'ouvre dans le vrai navigateur.");
        if (page.nature === "compte") el("div", "moyen", e.corps, "Cette page demande un compte : « Sur l'ordinateur » l'ouvre dans le vrai navigateur.");
        if (page.nature === "vide") { pasLisible("C'est une page à utiliser (une recherche, un formulaire, une application), pas un texte à lire."); return; }
        (Array.isArray(page.blocs) ? page.blocs : []).slice(0, 600).forEach(function (b) {
          if (b.g === "titre") { el("h" + Math.min(3, Math.max(1, Number(b.n) || 2)), "", e.corps, piecesTexte(b.t, 300)); return; }
          if (b.g === "image") {
            var i = el("img", "", e.corps); i.alt = piecesTexte(b.alt || "", 200); i.loading = "lazy";
            i.src = api() + "/toile/page/image/" + encodeURIComponent(b.src);
            i.addEventListener("error", function () { i.remove(); });
            return;
          }
          if (b.g !== "para") return;
          var p = el("p", (b.puce ? "puce" : "") + (b.citation ? " citation" : ""), e.corps);
          (Array.isArray(b.s) ? b.s : []).forEach(function (s) {
            if (s.lien && /^https:\/\//.test(String(s.lien))) {
              var a = el("span", "lien", p, piecesTexte(s.t, 2000));
              a.addEventListener("click", function () { ouvrirPage(String(s.lien)); });
            } else p.appendChild(document.createTextNode(piecesTexte(s.t, 4000)));
          });
        });
      }, function (s) {
        if (quoi !== "lecture" || !ecran || ecran.dataset.url !== url) return;
        e.nom.textContent = "Page";
        if (s === 422) pasLisible("Le mode lecture ne peut pas la servir.");
        else if (s === 403) dire("La lecture n'est pas permise sur ce mur.", true);
        else toilePanne(e.corps, function () { ouvrirPage(url, true); }, "La page ne répond pas");
      });
    }

    // ===== le mini-lecteur, en tête du panneau du son =====
    var mini = null;
    if (toile.son && toile.son.panneau) {
      mini = el("div", "mini-b2", null);
      mini.hidden = true;
      toile.son.panneau.insertBefore(mini, toile.son.panneau.firstChild);
      var vuMini = 0;
      var lireMini = function () {
        if (toile.son.panneau.hidden || Date.now() - vuMini < 4000) return;
        vuMini = Date.now();
        demander("/toile/musique").then(function (j) {
          toilePanneOter(mini);
          if (!j || !j.etat) { mini.hidden = true; return; }
          if (!mini.firstChild) {
            var p = fabriquerPiece({ type: "musique", sorte: "native", donnees: { lecteur: j.lecteur, etat: j.etat.etat, detail: j.etat, suivants: [] } }, null, toile.contexte());
            mini.appendChild(p);
          }
          mini.hidden = false;
        }, function (s) {
          // Pas réglée ou pas permise : rien. En panne : le dire dans le panneau.
          if (s === 403 || s === 404 || s === 503) { mini.hidden = true; return; }
          mini.replaceChildren(); mini.hidden = false;
          toilePanne(mini, function () { vuMini = 0; lireMini(); }, "La musique ne répond pas");
        });
      };
      setInterval(lireMini, 1000);
    }

    var b2 = {
      ouvrirBureau: function () { ouvrirBureau(true); },
      ouvrirPages: function () { ouvrirPages(); },
      ouvrirPage: function (url) { ouvrirPage(String(url || "")); },
      fermer: fermer,
      ouvert: function () { return quoi; },
      // Pour les écrans voisins (toile-musique.js) : le même cadre, les mêmes boutons, la même saisie.
      outils: { nouvelEcran: nouvelEcran, bouton: bouton, saisie: saisie, etat: etat, demander: demander, poster: poster }
    };
    window.IgorToileB2 = b2;
    // La bascule Maison/Travail de l'accueil (B1) : « Travail » ouvre le Bureau (et entre en mode Travail),
    // « Maison » quitte le mode Travail ; la carte laissée dans l'accueil rouvre le Bureau.
    if (window.IgorToileEcrans && window.IgorToileEcrans.enregistrer) {
      window.IgorToileEcrans.enregistrer("travail", function () {
        var vue = el("div", "carte", null);
        el("div", "t", vue, "Mode Travail · ne pas déranger");
        var rouvrir = el("button", "g", vue, "Ouvrir le Bureau"); rouvrir.type = "button";
        var dit = el("span", "p-etat", vue);
        rouvrir.addEventListener("click", function () { b2.ouvrirBureau(); });
        vue.ouvrir = function () { dit.textContent = ""; b2.ouvrirBureau(); };
        // `echec` : remet la bascule quand le site n'a pas pu quitter le mode Travail.
        vue.quitter = function (echec) {
          poster("/toile/bureau", { actif: false }).then(function () { dit.textContent = ""; }, function () {
            dit.textContent = "La maison ne répond pas : le mode Travail continue."; dit.className = "p-etat err";
            if (echec) echec();
          });
        };
        return vue;
      });
    }
    // Le mode Travail du site, relu quand l'accueil est montré (toutes les 30 s) : la bascule le suit.
    var vuTravail = 0;
    setInterval(function () {
      if (toile.mode !== "veille" || quoi || Date.now() - vuTravail < 30000) return;
      vuTravail = Date.now();
      demander("/toile/bureau").then(function (b) { travailConnu(b && b.actif); }, function () { /* la bascule garde le dernier état connu */ });
    }, 2000);
    return b2;
  }
