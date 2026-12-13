  // ----- l'Explorer du mur (croquis 127, variante B) -----
  // La carte d'Igor (igor-gps-card, cards/src/map/) en mode « mur » (map/gps-mur.js) : sans GPS, centrée sur la
  // maison (zone.home), sans guidage ni voix. En haut, les prochains passages « Près de la maison » ; en bas, à
  // portée de main, les raccourcis et la recherche (le vrai moteur de la carte du site, car_search d'igor-geo),
  // au-dessus d'eux la feuille : les résultats numérotés (les mêmes numéros sur la carte), la fiche d'un arrêt,
  // celle d'un lieu, l'itinéraire en transports (explorer-fiches.js). Pendant la frappe, la recherche monte
  // au-dessus du clavier flottant. Tout passe par la porte du mur (…/api/geo/, explorer-geo.js) : aucun jeton
  // dans la page. « Envoyer au téléphone » : un lien de la carte aux téléphones du propriétaire du mur.
  var TOILE_EXPLORER_CSS = [
    ".explorer .passe { position: absolute; left: 24px; right: 24px; top: 20px; z-index: 6; background: rgba(27,26,24,0.94); border: 1px solid var(--t-line); border-radius: 22px; padding: 14px 20px; font-size: 26px; display: flex; align-items: center; gap: 16px; }",
    ".explorer .passe .gauche { flex: 1; min-width: 0; } .explorer .passe .t { color: var(--t-dim); font-size: 22px; } .explorer .passe .d { display: flex; gap: 22px; flex-wrap: wrap; margin-top: 6px; } .explorer .passe .d span b { color: var(--t-amber); font-family: var(--t-num); font-weight: 400; }",
    ".explorer .passe button { flex: none; height: 72px; padding: 0 22px; font-size: 24px; border-radius: 36px; background: var(--t-card2); color: var(--t-fg); }",
    ".explorer .carte-mur { position: absolute; inset: 0; z-index: 0; isolation: isolate; contain: paint; } .explorer .carte-mur igor-gps-card { display: block; width: 100%; height: 100%; }",
    ".explorer .sans { position: absolute; inset: 0; display: grid; place-items: center; color: var(--t-mute); font-size: 28px; background: var(--t-card); }",
    ".explorer .bas-ex { position: absolute; left: 24px; right: 24px; bottom: 12px; z-index: 6; display: flex; flex-direction: column; gap: 12px; }",
    ".explorer .resultats { background: rgba(27,26,24,0.97); border: 1px solid var(--t-line); border-radius: 22px; padding: 14px 18px; max-height: 760px; overflow-y: auto; }",
    ".explorer .resultats .t { color: var(--t-dim); font-size: 21px; letter-spacing: 0.04em; text-transform: uppercase; margin: 2px 4px 8px; }",
    ".explorer .resultats button { display: grid; grid-template-columns: 64px 1fr auto; align-items: center; gap: 16px; width: 100%; min-height: 88px; padding: 6px 12px; font-size: 27px; background: transparent; color: var(--t-fg); border-radius: 14px; text-align: left; }",
    ".explorer .resultats button i { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background: var(--t-blue); color: #131211; font-style: normal; font-family: var(--t-num); font-weight: 600; font-size: 26px; }",
    ".explorer .resultats button b { font-weight: 500; display: block; } .explorer .resultats button small { display: block; color: var(--t-dim); font-size: 21px; } .explorer .resultats button span.v { color: var(--t-dim); font-size: 23px; }",
    ".explorer .resultats .vide { padding: 10px 6px; }",
    ".explorer .raccourcis { display: flex; gap: 10px; overflow-x: auto; } .explorer .raccourcis button { flex: none; height: 72px; padding: 0 24px; font-size: 26px; border-radius: 36px; background: rgba(34,32,30,0.96); color: var(--t-fg); }",
    ".explorer .cherche { display: flex; gap: 12px; background: rgba(27,26,24,0.96); border: 1px solid var(--t-line); border-radius: 36px; padding: 6px; }",
    ".explorer .cherche textarea { flex: 1; height: 60px; resize: none; border: 0; background: transparent; color: var(--t-fg); font: 28px var(--t-font); padding: 14px 18px; outline: none; }",
    ".explorer .cherche button { height: 72px; min-width: 140px; border-radius: 36px; background: var(--t-red); color: #fff; font-size: 26px; }",
    ".explorer .cherche button.eff { min-width: 72px; background: var(--t-card2); color: var(--t-dim); }"
  ].join("\n") + "\n" + EXPLORER_FICHES_CSS;
  var TOILE_RACCOURCIS = [
    ["Transports", ARRETS_MUR],
    ["Boulangeries", ["bakery"]],
    ["Pharmacies", ["pharmacy"]],
    ["Cafés", ["cafe", "bar"]],
    ["Courses", ["supermarket", "convenience", "greengrocer"]],
    ["Restaurants", ["restaurant", "fast_food"]],
    ["Parcs", ["park", "playground"]]
  ];
  function toileExplorer(pan, toile) {
    var passe = el("div", "passe", pan);
    var gauche = el("div", "gauche", passe);
    var tPasse = el("div", "t", gauche, "Près de la maison"), dPasse = el("div", "d", gauche);
    var toutVoir = el("button", "", passe, "Tout voir ›"); toutVoir.type = "button"; toutVoir.hidden = true;
    var cadre = el("div", "carte-mur", pan);
    var bas = el("div", "bas-ex", pan);
    bas.setAttribute("data-clavier-zone", "");
    var feuille = el("div", "feuille", bas); feuille.hidden = true;
    var resultats = el("div", "resultats", bas); resultats.hidden = true;
    var racc = el("div", "raccourcis", bas);
    var cherche = el("div", "cherche", bas);
    var champ = el("textarea", "", cherche);
    champ.setAttribute("inputmode", "none"); champ.setAttribute("rows", "1"); champ.setAttribute("maxlength", "80");
    champ.setAttribute("placeholder", "Chercher un lieu, un arrêt, une adresse"); champ.setAttribute("aria-label", "Chercher un lieu");
    var be = el("button", "eff", cherche, "×"); be.type = "button"; be.setAttribute("aria-label", "Effacer la recherche"); be.hidden = true;
    var bc = el("button", "", cherche, "Chercher"); bc.type = "button";
    var carte = null, hass = null, envoiPermis = false, visible = false, passA = 0, arretProche = null, ecoute = false, seq = 0;
    var geo = exGeo(toile), surCarte = exCarte(function () { return carte; });
    var ctx = {
      geo: geo,
      maison: function () { return exMaison(hass); },
      carte: surCarte,
      envoiPermis: function () { return envoiPermis; },
      envoyer: function (p) {
        return toile.poster(toile.api + "/toile/envoyer", p).then(function (x) { return x.ok ? x.json() : null; }).catch(function () { return null; })
          .then(function (j) { return j && j.telephones ? "Envoyé au téléphone." : "Aucun téléphone joignable."; });
      },
      arret: function (p) { montrerFeuille(exFicheArret, p); },
      lieu: function (p) { montrerFeuille(exFicheLieu, p); },
      itineraire: function (p) { montrerFeuille(exItineraire, p); },
      fermer: function () { fermerFeuille(); }
    };
    champ.addEventListener("pointerdown", function () { ouvrirClavier(champ); });
    champ.addEventListener("input", function () { be.hidden = !champ.value; });
    champ.addEventListener("valider", function () { chercher(); });
    bc.addEventListener("click", function () { chercher(); });
    be.addEventListener("click", function () { champ.value = ""; be.hidden = true; resultats.hidden = true; surCarte.effacer(); });
    toutVoir.addEventListener("click", function () { if (arretProche) ctx.arret(arretProche); });
    var bMaison = el("button", "", racc, "Maison"); bMaison.type = "button";
    bMaison.addEventListener("click", function () { fermerFeuille(); resultats.hidden = true; surCarte.effacer(); var m = ctx.maison(); if (m) surCarte.aller(m, 15); });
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
    function attente(titre) {
      fermerFeuille();
      resultats.hidden = false; resultats.replaceChildren();
      el("div", "t", resultats, titre);
      el("div", "vide", resultats, "Recherche…");
    }
    // Les résultats numérotés, dans la liste et sur la carte ; un toucher sur l'un ou l'autre ouvre la fiche.
    function lister(titre, l, vide) {
      fermerFeuille();
      resultats.hidden = false; resultats.replaceChildren();
      l = l.slice(0, 8);
      el("div", "t", resultats, titre + (l.length ? " · touchez un numéro, ici ou sur la carte" : ""));
      if (!l.length) { el("div", "vide", resultats, vide); surCarte.effacer(); return; }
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
    function ouvrir(p) { if (exEstArret(p)) ctx.arret(p); else ctx.lieu(p); }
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
    function montrerFeuille(f, p) {
      rangerClavier();
      resultats.hidden = true;
      feuille.replaceChildren();
      feuille.hidden = false;
      racc.hidden = true; cherche.hidden = true; passe.hidden = true;
      feuille.scrollTop = 0;
      try { f(feuille, p, ctx); } catch (e) { igorFault(null, e); fermerFeuille(); }
    }
    function fermerFeuille() {
      if (feuille.hidden) return;
      feuille.hidden = true; feuille.replaceChildren();
      racc.hidden = false; cherche.hidden = false; passe.hidden = false;
    }
    // Pendant la frappe, la recherche et ses résultats montent juste au-dessus du clavier.
    // Un trajet venu d'une pièce (« Ouvrir l'Explorer ») : tracé sur la carte dès qu'elle est prête.
    function trajetMur(e) {
      var it = e && e.detail && e.detail.itineraire;
      if (!it || !Array.isArray(it.tracé)) return;
      var route = { legs: it.tracé.map(function (g) { return { mode: g && g.pied ? "pedestrian" : "transit", color: g && g.couleur, coords: g && g.coords }; }) };
      var essais = 0;
      (function essayer() {
        if (!visible) return;
        if (surCarte.pret()) { surCarte.tracer(route); return; }
        if (++essais < 20) setTimeout(essayer, 500);
      })();
    }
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
      toile.demander_(toile.api + "/toile/passages").then(function (x) { return x.ok ? x.json() : null; }).then(function (p) {
        dPasse.replaceChildren();
        if (!p || p.etat !== "ok" || !p.arret) { tPasse.textContent = "Près de la maison · passages indisponibles"; toutVoir.hidden = true; return; }
        tPasse.textContent = "Près de la maison · " + p.arret.nom;
        p.departs.slice(0, 3).forEach(function (d) { var s = el("span", "", dPasse, (d.ligne || d.mode) + " " + (d.direction || "") + " "); el("b", "", s, d.min <= 0 ? "à quai" : d.min + " min"); });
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
    function creerCarte() {
      if (carte || !customElements.get("igor-gps-card")) {
        if (!carte && !cadre.firstChild) el("div", "sans", cadre, "La carte n'est pas disponible ici.");
        return;
      }
      try {
        carte = document.createElement("igor-gps-card");
        carte.setConfig({ entity: "zone.home", mur: true, heading_up: false, pitch: 0, zoom: 15, follow_pause: 0, controls: "dock" });
        cadre.appendChild(carte);
        if (hass) carte.hass = hass;
      } catch (e) { igorFault(null, e); carte = null; cadre.replaceChildren(); el("div", "sans", cadre, "La carte n'est pas disponible ici."); }
    }
    return {
      montrer: function (h) {
        visible = true;
        if (h) hass = h;
        creerCarte();
        suivreClavier();
        if (Date.now() - passA > 60000) chargerPassages();
      },
      cacher: function () { visible = false; fermerFeuille(); resultats.hidden = true; bas.style.bottom = ""; surCarte.effacer(); },
      hass: function (h) { hass = h; if (carte && visible) carte.hass = h; },
      envoyerPermis: function (oui) { envoiPermis = !!oui; }
    };
  }
