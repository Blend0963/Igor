  // ----- l'Explorer du mur (croquis 127, variante B) -----
  // La carte d'Igor (igor-gps-card, cards/src/map/) en mode « mur » (map/gps-mur.js) : sans GPS, centrée sur la
  // maison (zone.home), sans guidage ni voix. En haut, les prochains passages de l'arrêt le plus proche ; en bas,
  // au-dessus de la rangée, les raccourcis et la recherche (le clavier flottant), puis la fiche du lieu touché avec
  // « Envoyer au téléphone » (un lien OpenStreetMap aux téléphones du propriétaire du mur ; absent sinon).
  // Les lieux viennent d'igor-geo par la porte du mur (…/api/geo/places/near) : aucun jeton dans la page.
  var TOILE_EXPLORER_CSS = [
    ".explorer .passe { position: absolute; left: 24px; right: 24px; top: 20px; z-index: 6; background: rgba(27,26,24,0.94); border: 1px solid var(--t-line); border-radius: 22px; padding: 14px 20px; font-size: 26px; }",
    ".explorer .passe .t { color: var(--t-dim); font-size: 22px; } .explorer .passe .d { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 6px; } .explorer .passe .d span b { color: var(--t-amber); font-family: var(--t-num); font-weight: 400; }",
    ".explorer .carte-mur { position: absolute; inset: 0; z-index: 0; isolation: isolate; contain: paint; } .explorer .carte-mur igor-gps-card { display: block; width: 100%; height: 100%; }",
    ".explorer .sans { position: absolute; inset: 0; display: grid; place-items: center; color: var(--t-mute); font-size: 28px; background: var(--t-card); }",
    ".explorer .bas-ex { position: absolute; left: 24px; right: 24px; bottom: 12px; z-index: 6; display: flex; flex-direction: column; gap: 12px; }",
    ".explorer .fiche, .explorer .resultats { background: rgba(27,26,24,0.96); border: 1px solid var(--t-line); border-radius: 22px; padding: 16px 20px; }",
    ".explorer .fiche .n { font-size: 32px; } .explorer .fiche .s { color: var(--t-dim); font-size: 22px; margin: 4px 0 12px; } .explorer .fiche .bt { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }",
    ".explorer .resultats button { display: flex; justify-content: space-between; width: 100%; height: 72px; padding: 0 16px; font-size: 26px; background: transparent; color: var(--t-fg); border-radius: 14px; } .explorer .resultats button span { color: var(--t-dim); }",
    ".explorer .raccourcis { display: flex; gap: 10px; overflow-x: auto; } .explorer .raccourcis button { flex: none; height: 72px; padding: 0 24px; font-size: 26px; border-radius: 36px; background: rgba(34,32,30,0.96); color: var(--t-fg); }",
    ".explorer .cherche { display: flex; gap: 12px; background: rgba(27,26,24,0.96); border: 1px solid var(--t-line); border-radius: 36px; padding: 6px; }",
    ".explorer .cherche textarea { flex: 1; height: 60px; resize: none; border: 0; background: transparent; color: var(--t-fg); font: 28px var(--t-font); padding: 14px 18px; outline: none; }",
    ".explorer .cherche button { height: 72px; min-width: 140px; border-radius: 36px; background: var(--t-red); color: #fff; font-size: 26px; }"
  ].join("\n");
  var TOILE_RACCOURCIS = [
    ["Transports", ["station", "halt", "subway_entrance", "tram_stop", "bus_stop"]],
    ["Boulangeries", ["bakery"]],
    ["Pharmacies", ["pharmacy"]],
    ["Courses", ["supermarket", "convenience", "greengrocer"]],
    ["Restaurants", ["restaurant", "fast_food", "cafe"]],
    ["Parcs", ["park", "playground"]]
  ];
  function toileDistance(a, b) {
    var r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
    return Math.round(Math.sqrt(x * x + y * y) * 6371000);
  }
  function toileExplorer(pan, toile) {
    var passe = el("div", "passe", pan);
    var tPasse = el("div", "t", passe, "Passages"), dPasse = el("div", "d", passe);
    var cadre = el("div", "carte-mur", pan);
    var bas = el("div", "bas-ex", pan);
    bas.setAttribute("data-clavier-zone", "");
    var fiche = el("div", "fiche", bas); fiche.hidden = true;
    var resultats = el("div", "resultats", bas); resultats.hidden = true;
    var racc = el("div", "raccourcis", bas);
    var cherche = el("div", "cherche", bas);
    var champ = el("textarea", "", cherche);
    champ.setAttribute("inputmode", "none"); champ.setAttribute("rows", "1"); champ.setAttribute("maxlength", "80");
    champ.setAttribute("placeholder", "Chercher un lieu"); champ.setAttribute("aria-label", "Chercher un lieu");
    var bc = el("button", "", cherche, "Chercher"); bc.type = "button";
    var carte = null, hass = null, envoiPermis = false, visible = false, passA = 0;
    champ.addEventListener("pointerdown", function () { ouvrirClavier(champ); });
    champ.addEventListener("valider", function () { chercher(); });
    bc.addEventListener("click", function () { chercher(); });
    TOILE_RACCOURCIS.forEach(function (r) {
      var b = el("button", "", racc, r[0]); b.type = "button";
      b.addEventListener("click", function () { autour(r[1], 1500, null); });
    });
    function maison() {
      var z = hass && hass.states && hass.states["zone.home"], a = z && z.attributes;
      return a && typeof a.latitude === "number" && typeof a.longitude === "number" ? { lat: a.latitude, lon: a.longitude } : null;
    }
    function geo(chemin) {
      var base = String(window.IGOR_GEO_BASE || toile.api + "/geo/");
      return toile.demander_(base + chemin).then(function (x) { return x.ok ? x.json() : null; }).catch(function () { return null; });
    }
    function autour(sortes, rayon, filtre) {
      var m = maison();
      resultats.hidden = false; resultats.replaceChildren();
      if (!m) { el("div", "vide", resultats, "La position de la maison n'est pas connue."); return; }
      el("div", "vide", resultats, "Recherche…");
      geo("places/near?p=" + m.lat + "," + m.lon + "&r=" + rayon + "&n=" + (filtre ? 200 : 30) + (sortes ? "&s=" + sortes.join(",") : "")).then(function (j) {
        resultats.replaceChildren();
        var l = (j && Array.isArray(j.places) ? j.places : []).filter(function (p) { return p && typeof p.lat === "number" && typeof p.lon === "number" && p.name; });
        if (filtre) { var f = clavierPlier(filtre); l = l.filter(function (p) { return clavierPlier(p.name).indexOf(f) >= 0; }); }
        l.forEach(function (p) { p.d = toileDistance(m, p); });
        l.sort(function (a, b) { return a.d - b.d; });
        if (!l.length) { el("div", "vide", resultats, "Rien trouvé près de la maison."); return; }
        l.slice(0, 5).forEach(function (p) {
          var b = el("button", "", resultats); b.type = "button";
          el("b", "", b, String(p.name).slice(0, 50));
          el("span", "", b, p.d < 1000 ? p.d + " m" : (p.d / 1000).toFixed(1).replace(".", ",") + " km");
          b.addEventListener("click", function () { ouvrirLieu(p); });
        });
      });
    }
    function chercher() {
      var q = String(champ.value || "").trim();
      if (q.length < 2) return;
      clavierNoter(q);
      autour(null, 3000, q);
    }
    function ouvrirLieu(p) {
      resultats.hidden = true;
      fiche.hidden = false; fiche.replaceChildren();
      el("div", "n", fiche, String(p.name).slice(0, 60));
      el("div", "s", fiche, [p.subclass || "", typeof p.d === "number" ? (p.d < 1000 ? p.d + " m de la maison" : (p.d / 1000).toFixed(1).replace(".", ",") + " km de la maison") : ""].filter(Boolean).join(" · "));
      var bt = el("div", "bt", fiche), etat;
      if (envoiPermis) {
        var e = el("button", "g rouge envoyer-tel", bt, "Envoyer au téléphone"); e.type = "button";
        e.addEventListener("click", function () {
          toile.poster(toile.api + "/toile/envoyer", { lat: p.lat, lon: p.lon, nom: String(p.name).slice(0, 60) }).then(function (x) { return x.ok ? x.json() : null; }).catch(function () { return null; }).then(function (j) {
            etat.textContent = j && j.telephones ? "Envoyé." : "Aucun téléphone joignable.";
          });
        });
      }
      var f = el("button", "g", bt, "Fermer"); f.type = "button";
      f.addEventListener("click", function () { fiche.hidden = true; });
      etat = el("span", "p-etat", bt);
      if (carte && carte.catOpen) { try { carte.catOpen({ name: p.name, sub: p.subclass, id: p.id }, [p.lon, p.lat]); } catch (x) { /* la carte peut ne pas être prête */ } }
    }
    function chargerPassages() {
      passA = Date.now();
      toile.demander_(toile.api + "/toile/passages").then(function (x) { return x.ok ? x.json() : null; }).then(function (p) {
        dPasse.replaceChildren();
        if (!p || p.etat !== "ok" || !p.arret) { tPasse.textContent = "Passages indisponibles"; return; }
        tPasse.textContent = "Passages · " + p.arret.nom;
        p.departs.slice(0, 4).forEach(function (d) { var s = el("span", "", dPasse, (d.ligne || d.mode) + " " + (d.direction || "") + " "); el("b", "", s, d.min <= 0 ? "à quai" : d.min + " min"); });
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
        if (Date.now() - passA > 60000) chargerPassages();
      },
      cacher: function () { visible = false; fiche.hidden = true; resultats.hidden = true; },
      hass: function (h) { hass = h; if (carte && visible) carte.hass = h; },
      envoyerPermis: function (oui) { envoiPermis = !!oui; }
    };
  }
