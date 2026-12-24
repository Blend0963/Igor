  // ----- B2 sur la toile du mur : Bureau et Pages -----
  // Conception du 12 décembre 2026 (croquis 130, 131, 132). Trois écrans posés par-dessus la vue (jamais
  // sur la barre du bas, qui garde « Accueil ») :
  //  - Bureau (variante A, « colonne du jour ») : prochain rendez-vous et « Ouvrir le lien sur l'ordinateur »,
  //    l'agenda du jour, la liste « Travail », la séance (25/5), la réunion (notes Action/Décision), ce qui
  //    joue, ce qui vient de l'ordinateur ; en bas : Dicter une note, Vers l'ordinateur, Séance, Quitter Bureau ;
  //  - Pages : épinglées, favoris, récentes, pages de l'administrateur (ouvertes sur l'ordinateur du mur),
  //    une adresse ou « cherche-moi… » (recherche sur le web, plafonnée par le site) ;
  //  - (0.94.0) plus de lecteur : une page demandée s'ouvre sur l'ordinateur du mur, et la pastille de la barre
  //    (toile-page.js) la résume, l'envoie au téléphone ou la ferme.
  // Tout texte passe par el() (textContent) ; aucune adresse d'image venue d'ailleurs : seulement les
  // identifiants du relais du site. B1 branche son interrupteur Maison/Travail sur window.IgorToileB2.
  var TOILE_B2_CSS = [
    // La matière (croquis 175, déduite de l'accueil : non dessinée) : chaque bloc est une carte en relief, son titre une
    // étiquette ; les boutons sont des pilules en relief, l'action d'un bloc ou d'une saisie (« fort ») en ambre plein,
    // la saisie un champ en creux. Le bas de l'écran (« Fermer », « Quitter Bureau ») reste en pilules : rien n'y est
    // une action principale à lancer.
    // Le fondu (leçon 3) : l'écran défile sous la barre ; une bande du fond du mur, collée en bas, le couvre de la
    // barre jusqu'en bas et s'efface vers le haut sur 64 px. Rien ne réapparaît sous la barre ni autour d'elle, et la
    // fin du contenu s'arrête au-dessus du fondu.
    ".ecran-b2 { position: absolute; left: 0; right: 0; top: 0; bottom: 0; padding-bottom: 0; box-sizing: border-box; z-index: 110; background: var(--t-fond); display: flex; flex-direction: column; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; " + mouvementEntree("m-page") + " --igor-zoom: 2; }",
    ".ecran-b2 .entete { flex: none; display: flex; align-items: center; gap: 18px; padding: 40px 48px 20px; min-height: 92px; }",
    ".ecran-b2 .entete .nom { " + TOILE_TITRE + " flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".ecran-b2 .entete .dit { color: var(--t-dim); font-size: 24px; }",
    ".ecran-b2::after { height: calc(var(--barre-h) + 64px); margin-top: calc(-1 * (var(--barre-h) + 64px)); -webkit-mask-image: linear-gradient(to bottom, transparent, #000 64px); mask-image: linear-gradient(to bottom, transparent, #000 64px); }",
    ".ecran-b2 .corps { flex: 1 0 auto; min-height: 0; overflow: visible; padding: 8px 48px 24px; display: flex; flex-direction: column; gap: 28px; touch-action: pan-y; }",
    ".ecran-b2 .bloc, .ecran-b2 .piece-b2 { flex: none; height: auto; --defile-h: auto; } .ecran-b2 .bloc { padding: 26px 32px; display: flex; flex-direction: column; gap: 16px; " + MATIERE.carte + " }",
    ".ecran-b2 .bloc > .t { font-size: 19px; " + MATIERE.etiquette + " }",
    ".ecran-b2 .grand { font: 300 44px/1.25 var(--t-font); }",
    ".ecran-b2 .moyen { font-size: 28px; color: var(--t-dim); }",
    ".ecran-b2 .rangee { display: flex; flex-wrap: wrap; gap: 14px; }",
    ".ecran-b2 .rangee { gap: 18px; } .ecran-b2 .rangee button, .ecran-b2 .bas button { font-size: 27px; font-weight: 500; padding: 0 30px; min-height: 88px; border-radius: 44px; " + MATIERE.pilule + " }",
    ".ecran-b2 button.fort { font-weight: 600; " + MATIERE.principal + " }",
    ".ecran-b2 .bas { flex: none; display: flex; flex-wrap: wrap; gap: 18px; padding: 14px 48px calc(var(--barre-h) + 76px); }",
    ".ecran-b2 .bas button { flex: 1 1 auto; padding: 0 22px; } .ecran-b2 .bas button.fort { " + MATIERE.pilule + " }",
    ".ecran-b2 .piece-b2 { min-height: 120px; }",
    // La page « Pages » (croquis 193) : le champ en creux, trois vignettes par rangée, les récentes.
    ".pages-b2 > .entete, .pages-b2 > .bas { display: none; } .ecran-b2.pages-b2 > .corps { padding: 0; display: block; } .pages-b2 .le-gros .etat-b2:empty { display: none; }",
    ".pg-chp { display: flex; align-items: center; gap: 24px; height: 96px; box-sizing: border-box; padding: 0 12px 0 38px; border-radius: 48px; color: #c9c3b8; font-size: 30px; " + MATIERE.creux + " } .ecran-b2 .pg-chp .saisie { flex: 1; min-width: 0; display: flex; align-items: center; gap: 16px; } .ecran-b2.pages-b2 .pg-chp textarea { flex: 1; min-width: 0; box-sizing: border-box; height: 96px; min-height: 0; border-radius: 0; padding: 30px 0; font: 400 27px/36px var(--t-font); color: #ece7de; background: transparent; border: 0; box-shadow: none; outline: none; resize: none; } .ecran-b2.pages-b2 .pg-chp textarea::placeholder { color: #ece7de; } .ecran-b2 .pg-chp button.fort { min-height: 72px; height: 72px; padding: 0 30px; border-radius: 36px; font-size: 25px; } .pg-chp:has(textarea:placeholder-shown) button.fort { visibility: hidden; }",
    ".pages-b2 .g3.pg-tuiles { margin-top: 28px; } .pages-b2 .g3[hidden] { display: none; } .pages-b2 .ca.pg { min-width: 0; padding: 14px 14px 20px; border-radius: 32px; text-align: left; font: 400 25px var(--t-font); color: #ece7de; } .ca.pg .v { display: block; box-sizing: border-box; height: 240px; border-radius: 22px; padding: 24px; font-size: 22px; line-height: 1.3; color: rgba(255,255,255,.72); overflow: hidden; overflow-wrap: anywhere; } .ca.pg b { display: block; font-weight: 400; margin: 18px 10px 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".ecran-b2 .chrono { font-size: 72px; " + MATIERE.num + " }",
    ".ecran-b2 .chrono.pause { color: var(--t-green); }",
    ".ecran-b2 .liste-b2 { display: flex; flex-direction: column; }",
    ".ecran-b2 .liste-b2 button { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; text-align: left; background: transparent; border-radius: 0; border-bottom: 1px solid var(--t-line); padding: 18px 4px; min-height: 88px; font-size: 30px; }",
    ".ecran-b2 .liste-b2 button span { color: var(--t-dim); font-size: 22px; }",
    ".ecran-b2 .liste-b2 .vide { color: var(--t-mute); font-size: 26px; padding: 12px 0; }",
    ".ecran-b2 .saisie { display: flex; gap: 14px; align-items: stretch; }",
    ".ecran-b2 .saisie { gap: 18px; } .ecran-b2 .saisie button { flex: none; min-width: 150px; min-height: 96px; padding: 0 26px; font-size: 27px; border-radius: var(--t-r-bloc); }",
    ".ecran-b2 .saisie textarea { flex: 1; font: inherit; font-size: 30px; border-radius: var(--t-r-bloc); padding: 14px 24px; min-height: 96px; resize: none; outline: none; user-select: text; -webkit-user-select: text; " + MATIERE.champ + " } .ecran-b2 .saisie textarea::placeholder { color: var(--t-mute); }",
    ".ecran-b2 .etat-b2 { color: var(--t-dim); font-size: 24px; min-height: 30px; }",
    ".ecran-b2 .corps > .etat-b2:empty { display: none; }",
    ".ecran-b2 .etat-b2.err { color: var(--t-amber); }",
    ".ecran-b2 .note-r { font-size: 26px; } .ecran-b2 .note-r b { color: var(--t-amber); font-weight: 600; }",
    // La musique seule sur la toile prend toute la hauteur (croquis 132, A : la grande pochette).
    ".pile .piece[data-type=musique]:only-child { flex: 1 1 auto; }"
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
            // L'écran Musique du mur (toile-musique.js) : la pièce musique y mène (« Ouvrir la musique »).
      c.ouvrirMusique = function () { if (window.IgorToileMusique) window.IgorToileMusique.ouvrir(); };
      return c;
    };
    // Le plan d'Igor peut demander un écran (« Igor, je travaille » / « j'ai fini »).
    var afficherDeBase = toile.afficherPlan.bind(toile);
    toile.afficherPlan = function (plan, question) {
      afficherDeBase(plan, question);
      // Une réponse d'Igor se voit toujours : le Bureau, les Pages ou la Musique se ferment devant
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
        if (j.envoye && toile.page) toile.page.relire();
        return j.envoye ? "" : "L'ordinateur du mur ne répond pas.";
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
            el("span", "", b, x.sorte === "lien" ? "Lien · toucher pour l'ouvrir sur l'ordinateur" : "Texte");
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
      var e = nouvelEcran("pages", "Pages", "pages-b2"), page = toileObjet(e.corps, "Pages", 0);
      page.el.classList.add("lecture"); page.haut.style.height = "";
      var gros = lectureGros(page), zone = el("div", "pg-chp", gros);
      toileTrait("boussole", zone);
      saisie(zone, "Une adresse, ou ce que vous cherchez", "Aller", function (v) {
        if (/^https:\/\/\S+$/.test(v)) { ouvrirPage(v, dire); return; }
        // Une adresse d'un autre protocole : le dire. Une adresse sans « https:// » devant : on l'ajoute.
        if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/\s/.test(v)) { dire(B2_PAS_HTTPS, true); return; }
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(v)) { ouvrirPage("https://" + v, dire); return; }
        dire("Je cherche…");
        poster("/toile/page/chercher", { q: v.slice(0, 200) }).then(function (j) {
          dire("");
          resultats.replaceChildren();
          var l = Array.isArray(j.resultats) ? j.resultats : [], c = toileObjetCarte(resultats, "Trouvées");
          if (!l.length) el("div", "ob-vide", c, "Rien trouvé.");
          l.forEach(function (x) { ligne(c, piecesTexte(x.titre, 140), piecesTexte(x.site, 60) + (x.video ? " · vidéo" : ""), null, function () { ouvrirPage(x.url, dire); }); });
        }, function (err) {
          dire(err === "plafond" ? "Assez de recherches pour aujourd'hui." : err === "non_reglee" ? "La recherche sur le web n'est pas réglée." : "La recherche ne répond pas.", true);
        });
      }).rows = 1;
      var dire = etat(gros), tuiles = el("div", "g3 pg-tuiles", gros), resultats = el("div", "ob-bas", page.bas), listes = el("div", "ob-bas", page.bas);
      if (typeof message === "string" && message) dire(message, true);
      function site(u) { return piecesTexte(String(u).replace(/^https:\/\/(www\.)?/, "").split("/")[0], 60); }
      function ligne(c, titre, sous, valeur, f) { lectureLigne(c, { icone: "pages", titre: titre, sous: sous, valeur: valeur }, f); }
      // Une page gardée : une vignette de couleur qui porte son site (le mur n'a pas d'image de la page).
      function tuile(titre, dessus, f) {
        var b = bouton(tuiles, "", f, "ca pg"), k = [["160,96,60", "40,60,50"], ["90,110,170", "50,60,90"], ["60,130,110", "30,60,56"]][(tuiles.children.length - 1) % 3];
        var v = el("span", "v", b, dessus); v.style.background = "linear-gradient(150deg,rgb(" + k[0] + "),rgb(" + k[1] + "))"; el("b", "", b, titre);
      }
      demander("/toile/pages").then(function (j) {
        ["epinglees", "favoris"].forEach(function (s) { (Array.isArray(j[s]) ? j[s] : []).slice(0, 12).forEach(function (p) { tuile(piecesTexte(p.titre, 120), site(p.url), function () { ouvrirPage(p.url, dire); }); }); });
        (Array.isArray(j.admin) ? j.admin : []).forEach(function (p) {
          tuile(piecesTexte(p.nom, 60), "page de la maison", function () {
            poster("/toile/pages/ouvrir", { id: String(p.id) }).then(function (r2) { dire(r2.envoye ? "" : "L'ordinateur du mur ne répond pas.", !r2.envoye); if (r2.envoye && toile.page) toile.page.relire(); }, function () { dire("Impossible d'ouvrir cette page.", true); });
          });
        });
        var rec = (Array.isArray(j.recentes) ? j.recentes : []).slice(0, 12);
        if (rec.length) { var c = toileObjetCarte(listes, "Récentes"); rec.forEach(function (p) { ligne(c, piecesTexte(p.titre, 120), site(p.url), typeof p.a === "number" ? lectureQuand(p.a) : null, function () { ouvrirPage(p.url, dire); }); }); }
        tuiles.hidden = !tuiles.children.length;
        if (tuiles.hidden && !rec.length) el("div", "ob-vide", listes, "Aucune page gardée pour l'instant.");
      }, function (s) {
        if (s === 403) dire("Les pages ne sont pas permises sur ce mur.", true);
        else toilePanne(listes, function () { ouvrirPages(); }, "Les pages gardées ne répondent pas");
      });
    }

    // ===== l'ouverture d'une page =====
    // 0.94.0 (croquis 136) : plus de lecteur dans le mur. Toute page demandée part à l'ordinateur du mur
    // (POST /toile/pages/ouvrir) ; tant qu'elle est ouverte, la pastille de la barre (toile-page.js) propose
    // Résumer, au téléphone et fermer. Un refus se dit sur la barre ; sur l'écran des Pages, à l'endroit habituel.
    function ouvrirPage(url, dire) {
      // Une adresse qui n'est pas en https ne s'ouvre pas : le dire (sur l'écran Pages), au lieu de ne rien faire.
      if (!/^https:\/\/\S+$/.test(String(url))) { ouvrirPages(B2_PAS_HTTPS); return; }
      ouvrirSurOrdinateur(String(url)).then(function (t) {
        if (t) { if (dire) dire(t, true); else if (toile.page) toile.page.dire(t, true); return; }
        if (dire) dire("");
        if (quoi === "pages") fermer();
      });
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
