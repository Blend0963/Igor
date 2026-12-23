  // ----- l'Explorer du mur (croquis 127, variante B) -----
  // La carte d'Igor (igor-gps-card, cards/src/map/) en mode « mur » (map/gps-mur.js) : sans GPS, centrée sur la
  // maison (zone.home), sans guidage ni voix, et qui n'ouvre rien d'elle-même : un toucher sur la carte arrive ici
  // (« igor-mur-toucher ») et c'est la fiche DU MUR qui s'ouvre. En haut, les prochains passages « Près de la
  // maison » ; en bas, à portée de main, les raccourcis et la recherche (le vrai moteur de la carte du site,
  // car_search d'igor-geo), au-dessus d'eux la feuille : les résultats numérotés (les mêmes numéros sur la carte),
  // la fiche d'un arrêt, celle d'un lieu, l'itinéraire en transports (explorer-fiches.js).
  // Les feuilles s'empilent (résultats → fiche → itinéraire) : la croix d'une fiche revient d'un niveau, elle ne
  // ferme tout que depuis le premier. Toute feuille se replie (« Voir la carte », ou son en-tête touché) et se
  // rouvre d'un toucher, sans rien perdre. Le trajet tracé reste jusqu'à « Effacer le trajet », y compris quand on
  // quitte l'Explorer et qu'on y revient ; feuille repliée ou fermée, une pastille « Trajet vers … » le rouvre.
  // Pendant la frappe, la recherche monte au-dessus du clavier flottant. Tout passe par la porte du mur
  // (…/api/geo/, explorer-geo.js) : aucun jeton dans la page. « Envoyer au téléphone » : l'ordre « destination »
  // (lieu et mode) aux téléphones du propriétaire du mur. Les panneaux posés sur la carte sont opaques. Tout ce qui
  // a un sens se touche : un passage du bandeau du haut ouvre la fiche de son arrêt, sa ligne mise en avant.
  // La matière (croquis 175) : rien ici n'est dessiné par le croquis du mur ; la référence est ce qui flotte sur une
  // carte dans les planches E et F de l'application. Ce qui est posé sur la carte (passages, pastille du trajet,
  // poignée, raccourcis, recherche) est du verre fumé dense (MATIERE.flottant) ; les panneaux pleins de contenu
  // (résultats, feuille, « Lieux sur la carte ») sont du verre flottant opaque (MATIERE.flottantDense : rien de la carte ne se devine derrière). Les raccourcis défilent
  // dans une rangée qui découpe : ils n'ont pas d'ombre portée (elle serait rognée en un trait).
  var TOILE_EXPLORER_CSS = [
    ".explorer .haut-ex { position: absolute; left: 24px; right: 24px; top: 20px; z-index: 6; display: flex; flex-direction: column; align-items: flex-start; gap: 14px; pointer-events: none; } .explorer .haut-ex > * { pointer-events: auto; }",
    ".explorer .passe { align-self: stretch; " + MATIERE.flottant + " border-radius: var(--t-r-bloc); padding: 14px 20px; font-size: 26px; display: flex; align-items: center; gap: 16px; }",
    ".explorer .passe .gauche { flex: 1; min-width: 0; } .explorer .passe .t { color: var(--t-dim); font-size: 22px; } .explorer .passe .d { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 6px; } .explorer .passe .t { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .explorer .passe .d b { color: var(--t-amber); font-family: var(--t-num); font-weight: 400; }",
    ".explorer .passe .d button { display: inline-flex; align-items: center; gap: 10px; min-height: 56px; max-width: 100%; padding: 0 14px 0 6px; border-radius: 28px; " + MATIERE.puce + " color: var(--t-fg); font-size: 24px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .explorer .passe .d button .pastille { height: 40px; min-width: 44px; font-size: 20px; }",
    ".explorer .passe > button { flex: none; height: 72px; padding: 0 22px; font-size: 24px; border-radius: 36px; " + MATIERE.pilule + " }",
    ".explorer .trajet-pastille { max-width: calc(100% - 120px); min-height: 88px; padding: 0 28px 0 12px; border-radius: 44px; " + MATIERE.flottant + " font-size: 27px; display: flex; align-items: center; gap: 14px; text-align: left; }",
    ".explorer .trajet-pastille i { flex: none; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; " + MATIERE.principal + " box-shadow: none; font-style: normal; font-size: 32px; font-weight: 600; }",
    ".explorer .trajet-pastille span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .explorer .trajet-pastille small { display: block; color: var(--t-dim); font-size: 21px; }",
    ".explorer .carte-mur { position: absolute; inset: 0; z-index: 0; isolation: isolate; contain: paint; } .explorer .carte-mur igor-gps-card { display: block; width: 100%; height: 100%; }",
    ".explorer .sans { position: absolute; inset: 0; display: grid; place-items: center; color: var(--t-mute); font-size: 28px; background: var(--t-fond); }",
    ".explorer .bas-ex { position: absolute; left: 24px; right: 24px; bottom: 12px; z-index: 6; display: flex; flex-direction: column; gap: 12px; }",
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
    ".explorer .raccourcis { display: flex; gap: 10px; overflow-x: auto; margin: 0 -24px; padding: 0 24px; scroll-padding: 0 24px; scrollbar-width: none; } .explorer .raccourcis::after { content: ''; flex: 0 0 1px; } .explorer .raccourcis button { flex: none; height: 72px; padding: 0 24px; font-size: 26px; border-radius: 36px; " + MATIERE.flottant + " box-shadow: none; }",
    ".explorer .cherche { display: flex; gap: 12px; " + MATIERE.flottant + " border-radius: 42px; padding: 6px; }",
    ".explorer .cherche textarea { flex: 1; height: 60px; resize: none; border: 0; background: transparent; color: var(--t-fg); font: 28px var(--t-font); padding: 14px 18px; outline: none; }",
    ".explorer .cherche textarea::placeholder { color: var(--t-dim); }",
    ".explorer .cherche button { height: 72px; min-width: 140px; border-radius: 36px; font-size: 26px; font-weight: 500; " + MATIERE.principal + " }",
    ".explorer .cherche button.eff[hidden] { display: none; } .explorer .cherche button.eff { min-width: 72px; padding: 0; display: grid; place-items: center; font-size: 28px; " + MATIERE.rond + " box-shadow: none; color: var(--t-dim); }"
  ].join("\n") + "\n" + EXPLORER_FICHES_CSS + "\n" + EXPLORER_PLUS_CSS;
  var TOILE_RACCOURCIS = [
    ["Transports", ARRETS_MUR],
    ["Boulangeries", ["bakery"]],
    ["Pharmacies", ["pharmacy"]],
    ["Cafés", ["cafe", "bar"]],
    ["Courses", ["supermarket", "convenience", "greengrocer"]],
    ["Carburants", ["fuel"]],
    ["Restaurants", ["restaurant", "fast_food"]],
    ["Parcs", ["park", "playground"]]
  ];
  var EX_FICHES = { arret: function (f, p, ctx) { exFicheArret(f, p, ctx); }, lieu: function (f, p, ctx) { exFicheLieu(f, p, ctx); }, itineraire: function (f, p, ctx) { exItineraire(f, p, ctx); }, point: function (f, p, ctx) { exFichePoint(f, p, ctx); } };
  // Au-delà : les feuilles laissées ouvertes sont rangées au retour (10 min), le trajet « en partant maintenant » est périmé (3 h).
  var EX_FEUILLES_MS = 600000, EX_TRAJET_MS = 3 * 3600000, EX_PILE_MAX = 8;
  function toileExplorer(pan, toile) {
    var haut = el("div", "haut-ex", pan);
    var passe = el("div", "passe", haut);
    var gauche = el("div", "gauche", passe);
    var tPasse = el("div", "t", gauche, "Près de la maison"), dPasse = el("div", "d", gauche);
    var toutVoir = el("button", "", passe, "Tout voir ›"); toutVoir.type = "button"; toutVoir.hidden = true;
    var pastille = el("button", "trajet-pastille", haut); pastille.type = "button"; pastille.hidden = true;
    toileTrait("fleche", el("i", "", pastille)); var pastilleTx = el("span", "", pastille);
    var cadre = el("div", "carte-mur", pan);
    var bas = el("div", "bas-ex", pan);
    bas.setAttribute("data-clavier-zone", "");
    var poignee = el("div", "poignee", bas); poignee.hidden = true;
    var plier = el("button", "plier", poignee); plier.type = "button";
    var plierI = toileTrait("chevron", el("i", "", plier)), plierTx = el("span", "", plier), plierAide = el("small", "", plier);
    var fermerRes = el("button", "fermer-res", poignee); fermerRes.type = "button"; toileTrait("croix", fermerRes); fermerRes.setAttribute("aria-label", "Fermer les résultats");
    var feuille = el("div", "feuille", bas); feuille.hidden = true;
    var resultats = el("div", "resultats", bas); resultats.hidden = true;
    var racc = el("div", "raccourcis", bas);
    var cherche = el("div", "cherche", bas);
    var champ = el("textarea", "", cherche);
    champ.setAttribute("inputmode", "none"); champ.setAttribute("rows", "1"); champ.setAttribute("maxlength", "80");
    champ.setAttribute("placeholder", "Chercher un lieu, un arrêt, une adresse"); champ.setAttribute("aria-label", "Chercher un lieu");
    var be = el("button", "eff", cherche); be.type = "button"; toileTrait("croix", be); be.setAttribute("aria-label", "Effacer la recherche"); be.hidden = true;
    var bc = el("button", "", cherche, "Chercher"); bc.type = "button";
    var carte = null, hass = null, envoiPermis = false, visible = false, passA = 0, arretProche = null, ecoute = false, seq = 0;
    // La pile des feuilles (le dessus est montré), la feuille repliée ou non, le trajet gardé, l'heure du départ de l'écran.
    var pile = [], replie = false, trajet = null, quitte = 0;
    // La place que prennent les panneaux à cet instant : la carte se cadre dans ce qui reste visible.
    function marges() {
      var r = pan.getBoundingClientRect();
      if (!r.height) return null;
      var h = haut.getBoundingClientRect(), b = bas.getBoundingClientRect();
      var top = Math.max(60, Math.round(h.bottom - r.top) + 40), bottom = Math.max(60, Math.round(r.bottom - b.top) + 40);
      // Une feuille très haute : garder au moins une bande de carte où cadrer.
      if (r.height - top - bottom < 260) bottom = Math.max(60, Math.round(r.height - top - 260));
      return { top: top, bottom: bottom, left: 70, right: 150 };
    }
    var geo = exGeo(toile), surCarte = exCarte(function () { return carte; }, marges), trajets = exTrajets(toile);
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
      tracerTrajet: function (p, route, choisi, min) { trajet = { p: p, route: route, choisi: choisi || 0, min: min, a: Date.now() }; surCarte.tracer(route); majPastille(); },
      // La fiche d'un arrêt, une ligne mise en avant (un passage touché ici ou sur l'accueil).
      effacerTrajet: function () { trajet = null; surCarte.effacerTrajet(); majPastille(); }
    };
    champ.addEventListener("pointerdown", function () { ouvrirClavier(champ); });
    champ.addEventListener("input", function () { be.hidden = !champ.value; });
    champ.addEventListener("valider", function () { chercher(); });
    bc.addEventListener("click", function () { chercher(); });
    be.addEventListener("click", function () { champ.value = ""; be.hidden = true; fermerResultats(); });
    toutVoir.addEventListener("click", function () { if (arretProche) ctx.arret(arretProche); });
    plier.addEventListener("click", function () { replier(!replie); });
    fermerRes.addEventListener("click", function () { fermerResultats(); });
    pastille.addEventListener("click", function () { if (trajet) ctx.itineraire(trajet.p); });
    // La carte ne montre rien d'elle-même (map/gps-mur.js) : un lieu ou un arrêt touché ouvre SA fiche du mur ;
    // son bouton « Maison » recentre sur la maison, sans rien fermer.
    // Un appui long sur le fond de la carte : la fiche du point touché (explorer-point.js), à la place d'une
    // fiche ouverte depuis la carte, comme un toucher.
    var appui = exAppuiLong(cadre, function (x, y) {
      var c = carte && carte.map, ll = null;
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
      var l = e.detail && e.detail.lieu;
      if (!l || !l.name || !isFinite(l.lat) || !isFinite(l.lon)) return;
      // Une fiche touchée sur la carte en remplace une autre (pas d'empilement à chaque toucher).
      var dessus = pile[pile.length - 1];
      if (dessus && dessus.carte) pile.pop();
      var lieu = { name: exTexte(String(l.name), 60), lat: Number(l.lat), lon: Number(l.lon), sub: exTexte(String(l.sub || ""), 30), cls: exTexte(String(l.cls || ""), 30), id: exTexte(String(l.id || ""), 24), libelle: exTexte(String(l.libelle || ""), 30) };
      // Une station de la carte : ses prix déjà lus par la carte (des nombres seulement, relus par exLirePrix).
      if (l.carburant && typeof l.carburant === "object") { var x = exLirePrix({ prices: l.carburant.prices, rupture: l.carburant.rupture }); lieu.carburant = { prices: x.prix, rupture: x.rupture }; }
      pousser({ t: exEstArret(l) ? "arret" : "lieu", p: lieu, carte: true });
    });
    // La carte prête, ou repartie (fond changé, secours) : elle a perdu ce que le mur y avait posé.
    cadre.addEventListener("igor-mur-carte", function () {
      if (trajet) surCarte.tracer(trajet.route, true);
      var n = pile[0];
      if (n && n.t === "resultats" && n.l && n.l.length) surCarte.numeroter(n.l, ouvrir, true);
    });
    cadre.addEventListener("igor-mur-maison", function () { var m = ctx.maison(); if (m) surCarte.aller(m, 15); });
    // « Lieux » : quelles familles de lieux la carte montre (tout masquer / tout afficher, puis chaque famille).
    var filtre = el("div", "filtre-lieux", pan); filtre.hidden = true;
    function dessinerFiltre() {
      filtre.replaceChildren();
      var fam = surCarte.familles(), aucune = fam.every(function (x) { return !x.on; });
      var tete = el("div", "ft", filtre); el("b", "", tete, "Lieux sur la carte");
      var tout = el("button", "tout", tete, aucune ? "Tout afficher" : "Tout masquer"); tout.type = "button";
      tout.addEventListener("click", function () { surCarte.regler(null, aucune); dessinerFiltre(); });
      var x = el("button", "fx", tete); x.type = "button"; toileTrait("croix", x); x.setAttribute("aria-label", "Fermer"); x.addEventListener("click", function () { filtre.hidden = true; });
      var g = el("div", "fg", filtre);
      fam.forEach(function (f) {
        var b = el("button", f.on ? "on" : "", g); b.type = "button"; b.setAttribute("aria-pressed", f.on ? "true" : "false");
        var i = el("i", "", b); i.style.background = f.couleur; el("span", "", b, f.nom);
        b.addEventListener("click", function () { surCarte.regler(f.id); dessinerFiltre(); });
      });
    }
    var bLieux = el("button", "", racc, "Lieux"); bLieux.type = "button";
    bLieux.addEventListener("click", function () { filtre.hidden = !filtre.hidden; if (!filtre.hidden) dessinerFiltre(); });
    var bGardes = el("button", "", racc, "Gardés"); bGardes.type = "button";
    bGardes.addEventListener("click", function () {
      var m = ctx.maison(), l = exLieuxGardes().map(function (p) { return Object.assign({}, p, m ? { d: exDistance(m, p) } : {}); });
      lister("Lieux gardés sur le mur", l, "Aucun lieu gardé : touchez « Garder » dans la fiche d'un lieu.");
    });
    TOILE_RACCOURCIS.forEach(function (r) {
      var b = el("button", "", racc, r[0]); b.type = "button";
      b.addEventListener("click", function () {
        var m = ctx.maison();
        if (!m) { lister(r[0], [], "La position de la maison n'est pas connue."); return; }
        attente(r[0] + " près de la maison");
        var n = ++seq;
        geo.autour(m, 1500, r[1], 30).then(function (l) { if (n === seq) lister(r[0] + " près de la maison", l, "Rien trouvé près de la maison."); });
      });
    });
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
      racc.hidden = fiche; cherche.hidden = fiche; passe.hidden = fiche;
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
      poignee.hidden = !n;
      bas.classList.toggle("replie", !!n && replie);
      if (!n) return;
      plierI.style.transform = replie ? "rotate(-90deg)" : "";
      plierTx.textContent = replie ? titreDe(n) : "Voir la carte";
      plierAide.textContent = replie ? "Rouvrir" : "";
      plier.setAttribute("aria-expanded", replie ? "false" : "true");
      fermerRes.hidden = n.t !== "resultats";
    }
    // « Trajet vers … » : visible dès que l'itinéraire tracé n'est pas la feuille ouverte ; un toucher le rouvre.
    function majPastille() {
      var n = pile[pile.length - 1], ouvert = !!trajet && !!n && n.t === "itineraire" && memeLieu(n.p, trajet.p) && !replie;
      pastille.hidden = !trajet || ouvert;
      if (!trajet) return;
      pastilleTx.replaceChildren();
      var mode = trajet.choisi && typeof trajet.choisi === "object" ? EX_MODES.filter(function (x) { return x[0] === trajet.choisi.mode; })[0] : null;
      pastilleTx.appendChild(document.createTextNode("Maison → " + trajet.p.name + (typeof trajet.min === "number" ? " · " + (mode ? mode[1].toLowerCase() + " " : "") + exDuree(trajet.min) : "")));
      el("small", "", pastilleTx, "Toucher pour rouvrir le trajet");
      pastille.setAttribute("aria-label", "Rouvrir le trajet vers " + trajet.p.name);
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
    function chargerPassages() {
      passA = Date.now();
      toile.demander_(toile.api + "/toile/passages").then(function (x) { return x.ok ? x.json() : null; }, function () { return null; }).then(function (p) {
        dPasse.replaceChildren();
        if (!p || p.etat !== "ok" || !p.arret) {
          // Le site ne les donne pas : le chemin de la fiche d'arrêt (l'arrêt le plus proche, par igor-geo).
          tPasse.textContent = "Près de la maison · recherche des passages…"; toutVoir.hidden = true;
          return exPassagesProches(geo).then(function (x) {
            if (!x) { tPasse.textContent = "Près de la maison · passages indisponibles"; return; }
            arretProche = x.arret; toutVoir.hidden = false;
            tPasse.textContent = "Près de la maison · " + x.arret.name;
            exGrouper(x.r.departures).slice(0, 3).forEach(function (g) { passage({ ligne: g.ligne, mode: g.mode, direction: g.direction, min: g.mins[0], couleur: g.couleur, texte: g.texte }); });
          });
        }
        tPasse.textContent = "Près de la maison · " + p.arret.nom;
        p.departs.slice(0, 3).forEach(passage);
        // L'arrêt lui-même (le serveur ne donne que son nom) : retrouvé autour de la maison pour sa fiche.
        var m = ctx.maison();
        if (!m) return;
        geo.autour(m, 800, ARRETS_MUR, 10).then(function (l) {
          var n = exNom(p.arret.nom);
          arretProche = l.filter(function (q) { return exNom(q.name) === n; })[0] || null;
          toutVoir.hidden = !arretProche;
        });
      }).catch(function () {});
    }
    // Un passage du bandeau : sa pastille colorée ; touché, la fiche de l'arrêt, cette ligne mise en avant.
    function passage(d) {
      var mode = { metro: "Métro", rer: "RER", tram: "Tram", bus: "Bus" }[String(d.mode || "").toLowerCase()] || exTexte(String(d.mode || ""), 20);
      var b = el("button", "", dPasse); b.type = "button";
      exPastille(b, mode, exTexte(String(d.ligne || ""), 12), d.couleur, d.texte);
      el("span", "", b, exTexte(String(d.direction || ""), 40) + " ");
      el("b", "", b, d.min <= 0 ? "à quai" : d.min + " min");
      b.setAttribute("aria-label", "Ligne " + (d.ligne || d.mode || "") + " vers " + (d.direction || "") + " : la fiche de l'arrêt");
      b.addEventListener("click", function () { ouvrirArret(arretProche, d.ligne || d.mode, d.direction); });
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
    function creerCarte() {
      if (carte || !customElements.get("igor-gps-card")) {
        if (!carte && !cadre.firstChild) el("div", "sans", cadre, "La carte n'est pas disponible ici.");
        return;
      }
      try {
        carte = document.createElement("igor-gps-card");
        // `local_gps: false` : la position du mur est la maison, jamais la géolocalisation du navigateur.
        // `hide_attribution` : le choix de l'utilisateur (CLAUDE.md), et ses liens sortiraient du kiosque.
        carte.setConfig({ entity: "zone.home", mur: true, heading_up: false, pitch: 0, zoom: 15, follow_pause: 0, controls: "dock", hide_attribution: true, local_gps: false });
        cadre.appendChild(carte);
        if (hass) carte.hass = hass;
      } catch (e) { igorFault(null, e); carte = null; cadre.replaceChildren(); el("div", "sans", cadre, "La carte n'est pas disponible ici."); }
    }
    return {
      montrer: function (h) {
        var absent = quitte ? Date.now() - quitte : 0;
        quitte = 0;
        visible = true;
        if (h) { hass = h; exRetenirMaison(h); }
        creerCarte();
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
      hass: function (h) { hass = h; exRetenirMaison(h); if (carte && visible) carte.hass = h; },
      envoyerPermis: function (oui) { envoiPermis = !!oui; }
    };
  }
