// La carte d'« Explorer » : le moteur de Mapbox (embarqué), les épingles, votre position, le trajet. Ce fichier ne
// connaît ni le pont ni les textes : explorer.js lui dit quoi montrer. À la souris : glisser déplace, la molette
// zoome, le bouton droit tourne et incline (les gestes du moteur).
(function () {
  "use strict";
  var FRANCE = [2.4, 46.6], ZOOMS = [15.6, 12, 5.2, 1.7], TRAJET = "igor-trajet";

  function creer(boite, o) {
    var S = window.IgorStyle, gl = window.mapboxgl, epingles = [], ici = null, trajet = [], satellite = false, minuterie = 0, relief = true, pret = false;
    gl.accessToken = o.token;
    var carte = new gl.Map({ container: boite, style: o.style, config: { basemap: S.reglages(Date.now(), FRANCE[1], FRANCE[0]) }, center: FRANCE, zoom: ZOOMS[2], pitch: 0, maxPitch: 75, attributionControl: false, language: "fr", dragRotate: true, collectResourceTiming: false });
    // L'élan du pavé tactile (elan.py) est pour les listes : il ne fait pas zoomer la carte.
    boite.addEventListener("wheel", function (e) { if (e.metaKey) { e.stopPropagation(); e.preventDefault(); } }, { capture: true, passive: false });
    function eclairer() {
      var c = carte.getCenter(), r = S.reglages(Date.now(), c.lat, c.lng);
      if (satellite) r = { lightPreset: r.lightPreset, showPointOfInterestLabels: false, showTransitLabels: false };
      Object.keys(r).forEach(function (k) { try { if (carte.getConfigProperty("basemap", k) !== r[k]) carte.setConfigProperty("basemap", k, r[k]); } catch (e) { /* un réglage que ce style n'a pas */ } });
    }
    function poserTrajet() {
      if (!pret) return;          // le style se charge : « style.load » reviendra ici
      var donnees = { type: "FeatureCollection", features: trajet.map(function (t) { return { type: "Feature", properties: { couleur: t.couleur, pied: t.pied ? 1 : 0 }, geometry: { type: "LineString", coordinates: t.trace } }; }) };
      var s = carte.getSource(TRAJET);
      if (s) { s.setData(donnees); return; }
      if (!trajet.length) return;
      carte.addSource(TRAJET, { type: "geojson", data: donnees });
      var rond = { "line-cap": "round", "line-join": "round" };
      carte.addLayer({ id: TRAJET + "-bord", type: "line", source: TRAJET, slot: "middle", layout: rond, paint: { "line-color": "#14222b", "line-width": 11, "line-opacity": .75, "line-emissive-strength": 1 } });
      carte.addLayer({ id: TRAJET, type: "line", source: TRAJET, slot: "middle", layout: rond, paint: { "line-color": ["get", "couleur"], "line-width": 6.5, "line-emissive-strength": 1 } });
    }
    carte.on("style.load", function () { pret = true; eclairer(); poserTrajet(); o.pret(); });
    carte.on("moveend", function () { clearTimeout(minuterie); minuterie = setTimeout(eclairer, 400); o.bouge(vue()); });
    carte.on("rotate", function () { o.tourne(carte.getBearing()); });
    carte.on("error", function (e) { var s = e && e.error && e.error.status; if (!pret && (s === 401 || s === 403)) o.refuse(); });
    carte.on("webglcontextlost", function () { o.perdue(); });
    var heure = setInterval(eclairer, 300000);

    function vue() {
      var c = carte.getCenter(), z = carte.getZoom(), b = carte.getBounds(), k = Math.cos(c.lat * Math.PI / 180);
      var rang = z > 13.8 ? 0 : z > 8.5 ? 1 : z > 3.4 ? 2 : 3;
      var rayon = b ? Math.min((b.getNorth() - b.getSouth()) * 111320 / 2, (b.getEast() - b.getWest()) * 111320 * k / 2) : 8000;
      return { lat: c.lat, lon: c.wrap().lng, zoom: z, rang: rang, rayon: Math.round(Math.max(400, Math.min(8000, rayon))) };
    }
    function aller(lat, lon, zoom, vite) { carte.flyTo({ center: [lon, lat], zoom: zoom, pitch: relief && zoom > 13 ? 55 : 0, duration: vite ? 900 : 2200, essential: true }); }
    function marqueur(noeud, lat, lon) { return new gl.Marker({ element: noeud }).setLngLat([lon, lat]).addTo(carte); }
    function cadrer(points) {
      if (!points.length) return;
      var b = new gl.LngLatBounds(points[0], points[0]);
      points.forEach(function (p) { b.extend(p); });
      carte.fitBounds(b, { padding: { top: 150, bottom: 60, left: 420, right: 90 }, maxZoom: 16.5, pitch: relief ? 45 : 0, duration: 1600, essential: true });
    }
    return {
      vue: vue, aller: aller,
      echelle: function (rang) { var c = carte.getCenter(); aller(c.lat, c.lng, ZOOMS[rang], true); },
      nord: function () { carte.easeTo({ bearing: 0, duration: 500, essential: true }); },
      relief: function () { relief = carte.getPitch() < 10; carte.easeTo({ pitch: relief ? 60 : 0, duration: 700, essential: true }); return relief; },
      satellite: function () { satellite = !satellite; pret = false; carte.setStyle(satellite ? S.SATELLITE : o.style, satellite ? {} : { config: { basemap: S.reglages(Date.now(), carte.getCenter().lat, carte.getCenter().lng) } }); return satellite; },
      epingles: function (l) { epingles.forEach(function (m) { m.remove(); }); epingles = l.map(function (x) { return marqueur(x.noeud, x.lat, x.lon); }); },
      ici: function (p, noeud) { if (ici) ici.remove(); ici = p ? marqueur(noeud, p.lat, p.lon) : null; },
      trajet: function (l) { trajet = l; poserTrajet(); if (l.length) cadrer([].concat.apply([], l.map(function (t) { return t.trace; }))); },
      fermer: function () { clearInterval(heure); clearTimeout(minuterie); carte.remove(); }
    };
  }
  window.IgorCarte = { creer: creer };
})();
