  // ----- l'Explorer du mur : ce qu'il pose sur la carte (croquis 127) -----
  // Sur le bloc de ville (toile-explorer-bloc-carte.js) ou, sans Mapbox, la carte d'avant (igor-gps-card) : même `map`,
  // même moteur `gl()`. Le bloc cadre lui-même (`cadrer`, `aller`), s'éclaire, et passe à plat pour un trajet.
  // Les résultats numérotés comme dans la liste, le trajet en transports (la marche en pointillés, chaque ligne à sa couleur) et le point de la
  // maison. La carte absente ou pas encore prête (le banc d'essai sans moteur, un WebGL refusé) : rien, sans erreur.
  // `marges()` : la place prise par les panneaux du mur à cet instant (en haut les passages, en bas la feuille,
  // à droite les boutons), pour cadrer dans ce qui reste visible. Le trajet tracé est gardé (`dernier`) : il
  // revient si le fond de carte se recharge, et ne s'efface que par `effacerTrajet`.
  // Les couches d'un trajet, de la plus basse à la plus haute.
  var EX_COUCHES_TRAJET = ["igor-mur-trajet-bord", "igor-mur-trajet-ligne", "igor-mur-trajet-marche", "igor-mur-stations", "igor-mur-stations-nom"];
  function exCarte(carteDe, marges) {
    var marques = [], SRC = "igor-mur-trajet", SRC_STATIONS = "igor-mur-stations", dernier = null, epingle = null;
    function marge() { var m = null; try { m = marges && marges(); } catch (e) { m = null; } return m || { top: 220, bottom: 900, left: 90, right: 160 }; }
    function carte() { var c = carteDe(); return c && c.map && typeof c.gl === "function" && c.gl() ? c : null; }
    function effacerMarques() { marques.forEach(function (m) { try { m.remove(); } catch (e) { /* déjà retirée */ } }); marques = []; }
    // Cadrer des points dans la carte restée visible. Le calcul est fait ici (zoom d'après la bande libre, centre
    // décalé) plutôt que par `fitBounds({ padding })` : la marge resterait collée à la carte et, très grande
    // (une feuille haute), la laissait en partie noire sur le banc.
    function voir(points) {
      var c = carte();
      if (!c || !points.length) return;
      if (c.cadrer && c.prete()) { c.cadrer(points, marge()); return; }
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
        EX_COUCHES_TRAJET.forEach(function (id) { if (c.map.getLayer(id)) c.map.removeLayer(id); });
        if (c.map.getSource(SRC)) c.map.removeSource(SRC);
        if (c.map.getSource(SRC_STATIONS)) c.map.removeSource(SRC_STATIONS);
      } catch (e) { /* le style a changé */ }
    }
    return {
      // Les résultats : un rond numéroté par lieu, touché il ouvre le même lieu que la ligne de la liste.
      numeroter: function (items, toucher, sansCadrer) {
        effacerMarques();
        var c = carte();
        if (!c) return;
        if (c.eclairer) c.eclairer(items);
        items.forEach(function (p, i) {
          // Une petite épingle sans chiffre, celle de la carte (gpsPlaceIcon : sa famille et son pictogramme quand le
          // lieu en a, sinon l'épingle simple) ; l'ordre de la liste reste dans la liste.
          var n = document.createElement("button");
          n.type = "button"; n.className = "igor-mur-num";
          n.setAttribute("aria-label", "Résultat : " + p.name);
          n.style.cssText = "width:56px;height:70px;border:0;background:none;padding:0;cursor:pointer;display:block;filter:drop-shadow(0 3px 5px rgba(0,0,0,.55))";
          var o = typeof GPS_PLACE_OF === "object" ? GPS_PLACE_OF[p.sub] || GPS_PLACE_OF[p.kind] || GPS_PLACE_OF[p.cls] : null;
          try {
            var im = gpsPlaceIcon(o ? o[0] : "", o ? o[1] : "map-marker"), cv = document.createElement("canvas");
            cv.width = im.width; cv.height = im.height; cv.getContext("2d").putImageData(im, 0, 0);
            cv.style.cssText = "width:56px;height:70px;display:block;pointer-events:none";
            n.appendChild(cv);
          } catch (e) { n.style.cssText += ";width:36px;height:36px;border-radius:50%;background:#62b6ea;border:4px solid #ece7de"; }
          n.addEventListener("click", function (e) { e.stopPropagation(); toucher(p); });
          try { marques.push(new (c.gl().Marker)({ element: n, anchor: "bottom" }).setLngLat([p.lon, p.lat]).addTo(c.map)); } catch (e) { /* la carte n'est pas prête */ }
        });
        if (!sansCadrer) voir(items.map(function (p) { return [p.lon, p.lat]; }));
      },
      effacerMarques: function () { effacerMarques(); var c = carteDe(); if (c && c.eclairer) c.eclairer(null); },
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
      // Sur la carte de secours seulement (le bloc a ses catégories). Le filtre des lieux (comme l'application et la carte : mêmes familles, même réglage « igor-place-fam-off »,
      // gardé sur ce mur) : la liste des familles, une famille, tout.
      familles: function () {
        var c = carte(), off = c && c.famOffSet ? c.famOffSet() : {};
        return Object.keys(GPS_PLACE_FAM).map(function (id) { return { id: id, nom: GPS_PLACE_FAM[id].name, couleur: GPS_PLACE_FAM[id].color, on: !off[id] }; });
      },
      regler: function (id, tout) {
        var c = carte();
        if (!c || !c.famOffSet) return;
        var off = c.famOffSet(), all = Object.keys(GPS_PLACE_FAM);
        if (id === null) all.forEach(function (f) { if (tout) delete off[f]; else off[f] = 1; });
        else if (GPS_PLACE_FAM[id]) { if (off[id]) delete off[id]; else off[id] = 1; }
        try { window.localStorage.setItem("igor-place-fam-off", JSON.stringify(off)); } catch (e) { /* pour cette fois */ }
        c.poiOff = all.every(function (f) { return off[f]; });
        try { c.placesApply(); } catch (e) { /* pas de carte encore */ }
      },
      effacerTrajet: function () { dernier = null; trajetEffacer(); },
      aTrajet: function () { var c = carte(); try { return !!(c && c.map.getSource(SRC)); } catch (e) { return false; } },
      aller: function (p, zoom) {
        var c = carte();
        if (!c) return;
        // Le point au milieu de la carte restée visible : un décalage du centre, pas une marge gardée par la
        // carte (`padding` reste collé à la carte et, très grand, la laissait en partie noire).
        var g = marge();
        if (c.cadrer && c.prete()) { if (p.name) c.choisir(p); c.aller(p, zoom, g); return; }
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
        // Sous le bloc : il coupe le trajet au bord. Un trajet se lit à plat : la carte passe en 2D quand on vient de le demander.
        var bloc = false, sous;
        try { bloc = !!c.map.getLayer("exb-bloc"); } catch (e) { bloc = false; }
        if (bloc) sous = "exb-bloc";
        if (!sansCadrer && c.camera && c.camera()) c.camera().mode(true);
        try {
          // Le fond qui se recharge (jour, nuit, secours) emporte les tracés : le trajet gardé est remis.
          if (!c.map.__igorMurTrajet) { c.map.__igorMurTrajet = true; c.map.on("style.load", function () { if (dernier) tracer(dernier, true); }); }
          c.map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: feats } });
          if (bloc) c.map.addLayer({ id: "igor-mur-trajet-bord", type: "line", source: SRC, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#191714", "line-width": 26 } }, sous);
          c.map.addLayer({ id: "igor-mur-trajet-ligne", type: "line", source: SRC, filter: ["==", ["get", "marche"], 0], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "couleur"], "line-width": bloc ? 14 : 9 } }, sous);
          c.map.addLayer({ id: "igor-mur-trajet-marche", type: "line", source: SRC, filter: ["==", ["get", "marche"], 1], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ece7de", "line-width": 6, "line-dasharray": [0.6, 1.8] } }, sous);
          // Un point à chaque station du parcours, avec son nom (celui du service ; le nom manque : le point seul).
          var stations = exStations(route);
          if (stations.length) {
            c.map.addSource(SRC_STATIONS, { type: "geojson", data: { type: "FeatureCollection", features: stations.map(function (s) { return { type: "Feature", geometry: { type: "Point", coordinates: [s.lon, s.lat] }, properties: { nom: s.nom, bout: s.bout } }; }) } });
            c.map.addLayer({ id: "igor-mur-stations", type: "circle", source: SRC_STATIONS, paint: { "circle-radius": ["case", ["==", ["get", "bout"], 1], 9, 6], "circle-color": "#ffffff", "circle-stroke-color": "#15181c", "circle-stroke-width": 3 } }, sous);
            var police = bloc ? ["DIN Pro Medium", "Arial Unicode MS Regular"] : null;
            (c.map.getStyle().layers || []).some(function (l) { var f = l.layout && l.layout["text-font"]; if (Array.isArray(f) && typeof f[0] === "string") { police = f; return true; } return false; });
            if (police) c.map.addLayer({ id: "igor-mur-stations-nom", type: "symbol", source: SRC_STATIONS, layout: { "text-field": ["get", "nom"], "text-font": police, "text-size": 22, "text-anchor": "top", "text-offset": [0, 0.9], "text-optional": true, "text-max-width": 9 }, paint: { "text-color": "#ffffff", "text-halo-color": "#15181c", "text-halo-width": 2.4 } }, sous);
          }
          if (bloc) c.etager();
        } catch (e) { /* le style se recharge : remis à son chargement */ }
        if (!sansCadrer) voir(tous);
      }
    };
  }
