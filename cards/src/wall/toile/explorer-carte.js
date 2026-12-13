  // ----- l'Explorer du mur : ce qu'il pose sur la carte (croquis 127) -----
  // Sur la vraie carte d'Igor (igor-gps-card : son `map` et son moteur `gl()`) : les résultats numérotés comme
  // dans la liste, le trajet en transports (la marche en pointillés, chaque ligne à sa couleur) et le point de la
  // maison. La carte absente ou pas encore prête (le banc d'essai sans moteur, un WebGL refusé) : rien, sans erreur.
  // `marges()` : la place prise par les panneaux du mur à cet instant (en haut les passages, en bas la feuille,
  // à droite les boutons), pour cadrer dans ce qui reste visible. Le trajet tracé est gardé (`dernier`) : il
  // revient si le fond de carte se recharge, et ne s'efface que par `effacerTrajet`.
  function exCarte(carteDe, marges) {
    var marques = [], SRC = "igor-mur-trajet", dernier = null, epingle = null;
    function marge() { var m = null; try { m = marges && marges(); } catch (e) { m = null; } return m || { top: 220, bottom: 900, left: 90, right: 160 }; }
    function carte() { var c = carteDe(); return c && c.map && typeof c.gl === "function" && c.gl() ? c : null; }
    function effacerMarques() { marques.forEach(function (m) { try { m.remove(); } catch (e) { /* déjà retirée */ } }); marques = []; }
    // Cadrer des points dans la carte restée visible. Le calcul est fait ici (zoom d'après la bande libre, centre
    // décalé) plutôt que par `fitBounds({ padding })` : la marge resterait collée à la carte et, très grande
    // (une feuille haute), la laissait en partie noire sur le banc.
    function voir(points) {
      var c = carte();
      if (!c || !points.length) return;
      var b = points.reduce(function (a, p) { return [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])]; }, [points[0][0], points[0][1], points[0][0], points[0][1]]);
      try {
        if (c.setFollow) c.setFollow(false);
        c.grabbed = true;
        var g = marge(), r = c.map.getContainer().getBoundingClientRect();
        var large = Math.max(120, r.width - g.left - g.right), haut = Math.max(120, r.height - g.top - g.bottom);
        // Mercator : y d'une latitude, en fraction du monde ; 512 px de monde au zoom 0.
        var my = function (lat) { var s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
        var dx = Math.max(1e-9, (b[2] - b[0]) / 360), dy = Math.max(1e-9, Math.abs(my(b[1]) - my(b[3])));
        var zoom = Math.min(16, Math.log2(large / (512 * dx)), Math.log2(haut / (512 * dy)));
        // Une vue inclinée (3D) montre moins loin vers le bas : un peu de recul.
        if (c.map.getPitch() > 20) zoom -= 0.5;
        var ym = (my(b[1]) + my(b[3])) / 2, latC = Math.atan(Math.sinh(Math.PI * (1 - 2 * ym))) * 180 / Math.PI;
        c.map.easeTo({ center: [(b[0] + b[2]) / 2, latC], zoom: Math.max(3, zoom), duration: 600, offset: [(g.left - g.right) / 2, (g.top - g.bottom) / 2] });
      } catch (e) { /* la carte se recharge */ }
    }
    function trajetEffacer() {
      var c = carte();
      if (!c) return;
      try {
        ["igor-mur-trajet-marche", "igor-mur-trajet-ligne"].forEach(function (id) { if (c.map.getLayer(id)) c.map.removeLayer(id); });
        if (c.map.getSource(SRC)) c.map.removeSource(SRC);
      } catch (e) { /* le style a changé */ }
    }
    return {
      // Les résultats : un rond numéroté par lieu, touché il ouvre le même lieu que la ligne de la liste.
      numeroter: function (items, toucher, sansCadrer) {
        effacerMarques();
        var c = carte();
        if (!c) return;
        items.forEach(function (p, i) {
          var n = document.createElement("button");
          n.type = "button"; n.className = "igor-mur-num"; n.textContent = String(i + 1);
          n.setAttribute("aria-label", "Résultat " + (i + 1) + " : " + p.name);
          n.style.cssText = "width:64px;height:64px;border-radius:50%;border:4px solid #ece7de;background:#62b6ea;color:#131211;font:600 28px Rubik,Barlow,sans-serif;display:grid;place-items:center;box-shadow:0 4px 12px rgba(0,0,0,.5);cursor:pointer;padding:0";
          n.addEventListener("click", function (e) { e.stopPropagation(); toucher(p); });
          try { marques.push(new (c.gl().Marker)({ element: n, anchor: "center" }).setLngLat([p.lon, p.lat]).addTo(c.map)); } catch (e) { /* la carte n'est pas prête */ }
        });
        if (!sansCadrer) voir(items.map(function (p) { return [p.lon, p.lat]; }));
      },
      effacerMarques: effacerMarques,
      // Le point d'un appui long : une épingle ambre (une seule) ; null la retire.
      epingler: function (p) {
        if (epingle) { try { epingle.remove(); } catch (e) { /* déjà retirée */ } epingle = null; }
        var c = carte();
        if (!c || !p) return;
        var d = document.createElement("div");
        d.className = "igor-mur-point";
        d.style.cssText = "width:36px;height:36px;border-radius:50%;border:5px solid #ece7de;background:#e2a94a;box-shadow:0 4px 12px rgba(0,0,0,.5);pointer-events:none";
        try { epingle = new (c.gl().Marker)({ element: d, anchor: "center" }).setLngLat([p.lon, p.lat]).addTo(c.map); } catch (e) { epingle = null; }
      },
      effacerTrajet: function () { dernier = null; trajetEffacer(); },
      aTrajet: function () { var c = carte(); try { return !!(c && c.map.getSource(SRC)); } catch (e) { return false; } },
      aller: function (p, zoom) {
        var c = carte();
        if (!c) return;
        // Le point au milieu de la carte restée visible : un décalage du centre, pas une marge gardée par la
        // carte (`padding` reste collé à la carte et, très grand, la laissait en partie noire).
        var g = marge();
        try { if (c.setFollow) c.setFollow(false); c.grabbed = true; c.map.easeTo({ center: [p.lon, p.lat], zoom: zoom || Math.max(c.map.getZoom(), 15.5), duration: 500, offset: [(g.left - g.right) / 2, (g.top - g.bottom) / 2] }); } catch (e) { /* pas prête */ }
      },
      // Un trajet en transports : chaque étape par son propre tracé (geo/README.md, `legs[].coords`).
      // `sansCadrer` : le remettre tel quel (retour sur l'Explorer, fond rechargé) sans bouger la carte.
      tracer: function tracer(route, sansCadrer) {
        trajetEffacer();
        dernier = route || null;
        var c = carte();
        if (!c || !route) return;
        var feats = [], tous = [];
        (route.legs || []).forEach(function (l) {
          var co = Array.isArray(l.coords) ? l.coords.filter(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]); }) : [];
          if (co.length < 2) return;
          tous = tous.concat(co);
          feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: co }, properties: { marche: l.mode === "pedestrian" ? 1 : 0, couleur: /^#[0-9a-f]{6}$/i.test(l.color || "") ? l.color : "#e2a94a" } });
        });
        if (!feats.length && Array.isArray(route.coords)) { tous = route.coords; feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: route.coords }, properties: { marche: 0, couleur: "#e2a94a" } }); }
        if (!feats.length) return;
        try {
          // Le fond qui se recharge (jour, nuit, secours) emporte les tracés : le trajet gardé est remis.
          if (!c.map.__igorMurTrajet) { c.map.__igorMurTrajet = true; c.map.on("style.load", function () { if (dernier) tracer(dernier, true); }); }
          c.map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: feats } });
          c.map.addLayer({ id: "igor-mur-trajet-ligne", type: "line", source: SRC, filter: ["==", ["get", "marche"], 0], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "couleur"], "line-width": 9 } });
          c.map.addLayer({ id: "igor-mur-trajet-marche", type: "line", source: SRC, filter: ["==", ["get", "marche"], 1], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ece7de", "line-width": 6, "line-dasharray": [0.6, 1.8] } });
        } catch (e) { /* le style se recharge : remis à son chargement */ }
        if (!sansCadrer) voir(tous);
      }
    };
  }
