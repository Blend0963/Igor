/*
 * La page « Sport » du site (croquis 84, panneau 9 : la séance en grand écran) : les séances de la montre
 * à gauche (la semaine, la liste, les records), la séance choisie à droite : le tracé sur la carte d'Igor
 * (Mapbox quand igor-geo donne son jeton public, sinon un tracé dessiné ici), coloré selon l'effort,
 * l'allure, la pente, l'altitude ou la cadence ; les chiffres, les courbes avec un curseur commun qui
 * fait bouger le point sur la carte, le temps par zone, les tours, les portions refaites ; l'export FIT
 * et GPX ; l'effacement. Chaque séance porte son type (nom français et pictogramme dessiné pour Igor,
 * catalogue /site/activites.json par activites.js) ; à part et plus discrètes, les activités que la montre
 * a détectées seule (rien n'a été lancé), sous « Détecté par la montre ».
 * La montre complète (0.79.0) : D-, température du capteur, Training Effect, VO2max et récupération de la
 * séance, puissance (moyenne, max et courbe), longueurs, étapes d'un multisport et recharge solaire.
 * Routes : /site/api/montre/* (site/app-montre.ts), /site/geo/mapbox (la carte).
 * Tout le texte passe par textContent ; aucun HTML n'est fabriqué à partir d'une réponse.
 */
