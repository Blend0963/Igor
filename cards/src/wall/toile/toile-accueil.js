  // ----- l'accueil du mur (croquis 126, accueil B « équilibré ») -----
  // Composé (tâche 12) : l'heure, la météo, « En ce moment » (toile-moments.js : trois cartes au plus, la sonnette en tête,
  // « et N autres ») et les raccourcis. Sans `moments` dans la réponse du site, les anciennes cartes (agenda, épinglé) servent.
  // La bascule Maison / Travail a disparu ; le mode Travail du site montre toujours sa carte en tête.
  // Puis : la météo heure par heure de la maison, les prochains passages de l'arrêt le plus proche, l'agenda du
  // jour, les pièces épinglées (Récents). En bas : le mini-lecteur (emplacement de B2), « Tout éteindre »,
  // « Minuteur », « Rappel ». Aucune commande dans la page : des jetons ⚡, revérifiés par le serveur.
  // Réparation du 13 décembre 2026 : une carte sans contenu ne s'affiche pas (météo, passages, agenda, épinglé) ;
  // une panne n'est pas « vide » : elle se dit dans la carte (« La maison ne répond pas · Réessayer ») ; le
  // mini-lecteur a sa rangée, montrée seulement quand quelque chose joue ; « Pages » et « Musique » ont leur
  // raccourci ; la bascule Maison / Travail montre le mode Travail du site et ne cache plus les cartes.
  // 0.90.0 : la phrase d'Igor en tête (celle du widget du téléphone, GET /toile/phrase, renouvelée toutes les 10 min et
  // au retour de veille ; le cœur la garde : aucun appel au modèle par lecture ; silencieuse si indisponible) et la
  // météo qui s'ouvre en grande fenêtre (window.igorMur.ouvrirOnglet("meteo"), onglets du mur).
  var TOILE_PHRASE_MS = 600000;
  var TOILE_ACCUEIL_CSS = [
    // La disposition et les cotes du croquis 175, mur A : la tête, l'heure, la date, la phrase, puis les encarts à 20 px
    // les uns des autres et les six raccourcis. La matière vient des pièces communes (toile-matiere.js).
    ".ecrans .pan.accueil { padding: 52px 48px calc(var(--barre-h) + 40px); }",
    // Le premier écran (tout ce que dessine le croquis) prend toute la hauteur : ce que le mur a en plus (la musique, la
    // maison en chiffres, les actualités) vient dessous, en faisant défiler, et ne se devine pas au-dessus de la barre.
    ".accueil .premier { min-height: calc(1920px - 52px - var(--barre-h) + 40px); } .accueil .dessous { padding-top: 24px; }",
    ".accueil .carte { margin: 0 0 20px; padding: 29px 33px; " + MATIERE.carte + " }",
    ".accueil .carte .t { display: flex; align-items: center; gap: 12px; margin: 0; font-size: 19px; line-height: normal; " + MATIERE.etiquette + " } .accueil .carte .t svg.i-t { font-size: 26px; color: var(--t-mute); }",
    ".accueil .carte .t .plus { margin-left: auto; letter-spacing: .04em; text-transform: none; font-weight: 400; font-size: 21px; }",
    ".accueil .dessous .carte .t { margin-bottom: 16px; }",
    ".accueil button.g { border-radius: 36px; " + MATIERE.pilule + " } .accueil button.g.rouge { " + MATIERE.danger + " } .accueil button.g.on { " + MATIERE.choisi + " }",
    // La tête : l'œil, IGOR fin et gris, le mode de la maison.
    ".accueil .entete { display: flex; align-items: center; justify-content: space-between; min-height: 56px; }",
    ".accueil .entete .nom { display: flex; align-items: center; gap: 16px; font: 500 22px var(--t-font); letter-spacing: .42em; color: var(--t-dim); }",
    ".accueil .entete .oeil { width: 38px; height: 38px; border-width: 2.5px; } .accueil .entete .oeil i { width: 13px; height: 13px; }",
    ".accueil .entete .la { color: var(--t-dim); font-size: 22px; display: flex; align-items: center; gap: 12px; } .accueil .entete .la::before { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--t-green); }",
    // L'heure (deux-points gris), la date, puis la phrase d'Igor : petite, grise, son trait rouge à gauche.
    ".accueil .heure { font: 300 216px/0.9 var(--t-num); letter-spacing: -.045em; font-feature-settings: 'tnum'; margin: 46px 0 0 -6px; color: var(--t-fg); } .accueil .heure em { display: inline-block; font-style: normal; } .accueil .heure span { color: var(--t-mute); margin: 0 -.04em; position: relative; top: -.05em; }",
    ".accueil .date { font-size: 34px; line-height: 40px; margin-top: 22px; color: var(--t-fg); }",
    ".accueil .phrase-igor { font-size: 29px; line-height: 1.35; color: var(--t-dim); margin-top: 14px; padding-left: 19px; position: relative; } .accueil .phrase-igor::before { content: ''; position: absolute; left: 0; top: 6px; bottom: 6px; width: 3px; border-radius: 2px; background: var(--t-red); }",
    ".accueil .phrase-igor.longue { font-size: 27px; } .accueil .phrase-igor.tres-longue { font-size: 25px; line-height: 1.3; } .accueil .phrase-igor:empty { display: none; }",
    ".accueil .heure.ouvrable, .accueil .date.ouvrable, .accueil .phrase-igor[role=button] { cursor: pointer; }",
    // L'heure et la date ne prennent que leur largeur : le vide à leur droite n'ouvre pas l'agenda.
    ".accueil .heure.ouvrable, .accueil .date.ouvrable { width: fit-content; max-width: 100%; }",
    ".accueil .encarts { margin-top: 36px; }",
    ".accueil .carte.meteo.ouvrable { cursor: pointer; }",
    // Les passages et la journée, côte à côte (seul, un encart prend toute la largeur).
    ".accueil .duo { display: flex; gap: 20px; } .accueil .duo > .carte { flex: 1 1 0; min-width: 0; } .accueil .duo .corps { margin-top: 10px; }",
    ".accueil .ligne { display: flex; align-items: center; gap: 18px; width: 100%; min-height: 66px; padding: 0; background: transparent; color: var(--t-fg); text-align: left; border-radius: 0; font-size: 25px; } .accueil .duo .ligne + .ligne { " + MATIERE.filet + " }",
    // Un passage est un objet à lui seul : toute la largeur de la carte, des coins ronds. Touché, c'est LUI qui s'enfonce,
    // jamais la carte entière (retour du 23 décembre 2026).
    ".accueil .passages .ligne { margin: 0 -18px; padding: 0 18px; width: calc(100% + 36px); min-height: 72px; border-radius: 24px; } .accueil .duo .passages .ligne + .ligne { border-top: 0; margin-top: 4px; }",
    ".accueil .ligne .n { flex: 1; min-width: 0; font-size: 25px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .accueil .ligne .n small { display: block; font-size: 20px; color: var(--t-dim); overflow: hidden; text-overflow: ellipsis; } .accueil .ligne .n small.r { color: var(--t-amber); }",
    ".accueil .ligne .h { flex: none; font: 400 30px var(--t-num); font-feature-settings: 'tnum'; } .accueil .ligne .h small { font: 400 19px var(--t-font); color: var(--t-dim); } .accueil .ligne .h.proche { color: var(--t-amber); }",
    ".accueil .ligne .pastille { flex: none; display: grid; place-items: center; min-width: 52px; height: 40px; padding: 0 10px; border-radius: 12px; font: 600 21px var(--t-num); white-space: nowrap; }",
    ".accueil .ligne .trait { flex: none; width: 4px; height: 40px; border-radius: 2px; background: var(--t-mute); } .accueil .ligne.demain .n { color: var(--t-dim); }",
    ".accueil .duo .vide { padding: 14px 0; }",
    // L'épinglé, en une ligne : la punaise, l'étiquette, le nom, « Rouvrir ».
    ".accueil .carte.epingles { padding: 19px 21px 19px 29px; } .accueil .epingle { display: flex; align-items: center; gap: 20px; } .accueil .epingle + .epingle { margin-top: 14px; padding-top: 14px; " + MATIERE.filet + " }",
    ".accueil .epingle > svg.i-t { font-size: 34px; color: var(--t-mute); } .accueil .epingle .q { flex: 1; min-width: 0; } .accueil .epingle .q .t { font-size: 17px; line-height: 22px; } .accueil .epingle .q b { display: block; margin-top: 4px; font: 500 26px/32px var(--t-font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".accueil .epingle button.g { height: 64px; padding: 0 31px; font-size: 25px; font-weight: 500; }",
    // Les six raccourcis ; le mini-lecteur a sa rangée au-dessus, seulement quand quelque chose joue.
    ".accueil .bas { position: relative; padding: 0; background: transparent; box-shadow: none; } .accueil .bas .lecteur { margin-bottom: 20px; }",
    ".accueil .bas .six { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 14px; }",
    ".accueil .bas .six button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; width: 100%; height: auto; min-height: 140px; margin: 0; padding: 21px 9px 17px; text-align: center; color: var(--t-fg); " + MATIERE.tuile + " border-radius: 28px; }",
    ".accueil .bas .six button b { font: 500 21px/26px var(--t-font); } .accueil .bas .six button small { font-size: 18px; line-height: 1.2; color: var(--t-dim); margin-top: -6px; } .accueil .bas .six button svg.i-t { font-size: 38px; color: var(--t-dim); }",
    // « Tout éteindre » : des lampes sont allumées, la tuile est en verre ambre (comme une tuile allumée de la Maison).
    ".accueil .bas .six button.eteindre.allume { " + MATIERE.verre + " border-radius: 28px; } .accueil .bas .six button.eteindre.allume svg.i-t, .accueil .bas .six button.eteindre.allume small { " + MATIERE.verreTexte + " }",
    ".accueil .bas .case-eteindre, .accueil .bas .case-eteindre > span { display: flex; flex-direction: column; min-width: 0; } .accueil .bas .case-eteindre > span, .accueil .bas .case-eteindre button { flex: 1; } .accueil .bas .case-eteindre .p-etat:empty { display: none; } .accueil .bas .case-eteindre .p-etat { margin: 6px 0 0; font-size: 19px; text-align: center; }",
    ".accueil .carte.travail { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; } .accueil .carte.travail .t { flex: 1; }",
    ".accueil .panneau-min { position: absolute; left: 48px; right: 48px; bottom: calc(var(--barre-h) + 180px); z-index: 25; padding: 28px; display: flex; flex-direction: column; gap: 18px; " + MATIERE.panneau + " }",
    ".accueil .panneau-min .t { " + TOILE_TITRE_PANNEAU + " } .accueil .panneau-min .durees { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; } .accueil .panneau-min button { height: 84px; font-size: 28px; border-radius: 42px; " + MATIERE.pilule + " }",
    ".accueil .panneau-min .m { display: flex; align-items: center; gap: 16px; font-size: 28px; } .accueil .panneau-min .m .n { flex: 1; } .accueil .panneau-min .m b { font-size: 40px; " + MATIERE.num + " } .accueil .panneau-min .m.fini b { color: var(--t-amber); } .accueil .panneau-min .m button { min-width: 160px; }"
  ].join("\n") + "\n" + TOILE_MOMENTS_CSS + "\n" + TOILE_METEO_CARTE_CSS + "\n" + TOILE_MINUTEUR_CARTE_CSS;
  var TOILE_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  var TOILE_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  // Rouvre un Récent (accueil, Récents) : la toile le montre, sans rappeler Mistral.
  function toileRouvrir(toile, id, etat) {
    return toile.poster(toile.api + "/toile/recents/rouvrir", { id: id }).then(function (x) { return x.ok ? x.json() : null; }).catch(function () { return null; }).then(function (j) {
      if (!j || !j.plan) { if (etat) { etat.textContent = "Plus disponible."; etat.className = "p-etat err"; } return false; }
      toile.ecarte = null;
      toile.afficherPlan(j.plan, null);
      toile.garde = Date.now() + 60000;
      toile.montrerMode("toile");
      return true;
    });
  }
  // Un bouton ⚡ des écrans : le même chemin que ceux des pièces (confirmation des actions lourdes comprise).
  function toileBoutonJeton(parent, libelle, jeton, toile, cls) {
    var ligne = el("span", "", parent);
    var b = el("button", "g" + (cls ? " " + cls : ""), ligne, libelle); b.type = "button";
    var etat = el("span", "p-etat", ligne);
    if (!jeton) { b.disabled = true; return b; }
    b.addEventListener("click", function () { b.disabled = true; piecesAgir(toile.contexte(), jeton, ligne, etat, false).then(function () { b.disabled = false; }); });
    return b;
  }
  // « 45 min », « 2 h », « 1 h 30 » (en minutes).
  function toileDureeDite(m) { var h = Math.floor(m / 60), r = m % 60; return h ? h + " h" + (r ? " " + pad(r) : "") : r + " min"; }
  function toileAccueil(pan, toile, nav) {
    var vue = el("div", "vue-accueil", pan), premier = el("div", "premier", vue);
    var entete = el("div", "entete", premier), nom = el("span", "nom", entete);
    toileOeil(nom, false); nom.appendChild(document.createTextNode("IGOR"));
    if (toile.presence) toile.presence.puce(entete); else el("span", "la", entete, "Mode maison");
    var travailVue = null, travailEtat = false, meteoA = 0, passagesA = 0, dernier = null;
    var heure = el("div", "heure", premier), date = el("div", "date", premier);
    var phraseIgor = el("div", "phrase-igor", premier), phraseA = 0;
    phraseIgor.setAttribute("aria-live", "polite");
    // Les encarts, dans l'ordre du croquis 175. Ce que le croquis ne montre pas (une panne, le mode Travail, un minuteur
    // qui tourne, « En ce moment ») vient en tête, seulement quand il y a quelque chose à dire.
    var encarts = el("div", "encarts", premier);
    var alerte = el("div", "alerte", encarts);
    var cours = toileMinuteursCartes(el("div", "minuteurs-cours", encarts));
    var zoneMoments = el("div", "moments", encarts); zoneMoments.hidden = true;
    function titre(carte, trait, texte) { var t = el("div", "t", carte); toileTrait(trait, t); return el("span", "", t, texte); }
    var cMeteo = el("div", "carte meteo meteo-c", encarts); el("div", "teinte", cMeteo); titre(cMeteo, "nuage", "Météo à la maison"); var meteo = el("div", "", cMeteo);
    var duo = el("div", "duo", encarts);
    var cPass = el("div", "carte passages", duo); var tPass = titre(cPass, "bus", "Prochains passages"); var pass = el("div", "corps", cPass);
    var cAg = el("div", "carte agenda", duo); titre(cAg, "agenda", "Aujourd'hui"); var agenda = el("div", "corps", cAg);
    var reveil = toileReveilCarte(encarts, pan, toile, function () { if (nav.relire) nav.relire(); });
    var cEp = el("div", "carte epingles", encarts);
    [cMeteo, cPass, cAg, cEp].forEach(function (c) { c.hidden = true; });
    // La météo : un toucher ouvre sa grande fenêtre (L4). Sans l'onglet dans cette copie de la page : rien ne se passe.
    cMeteo.classList.add("ouvrable"); cMeteo.setAttribute("role", "button"); cMeteo.tabIndex = 0;
    cMeteo.setAttribute("aria-label", "Ouvrir la météo");
    function ouvrirMeteo(ev) {
      if (ev && ev.target && ev.target.closest && ev.target.closest("button")) return;
      var mur = window.igorMur;
      if (mur && typeof mur.ouvrirOnglet === "function") mur.ouvrirOnglet("meteo");
    }
    cMeteo.addEventListener("click", ouvrirMeteo);
    // 0.90.0, « tout est un bouton, avec un sens » : l'heure et la date ouvrent l'agenda (onglet du mur, L4) ; la phrase
    // d'Igor ouvre la conversation, avec elle comme point de départ.
    [heure, date].forEach(function (n) {
      n.classList.add("ouvrable"); n.setAttribute("role", "button"); n.tabIndex = 0; n.setAttribute("aria-label", "Ouvrir l'agenda");
      var ouvrir = function () { var mur = window.igorMur; if (mur && typeof mur.ouvrirOnglet === "function") mur.ouvrirOnglet("agenda"); };
      n.addEventListener("click", ouvrir);
      n.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ouvrir(); } });
    });
    phraseIgor.setAttribute("role", "button"); phraseIgor.tabIndex = 0;
    function parlerDeLaPhrase() {
      var t = phraseIgor.textContent.trim();
      if (!t) return;
      toile.ouvrirDemande(null);
      toile.sur.textContent = "À propos de ce qu'Igor vient de dire";
      toile.champ.value = "Au sujet de « " + t.slice(0, 200) + " » : ";
      toile.champ.dispatchEvent(new Event("input", { bubbles: true }));
    }
    phraseIgor.addEventListener("click", parlerDeLaPhrase);
    phraseIgor.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); parlerDeLaPhrase(); } });
    cMeteo.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ouvrirMeteo(); } });
    var bas = el("div", "bas", premier);
    // Le mini-lecteur (toile-musique.js, IgorToileEcrans.enregistrer("mini-lecteur", …)) : caché quand rien ne joue.
    var lecteur = el("div", "lecteur", bas, "");
    lecteur.hidden = true;
    var six = el("div", "six", bas), eteindre = el("span", "case-eteindre", six);
    function raccourci(cls, trait, texte) { var b = el("button", cls, six); b.type = "button"; toileTrait(trait, b); el("b", "", b, texte); return b; }
    var bMin = raccourci("minuteur", "sablier", "Minuteur"), bRap = raccourci("rappel", "cloche", "Rappel"), bExp = raccourci("explorer", "boussole", "Explorer");
    bExp.addEventListener("click", function () { nav.aller("explorer"); });
    // 0.96.1 : « Récents » s'ouvre ici ; le glisser vers le haut l'ouvrait en voulant faire défiler l'accueil.
    var bRec = raccourci("recents", "recents", "Récents");
    bRec.addEventListener("click", function () { nav.recents(); });
    // « Pages » : le navigateur du mur (toile-b2.js).
    var bPages = raccourci("pages", "pages", "Pages");
    bPages.addEventListener("click", function () { if (window.IgorToileB2) window.IgorToileB2.ouvrirPages(); });
    // La suite, sous le premier écran : « Musique » (toile-musique.js, quand rien ne joue), les chiffres, les actualités.
    var suite = el("div", "dessous", vue);
    var cMus = el("div", "carte epingles", suite), lMus = el("div", "epingle", cMus); toileTrait("note", lMus);
    var qMus = el("div", "q", lMus); el("span", "t", qMus, "Musique"); el("b", "", qMus, "Rien ne joue");
    var bMus = el("button", "g musique", lMus, "Ouvrir"); bMus.type = "button"; bMus.setAttribute("aria-label", "Musique");
    cMus.hidden = true;
    bMus.addEventListener("click", function () { if (window.IgorToileMusique) window.IgorToileMusique.ouvrir(); });
    var chiffres = toileChiffres(suite, toile), chiffresA = 0;
    // 0.91.0 : les actualités (AFP, France Info, sport), sous la maison en chiffres, relues toutes les 10 min.
    var actus = toileActualites(suite, toile), actusA = 0;
    var panneau = toileMinuteursPanneau(pan, function () { panneau.el.hidden = true; });
    bMin.addEventListener("click", function () { panneau.el.hidden = !panneau.el.hidden; panneau.dessiner(); });
    bRap.addEventListener("click", function () {
      toile.ouvrirDemande(null);
      toile.sur.textContent = "Un rappel";
      toile.champ.value = "Rappelle-moi ";
      toile.champ.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Le mode Travail du site (toile-b2.js le dit) : sa carte s'ajoute en tête tant que le mode dure.
    function travail(oui) {
      var f = window.IgorToileEcrans.fabrique("travail");
      if (oui && f && !travailVue) {
        try { travailVue = f(toile); } catch (e) { igorFault(null, e); travailVue = null; }
        if (travailVue) { travailVue.classList.add("travail"); encarts.insertBefore(travailVue, alerte); }
      }
      travailEtat = !!oui;
      if (travailVue) travailVue.hidden = !oui;
    }
    function horloge() {
      var d = new Date();
      var hm = hhmm(d).split(":");
      if (heure.dataset.h !== hm.join(":")) { var avant = heure.dataset.h; heure.dataset.h = hm.join(":"); heure.replaceChildren(document.createTextNode(hm[0])); el("span", "", heure, ":"); var minutes = el("em", "", heure, hm[1]); if (avant) mouvementChiffre(minutes); }
      date.textContent = TOILE_JOURS[d.getDay()] + " " + d.getDate() + " " + TOILE_MOIS[d.getMonth()];
      cours.dessiner();
      if (!panneau.el.hidden) panneau.dessiner();
    }
    function lireMeteo() {
      meteoA = Date.now();
      toile.demander_(toile.api + "/toile/meteo?lieu=maison").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (m) {
        var mt = m && m.meteo;
        // La météo répond qu'elle n'a rien (indisponible) : une panne, pas une carte vide.
        cMeteo.hidden = false;
        if (!mt || !mt.maintenant) { meteo.replaceChildren(); toilePanne(meteo, lireMeteo, "La météo ne répond pas"); return; }
        toileMeteoCarte(cMeteo, meteo, mt);
      }).catch(function (s) {
        if (s === 401 || s === 403) return;
        meteo.replaceChildren(); cMeteo.hidden = false; toilePanne(meteo, lireMeteo, "La météo ne répond pas");
      });
    }
    // La phrase d'Igor : repli silencieux (rien n'est affiché si le cœur ne répond pas ou n'a rien à dire).
    function lirePhrase() {
      phraseA = Date.now();
      toile.demander_(toile.api + "/toile/phrase").then(function (x) {
        // 200 : une phrase ; 204 : rien à dire (la ligne s'efface) ; toute autre réponse est une panne : la phrase d'avant reste.
        if (x.status === 204) return { phrase: "" };
        return x.status === 200 ? x.json() : null;
      }).then(function (j) {
        if (!j) return;
        var t = typeof j.phrase === "string" ? j.phrase.replace(/\s+/g, " ").trim().slice(0, 300) : "";
        phraseIgor.replaceChildren();
        // 0.90.3 : jamais de « … » : la phrase entière, un peu plus petite quand elle est longue.
        phraseIgor.className = "phrase-igor" + (t.length > 170 ? " tres-longue" : t.length > 110 ? " longue" : "");
        if (!t) return;
        var mot = typeof j.mot === "string" && j.mot ? j.mot : "", i = mot ? t.indexOf(mot) : -1;
        if (i < 0) { phraseIgor.textContent = t; return; }
        phraseIgor.appendChild(document.createTextNode(t.slice(0, i)));
        el("span", "", phraseIgor, mot);
        phraseIgor.appendChild(document.createTextNode(t.slice(i + mot.length)));
      }).catch(function () { /* silencieux : la phrase d'avant reste */ });
    }
    // Retour de veille (l'écran se rallume, l'onglet redevient visible) : relue sans attendre les 10 min.
    document.addEventListener("visibilitychange", function () { if (!document.hidden && Date.now() - phraseA > 60000) lirePhrase(); });
    var epingleVu = "";
    // L'arrêt épinglé a changé (l'Explorer) : les passages sont relus tout de suite.
    function epingleChange() { var k = JSON.stringify(exArretEpingle()); if (k !== epingleVu) { epingleVu = k; passagesA = 0; } }
    // Un passage : sa pastille aux couleurs de la ligne ; touché, l'Explorer ouvre la fiche de l'arrêt, cette
    // ligne mise en avant avec ses prochains départs (explorer-plus.js, toile-explorer.js).
    function lignePassage(d, arret) {
      var mode = { metro: "Métro", rer: "RER", tram: "Tram", bus: "Bus" }[String(d.mode || "").toLowerCase()] || exTexte(String(d.mode || ""), 20);
      var l = el("button", "ligne", pass); l.type = "button";
      exPastille(l, mode, exTexte(String(d.ligne || ""), 12), d.couleur, d.texte);
      var n = el("span", "n", l, exTexte(String(d.direction || ""), 60));
      // Un favori dit son arrêt : chacun a le sien.
      if (d.favori && arret && arret.nom) el("small", "", n, exTexte(String(arret.nom), 60) + (d.retard ? " · retard " + d.retard + " min" : ""));
      else if (d.retard) el("small", "r", n, "retard " + d.retard + " min");
      // Les minutes, à droite ; en ambre quand il faut partir (2 min ou moins).
      var h = el("span", "h" + (d.min <= 2 ? " proche" : ""), l, d.min <= 0 ? "à quai" : String(d.min));
      if (d.min > 0) el("small", "", h, " min");
      l.setAttribute("aria-label", (arret && arret.nom ? arret.nom + " : ligne " : "Ligne ") + (d.ligne || d.mode || "") + " vers " + (d.direction || "") + " : ouvrir l'arrêt dans l'Explorer");
      l.addEventListener("click", function () {
        nav.aller("explorer");
        if (arret) exDemanderArret({ nom: arret.nom, lat: arret.lat, lon: arret.lon, ligne: d.ligne || d.mode, direction: d.direction });
      });
    }
    // « Aucun départ » cite la ligne réglée, quand il y en a une.
    function aucunDepart(reglage) { return reglage && reglage.ligne ? "Aucun départ de la ligne " + String(reglage.ligne).slice(0, 20) + " dans les 2 h." : "Aucun départ dans les 2 h."; }
    // Le nom de l'arrêt : dit au lecteur d'écran et par chaque ligne ; le croquis ne l'écrit pas (la fiche, au toucher, oui).
    function passagesDe(nom) { cPass.setAttribute("aria-label", tPass.textContent + (nom ? " · " + String(nom).slice(0, 80) : "")); }
    // Les favoris du téléphone d'abord (le site les donne, l'arrêt favori le plus proche de la maison en premier), puis
    // les départs de l'arrêt du mur, trois lignes en tout ; un départ déjà montré en favori n'est pas répété.
    function passagesMontrer(favoris, lignes, arret, reglage) {
      pass.replaceChildren(); cPass.hidden = false;
      passagesDe(favoris.length ? "" : arret && arret.nom);
      var pareil = function (x) { return [x.ligne, x.direction].join("|").toLowerCase(); }, vus = favoris.map(pareil);
      favoris.slice(0, 3).forEach(function (f) { lignePassage(Object.assign({}, f, { favori: true }), f.arret); });
      lignes.filter(function (d) { return vus.indexOf(pareil(d)) < 0; }).slice(0, Math.max(0, 3 - favoris.length)).forEach(function (d) { lignePassage(d, arret); });
      if (!pass.firstChild) el("div", "vide", pass, aucunDepart(reglage));
    }
    function passagesEnPanne(favoris) {
      if (Array.isArray(favoris) && favoris.length) { passagesMontrer(favoris, [], null, null); return; }
      pass.replaceChildren(); cPass.hidden = false; toilePanne(pass, chargerPassages, "Les passages ne répondent pas");
    }
    function passagesGroupes(l) { return exGrouper(l).map(function (g) { return { min: g.mins[0], ligne: g.ligne, mode: g.mode, direction: g.direction, retard: g.retard, couleur: g.couleur, texte: g.texte }; }); }
    // Les passages par le chemin de la fiche d'arrêt d'Explorer (l'arrêt le plus proche de la maison, par la porte
    // d'igor-geo du mur) : le repli quand le site ne les donne pas ; sinon, la panne.
    function passagesRepli(favoris) {
      if (favoris.length >= 3) { passagesMontrer(favoris, [], null, null); return; }
      exPassagesProches(exGeo(toile)).then(function (x) {
        if (!x) { passagesEnPanne(favoris); return; }
        passagesMontrer(favoris, passagesGroupes(x.r.departures), { nom: x.arret.name, lat: x.arret.lat, lon: x.arret.lon }, null);
      }, function () { passagesEnPanne(favoris); });
    }
    function chargerPassages() {
      passagesA = Date.now();
      // Un arrêt épinglé depuis l'Explorer (explorer-fiches.js) : ses passages, par la porte d'igor-geo du mur.
      var epingle = exArretEpingle();
      toile.demander_(toile.api + "/toile/passages").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).catch(function (s) { if (s === 401 || s === 403) return Promise.reject(s); return null; }).then(function (p) {
        var favoris = (p && Array.isArray(p.favoris) ? p.favoris : []).filter(function (f) { return f && f.arret; });
        if (epingle && favoris.length < 3) {
          return exGeo(toile).passages(epingle).then(function (r) {
            if (!r || r.enabled === false || r.ok === false) { passagesEnPanne(favoris); return; }
            passagesMontrer(favoris, passagesGroupes(r.departures), { nom: epingle.name, lat: epingle.lat, lon: epingle.lon }, r.reglage);
          }, function () { passagesEnPanne(favoris); });
        }
        // Aucun arrêt connu près de la maison, aucun favori : la carte ne s'affiche pas (un arrêt s'épingle dans l'Explorer).
        if (p && p.etat === "aucun" && !favoris.length) { pass.replaceChildren(); cPass.hidden = true; return; }
        if (p && p.etat === "aucun") { passagesMontrer(favoris, [], null, null); return; }
        if (!p || p.etat !== "ok" || !p.arret) { passagesRepli(favoris); return; }
        passagesMontrer(favoris, p.departs, { nom: p.arret.nom }, p.reglage);
      }).catch(function () { /* session perdue : la toile le dit */ });
    }
    // La suite d'un « Oui » : l'écran demandé, par les moyens de navigation de la toile.
    function ouvrirEcran(cible) {
      if (!cible || typeof cible.ecran !== "string") return;
      // Les passages se lisent sur l'Explorer (en haut) ; la fiche, en fenêtre quand la toile sait en ouvrir.
      if (cible.ecran === "explorer" || cible.ecran === "passages") { nav.aller("explorer"); return; }
      if (cible.ecran === "fiche" && typeof cible.ref === "string") toileMomentsFiche(toile, cible.ref);
    }
    function optionsMoments(a) {
      return {
        moments: a.moments, autres: a.autres,
        repondre: function (id, choix) { return toileMomentsRepondre(toile, id, choix); },
        ouvrir: ouvrirEcran,
        confirmer: function (q) { return window.IgorConfirmer ? window.IgorConfirmer(q) : Promise.resolve(false); },
        agir: function (jeton, ligne, etat, confirme) { return piecesAgir(toile.contexte(), jeton, ligne, etat, confirme); },
        tous: function () { return toile.demander_(toile.api + "/toile/accueil?tous=1").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (j) { return j.moments; }); },
        apres: function () { nav.relire(); }
      };
    }
    function dessiner(a) {
      // « En ce moment » s'ajoute aux encarts du croquis ; ce que l'agenda ou l'épinglé montrent déjà n'y revient pas.
      reveil.donner(a.reveil);
      var jour = Array.isArray(a.agenda) ? a.agenda : [], epinglees = Array.isArray(a.epingles) ? a.epingles : [];
      var moments = (Array.isArray(a.moments) ? a.moments : []).filter(function (m) {
        if (m && m.genre === "epingle") return !epinglees.length;
        return !(m && m.genre === "bientot" && jour.some(function (o) { return o.titre && String(m.titre || "").indexOf(o.titre) >= 0; }));
      });
      if (moments.length) toileMoments(zoneMoments, optionsMoments(Object.assign({}, a, { moments: moments }))); else { zoneMoments.replaceChildren(); zoneMoments.hidden = true; }
      agenda.replaceChildren();
      var enPanne = Array.isArray(a.pannes) && a.pannes.indexOf("agenda") >= 0;
      // Rien à l'agenda : pas de carte. L'agenda illisible : la carte le dit.
      cAg.hidden = !enPanne && !jour.length && !a.demain;
      if (enPanne) toilePanne(agenda, nav.relire, "L'agenda ne répond pas");
      jour.slice(0, 3).forEach(function (o) { ligneAgenda(o, false); });
      if (a.demain && jour.length < 3) ligneAgenda(a.demain, true);
      var reste = jour.length - 3, tAg = cAg.querySelector(".t"), plus = tAg.querySelector(".plus");
      if (plus) plus.remove();
      if (reste > 0) el("span", "plus", tAg, "+ " + reste);
      cEp.replaceChildren();
      cEp.hidden = !epinglees.length;
      epinglees.forEach(function (r) {
        var l = el("div", "epingle", cEp); toileTrait("epingle", l);
        var q = el("div", "q", l); el("span", "t", q, "Épinglé"); el("b", "", q, r.question || r.phrase || "Composition");
        var etat = el("span", "p-etat", l);
        var b = el("button", "g", l, "Rouvrir"); b.type = "button";
        b.addEventListener("click", function () { toileRouvrir(toile, r.id, etat); });
      });
      var n = a.allumes && a.allumes.n || 0, jeton = a.allumes && a.allumes.jeton;
      eteindre.replaceChildren();
      var b = toileBoutonJeton(eteindre, "", jeton, toile, "eteindre" + (n ? " allume" : ""));
      toileTrait("marche", b); el("b", "", b, "Tout éteindre");
      if (n) el("small", "", b, n + (n > 1 ? " allumées" : " allumée"));
    }
    // Une ligne de l'agenda : le trait de la couleur du calendrier, le titre, l'heure et la durée quand elles sont connues.
    function ligneAgenda(o, demain) {
      var l = el("button", "ligne" + (demain ? " demain" : ""), agenda); l.type = "button";
      var tr = el("span", "trait", l);
      if (!demain && /^#[0-9a-f]{6}$/i.test(o.couleur || "")) tr.style.background = o.couleur;
      var n = el("span", "n", l, (demain ? "Demain · " : "") + String(o.titre || "").slice(0, 60));
      var duree = !o.journee && typeof o.fin === "number" && o.fin > o.debut ? Math.round((o.fin - o.debut) / 60000) : 0;
      el("small", "", n, o.journee ? "toute la journée" : hhmm(new Date(o.debut)) + (duree && !demain ? " · " + toileDureeDite(duree) : ""));
      l.addEventListener("click", function () { var mur = window.igorMur; if (mur && typeof mur.ouvrirOnglet === "function") mur.ouvrirOnglet("agenda"); });
    }
    function lecteurB2() {
      var f = window.IgorToileEcrans.fabrique("mini-lecteur");
      if (!f || lecteur.dataset.rempli) return;
      // `montrer(joue, permise)` : la case n'existe que quand quelque chose joue ; sinon le raccourci « Musique »,
      // si la musique est réglée et permise à ce mur.
      var montrer = function (joue, permise) {
        lecteur.hidden = !joue; cMus.hidden = !!joue || !permise;
        // La pastille verte du croquis sur « Son » de la barre : quelque chose joue.
        var bs = (toile.r || pan.getRootNode()).querySelector(".barre .son");
        if (bs) bs.classList.toggle("joue", !!joue);
      };
      try { var n = f(toile, montrer); if (n instanceof HTMLElement) { lecteur.replaceChildren(n); lecteur.dataset.rempli = "1"; } } catch (e) { igorFault(null, e); }
    }
    return {
      donnees: function (a) { dernier = a; dessiner(a); },
      // L'accueil lui-même ne répond pas : le bandeau commun, en tête (toile-ecrans.js).
      panne: function (oui, reessayer) { if (oui) toilePanne(alerte, reessayer); else toilePanneOter(alerte); },
      // Entrer dans le mode Travail ou le quitter : plus de bascule à l'écran ; un raccourci futur ou un essai l'appelle.
      travailOuvrir: function () { travail(true); if (travailVue && travailVue.ouvrir) travailVue.ouvrir(); },
      travailQuitter: function () { var avant = travailEtat; travail(false); if (avant && travailVue && travailVue.quitter) travailVue.quitter(function () { travail(true); }); },
      travailActif: function (oui) { if (travailEtat !== !!oui) travail(!!oui); },
      montrer: function () {
        bPages.hidden = !window.IgorToileB2;
        lecteurB2(); horloge();
        if (Date.now() - phraseA > 60000) lirePhrase();
        if (Date.now() - meteoA > 600000) lireMeteo();
        if (Date.now() - chiffresA > 300000) { chiffresA = Date.now(); chiffres.lire(); }
        if (Date.now() - actusA > TOILE_ACTUALITES_MS) { actusA = Date.now(); actus.lire(); }
        epingleChange();
        if (Date.now() - passagesA > 60000) chargerPassages();
      },
      tic: function () {
        horloge();
        if (Date.now() - phraseA > TOILE_PHRASE_MS) lirePhrase();
        if (Date.now() - meteoA > 600000) lireMeteo();
        if (Date.now() - chiffresA > 300000) { chiffresA = Date.now(); chiffres.lire(); }
        if (Date.now() - actusA > TOILE_ACTUALITES_MS) { actusA = Date.now(); actus.lire(); }
        epingleChange();
        if (Date.now() - passagesA > 60000) chargerPassages();
      },
      cacher: function () { panneau.el.hidden = true; },
      // « Accueil » : les panneaux fermés. Ni la bascule ni les cartes ne changent (une carte vide reste cachée).
      fermerPanneaux: function () { panneau.el.hidden = true; horloge(); epingleChange(); if (!passagesA) chargerPassages(); },
      // Les mots de la maison, pour le clavier : les noms des appareils que la page lit.
      hass: function (h) {
        var noms = [];
        Object.keys((h && h.states) || {}).slice(0, 400).forEach(function (id) { var n = h.states[id].attributes && h.states[id].attributes.friendly_name; if (typeof n === "string") noms.push(n); });
        window.IgorMotsMaison = noms;
      },
      oublier: function () {
        dernier = null; reveil.oublier(); zoneMoments.replaceChildren(); zoneMoments.hidden = true; meteo.replaceChildren(); pass.replaceChildren(); agenda.replaceChildren(); cEp.replaceChildren(); eteindre.replaceChildren(); meteoA = passagesA = phraseA = chiffresA = actusA = 0; chiffres.oublier(); actus.oublier(); phraseIgor.replaceChildren(); window.IgorMotsMaison = [];
        [cMeteo, cPass, cAg, cEp].forEach(function (c) { c.hidden = true; });
        toilePanneOter(alerte);
      }
    };
  }
