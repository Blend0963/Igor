// La carte d'Igor sur le PC : le moteur de Mapbox (embarqué), le fond d'Igor (style.js), les pastilles des lieux
// (familles.js), vos repères, votre position, le trajet. Deux pages s'en servent : « Explorer » (explorer.js) et la carte de
// la page « Téléphone » (lieu.js). Ce fichier ne connaît ni le pont ni l'interface. À la souris : glisser déplace, la
// molette zoome, le bouton droit tourne et incline (les gestes du moteur).
(function () {
  "use strict";
  var FRANCE = [2.4, 46.6], ZOOMS = [15.6, 12, 5.2, 1.7], TRAJET = "igor-trajet", AMBRE = "255, 190, 110", BLEU = "37, 169, 220";

  // Une pastille du téléphone : un fond sombre, le pictogramme de la couleur, le nom, une tige jusqu'au point.
  function pastille(x, rvb, picto, toucher) {
    var n = document.createElement("button"), corps = document.createElement("span");
    n.type = "button"; n.className = "pastille"; n.title = x.nom; n.style.setProperty("--k", rvb);
    if (picto) corps.appendChild(window.IgorPictos.icone(picto));
    var nom = document.createElement("b"); nom.textContent = window.IgorFamilles.court(x.nom); corps.appendChild(nom);
    n.appendChild(corps); n.appendChild(document.createElement("i")).className = "tige";
    n.addEventListener("click", function (ev) { ev.stopPropagation(); toucher(x); });
    return n;
  }

  // o : { token, pret(), bouge(vue), tourne(cap), refuse(), perdue(), toucher(lieu), centre [lon, lat], zoom, incline }
  function creer(boite, o) {
    var S = window.IgorStyle, F = window.IgorFamilles, gl = window.mapboxgl, ici = null, trajet = [], satellite = false, relief = true, pret = false, solPose = "";
    var reperes = [], mesReperes = {}, poses = {}, geo = [], famille = null, choisi = null, minuterie = 0;
    var depart = o.zoom || ZOOMS[2];
    gl.accessToken = o.token;
    var carte = new gl.Map({ container: boite, style: S.fond(depart), center: o.centre || FRANCE, zoom: depart, pitch: o.incline || 0, maxPitch: 75, attributionControl: false, language: "fr", dragRotate: true, collectResourceTiming: false });
    // L'élan du pavé tactile (elan.py) est pour les listes : il ne fait pas zoomer la carte.
    boite.addEventListener("wheel", function (e) { if (e.metaKey) { e.stopPropagation(); e.preventDefault(); } }, { capture: true, passive: false });

    function poserSol() {
      if (!pret || satellite) return;
      var c = S.sol(carte.getZoom());
      if (c === solPose) return;
      solPose = c;
      try { carte.setConfigProperty("basemap", "colorLand", c); } catch (e) { /* le fond se charge encore */ }
    }
    function poserLieux() {
      if (!carte.getSource(S.SOURCE)) carte.addSource(S.SOURCE, { type: "vector", url: S.TUILES });
      S.VEILLES.concat(satellite ? [] : [S.RUES]).forEach(function (c) { if (!carte.getLayer(c.id)) carte.addLayer(c); });
    }
    function poserTrajet() {
      if (!pret) return;          // le style se charge : « style.load » reviendra ici
      var donnees = { type: "FeatureCollection", features: trajet.map(function (t) { return { type: "Feature", properties: { couleur: t.couleur, pied: t.pied ? 1 : 0 }, geometry: { type: "LineString", coordinates: t.trace } }; }) };
      var s = carte.getSource(TRAJET);
      if (s) { s.setData(donnees); return; }
      if (!trajet.length) return;
      carte.addSource(TRAJET, { type: "geojson", data: donnees });
      var rond = { "line-cap": "round", "line-join": "round" };
      carte.addLayer({ id: TRAJET + "-bord", type: "line", source: TRAJET, slot: "middle", layout: rond, paint: { "line-color": "#14222b", "line-color-use-theme": "none", "line-width": 11, "line-opacity": .75, "line-emissive-strength": 1 } });
      carte.addLayer({ id: TRAJET, type: "line", source: TRAJET, slot: "middle", layout: rond, paint: { "line-color": ["get", "couleur"], "line-color-use-theme": "none", "line-width": 6.5, "line-emissive-strength": 1 } });
    }

    // ----- les pastilles -----
    function lire(couche) {
      try {
        return carte.querySourceFeatures(S.SOURCE, { sourceLayer: couche }).filter(function (f) { return f.geometry && f.geometry.type === "Point"; })
          .map(function (f) { return { p: f.properties || {}, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }; });
      } catch (e) { return []; }
    }
    // Où un point tombe à l'écran ; null s'il est dehors, ou derrière la Terre.
    function ecran(l) {
      var c = carte.getCenter(), r = Math.PI / 180;
      if (Math.sin(c.lat * r) * Math.sin(l.lat * r) + Math.cos(c.lat * r) * Math.cos(l.lat * r) * Math.cos((c.lng - l.lon) * r) < .25) return null;
      var p = carte.project([l.lon, l.lat]);
      return p.x > -20 && p.y > 0 && p.x < boite.clientWidth + 20 && p.y < boite.clientHeight + 40 ? { x: p.x, y: p.y } : null;
    }
    function marqueur(noeud, l) { return new gl.Marker({ element: noeud, anchor: "bottom" }).setLngLat([l.lon, l.lat]).addTo(carte); }
    function toucher(l) { if (o.toucher) o.toucher(l); }
    function disposer() {
      if (!pret) return;
      var zoom = carte.getZoom(), c = carte.getCenter(), pris = [], voulus = [];
      boite.classList.toggle("loin", zoom < 11);
      // Vos repères d'abord : ils se voient à toute échelle. La voiture garée devant la maison monte au-dessus d'elle ;
      // un lieu gardé qui tomberait sur un autre repère attend qu'on s'approche.
      reperes.forEach(function (r) {
        var m = mesReperes[r.cle], e = ecran(r), la = true, large = zoom < 11 ? 34 : 130;
        if (e) {
          var sur = pris.some(function (q) { return Math.abs(q.x - e.x) < large && Math.abs(q.y - e.y) < 36; });
          m.getElement().classList.toggle("haute", sur && r.cle === "voiture");
          la = !sur || r.cle === "voiture" || r.cle === "maison";
          if (la) pris.push(sur ? { x: e.x, y: e.y - 38 } : e);
        }
        m.getElement().hidden = !la;
      });
      var base = { ecran: ecran, centre: { lat: c.lat, lon: c.wrap().lng }, zoom: zoom, pris: pris, famille: famille };
      if (choisi && !choisi.repere) { var e2 = ecran(choisi); if (e2) pris.push({ x: e2.x, y: e2.y, nom: choisi.nom }); voulus.push(choisi); }
      voulus = voulus.concat(zoom >= F.ZOOM_LIEUX ? F.choisir(F.reunis(F.lieux(lire("poi_label")), geo), base) : famille && geo.length ? F.choisir(geo, base) : F.deHaut(F.noms(lire("place_label")), base));
      var garde = {};
      voulus.forEach(function (l) {
        garde[l.cle] = true;
        var f = l.famille && F.trouver(l.famille), deja = poses[l.cle];
        if (deja) { deja.lieu = Object.assign(deja.lieu, l); }
        else {
          var ici_ = { lieu: l };
          ici_.marque = marqueur(pastille(l, f ? f.rvb : BLEU, f ? f.cle : "", function () { if (f || ici_.lieu.trouve) toucher(ici_.lieu); else aller(l.lat, l.lon, Math.min(15.6, zoom + (zoom > 10 ? 3.4 : 5)), true); }), l);
          deja = poses[l.cle] = ici_;
        }
        deja.marque.getElement().classList.toggle("choisie", !!choisi && choisi.cle === l.cle);
      });
      Object.keys(poses).forEach(function (k) { if (!garde[k]) { poses[k].marque.remove(); delete poses[k]; } });
      reperes.forEach(function (r) { mesReperes[r.cle].getElement().classList.toggle("choisie", !!choisi && choisi.cle === r.cle); });
    }
    function bientot() { clearTimeout(minuterie); minuterie = setTimeout(disposer, 160); }

    carte.on("style.load", function () { pret = true; solPose = ""; poserSol(); poserLieux(); poserTrajet(); bientot(); o.pret(); });
    carte.on("zoom", poserSol);
    carte.on("moveend", function () { bientot(); if (o.bouge) o.bouge(vue()); });
    carte.on("sourcedata", function (e) { if (e.sourceId === S.SOURCE && e.tile) bientot(); });
    carte.on("rotate", function () { if (o.tourne) o.tourne(carte.getBearing()); });
    carte.on("error", function (e) { var s = e && e.error && e.error.status; if (!pret && (s === 401 || s === 403)) o.refuse(); });
    carte.on("webglcontextlost", function () { o.perdue(); });

    function vue() {
      var c = carte.getCenter(), z = carte.getZoom(), b = carte.getBounds(), k = Math.cos(c.lat * Math.PI / 180);
      var rang = z > 13.8 ? 0 : z > 8.5 ? 1 : z > 3.4 ? 2 : 3;
      var rayon = b ? Math.min((b.getNorth() - b.getSouth()) * 111320 / 2, (b.getEast() - b.getWest()) * 111320 * k / 2) : 8000;
      return { lat: c.lat, lon: c.wrap().lng, zoom: z, rang: rang, rayon: Math.round(Math.max(400, Math.min(8000, rayon))) };
    }
    function aller(lat, lon, zoom, vite) { carte.flyTo({ center: [lon, lat], zoom: zoom, pitch: relief && zoom > 13 ? 55 : 0, duration: vite ? 900 : 2200, essential: true }); }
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
      satellite: function () { satellite = !satellite; pret = false; carte.setStyle(satellite ? S.SATELLITE : S.fond(carte.getZoom()), satellite ? { config: { basemap: S.REGLAGES_SATELLITE } } : {}); return satellite; },
      // Vos repères : [{ cle, nom, picto, lat, lon, … }] ; un repère touché est rendu tel quel, avec `repere`.
      reperes: function (l) {
        reperes.forEach(function (r) { mesReperes[r.cle].remove(); });
        mesReperes = {}; reperes = l;
        l.forEach(function (r) { var n = pastille(r, AMBRE, r.picto, toucher); n.classList.add("repere"); mesReperes[r.cle] = marqueur(n, r); });
        disposer();
      },
      // Les lieux d'Igor (igor-geo) d'une famille, en plus de ceux de la carte ; sans famille, toutes.
      famille: function (cle, l) { famille = cle; geo = l; disposer(); },
      choisir: function (l) { choisi = l; disposer(); },
      ici: function (p) {
        if (!p) { if (ici) ici.remove(); ici = null; return; }
        if (ici) { ici.setLngLat([p.lon, p.lat]); return; }
        var n = document.createElement("div"); n.className = "ici"; ici = new gl.Marker({ element: n }).setLngLat([p.lon, p.lat]).addTo(carte);
      },
      trajet: function (l) { trajet = l; poserTrajet(); if (l.length) cadrer([].concat.apply([], l.map(function (t) { return t.trace; }))); },
      fermer: function () { clearTimeout(minuterie); carte.remove(); }
    };
  }
  // Ce que le service sait de vous -> les repères de la carte.
  function reperesDe(r) {
    var l = [];
    if (!r) return l;
    if (r.maison) l.push({ cle: "maison", nom: "Maison", picto: "maison", lat: r.maison.lat, lon: r.maison.lon, repere: true });
    if (r.voiture) l.push({ cle: "voiture", nom: "Votre voiture", picto: "auto", lat: r.voiture.lat, lon: r.voiture.lon, depuis: r.voiture.depuis, repere: true });
    if (r.travail) l.push({ cle: "travail", nom: "Travail", picto: "travail", lat: r.travail.lat, lon: r.travail.lon, repere: true });
    (r.lieux || []).forEach(function (x, i) { l.push({ cle: "garde:" + i, nom: x.nom, picto: "garde", lat: x.lat, lon: x.lon, adresse: x.adresse, repere: true }); });
    return l;
  }
  window.IgorCarte = { creer: creer, reperesDe: reperesDe };
})();
