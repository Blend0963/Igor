/*
 * La carte Sport du site (croquis 95, planche 3 ; conception « finir la montre », §1) : le tracé coloré selon
 * la mesure, sur Mapbox seul (fonds Mapbox Standard et Satellite seulement, relief 3D avec son exagération), le jeton
 * public donné par /site/geo/mapbox. Sans jeton ou sans réseau : un fond uni et le tracé dessiné ici.
 * En plus : les bornes kilométriques, la portion choisie mise en avant, les photos de la sortie à leur
 * place, « Tous mes passages » (carte de chaleur) et le lien avec le profil dans les deux sens (passer sur
 * le tracé appelle `opts.survol(i)`, le profil appelle `curseur(i)`).
 * Les calculs sont dans sport-calculs.js ; tout le texte passe par textContent, aucun HTML n'est fabriqué.
 * Exposé en `window.SportCarte`.
 */
(function () {
  "use strict";
  var C = window.Coeur, K = window.SportCalculs, el = C.el, bouton = C.bouton;
  var SVG = "http://www.w3.org/2000/svg";
  var MAPBOX_JS = "https://api.mapbox.com/mapbox-gl-js/v3.36.0/mapbox-gl.js", MAPBOX_CSS = "https://api.mapbox.com/mapbox-gl-js/v3.36.0/mapbox-gl.css";
  // Retour du 11 décembre au soir : seulement le fond Mapbox et le satellite (un « outdoors » retenu redevient standard).
  var FONDS = [["standard", "Mapbox"], ["satellite", "Satellite"]];
  var STYLES = { satellite: "mapbox://styles/mapbox/satellite-streets-v12" };
  var EXAGERATIONS = [1, 1.5, 2, 3];
  var DEM = "mapbox://mapbox.mapbox-terrain-dem-v1";
  var CHALEUR = ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(90,169,214,0)", 0.15, "rgba(90,169,214,0.55)", 0.4, "#7fb58f", 0.65, "#e2c84a", 0.85, "#e2a94a", 1, "#e0372f"];

  function lire(k, def) { try { var v = window.localStorage.getItem(k); return v == null ? def : v; } catch (e) { return def; } }
  function ecrire(k, v) { try { window.localStorage.setItem(k, String(v)); } catch (e) { /* le réglage vaut pour la page */ } }
  function virgule(x) { return String(x).replace(".", ","); }

  var mapbox = null;
  /** Le jeton public de Mapbox (igor-geo, par le site) et mapbox-gl chargé ; null sans jeton ou sans réseau. */
  function jetonMapbox() {
    if (mapbox) return mapbox;
    mapbox = fetch("/site/geo/mapbox", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
      if (!m || !m.ok || typeof m.token !== "string" || !m.token) return null;
      return new Promise(function (ok) {
        if (window.mapboxgl) return ok(m);
        var l = document.createElement("link"); l.rel = "stylesheet"; l.href = MAPBOX_CSS; document.head.appendChild(l);
        var sc = document.createElement("script"); sc.src = MAPBOX_JS; sc.onload = function () { ok(window.mapboxgl ? m : null); }; sc.onerror = function () { ok(null); };
        document.head.appendChild(sc);
      });
    }).catch(function () { return null; });
    return mapbox;
  }

  /** Une pastille de photo (un bouton avec la vignette), pour Mapbox comme pour le tracé dessiné. */
  function pastillePhoto(ph, opts) {
    var b = document.createElement("button"); b.type = "button"; b.className = "photo-pin";
    b.setAttribute("aria-label", "Photo de la sortie" + (ph.place.parHeure ? ", placée à l'heure de la prise" : ""));
    var img = el("img", "", b); img.alt = ""; img.loading = "lazy"; img.src = opts.urlPhoto(ph.photo);
    b.addEventListener("click", function (e) { e.stopPropagation(); opts.ouvrirPhoto(ph.photo); });
    return b;
  }

  /**
   * La carte de la séance `s` (préparée par SportCalculs.preparer) dans `parent`.
   * opts : { classeur, survol(i | null), bulle(i) → texte, photos: [{photo, place}], urlPhoto(photo),
   *          ouvrirPhoto(photo), chargerPassages() → Promise<traces> }
   * Rend { curseur(i), couleur(classeur), portion(de, a | null) }.
   */
  function carte(parent, s, opts) {
    var box = el("div", "carte", parent);
    var fond = el("div", "fond", box);
    var vide = { curseur: function () {}, couleur: function () {}, portion: function () {} };
    if (!s._gps) { el("div", "sans", box, "Séance sans positions : pas de tracé, le profil et les courbes restent."); return vide; }
    var f = s.flux, idx = s._idx.filter(function (i) { return f.lat[i] != null && f.lon[i] != null; });
    if (idx.length < 2) { el("div", "sans", box, "Trop peu de positions pour dessiner le tracé."); return vide; }
    var reglages = {
      fond: lire("igor.sport.fond", "standard"), relief: lire("igor.sport.relief", "1") === "1",
      ex: Number(lire("igor.sport.exageration", "1.5")), bornes: lire("igor.sport.bornes", "1") === "1",
      passages: null, portion: null, cl: opts.classeur,
    };
    if (EXAGERATIONS.indexOf(reglages.ex) < 0) reglages.ex = 1.5;
    if (!STYLES[reglages.fond] && reglages.fond !== "standard") reglages.fond = "standard";
    var bulle = el("div", "bulle num", box); bulle.hidden = true; bulle.setAttribute("aria-live", "polite");
    var barre = el("div", "rcarte", box);
    var outils = el("div", "outils", barre);
    var etatFond = el("span", "chip sans-fond", box, "Sans fond de carte : le tracé reste lisible."); etatFond.hidden = true;
    var vue = traceSvg(box, s, idx, reglages, opts);
    var api = {
      curseur: function (i) {
        vue.curseur(i);
        if (i == null || f.lat[i] == null) { bulle.hidden = true; return; }
        bulle.hidden = false; bulle.textContent = opts.bulle(i);
      },
      couleur: function (cl) { reglages.cl = cl; vue.couleur(cl); },
      portion: function (de, a) { reglages.portion = de == null ? null : [de, a]; vue.portion(reglages.portion); },
    };

    function bascule(texte, icone, on, action) {
      var b = bouton(texte, on ? "on" : "", outils, icone, function () { var v = !b.classList.contains("on"); b.classList.toggle("on", v); b.setAttribute("aria-pressed", String(v)); action(v); });
      b.setAttribute("aria-pressed", String(!!on));
      return b;
    }
    bascule("Bornes", "map-marker-path", reglages.bornes, function (v) { reglages.bornes = v; ecrire("igor.sport.bornes", v ? "1" : "0"); vue.bornes(v); });
    var bp = bascule("Tous mes passages", "fire", false, function (v) {
      if (!v) { reglages.passages = null; vue.passages(null); return; }
      bp.disabled = true;
      opts.chargerPassages().then(function (traces) {
        bp.disabled = false;
        reglages.passages = traces; vue.passages(traces);
        bp.title = traces.length + (traces.length > 1 ? " sorties de ce type" : " sortie de ce type");
      }, function (e) { bp.disabled = false; bp.classList.remove("on"); bp.setAttribute("aria-pressed", "false"); C.toast(e.message); });
    });

    jetonMapbox().then(function (m) {
      if (!box.isConnected) return;
      if (!m) { etatFond.hidden = false; return; }
      try {
        // Le tracé dessiné reste jusqu'à ce que la carte soit prête ; elle reprend alors les réglages du moment.
        var mb = carteMapbox(fond, m, s, idx, reglages, opts, function () {
          if (vue.svg && vue.svg.parentNode) vue.svg.parentNode.removeChild(vue.svg);
          vue = mb;
          mb.bornes(reglages.bornes); mb.couleur(reglages.cl); mb.passages(); mb.portion(reglages.portion, true);
          reglagesMapbox(barre, mb, reglages);
        });
      } catch (e) { etatFond.hidden = false; /* le tracé dessiné reste */ }
    });
    return api;
  }

  /** Les réglages de Mapbox : le fond, le relief 3D et son exagération (retenus dans le navigateur). */
  function reglagesMapbox(barre, mb, reglages) {
    var seg = el("div", "seg", barre); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Fond de carte");
    var boutons = FONDS.map(function (x) {
      var b = bouton(x[1], reglages.fond === x[0] ? "on" : "", seg, null, function () {
        reglages.fond = x[0]; ecrire("igor.sport.fond", x[0]); mb.fond(x[0]);
        boutons.forEach(function (o, k) { o.classList.toggle("on", FONDS[k][0] === x[0]); o.setAttribute("aria-pressed", String(FONDS[k][0] === x[0])); });
      });
      b.setAttribute("aria-pressed", String(reglages.fond === x[0]));
      return b;
    });
    // 0.90.3 : un seul bouton, qui fait défiler sans relief → ×1 → ×1,5 → ×2 → ×3 → sans relief (le libellé dit où l'on en est).
    var rel = el("div", "seg", barre);
    var r = bouton("Relief 3D", "", rel, "terrain", function () {
      var k = reglages.relief ? EXAGERATIONS.indexOf(reglages.ex) + 1 : 0;
      k = (k + 1) % (EXAGERATIONS.length + 1);
      reglages.relief = k > 0;
      if (k > 0) { reglages.ex = EXAGERATIONS[k - 1]; ecrire("igor.sport.exageration", reglages.ex); }
      ecrire("igor.sport.relief", reglages.relief ? "1" : "0");
      dire(); mb.relief();
    });
    function dire() {
      var txt = r.querySelector(".lbl");
      var libelle = reglages.relief ? "Relief 3D ×" + virgule(reglages.ex) : "Relief 3D";
      if (txt) txt.textContent = libelle;
      r.classList.toggle("on", reglages.relief); r.setAttribute("aria-pressed", String(reglages.relief));
      r.setAttribute("aria-label", reglages.relief ? "Relief 3D, exagération ×" + virgule(reglages.ex) + " : toucher pour changer" : "Relief 3D : toucher pour l'activer");
    }
    dire();
  }

  /* ---- le tracé dessiné ici : sans Mapbox, et en attendant la carte ---- */
  function traceSvg(box, s, idx, reglages, opts) {
    var f = s.flux, W = 1000, H = 1000, P = 70;
    var la = idx.map(function (i) { return f.lat[i]; }), lo = idx.map(function (i) { return f.lon[i]; });
    var a0 = Math.min.apply(null, la), a1 = Math.max.apply(null, la), o0 = Math.min.apply(null, lo), o1 = Math.max.apply(null, lo);
    var k = Math.cos((a0 + a1) / 2 * Math.PI / 180), w = Math.max(1e-6, (o1 - o0) * k), h = Math.max(1e-6, a1 - a0), e = Math.min((W - 2 * P) / w, (H - 2 * P) / h);
    var X = function (o) { return W / 2 + ((o - (o0 + o1) / 2) * k) * e; }, Y = function (a) { return H / 2 - (a - (a0 + a1) / 2) * e; };
    function n(tag, attrs, parent) { var x = document.createElementNS(SVG, tag); for (var a in attrs) x.setAttribute(a, attrs[a]); if (parent) parent.appendChild(x); return x; }
    var sv = n("svg", { viewBox: "0 0 " + W + " " + H, class: "trace", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Tracé de la séance" });
    box.insertBefore(sv, box.firstChild.nextSibling);
    var gPassages = n("g", { class: "passages" }, sv), gPortion = n("g", {}, sv), gTrace = n("g", {}, sv), gBornes = n("g", {}, sv), gPhotos = n("g", {}, sv);
    function chemin(points) { return points.map(function (p, i) { return (i ? "L" : "M") + X(p[1]).toFixed(1) + "," + Y(p[0]).toFixed(1); }).join(""); }
    function couleur(cl) {
      while (gTrace.firstChild) gTrace.removeChild(gTrace.firstChild);
      var cur = null, d = "";
      function fin() { if (d) n("path", { d: d, fill: "none", stroke: K.couleur(cur), "stroke-width": 7, "stroke-linecap": "round", "stroke-linejoin": "round" }, gTrace); }
      idx.forEach(function (i, m) {
        var c = cl(i), pt = X(f.lon[i]).toFixed(1) + "," + Y(f.lat[i]).toFixed(1);
        if (c !== cur) { if (d) d += "L" + pt; fin(); cur = c; d = "M" + pt; } else d += "L" + pt;
        if (m === idx.length - 1) fin();
      });
      [[idx[0], "#ece7de"], [idx[idx.length - 1], "#e0372f"]].forEach(function (x) { n("circle", { cx: X(f.lon[x[0]]), cy: Y(f.lat[x[0]]), r: 11, fill: x[1], stroke: "#131211", "stroke-width": 4 }, gTrace); });
    }
    function bornes(on) {
      while (gBornes.firstChild) gBornes.removeChild(gBornes.firstChild);
      if (!on) return;
      K.bornes(s).forEach(function (b) {
        var g = n("g", { class: "borne" }, gBornes), x = X(f.lon[b.i]), y = Y(f.lat[b.i]);
        n("circle", { cx: x, cy: y, r: 15, fill: "#ece7de", stroke: "#131211", "stroke-width": 3 }, g);
        var t = n("text", { x: x, y: y + 5, "text-anchor": "middle" }, g); t.textContent = String(b.km);
      });
    }
    function portion(p) {
      while (gPortion.firstChild) gPortion.removeChild(gPortion.firstChild);
      if (!p) return;
      var pts = idx.filter(function (i) { return i >= p[0] && i <= p[1]; }).map(function (i) { return [f.lat[i], f.lon[i]]; });
      if (pts.length > 1) n("path", { d: chemin(pts), fill: "none", stroke: "#ece7de", "stroke-opacity": 0.75, "stroke-width": 20, "stroke-linecap": "round", "stroke-linejoin": "round" }, gPortion);
    }
    function passages(traces) {
      while (gPassages.firstChild) gPassages.removeChild(gPassages.firstChild);
      (traces || []).forEach(function (t) { if (t.length > 1) n("path", { d: chemin(t), fill: "none", stroke: "#e2a94a", "stroke-opacity": 0.16, "stroke-width": 6, "stroke-linecap": "round", "stroke-linejoin": "round" }, gPassages); });
    }
    function photos(liste) {
      liste.forEach(function (ph) {
        var x = X(ph.place.lon), y = Y(ph.place.lat);
        var g = n("g", { class: "photo", tabindex: "0", role: "button", "aria-label": "Photo de la sortie" }, gPhotos);
        n("circle", { cx: x, cy: y, r: 26, fill: "#131211", stroke: "#ece7de", "stroke-width": 3 }, g);
        var cp = "cp-" + ph.photo.id;
        var clip = n("clipPath", { id: cp }, g); n("circle", { cx: x, cy: y, r: 23 }, clip);
        var im = n("image", { x: x - 23, y: y - 23, width: 46, height: 46, preserveAspectRatio: "xMidYMid slice", "clip-path": "url(#" + cp + ")" }, g);
        im.setAttribute("href", opts.urlPhoto(ph.photo));
        function ouvrir() { opts.ouvrirPhoto(ph.photo); }
        g.addEventListener("click", ouvrir);
        g.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ouvrir(); } });
      });
    }
    couleur(reglages.cl); bornes(reglages.bornes); photos(opts.photos);
    var point = n("circle", { r: 14, fill: "#ece7de", stroke: "#131211", "stroke-width": 5 }, sv); point.style.display = "none";
    // Passer sur le tracé : le point le plus proche (40 unités au plus) va au profil et aux courbes.
    function survol(ev) {
      var r = sv.getBoundingClientRect(), echelle = Math.min(r.width / W, r.height / H) || 1;
      var x = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left - (r.width - W * echelle) / 2) / echelle;
      var y = ((ev.touches ? ev.touches[0].clientY : ev.clientY) - r.top - (r.height - H * echelle) / 2) / echelle;
      var best = -1, bd = 1600;
      idx.forEach(function (i) { var dx = X(f.lon[i]) - x, dy = Y(f.lat[i]) - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } });
      if (best >= 0) opts.survol(best);
    }
    sv.addEventListener("mousemove", survol);
    sv.addEventListener("click", survol);
    return {
      svg: sv,
      curseur: function (i) { if (i == null || f.lat[i] == null) { point.style.display = "none"; return; } point.style.display = ""; point.setAttribute("cx", X(f.lon[i])); point.setAttribute("cy", Y(f.lat[i])); },
      couleur: couleur, bornes: bornes, portion: portion, passages: passages,
    };
  }

  /* ---- Mapbox : le relief, les fonds, les couches de la séance (remises à chaque changement de fond) ---- */
  function carteMapbox(fond, m, s, idx, reglages, opts, pret) {
    var gl = window.mapboxgl, f = s.flux;
    gl.accessToken = m.token;
    var coords = idx.map(function (i) { return [f.lon[i], f.lat[i]]; });
    var b = new gl.LngLatBounds(coords[0], coords[0]); coords.forEach(function (x) { b.extend(x); });
    function style(k) { return STYLES[k] || m.style || "mapbox://styles/mapbox/standard"; }
    var map = new gl.Map({
      container: fond, style: style(reglages.fond), bounds: b, fitBoundsOptions: { padding: 70 }, pitch: reglages.relief ? 55 : 0, maxPitch: 75,
      attributionControl: false, logoPosition: "top-left", performanceMetricsCollection: false,
      config: { basemap: { lightPreset: "night", showPointOfInterestLabels: false } },
    });
    s._carte = map;
    function geo(points) { return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: points } }; }
    function pointsChaleur() {
      var feats = [];
      (reglages.passages || []).forEach(function (t) { t.forEach(function (p) { feats.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p[1], p[0]] } }); }); });
      return { type: "FeatureCollection", features: feats };
    }
    function morceau() {
      var p = reglages.portion;
      return geo(p ? idx.filter(function (i) { return i >= p[0] && i <= p[1]; }).map(function (i) { return [f.lon[i], f.lat[i]]; }) : []);
    }
    function relief() {
      if (!map.getSource("igor-dem")) map.addSource("igor-dem", { type: "raster-dem", url: DEM, tileSize: 512, maxzoom: 14 });
      map.setTerrain(reglages.relief ? { source: "igor-dem", exaggeration: reglages.ex } : null);
    }
    function couches() {
      try { if (reglages.fond === "standard") map.setConfigProperty("basemap", "lightPreset", "night"); } catch (e) { /* un style sans ce réglage */ }
      relief();
      if (map.getSource("igor-seance")) return;
      map.addSource("igor-passages", { type: "geojson", data: pointsChaleur() });
      map.addLayer({ id: "igor-passages", type: "heatmap", source: "igor-passages", layout: { visibility: reglages.passages ? "visible" : "none" },
        paint: { "heatmap-color": CHALEUR, "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 10, 4, 15, 14], "heatmap-intensity": 0.6, "heatmap-opacity": 0.85 } });
      map.addSource("igor-portion", { type: "geojson", data: morceau() });
      map.addLayer({ id: "igor-portion", type: "line", source: "igor-portion", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ece7de", "line-opacity": 0.55, "line-width": 14, "line-emissive-strength": 1 } });
      map.addSource("igor-seance", { type: "geojson", lineMetrics: true, data: geo(coords) });
      // Mapbox Standard éclaire chaque couche : sans « emissive », le tracé y devient presque noir (vif en satellite).
      // Un liseré clair discret sous le tracé le détache des fonds sombres.
      map.addLayer({ id: "igor-seance-lisere", type: "line", source: "igor-seance", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ece7de", "line-opacity": 0.4, "line-width": 11, "line-emissive-strength": 1 } });
      map.addLayer({ id: "igor-seance-bord", type: "line", source: "igor-seance", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#131211", "line-opacity": 0.75, "line-width": 8, "line-emissive-strength": 1 } });
      map.addLayer({ id: "igor-seance", type: "line", source: "igor-seance", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-width": 5, "line-gradient": degrade(reglages.cl), "line-emissive-strength": 1 } });
    }
    function degrade(cl) { return ["interpolate", ["linear"], ["line-progress"]].concat(K.arrets(s, idx, cl)); }
    var premier = true;
    map.on("style.load", function () {
      try { couches(); } catch (e) { /* un fond qui refuse une couche : le tracé dessiné reste au premier chargement */ return; }
      if (premier) { premier = false; pret(); }
    });

    // Les repères (des éléments du DOM, gardés d'un fond à l'autre).
    var pt = el("div", "repere"); pt.style.display = "none";
    var marque = new gl.Marker({ element: pt }).setLngLat(coords[0]).addTo(map);
    var bornes = K.bornes(s).map(function (x) {
      var d = el("div", "borne-km num", null, String(x.km)); d.setAttribute("aria-label", "kilomètre " + x.km);
      return new gl.Marker({ element: d }).setLngLat([f.lon[x.i], f.lat[x.i]]);
    });
    function montrerBornes(on) { bornes.forEach(function (mk) { if (on) mk.addTo(map); else mk.remove(); }); }
    montrerBornes(reglages.bornes);
    opts.photos.forEach(function (ph) { new gl.Marker({ element: pastillePhoto(ph, opts) }).setLngLat([ph.place.lon, ph.place.lat]).addTo(map); });

    // Passer sur le tracé : le point le plus proche à l'écran (24 px au plus).
    var proches = idx.filter(function (i, k) { return k % Math.max(1, Math.ceil(idx.length / 700)) === 0; });
    function survol(e) {
      var best = -1, bd = 24 * 24;
      proches.forEach(function (i) { var p = map.project([f.lon[i], f.lat[i]]), dx = p.x - e.point.x, dy = p.y - e.point.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } });
      if (best >= 0) opts.survol(best);
    }
    map.on("mousemove", survol);
    map.on("click", survol);

    return {
      curseur: function (i) { if (i == null || f.lat[i] == null) { pt.style.display = "none"; return; } pt.style.display = ""; marque.setLngLat([f.lon[i], f.lat[i]]); },
      couleur: function (cl) { if (map.getLayer("igor-seance")) map.setPaintProperty("igor-seance", "line-gradient", degrade(cl)); },
      bornes: montrerBornes,
      portion: function (p, sansCadrer) {
        var src = map.getSource("igor-portion"); if (src) src.setData(morceau());
        if (p && !sansCadrer) { var bb = new gl.LngLatBounds(); idx.forEach(function (i) { if (i >= p[0] && i <= p[1]) bb.extend([f.lon[i], f.lat[i]]); }); if (!bb.isEmpty()) map.fitBounds(bb, { padding: 90, pitch: map.getPitch(), duration: 700 }); }
      },
      passages: function () {
        var src = map.getSource("igor-passages"); if (src) src.setData(pointsChaleur());
        if (map.getLayer("igor-passages")) map.setLayoutProperty("igor-passages", "visibility", reglages.passages ? "visible" : "none");
      },
      fond: function (k) { map.setStyle(style(k), { diff: false, config: { basemap: { lightPreset: "night", showPointOfInterestLabels: false } } }); },
      relief: function () { relief(); map.easeTo({ pitch: reglages.relief ? 55 : 0, duration: 600 }); },
    };
  }

  window.SportCarte = { carte: carte, jetonMapbox: jetonMapbox, reglagesMapbox: reglagesMapbox };
})();
