  // ===== Igor · thème de la carte (croquis 75) : l'éditeur du site =====
  // L'éditeur complet (le site et le Pixel Fold ouvert ; sur le téléphone fermé,
  // le même éditeur, pensé pour les retouches). Il CONSOMME le socle déjà posé :
  // le fichier de thème ne contient QUE des couleurs, des tailles et deux polices
  // (Barlow, Rubik), en deux variantes réglées à la main (« nuit », « jour »), et
  // il est gardé par igor-geo (`/geo/themes`), le même partout. Rien de secret
  // n'arrive ici : aucune clé, aucun jeton ; l'aperçu est une VILLE INVENTÉE
  // (Valmoret), dessinée sur une toile, sans Mapbox ni aucune vraie carte ni
  // donnée de la maison. La traduction d'un style d'Igor vers les tuiles de
  // Mapbox et le rendu réel se font sur le téléphone, pas ici (voir le croquis).
  //
  //   custom:igor-theme-editor   l'éditeur : à gauche les familles et leurs
  //                              couches, au milieu l'aperçu (la couche choisie
  //                              soulignée), à droite ses réglages ; en haut
  //                              annuler/rétablir, nuit/jour, « Toucher la carte »
  //                              et la pastille de lisibilité ; en bas les aperçus
  //                              (téléphone, socle, autoradio). Base « Mapbox
  //                              Standard » : ses familles sont fermées (cadenas),
  //                              « Copier en thème d'Igor » pour aller plus loin.
  var TED = (function () {
    "use strict";
    var C = { fond: "#131211", carte: "#1b1a18", carte2: "#22201e", trait: "#2c2a27", texte: "#ece7de", pale: "#9a948a", sourd: "#6b665e",
      rouge: "#e0372f", ambre: "#e2a94a", vert: "#5cc28f", cyan: "#59d0e0", violet: "#b48ce0", bleu: "#6cc4f5", rose: "#e07aa8" };
    var clamp = function (x, a, b) { a = a == null ? 0 : a; b = b == null ? 1 : b; return Math.min(b, Math.max(a, x)); };
    var lerp = function (a, b, k) { return a + (b - a) * k; };
    var copie = function (o) { return JSON.parse(JSON.stringify(o)); };
    var fr = function (x, d) { d = d == null ? 1 : d; return x.toFixed(d).replace(".", ","); };

    /* ---- les couleurs : clarté (WCAG) et écart de teinte (OKLab), comme le socle ---- */
    function hexRgb(h) { h = String(h).trim(); var m = /^rgba?\(([^()]+)\)$/.exec(h);
      if (m) { var p = m[1].split(",").map(function (s) { return parseFloat(s); }); return [p[0], p[1], p[2]]; }
      h = h.replace("#", ""); if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split("").map(function (c) { return c + c; }).join("");
      return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
    function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    function lum(h) { var r = hexRgb(h).map(lin); return 0.2126 * r[0] + 0.7152 * r[1] + 0.0722 * r[2]; }
    function contraste(a, b) { var x = lum(a), y = lum(b); return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 1e3) / 1e3; }
    function oklabAB(h) { var r = hexRgb(h).map(lin);
      var l = Math.cbrt(0.4122214708 * r[0] + 0.5363325363 * r[1] + 0.0514459929 * r[2]);
      var m = Math.cbrt(0.2119034982 * r[0] + 0.6806995451 * r[1] + 0.1073969566 * r[2]);
      var s = Math.cbrt(0.0883024619 * r[0] + 0.2817188376 * r[1] + 0.6299787005 * r[2]);
      return [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; }
    function ecartTeinte(a, b) { var p = oklabAB(a), q = oklabAB(b); return Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) * 1e3) / 1e3; }
    function melange(a, b, k) { var x = hexRgb(a), y = hexRgb(b); return "#" + [0, 1, 2].map(function (i) { return Math.round(clamp(lerp(x[i], y[i], k), 0, 255)).toString(16).padStart(2, "0"); }).join(""); }

    /* ---- le catalogue : les couches d'Igor, par famille, en clés DU SOCLE ----
       Un thème décrit ces couches-là (couleurs, tailles, polices), pas celles d'un
       fournisseur : igor-geo les traduit. g : genre (fond, surface, ligne, route,
       texte, point, bati). liseré/halo : une 2e couleur. taille : une clé de
       `tailles`. police : un créneau de `polices`. */
    var FAMILLES = [
      { id: "eau", nom: "Eau", ic: "water", couches: [
        { k: "water", nom: "Mer et lacs", g: "surface" },
        { k: "water2", nom: "Eau profonde", g: "surface" },
        { k: "wlabel", nom: "Noms de l'eau", g: "texte", halo: "halo", taille: "nom_eau", police: "noms_eau" } ] },
      { id: "terre", nom: "Terre", ic: "terrain", couches: [
        { k: "earth", nom: "Sol", g: "fond" },
        { k: "urban", nom: "Zones habitées", g: "surface" },
        { k: "field", nom: "Champs", g: "surface" },
        { k: "sand", nom: "Sable et plages", g: "surface" } ] },
      { id: "veg", nom: "Végétation", ic: "tree", couches: [
        { k: "park", nom: "Parcs et jardins", g: "surface" },
        { k: "grass", nom: "Pelouses", g: "surface" },
        { k: "wood", nom: "Bois et forêts", g: "surface" },
        { k: "glabel", nom: "Noms de la nature", g: "texte", halo: "halo", police: "noms_vert" } ] },
      { id: "routes", nom: "Routes", ic: "road", couches: [
        { k: "hw", nom: "Autoroutes", g: "route", liseré: "hwcase" },
        { k: "hwfar", nom: "Autoroutes au loin", g: "route" },
        { k: "major", nom: "Grands axes", g: "route", liseré: "case" },
        { k: "minor", nom: "Rues", g: "route" },
        { k: "path", nom: "Chemins", g: "ligne" } ] },
      { id: "bati", nom: "Bâtiments", ic: "office-building", couches: [
        { k: "bld", nom: "Bâtiments", g: "bati", liseré: "bld2", taille: "batiments_opacite", hauteur: "batiments_hauteur" } ] },
      { id: "noms", nom: "Noms", ic: "format-letter-case", couches: [
        { k: "city", nom: "Noms des villes", g: "texte", halo: "cityhalo", taille: "nom_ville", police: "noms_villes", haloPx: 1 },
        { k: "quarter", nom: "Noms des quartiers", g: "texte", halo: "halo", taille: "nom_quartier", police: "noms_quartiers" },
        { k: "region", nom: "Noms des régions", g: "texte", halo: "halo", taille: "nom_region", police: "noms_region" } ] },
      { id: "transports", nom: "Transports", ic: "train", couches: [ { k: "rail", nom: "Voies ferrées", g: "ligne" } ] },
      { id: "limites", nom: "Frontières", ic: "vector-polyline", couches: [ { k: "border", nom: "Limites de commune", g: "ligne" } ] },
      { id: "igor", nom: "Trajet et repères d'Igor", ic: "eye", couches: [
        { k: "trace", nom: "Tracé du trajet", g: "route", liseré: "trace_case", taille: "trace_px" },
        { k: "position", nom: "Votre position", g: "point", halo: "position_halo", taille: "position_px" },
        { k: "radar", nom: "Radars", g: "point", taille: "radar_px" },
        { k: "pin", nom: "Épingles des lieux", g: "point" } ] } ];
    var COUCHES = {}; FAMILLES.forEach(function (f) { f.couches.forEach(function (c) { c.fam = f; COUCHES[c.k] = c; }); });
    var NB_COUCHES = Object.keys(COUCHES).length;
    var GENRES = { fond: "fond", surface: "surface", ligne: "ligne", route: "ligne à liseré", texte: "noms", point: "symboles", bati: "volumes" };
    var LIS_NOM = { route: "Liseré", texte: "Halo", bati: "Façades" };
    var MOTS_CLES = { wlabel: "texte étiquette police eau", glabel: "texte étiquette police nature",
      city: "texte étiquette police ville", quarter: "texte étiquette police quartier", region: "texte étiquette police région",
      trace: "itinéraire guidage ligne bleue", bld: "3d volume immeuble bâtiment", water: "mer lac océan" };
    // Les bornes des tailles : exactement celles du socle (igor_geo/themes.py).
    var BORNES = { trace_px: [2, 16], position_px: [6, 40], radar_px: [6, 40], batiments_opacite: [0.3, 1], batiments_hauteur: [0, 3],
      nom_ville: [8, 32], nom_quartier: [6, 24], nom_eau: [6, 24], nom_region: [8, 40], halo_px: [0, 4] };
    var FAMILLES_SLOT = { noms_villes: 1, noms_quartiers: 1, noms_eau: 1, noms_vert: 1, noms_region: 1 };
    var GRAISSES = [300, 400, 500, 600, 700];
    var NUANCIER = ["#0b0b0a", "#1f1e1c", "#6f6a62", "#a8a195", "#ece7de", "#ffffff", "#e0372f", "#e2a94a", "#5cc28f", "#59d0e0", "#6cc4f5", "#104a75", "#153a22", "#b48ce0"];

    /* ---- la ville inventée (Valmoret) ---- */
    var MONDE = (function () {
      var s = 4242, r = function () { return (s = (s * 9301 + 49297) % 233280) / 233280; };
      var M = {};
      var cote = []; for (var i = 0; i <= 30; i++) { var t = i / 30; cote.push([620 * t + Math.sin(t * 9) * 22, 770 + 430 * Math.pow(t, 1.25) + Math.cos(t * 7) * 18]); }
      M.mer = [[-200, 770]].concat(cote, [[620, 1400], [-200, 1400]]);
      M.lac = []; for (i = 0; i < 26; i++) { var a = i / 26 * Math.PI * 2, rr = 72 + Math.sin(a * 3) * 12 + r() * 6; M.lac.push([935 + Math.cos(a) * rr * 1.25, 225 + Math.sin(a) * rr * 0.8]); }
      M.riviere = [[1260, 560], [1130, 590], [1040, 575], [930, 560], [820, 640], [700, 700], [580, 760], [450, 860], [330, 950]];
      var xs = [250, 340, 430, 520, 610, 700, 790, 880, 970, 1060], ys = [330, 420, 510, 600, 690, 780, 870, 960];
      M.n = function (i, j) { return [xs[i] + Math.sin(j * 1.7 + i) * 9 + j * 6, ys[j] + Math.cos(i * 1.3 + j) * 9 - i * 4]; };
      var dans = function (p, poly) { var c = false; for (var i = 0, k = poly.length - 1; i < poly.length; k = i++) { var xi = poly[i][0], yi = poly[i][1], xk = poly[k][0], yk = poly[k][1]; if ((yi > p[1]) !== (yk > p[1]) && p[0] < (xk - xi) * (p[1] - yi) / (yk - yi) + xi) c = !c; } return c; };
      M.dans = dans;
      var auBord = function (p) { return dans(p, M.mer) || dans(p, M.lac); };
      var parcs = [[5, 1], [6, 1], [2, 5]], activite = [[7, 6], [8, 6], [7, 5], [8, 5]];
      var est = function (l, i, j) { return l.some(function (c) { return c[0] === i && c[1] === j; }); };
      M.rues = []; M.routes = [];
      for (i = 0; i < xs.length; i++) for (var j = 0; j < ys.length; j++) {
        [[1, 0], [0, 1]].forEach(function (d) { var i2 = i + d[0], j2 = j + d[1]; if (i2 >= xs.length || j2 >= ys.length) return;
          var a = M.n(i, j), b = M.n(i2, j2), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (auBord(m) || auBord(a) && auBord(b)) return;
          var route = (d[1] === 1 && (i === 4 || i === 8)) || (d[0] === 1 && j === 3);
          (route ? M.routes : M.rues).push([a, b]); });
      }
      M.ilots = []; M.parcs = []; M.activite = [];
      for (i = 0; i < xs.length - 1; i++) for (j = 0; j < ys.length - 1; j++) {
        var q = [M.n(i, j), M.n(i + 1, j), M.n(i + 1, j + 1), M.n(i, j + 1)], c = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
        if (q.some(auBord) || dans(c, M.mer)) continue;
        if (est(parcs, i, j)) { M.parcs.push(q); continue; }
        if (est(activite, i, j)) M.activite.push(q);
        M.ilots.push({ q: q, act: est(activite, i, j) });
      }
      M.bat = [];
      M.ilots.forEach(function (o) { var q = o.q, act = o.act, nx = act ? 2 : 2 + Math.floor(r() * 2), ny = act ? 1 : 2 + Math.floor(r() * 2);
        var P = function (u, v) { return [lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), v), lerp(lerp(q[0][1], q[1][1], u), lerp(q[3][1], q[2][1], u), v)]; };
        for (var a = 0; a < nx; a++) for (var b = 0; b < ny; b++) { if (!act && r() < 0.12) continue;
          var mg = 0.1, u0 = mg + (1 - 2 * mg) * a / nx + 0.02, u1 = mg + (1 - 2 * mg) * (a + 1) / nx - 0.02, v0 = mg + (1 - 2 * mg) * b / ny + 0.02, v1 = mg + (1 - 2 * mg) * (b + 1) / ny - 0.02;
          M.bat.push({ p: [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], h: act ? 8 + r() * 6 : 10 + r() * 34 }); } });
      M.bois = [[40, 300], [150, 260], [215, 330], [225, 470], [200, 600], [120, 650], [50, 590], [20, 450]];
      M.urbain = [[230, 300], [1090, 270], [1100, 990], [560, 1000], [430, 900], [235, 820]];
      M.autoroute = [[-50, 250], [300, 238], [600, 212], [900, 290], [1100, 410], [1260, 470]];
      M.axes = [[[-50, 560], [250, 590], M.n(0, 3), M.n(4, 3), M.n(7, 3), [1260, 640]], [M.n(4, 0), [598, 230], [600, -40]]];
      M.chemins = [[[60, 320], [110, 400], [90, 500], [150, 600]], [[200, 340], [140, 420]]];
      M.rail = [[-50, 700], [300, 668], [600, 650], [900, 560], [1260, 500]];
      M.limite = [[1150, -40], [1130, 300], [1160, 600], [1140, 900], [1170, 1240]];
      M.gares = [[600, 650], [300, 668]];
      M.villes = [{ p: [655, 470], nom: "Valmoret" }];
      M.quartiers = [{ p: [420, 790], nom: "Les Tanneries" }, { p: [860, 370], nom: "Haut-Clos" }, { p: [930, 820], nom: "La Sablière" }];
      M.regions = [{ p: [150, 180], nom: "Val d'Aulne" }];
      M.nomsEau = [{ p: [935, 225], nom: "Lac Aubert" }, { p: [150, 1010], nom: "Anse de Brévan" }];
      M.nomsVert = [{ p: [120, 470], nom: "Bois des Aulnes" }];
      M.lieux = [{ p: [480, 560], f: C.ambre }, { p: [700, 440], f: C.violet }, { p: [560, 860], f: C.rose }, { p: [830, 520], f: C.vert }, { p: [980, 700], f: C.bleu }];
      M.trajet = [[1, 6], [1, 5], [4, 5], [4, 3], [7, 3], [7, 1], [8, 1]].map(function (c) { return M.n(c[0], c[1]); });
      M.maison = M.trajet[0]; M.travail = M.trajet[M.trajet.length - 1]; M.radar = M.n(4, 4);
      var L = [], tot = 0; for (var k = 1; k < M.trajet.length; k++) { var dd = Math.hypot(M.trajet[k][0] - M.trajet[k - 1][0], M.trajet[k][1] - M.trajet[k - 1][1]); L.push(dd); tot += dd; }
      var u = tot * 0.38; for (k = 0; k < L.length; k++) { if (u <= L[k]) { var aa = M.trajet[k], bb = M.trajet[k + 1], f = u / L[k]; M.pos = [lerp(aa[0], bb[0], f), lerp(aa[1], bb[1], f)]; M.cap = Math.atan2(bb[1] - aa[1], bb[0] - aa[0]); M.posK = k; break; } u -= L[k]; }
      return M;
    })();

    /* ---- du socle au modèle à dessiner (l'aperçu de la ville inventée) ---- */
    function coul(theme, variante, k) {
      var v = theme.variantes[variante];
      if (theme.base === "igor") return v.couleurs[k];
      // base Standard : les couches du fond sont imitées à partir de ses propriétés ;
      // le tracé et les repères viennent de l'overlay d'Igor.
      if (COUCHES[k] && COUCHES[k].fam.id === "igor") return v.igor.couleurs[k];
      return null;
    }
    function taille(theme, variante, k, defv) {
      var v = theme.variantes[variante], t = (theme.base === "igor" ? v.tailles : (v.igor && v.igor.tailles) || {});
      return (t && t[k] != null) ? t[k] : defv;
    }
    function police(theme, variante, slot, defFam, defPoids) {
      if (theme.base !== "igor") return { famille: defFam, graisse: defPoids };
      var p = theme.variantes[variante].polices || {};
      return p[slot] || { famille: defFam, graisse: defPoids };
    }
    var LARG = { hw: [2, 6, 22], hwfar: [1, 3, 10], major: [1.5, 4.5, 18], minor: [0.3, 1.8, 10], path: [0.5, 1.2, 3], rail: [0.8, 2, 4], border: [1, 1.6, 2.5], water2: [1, 5, 14] };
    function largeur(w, z) { return !w ? 0 : z <= 14 ? lerp(w[0], w[1], clamp((z - 10) / 4)) : lerp(w[1], w[2], clamp((z - 14) / 4)); }
    // Les couleurs imitées d'un fond « Mapbox Standard » (aperçu seulement, grossier).
    function standardFond(theme, variante) {
      var st = theme.variantes[variante].standard || {}, preset = st.lightPreset || (variante === "jour" ? "day" : "night");
      var jour = preset === "day" || preset === "dawn";
      var base = jour
        ? { earth: "#f2efe9", urban: "#efebe4", field: "#e8ead9", sand: "#efe6cf", water: "#78b8e8", water2: "#5fa4d6", park: "#b8dca0", grass: "#c6e0ac", wood: "#a9d18f", hw: "#f5c26b", hwcase: "#c99a4a", hwfar: "#f0d59a", major: "#ffe6a8", case: "#d9c48a", minor: "#ffffff", path: "#c9b89a", bld: "#e2ded8", bld2: "#cfc9c0", city: "#3a3a3a", cityhalo: "#ffffff", quarter: "#5b5b5b", region: "#6b6b6b", wlabel: "#2d6a8d", glabel: "#3a6a30", halo: "#ffffff", rail: "#9a9184", border: "#9a7fae" }
        : { earth: "#11161c", urban: "#151b22", field: "#141a16", sand: "#1b1a14", water: "#0f2436", water2: "#0b1d2c", park: "#13241a", grass: "#162a1d", wood: "#102019", hw: "#d6a24a", hwcase: "#5a4220", hwfar: "#8a7140", major: "#6b7280", case: "#2b2f36", minor: "#4a4f57", path: "#3a3f36", bld: "#1a2026", bld2: "#12171c", city: "#d8dde8", cityhalo: "#151b26", quarter: "#b5bccb", region: "#9aa2b2", wlabel: "#7fb1d6", glabel: "#6a9a70", halo: "#0b0f14", rail: "#5a6068", border: "#7a5d8a" };
      var k = st, map = { colorRoads: ["minor", "major"], colorTrunks: ["major"], colorMotorways: ["hw"], colorWater: ["water", "water2"], colorGreenspace: ["park", "grass", "wood"], colorPlaceLabels: ["city", "quarter"] };
      Object.keys(map).forEach(function (p) { if (k[p]) map[p].forEach(function (f) { base[f] = k[p]; }); });
      if (st.theme === "monochrome") { base.water = jour ? "#c8c8c8" : "#202020"; base.park = base.grass = base.wood = jour ? "#dcdcdc" : "#242424"; }
      return base;
    }
    function dessin(theme, variante) {
      var ig = theme.base === "igor", fond = ig ? theme.variantes[variante].couleurs : standardFond(theme, variante);
      function c(k, def) { var x = ig ? fond[k] : fond[k]; return x != null ? x : def; }
      function ov(k, def) { var x = coul(theme, variante, k); return x != null ? x : def; }
      var S = {};
      var set = function (id, o) { S[id] = Object.assign({ v: true, o: 1 }, o); };
      set("sol", { c: c("earth", c("bg", "#141414")) });
      set("urbain", { c: c("urban", c("earth", "#191919")) });
      set("activite", { c: c("field", c("urban", "#1c1c1c")) });
      set("eau", { c: c("water", "#15324f") });
      set("rivieres", { c: c("water2", c("water", "#15324f")), w: LARG.water2 });
      set("parcs", { c: c("park", "#1b3a24") }); set("bois", { c: c("wood", "#15321f") });
      set("autoroutes", { c: c("hw", "#c99a4a"), c2: c("hwcase", null), w: LARG.hw });
      set("hwfar", { c: c("hwfar", c("hw", "#8a7140")), w: LARG.hwfar, o: 0.8 });
      set("axes", { c: c("major", "#8c90c2"), c2: c("case", null), w: LARG.major });
      set("routes", { c: c("major", "#8c90c2"), w: [1, 3.2, 14] });
      set("rues", { c: c("minor", "#55514c"), w: LARG.minor });
      set("chemins", { c: c("path", "#5c574f"), w: LARG.path, o: 0.9 });
      var batO = taille(theme, variante, "batiments_opacite", 0.9), batH = taille(theme, variante, "batiments_hauteur", 1);
      set("bati", { c: c("bld", "#1f1e1c"), c2: c("bld2", c("bld", "#151413")), o: batO, h: batH });
      set("rail", { c: c("rail", "#857f73"), w: LARG.rail });
      set("limites", { c: c("border", "#7a5d8a"), w: LARG.border });
      var pv = police(theme, variante, "noms_villes", "rubik", 500), pq = police(theme, variante, "noms_quartiers", "barlow", 500),
        pr = police(theme, variante, "noms_region", "rubik", 300), pe = police(theme, variante, "noms_eau", "rubik", 300), pw = police(theme, variante, "noms_vert", "rubik", 400);
      var szV = taille(theme, variante, "nom_ville", 22), szQ = taille(theme, variante, "nom_quartier", 13), szR = taille(theme, variante, "nom_region", 20), szE = taille(theme, variante, "nom_eau", 13);
      set("noms-villes", { c: c("city", "#dcd6ca"), c2: c("cityhalo", c("halo", "#0b0b0a")), w: [szV * 0.6, szV, szV * 1.35], police: pv.famille, poids: pv.graisse });
      set("noms-quartiers", { c: c("quarter", "#b8b1a4"), c2: c("halo", "#0b0b0a"), w: [szQ * 0.75, szQ, szQ * 1.35], police: pq.famille, poids: pq.graisse });
      set("noms-region", { c: c("region", c("quarter", "#9aa2b2")), c2: c("halo", "#0b0b0a"), w: [szR * 0.6, szR, szR * 1.2], police: pr.famille, poids: pr.graisse, o: 0.9 });
      set("noms-eau", { c: c("wlabel", "#7fb1d6"), c2: c("halo", "#0b0b0a"), w: [szE * 0.75, szE, szE * 1.3], police: pe.famille, poids: pe.graisse });
      set("noms-vert", { c: c("glabel", c("wlabel", "#6a9a70")), c2: c("halo", "#0b0b0a"), w: [szQ * 0.7, szQ * 0.95, szQ * 1.2], police: pw.famille, poids: pw.graisse, o: 0.85 });
      set("lieux", { c: ov("pin", "#59d0e0"), w: [0, 9, 14] });
      set("trace", { c: ov("trace", "#6cc4f5"), c2: ov("trace_case", null), w: (function () { var t = taille(theme, variante, "trace_px", 7); return [t * 0.6, t, t * 2.2]; })() });
      var posPx = taille(theme, variante, "position_px", 22); set("position", { c: ov("position", C.rouge), w: [posPx * 0.75, posPx, posPx * 1.2] });
      var radPx = taille(theme, variante, "radar_px", 13); set("radars", { c: ov("radar", C.ambre), w: [radPx * 0.7, radPx, radPx * 1.2] });
      return S;
    }

    /* ---- le dessin ---- */
    function projecteur(W, H, vue) { var s = Math.pow(2, vue.z - 15), sq = vue.incl ? 0.6 : 1, cy = vue.incl ? H * 0.56 : H / 2;
      return { s: s, sq: sq, P: function (p) { return [(p[0] - vue.x) * s + W / 2, (p[1] - vue.y) * s * sq + cy]; }, inv: function (x, y) { return [(x - W / 2) / s + vue.x, (y - cy) / (s * sq) + vue.y]; } }; }
    function dessinerCarte(x, W, H, S, vue, o) { o = o || {};
      var pr = projecteur(W, H, vue), P = pr.P, sq = pr.sq, s = pr.s, z = vue.z;
      var V = function (id) { return S[id] && S[id].v && S[id].o > 0; };
      var poly = function (pts) { x.beginPath(); pts.forEach(function (p, i) { var q = P(p); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.closePath(); };
      var trait = function (pts) { x.beginPath(); pts.forEach(function (p, i) { var q = P(p); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); };
      var remplir = function (id, polys) { if (!V(id)) return; x.globalAlpha = S[id].o; x.fillStyle = S[id].c; polys.forEach(function (p) { poly(p); x.fill(); }); x.globalAlpha = 1; };
      var lignes = function (id, list, dash) { if (!V(id)) return; var st = S[id], w = largeur(st.w, z); if (w <= 0.05) return; x.globalAlpha = st.o; x.lineJoin = x.lineCap = "round"; x.setLineDash(dash || []);
        if (st.c2) { x.strokeStyle = st.c2; x.lineWidth = w + Math.max(1.5, w * 0.35); list.forEach(function (l) { trait(l); x.stroke(); }); }
        x.strokeStyle = st.c; x.lineWidth = w; list.forEach(function (l) { trait(l); x.stroke(); }); x.setLineDash([]); x.globalAlpha = 1; };
      x.save(); x.fillStyle = S.sol.c; x.fillRect(0, 0, W, H);
      remplir("urbain", [MONDE.urbain]); remplir("activite", MONDE.activite);
      remplir("bois", [MONDE.bois]); remplir("parcs", MONDE.parcs);
      remplir("eau", [MONDE.mer, MONDE.lac]); lignes("rivieres", [MONDE.riviere]);
      lignes("chemins", MONDE.chemins, [4, 3]);
      lignes("rues", MONDE.rues); lignes("routes", MONDE.routes); lignes("axes", MONDE.axes); lignes("hwfar", [MONDE.autoroute]); lignes("autoroutes", [MONDE.autoroute]);
      lignes("rail", [MONDE.rail]); lignes("limites", [MONDE.limite], [8, 4, 2, 4]);
      if (V("bati") && z >= 13.2) { var st = S.bati, k = (vue.incl ? 0.55 : 0.3) * s * (st.h || 1) * clamp((z - 13.2) / 1.5);
        var tri = MONDE.bat.slice().sort(function (a, b) { return a.p[2][1] - b.p[2][1]; }); x.globalAlpha = st.o;
        tri.forEach(function (b) { var pts = b.p.map(P), up = pts.map(function (q) { return [q[0], q[1] - b.h * k]; });
          x.fillStyle = st.c2; x.beginPath(); [pts[3], pts[2], up[2], up[3]].forEach(function (q, i) { i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.fill();
          x.fillStyle = melange(st.c2, "#000000", 0.2); x.beginPath(); [pts[1], pts[2], up[2], up[1]].forEach(function (q, i) { i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.fill();
          x.fillStyle = st.c; x.beginPath(); up.forEach(function (q, i) { i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.fill(); });
        x.globalAlpha = 1; }
      // le tracé : la part faite plus pâle
      if (V("trace")) { var t2 = S.trace, w2 = largeur(t2.w, z), fait = MONDE.trajet.slice(0, MONDE.posK + 1).concat([MONDE.pos]), reste = [MONDE.pos].concat(MONDE.trajet.slice(MONDE.posK + 1));
        x.lineJoin = x.lineCap = "round"; x.globalAlpha = t2.o;
        if (t2.c2) { x.strokeStyle = t2.c2; x.lineWidth = w2 + Math.max(3, w2 * 0.5); trait(MONDE.trajet); x.stroke(); }
        x.strokeStyle = t2.c; x.lineWidth = w2; trait(reste); x.stroke(); x.globalAlpha = t2.o * 0.45; trait(fait); x.stroke(); x.globalAlpha = 1; }
      var texte = function (id, tx, p, a) { var st = S[id]; if (!st || !st.v) return; var sz = largeur(st.w, z); if (sz < 6 || W < 130) return; var q = P(p); x.save(); x.translate(q[0], q[1]); if (a) x.rotate(a);
        x.font = (st.poids || 400) + " " + sz + "px " + (st.police === "rubik" ? "'Igor Rubik', Rubik" : "'Igor Barlow', Barlow") + ", sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.globalAlpha = st.o;
        if (st.c2) { x.strokeStyle = st.c2; x.lineWidth = Math.max(2, sz * 0.28); x.lineJoin = "round"; x.strokeText(tx, 0, 0); }
        x.fillStyle = st.c; x.fillText(tx, 0, 0); x.restore(); };
      MONDE.nomsEau.forEach(function (n) { texte("noms-eau", n.nom, n.p); });
      MONDE.nomsVert.forEach(function (n) { texte("noms-vert", n.nom, n.p); });
      MONDE.quartiers.forEach(function (n) { texte("noms-quartiers", n.nom.toUpperCase(), n.p); });
      MONDE.regions.forEach(function (n) { texte("noms-region", n.nom.toUpperCase(), n.p); });
      MONDE.villes.forEach(function (n) { texte("noms-villes", n.nom, n.p); });
      if (V("lieux")) { var sl = S.lieux, rl = largeur(sl.w, z) / 2; if (rl > 2) MONDE.lieux.forEach(function (l) { var q = P(l.p); x.globalAlpha = sl.o; x.fillStyle = l.f; x.strokeStyle = sl.c; x.lineWidth = Math.max(1.2, rl * 0.22);
        x.beginPath(); x.arc(q[0], q[1] - rl, rl, Math.PI * 0.8, Math.PI * 0.2); x.lineTo(q[0], q[1] + rl * 0.4); x.closePath(); x.fill(); x.stroke(); x.fillStyle = sl.c; x.beginPath(); x.arc(q[0], q[1] - rl, rl * 0.35, 0, 7); x.fill(); x.globalAlpha = 1; }); }
      if (V("radars")) { var sr = S.radars, rr = largeur(sr.w, z) / 2, qr = P(MONDE.radar); x.globalAlpha = sr.o; x.fillStyle = sr.c; x.beginPath(); x.moveTo(qr[0], qr[1] - rr * 1.2); x.lineTo(qr[0] + rr * 1.1, qr[1] + rr * 0.8); x.lineTo(qr[0] - rr * 1.1, qr[1] + rr * 0.8); x.closePath(); x.fill();
        x.fillStyle = "#131211"; x.fillRect(qr[0] - rr * 0.12, qr[1] - rr * 0.45, rr * 0.24, rr * 0.7); x.globalAlpha = 1; }
      if (V("position")) { var sp = S.position, d = largeur(sp.w, z), qp = P(MONDE.pos); x.globalAlpha = sp.o;
        x.fillStyle = "#13121199"; x.beginPath(); x.arc(qp[0], qp[1], d * 0.62, 0, 7); x.fill();
        x.strokeStyle = sp.c; x.lineWidth = d * 36 / 256; x.beginPath(); x.arc(qp[0], qp[1], d * 105 / 256, 0, 7); x.stroke(); x.fillStyle = sp.c; x.beginPath(); x.arc(qp[0], qp[1], d * 46 / 256, 0, 7); x.fill(); x.globalAlpha = 1; }
      if (o.hl) surligner(x, W, H, vue, o.hl);
      if (o.doigt) { var px = o.doigt[0], py = o.doigt[1]; x.strokeStyle = "#ffffffd0"; x.lineWidth = 2.5; x.fillStyle = "#ffffff30"; x.beginPath(); x.arc(px, py, 18, 0, 7); x.fill(); x.stroke(); }
      x.restore();
    }
    var GEO = { water: [MONDE.mer, MONDE.lac], water2: [MONDE.riviere], urban: [MONDE.urbain], field: MONDE.activite, park: MONDE.parcs, wood: [MONDE.bois], bld: MONDE.bat.map(function (b) { return b.p; }),
      hw: [MONDE.autoroute], hwfar: [MONDE.autoroute], major: MONDE.axes, minor: MONDE.rues, path: MONDE.chemins, rail: [MONDE.rail], border: [MONDE.limite], trace: [MONDE.trajet] };
    function surligner(x, W, H, vue, k) { var geo = GEO[k]; if (!geo) return; var P = projecteur(W, H, vue).P, g = COUCHES[k] ? COUCHES[k].g : "";
      x.save(); x.strokeStyle = C.rouge; var many = geo.length > 30; x.lineWidth = many ? 1.1 : 2; x.globalAlpha = many ? 0.6 : 1; x.setLineDash(many ? [3, 3] : [5, 3]);
      geo.forEach(function (pts) { x.beginPath(); pts.forEach(function (p, i) { var q = P(p); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); if (g !== "ligne" && g !== "route") x.closePath(); x.stroke(); }); x.restore(); }
    // Toucher la carte : les couches sous le doigt, clés du socle, de haut en bas.
    function sousLeDoigt(theme, variante, W, H, vue, px, py) {
      var pr = projecteur(W, H, vue), inv = pr.inv, P = pr.P, p = inv(px, py), z = vue.z, res = [];
      var pt = function (q, r) { var a = P(q); return Math.hypot(a[0] - px, a[1] - py) <= r; };
      var pres = function (pts, tol) { for (var i = 1; i < pts.length; i++) { var a = P(pts[i - 1]), b = P(pts[i]), dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); if (Math.hypot(a[0] + t * dx - px, a[1] + t * dy - py) <= tol) return true; } return false; };
      if (pt(MONDE.pos, 16)) res.push("position");
      if (pt(MONDE.radar, 12)) res.push("radar");
      if (MONDE.lieux.some(function (l) { return pt(l.p, 14); })) res.push("pin");
      if (MONDE.villes.some(function (n) { return pt(n.p, 40); })) res.push("city");
      if (MONDE.quartiers.some(function (n) { return pt(n.p, 34); })) res.push("quarter");
      if (MONDE.nomsEau.some(function (n) { return pt(n.p, 30); })) res.push("wlabel");
      if (pres(MONDE.trajet, 10)) res.push("trace");
      if (MONDE.bat.some(function (b) { return MONDE.dans(p, b.p); })) res.push("bld");
      if (pres(MONDE.limite, 8)) res.push("border");
      if (pres(MONDE.rail, 8)) res.push("rail");
      [["hw", [MONDE.autoroute]], ["major", MONDE.axes], ["minor", MONDE.rues]].forEach(function (e) { if (e[1].some(function (l) { return pres(l, 6); })) res.push(e[0]); });
      if (MONDE.chemins.some(function (l) { return pres(l, 7); })) res.push("path");
      if (pres(MONDE.riviere, 6)) res.push("water2");
      if (MONDE.dans(p, MONDE.mer) || MONDE.dans(p, MONDE.lac)) res.push("water");
      if (MONDE.parcs.some(function (q) { return MONDE.dans(p, q); })) res.push("park");
      if (MONDE.dans(p, MONDE.bois)) res.push("wood");
      if (MONDE.activite.some(function (q) { return MONDE.dans(p, q); })) res.push("field");
      if (MONDE.dans(p, MONDE.urbain)) res.push("urban");
      res.push("earth");
      return res.filter(function (k, i) { return COUCHES[k] && res.indexOf(k) === i; });
    }

    /* ---- le contrôle de lisibilité (le MÊME que le socle : igor_geo/themes.py, site/themes.ts) ---- */
    var MOTS = ["illisible en roulant", "limite", "lisible"];
    function niveauLigne(cl, te) { if (cl >= 3 || te >= 0.15) return 2; if (cl >= 1.8 || te >= 0.08) return 1; return 0; }
    function niveauTexte(cl) { return cl >= 4.5 ? 2 : cl >= 3 ? 1 : 0; }
    function controleVariante(theme, variante) {
      var ig = theme.base === "igor", v = theme.variantes[variante];
      var c = {}; if (ig) c = Object.assign({}, v.couleurs); else { c = Object.assign({}, v.igor.couleurs); var std = v.standard || {};
        if (!("major" in c)) c.major = std.colorRoads || "#808080"; if (!("earth" in c)) c.earth = std.colorGreenspace || std.colorWater || "#404040"; if (!("city" in c)) c.city = std.colorPlaceLabels || "#ffffff"; if (!("halo" in c)) c.halo = "#000000"; }
      var tails = ig ? (v.tailles || {}) : ((v.igor && v.igor.tailles) || {});
      var route = c.major || c.minor || "#808080", sol = c.earth || c.bg || "#404040", trace = c.trace || "#6CC4F5", bord = c.trace_case, controles = [];
      var distingue = function (avant, fondC) { var cl = contraste(avant, fondC), te = ecartTeinte(avant, fondC); return { clarte: cl, teinte: te, niveau: niveauLigne(cl, te) }; };
      var ajoute = function (nom, avant, fondC) { var d = distingue(avant, fondC), par = false; if (nom.indexOf("tracé") === 0 && bord) { var d2 = distingue(bord, fondC); if (d2.niveau > d.niveau) { d = d2; par = true; } } controles.push({ nom: nom, niveau: d.niveau, clarte: d.clarte, teinte: d.teinte, par_lisere: par }); };
      ajoute("tracé / routes", trace, route); ajoute("tracé / sol", trace, sol);
      ajoute("position / routes", c.position || "#E0372F", route);
      ajoute("radars", c.radar || "#E0372F", sol);
      [["noms des lieux", "city", "cityhalo"], ["noms de l'eau", "wlabel", "halo"], ["noms de la nature", "glabel", "halo"]].forEach(function (e) {
        if (e[1] in c) { var cl = contraste(c[e[1]], c[e[2]] || c.halo || "#000000"), n = niveauTexte(cl); controles.push({ nom: e[0], niveau: n, clarte: cl, texte: true }); } });
      if (typeof tails.trace_px === "number") { var n = tails.trace_px >= 6 ? 2 : tails.trace_px >= 4 ? 1 : 0; controles.push({ nom: "épaisseur du tracé", niveau: n, px: tails.trace_px }); }
      var niveau = controles.reduce(function (m, co) { return Math.min(m, co.niveau); }, 2);
      return { niveau: niveau, lisible: niveau === 2, mot: MOTS[niveau], controles: controles };
    }
    function controleTheme(theme) { var nuit = controleVariante(theme, "nuit"), jour = controleVariante(theme, "jour"), n = Math.min(nuit.niveau, jour.niveau); return { niveau: n, lisible: n === 2, mot: MOTS[n], variantes: { nuit: nuit, jour: jour } }; }

    /* ---- la vérification stricte à l'import (miroir compact du socle ; igor-geo revérifie à l'enregistrement) ---- */
    var FOND = ["bg", "earth", "water", "water2", "park", "grass", "wood", "field", "sand", "urban", "bld", "bld2", "hw", "hwcase", "hwfar", "major", "minor", "path", "case", "rail", "city", "cityhalo", "region", "quarter", "wlabel", "glabel", "halo", "border"];
    var OVER = ["trace", "trace_case", "position", "position_halo", "radar", "pin"];
    var COUL_RE = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i, RGBA_RE = /^rgba?\(([^()]{1,64})\)$/i;
    function couleurOk(v) { if (typeof v !== "string" || v.length > 64) return null; var t = v.trim(); if (COUL_RE.test(t)) return t;
      var m = RGBA_RE.exec(t); if (!m) return null; var p = m[1].split(",").map(function (s) { return s.trim(); }); if (p.length !== 3 && p.length !== 4) return null;
      var n = p.map(Number); if (!n.every(function (x) { return isFinite(x); })) return null; if (!n.slice(0, 3).every(function (x) { return x >= 0 && x <= 255; })) return null; if (n.length === 4 && (n[3] < 0 || n[3] > 1)) return null; return t; }
    function nombreOk(v, b) { if (typeof v !== "number" || !isFinite(v) || v < b[0] || v > b[1]) return null; return Math.round(v * 1e4) / 1e4; }
    function policeOk(v) { if (!v || typeof v !== "object" || Array.isArray(v)) return null; if (Object.keys(v).some(function (k) { return k !== "famille" && k !== "graisse"; })) return null;
      if (v.famille !== "barlow" && v.famille !== "rubik") return null; var g = v.graisse == null ? 400 : v.graisse; if (GRAISSES.indexOf(g) < 0) return null; return { famille: v.famille, graisse: g }; }
    function nettoieCouleurs(src, permis, notices, ou) { var out = {}; src = src || {}; Object.keys(src).forEach(function (k) { if (permis.indexOf(k) < 0) { notices.push("couche inconnue ignorée : " + ou + "." + k); return; } var c = couleurOk(src[k]); if (c == null) throw new Error("couleur refusée : " + ou + "." + k); out[k] = c; }); return out; }
    function nettoieTailles(src, permis, notices, ou) { var out = {}; src = src || {}; Object.keys(src).forEach(function (k) { if (!BORNES[k] || permis.indexOf(k) < 0) { notices.push("taille inconnue ignorée : " + ou + "." + k); return; } var n = nombreOk(src[k], BORNES[k]); if (n == null) throw new Error("taille hors bornes : " + ou + "." + k); out[k] = n; }); return out; }
    function nettoiePolices(src, notices, ou) { var out = {}; src = src || {}; Object.keys(src).forEach(function (k) { if (!FAMILLES_SLOT[k]) { notices.push("police inconnue ignorée : " + ou + "." + k); return; } var p = policeOk(src[k]); if (p == null) throw new Error("police refusée : " + ou + "." + k); out[k] = p; }); return out; }
    function sansAutres(o, permis, ou) { if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error(ou + " : un objet est attendu"); Object.keys(o).forEach(function (k) { if (permis.indexOf(k) < 0) throw new Error(ou + " : clé inconnue « " + k + " »"); }); return o; }
    var TAILLE_FOND = ["batiments_opacite", "batiments_hauteur", "nom_ville", "nom_quartier", "nom_eau", "nom_region", "halo_px"], TAILLE_OVER = ["trace_px", "position_px", "radar_px"];
    function verifierTheme(brut) { var notices = []; var o = sansAutres(brut, ["v", "nom", "base", "variantes"], "thème");
      if (o.v !== 1) throw new Error("version du format inconnue");
      if (o.base !== "igor" && o.base !== "standard") throw new Error("base inconnue (igor ou standard)");
      var nom = String(o.nom || "").trim().replace(/\s+/g, " "); if (!nom || nom.length > 60) throw new Error("nom refusé");
      if (!o.variantes || typeof o.variantes !== "object" || Object.keys(o.variantes).sort().join(",") !== "jour,nuit") throw new Error("il faut deux variantes (nuit, jour)");
      var out = {}; ["nuit", "jour"].forEach(function (vn) { var vv = o.variantes[vn];
        if (o.base === "igor") { sansAutres(vv, ["couleurs", "tailles", "polices"], "variantes." + vn);
          out[vn] = { couleurs: nettoieCouleurs(vv.couleurs, FOND.concat(OVER), notices, "variantes." + vn + ".couleurs"), tailles: nettoieTailles(vv.tailles, TAILLE_FOND.concat(TAILLE_OVER), notices, "variantes." + vn + ".tailles"), polices: nettoiePolices(vv.polices, notices, "variantes." + vn + ".polices") }; }
        else { sansAutres(vv, ["standard", "igor"], "variantes." + vn); var ig = sansAutres(vv.igor || {}, ["couleurs", "tailles"], "variantes." + vn + ".igor");
          out[vn] = { standard: nettoieStandard(vv.standard, notices, "variantes." + vn + ".standard"), igor: { couleurs: nettoieCouleurs(ig.couleurs, OVER, notices, "variantes." + vn + ".igor.couleurs"), tailles: nettoieTailles(ig.tailles, TAILLE_OVER, notices, "variantes." + vn + ".igor.tailles") } }; } });
      return { theme: { v: 1, nom: nom, base: o.base, variantes: out }, notices: notices };
    }
    var STD_ENUM = { lightPreset: ["dawn", "day", "dusk", "night"], theme: ["default", "faded", "monochrome"] };
    var STD_BOOL = ["show3dObjects", "showPlaceLabels", "showRoadLabels", "showPointOfInterestLabels", "showTransitLabels", "showPedestrianRoads"];
    var STD_COUL = ["colorMotorways", "colorRoads", "colorTrunks", "colorPlaceLabels", "colorRoadLabels", "colorWater", "colorGreenspace", "colorAdminBoundaries", "colorBuildingHighlight", "colorBuildingSelect"];
    function nettoieStandard(src, notices, ou) { var out = {}; src = src || {}; Object.keys(src).forEach(function (k) {
      if (STD_ENUM[k]) { if (STD_ENUM[k].indexOf(src[k]) < 0) throw new Error(ou + "." + k + " : valeur hors liste"); out[k] = src[k]; }
      else if (STD_BOOL.indexOf(k) >= 0) { if (typeof src[k] !== "boolean") throw new Error(ou + "." + k + " : vrai ou faux"); out[k] = src[k]; }
      else if (STD_COUL.indexOf(k) >= 0) { var c = couleurOk(src[k]); if (c == null) throw new Error(ou + "." + k + " : couleur refusée"); out[k] = c; }
      else notices.push("propriété Standard inconnue ignorée : " + ou + "." + k); }); return out; }

    return { C: C, FAMILLES: FAMILLES, COUCHES: COUCHES, NB_COUCHES: NB_COUCHES, GENRES: GENRES, LIS_NOM: LIS_NOM, MOTS_CLES: MOTS_CLES, BORNES: BORNES, GRAISSES: GRAISSES, NUANCIER: NUANCIER, MOTS: MOTS, MONDE: MONDE,
      copie: copie, clamp: clamp, fr: fr, dessin: dessin, dessinerCarte: dessinerCarte, projecteur: projecteur, sousLeDoigt: sousLeDoigt,
      controleVariante: controleVariante, controleTheme: controleTheme, verifierTheme: verifierTheme, couleurOk: couleurOk,
      coul: coul, taille: taille, police: police };
  })();

  // Les six thèmes de départ, copiés d'igor-geo (themes_defauts.py) pour l'usage
  // hors ligne et le banc d'essai ; sur le site, la vraie liste vient de
  // `GET /geo/themes/defauts` (elle prime). Ce sont des graines : on les COPIE.
  var TED_DEFAUTS = JSON.parse(`[{"id":"depart:igor","ligne":"la palette « Atelier » d'Explorer, nuit et jour","theme":{"v":1,"nom":"Igor","base":"igor","variantes":{"nuit":{"couleurs":{"bg":"#1f3a3d","earth":"#1f3a3d","water":"#2a2f66","water2":"#23285a","park":"#1e5049","grass":"#24453f","wood":"#1b4743","field":"#33402c","sand":"#6d5f3e","urban":"#212548","bld":"#36407a","bld2":"#2a3366","hw":"#b49b46","hwcase":"#6f5e25","hwfar":"#8c90c2","major":"#8c90c2","minor":"#5a5f92","path":"#474c80","case":"#13152b","rail":"#4b5088","city":"#e2e4ff","cityhalo":"#11122a","region":"rgba(226,228,255,0.55)","quarter":"#9a9dd0","wlabel":"#7fb6ff","glabel":"#7fcf9a","halo":"#11122a","border":"#6a6fb0","trace":"#6cc4f5","trace_case":"#0c1733","position":"#e0372f","position_halo":"#131211","radar":"#e2a94a","pin":"#59d0e0"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}},"jour":{"couleurs":{"bg":"#a9c6a2","earth":"#a9c6a2","water":"#3fb2d6","water2":"#2f9cc4","park":"#7fbf73","grass":"#b6d3a5","wood":"#5f9a64","field":"#a8a768","sand":"#e6cf96","urban":"#d3d6e2","bld":"#b2c2df","bld2":"#7f96c3","hw":"#f7df7c","hwcase":"#d6b54a","hwfar":"#ffffff","major":"#ffffff","minor":"#ffffff","path":"#e9e4d6","case":"#b8bfcc","rail":"#9aa3b5","city":"#ffffff","cityhalo":"#33415c","region":"rgba(255,255,255,0.85)","quarter":"#5a6378","wlabel":"#1d6f9a","glabel":"#2f5d33","halo":"rgba(255,255,255,0.85)","border":"#8e7fb0","trace":"#1c6fb0","trace_case":"#ffffff","position":"#c21f17","position_halo":"#ffffff","radar":"#b07a1a","pin":"#2b8fb0"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}}}}},{"id":"depart:sobre","ligne":"gris, peu de couleur","theme":{"v":1,"nom":"Sobre","base":"igor","variantes":{"nuit":{"couleurs":{"bg":"#1f3a3d","earth":"#1f3a3d","water":"#1c2a33","water2":"#17222a","park":"#1a1f1b","grass":"#1d241e","wood":"#181c19","field":"#33402c","sand":"#6d5f3e","urban":"#212548","bld":"#36407a","bld2":"#2a3366","hw":"#8f8a82","hwcase":"#2b2926","hwfar":"#8c90c2","major":"#6f6b65","minor":"#55514c","path":"#474c80","case":"#13152b","rail":"#4b5088","city":"#e2e4ff","cityhalo":"#11122a","region":"rgba(226,228,255,0.55)","quarter":"#9a9dd0","wlabel":"#7fb6ff","glabel":"#7fcf9a","halo":"#11122a","border":"#3a3733","trace":"#6cc4f5","trace_case":"#0c1733","position":"#e0372f","position_halo":"#131211","radar":"#e2a94a","pin":"#59d0e0"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}},"jour":{"couleurs":{"bg":"#a9c6a2","earth":"#a9c6a2","water":"#c9d4da","water2":"#2f9cc4","park":"#dfe3d8","grass":"#e3e6dd","wood":"#d6dccd","field":"#a8a768","sand":"#e6cf96","urban":"#d3d6e2","bld":"#b2c2df","bld2":"#7f96c3","hw":"#d0cbc2","hwcase":"#d6b54a","hwfar":"#ffffff","major":"#ffffff","minor":"#ffffff","path":"#e9e4d6","case":"#b8bfcc","rail":"#9aa3b5","city":"#ffffff","cityhalo":"#33415c","region":"rgba(255,255,255,0.85)","quarter":"#5a6378","wlabel":"#1d6f9a","glabel":"#2f5d33","halo":"rgba(255,255,255,0.85)","border":"#cfc8bc","trace":"#1c6fb0","trace_case":"#ffffff","position":"#c21f17","position_halo":"#ffffff","radar":"#b07a1a","pin":"#2b8fb0"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}}}}},{"id":"depart:contraste","ligne":"pour conduire de nuit : sol noir, routes claires, tracé épais","theme":{"v":1,"nom":"Contraste de nuit","base":"igor","variantes":{"nuit":{"couleurs":{"bg":"#000000","earth":"#000000","water":"#06243b","water2":"#23285a","park":"#1e5049","grass":"#24453f","wood":"#1b4743","field":"#33402c","sand":"#6d5f3e","urban":"#050505","bld":"#36407a","bld2":"#2a3366","hw":"#ffd27a","hwcase":"#6f5e25","hwfar":"#8c90c2","major":"#e8e2d6","minor":"#bdb6aa","path":"#474c80","case":"#13152b","rail":"#4b5088","city":"#ffffff","cityhalo":"#11122a","region":"rgba(226,228,255,0.55)","quarter":"#f0ebe2","wlabel":"#7fb6ff","glabel":"#7fcf9a","halo":"#000000","border":"#6a6fb0","trace":"#59d0e0","trace_case":"#003038","position":"#e0372f","position_halo":"#131211","radar":"#e2a94a","pin":"#59d0e0"},"tailles":{"trace_px":10.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}},"jour":{"couleurs":{"bg":"#a9c6a2","earth":"#a9c6a2","water":"#3fb2d6","water2":"#2f9cc4","park":"#7fbf73","grass":"#b6d3a5","wood":"#5f9a64","field":"#a8a768","sand":"#e6cf96","urban":"#d3d6e2","bld":"#b2c2df","bld2":"#7f96c3","hw":"#f7df7c","hwcase":"#d6b54a","hwfar":"#ffffff","major":"#ffffff","minor":"#ffffff","path":"#e9e4d6","case":"#b8bfcc","rail":"#9aa3b5","city":"#000000","cityhalo":"#f4f0e8","region":"rgba(255,255,255,0.85)","quarter":"#2a2722","wlabel":"#1d6f9a","glabel":"#2f5d33","halo":"rgba(255,255,255,0.85)","border":"#8e7fb0","trace":"#0067b0","trace_case":"#ffffff","position":"#c21f17","position_halo":"#ffffff","radar":"#b07a1a","pin":"#2b8fb0"},"tailles":{"trace_px":10.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}}}}},{"id":"depart:papier","ligne":"clair et chaud, comme une carte imprimée","theme":{"v":1,"nom":"Papier","base":"igor","variantes":{"nuit":{"couleurs":{"bg":"#1d1a15","earth":"#1d1a15","water":"#1e3440","water2":"#23285a","park":"#1e5049","grass":"#24453f","wood":"#1b4743","field":"#33402c","sand":"#6d5f3e","urban":"#221e18","bld":"#36407a","bld2":"#2a3366","hw":"#c9925a","hwcase":"#6f5e25","hwfar":"#8c90c2","major":"#9c8f78","minor":"#5d5446","path":"#474c80","case":"#13152b","rail":"#4b5088","city":"#e8dcc6","cityhalo":"#11122a","region":"rgba(226,228,255,0.55)","quarter":"#bfb19a","wlabel":"#7fb6ff","glabel":"#7fcf9a","halo":"#1d1a15","border":"#6a6fb0","trace":"#e07a52","trace_case":"#3a1a10","position":"#e0372f","position_halo":"#131211","radar":"#e2a94a","pin":"#59d0e0"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}},"jour":{"couleurs":{"bg":"#f3ead6","earth":"#f3ead6","water":"#a8c6c7","water2":"#2f9cc4","park":"#7fbf73","grass":"#b6d3a5","wood":"#5f9a64","field":"#a8a768","sand":"#e6cf96","urban":"#efe3cb","bld":"#b2c2df","bld2":"#7f96c3","hw":"#d9874a","hwcase":"#9b5a2a","hwfar":"#ffffff","major":"#f2c98a","minor":"#fffaf0","path":"#e9e4d6","case":"#b8bfcc","rail":"#9aa3b5","city":"#4a3b2a","cityhalo":"#f3ead6","region":"rgba(255,255,255,0.85)","quarter":"#7a6650","wlabel":"#1d6f9a","glabel":"#2f5d33","halo":"#f3ead6","border":"#8e7fb0","trace":"#c0442a","trace_case":"#fff6e6","position":"#c21f17","position_halo":"#ffffff","radar":"#b07a1a","pin":"#2b8fb0"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}}}}},{"id":"depart:relief","ligne":"pour la marche : verdure franche","theme":{"v":1,"nom":"Relief","base":"igor","variantes":{"nuit":{"couleurs":{"bg":"#1f3a3d","earth":"#1f3a3d","water":"#2a2f66","water2":"#23285a","park":"#1d4a2a","grass":"#24453f","wood":"#1b4a28","field":"#33402c","sand":"#6d5f3e","urban":"#212548","bld":"#36407a","bld2":"#2a3366","hw":"#b49b46","hwcase":"#6f5e25","hwfar":"#8c90c2","major":"#8c90c2","minor":"#5a5f92","path":"#474c80","case":"#13152b","rail":"#4b5088","city":"#e2e4ff","cityhalo":"#11122a","region":"rgba(226,228,255,0.55)","quarter":"#9a9dd0","wlabel":"#7fb6ff","glabel":"#7fcf9a","halo":"#11122a","border":"#6a6fb0","trace":"#6cc4f5","trace_case":"#0c1733","position":"#e0372f","position_halo":"#131211","radar":"#e2a94a","pin":"#59d0e0"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}},"jour":{"couleurs":{"bg":"#a9c6a2","earth":"#a9c6a2","water":"#3fb2d6","water2":"#2f9cc4","park":"#bcd6a4","grass":"#b6d3a5","wood":"#9fc286","field":"#a8a768","sand":"#e6cf96","urban":"#d3d6e2","bld":"#b2c2df","bld2":"#7f96c3","hw":"#f7df7c","hwcase":"#d6b54a","hwfar":"#ffffff","major":"#ffffff","minor":"#ffffff","path":"#e9e4d6","case":"#b8bfcc","rail":"#9aa3b5","city":"#ffffff","cityhalo":"#33415c","region":"rgba(255,255,255,0.85)","quarter":"#5a6378","wlabel":"#1d6f9a","glabel":"#2f5d33","halo":"rgba(255,255,255,0.85)","border":"#8e7fb0","trace":"#1c6fb0","trace_case":"#ffffff","position":"#c21f17","position_halo":"#ffffff","radar":"#b07a1a","pin":"#2b8fb0"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0,"batiments_opacite":0.9,"batiments_hauteur":1.0,"nom_ville":22.0,"nom_quartier":13.0,"nom_eau":13.0,"nom_region":20.0,"halo_px":1.4},"polices":{"noms_villes":{"famille":"barlow","graisse":700},"noms_quartiers":{"famille":"rubik","graisse":500},"noms_eau":{"famille":"rubik","graisse":300},"noms_vert":{"famille":"rubik","graisse":400},"noms_region":{"famille":"rubik","graisse":300}}}}}},{"id":"depart:standard","ligne":"le style 3D éclairé de Mapbox, réglé par ses propriétés","theme":{"v":1,"nom":"Mapbox Standard","base":"standard","variantes":{"nuit":{"standard":{"lightPreset":"night","theme":"default","show3dObjects":true,"showPlaceLabels":true,"showRoadLabels":true,"showPointOfInterestLabels":false,"showTransitLabels":false},"igor":{"couleurs":{"trace":"#6cc4f5","trace_case":"#0c1733","position":"#e0372f","radar":"#e2a94a"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0}}},"jour":{"standard":{"lightPreset":"day","theme":"default","show3dObjects":true,"showPlaceLabels":true,"showRoadLabels":true,"showPointOfInterestLabels":false,"showTransitLabels":false},"igor":{"couleurs":{"trace":"#1c6fb0","trace_case":"#ffffff","position":"#c21f17","radar":"#b07a1a"},"tailles":{"trace_px":7.0,"position_px":22.0,"radar_px":13.0}}}}}}]`);

  class IgorThemeEditor extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this._built = false; this._cfg = {}; this._enLigne = false; }
    setConfig(c) { this._cfg = c || {}; }
    getCardSize() { return 24; }
    set hass(h) { this._hass = h; if (this._built) this._amorcer(); }
    get hass() { return this._hass; }
    connectedCallback() { if (this._built) return; this._built = true; this._declarePolices(); this._bati(); this._amorcer(); }

    // Barlow et Rubik, déclarées dans le document (une police déclarée dans un
    // shadow root n'est pas vue). Idempotent : mêmes identifiants que le reste.
    _declarePolices() {
      if (!document.getElementById("igor-barlow")) { var s = document.createElement("style"); s.id = "igor-barlow";
        var LAT = "U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC,U+2122,U+2212,U+FEFF,U+FFFD";
        s.textContent = [300, 400, 500, 600, 700].map(function (w) { return "@font-face{font-family:'Igor Barlow';font-weight:" + w + ";font-display:swap;src:url(/nives_static/fonts/barlow-latin-" + w + "-normal.woff2) format('woff2');unicode-range:" + LAT + "}"; }).join("");
        document.head.appendChild(s); }
      if (!document.getElementById("igor-rubik-te")) { var r = document.createElement("style"); r.id = "igor-rubik-te";
        r.textContent = [300, 400, 500, 700].map(function (w) { return "@font-face{font-family:'Igor Rubik';font-weight:" + w + ";font-display:swap;src:url(/nives_static/fonts/rubik-latin-" + w + "-normal.woff2) format('woff2')}"; }).join("");
        document.head.appendChild(r); }
    }

    _amorcer() {
      if (this._A) { if (this._hass && !this._charge) { this._charge = true; this._charger(); } return; }
      var defs = TED_DEFAUTS.map(function (d) { return { id: d.id, ligne: d.ligne, theme: TED.copie(d.theme) }; });
      this._A = { defauts: defs, themes: [], id: "depart:igor", variante: "nuit", sel: "trace", ouvertes: ["igor", "routes"], recherche: "",
        toucher: false, doigt: null, sous: null, annuler: [], retablir: [], msg: "", enCours: null,
        vue: { x: TED.MONDE.pos[0] + 40, y: TED.MONDE.pos[1] - 30, z: 15, incl: 1 } };
      this._tout();
      if (this._hass && !this._charge) { this._charge = true; this._charger(); }
    }

    _site() { return this._hass && this._hass.nivesBase; }
    _geo(method, sub, body) {
      var self = this;
      if (this._site()) { var url = String(this._hass.nivesBase).replace(/\/$/, "") + "/themes" + sub, opt = { method: method, headers: {} };
        if (method !== "GET") { opt.headers["Content-Type"] = "application/json"; opt.headers["X-Igor-Site"] = "1"; opt.body = JSON.stringify(body || {}); }
        return fetch(url, opt).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }); }
      if (this._hass && this._hass.callApi) return Promise.resolve(this._hass.callApi(method, "nives/geo/themes" + sub, body));
      return Promise.reject(new Error("hors ligne"));
    }
    _charger() {
      var self = this;
      this._geo("GET", "/defauts").then(function (d) { if (d && d.defauts && d.defauts.length) { self._A.defauts = d.defauts.map(function (x) { return { id: x.id, ligne: x.ligne, theme: x.theme }; }); self._enLigne = true; self._tout(); } }).catch(function () {});
      this._geo("GET", "").then(function (l) { if (!l || !l.themes) return; self._enLigne = true; var reste = l.themes.slice();
        var suite = function () { if (!reste.length) { self._tout(); return; } var s = reste.shift();
          self._geo("GET", "/" + s.id).then(function (one) { if (one && one.theme) self._A.themes.push({ lid: s.id, sid: s.id, theme: one.theme }); }).catch(function () {}).then(suite); };
        suite(); }).catch(function () {});
    }
    _planifierSauve() { var self = this; if (!this._enLigne) return; clearTimeout(this._tSave); this._tSave = setTimeout(function () { self._sauver(); }, 700); }
    _sauver() { var e = this._entry(); if (!e) return; var self = this;
      this._geo("POST", "", { id: e.sid || undefined, theme: e.theme }).then(function (r) { if (r && r.id) { e.sid = r.id; } }).catch(function () {}); }

    _th() { if (String(this._A.id).indexOf("depart:") === 0) { var d = this._A.defauts.find(function (x) { return x.id === this._A.id; }, this); return d && d.theme; } var e = this._entry(); return e && e.theme; }
    _entry() { var id = this._A.id; return this._A.themes.find(function (x) { return x.lid === id; }); }
    _estDepart() { return String(this._A.id).indexOf("depart:") === 0; }

    _avant(label) {
      var t = this._th();
      if (this._estDepart()) { var lid = "loc" + Date.now().toString(36), e = { lid: lid, sid: null, theme: TED.copie(t) };
        e.theme.nom = (t.nom + " (copie)").slice(0, 60); this._A.themes.push(e); this._A.id = lid; this._A.msg = "Un thème de départ ne se modifie pas : copie créée."; }
      this._A.annuler.push({ id: this._A.id, t: JSON.stringify(this._th()), label: label }); this._A.retablir = [];
    }
    _defaire(de, vers) { var h = de.pop(); if (!h) return; var e = this._A.themes.find(function (x) { return x.lid === h.id; }); if (!e) return;
      vers.push({ id: h.id, t: JSON.stringify(e.theme), label: h.label }); e.theme = JSON.parse(h.t); this._A.id = h.id;
      this._A.msg = (de === this._A.annuler ? "Annulé : " : "Rétabli : ") + h.label; this._planifierSauve(); this._tout(); }

    _cibleCouleur(k) { var t = this._th(), v = t.variantes[this._A.variante];
      if (t.base === "igor") return { o: v.couleurs, f: k };
      if (TED.COUCHES[k] && TED.COUCHES[k].fam.id === "igor") return { o: v.igor.couleurs, f: k }; return null; }
    _cibleTaille(sk) { var t = this._th(), v = t.variantes[this._A.variante];
      if (t.base === "igor") return { o: v.tailles, f: sk };
      if (["trace_px", "position_px", "radar_px"].indexOf(sk) >= 0) return { o: v.igor.tailles, f: sk }; return null; }
    _ciblePolice(slot) { var t = this._th(); if (t.base !== "igor") return null; var p = t.variantes[this._A.variante].polices; if (!p[slot]) p[slot] = { famille: "barlow", graisse: 400 }; return p[slot]; }
    _verrou(k) { return this._th().base === "standard" && TED.COUCHES[k] && TED.COUCHES[k].fam.id !== "igor"; }

    /* ---------- la charpente (une fois) ---------- */
    _bati() {
      var C = TED.C;
      this.shadowRoot.innerHTML =
        "<style>" +
        ":host{display:block;height:100%;--f:'Igor Barlow',Barlow,system-ui,sans-serif;--ff:'Igor Rubik',Rubik,var(--f);color:" + C.texte + ";font-family:var(--f)}" +
        "*{box-sizing:border-box}" +
        ".wrap{display:flex;flex-direction:column;height:100%;min-height:520px;background:" + C.fond + ";border-radius:14px;overflow:hidden}" +
        ".out{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid " + C.trait + ";background:#161514}" +
        ".out select,.out button,.out label.b{font:inherit;font-size:14px;color:" + C.texte + ";background:" + C.carte2 + ";border:1px solid " + C.trait + ";border-radius:9px;padding:6px 10px;cursor:pointer}" +
        ".out .msg{color:" + C.ambre + ";font-size:13px;margin-left:auto}" +
        ".tb{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:7px 12px;border-bottom:1px solid " + C.trait + ";background:#161514}" +
        ".tb .nom{font-family:var(--ff);font-weight:500;font-size:18px}" +
        ".tag{font-size:12px;color:" + C.pale + ";border:1px solid " + C.trait + ";border-radius:6px;padding:1px 7px}" +
        ".ib{font-size:13px;color:" + C.texte + ";background:" + C.carte2 + ";border:1px solid " + C.trait + ";border-radius:8px;padding:5px 9px;cursor:pointer}" +
        ".ib[disabled]{color:" + C.sourd + ";cursor:default}" +
        ".pu{font-size:13px;color:" + C.pale + ";background:" + C.carte2 + ";border:1px solid " + C.trait + ";border-radius:999px;padding:4px 11px;cursor:pointer}" +
        ".pu.on{color:" + C.fond + ";background:" + C.texte + ";border-color:" + C.texte + "}" +
        ".lis{display:inline-flex;gap:6px;align-items:center;font-size:13px;border:1px solid " + C.trait + ";border-radius:999px;padding:4px 10px;cursor:pointer}" +
        ".lis i{width:10px;height:10px;border-radius:50%}" +
        ".cols{display:flex;flex:1;min-height:0}" +
        ".left{width:270px;flex:none;border-right:1px solid " + C.trait + ";background:" + C.carte + ";overflow:auto}" +
        ".mid{flex:1;min-width:0;position:relative;background:#0e0d0c}" +
        ".right{width:320px;flex:none;border-left:1px solid " + C.trait + ";background:" + C.carte + ";overflow:auto}" +
        ".rech{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid " + C.trait + "}" +
        ".rech input{flex:1;font:inherit;font-size:14px;color:" + C.texte + ";background:" + C.carte2 + ";border:1px solid " + C.trait + ";border-radius:8px;padding:6px 9px}" +
        ".fam{display:flex;align-items:center;gap:8px;padding:9px 11px;cursor:pointer;border-bottom:1px solid " + C.trait + "66;font-size:14px}" +
        ".fam .fn{font-weight:500}.fam .nb{margin-left:auto;color:" + C.sourd + ";font-size:12px}" +
        ".fam .vr{margin-left:auto;color:" + C.sourd + ";font-size:11px;border:1px solid " + C.trait + ";border-radius:5px;padding:0 5px}" +
        ".fam .chev{color:" + C.sourd + ";width:12px}" +
        ".cou{display:flex;align-items:center;gap:9px;padding:7px 11px 7px 26px;cursor:pointer;font-size:13.5px}" +
        ".cou.sel{background:" + C.carte2 + ";box-shadow:inset 3px 0 0 " + C.rouge + "}" +
        ".cou.lock{opacity:.6}" +
        ".pas{width:18px;height:18px;border-radius:5px;border:1px solid #0006;flex:none}" +
        ".pas.vide{border-style:dashed;background:transparent!important}" +
        "mark{background:" + C.ambre + ";color:" + C.fond + "}" +
        ".vide{color:" + C.pale + ";font-size:13px;padding:14px}" +
        ".rt{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid " + C.trait + "}" +
        ".rn{font-family:var(--ff);font-size:16px}.rf{color:" + C.sourd + ";font-size:12px}" +
        ".pr{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 14px;font-size:13.5px;color:" + C.pale + "}" +
        ".pr2{padding:2px 14px 10px}" +
        ".pr code{font-family:ui-monospace,monospace;color:" + C.texte + ";font-size:12.5px}" +
        ".coul{display:flex;align-items:center;gap:8px}" +
        ".coul input[type=color]{width:34px;height:26px;border:1px solid " + C.trait + ";border-radius:6px;background:none;padding:0;cursor:pointer}" +
        ".nuancier{display:flex;flex-wrap:wrap;gap:6px}.nuancier i{width:22px;height:22px;border-radius:6px;cursor:pointer;border:1px solid #0006}.nuancier i.on{outline:2px solid " + C.texte + ";outline-offset:1px}" +
        ".pr2 input[type=range]{width:100%}" +
        ".note{display:flex;gap:9px;align-items:flex-start;margin:10px 14px;padding:10px;border-radius:10px;background:" + C.carte2 + ";font-size:13px;color:" + C.pale + "}" +
        ".note.rouge{border:1px solid " + C.rouge + "66}.note.bleu{border:1px solid " + C.bleu + "66}.note.ambre{border:1px solid " + C.ambre + "66}" +
        ".lien{color:" + C.bleu + ";cursor:pointer}" +
        ".chk{display:flex;align-items:center;gap:8px;padding:5px 0;font-size:13px}.chk .pt{width:10px;height:10px;border-radius:50%;flex:none}.chk .r{margin-left:auto;color:" + C.sourd + ";font-size:12px;font-family:ui-monospace,monospace}" +
        ".zc{position:absolute;right:12px;top:12px;display:flex;flex-direction:column;gap:7px;z-index:4}" +
        ".zc span{width:36px;height:36px;border-radius:9px;background:#1b1a18e8;border:1px solid " + C.trait + ";display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:18px;color:" + C.texte + "}" +
        ".badge{position:absolute;left:12px;top:12px;z-index:4}" +
        ".pop{position:absolute;z-index:6;background:#1b1a18f2;border:1px solid " + C.trait + ";border-radius:12px;padding:8px;width:240px;box-shadow:0 8px 24px #0008}" +
        ".pop .ph{color:" + C.sourd + ";font-size:12px;padding:2px 4px 6px}" +
        ".po{display:flex;align-items:center;gap:8px;padding:6px 6px;border-radius:7px;cursor:pointer;font-size:13.5px}.po.on{background:" + C.carte2 + "}" +
        ".ap{display:flex;gap:12px;align-items:flex-end;padding:10px 12px;border-top:1px solid " + C.trait + ";background:#121110;overflow:auto}" +
        ".apc{background:#1b1a18;border:1px solid " + C.trait + ";border-radius:12px;padding:6px}" +
        ".apc canvas{display:block;border-radius:7px}" +
        ".apn{font-size:12px;color:" + C.pale + ";margin-top:4px;text-align:center}.apn em{display:block;color:" + C.ambre + ";font-size:11px;font-style:normal}" +
        "select{font:inherit}" +
        "</style>" +
        "<div class='wrap'>" +
        "<div class='out'><span style='color:" + C.pale + ";font-size:13px'>Thème :</span><select id='sel'></select>" +
        "<button data-a='copier'>Copier ce thème</button><button data-a='renommer'>Renommer</button><button data-a='exporter'>Exporter</button>" +
        "<label class='b'>Importer<input type='file' id='imp' accept='.json' hidden></label><button data-a='supprimer'>Supprimer</button>" +
        "<span class='msg' id='msg'></span></div>" +
        "<div class='tb' id='tb'></div>" +
        "<div class='cols'>" +
        "<div class='left'><div class='rech'><input id='q' placeholder='Chercher une couche (/)'></div><div id='liste'></div></div>" +
        "<div class='mid' id='mid'><canvas id='cv'></canvas><div class='badge' id='badge'></div><div class='zc'><span data-z='plus'>+</span><span data-z='moins'>−</span><span data-z='incl'>◈</span></div><div id='pop'></div></div>" +
        "<div class='right' id='right'></div>" +
        "</div>" +
        "<div class='ap' id='ap'></div>" +
        "</div>";
      var self = this, R = this.shadowRoot;
      this._cv = R.getElementById("cv"); this._cv.width = 1520; this._cv.height = 1200; this._cv.style.width = "100%"; this._cv.style.height = "100%";
      // les aperçus
      this._pv = [
        { v: "nuit", vue: { x: TED.MONDE.pos[0], y: TED.MONDE.pos[1] - 20, z: 14.4, incl: 0 }, nom: "Téléphone (Explorer)", w: 150, h: 300, roulant: false },
        { v: "nuit", vue: { x: TED.MONDE.pos[0] + 40, y: TED.MONDE.pos[1] - 50, z: 15.6, incl: 1 }, nom: "Écran déporté (socle)", w: 300, h: 150, roulant: true },
        { v: "nuit", vue: { x: TED.MONDE.pos[0] + 30, y: TED.MONDE.pos[1] - 40, z: 15.2, incl: 1 }, nom: "Autoradio (couleurs de la jonction)", w: 300, h: 150, roulant: true } ];
      var ap = R.getElementById("ap");
      this._pv.forEach(function (p, i) { var box = document.createElement("div"); box.className = "apc";
        p.cv = document.createElement("canvas"); p.cv.width = p.w * 2; p.cv.height = p.h * 2; p.cv.style.width = p.w + "px"; p.cv.style.height = p.h + "px"; box.appendChild(p.cv);
        p.lab = document.createElement("div"); p.lab.className = "apn"; box.appendChild(p.lab); ap.appendChild(box); });
      // gestes
      R.addEventListener("click", function (e) { self._clic(e); });
      R.addEventListener("input", function (e) { self._saisie(e); });
      R.addEventListener("change", function (e) { self._A.enCours = null; if (e.target && (e.target.type === "range" || e.target.type === "color")) self._panneau(); });
      R.getElementById("sel").addEventListener("change", function (e) { self._A.id = e.target.value; self._A.sel = self._th().base === "standard" ? (self._A.sel && TED.COUCHES[self._A.sel] && TED.COUCHES[self._A.sel].fam.id === "igor" ? self._A.sel : null) : (self._A.sel || "trace"); self._A.msg = ""; self._tout(); });
      R.getElementById("imp").addEventListener("change", function (e) { self._importer(e); });
      this._cv.addEventListener("click", function (e) { self._toucheCarte(e); });
      this._onKey = function (e) { if (e.target && e.target.tagName === "INPUT" && e.target.type !== "range") return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? self._defaire(self._A.retablir, self._A.annuler) : self._defaire(self._A.annuler, self._A.retablir); }
        else if (e.key === "/") { e.preventDefault(); R.getElementById("q").focus(); } };
      document.addEventListener("keydown", this._onKey);
    }
    disconnectedCallback() { if (this._onKey) document.removeEventListener("keydown", this._onKey); }

    /* ---------- rendu ---------- */
    _tout() { if (!this._A) return; this._selecteur(); this._barre(); this._liste(); this._panneau(); this._dessine(); this._apercus(); this._pop();
      var m = this.shadowRoot.getElementById("msg"); if (m) m.textContent = this._A.msg || ""; }
    _selecteur() { var R = this.shadowRoot, s = R.getElementById("sel"), A = this._A;
      var opt = A.defauts.map(function (d) { return "<option value='" + d.id + "'" + (d.id === A.id ? " selected" : "") + ">" + esc(d.theme.nom) + " (départ)</option>"; })
        .concat(A.themes.map(function (e) { return "<option value='" + e.lid + "'" + (e.lid === A.id ? " selected" : "") + ">" + esc(e.theme.nom) + "</option>"; }));
      s.innerHTML = opt.join(""); }
    _barre() { var A = this._A, t = this._th(), ctr = TED.controleVariante(t, A.variante), C = TED.C;
      var pts = ["#e0372f", "#e2a94a", "#5cc28f"];
      this.shadowRoot.getElementById("tb").innerHTML =
        "<span class='nom'>" + esc(t.nom) + "</span><span class='tag'>" + (t.base === "standard" ? "base Mapbox Standard" : "style d'Igor") + (this._estDepart() ? " · départ" : "") + "</span>" +
        "<button class='ib' data-a='annuler'" + (A.annuler.length ? "" : " disabled") + ">Annuler</button>" +
        "<button class='ib' data-a='retablir'" + (A.retablir.length ? "" : " disabled") + ">Rétablir</button>" +
        "<span class='pu" + (A.variante === "nuit" ? " on" : "") + "' data-a='nuit'>Nuit</span>" +
        "<span class='pu" + (A.variante === "jour" ? " on" : "") + "' data-a='jour'>Jour</span>" +
        "<span class='pu" + (A.toucher ? " on" : "") + "' data-a='toucher'>Toucher la carte</span>" +
        "<span style='margin-left:auto'></span>" +
        "<span class='lis' data-a='lis' title='Lisible en roulant ? (avertit seulement)'><i style='background:" + pts[ctr.niveau] + "'></i>" + ["Illisible", "Limite", "Lisible"][ctr.niveau] + "</span>" +
        "<span style='color:" + (this._enLigne ? C.vert : C.sourd) + ";font-size:13px'>" + (this._enLigne ? "Enregistré" : "Hors ligne (copie locale)") + "</span>"; }
    _liste() { var A = this._A, t = this._th(), v = A.variante, R = this.shadowRoot, q = (A.recherche || "").toLowerCase(), std = t.base === "standard", C = TED.C;
      var h = "";
      TED.FAMILLES.forEach(function (f) {
        var cs = f.couches.filter(function (c) { return !q || c.nom.toLowerCase().indexOf(q) >= 0 || f.nom.toLowerCase().indexOf(q) >= 0 || (TED.MOTS_CLES[c.k] || "").indexOf(q) >= 0; });
        if (!cs.length) return;
        var ouvert = q || A.ouvertes.indexOf(f.id) >= 0, lock = std && f.id !== "igor";
        h += "<div class='fam' data-fam='" + f.id + "'><span class='chev'>" + (ouvert ? "▾" : "▸") + "</span><span class='fn' style='color:" + (f.id === "igor" ? C.rouge : C.texte) + "'>" + f.nom + "</span>" +
          (lock ? "<span class='vr'>cadenas · Standard</span>" : "<span class='nb'>" + cs.length + "</span>") + "</div>";
        if (!ouvert) return;
        cs.forEach(function (c) { var col = coulDe(t, v, c.k);
          h += "<div class='cou" + (A.sel === c.k ? " sel" : "") + (lock ? " lock" : "") + "' data-sel='" + c.k + "'><span class='pas" + (col ? "" : " vide") + "' style='background:" + (col || "transparent") + "'></span><span>" + surligne(c.nom, q) + "</span></div>"; });
      });
      R.getElementById("liste").innerHTML = h || "<div class='vide'>Aucune couche pour « " + esc(A.recherche) + " »</div>"; }
    _panneau() { var A = this._A, t = this._th(), R = this.shadowRoot, P = R.getElementById("right"), C = TED.C, pts = ["#e0372f", "#e2a94a", "#5cc28f"];
      if (A.sel === "_lis") { var ctr = TED.controleVariante(t, A.variante);
        P.innerHTML = "<div class='rt'><div><div class='rn'>Lisible en roulant ?</div><div class='rf'>variante " + A.variante + " · on avertit, on ne bascule pas</div></div></div>" +
          "<div style='padding:4px 14px'>" + ctr.controles.map(function (l) { return "<div class='chk'><i class='pt' style='background:" + pts[l.niveau] + "'></i>" + l.nom + "<span class='r'>" + (l.px != null ? TED.fr(l.px) + " px" : TED.fr(l.clarte) + " : 1" + (l.texte ? "" : " · teinte " + TED.fr(l.teinte, 2))) + "</span></div>"; }).join("") + "</div>" +
          "<div class='note " + (ctr.niveau === 2 ? "bleu" : ctr.niveau === 1 ? "ambre" : "rouge") + "'>" + (ctr.niveau === 2 ? "Rien à redire." : ctr.niveau === 1 ? "Utilisable ; en roulant, Igor pourra avertir." : "En roulant, Igor avertira que ce thème se lit mal (il ne bascule pas tout seul).") + "</div>"; return; }
      if (t.base === "standard" && (!A.sel || this._verrou(A.sel))) { P.innerHTML = this._panneauStandard(A.sel); return; }
      if (!A.sel || !TED.COUCHES[A.sel]) { P.innerHTML = "<div class='vide'>Choisissez une couche à gauche, ou touchez la carte.</div>"; return; }
      var c = TED.COUCHES[A.sel], g = c.g, col = coulDe(t, A.variante, A.sel) || "#888888";
      var h = "<div class='rt'><div><div class='rn'>" + c.nom + "</div><div class='rf'>" + c.fam.nom + " · " + TED.GENRES[g] + "</div></div></div>";
      h += "<div class='pr'><span>" + (g === "texte" ? "Couleur du texte" : g === "bati" ? "Toits" : "Couleur") + "</span><span class='coul'><input type='color' data-p='c' value='" + hx(col) + "'><code>" + col.toUpperCase() + "</code></span></div>";
      h += "<div class='pr2 nuancier'>" + TED.NUANCIER.map(function (n) { return "<i data-nu='" + n + "' style='background:" + n + "'" + (n.toLowerCase() === String(col).toLowerCase() ? " class='on'" : "") + "></i>"; }).join("") + "</div>";
      if (c.liseré || c.halo) { var sk = c.liseré || c.halo, cc = coulDe(t, A.variante, sk);
        h += "<div class='pr'><span>" + (TED.LIS_NOM[g] || "Liseré") + "</span><span class='coul'><label style='font-size:12px;color:" + C.pale + "'><input type='checkbox' data-p='sans'" + (cc ? "" : " checked") + "> aucun</label><input type='color' data-p='c2' value='" + hx(cc || "#000000") + "'></span></div>"; }
      if (c.taille && TED.BORNES[c.taille]) { var b = TED.BORNES[c.taille], val = TED.taille(t, A.variante, c.taille, b[0]), unite = c.taille === "batiments_opacite" ? "" : c.taille === "batiments_hauteur" ? "×" : "px";
        h += "<div class='pr'><span>" + (g === "texte" ? "Taille" : c.taille === "batiments_opacite" ? "Opacité" : c.taille === "batiments_hauteur" ? "Hauteur" : "Taille") + "</span><code>" + TED.fr(val) + " " + unite + "</code></div><div class='pr2'><input type='range' min='" + b[0] + "' max='" + b[1] + "' step='" + (b[1] <= 3 ? 0.1 : 0.5) + "' value='" + val + "' data-t='" + c.taille + "'></div>"; }
      if (c.hauteur && TED.BORNES[c.hauteur]) { var bh = TED.BORNES[c.hauteur], vh = TED.taille(t, A.variante, c.hauteur, 1);
        h += "<div class='pr'><span>Hauteur des volumes</span><code>× " + TED.fr(vh) + "</code></div><div class='pr2'><input type='range' min='" + bh[0] + "' max='" + bh[1] + "' step='0.1' value='" + vh + "' data-t='" + c.hauteur + "'></div>"; }
      if (c.police && t.base === "igor") { var pol = TED.police(t, A.variante, c.police, "barlow", 400);
        h += "<div class='pr'><span>Police</span><span>" + ["barlow", "rubik"].map(function (p) { return "<span class='pu" + (pol.famille === p ? " on" : "") + "' data-pol='" + p + "' style=\"font-family:'Igor " + (p === "rubik" ? "Rubik" : "Barlow") + "'\">" + (p === "rubik" ? "Rubik" : "Barlow") + "</span>"; }).join(" ") + "</span></div>";
        h += "<div class='pr'><span>Graisse</span><select data-poids>" + TED.GRAISSES.map(function (w) { return "<option value='" + w + "'" + (pol.graisse === w ? " selected" : "") + ">" + w + "</option>"; }).join("") + "</select></div>"; }
      if (c.haloPx) { var bp = TED.BORNES.halo_px, vp = TED.taille(t, A.variante, "halo_px", 1.4);
        h += "<div class='pr'><span>Épaisseur du halo</span><code>" + TED.fr(vp) + " px</code></div><div class='pr2'><input type='range' min='" + bp[0] + "' max='" + bp[1] + "' step='0.1' value='" + vp + "' data-t='halo_px'></div>"; }
      P.innerHTML = h; }
    _panneauStandard(sel) { var t = this._th(), st = t.variantes[this._A.variante].standard || {}, C = TED.C;
      var pres = [["dawn", "Aube"], ["day", "Jour"], ["dusk", "Crépuscule"], ["night", "Nuit"]], thm = [["default", "Défaut"], ["faded", "Délavé"], ["monochrome", "Mono"]];
      var h = "<div class='rt'><div><div class='rn'>Mapbox Standard</div><div class='rf'>réglé par ses propriétés</div></div></div>";
      if (sel) h += "<div class='note ambre'>« " + TED.COUCHES[sel].nom + " » est dessinée par Standard : on ne la règle pas seule. <span class='lien' data-a='copier-igor'>Copier en thème d'Igor</span></div>";
      h += "<div class='pr'><span>Éclairage</span><select data-std='lightPreset'>" + pres.map(function (p) { return "<option value='" + p[0] + "'" + (st.lightPreset === p[0] ? " selected" : "") + ">" + p[1] + "</option>"; }).join("") + "</select></div>";
      h += "<div class='pr'><span>Thème</span><select data-std='theme'>" + thm.map(function (p) { return "<option value='" + p[0] + "'" + (st.theme === p[0] ? " selected" : "") + ">" + p[1] + "</option>"; }).join("") + "</select></div>";
      [["colorRoads", "Rues et routes"], ["colorTrunks", "Grands axes"], ["colorMotorways", "Autoroutes"], ["colorWater", "Eau"], ["colorGreenspace", "Parcs"], ["colorPlaceLabels", "Noms des lieux"]].forEach(function (p) {
        h += "<div class='pr'><span>" + p[1] + "</span><span class='coul'><input type='color' data-stdc='" + p[0] + "' value='" + hx(st[p[0]] || "#888888") + "'><code>" + (st[p[0]] ? st[p[0]].toUpperCase() : "défaut") + "</code></span></div>"; });
      h += "<div class='pr'><span>Volumes 3D</span><input type='checkbox' data-std='show3dObjects'" + (st.show3dObjects ? " checked" : "") + "></div>";
      h += "<div class='note'>Le tracé, la position et les repères restent d'Igor (famille « Trajet et repères »), réglables. L'aperçu de Standard est une imitation ; le vrai rendu se voit sur le téléphone.</div>";
      return h; }
    _dessine() { var A = this._A, t = this._th(), ctx = this._cv.getContext("2d"), W = 760, H = 600;
      ctx.setTransform(2, 0, 0, 2, 0, 0); TED.dessinerCarte(ctx, W, H, TED.dessin(t, A.variante), A.vue, { hl: A.sel && TED.COUCHES[A.sel] ? A.sel : null, doigt: A.doigt });
      var ctr = TED.controleVariante(t, A.variante), pts = ["#e0372f", "#e2a94a", "#5cc28f"];
      this.shadowRoot.getElementById("badge").innerHTML = "<span class='lis'><i style='background:" + pts[ctr.niveau] + "'></i>" + ctr.mot + "</span>"; }
    _apercus() { var self = this, t = this._th();
      this._pv.forEach(function (p) { var ctx = p.cv.getContext("2d"); ctx.setTransform(2, 0, 0, 2, 0, 0);
        TED.dessinerCarte(ctx, p.w, p.h, TED.dessin(t, p.v), p.vue, {});
        var ctr = TED.controleVariante(t, p.v);
        p.lab.innerHTML = p.nom + (p.roulant && ctr.niveau === 0 ? "<em>illisible en roulant : Igor avertira</em>" : "<em>&nbsp;</em>"); }); }
    _pop() { var A = this._A, R = this.shadowRoot, p = R.getElementById("pop"); if (!A.sous || !A.doigt) { p.innerHTML = ""; return; } var t = this._th(), v = A.variante;
      p.innerHTML = "<div class='pop' style='left:" + Math.min(A.doigt[0] + 16, 500) + "px;top:" + Math.min(A.doigt[1] + 10, 380) + "px'><div class='ph'>Sous votre doigt, de haut en bas</div>" +
        A.sous.slice(0, 6).map(function (k) { var col = coulDe(t, v, k); return "<div class='po" + (k === A.sel ? " on" : "") + "' data-sel='" + k + "'><span class='pas" + (col ? "" : " vide") + "' style='background:" + (col || "transparent") + "'></span>" + TED.COUCHES[k].nom + "<span style='margin-left:auto;color:" + TED.C.sourd + ";font-size:12px'>" + TED.COUCHES[k].fam.nom + "</span></div>"; }).join("") + "</div>"; }

    /* ---------- gestes ---------- */
    _clic(e) { var A = this._A, self = this, el = e.target;
      var a = el.closest("[data-a]"), fam = el.closest("[data-fam]"), sel = el.closest("[data-sel]"), nu = el.closest("[data-nu]"), pol = el.closest("[data-pol]");
      if (a) { var k = a.dataset.a; A.msg = "";
        if (k === "annuler") return this._defaire(A.annuler, A.retablir);
        if (k === "retablir") return this._defaire(A.retablir, A.annuler);
        if (k === "nuit" || k === "jour") { A.variante = k; return this._tout(); }
        if (k === "toucher") { A.toucher = !A.toucher; if (!A.toucher) { A.doigt = null; A.sous = null; } return this._tout(); }
        if (k === "lis") { A.sel = "_lis"; return this._tout(); }
        if (k === "copier") return this._copier();
        if (k === "renommer") return this._renommer();
        if (k === "supprimer") return this._supprimer();
        if (k === "exporter") return this._exporter();
        if (k === "copier-igor") return this._copierEnIgor();
        return; }
      var z = el.closest("[data-z]"); if (z) { var zk = z.dataset.z; if (zk === "plus") A.vue.z = Math.min(17.5, A.vue.z + 0.5); else if (zk === "moins") A.vue.z = Math.max(12.5, A.vue.z - 0.5); else A.vue.incl = A.vue.incl ? 0 : 1; return this._tout(); }
      if (nu && A.sel && this._cibleCouleur(A.sel)) { this._avant("couleur de « " + TED.COUCHES[A.sel].nom + " »"); var c = this._cibleCouleur(A.sel); c.o[c.f] = nu.dataset.nu; this._planifierSauve(); return this._tout(); }
      if (pol && A.sel && TED.COUCHES[A.sel] && TED.COUCHES[A.sel].police) { var pc = this._ciblePolice(TED.COUCHES[A.sel].police); if (!pc) return; this._avant("police de « " + TED.COUCHES[A.sel].nom + " »"); pc.famille = pol.dataset.pol; this._planifierSauve(); return this._tout(); }
      if (fam) { var id = fam.dataset.fam; A.ouvertes = A.ouvertes.indexOf(id) >= 0 ? A.ouvertes.filter(function (f) { return f !== id; }) : A.ouvertes.concat([id]); return this._tout(); }
      if (sel) { var sk = sel.dataset.sel; A.sel = sk; if (TED.COUCHES[sk] && A.ouvertes.indexOf(TED.COUCHES[sk].fam.id) < 0) A.ouvertes.push(TED.COUCHES[sk].fam.id); return this._tout(); } }
    _saisie(e) { var A = this._A, t = this._th(), el = e.target, d = el.dataset;
      if (el.id === "q") { A.recherche = el.value; return this._liste(); }
      if (d.std != null || d.stdc != null) { if (t.base !== "standard") return; var quoi = d.std ? "réglage « " + d.std + " »" : d.stdc; if (A.enCours !== quoi) { this._avant(quoi); A.enCours = quoi; }
        var st = this._th().variantes[A.variante].standard; if (d.std) st[d.std] = el.type === "checkbox" ? el.checked : el.value; else st[d.stdc] = el.value;
        this._planifierSauve(); this._dessine(); this._apercus(); this._barre(); if (el.type !== "range" && el.type !== "color") this._panneau(); return; }
      if (!A.sel || !TED.COUCHES[A.sel]) return;
      if (d.poids != null) { var pc = this._ciblePolice(TED.COUCHES[A.sel].police); if (!pc) return; this._avant("graisse de « " + TED.COUCHES[A.sel].nom + " »"); pc.graisse = +el.value; this._planifierSauve(); return this._tout(); }
      if (d.t != null) { var ct = this._cibleTaille(d.t); if (!ct) return; var quoi = "taille de « " + TED.COUCHES[A.sel].nom + " »"; if (A.enCours !== quoi) { this._avant(quoi); A.enCours = quoi; } ct.o[ct.f] = +el.value; this._planifierSauve(); this._dessine(); this._apercus(); this._barre(); this._panneau(); return; }
      var cc = this._cibleCouleur(A.sel); if (d.p === "c") { if (!cc) return; var q = "couleur de « " + TED.COUCHES[A.sel].nom + " »"; if (A.enCours !== q) { this._avant(q); A.enCours = q; } cc.o[cc.f] = el.value; this._planifierSauve(); this._dessine(); this._apercus(); this._barre(); this._liste(); return; }
      if (d.p === "c2" || d.p === "sans") { var c = TED.COUCHES[A.sel], sk = c.liseré || c.halo; if (!sk) return; var c2 = this._cibleCouleur(sk); if (!c2) return;
        var q2 = "liseré de « " + c.nom + " »"; if (A.enCours !== q2) { this._avant(q2); A.enCours = q2; }
        if (d.p === "sans") { if (el.checked) delete c2.o[c2.f]; else c2.o[c2.f] = "#000000"; this._tout(); } else { c2.o[c2.f] = el.value; this._dessine(); this._apercus(); this._barre(); } this._planifierSauve(); return; } }
    _toucheCarte(e) { var A = this._A; if (!A.toucher) return; var b = this._cv.getBoundingClientRect(), W = 760, H = 600;
      var x = (e.clientX - b.left) * W / b.width, y = (e.clientY - b.top) * H / b.height;
      A.doigt = [x, y]; A.sous = TED.sousLeDoigt(this._th(), A.variante, W, H, A.vue, x, y); if (A.sous.length) { A.sel = A.sous[0]; if (TED.COUCHES[A.sel] && A.ouvertes.indexOf(TED.COUCHES[A.sel].fam.id) < 0) A.ouvertes.push(TED.COUCHES[A.sel].fam.id); } this._tout(); }

    _copier() { var t = TED.copie(this._th()), lid = "loc" + Date.now().toString(36); t.nom = (t.nom + " (copie)").slice(0, 60);
      this._A.themes.push({ lid: lid, sid: null, theme: t }); this._A.id = lid; this._A.msg = "Copie créée."; this._planifierSauve(); this._tout(); }
    _renommer() { if (this._estDepart()) { this._copier(); } var e = this._entry(); if (!e) return; var n = (window.prompt ? window.prompt("Nom du thème", e.theme.nom) : null); if (n == null) return; n = String(n).trim().slice(0, 60); if (!n) return; e.theme.nom = n; this._planifierSauve(); this._tout(); }
    _supprimer() { var A = this._A; if (this._estDepart()) { A.msg = "Un thème de départ ne se supprime pas."; this._tout(); return; } var e = this._entry(); if (!e) return;
      var self = this; if (e.sid && this._enLigne) this._geo("DELETE", "/" + e.sid).catch(function () {});
      A.themes = A.themes.filter(function (x) { return x.lid !== e.lid; }); A.id = "depart:igor"; A.sel = "trace"; A.annuler = []; A.retablir = []; A.msg = "Thème supprimé."; this._tout(); }
    _copierEnIgor() { var A = this._A, t = this._th(); if (t.base !== "standard") return; var self = this;
      var fab = function (vn) { var fond = standardFondPub(t, vn), ov = t.variantes[vn].igor; var couleurs = Object.assign({}, fond, ov.couleurs);
        return { couleurs: couleurs, tailles: Object.assign({ batiments_opacite: 0.9, batiments_hauteur: 1, nom_ville: 22, nom_quartier: 13, nom_eau: 13, nom_region: 20, halo_px: 1.4 }, ov.tailles), polices: { noms_villes: { famille: "barlow", graisse: 700 }, noms_quartiers: { famille: "rubik", graisse: 500 }, noms_eau: { famille: "rubik", graisse: 300 }, noms_vert: { famille: "rubik", graisse: 400 }, noms_region: { famille: "rubik", graisse: 300 } } }; };
      var neuf = { v: 1, nom: (t.nom + " (en Igor)").slice(0, 60), base: "igor", variantes: { nuit: fab("nuit"), jour: fab("jour") } };
      var ver = TED.verifierTheme(neuf); var lid = "loc" + Date.now().toString(36); this._A.themes.push({ lid: lid, sid: null, theme: ver.theme }); this._A.id = lid; this._A.sel = "major"; this._A.msg = "Copié en thème d'Igor : réglable couche par couche."; this._planifierSauve(); this._tout(); }
    _exporter() { var t = this._th(); var blob = new Blob([JSON.stringify(t, null, 1)], { type: "application/json" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = String(t.nom).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".igor-theme.json"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); }
    _importer(e) { var self = this, f = e.target.files && e.target.files[0]; if (!f) return;
      f.text().then(function (txt) { var brut = JSON.parse(txt); var r = TED.verifierTheme(brut); var lid = "loc" + Date.now().toString(36);
        self._A.themes.push({ lid: lid, sid: null, theme: r.theme }); self._A.id = lid; self._A.sel = r.theme.base === "standard" ? null : "trace";
        self._A.msg = "Importé : « " + r.theme.nom + " »" + (r.notices.length ? ", " + r.notices.length + " élément(s) inconnu(s) ignoré(s)" : "") + "."; self._planifierSauve(); self._tout(); })
        .catch(function (err) { self._A.msg = "Refusé : " + (err && err.message ? err.message : "fichier illisible"); var m = self.shadowRoot.getElementById("msg"); if (m) m.textContent = self._A.msg; });
      e.target.value = ""; }

    // pour les essais : touche la carte sur un grand axe, recolore, annule.
    essai() { var A = this._A, W = 760, H = 600; A.id = "depart:igor"; A.sel = "major"; A.variante = "nuit";
      var a4 = TED.MONDE.n(4, 3), a7 = TED.MONDE.n(7, 3), p = TED.projecteur(W, H, A.vue).P([(a4[0] + a7[0]) / 2, (a4[1] + a7[1]) / 2]);
      var sous = TED.sousLeDoigt(this._th(), "nuit", W, H, A.vue, p[0], p[1]);
      this._avant("couleur"); var c = this._cibleCouleur("major"); c.o[c.f] = "#ff00ff"; var apres = coulDe(this._th(), "nuit", "major");
      this._defaire(A.annuler, A.retablir); var remis = coulDe(this._th(), "nuit", "major");
      return { sous: sous.slice(0, 3), copie: this._A.id.indexOf("loc") === 0, apres: apres, remis: remis }; }
  }
  // utilitaires de rendu (portée du module des cartes)
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function hx(c) { c = String(c); if (/^#[0-9a-f]{6}$/i.test(c)) return c; var m = TED.couleurOk(c); if (m && /^#[0-9a-f]{6}$/i.test(m)) return m; return "#888888"; }
  function surligne(t, q) { if (!q) return esc(t); var i = t.toLowerCase().indexOf(q); return i < 0 ? esc(t) : esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length)); }
  function coulDe(theme, variante, k) { return TED.coul(theme, variante, k); }
  function standardFondPub(theme, variante) { var S = TED.dessin(theme, variante); return { earth: S.sol.c, bg: S.sol.c, urban: S.urbain.c, field: S.activite.c, water: S.eau.c, water2: S.rivieres.c, park: S.parcs.c, grass: S.parcs.c, wood: S.bois.c, hw: S.autoroutes.c, hwcase: S.autoroutes.c2 || S.autoroutes.c, major: S.axes.c, case: S.axes.c2 || S.axes.c, minor: S.rues.c, path: S.chemins.c, bld: S.bati.c, bld2: S.bati.c2 || S.bati.c, city: S["noms-villes"].c, cityhalo: S["noms-villes"].c2 || "#000000", quarter: S["noms-quartiers"].c, region: S["noms-region"].c, wlabel: S["noms-eau"].c, glabel: S["noms-vert"].c, halo: S["noms-quartiers"].c2 || "#000000", rail: S.rail.c, border: S.limites.c }; }