(function () {
  "use strict";
  var C = window.Coeur, A = window.Activites, el = C.el, ico = C.ico, bouton = C.bouton;
  var SVG = "http://www.w3.org/2000/svg";
  var ONGLETS = [["sante", "Santé", "/site/sante"], ["sport", "Sport", "/site/sport"]];
  var SPORTS = { course: ["Course", "run"], trail: ["Trail", "run"], marche: ["Marche", "walk"], randonnee: ["Randonnée", "hiking"], velo: ["Vélo", "bike"], vtt: ["VTT", "bike"], natation: ["Natation", "swim"], salle: ["Salle", "dumbbell"], autre: ["Activité", "pulse"] };
  // Les catégories d'une séance (site/montre-etiquettes.ts) : une liste courte et fixe.
  var CATEGORIES = [["course", "Course"], ["velo", "Vélo"], ["randonnee", "Randonnée"], ["marche", "Marche"], ["natation", "Natation"], ["musculation", "Musculation"], ["autre", "Autre"]];
  var Z = ["#5aa9d6", "#7fb58f", "#e2c84a", "#e2a94a", "#e0372f"];
  var COLORATIONS = [["effort", "Effort"], ["allure", "Allure"], ["pente", "Pente"], ["altitude", "Altitude"], ["cadence", "Cadence"]];
  var METEO = { sunny: "ensoleillé", "clear-night": "nuit claire", partlycloudy: "éclaircies", cloudy: "nuageux", fog: "brouillard", rainy: "pluie", pouring: "forte pluie", snowy: "neige", "snowy-rainy": "pluie et neige", lightning: "orage", "lightning-rainy": "orage" };
  var MAPBOX_JS = "https://api.mapbox.com/mapbox-gl-js/v3.36.0/mapbox-gl.js", MAPBOX_CSS = "https://api.mapbox.com/mapbox-gl-js/v3.36.0/mapbox-gl.css";

  var c = C.cadre("sport", "Sport", ONGLETS);
  var etat = { seances: [], suite: null, records: [], choisie: null, s: null, coloration: "effort", carte: null, detections: [] };
  /** Les activités détectées par la montre montrées : les 14 derniers jours. */
  var DETECTIONS_JOURS = 14;

  function sportDe(s) { return SPORTS[s] || SPORTS.autre; }
  function nomCategorie(k) { for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i][0] === k) return CATEGORIES[i][1]; return "Autre"; }
  /** Le titre d'une séance : le nom choisi, sinon le nom de son type (« Squash », « Tactique »…). */
  function titreDe(s) { return s.nom || A.type(s).nom; }
  /** Le nom du profil de la montre, quand il dit autre chose que le type (un profil personnalisé). */
  function profilEnPlus(s) { return s.nomProfil && s.nomProfil.toLowerCase() !== A.type(s).nom.toLowerCase() && s.nomProfil !== s.nom ? s.nomProfil : null; }
  /** La catégorie, quand elle apprend quelque chose de plus que le titre (ni « Autre », ni le même mot). */
  function categorieEnPlus(s) { var n = nomCategorie(s.categorie); return (s.categorie === "autre" && !s.nom) || titreDe(s).toLowerCase().indexOf(n.toLowerCase()) === 0 ? null : n; }
  function dateIso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function km(m) { return m == null ? "—" : (m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: m < 10000 ? 2 : 1 }); }
  function hms(s) { if (s == null) return "—"; s = Math.round(s); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); }
  function allure(sKm) { return sKm == null || !isFinite(sKm) ? "—" : Math.floor(sKm / 60) + ":" + String(Math.round(sKm % 60)).padStart(2, "0"); }
  function hm(s) { var m = Math.round(s / 60); return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); }
  function lundi() { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }

  function charger(plus) {
    var q = "/montre/seances?n=50" + (plus && etat.suite ? "&avant=" + etat.suite : "");
    return C.api("GET", q).then(function (r) {
      var lues = (r.seances || []).filter(function (s) { return !A.sante(s); });
      etat.seances = plus ? etat.seances.concat(lues) : lues;
      etat.suite = r.suite; etat.records = r.records || [];
      if (!etat.choisie && etat.seances.length) return ouvrir(etat.seances[0].id);
      dessiner();
    }, function (e) { C.echec(c, e); });
  }
  function ouvrir(id) {
    etat.choisie = id;
    return C.api("GET", "/montre/seance/" + encodeURIComponent(id)).then(function (s) { etat.s = preparer(s); dessiner(); }, function (e) { C.toast(e.message); });
  }

  /* ---- le flux : distances, allure, pente, échantillon pour dessiner ---- */
  function hav(a1, o1, a2, o2) {
    var R = 6371000, r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
    var h = Math.sin(dA / 2) * Math.sin(dA / 2) + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) * Math.sin(dO / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function preparer(s) {
    var f = s.flux, n = f.t.length, d = new Array(n), gps = f.lat.length === n && f.lon.length === n;
    var prec = -1;
    for (var i = 0; i < n; i++) {
      d[i] = i ? d[i - 1] : 0;
      if (gps && f.lat[i] != null && f.lon[i] != null) { if (prec >= 0) d[i] += hav(f.lat[prec], f.lon[prec], f.lat[i], f.lon[i]); prec = i; }
      else if (!gps && i && f.vitesse.length === n && f.vitesse[i] != null) d[i] += f.vitesse[i] * (f.t[i] - f.t[i - 1]);
    }
    var pas = Math.max(1, Math.ceil(n / 1500)), idx = [];
    for (var k = 0; k < n; k += pas) idx.push(k);
    if (n && idx[idx.length - 1] !== n - 1) idx.push(n - 1);
    // L'allure lissée sur ~20 s (secondes par km) et la pente sur ~60 m (en %).
    var allureS = new Array(n), pente = new Array(n), j = 0, m = 0;
    for (i = 0; i < n; i++) {
      while (f.t[i] - f.t[j] > 20) j++;
      var dd = d[i] - d[j], dt = f.t[i] - f.t[j];
      allureS[i] = dd > 5 ? dt / dd * 1000 : (f.vitesse.length === n && f.vitesse[i] > 0.3 ? 1000 / f.vitesse[i] : null);
      while (d[i] - d[m] > 60) m++;
      pente[i] = f.alt.length === n && d[i] - d[m] > 20 && f.alt[i] != null && f.alt[m] != null ? (f.alt[i] - f.alt[m]) / (d[i] - d[m]) * 100 : null;
    }
    s._d = d; s._idx = idx; s._allure = allureS; s._pente = pente; s._gps = gps && s.gps;
    return s;
  }
  function quantiles(vals) {
    var v = vals.filter(function (x) { return x != null && isFinite(x); }).sort(function (a, b) { return a - b; });
    if (!v.length) return null;
    return [v[Math.floor(v.length * 0.05)], v[Math.min(v.length - 1, Math.floor(v.length * 0.95))]];
  }
  /** La couleur (0 à 4) du point i selon la coloration choisie ; -1 sans valeur. */
  function classeur(s, mode) {
    var f = s.flux;
    if (mode === "effort") return function (i) { var b = f.bpm[i]; if (b == null || !(b > 0)) return -1; var p = b / s.zonesMax; return p < 0.6 ? 0 : p < 0.7 ? 1 : p < 0.8 ? 2 : p < 0.9 ? 3 : 4; };
    if (mode === "pente") return function (i) { var g = s._pente[i]; return g == null ? -1 : g < -4 ? 0 : g < 1 ? 1 : g < 4 ? 2 : g < 8 ? 3 : 4; };
    var vals = mode === "allure" ? s._allure.map(function (a) { return a ? -a : null; }) : mode === "altitude" ? f.alt : f.cadence;
    var q = quantiles(vals || []);
    if (!q) return function () { return -1; };
    return function (i) { var v = vals[i]; if (v == null) return -1; var x = (v - q[0]) / Math.max(1e-6, q[1] - q[0]); return Math.max(0, Math.min(4, Math.floor(x * 5))); };
  }
  var LEGENDES = { effort: ["repos", "max"], allure: ["lent", "rapide"], pente: ["descente", "montée"], altitude: ["bas", "haut"], cadence: ["basse", "haute"] };

  /* ---- la carte ---- */
  var mapbox = null;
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
  function carte(parent, s) {
    var box = el("div", "carte", parent);
    var fond = el("div", "fond", box);
    var api = { curseur: function () {} };
    if (!s._gps) { el("div", "sans", box, "Séance sans positions (" + A.type(s).nom.toLowerCase() + ") : pas de tracé, les courbes restent."); return api; }
    var seg = el("div", "seg", box);
    COLORATIONS.forEach(function (x) {
      var b = bouton(x[1], etat.coloration === x[0] ? "on" : "", seg, null, function () { etat.coloration = x[0]; dessiner(); });
      if (etat.coloration === x[0]) b.setAttribute("aria-pressed", "true");
    });
    var ech = el("div", "echelle", box); el("span", "", ech, LEGENDES[etat.coloration][0]); Z.forEach(function (z) { var i = el("i", "", ech); i.style.background = z; }); el("span", "", ech, LEGENDES[etat.coloration][1]);
    var f = s.flux, idx = s._idx.filter(function (i) { return f.lat[i] != null && f.lon[i] != null; }), coul = classeur(s, etat.coloration);
    // D'abord le tracé dessiné ici (toujours là, même sans Mapbox), remplacé par la carte quand elle est prête.
    var dessin = traceSvg(box, s, idx, coul);
    api.curseur = dessin.curseur;
    jetonMapbox().then(function (m) {
      if (!m || !box.isConnected) return;
      try { api.curseur = carteMapbox(fond, m, s, idx, coul, dessin); } catch (e) { /* le tracé dessiné reste */ }
    });
    return { curseur: function (i) { api.curseur(i); } };
  }
  function traceSvg(box, s, idx, coul) {
    var f = s.flux, W = 1000, H = 1000, P = 60;
    var la = idx.map(function (i) { return f.lat[i]; }), lo = idx.map(function (i) { return f.lon[i]; });
    var a0 = Math.min.apply(null, la), a1 = Math.max.apply(null, la), o0 = Math.min.apply(null, lo), o1 = Math.max.apply(null, lo);
    var k = Math.cos((a0 + a1) / 2 * Math.PI / 180), w = Math.max(1e-6, (o1 - o0) * k), h = Math.max(1e-6, a1 - a0), e = Math.min((W - 2 * P) / w, (H - 2 * P) / h);
    var X = function (o) { return W / 2 + ((o - (o0 + o1) / 2) * k) * e; }, Y = function (a) { return H / 2 - (a - (a0 + a1) / 2) * e; };
    var sv = document.createElementNS(SVG, "svg"); sv.setAttribute("viewBox", "0 0 " + W + " " + H); sv.setAttribute("class", "trace"); sv.setAttribute("preserveAspectRatio", "xMidYMid meet");
    sv.setAttribute("role", "img"); sv.setAttribute("aria-label", "Tracé de la séance");
    box.insertBefore(sv, box.firstChild.nextSibling);
    // Des morceaux de même couleur, bord à bord.
    var cur = null, d = "";
    function fin() { if (!d) return; var p = document.createElementNS(SVG, "path"); p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", cur < 0 ? "#6b665e" : Z[cur]); p.setAttribute("stroke-width", "7"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round"); sv.appendChild(p); }
    idx.forEach(function (i, n) {
      var cl = coul(i), pt = X(f.lon[i]).toFixed(1) + "," + Y(f.lat[i]).toFixed(1);
      if (cl !== cur) { if (d) d += "L" + pt; fin(); cur = cl; d = "M" + pt; } else d += "L" + pt;
      if (n === idx.length - 1) fin();
    });
    [[idx[0], "#ece7de"], [idx[idx.length - 1], "#e0372f"]].forEach(function (x) { var ci = document.createElementNS(SVG, "circle"); ci.setAttribute("cx", X(f.lon[x[0]])); ci.setAttribute("cy", Y(f.lat[x[0]])); ci.setAttribute("r", 11); ci.setAttribute("fill", x[1]); ci.setAttribute("stroke", "#131211"); ci.setAttribute("stroke-width", 4); sv.appendChild(ci); });
    var point = document.createElementNS(SVG, "circle"); point.setAttribute("r", 14); point.setAttribute("fill", "#ece7de"); point.setAttribute("stroke", "#131211"); point.setAttribute("stroke-width", 5); point.style.display = "none"; sv.appendChild(point);
    return {
      svg: sv,
      curseur: function (i) { if (i == null || f.lat[i] == null) { point.style.display = "none"; return; } point.style.display = ""; point.setAttribute("cx", X(f.lon[i])); point.setAttribute("cy", Y(f.lat[i])); },
    };
  }
  function carteMapbox(fond, m, s, idx, coul, dessin) {
    var gl = window.mapboxgl, f = s.flux;
    gl.accessToken = m.token;
    var coords = idx.map(function (i) { return [f.lon[i], f.lat[i]]; });
    var b = new gl.LngLatBounds(coords[0], coords[0]); coords.forEach(function (x) { b.extend(x); });
    var map = new gl.Map({ container: fond, style: m.style || "mapbox://styles/mapbox/standard", bounds: b, fitBoundsOptions: { padding: 60 }, attributionControl: false, logoPosition: "top-left", performanceMetricsCollection: false, config: { basemap: { lightPreset: "night", showPointOfInterestLabels: false } } });
    etat.carte = map;
    var total = s._d[idx[idx.length - 1]] - s._d[idx[0]] || 1, stops = [], dernier = -1, pasS = Math.max(1, Math.ceil(idx.length / 240));
    for (var n = 0; n < idx.length; n += pasS) {
      var p = (s._d[idx[n]] - s._d[idx[0]]) / total;
      if (p <= dernier) continue;
      var cl = coul(idx[n]); stops.push(p, cl < 0 ? "#6b665e" : Z[cl]); dernier = p;
    }
    if (stops.length < 4) stops = [0, Z[2], 1, Z[2]];
    map.on("load", function () {
      map.addSource("seance", { type: "geojson", lineMetrics: true, data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } } });
      map.addLayer({ id: "seance-bord", type: "line", source: "seance", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#131211", "line-width": 8 } });
      map.addLayer({ id: "seance", type: "line", source: "seance", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-width": 5, "line-gradient": ["interpolate", ["linear"], ["line-progress"]].concat(stops) } });
      if (dessin.svg.parentNode) dessin.svg.parentNode.removeChild(dessin.svg);
    });
    var pt = document.createElement("div"); pt.style.cssText = "width:14px;height:14px;border-radius:50%;background:#ece7de;border:3px solid #131211;display:none";
    var marque = new gl.Marker({ element: pt }).setLngLat(coords[0]).addTo(map);
    return function (i) { if (i == null || f.lat[i] == null) { pt.style.display = "none"; return; } pt.style.display = ""; marque.setLngLat([f.lon[i], f.lat[i]]); };
  }

  /* ---- les courbes, avec un curseur commun ---- */
  var curseurs = [];
  function courbes(parent, s, versCarte) {
    var f = s.flux, idx = s._idx, T = f.t[f.t.length - 1] || 1;
    var defs = [
      ["Allure", "min/km", s._allure, "#5aa9d6", function (v) { return allure(v); }, true],
      ["Pouls", "bpm", f.bpm, "#e0372f", function (v) { return Math.round(v); }],
      ["Altitude", "m", f.alt, "#9a948a", function (v) { return Math.round(v); }],
      ["Cadence", s.sport === "velo" || s.sport === "vtt" ? "tr/min" : "pas/min", f.cadence, "#7fb58f", function (v) { return Math.round(v); }],
      ["Puissance", "W", f.puissance, "#e2a94a", function (v) { return Math.round(v); }],
    ];
    curseurs = [];
    defs.forEach(function (d) {
      var vals = d[2]; if (!vals || vals.length !== f.t.length || !vals.some(function (v) { return v != null; })) return;
      var q = quantiles(vals); if (!q) return;
      var lo = q[0], hi = q[1]; if (hi - lo < 1e-6) { hi += 1; lo -= 1; } var marge = (hi - lo) * 0.15; lo -= marge; hi += marge;
      var g = el("div", "graphe", parent), gt = el("div", "gt", g); el("span", "", gt, d[0] + " · " + d[1]); var val = el("b", "", gt, "");
      var W = 600, H = 110, inv = d[5];
      var sv = document.createElementNS(SVG, "svg"); sv.setAttribute("viewBox", "0 0 " + W + " " + H); sv.setAttribute("class", "c"); sv.setAttribute("preserveAspectRatio", "none"); sv.setAttribute("role", "img"); sv.setAttribute("aria-label", d[0]); g.appendChild(sv);
      var Y = function (v) { var y = (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo); return (inv ? y : 1 - y) * (H - 8) + 4; };
      var path = "", ouvert = false;
      idx.forEach(function (i) { var v = vals[i]; if (v == null) { ouvert = false; return; } path += (ouvert ? "L" : "M") + (f.t[i] / T * W).toFixed(1) + "," + Y(v).toFixed(1); ouvert = true; });
      var a = document.createElementNS(SVG, "path"); a.setAttribute("d", path); a.setAttribute("fill", "none"); a.setAttribute("stroke", d[3]); a.setAttribute("stroke-width", "1.6"); a.setAttribute("stroke-linejoin", "round"); sv.appendChild(a);
      var ligne = document.createElementNS(SVG, "line"); ligne.setAttribute("class", "curseur"); ligne.setAttribute("y1", 0); ligne.setAttribute("y2", H); ligne.style.display = "none"; sv.appendChild(ligne);
      function bouger(ev) {
        var r = sv.getBoundingClientRect(), x = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width;
        montrer(chercher(f.t, Math.max(0, Math.min(1, x)) * T));
      }
      sv.addEventListener("mousemove", bouger); sv.addEventListener("touchmove", function (e) { bouger(e); e.preventDefault(); }, { passive: false });
      sv.addEventListener("mouseleave", function () { montrer(null); });
      curseurs.push(function (i) {
        if (i == null) { ligne.style.display = "none"; val.textContent = ""; return; }
        ligne.style.display = ""; var x = (f.t[i] / T * W).toFixed(1); ligne.setAttribute("x1", x); ligne.setAttribute("x2", x);
        val.textContent = vals[i] == null ? "—" : d[4](vals[i]) + " " + d[1] + " · " + hms(f.t[i]) + " · " + km(s._d[i]) + " km";
      });
    });
    function montrer(i) { curseurs.forEach(function (cb) { cb(i); }); versCarte(i); }
  }
  function chercher(t, x) { var a = 0, b = t.length - 1; while (a < b) { var m = (a + b) >> 1; if (t[m] < x) a = m + 1; else b = m; } return a; }

  /* ---- l'export GPX (fabriqué ici, depuis le flux) ---- */
  function xml(t) { return String(t).replace(/[<>&'"]/g, function (ch) { return { "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[ch]; }); }
  function gpx(s) {
    var f = s.flux, l = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="Igor" xmlns="http://www.topografix.com/GPX/1/1">', "<trk><name>" + xml(titreDe(s) + " " + C.jourCourt(s.debut)) + "</name><trkseg>"];
    for (var i = 0; i < f.t.length; i++) {
      if (f.lat[i] == null || f.lon[i] == null) continue;
      l.push('<trkpt lat="' + Number(f.lat[i]).toFixed(7) + '" lon="' + Number(f.lon[i]).toFixed(7) + '">' + (f.alt[i] != null ? "<ele>" + Number(f.alt[i]).toFixed(1) + "</ele>" : "") + "<time>" + new Date(s.debut + f.t[i] * 1000).toISOString() + "</time></trkpt>");
    }
    l.push("</trkseg></trk></gpx>");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([l.join("\n")], { type: "application/gpx+xml" })); a.download = s.id + ".gpx";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /** Renommer une séance et la ranger dans une catégorie (demande 9) : gardés par le site, revus par le téléphone. */
  function renommer(s) {
    C.dialogue(function (b, fermer) {
      el("h3", "", b, "Renommer la séance");
      el("p", "", b, sportDe(s.sport)[0] + " du " + C.dateLongue(s.debut) + ". Laissez le nom vide pour reprendre celui du sport.");
      var nom = el("input", null, b); nom.type = "text"; nom.maxLength = 60; nom.value = s.nom || ""; nom.placeholder = sportDe(s.sport)[0];
      nom.setAttribute("aria-label", "Nom de la séance");
      var sel = el("select", null, b); sel.setAttribute("aria-label", "Catégorie");
      CATEGORIES.forEach(function (k) { var o = el("option", null, sel, k[1]); o.value = k[0]; if (k[0] === s.categorie) o.selected = true; });
      var err = el("div", "erreur", b), pied = el("div", "dfoot", b);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Garder", "", pied, "check", function () {
        var v = nom.value.replace(/\s+/g, " ").trim();
        C.api("POST", "/montre/seance/" + encodeURIComponent(s.id) + "/nom", { nom: v || null, categorie: sel.value }).then(function (r) {
          fermer();
          etat.seances.forEach(function (x) { if (x.id === s.id) { x.nom = r.nom; x.categorie = r.categorie; } });
          if (etat.s && etat.s.id === s.id) { etat.s.nom = r.nom; etat.s.categorie = r.categorie; }
          dessiner();
        }, function (e) { err.textContent = e.message; });
      });
      nom.focus();
    });
  }

  function effacer(s) {
    C.dialogue(function (b, fermer) {
      el("h3", "", b, "Effacer cette séance ?");
      el("p", "", b, titreDe(s) + " du " + C.dateLongue(s.debut) + " : la séance et son fichier FIT sont effacés du site d'Igor, sans retour.");
      var err = el("div", "erreur", b), pied = el("div", "dfoot", b);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Effacer", "red", pied, "delete-outline", function () {
        C.api("DELETE", "/montre/seance/" + encodeURIComponent(s.id)).then(function () {
          fermer(); C.toast("Séance effacée."); etat.choisie = null; etat.s = null; charger();
        }, function (e) { err.textContent = e.message; });
      });
    });
  }

  /* ---- la colonne de gauche ---- */
  function mini(parent, s) {
    var sv = document.createElementNS(SVG, "svg"); sv.setAttribute("viewBox", "0 0 34 34"); sv.setAttribute("class", "mini"); sv.setAttribute("aria-hidden", "true"); parent.appendChild(sv);
    var a = s.apercu || [];
    if (a.length < 2) { var g = A.picto(s, 22); g.setAttribute("x", 6); g.setAttribute("y", 6); g.style.color = "#9a948a"; sv.appendChild(g); return; }
    var la = a.map(function (p) { return p[0]; }), lo = a.map(function (p) { return p[1]; });
    var a0 = Math.min.apply(null, la), a1 = Math.max.apply(null, la), o0 = Math.min.apply(null, lo), o1 = Math.max.apply(null, lo), k = Math.cos(a0 * Math.PI / 180);
    var e = 28 / Math.max((o1 - o0) * k, a1 - a0, 1e-6);
    var d = a.map(function (p, i) { return (i ? "L" : "M") + (17 + (p[1] - (o0 + o1) / 2) * k * e).toFixed(1) + "," + (17 - (p[0] - (a0 + a1) / 2) * e).toFixed(1); }).join("");
    var path = document.createElementNS(SVG, "path"); path.setAttribute("d", d); path.setAttribute("fill", "none"); path.setAttribute("stroke", "#e2a94a"); path.setAttribute("stroke-width", "2"); path.setAttribute("stroke-linecap", "round"); path.setAttribute("stroke-linejoin", "round"); sv.appendChild(path);
  }
  function gauche() {
    C.vider(c.tri); C.vider(c.pied);
    var l0 = lundi(), sem = etat.seances.filter(function (s) { return s.debut >= l0; });
    var b = el("div", "semaine-b", c.tri); el("div", "lb", b, "Cette semaine");
    var v = el("div", "vals", b);
    var x = el("span", "", v, km(sem.reduce(function (t, s) { return t + (s.distanceM || 0); }, 0))); el("small", "", x, "km");
    el("span", "", v, hm(sem.reduce(function (t, s) { return t + s.dureeS; }, 0)));
    el("div", "lb", b, sem.length ? sem.length + (sem.length > 1 ? " séances" : " séance") : "aucune séance depuis lundi");
    x = el("span", "", v, "+" + C.nombre(sem.reduce(function (t, s) { return t + (s.dPlus || 0); }, 0))); el("small", "", x, "m");
    C.section(c.tri, "Séances");
    etat.seances.forEach(function (s) {
      var on = s.id === etat.choisie;
      var bt = bouton("", "seance-l" + (on ? " on" : ""), c.tri, null, function () { ouvrir(s.id); });
      if (on) bt.setAttribute("aria-current", "true");
      mini(bt, s);
      var m = el("span", "m", bt); el("span", "t", m, titreDe(s)); el("span", "s", m, (categorieEnPlus(s) ? categorieEnPlus(s) + " · " : "") + C.quand(s.debut) + " · " + hms(s.dureeS) + (s.allureMoyS && s.gps ? " · " + allure(s.allureMoyS) + "/km" : ""));
      var kk = el("span", "km", bt, s.distanceM != null ? km(s.distanceM) : String(Math.round(s.dureeS / 60))); el("small", "mute", kk, s.distanceM != null ? " km" : " min");
    });
    if (etat.suite) bouton("Séances plus anciennes", "lien", c.tri, "chevron-right", function () { charger(true); }).style.margin = "8px 10px";
    detectees();
    // Les records du mot « autre » mêlent des activités sans rapport (tactique, jeux…) : pas de record pour eux.
    var rs = etat.records.filter(function (r) { return r.sport !== "autre" && (r.temps["5000"] || r.distanceM); }).slice(0, 3);
    if (rs.length) {
      var t = el("div", "", c.pied); ico("trophy-outline", 13, t); t.appendChild(document.createTextNode(" Records"));
      rs.forEach(function (r) {
        var p = [sportDe(r.sport)[0]];
        if (r.temps["5000"]) p.push("5 km " + hms(r.temps["5000"].valeur));
        if (r.temps["10000"]) p.push("10 km " + hms(r.temps["10000"].valeur));
        if (r.distanceM) p.push("plus longue " + km(r.distanceM.valeur) + " km");
        el("div", "who", c.pied, p.join(" · "));
      });
    }
  }

  /* ---- détecté par la montre : à part, plus discret, rien n'a été lancé ---- */
  function chargerDetections() {
    var a = new Date(), de = new Date(); de.setDate(de.getDate() - (DETECTIONS_JOURS - 1));
    return C.api("GET", "/montre/detections?de=" + dateIso(de) + "&a=" + dateIso(a)).then(function (r) {
      etat.detections = (r.detections || []).slice().reverse();
    }, function () { etat.detections = []; });
  }
  function detectees() {
    if (!etat.detections.length) return;
    var sec = C.section(c.tri, "Détecté par la montre"); sec.title = "Activités que la montre a remarquées seule, sans séance lancée";
    var box = el("div", "detectees", c.tri);
    etat.detections.slice(0, 12).forEach(function (d) {
      var l = el("div", "detectee", box);
      A.picto(d.type, 16, l);
      el("span", "t", l, A.type(d.type).nom + " · " + Math.round(d.dureeS / 60) + " min");
      el("span", "s", l, C.quand(d.debut));
    });
    if (etat.detections.length > 12) el("div", "detectee s", box, "et " + (etat.detections.length - 12) + " de plus");
  }

  /* ---- la séance ---- */
  function droite() {
    C.vider(c.chips); C.vider(c.actions); C.vider(c.contenu);
    if (etat.carte) { try { etat.carte.remove(); } catch (e) { /* rien */ } etat.carte = null; }
    var s = etat.s;
    if (!s) {
      c.titre.textContent = "Sport";
      var v = el("div", "vide", c.contenu); C.oeil(36, v);
      el("h3", "", v, "Aucune séance pour l'instant");
      el("div", "", v, "Les séances enregistrées par la montre arrivent ici par l'application Igor du téléphone.");
      return;
    }
    c.titre.textContent = titreDe(s) + (s.distanceM != null ? " · " + km(s.distanceM) + " km" : " · " + hms(s.dureeS));
    C.chip(c.chips, C.dateLongue(s.debut), "", "calendar-month-outline");
    var ty = C.chip(c.chips, A.type(s).nom); ty.insertBefore(A.picto(s, 13), ty.firstChild);
    var pr = profilEnPlus(s); if (pr) C.chip(c.chips, "profil « " + pr + " »", "");
    if (categorieEnPlus(s) && categorieEnPlus(s).toLowerCase() !== A.type(s).nom.toLowerCase()) C.chip(c.chips, categorieEnPlus(s), "", sportDe(s.sport)[1]);
    if (s.meteo) C.chip(c.chips, (s.meteo.temp != null ? Math.round(s.meteo.temp) + " °C" : "") + (s.meteo.condition ? (s.meteo.temp != null ? " · " : "") + (METEO[s.meteo.condition] || s.meteo.condition) : "") + (s.meteo.vent != null ? " · vent " + Math.round(s.meteo.vent) + " km/h" : ""), "", "weather-partly-cloudy");
    if (!s.gps) C.chip(c.chips, "sans GPS", "amb");
    if (s.solaireIntensite != null) C.chip(c.chips, "soleil " + Math.round(s.solaireIntensite) + " %" + (s.gainBatterieS ? " · " + batterieGagnee(s.gainBatterieS) + " de batterie gagnées" : ""), "", "lightning-bolt-outline");
    if (s.fitId) { var a = el("a", "", c.actions); a.href = "/site/api/montre/fit/" + encodeURIComponent(s.fitId); a.download = s.fitId + ".fit"; var bf = bouton("FIT", "", a, "download-outline"); bf.tabIndex = -1; a.title = "Exporter le fichier FIT"; }
    if (s.gps) bouton("GPX", "", c.actions, "download-outline", function () { gpx(s); }).title = "Exporter en GPX";
    bouton("Renommer", "", c.actions, "pencil-outline", function () { renommer(s); }).title = "Renommer la séance et choisir sa catégorie";
    bouton("", "ib", c.actions, "delete-outline", function () { effacer(s); }).setAttribute("aria-label", "Effacer la séance");

    var g = el("div", "seance-g", c.contenu);
    var gch = el("div", "", g), dr = el("div", "", g);
    var laCarte = carte(gch, s);
    var ch = el("div", "chiffres", dr);
    function chiffre(lb, v, u) { var d = el("div", "", ch); el("div", "lb", d, lb); var x = el("div", "v", d, v); if (u) el("small", "", x, u); }
    chiffre("distance", km(s.distanceM), "km"); chiffre("temps", hms(s.dureeS)); chiffre("pouls moyen", s.poulsMoy != null ? String(s.poulsMoy) : "—", "bpm"); chiffre("dénivelé", s.dPlus != null ? "+" + Math.round(s.dPlus) : "—", "m");
    chiffre("allure", allure(s.allureMoyS), "/km"); chiffre("pouls max", s.poulsMax != null ? String(s.poulsMax) : "—", "bpm"); chiffre("cadence", s.cadenceMoy != null ? String(s.cadenceMoy) : "—"); chiffre("calories", s.calories != null ? C.nombre(s.calories) : "—", "kcal");
    if (s.dMoins != null) chiffre("descente", "−" + Math.round(s.dMoins), "m");
    var tc = capteurTemp(s.flux);
    if (tc) chiffre("température", String(tc.moy), "°C");
    if (s.puissanceMoy != null) chiffre("puissance moy.", String(s.puissanceMoy), "W");
    if (s.puissanceMax != null) chiffre("puissance max", String(s.puissanceMax), "W");
    if (s.longueurs != null) chiffre("longueurs", C.nombre(s.longueurs));
    mesuresMontre(dr, s);
    courbes(dr, s, laCarte.curseur);
    var tz = s.zonesS || [], tot = tz.reduce(function (t, x) { return t + x; }, 0);
    if (tot > 0) {
      var gz = el("div", "graphe", dr), gt = el("div", "gt", gz); el("span", "", gt, "Temps par zone"); el("b", "", gt, "max " + s.zonesMax + " bpm");
      var zs = el("div", "zones", gz);
      ["repos", "léger", "modéré", "intense", "max"].forEach(function (nom, i) {
        var z = el("div", "z", zs); el("span", "", z, nom); var bb = el("span", "b", z); bb.style.background = Z[i]; bb.style.width = Math.max(1, tz[i] / tot * 100) + "%"; el("span", "r", z, hms(tz[i]));
      });
    }
    if (s.tours && s.tours.length > 1) {
      var tr = el("div", "tours", dr); el("span", "", tr, "Tours : ");
      s.tours.slice(0, 40).forEach(function (t, i) { if (i) tr.appendChild(document.createTextNode(" · ")); el("b", "", tr, t.distanceM ? allure(t.dureeS / t.distanceM * 1000) : hms(t.dureeS)); });
    }
    etapes(dr, s);
    if (s.portions && s.portions.length) {
      C.section(dr, "Portions refaites", "map-marker-path");
      s.portions.slice(0, 8).forEach(function (p) {
        var mien = p.passages.filter(function (x) { return x.seance === s.id; })[0], meilleur = p.meilleur.seance === s.id;
        var l = el("div", "ligne", dr); l.style.cursor = "default";
        var ic = el("span", "ico", l); ico(meilleur ? "trophy-outline" : "map-marker-path", 18, ic); if (meilleur) ic.style.color = "var(--amber)";
        var m = el("div", "m", l); el("div", "t", m, "Portion de " + C.nombre(p.longueurM) + " m · " + p.passages.length + " passages");
        el("div", "s", m, (mien ? "aujourd'hui " + hms(mien.tempsS) + " · " : "") + (meilleur ? "votre meilleur passage" : "meilleur " + hms(p.meilleur.tempsS)));
      });
    }
  }

  /* ---- la montre complète (0.79.0) ---- */
  function batterieGagnee(sec) { var m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : m + " min"; }
  /** La température du capteur de la montre pendant la séance : moyenne, min et max ; null sans mesure. */
  function capteurTemp(f) {
    var v = (f.temp || []).filter(function (x) { return x != null && isFinite(x); });
    if (!v.length) return null;
    var tot = v.reduce(function (a, b) { return a + b; }, 0);
    return { moy: Math.round(tot / v.length), min: Math.round(Math.min.apply(null, v)), max: Math.round(Math.max.apply(null, v)) };
  }
  var TE = ["aucun effet", "récupération", "entretien", "progrès", "net progrès", "surcharge"];
  function libelleTe(v) { return TE[Math.max(0, Math.min(5, Math.floor(v)))]; }
  /** Ce que la montre a calculé pour la séance : Training Effect, VO2max, récupération. */
  function mesuresMontre(parent, s) {
    if ([s.teAerobie, s.teAnaerobie, s.vo2max, s.recuperationH].every(function (v) { return v == null; })) return;
    var ch = el("div", "chiffres", parent);
    function chiffre(lb, v, u, sous) { var d = el("div", "", ch); el("div", "lb", d, lb); var x = el("div", "v", d, v); if (u) el("small", "", x, u); if (sous) el("div", "lb", d, sous); }
    if (s.teAerobie != null) chiffre("effet aérobie", s.teAerobie.toLocaleString("fr-FR", { maximumFractionDigits: 1 }), "/5", libelleTe(s.teAerobie));
    if (s.teAnaerobie != null) chiffre("effet anaérobie", s.teAnaerobie.toLocaleString("fr-FR", { maximumFractionDigits: 1 }), "/5", libelleTe(s.teAnaerobie));
    if (s.vo2max != null) chiffre("VO2max", String(Math.round(s.vo2max)));
    if (s.recuperationH != null) chiffre("récupération", String(s.recuperationH), "h");
  }
  /** Les étapes d'un multisport, dans l'ordre : type, durée, distance, pouls. */
  function etapes(parent, s) {
    if (!s.etapes || !s.etapes.length) return;
    C.section(parent, "Étapes", "map-marker-path");
    s.etapes.forEach(function (e, i) {
      var l = el("div", "ligne", parent); l.style.cursor = "default";
      var ic = el("span", "ico", l); A.picto(e, 18, ic);
      var m = el("div", "m", l); el("div", "t", m, (i + 1) + ". " + A.type(e).nom);
      el("div", "s", m, [hms(e.dureeS), e.distanceM != null ? km(e.distanceM) + " km" : "", e.poulsMoy != null ? e.poulsMoy + " bpm" : ""].filter(Boolean).join(" · "));
    });
  }

  function dessiner() { gauche(); droite(); }
  Promise.all([A.pret, chargerDetections()]).then(function () { return charger(); }).then(function () { if (!etat.seances.length) dessiner(); });
})();
