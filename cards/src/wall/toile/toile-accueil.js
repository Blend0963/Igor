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
  var TOILE_PICTOS_BAS = {
    minuteur: "M9 1h6v2H9zm3 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm1 9.6V8h-2v6.4l4.2 2.5 1-1.7z",
    rappel: "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11a6 6 0 0 0-5-5.9V4a1 1 0 0 0-2 0v1.1A6 6 0 0 0 6 11v5l-2 2v1h16v-1z",
    explorer: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.5 5.5-2.6 6.4-6.4 2.6 2.6-6.4z",
    pages: "M3 4h18v16H3zm2 4v10h14V8z",
    recents: "M13 3a9 9 0 0 0-9 9H1l3.9 3.9L8.8 12H6a7 7 0 1 1 2.1 5l-1.4 1.4A9 9 0 1 0 13 3zm-1 5v5l4.3 2.5.7-1.2-3.5-2.1V8z",
    musique: "M9 3v11.3A3.5 3.5 0 1 0 11 17V8h7V3z",
    eteindre: "M11 2h2v10h-2zM7.1 4.9l1.4 1.4A6 6 0 1 0 15.5 6.3l1.4-1.4A8 8 0 1 1 7.1 4.9z"
  };
  var TOILE_ACCUEIL_CSS = [
    // La matière (croquis 175, mur A) : chaque encart est la même plaque en relief, son titre une étiquette ; les
    // écarts laissent la place des ombres (deux encarts voisins ne se touchent pas). Les boutons : la pilule commune.
    ".accueil .carte { margin-bottom: 26px; " + MATIERE.carte + " }",
    ".accueil .carte .t { font-size: 19px; margin-bottom: 16px; " + MATIERE.etiquette + " }",
    ".accueil button.g { border-radius: 36px; " + MATIERE.pilule + " } .accueil button.g.rouge { " + MATIERE.danger + " } .accueil button.g.on { " + MATIERE.choisi + " }",
    ".accueil .phrase-igor { font-size: 36px; line-height: 1.3; margin: 0 0 20px; color: var(--t-fg); } .accueil .phrase-igor.longue { font-size: 31px; } .accueil .phrase-igor.tres-longue { font-size: 27px; line-height: 1.25; } .accueil .phrase-igor:empty { display: none; } .accueil .phrase-igor .mot { color: var(--t-amber); }",
    ".accueil .heure.ouvrable, .accueil .date.ouvrable, .accueil .phrase-igor[role=button] { cursor: pointer; } .accueil .date.ouvrable { min-height: 56px; }",
    // L'heure et la date ne prennent que leur largeur : le vide à leur droite n'ouvre pas l'agenda.
    ".accueil .heure.ouvrable, .accueil .date.ouvrable { width: fit-content; max-width: 100%; }",
    // 0.94.0 : le même ciel dessiné qu'à l'écran Météo, en petit, derrière la température (meteo-scene.js).
    ".accueil .ciel.avec-scene { position: relative; overflow: hidden; border-radius: 22px; padding: 22px 28px; min-height: 120px; align-items: center; } .accueil .ciel.avec-scene > :not(.ms):not(.baie) { position: relative; z-index: 1; text-shadow: 0 1px 10px rgba(0, 0, 0, 0.45); }",
    ".accueil .ciel .baie > svg { width: 100%; height: 100%; align-self: auto; }",
    ".accueil .ciel .ms { position: absolute; left: 0; top: 0; right: 0; bottom: 0; } .accueil .ciel .ms > svg { position: absolute; width: 100%; height: 100%; fill: none; align-self: auto; }",
    ".accueil .carte.meteo.ouvrable { cursor: pointer; } .accueil .carte.meteo.ouvrable:active { opacity: 0.75; }",
    ".accueil .heure { font-size: 150px; line-height: 1; color: var(--t-fg); " + MATIERE.num + " }",
    ".accueil .date { color: var(--t-dim); font-size: 30px; margin: 6px 0 26px; }",
    ".accueil .ciel { display: flex; align-items: baseline; gap: 18px; } .accueil .ciel b { font-family: var(--t-num); font-weight: 300; font-size: 64px; } .accueil .ciel span { font-size: 28px; color: var(--t-dim); } .accueil .ciel svg { width: 60px; height: 60px; fill: var(--t-fg); align-self: center; } .accueil .heures svg { display: block; width: 34px; height: 34px; margin: 4px auto 0; fill: var(--t-fg); }",
    ".accueil .heures { display: flex; gap: 10px; margin-top: 14px; overflow-x: auto; } .accueil .heures div { flex: 0 0 96px; text-align: center; padding: 10px 0; font-size: 22px; color: var(--t-dim); } .accueil .heures b { display: block; font-family: var(--t-num); font-weight: 400; font-size: 30px; color: var(--t-fg); } .accueil .heures i { display: block; font-style: normal; color: var(--t-blue); font-size: 20px; }",
    ".accueil .ligne { display: flex; align-items: center; gap: 18px; font-size: 28px; padding: 8px 0; } .accueil .ligne .h { font-family: var(--t-num); color: var(--t-amber); min-width: 120px; } .accueil .ligne .l { min-width: 90px; text-align: center; border-radius: var(--t-r-petit); padding: 4px 10px; " + MATIERE.creuxFin + " } .accueil .ligne .r { color: var(--t-red); font-size: 22px; }",
    ".accueil button.ligne { width: 100%; min-height: 64px; background: transparent; color: var(--t-fg); text-align: left; border-radius: 0; }",
    // Un filet entre deux lignes d'un encart (passages, agenda).
    ".accueil .passages .ligne + .ligne, .accueil .agenda .ligne + .ligne { " + MATIERE.filet + " }",
    // Les passages comme au croquis 134 : la pastille carrée de la ligne, la direction, le retard en ambre, les minutes
    // à droite en grand (l'ordre visuel seulement : le bouton et son contenu restent ceux de lignePassage).
    ".accueil .passages .ligne .pastille { order: 0; min-width: 64px; height: 56px; padding: 0 12px; border-radius: 14px; font-size: 30px; }",
    ".accueil .passages .ligne > span:not(.h):not(.r) { order: 1; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".accueil .passages .ligne .r { order: 2; color: var(--t-amber); font-size: 22px; flex: none; }",
    ".accueil .passages .ligne .h { order: 3; min-width: 0; flex: none; color: var(--t-fg); font-size: 40px; text-align: right; }",
    ".accueil .ligne .pastille { display: inline-grid; place-items: center; min-width: 64px; height: 44px; padding: 0 10px; border-radius: 22px; font-style: normal; font-weight: 600; font-size: 22px; font-family: var(--t-num); white-space: nowrap; }",
    ".accueil .epingle { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 6px 0; font-size: 26px; }",
    ".accueil .bas { position: relative; display: flex; flex-wrap: wrap; gap: 18px; padding-top: 14px; background: transparent; box-shadow: none; backdrop-filter: none; align-items: stretch; }",
    ".accueil .bas > * { flex: 1 1 150px; min-height: 120px; min-width: 0; } .accueil .bas > [hidden] { display: none; } .accueil .bas button { height: 120px; width: 100%; padding: 16px 8px; box-sizing: border-box; font-size: 24px; line-height: 1.15; color: var(--t-fg); " + MATIERE.tuile + " }",
    // Le mini-lecteur : sa propre rangée, au-dessus des raccourcis, seulement quand quelque chose joue.
    ".accueil .bas .lecteur { flex: 0 0 100%; order: -1; min-height: 0; }",
    ".accueil .carte.travail { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; } .accueil .carte.travail .t { margin: 0; flex: 1; }",
    // « Tout éteindre » : des lampes sont allumées, la tuile est en verre ambre (comme une tuile allumée de la Maison).
    ".accueil .bas .eteindre { color: var(--t-amber); } .accueil .bas button.eteindre.allume { " + MATIERE.verre + " color: var(--t-fg); } .accueil .bas button.eteindre.allume svg { " + MATIERE.verreTexte + " opacity: 1; }",
    // « Tout éteindre » est dans deux boîtes (span) : elles s'étirent pour que sa tuile ait la hauteur de ses voisines.
    ".accueil .bas > span, .accueil .bas > span > span { display: flex; align-items: stretch; margin: 0; padding: 0; min-width: 0; } .accueil .bas > span > span { flex: 1; } .accueil .bas > span > span > button { flex: 1; height: 120px; margin: 0; } .accueil .bas > span .p-etat:empty { display: none; }",
    // Les pictogrammes des raccourcis (croquis 134) : au-dessus du libellé.
    ".accueil .bas button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; } .accueil .bas button svg { width: 32px; height: 32px; fill: currentColor; flex: none; opacity: .85; }",
    // L'en-tête du croquis : l'œil et IGOR à gauche, « Vous êtes là » à droite (la page n'est ouverte que clé présente).
    ".accueil .entete { display: flex; align-items: center; gap: 16px; min-height: 56px; margin: -8px 0 18px; }",
    ".accueil .entete .oeil { width: 34px; height: 34px; border-color: var(--t-red); } .accueil .entete .oeil i { background: var(--t-red); }",
    ".accueil .entete .nom { font: 500 30px var(--t-num); letter-spacing: 0.28em; flex: 1; }",
    ".accueil .entete .la { color: var(--t-dim); font-size: 25px; display: flex; align-items: center; gap: 12px; } .accueil .entete .la::before { content: ''; width: 14px; height: 14px; border-radius: 50%; background: var(--t-green); }",
    ".accueil .panneau-min { position: absolute; left: 40px; right: 40px; bottom: calc(var(--barre-h) + 140px); z-index: 25; padding: 28px; display: flex; flex-direction: column; gap: 18px; " + MATIERE.panneau + " }",
    ".accueil .panneau-min .t { font-size: 30px; } .accueil .panneau-min .durees { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; } .accueil .panneau-min button { height: 84px; font-size: 28px; border-radius: 42px; " + MATIERE.pilule + " }",
    ".accueil .panneau-min .m { display: flex; align-items: center; gap: 16px; font-size: 28px; } .accueil .panneau-min .m .n { flex: 1; } .accueil .panneau-min .m b { font-size: 40px; " + MATIERE.num + " } .accueil .panneau-min .m.fini b { color: var(--t-amber); } .accueil .panneau-min .m button { min-width: 160px; }",
    ".accueil .minuteurs-cours { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; } .accueil .minuteurs-cours span { --c: var(--t-c-sarcelle); border-radius: 24px; padding: 8px 18px; font-size: 26px; font-family: var(--t-num); font-variant-numeric: tabular-nums; " + MATIERE.actif + " }"
  ].join("\n") + "\n" + TOILE_MOMENTS_CSS;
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
  function toileAccueil(pan, toile, nav) {
    var vue = el("div", "vue-accueil", pan);
    var entete = el("div", "entete", vue), oeil = el("span", "oeil", entete); el("i", "", oeil);
    el("span", "nom", entete, "IGOR");
    if (toile.presence) toile.presence.puce(entete); else el("span", "la", entete, "Mode maison");
    var travailVue = null, travailEtat = false, meteoA = 0, passagesA = 0, dernier = null;
    var phraseIgor = el("div", "phrase-igor", vue), phraseA = 0;
    phraseIgor.setAttribute("aria-live", "polite");
    var heure = el("div", "heure", vue), date = el("div", "date", vue);
    var cours = el("div", "minuteurs-cours", vue);
    // L'emplacement du bandeau de panne de l'accueil (toilePanne), puis les cartes : chacune reste cachée tant
    // qu'elle n'a rien à montrer.
    var alerte = el("div", "alerte", vue);
    var zoneMoments = el("div", "moments", vue); zoneMoments.hidden = true;
    var cMeteo = el("div", "carte meteo", vue); el("div", "t", cMeteo, "Météo à la maison"); var meteo = el("div", "", cMeteo);
    var reveil = toileReveilCarte(vue, pan, toile, function () { if (nav.relire) nav.relire(); });
    var chiffres = toileChiffres(vue, toile), chiffresA = 0;
    // 0.91.0 : les actualités (AFP, France Info, sport), sous la maison en chiffres, relues toutes les 10 min.
    var actus = toileActualites(vue, toile), actusA = 0;
    var cPass = el("div", "carte passages", vue); var tPass = el("div", "t", cPass, "Prochains passages"); var pass = el("div", "", cPass);
    var cAg = el("div", "carte agenda", vue); el("div", "t", cAg, "Aujourd'hui"); var agenda = el("div", "", cAg);
    var cEp = el("div", "carte epingles", vue); el("div", "t", cEp, "Épinglé"); var epingles = el("div", "", cEp);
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
    var bas = el("div", "bas", pan);
    // Le mini-lecteur (toile-musique.js, IgorToileEcrans.enregistrer("mini-lecteur", …)) : caché quand rien ne joue.
    var lecteur = el("div", "lecteur", bas, "");
    lecteur.hidden = true;
    var eteindre = el("span", "", bas);
    var bMin = el("button", "minuteur", bas, "Minuteur"); bMin.type = "button";
    var bRap = el("button", "rappel", bas, "Rappel"); bRap.type = "button";
    // « Pages » (le navigateur du mur, toile-b2.js) et « Musique » (toile-musique.js, quand rien ne joue).
    var bExp = el("button", "explorer", bas, "Explorer"); bExp.type = "button";
    bExp.addEventListener("click", function () { nav.aller("explorer"); });
    // 0.96.1 : « Récents » s'ouvre ici ; le glisser vers le haut l'ouvrait en voulant faire défiler l'accueil.
    var bRec = el("button", "recents", bas, "Récents"); bRec.type = "button";
    bRec.addEventListener("click", function () { nav.recents(); });
    var bPages = el("button", "pages", bas, "Pages"); bPages.type = "button";
    bPages.addEventListener("click", function () { if (window.IgorToileB2) window.IgorToileB2.ouvrirPages(); });
    var bMus = el("button", "musique", bas, "Musique"); bMus.type = "button";
    [[bMin, TOILE_PICTOS_BAS.minuteur], [bRap, TOILE_PICTOS_BAS.rappel], [bExp, TOILE_PICTOS_BAS.explorer], [bRec, TOILE_PICTOS_BAS.recents], [bPages, TOILE_PICTOS_BAS.pages], [bMus, TOILE_PICTOS_BAS.musique]].forEach(function (x) { x[0].prepend(toilePicto(x[1])); });
    bMus.hidden = true;
    bMus.addEventListener("click", function () { if (window.IgorToileMusique) window.IgorToileMusique.ouvrir(); });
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
        if (travailVue) { travailVue.classList.add("travail"); vue.insertBefore(travailVue, alerte); }
      }
      travailEtat = !!oui;
      if (travailVue) travailVue.hidden = !oui;
    }
    function horloge() {
      var d = new Date();
      heure.textContent = hhmm(d);
      date.textContent = TOILE_JOURS[d.getDay()] + " " + d.getDate() + " " + TOILE_MOIS[d.getMonth()];
      cours.replaceChildren();
      var t = Date.now();
      toileMinuteursTic().forEach(function (m) { el("span", "", cours, m.pause != null ? "⏸ " + toileReste(m.pause) : m.fin > t ? "⏱ " + toileReste(m.fin - t) : "⏱ terminé"); });
      if (!panneau.el.hidden) panneau.dessiner();
    }
    function lireMeteo() {
      meteoA = Date.now();
      toile.demander_(toile.api + "/toile/meteo?lieu=maison").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (m) {
        meteo.replaceChildren();
        var mt = m && m.meteo;
        // La météo répond qu'elle n'a rien (indisponible) : une panne, pas une carte vide.
        if (!mt || !mt.maintenant) { cMeteo.hidden = false; toilePanne(meteo, lireMeteo, "La météo ne répond pas"); return; }
        cMeteo.hidden = false;
        var c = el("div", "ciel avec-scene", meteo);
        // La baie (croquis 166, F3) : le paysage derrière la température.
        meteoBaieMonter(c, meteoDouxCiel(mt.maintenant.code != null ? mt.maintenant.code : mt.maintenant.condition, mt.maintenant.jour));
        // Le pictogramme du ciel (toile-meteo.js : codes WMO et conditions de Home Assistant), le soir en lune.
        meteoMurIcone(mt.maintenant.code != null ? mt.maintenant.code : mt.maintenant.condition, mt.maintenant.jour, c, 60);
        el("b", "", c, piecesDeg(mt.maintenant.temp));
        el("span", "", c, piecesCiel(mt.maintenant.code));
        var hs = el("div", "heures", meteo);
        (Array.isArray(mt.heures) ? mt.heures : []).slice(0, 12).forEach(function (h) {
          var d = el("div", "", hs);
          var t = new Date(h.t);
          d.appendChild(document.createTextNode(isFinite(t.getTime()) ? pad(t.getHours()) + " h" : ""));
          meteoMurIcone(h.code != null ? h.code : h.condition, h.jour, d, 34);
          el("b", "", d, piecesDeg(h.temp));
          if (typeof h.pluieProba === "number" && h.pluieProba >= 30) el("i", "", d, Math.round(h.pluieProba) + " %");
        });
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
        el("span", "mot", phraseIgor, mot);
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
      el("span", "h", l, d.min <= 0 ? "à quai" : d.min + " min");
      exPastille(l, mode, exTexte(String(d.ligne || ""), 12), d.couleur, d.texte);
      el("span", "", l, exTexte(String(d.direction || ""), 60));
      if (d.retard) el("span", "r", l, "+" + d.retard + " min");
      l.setAttribute("aria-label", "Ligne " + (d.ligne || d.mode || "") + " vers " + (d.direction || "") + " : ouvrir l'arrêt dans l'Explorer");
      l.addEventListener("click", function () {
        nav.aller("explorer");
        if (arret) exDemanderArret({ nom: arret.nom, lat: arret.lat, lon: arret.lon, ligne: d.ligne || d.mode, direction: d.direction });
      });
    }
    // « Aucun départ » cite la ligne réglée, quand il y en a une.
    function aucunDepart(reglage) { return reglage && reglage.ligne ? "Aucun départ de la ligne " + String(reglage.ligne).slice(0, 20) + " dans les 2 h." : "Aucun départ dans les 2 h."; }
    function passagesEnPanne() { pass.replaceChildren(); cPass.hidden = false; toilePanne(pass, chargerPassages, "Les passages ne répondent pas"); }
    // Les passages par le chemin de la fiche d'arrêt d'Explorer (l'arrêt le plus proche de la maison, par la porte
    // d'igor-geo du mur) : le repli quand le site ne les donne pas ; sinon, la panne.
    function passagesRepli() {
      exPassagesProches(exGeo(toile)).then(function (x) {
        if (!x) { passagesEnPanne(); return; }
        tPass.textContent = "Prochains passages · " + x.arret.name;
        pass.replaceChildren(); cPass.hidden = false;
        var groupes = exGrouper(x.r.departures);
        if (!groupes.length) { el("div", "vide", pass, aucunDepart(null)); return; }
        groupes.slice(0, 4).forEach(function (g) { lignePassage({ min: g.mins[0], ligne: g.ligne, mode: g.mode, direction: g.direction, retard: g.retard, couleur: g.couleur, texte: g.texte }, { nom: x.arret.name, lat: x.arret.lat, lon: x.arret.lon }); });
      }, passagesEnPanne);
    }
    function chargerPassages() {
      passagesA = Date.now();
      // Un arrêt épinglé depuis l'Explorer (explorer-fiches.js) : ses passages, par la porte d'igor-geo du mur.
      var epingle = exArretEpingle();
      if (epingle) {
        tPass.textContent = "Prochains passages · " + epingle.name;
        exGeo(toile).passages(epingle).then(function (r) {
          if (!r || r.enabled === false || r.ok === false) { passagesEnPanne(); return; }
          pass.replaceChildren(); cPass.hidden = false;
          var groupes = exGrouper(r.departures);
          if (!groupes.length) { el("div", "vide", pass, aucunDepart(r.reglage)); return; }
          groupes.slice(0, 4).forEach(function (g) { lignePassage({ min: g.mins[0], ligne: g.ligne, mode: g.mode, direction: g.direction, retard: g.retard, couleur: g.couleur, texte: g.texte }, { nom: epingle.name, lat: epingle.lat, lon: epingle.lon }); });
        }, passagesEnPanne);
        return;
      }
      toile.demander_(toile.api + "/toile/passages").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (p) {
        // Aucun arrêt connu près de la maison : la carte ne s'affiche pas (un arrêt s'épingle dans l'Explorer).
        if (p && p.etat === "aucun") { pass.replaceChildren(); cPass.hidden = true; return; }
        if (!p || p.etat !== "ok" || !p.arret) { tPass.textContent = "Prochains passages"; passagesRepli(); return; }
        pass.replaceChildren(); cPass.hidden = false;
        tPass.textContent = "Prochains passages · " + p.arret.nom;
        if (!p.departs.length) el("div", "vide", pass, aucunDepart(p.reglage));
        p.departs.slice(0, 4).forEach(function (d) { lignePassage(d, { nom: p.arret.nom }); });
      }).catch(function (s) { if (s !== 401 && s !== 403) { tPass.textContent = "Prochains passages"; passagesRepli(); } });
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
      // Composé : « En ce moment » remplace l'agenda et l'épinglé de l'ancienne réponse.
      reveil.donner(a.reveil);
      var compose = Array.isArray(a.moments);
      if (compose) toileMoments(zoneMoments, optionsMoments(a)); else { zoneMoments.replaceChildren(); zoneMoments.hidden = true; }
      agenda.replaceChildren();
      var enPanne = Array.isArray(a.pannes) && a.pannes.indexOf("agenda") >= 0;
      // Rien à l'agenda : pas de carte. L'agenda illisible : la carte le dit.
      cAg.hidden = compose || (!enPanne && !(a.agenda && a.agenda.length));
      if (enPanne && !compose) toilePanne(agenda, nav.relire, "L'agenda ne répond pas");
      (a.agenda || []).forEach(function (o) {
        var l = el("div", "ligne", agenda);
        el("span", "h", l, o.journee ? "journée" : hhmm(new Date(o.debut)));
        el("span", "", l, String(o.titre || "").slice(0, 60));
      });
      epingles.replaceChildren();
      cEp.hidden = compose || !(a.epingles && a.epingles.length);
      (a.epingles || []).forEach(function (r) {
        var l = el("div", "epingle", epingles);
        el("span", "", l, r.question || r.phrase || "Composition");
        var b = el("button", "g", l, "Rouvrir"); b.type = "button";
        var etat = el("span", "p-etat", l);
        b.addEventListener("click", function () { toileRouvrir(toile, r.id, etat); });
      });
      eteindre.replaceChildren();
      var n = a.allumes && a.allumes.n || 0;
      var b = toileBoutonJeton(eteindre, n ? "Tout éteindre (" + n + ")" : "Tout éteindre", a.allumes && a.allumes.jeton, toile, "eteindre" + (n ? " allume" : ""));
      b.prepend(toilePicto(TOILE_PICTOS_BAS.eteindre));
    }
    function lecteurB2() {
      var f = window.IgorToileEcrans.fabrique("mini-lecteur");
      if (!f || lecteur.dataset.rempli) return;
      // `montrer(joue, permise)` : la case n'existe que quand quelque chose joue ; sinon le raccourci « Musique »,
      // si la musique est réglée et permise à ce mur.
      var montrer = function (joue, permise) {
        lecteur.hidden = !joue; bMus.hidden = !!joue || !permise;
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
        dernier = null; reveil.oublier(); zoneMoments.replaceChildren(); zoneMoments.hidden = true; meteo.replaceChildren(); pass.replaceChildren(); agenda.replaceChildren(); epingles.replaceChildren(); eteindre.replaceChildren(); meteoA = passagesA = phraseA = chiffresA = actusA = 0; chiffres.oublier(); actus.oublier(); phraseIgor.replaceChildren(); window.IgorMotsMaison = [];
        [cMeteo, cPass, cAg, cEp].forEach(function (c) { c.hidden = true; });
        toilePanneOter(alerte);
      }
    };
  }
