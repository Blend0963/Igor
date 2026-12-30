  // ----- l'Explorer du mur (croquis 127, variante B ; croquis 196, le bloc de ville) -----
  // En haut, la recherche ; dessous, un bloc de ville en relief (toile-explorer-bloc-*.js) qui s'ouvre en carte à plat
  // quand on s'éloigne ou qu'on choisit 2D ; dessous encore : où l'on regarde, l'échelle (Quartier, Ville, Pays, La
  // Terre), les catégories qui s'allument, 2D ou 3D, et une carte qui dit le lieu choisi, les prochains départs ou le
  // trajet. Sans Mapbox, la carte d'avant (igor-gps-card, cards/src/map/, en mode « mur ») prend la place du bloc.
  // Au-dessus de la barre, quand on l'ouvre, la feuille : les résultats (car_search d'igor-geo), la fiche d'un arrêt,
  // celle d'un lieu, l'itinéraire (explorer-fiches.js).
  // Les feuilles s'empilent (résultats → fiche → itinéraire) : la croix d'une fiche revient d'un niveau, elle ne
  // ferme tout que depuis le premier. Toute feuille se replie (« Voir la carte », ou son en-tête touché) et se
  // rouvre d'un toucher, sans rien perdre. Le trajet tracé reste jusqu'à « Effacer le trajet », y compris quand on
  // quitte l'Explorer et qu'on y revient ; feuille repliée ou fermée, sa case sous la carte le rouvre.
  // Pendant la frappe, les résultats montent au-dessus du clavier flottant. Tout passe par la porte du mur
  // (…/api/geo/, explorer-geo.js) ; seul le jeton public de Mapbox, donné par igor-geo, arrive jusqu'à la carte.
  // « Envoyer au téléphone » : l'ordre « destination » (lieu et mode) aux téléphones du propriétaire du mur.
  // La matière (croquis 175) : ce qui est posé est en relief, ce qui flotte sur la carte est en verre.
  var TOILE_EXPLORER_CSS = [
    ".explorer .sous-ex { position: absolute; left: 48px; right: 48px; top: 1244px; z-index: 2; display: flex; flex-direction: column; gap: 20px; }",
    ".explorer .ou-ex { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; height: 76px; } .explorer .ou-ex .et { font-size: 18px; line-height: 22px; " + MATIERE.etiquette + " } .explorer .ou-ex .ici { font: 300 46px/54px var(--t-font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .explorer .ou-ex > div { min-width: 0; }",
    ".explorer .pil { flex: none; display: inline-flex; align-items: center; gap: 14px; height: 72px; min-height: 0; padding: 0 30px; border-radius: 36px; font: 500 25px var(--t-font); " + MATIERE.pilule + " } .explorer .pil svg { font-size: 28px; } .explorer .pil b { font: 600 26px var(--t-num); } .explorer .pil.fort { " + MATIERE.principal + " }",
    ".explorer .seg-ex { display: flex; padding: 7px; border-radius: 40px; " + MATIERE.segment + " } .explorer .seg-ex button { flex: 1; min-width: 0; min-height: 0; height: 62px; padding: 0; border: 0; background: none; box-shadow: none; border-radius: 33px; font: 400 25px var(--t-font); color: var(--t-dim); } .explorer .seg-ex button.on { " + MATIERE.segmentChoisi + " } .explorer .seg-ex.vues { flex: none; width: 190px; } .explorer [hidden] { display: none !important; }",
    ".explorer .choix-ex { display: flex; align-items: center; gap: 14px; }",
    // La case sous les catégories : le lieu choisi, les départs, ou le trajet.
    ".explorer .passe { padding: 28px 32px; font-size: 24px; " + MATIERE.carte + " } .explorer .passe .r1 { display: flex; align-items: center; justify-content: space-between; gap: 24px; } .explorer .passe .qui { flex: 1; min-width: 0; min-height: 0; padding: 0; border: 0; background: none; box-shadow: none; text-align: left; color: var(--t-fg); display: block; }",
    ".explorer .passe .n { font: 300 40px/48px var(--t-font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .explorer .passe .t { color: var(--t-dim); font-size: 24px; line-height: 29px; margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .explorer .passe .rien { color: var(--t-dim); font-size: 24px; line-height: 1.4; }",
    ".explorer .passe .r2 { display: flex; align-items: center; gap: 10px; margin-top: 14px; min-height: 52px; } .explorer .passe .d { flex: 1; min-width: 0; display: flex; gap: 10px; overflow: hidden; } .explorer .passe .d b { color: var(--t-amber); font-family: var(--t-num); font-weight: 400; }",
    ".explorer .passe .d button { flex: 0 1 auto; min-width: 0; display: inline-flex; align-items: center; gap: 10px; min-height: 0; height: 52px; padding: 0 14px 0 6px; border-radius: 26px; " + MATIERE.puce + " color: var(--t-fg); font-size: 22px; white-space: nowrap; } .explorer .passe .d button span { min-width: 0; overflow: hidden; text-overflow: ellipsis; } .explorer .passe .d button b { flex: none; } .explorer .passe .d button .pastille { flex: none; height: 38px; min-width: 42px; font-size: 19px; }",
    ".explorer .passe .lien { flex: none; min-height: 0; height: 52px; padding: 0 12px; border: 0; background: none; box-shadow: none; color: var(--t-dim); font-size: 23px; }",
    ".explorer .passe .num { " + MATIERE.num + " font-size: 52px; line-height: 60px; color: var(--t-amber); } .explorer .passe .num small { font: 400 24px var(--t-font); letter-spacing: 0; color: var(--t-dim); }",
    ".explorer .bas-ex { position: absolute; left: 24px; right: 24px; bottom: 12px; z-index: 6; pointer-events: none; display: flex; flex-direction: column; gap: 12px; } .explorer .bas-ex > * { pointer-events: auto; }",
    ".explorer .poignee { display: flex; gap: 12px; } .explorer .poignee button { height: 80px; border-radius: var(--t-r-bloc); " + MATIERE.flottant + " font-size: 26px; }",
    ".explorer .poignee .plier { flex: 1; min-width: 0; padding: 0 26px; display: flex; align-items: center; gap: 16px; text-align: left; } .explorer .poignee .plier i { flex: none; display: grid; font-size: 30px; color: var(--t-amber); } .explorer .poignee .plier i svg { transform: rotate(90deg); } .explorer .poignee .plier span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .explorer .poignee .plier small { flex: none; color: var(--t-dim); font-size: 22px; }",
    ".explorer .poignee .fermer-res { flex: none; width: 88px; display: grid; place-items: center; padding: 0; font-size: 32px; }",
    ".explorer .filtre-lieux { position: absolute; right: 24px; bottom: 360px; width: 560px; z-index: 30; " + MATIERE.flottantDense + " border-radius: var(--t-r-bloc); padding: 18px 22px; } .explorer .filtre-lieux .ft { display: flex; align-items: center; gap: 12px; font-size: 28px; margin-bottom: 16px; } .explorer .filtre-lieux .ft b { flex: 1; font-weight: 600; }",
    ".explorer .filtre-lieux button { min-height: 64px; border-radius: 32px; font-size: 24px; padding: 0 22px; " + MATIERE.pilule + " } .explorer .filtre-lieux .fx { width: 64px; padding: 0; display: grid; place-items: center; font-size: 28px; } .explorer .filtre-lieux .fg { display: flex; flex-wrap: wrap; gap: 10px; } .explorer .filtre-lieux .fg button { display: inline-flex; align-items: center; gap: 10px; " + MATIERE.puce + " } .explorer .filtre-lieux .fg button.on { " + MATIERE.choisi + " } .explorer .filtre-lieux .fg i { width: 18px; height: 18px; border-radius: 50%; }",
    ".explorer .bas-ex.replie .feuille, .explorer .bas-ex.replie .resultats { display: none; }",
    ".explorer .resultats { " + MATIERE.flottantDense + " border-radius: var(--t-r-bloc); padding: 14px 18px; max-height: 760px; overflow-y: auto; }",
    ".explorer .resultats .t { font-size: 19px; " + MATIERE.etiquette + " margin: 8px 4px 12px; }",
    ".explorer .resultats button { display: grid; grid-template-columns: 64px 1fr auto; align-items: center; gap: 16px; width: 100%; min-height: 88px; padding: 6px 12px; font-size: 27px; background: transparent; color: var(--t-fg); border-radius: 14px; text-align: left; }",
    ".explorer .resultats button + button { " + MATIERE.filet + " border-radius: 0; }",
    ".explorer .resultats button i { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background: var(--t-blue); color: var(--t-choisi-fg); font-style: normal; font-family: var(--t-num); font-weight: 600; font-size: 26px; }",
    ".explorer .resultats button b { font-weight: 500; display: block; } .explorer .resultats button small { display: block; color: var(--t-dim); font-size: 21px; } .explorer .resultats button span.v { color: var(--t-dim); font-size: 23px; }",
    ".explorer .resultats .vide { padding: 10px 6px; }",
    // Les catégories défilent sous le segment 2D et 3D ; la rangée garde la place des ombres (debord).
    ".explorer .raccourcis { flex: 1; min-width: 0; display: flex; gap: 14px; overflow-x: auto; scrollbar-width: none; padding: 24px 40px 30px 48px; margin: -24px 0 -30px -48px; -webkit-mask: linear-gradient(90deg, transparent, #000 40px, #000 calc(100% - 44px), transparent); mask: linear-gradient(90deg, transparent, #000 40px, #000 calc(100% - 44px), transparent); } .explorer .raccourcis::-webkit-scrollbar { display: none; }",
    ".explorer .filtre-lieux .fg + .fg { margin-top: 12px; } .explorer .filtre-lieux .mesure { margin-top: 16px; color: var(--t-dim); font-size: 21px; line-height: 1.35; }",
    ".explorer .raccourcis .pil { padding: 0 24px; } .explorer .raccourcis .pil.choisi { background: linear-gradient(145deg, rgba(var(--c), .42), rgba(var(--c), .2)); }",
    ".explorer .cherche { position: absolute; left: 48px; right: 48px; top: 44px; z-index: 5; display: flex; align-items: center; gap: 10px; height: 96px; padding: 0 12px 0 36px; border-radius: 48px; " + MATIERE.champ + " }",
    ".explorer .cherche > svg { font-size: 32px; color: var(--t-fg); }",
    ".explorer .cherche textarea { flex: 1; min-width: 0; height: 60px; resize: none; border: 0; background: transparent; color: var(--t-fg); font: 27px var(--t-font); padding: 14px 12px; outline: none; }",
    ".explorer .cherche textarea::placeholder { color: var(--t-fg); opacity: 1; }",
    ".explorer .cherche button { flex: none; width: 72px; min-width: 0; min-height: 0; height: 72px; padding: 0; border: 0; border-radius: 50%; display: grid; place-items: center; font-size: 32px; background: none; box-shadow: none; color: var(--t-fg); } .explorer .cherche button.va { " + MATIERE.principal + " }"
  ].join("\n") + "\n" + EXB_CSS + "\n" + EXPLORER_FICHES_CSS + "\n" + EXPLORER_PLUS_CSS;
  // Les quatre échelles du bloc (EXB_VUES) et ce que dit l'étiquette au-dessus du nom.
  var EX_ECHELLES = ["Quartier", "Ville", "Pays", "La Terre"], EX_ETIQUETTES = ["Quartier", "Ville", "Pays", "Tout au fond"];
  var EX_FICHES = { arret: function (f, p, ctx) { exFicheArret(f, p, ctx); }, lieu: function (f, p, ctx) { exFicheLieu(f, p, ctx); }, itineraire: function (f, p, ctx) { exItineraire(f, p, ctx); }, point: function (f, p, ctx) { exFichePoint(f, p, ctx); } };
  // Au-delà : les feuilles laissées ouvertes sont rangées au retour (10 min), le trajet « en partant maintenant » est périmé (3 h).
  var EX_FEUILLES_MS = 600000, EX_TRAJET_MS = 3 * 3600000, EX_PILE_MAX = 8, EX_AVANCE_MS = 20000;
  function toileExplorer(pan, toile) {
    var cherche = el("div", "cherche", pan);
    cherche.setAttribute("data-clavier-zone", "");
    toileTrait("boussole", cherche);
    var champ = el("textarea", "", cherche);
    champ.setAttribute("inputmode", "none"); champ.setAttribute("rows", "1"); champ.setAttribute("maxlength", "80");
    champ.setAttribute("placeholder", "Chercher un lieu, un arrêt, une adresse"); champ.setAttribute("aria-label", "Chercher un lieu");
    // Rien d'écrit : le micro (Igor écoute, comme « Demander à Igor »). Dès qu'on écrit : effacer, chercher.
    function rond(cls, trait, dit) { var b = el("button", cls, cherche); b.type = "button"; toileTrait(trait, b); b.setAttribute("aria-label", dit); return b; }
    var bm = rond("mic", "micro", "Le demander à Igor"), be = rond("eff", "croix", "Effacer la recherche"), bc = rond("va", "fleche", "Chercher");
    var cadre = el("div", "carte-mur", pan);
    var sous = el("div", "sous-ex", pan);
    var ou = el("div", "ou-ex", sous), ouTx = el("div", "", ou), ouEt = el("div", "et", ouTx), ouNom = el("div", "ici", ouTx);
    function pilule(parent, texte, trait, cls) { var b = el("button", "pil" + (cls ? " " + cls : ""), parent); b.type = "button"; if (trait === "P") el("b", "", b, "P"); else if (trait) toileTrait(trait, b); if (texte) el("span", "", b, texte); return b; }
    var recentrer = pilule(ou, "Recentrer", "maison", "recentrer");
    function segment(parent, cls, noms, toucher) {
      var s = el("div", "seg-ex " + cls, parent), glisser = mouvementSelecteur();
      noms.forEach(function (n, i) { var b = el("button", "", s, n); b.type = "button"; b.addEventListener("click", function () { toucher(i); }); });
      return function (i) { Array.from(s.children).forEach(function (b, j) { b.classList.toggle("on", i === j); b.setAttribute("aria-pressed", i === j ? "true" : "false"); }); glisser(s, s.children[i], i); return s; };
    }
    var echelles = segment(sous, "echelles", EX_ECHELLES, versEchelle);
    var rangee = el("div", "choix-ex", sous), racc = el("div", "raccourcis", rangee);
    var modes = segment(rangee, "vues", ["2D", "3D"], function (i) { var k = bloc.camera(); if (!k) return; k.tourner(!i); majModes(); });
    var passe = el("div", "passe", sous);
    var bas = el("div", "bas-ex", pan);
    bas.setAttribute("data-clavier-zone", "");
    var poignee = el("div", "poignee", bas); poignee.hidden = true;
    var plier = el("button", "plier", poignee); plier.type = "button";
    var plierI = toileTrait("chevron", el("i", "", plier)), plierTx = el("span", "", plier), plierAide = el("small", "", plier);
    var fermerRes = el("button", "fermer-res", poignee); fermerRes.type = "button"; toileTrait("croix", fermerRes); fermerRes.setAttribute("aria-label", "Fermer les résultats");
    var feuille = el("div", "feuille", bas); feuille.hidden = true;
    var resultats = el("div", "resultats", bas); resultats.hidden = true;
    var hass = null, envoiPermis = false, visible = false, passA = 0, ecoute = false, seq = 0;
    // Les départs près de la maison : { arret, departs } ; `etat` dit l'attente ou la panne. Ceux d'un arrêt choisi, à part.
    var proche = null, etatPasse = "Recherche des passages…", departsDe = {}, cat = EXB_CATEGORIES[0], voitureA = 0;
    // La pile des feuilles (le dessus est montré), la feuille repliée ou non, le trajet gardé, l'heure du départ de l'écran.
    var pile = [], replie = false, trajet = null, quitte = 0;
    // La place que prennent les panneaux à cet instant : la carte se cadre dans ce qui reste visible.
    function marges() {
      var r = cadre.getBoundingClientRect();
      if (!r.height) return null;
      var h = cherche.getBoundingClientRect(), b = bas.getBoundingClientRect();
      var top = Math.max(60, Math.round(h.bottom - r.top) + 60), bottom = Math.max(150, pile.length ? Math.round(r.bottom - b.top) + 40 : 0);
      // Une feuille très haute : garder au moins une bande de carte où cadrer.
      if (r.height - top - bottom < 260) bottom = Math.max(60, Math.round(r.height - top - 260));
      return { top: top, bottom: bottom, left: 70, right: bloc.secours ? 150 : 70 };
    }
    var geo = exGeo(toile), surCarte = exCarte(function () { return bloc; }, marges), trajets = exTrajets(toile);
    // La carte : le bloc de ville, et de quoi il parle à la page.
    var bloc = exbCarte(cadre, {
      toile: toile,
      maison: function () { return exMaison(hass); },
      hass: function () { return hass; },
      pret: remettre,
      vue: function () { dessinerOu(); majModes(); },
      lieux: function () { dessinerPasse(); },
      toucher: function (l) { if (!appui.vientDAppuyer()) toucherLieu(l); },
      etat: function () { poserReperes(); dessinerOu(); majModes(); dessinerPasse(); }
    });
    function memeLieu(a, b) { return !!a && !!b && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5; }
    var ctx = {
      geo: geo,
      maison: function () { return exMaison(hass); },
      carte: surCarte,
      visible: function () { return visible; },
      envoiPermis: function () { return envoiPermis; },
      // 0.90.1 : chaque refus du site se dit (avant, tout échec se confondait en « n'est pas passé » et rien ne se voyait).
      envoyer: function (p) {
        return toile.poster(toile.api + "/toile/envoyer", p).then(function (x) {
          if (x.ok) return x.json().catch(function () { return {}; }).then(function (j) { return j && j.telephones ? "" : "Aucun téléphone ne peut recevoir ce trajet."; });
          return x.status === 404 ? "Aucun téléphone ne peut recevoir ce trajet." : x.status === 429 ? "Trop d'envois : réessayez dans un instant." : x.status === 403 || x.status === 401 ? "L'envoi demande la clé dans son réceptacle." : "L'envoi n'est pas passé (" + x.status + ").";
        }).catch(function () { return "L'envoi n'est pas passé : le site ne répond pas."; });
      },
      // Le trajet en quatre modes (une demande au site), l'avis d'Igor sur un lieu (explorer-plus.js).
      trajet: function (p) { return trajets(p); },
      avis: function (p, t) { return exAvis(toile, p, t); },
      // Wikipédia dans une fenêtre du mur (la pièce texte : déplaçable, redimensionnable) ; un site, sur l'ordinateur du mur.
      ouvrirTexte: function (titre, corps) { toile.ouvrirFenetre({ type: "texte", sorte: "native", titre: String(titre).slice(0, 120), corps: String(corps).slice(0, 1500) }, null, null); },
      ouvrirSite: function (url) {
        return toile.poster(toile.api + "/toile/pages/ouvrir", { url: String(url).slice(0, 300) }).then(function (x) { return x.ok ? x.json().catch(function () { return {}; }) : null; }).catch(function () { return null; })
          .then(function (j) { return j && j.envoye ? "" : "L'ordinateur du mur ne répond pas."; });
      },
      plusFiche: function () { afficher(); },
      arret: function (p) { pousser({ t: "arret", p: p }); },
      lieu: function (p) { pousser({ t: "lieu", p: p }); },
      itineraire: function (p) { pile = pile.filter(function (n) { return n.t !== "itineraire"; }); pousser({ t: "itineraire", p: p }); },
      // La croix d'une fiche : un niveau en arrière (la feuille d'avant, ou la recherche depuis le premier niveau).
      fermer: function () { pile.pop(); replie = false; afficher(); },
      replier: function () { replier(true); },
      // La croix de l'itinéraire, « Voir sur la carte » : la fiche s'en va (un niveau en arrière, replié), le
      // trajet reste dessiné et la carte le montre en entier ; sa pastille rouvre la fiche.
      voirTrajet: function () {
        var n = pile[pile.length - 1];
        if (n && n.t === "itineraire") pile.pop();
        replie = pile.length > 0;
        afficher();
        if (trajet) surCarte.tracer(trajet.route);
      },
      profondeur: function () { return pile.length; },
      // Le trajet : gardé avec son lieu jusqu'à « Effacer le trajet ».
      trajetDe: function (p) { return trajet && memeLieu(trajet.p, p) ? trajet : null; },
      tracerTrajet: function (p, route, choisi, min) { trajet = { p: p, route: route, choisi: choisi || 0, min: min, a: Date.now() }; surCarte.tracer(route); majPastille(); majModes(); },
      // La fiche d'un arrêt, une ligne mise en avant (un passage touché ici ou sur l'accueil).
      effacerTrajet: function () { trajet = null; surCarte.effacerTrajet(); if (replie) { pile = pile.filter(function (n) { return n.t !== "itineraire"; }); afficher(); } majPastille(); }
    };
    champ.addEventListener("pointerdown", function () { ouvrirClavier(champ); });
    function majChamp() { be.hidden = bc.hidden = !champ.value; bm.hidden = !!champ.value; }
    majChamp();
    champ.addEventListener("input", majChamp);
    bm.addEventListener("click", function () { rangerClavier(); toile.parlerAIgor(); });
    champ.addEventListener("valider", function () { chercher(); });
    bc.addEventListener("click", function () { chercher(); });
    be.addEventListener("click", function () { champ.value = ""; majChamp(); fermerResultats(); });
    plier.addEventListener("click", function () { replier(!replie); });
    fermerRes.addEventListener("click", function () { fermerResultats(); });
    recentrer.addEventListener("click", allerMaison);
    // La carte ne montre rien d'elle-même (map/gps-mur.js) : un lieu ou un arrêt touché ouvre SA fiche du mur ;
    // son bouton « Maison » recentre sur la maison, sans rien fermer.
    // Un appui long sur le fond de la carte : la fiche du point touché (explorer-point.js), à la place d'une
    // fiche ouverte depuis la carte, comme un toucher.
    var appui = exAppuiLong(cadre, function (x, y) {
      var c = bloc.map, ll = null;
      try { var r = c.getCanvas().getBoundingClientRect(); ll = c.unproject([x - r.left, y - r.top]); } catch (err) { ll = null; }
      if (!ll || !isFinite(ll.lat) || !isFinite(ll.lng)) return;
      var dessus = pile[pile.length - 1];
      if (dessus && dessus.carte) pile.pop();
      var p = { lat: Math.round(ll.lat * 1e5) / 1e5, lon: Math.round(((ll.lng + 540) % 360 - 180) * 1e5) / 1e5 };
      p.name = exCoordonnees(p);
      pousser({ t: "point", p: p, carte: true });
    });
    cadre.addEventListener("igor-mur-toucher", function (e) {
      if (appui.vientDAppuyer()) return;
      toucherLieu(e.detail && e.detail.lieu);
    });
    function toucherLieu(l) {
      if (!l || !l.name || !isFinite(l.lat) || !isFinite(l.lon)) return;
      // Une fiche touchée sur la carte en remplace une autre (pas d'empilement à chaque toucher).
      var dessus = pile[pile.length - 1];
      if (dessus && dessus.carte) pile.pop();
      var lieu = { name: exTexte(String(l.name), 60), lat: Number(l.lat), lon: Number(l.lon), sub: exTexte(String(l.sub || ""), 30), cls: exTexte(String(l.cls || ""), 30), id: exTexte(String(l.id || ""), 24), libelle: exTexte(String(l.libelle || ""), 30) };
      // Une station de la carte : ses prix déjà lus par la carte (des nombres seulement, relus par exLirePrix).
      if (l.carburant && typeof l.carburant === "object") { var x = exLirePrix({ prices: l.carburant.prices, rupture: l.carburant.rupture }); lieu.carburant = { prices: x.prix, rupture: x.rupture }; }
      bloc.choisir(lieu); // son nom sur le bloc : on voit lequel on a touché, sans que la carte bouge
      pousser({ t: exEstArret(l) ? "arret" : "lieu", p: lieu, carte: true });
    }
    // La carte prête, ou repartie (fond changé, secours) : elle a perdu ce que le mur y avait posé.
    cadre.addEventListener("igor-mur-carte", remettre);
    function remettre() {
      if (trajet) surCarte.tracer(trajet.route, true);
      var n = pile[0];
      if (n && n.t === "resultats" && n.l && n.l.length) surCarte.numeroter(n.l, ouvrir, true);
      poserReperes(); dessinerOu(); majModes();
    }
    // « Recentrer » : la maison, au milieu du bloc ; le trajet, s'il y en a un, reste.
    function allerMaison() { var m = ctx.maison(); if (!m) return; bloc.choisir(null); surCarte.aller({ lat: m.lat, lon: m.lon }, bloc.prete() ? EXB_VUES[0][0] : 15); }
    cadre.addEventListener("igor-mur-maison", allerMaison);
    // « Carte » : le fond et sa lumière, le nord, les lieux montrés ou non. Sur la carte de secours : ses familles de lieux.
    var filtre = el("div", "filtre-lieux", pan); filtre.hidden = true;
    function dessinerFiltre() {
      filtre.replaceChildren();
      var secours = !!bloc.secours, fam = secours ? surCarte.familles() : [], aucune = secours ? fam.every(function (x) { return !x.on; }) : !cat;
      var tete = el("div", "ft", filtre); el("b", "", tete, secours ? "Lieux sur la carte" : "La carte");
      var tout = el("button", "tout", tete, secours ? (aucune ? "Tout afficher" : "Tout masquer") : aucune ? "Montrer les lieux" : "Masquer les lieux"); tout.type = "button";
      tout.addEventListener("click", function () { if (secours) surCarte.regler(null, aucune); else choisirCat(aucune ? EXB_CATEGORIES[0] : null); dessinerFiltre(); });
      var x = el("button", "fx", tete); x.type = "button"; toileTrait("croix", x); x.setAttribute("aria-label", "Fermer"); x.addEventListener("click", function () { filtre.hidden = true; });
      function choix(liste, actuel, toucher) {
        var g = el("div", "fg", filtre);
        liste.forEach(function (f) { var b = el("button", f[0] === actuel ? "on" : "", g, f[1]); b.type = "button"; b.setAttribute("aria-pressed", f[0] === actuel ? "true" : "false"); b.addEventListener("click", function () { toucher(f[0]); dessinerFiltre(); }); });
        return g;
      }
      if (!secours) {
        choix(EXB_FONDS, bloc.fond(), bloc.mettreFond);
        if (bloc.fond() !== "maquette") choix(GPS_MUR_LUMIERES, gpsMurLumiere(), function (v) { try { localStorage.setItem(GPS_MUR_LUMIERE, v); } catch (e) { /* cette fois seulement */ } bloc.lumiere(); }).classList.add("lum");
        choix([["nord", "Nord en haut"]], "", bloc.nord);
        var im = bloc.images(), x = im && im.mesure(), e = bloc.bloc() && bloc.bloc().etat();
        el("div", "mesure", filtre, (x ? "Dernier geste : " + x.ips + " images par seconde, la plus longue " + x.longue + " ms" : "Glissez la carte pour mesurer sa fluidité") + (e ? " · " + e.tuiles + " morceaux de ville prêts, " + String(e.mo).replace(".", ",") + " Mo" : "") + (im && im.allege() ? " · détail allégé" : ""));
        return;
      }
      var g = el("div", "fg", filtre);
      fam.forEach(function (f) {
        var b = el("button", f.on ? "on" : "", g); b.type = "button"; b.setAttribute("aria-pressed", f.on ? "true" : "false");
        var i = el("i", "", b); i.style.background = f.couleur; el("span", "", b, f.nom);
        b.addEventListener("click", function () { surCarte.regler(f.id); dessinerFiltre(); });
      });
    }
    // Les catégories : un toucher allume les siennes sur le bloc ; « Liste » (ou un second toucher) les donne toutes.
    function choisirCat(c) { cat = c; teindre(); bloc.categorie(c); dessinerPasse(); }
    function teindre() { Array.from(racc.children).forEach(function (b) { var oui = !!cat && b.dataset.cat === cat[0]; b.classList.toggle("choisi", oui); if (b.dataset.cat) b.setAttribute("aria-pressed", oui ? "true" : "false"); }); }
    EXB_CATEGORIES.forEach(function (c) {
      var b = pilule(racc, c[1], c[2]); b.dataset.cat = c[0]; b.style.setProperty("--c", c[3]);
      b.addEventListener("click", function () { var deja = cat === c; if (!deja) choisirCat(c); if (deja || !bloc.prete()) listerCat(c); });
    });
    pilule(racc, "Gardés", "coeur").addEventListener("click", function () {
      var m = ctx.maison(), l = exLieuxGardes().map(function (p) { return Object.assign({}, p, m ? { d: exDistance(m, p) } : {}); });
      lister("Lieux gardés sur le mur", l, "Aucun lieu gardé : touchez « Garder » dans la fiche d'un lieu.");
    });
    pilule(racc, "Carte", "couches").addEventListener("click", function () { filtre.hidden = !filtre.hidden; if (!filtre.hidden) dessinerFiltre(); });
    teindre();
    // La liste d'une catégorie (igor-geo) : autour de ce qu'on regarde de près, sinon de la maison.
    function listerCat(c) {
      var m = ctx.maison(), o = bloc.prete() && bloc.map.getZoom() >= 13 ? bloc.centre() : null, ici = !!o && (!m || exDistance(m, o) > 600);
      if (!ici) o = m;
      if (!o) { lister(c[1], [], "La position de la maison n'est pas connue."); return; }
      var titre = c[1] + (ici ? " dans ce quartier" : " près de la maison");
      attente(titre);
      var n = ++seq;
      geo.autour(ici ? { lat: Math.round(o.lat * 1e5) / 1e5, lon: Math.round(o.lon * 1e5) / 1e5 } : o, 1500, c[5], 30).then(function (l) { if (n === seq) lister(titre, l, ici ? "Rien trouvé dans ce quartier." : "Rien trouvé près de la maison."); });
    }
    // ----- où l'on regarde, à quelle échelle, en 2D ou en 3D -----
    function dessinerOu() {
      var o = bloc.ou(), n = o ? o[0] : 0;
      ouEt.textContent = !o || o[1] ? EX_ETIQUETTES[n] : ""; ouNom.textContent = o ? o[1] || EX_ECHELLES[n] : "Près de la maison";
      echelles(n).hidden = !bloc.prete();
    }
    function majModes() { var k = bloc.camera(); modes(k && k.deuxD() ? 0 : 1).hidden = !bloc.prete(); }
    function versEchelle(i) {
      var k = bloc.camera(), m = ctx.maison(), o = bloc.centre();
      if (!k || !o) return;
      // Vers le quartier, depuis loin : celui de la maison ; sinon on garde ce qu'on regardait.
      var v = !i && m && (bloc.map.getZoom() < 7 || exDistance(o, m) > 2500) ? m : o;
      bloc.choisir(null);
      k.voler({ center: [v.lon, v.lat], zoom: EXB_VUES[i][0], bearing: k.deuxD() || i === 3 ? 0 : EXB_CAP, duration: i === 3 ? 4200 : 2800 });
    }
    // La maison et la voiture garée (celle du cœur d'Igor, nives/car/parked) : deux repères sur le bloc.
    var auto = null;
    function poserReperes() {
      if (!bloc.prete()) return;
      var m = ctx.maison();
      bloc.repere("maison", m, function (d) { toileTrait("maison", d); }, "La maison : recentrer", allerMaison);
      bloc.repere("voiture", auto, function (d) { d.appendChild(document.createElement("ha-icon")).setAttribute("icon", "mdi:car"); }, "Votre voiture", function () {
        var t = Date.parse(auto.since), d = new Date(t);
        toucherLieu({ name: "Votre voiture", lat: auto.lat, lon: auto.lon, sub: "", cls: "", id: "", libelle: t ? "garée le " + d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric" }) + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ") : "Voiture" });
      }, m && auto && exDistance(m, auto) < 60 ? 54 : 0);
    }
    function chercherVoiture() {
      if (!hass || typeof hass.callApi !== "function" || Date.now() - voitureA < 60000) return;
      voitureA = Date.now();
      Promise.resolve().then(function () { return hass.callApi("GET", "nives/car/parked"); }).then(function (r) {
        auto = r && r.ok && !r.moving && isFinite(r.lat) && isFinite(r.lon) && r.lat != null && r.lon != null ? { lat: Number(r.lat), lon: Number(r.lon), since: r.since } : null;
        poserReperes();
      }, function () { /* sans voiture connue */ });
    }
    // ----- la pile des feuilles -----
    function pousser(n) {
      rangerClavier();
      pile.push(n);
      if (pile.length > EX_PILE_MAX) pile.shift();
      replie = false;
      afficher();
    }
    function titreDe(n) { return n.t === "resultats" ? n.titre : n.t === "itineraire" ? "Trajet vers " + n.p.name : n.p.name; }
    // Le dessus de la pile à l'écran : les résultats (avec la recherche), ou une fiche (seule, la recherche rangée).
    function afficher() {
      var n = pile[pile.length - 1], fiche = !!n && n.t !== "resultats";
      feuille.replaceChildren(); resultats.replaceChildren();
      feuille.hidden = !fiche; resultats.hidden = !n || fiche;
      filtre.hidden = true;
      if (!n) replie = false;
      if (!n || n.t !== "point") surCarte.epingler(null);
      majPoignee();
      majPastille();
      if (!n) return;
      if (!fiche) { dessinerResultats(n); return; }
      feuille.scrollTop = 0;
      // Chaque fiche dans son propre cadre : une fiche remplacée le sait (isConnected) et n'écrit plus rien.
      feuille.classList.remove("vig");
      var f = el("div", "fiche", feuille);
      try { EX_FICHES[n.t](f, n.p, ctx); } catch (e) { igorFault(null, e); pile.pop(); afficher(); }
    }
    function replier(oui) {
      if (!pile.length) return;
      replie = !!oui;
      majPoignee();
      majPastille();
      // Feuille repliée sur un itinéraire : le trajet entier se recadre dans la carte dégagée.
      var n = pile[pile.length - 1];
      if (trajet && n && n.t === "itineraire") surCarte.tracer(trajet.route);
    }
    function majPoignee() {
      var n = pile[pile.length - 1];
      // Un itinéraire replié : sa case (minutes, « Effacer ») prend la place de la poignée, et le rouvre.
      var enCase = !!n && replie && n.t === "itineraire" && !!trajet && memeLieu(n.p, trajet.p);
      poignee.hidden = !n || enCase; passe.hidden = !!n && !enCase;
      bas.classList.toggle("replie", !!n && replie);
      // Sous une feuille ouverte, rien ne dépasse : l'échelle et les catégories reviennent quand elle se replie.
      sous.hidden = !!n && !replie;
      if (!n) return;
      plierI.style.transform = replie ? "rotate(-90deg)" : "";
      plierTx.textContent = replie ? titreDe(n) : "Voir la carte";
      plierAide.textContent = replie ? "Rouvrir" : "";
      plier.setAttribute("aria-expanded", replie ? "false" : "true");
      fermerRes.hidden = n.t !== "resultats";
    }
    function majPastille() { dessinerPasse(); }
    // La case sous les catégories : le trajet tracé, sinon le lieu choisi ou le premier allumé, sinon les départs près
    // de la maison. Vu de haut : quoi faire. Rien n'y est inventé : une distance à vol d'oiseau le dit.
    function dessinerPasse() {
      passe.replaceChildren();
      if (trajet) { caseTrajet(); return; }
      var pret = bloc.prete(), z = pret ? bloc.map.getZoom() : 15.35, m = ctx.maison(), o = bloc.centre();
      if (z < 13.7) { el("div", "rien", passe, "Touchez un nom pour y descendre. Dans un quartier, ses lieux s'allument."); return; }
      var chezMoi = !pret || (!!m && !!o && exDistance(m, o) < 700), p = bloc.choix() || (cat && !(cat[0] === "transports" && chezMoi) ? bloc.vus()[0] : null);
      if (p) { caseLieu(p, m); return; }
      if (cat && cat[0] === "transports" && chezMoi) { caseDeparts(); return; }
      if (cat && pret) { el("div", "rien", passe, "Rien de cette sorte dans ce morceau de ville. Faites glisser la carte."); lien(el("div", "r2", passe), "Liste ›", function () { listerCat(cat); }); return; }
      caseDeparts();
    }
    function lien(parent, texte, toucher) { var b = el("button", "lien", parent, texte); b.type = "button"; b.addEventListener("click", toucher); return b; }
    function entete(titre, texte, toucher, dit) {
      var r = el("div", "r1", passe), q = el("button", "qui", r); q.type = "button";
      el("div", "n", q, titre); var t = el("div", "t", q, texte);
      if (toucher) { q.addEventListener("click", toucher); q.setAttribute("aria-label", dit); } else q.disabled = true;
      return { r: r, t: t };
    }
    function caseLieu(p, m) {
      var fiche = function () { if (exEstArret(p)) ctx.arret(p); else ctx.lieu(p); }, d = m ? exDistance(m, p) : null;
      var h = entete(p.name, (p.libelle || (cat ? cat[1] : "Lieu")) + (d == null ? "" : " · à " + exMetres(d) + " de la maison, à vol d'oiseau"), fiche, "La fiche de " + p.name);
      pilule(h.r, "Y aller", "", "fort").addEventListener("click", function () { ctx.itineraire(p); });
      var r = el("div", "r2", passe), dep = el("div", "d", r);
      // Un arrêt choisi au doigt : ses prochains départs (une demande par arrêt et par minute).
      if (exEstArret(p) && bloc.choix() === p) {
        var cle = p.lat.toFixed(5) + "," + p.lon.toFixed(5), k = departsDe[cle];
        if (!k || Date.now() - k.a > 60000) {
          k = departsDe[cle] = { a: Date.now(), l: null };
          geo.passages(p).then(function (x) { k.l = exGrouper(x && x.departures).slice(0, 3); if (bloc.choix() === p) dessinerPasse(); });
        }
        if (!k.l) el("div", "t", dep, "Prochains départs…"); else if (!k.l.length) el("div", "t", dep, "Aucun départ annoncé."); else k.l.forEach(function (g) { passage(dep, depart(g), p); });
      }
      lien(r, "Sa fiche ›", fiche);
      if (cat) lien(r, "Liste ›", function () { listerCat(cat); });
    }
    function caseDeparts() {
      var a = proche && proche.arret, h = entete(a ? a.name : "Près de la maison", a ? "Près de la maison · prochains départs" : etatPasse, a && isFinite(a.lat) ? function () { ctx.arret(a); } : null, a ? "La fiche de l'arrêt " + a.name : "");
      if (a && isFinite(a.lat)) pilule(h.r, "Y aller", "", "fort").addEventListener("click", function () { ctx.itineraire(a); });
      if (!a) return;
      var r = el("div", "r2", passe), dep = el("div", "d", r);
      proche.departs.forEach(function (d) { passage(dep, d, a); });
      if (!proche.departs.length) el("div", "t", dep, "Aucun départ annoncé.");
      if (isFinite(a.lat)) lien(r, "Tout voir ›", function () { ctx.arret(a); });
    }
    function caseTrajet() {
      var mode = trajet.choisi && typeof trajet.choisi === "object" ? EX_MODES.filter(function (x) { return x[0] === trajet.choisi.mode; })[0] : null;
      var r = el("div", "r1", passe), b = el("button", "qui trajet-pastille", r); b.type = "button";
      el("div", "n", b, "Maison → " + trajet.p.name); el("div", "t", b, "Toucher pour rouvrir le trajet");
      b.setAttribute("aria-label", "Rouvrir le trajet vers " + trajet.p.name);
      // Seulement repliée : elle se déplie telle quelle, le trajet choisi compris.
      b.addEventListener("click", function () { var h = pile[pile.length - 1]; if (replie && h && h.t === "itineraire") replier(false); else if (trajet) ctx.itineraire(trajet.p); });
      pilule(r, "Effacer", "croix", "effacer").addEventListener("click", function () { ctx.effacerTrajet(); });
      if (typeof trajet.min === "number") { var n = el("div", "num", passe, exDuree(trajet.min)); if (mode) el("small", "", n, " " + mode[1].toLowerCase()); }
    }
    function fermerResultats() { ++seq; pile = []; replie = false; surCarte.effacerMarques(); afficher(); }
    function attente(titre) {
      rangerClavier();
      surCarte.effacerMarques();
      pile = [{ t: "resultats", titre: titre, l: null, vide: "" }]; replie = false;
      afficher();
    }
    // Les résultats numérotés, dans la liste et sur la carte ; un toucher sur l'un ou l'autre ouvre la fiche.
    function lister(titre, l, vide) {
      pile = [{ t: "resultats", titre: titre, l: l.slice(0, 8), vide: vide }]; replie = false;
      afficher();
    }
    function dessinerResultats(n) {
      var l = n.l;
      el("div", "t", resultats, n.titre + (l && l.length ? " · touchez un numéro, ici ou sur la carte" : ""));
      if (!l) { el("div", "vide", resultats, "Recherche…"); return; }
      if (!l.length) { el("div", "vide", resultats, n.vide); surCarte.effacerMarques(); return; }
      l.forEach(function (p, i) {
        var b = el("button", "", resultats); b.type = "button";
        el("i", "", b, String(i + 1));
        var tx = el("span", "", b);
        el("b", "", tx, String(p.name).slice(0, 60));
        var sous = [p.address || p.sub || p.kind || ""].filter(Boolean).join(" · ");
        if (sous) el("small", "", tx, sous.slice(0, 80));
        el("span", "v", b, typeof p.d === "number" ? exMetres(p.d) : "");
        b.addEventListener("click", function () { ouvrir(p); });
      });
      surCarte.numeroter(l, ouvrir);
    }
    // Un résultat touché (dans la liste ou son numéro sur la carte) : sa fiche, posée sur les résultats.
    function ouvrir(p) {
      while (pile.length && pile[pile.length - 1].t !== "resultats") pile.pop();
      if (exEstArret(p)) ctx.arret(p); else ctx.lieu(p);
    }
    function chercher() {
      var q = String(champ.value || "").trim();
      if (q.length < 2) return;
      clavierNoter(q);
      var m = ctx.maison(), n = ++seq;
      attente("Résultats pour « " + q.slice(0, 40) + " »");
      geo.chercher(q, m).then(function (l) { if (n === seq) lister("Résultats pour « " + q.slice(0, 40) + " »", l, "Rien trouvé."); });
    }
    // Une fiche ou des résultats à lire : le clavier se range.
    function rangerClavier() {
      var racine = pan.getRootNode && pan.getRootNode(), k = racine && racine.querySelector && racine.querySelector("igor-clavier");
      if (k && !k.hidden && typeof k.fermer === "function") k.fermer();
    }
    // Un trajet venu d'une pièce (« Ouvrir l'Explorer ») : il devient le trajet gardé de l'Explorer, comme celui
    // d'une fiche (pastille « Trajet vers … », remis quand la carte est prête ou repart, « Effacer le trajet »).
    // La destination est le bout du tracé, nommée par la pièce (`a`).
    function trajetMur(e) {
      var it = e && e.detail && e.detail.itineraire;
      if (!it || !Array.isArray(it.tracé) || !it.tracé.length) return;
      var route = { legs: it.tracé.map(function (g) { return { mode: g && g.pied ? "pedestrian" : "transit", color: g && g.couleur, coords: g && g.coords }; }) };
      var seg = it.tracé[it.tracé.length - 1], c = seg && Array.isArray(seg.coords) ? seg.coords[seg.coords.length - 1] : null;
      var nom = exTexte(String(it.a || ""), 60) || "la destination";
      if (!c || !isFinite(c[0]) || !isFinite(c[1]) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90) { surCarte.tracer(route); return; }
      // Une fiche d'itinéraire ouverte sur un autre lieu s'en va : la pastille dit le nouveau trajet.
      pile = pile.filter(function (n) { return n.t !== "itineraire"; });
      replie = pile.length > 0;
      afficher();
      ctx.tracerTrajet({ name: nom, lat: Number(c[1]), lon: Number(c[0]) }, route, 0, typeof it.minutes === "number" && isFinite(it.minutes) ? Math.round(it.minutes) : undefined);
    }
    // Pendant la frappe, la recherche et ses résultats montent juste au-dessus du clavier.
    function suivreClavier() {
      if (ecoute) return;
      var racine = pan.getRootNode && pan.getRootNode();
      if (!racine || !racine.addEventListener) return;
      ecoute = true;
      racine.addEventListener("trajet-mur", trajetMur);
      function placer() {
        var k = racine.querySelector && racine.querySelector("igor-clavier");
        if (!visible || !k || k.hidden) { bas.style.bottom = ""; return; }
        var haut = k.getBoundingClientRect().top, fond = pan.getBoundingClientRect().bottom;
        bas.style.bottom = Math.max(12, Math.round(fond - haut + 12)) + "px";
      }
      // Le clavier monte en 0,22 s (son animation) : placé tout de suite, puis une fois arrivé.
      racine.addEventListener("clavier-change", function () { placer(); setTimeout(placer, 280); });
    }
    function depart(g) { return { ligne: g.ligne, mode: g.mode, direction: g.direction, min: g.mins[0], couleur: g.couleur, texte: g.texte }; }
    function chargerPassages() {
      passA = Date.now();
      toile.demander_(toile.api + "/toile/passages").then(function (x) { return x.ok ? x.json() : null; }, function () { return null; }).then(function (p) {
        if (!p || p.etat !== "ok" || !p.arret) {
          // Le site ne les donne pas : le chemin de la fiche d'arrêt (l'arrêt le plus proche, par igor-geo).
          if (!proche) { etatPasse = "Recherche des passages…"; dessinerPasse(); }
          return exPassagesProches(geo).then(function (x) {
            if (x) proche = { arret: x.arret, departs: exGrouper(x.r.departures).slice(0, 3).map(depart) }; else { proche = null; etatPasse = "Passages indisponibles"; }
            dessinerPasse();
          });
        }
        proche = { arret: { name: exTexte(String(p.arret.nom), 60) }, departs: p.departs.slice(0, 3) };
        dessinerPasse();
        // L'arrêt lui-même (le serveur ne donne que son nom) : retrouvé autour de la maison pour sa fiche.
        var m = ctx.maison(), ici = proche;
        if (!m) return;
        geo.autour(m, 800, ARRETS_MUR, 10).then(function (l) {
          var n = exNom(p.arret.nom), q = l.filter(function (q) { return exNom(q.name) === n; })[0];
          if (q && proche === ici) { ici.arret = q; dessinerPasse(); }
        });
      }).catch(function () {});
    }
    // Un passage : sa pastille colorée ; touché, la fiche de l'arrêt, cette ligne mise en avant.
    function passage(parent, d, arret) {
      var mode = { metro: "Métro", rer: "RER", tram: "Tram", bus: "Bus" }[String(d.mode || "").toLowerCase()] || exTexte(String(d.mode || ""), 20);
      var b = el("button", "", parent); b.type = "button";
      exPastille(b, mode, exTexte(String(d.ligne || ""), 12), d.couleur, d.texte);
      el("span", "", b, exTexte(String(d.direction || ""), 40) + " ");
      el("b", "", b, d.min <= 0 ? "à quai" : d.min + " min");
      b.setAttribute("aria-label", "Ligne " + (d.ligne || d.mode || "") + " vers " + (d.direction || "") + " : la fiche de l'arrêt");
      b.addEventListener("click", function () { ouvrirArret(arret, d.ligne || d.mode, d.direction); });
    }
    // La fiche d'un arrêt, une ligne mise en avant : l'arrêt connu, sinon retrouvé par son nom autour de la maison.
    function ouvrirArret(a, ligne, direction) {
      var avec = function (q) { return Object.assign({}, q, ligne ? { ligne: exTexte(String(ligne), 12), direction: exTexte(String(direction || ""), 60) } : {}); };
      if (a && isFinite(a.lat) && isFinite(a.lon)) { pile = pile.filter(function (n) { return n.t === "resultats"; }); ctx.arret(avec(a)); return; }
      var m = ctx.maison();
      if (!m || !a || !a.name) return;
      geo.autour(m, 1500, ARRETS_MUR, 20).then(function (l) {
        var n = exNom(a.name), q = l.filter(function (x) { return exNom(x.name) === n; })[0] || null;
        if (q) { pile = pile.filter(function (k) { return k.t === "resultats"; }); ctx.arret(avec(q)); }
      });
    }
    // L'accueil a touché une ligne : la fiche de son arrêt (l'Explorer est déjà à l'écran, ou va l'être).
    EX_ARRET_DEMANDE = function (d) { if (d && d.nom) ouvrirArret({ name: exTexte(String(d.nom), 60), lat: d.lat, lon: d.lon }, d.ligne, d.direction); };
    dessinerOu(); majModes(); dessinerPasse();
    // Le premier quartier d'avance : 20 s après l'arrivée de la maison, à un moment libre, l'Explorer pas encore ouvert.
    var avance = 0;
    function preparerDAvance() {
      if (avance || visible || !exMaison(hass)) return;
      avance = setTimeout(function () { (window.requestIdleCallback || setTimeout)(function () { if (!visible && cadre.clientHeight) { bloc.hass(hass); bloc.creer(); } }, { timeout: 5000 }); }, EX_AVANCE_MS);
    }
    return {
      montrer: function (h) {
        var absent = quitte ? Date.now() - quitte : 0;
        quitte = 0;
        visible = true;
        if (h) { hass = h; exRetenirMaison(h); }
        bloc.hass(h || hass); bloc.creer(); poserReperes(); chercherVoiture();
        suivreClavier();
        if (Date.now() - passA > 60000) chargerPassages();
        // De retour : tout est resté (feuilles, résultats, trajet). Longtemps après, les feuilles sont rangées,
        // et un trajet « en partant maintenant » de plusieurs heures n'a plus de sens.
        if (trajet && Date.now() - trajet.a > EX_TRAJET_MS) { pile = pile.filter(function (n) { return n.t !== "itineraire"; }); ctx.effacerTrajet(); afficher(); }
        if (absent > EX_FEUILLES_MS && pile.length) { pile = []; surCarte.effacerMarques(); afficher(); }
        if (trajet && !surCarte.aTrajet()) surCarte.tracer(trajet.route, true);
      },
      // Quitter l'Explorer ne ferme ni n'efface rien : la destination et son trajet attendent le retour.
      cacher: function () { if (visible) quitte = Date.now(); visible = false; bas.style.bottom = ""; },
      hass: function (h) { hass = h; exRetenirMaison(h); if (visible) { bloc.hass(h); bloc.lumiere(); chercherVoiture(); } else preparerDAvance(); },
      envoyerPermis: function (oui) { envoiPermis = !!oui; }
    };
  }
