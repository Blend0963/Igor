// Le fond de carte d'Igor : le quartier autour d'un point, peint ici aux couleurs d'Igor. Il arrive du service en
// MÈTRES depuis ce point (x vers l'est, y vers le sud) : aucune tuile, aucune image, aucune adresse, aucun réseau.
// Le même fichier pour la fenêtre « Maison » (page/) et pour les pages (page/pages/) : un essai compare.
window.IgorFond = (function () {
  "use strict";
  var EAU = "#223540", VERT = "#2b372c", BATI = "#373736", RUE = ["#7a6440", "#5f594f", "#4c4a47", "#3d3c3a", "#3d3c3a"], NOM = "#b9b5ac", BORD = "#232322";
  var LARGE = [13, 11, 8, 2.6, 2], PRES = .12;      // la largeur d'une rue en mètres, par classe ; en deçà de PRES, un point est derrière l'œil

  // Une vue : (x, y) en mètres -> [px, py, w], w = 1 au centre et plus petit quand on s'approche de l'œil.
  function plate(l, h, parMetre) { return function (x, y) { return [l / 2 + x * parMetre, h / 2 + y * parMetre, 1]; }; }
  // La vue de la maquette, retrouvée depuis quatre points du sol (`ecran` rend 0..1) : une seule division par point ensuite.
  function penchee(ecran, cx, cy, parMetre, l, h) {
    var d = 40, p = [[-d, -d], [d, -d], [d, d], [-d, d]], m = [], k;
    p.forEach(function (q) {
      var e = ecran(cx + q[0] * parMetre, cy + q[1] * parMetre, 0), X = e[0] * l, Y = e[1] * h;
      m.push([q[0], q[1], 1, 0, 0, 0, -q[0] * X, -q[1] * X, X], [0, 0, 0, q[0], q[1], 1, -q[0] * Y, -q[1] * Y, Y]);
    });
    for (var i = 0; i < 8; i++) {
      var haut = i;
      for (k = i + 1; k < 8; k++) if (Math.abs(m[k][i]) > Math.abs(m[haut][i])) haut = k;
      var t = m[i]; m[i] = m[haut]; m[haut] = t;
      if (!(Math.abs(m[i][i]) > 1e-9)) return null;
      for (k = 0; k < 8; k++) if (k !== i) { var f = m[k][i] / m[i][i]; for (var j = i; j < 9; j++) m[k][j] -= f * m[i][j]; }
    }
    var r = m.map(function (x, n) { return x[8] / x[n]; });
    return function (x, y) { var w = r[6] * x + r[7] * y + 1; return [(r[0] * x + r[1] * y + r[2]) / w, (r[3] * x + r[4] * y + r[5]) / w, w]; };
  }
  function coupe(ax, ay, aw, bx, by, bw) { var t = (PRES - aw) / (bw - aw); return [ax + (bx - ax) * t, ay + (by - ay) * t]; }
  // Un contour, coupé là où il passe derrière l'œil.
  function contour(g, vue, s) {
    var n = s.length, x0 = s[n - 2], y0 = s[n - 1], w0 = vue(x0, y0)[2], deja = false, c, q;
    function va(p) { if (deja) g.lineTo(p[0], p[1]); else { g.moveTo(p[0], p[1]); deja = true; } }
    for (var i = 0; i < n; i += 2) {
      q = vue(s[i], s[i + 1]);
      if ((q[2] < PRES) !== (w0 < PRES)) { c = coupe(x0, y0, w0, s[i], s[i + 1], q[2]); va(vue(c[0], c[1])); }
      if (q[2] >= PRES) va(q);
      x0 = s[i]; y0 = s[i + 1]; w0 = q[2];
    }
    if (deja) g.closePath();
  }
  // Ce qui est tout entier d'un même côté du cadre n'est pas peint.
  function visible(vue, s, l, h) {
    var g = true, d = true, a = true, b = true;
    for (var i = 0; i < s.length; i += 2) {
      var p = vue(s[i], s[i + 1]);
      if (p[2] < PRES) return true;
      if (p[0] >= -20) g = false; if (p[0] <= l + 20) d = false; if (p[1] >= -20) a = false; if (p[1] <= h + 20) b = false;
      if (!g && !d && !a && !b) return true;
    }
    return !(g || d || a || b);
  }
  function emplir(g, vue, formes, teinte, l, h) {
    g.fillStyle = teinte; g.beginPath();
    formes.forEach(function (anneaux) { if (visible(vue, anneaux[0], l, h)) anneaux.forEach(function (s) { contour(g, vue, s); }); });
    g.fill("nonzero");        // un trou tourne à l'envers ; une forme présente dans deux tuiles voisines ne s'annule pas
  }
  function rues(g, vue, routes, parMetre, l, h) {
    g.lineCap = "round"; g.lineJoin = "round";
    for (var c = 4; c >= 0; c--) {
      // La largeur suit la distance, comme le sol ; les morceaux de même largeur partent d'un seul trait.
      var lots = {};
      routes.forEach(function (r) {
        if (r.c !== c || !visible(vue, r.p, l, h)) return;
        var a = vue(r.p[0], r.p[1]);
        for (var i = 2; i + 1 < r.p.length; i += 2) {
          var b = vue(r.p[i], r.p[i + 1]);
          if (a[2] >= PRES && b[2] >= PRES) { var k = Math.max(1, Math.round(LARGE[c] * parMetre * 4 / (a[2] + b[2]))); (lots[k] = lots[k] || []).push(a, b); }
          a = b;
        }
      });
      g.strokeStyle = RUE[c];
      Object.keys(lots).forEach(function (k) {
        g.lineWidth = k / 2; g.beginPath();
        for (var i = 0, t = lots[k], d = null; i < t.length; i += 2) { if (t[i] !== d) g.moveTo(t[i][0], t[i][1]); d = t[i + 1]; g.lineTo(d[0], d[1]); }
        g.stroke();
      });
    }
  }
  // Les noms des rues : au milieu de leur plus long morceau, une fois chacun, jamais l'un sur l'autre.
  function noms(g, vue, routes, l, h, echelle) {
    var mieux = {}, poses = [];
    routes.forEach(function (r) {
      if (!r.n) return;
      for (var i = 0; i + 3 < r.p.length; i += 2) {
        var a = vue(r.p[i], r.p[i + 1]), b = vue(r.p[i + 2], r.p[i + 3]), t = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
        if (x < 0 || y < 0 || x > l || y > h) continue;
        var cle = "n" + r.n;
        if (!mieux[cle] || t > mieux[cle].t) mieux[cle] = { t: t, x: x, y: y, c: r.c, n: r.n, a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      }
    });
    g.font = "500 " + 12 * echelle + "px Barlow, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 4 * echelle; g.strokeStyle = BORD; g.fillStyle = NOM;
    Object.keys(mieux).map(function (k) { return mieux[k]; }).sort(function (a, b) { return a.c - b.c || b.t - a.t; }).forEach(function (m) {
      var r = g.measureText(m.n).width / 2 + 8 * echelle, angle = m.a;
      if (m.t < r * .9 || poses.length >= 40) return;
      if (Math.hypot(m.x - l / 2, m.y - h / 2) < r + 26 * echelle || poses.some(function (p) { return Math.hypot(p.x - m.x, p.y - m.y) < p.r + r; })) return;
      poses.push({ x: m.x, y: m.y, r: r });
      if (angle > Math.PI / 2) angle -= Math.PI; else if (angle < -Math.PI / 2) angle += Math.PI;
      g.save(); g.translate(m.x, m.y); g.rotate(angle); g.strokeText(m.n, 0, 0); g.fillText(m.n, 0, 0); g.restore();
    });
  }
  function taille(toile, echelle) {
    var l = Math.round(toile.clientWidth * echelle), h = Math.round(toile.clientHeight * echelle);
    if (toile.width !== l || toile.height !== h) { toile.width = l; toile.height = h; }
    return [l, h];
  }
  // `o` : ecran, x, y, parMetre (sous la maquette), ou metres (la largeur montrée, à plat), noms, precision (mètres).
  function peindre(toile, fond, o) {
    var echelle = Math.min(2, window.devicePixelRatio || 1), t = taille(toile, echelle), l = t[0], h = t[1], g = toile.getContext("2d");
    if (!g || !l || !h) return false;
    // La même vue, déjà peinte (une lampe qui change, par exemple) : rien à refaire.
    if (o.ecran && fond) {
      var cle = [l, h].concat(o.ecran(o.x, o.y, 0), o.ecran(o.x + 100, o.y, 0), o.ecran(o.x, o.y + 100, 0), o.ecran(o.x + 100, o.y + 100, 0)).map(function (v) { return v.toFixed(5); }).join();
      if (toile.peinte === fond && toile.vue === cle) return true;
      toile.peinte = fond; toile.vue = cle;
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, l, h);
    if (!fond) return false;
    var parMetre = o.ecran ? 1 : Math.max(l, h) / o.metres, vue = o.ecran ? penchee(o.ecran, o.x, o.y, o.parMetre, l, h) : plate(l, h, parMetre);
    if (!vue) return false;
    if (o.ecran) { var a = vue(-1, 0), b = vue(1, 0), c = vue(0, -1), d = vue(0, 1); parMetre = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(d[0] - c[0], d[1] - c[1])) / 2; }
    emplir(g, vue, fond.vert, VERT, l, h); emplir(g, vue, fond.eau, EAU, l, h); emplir(g, vue, fond.bati, BATI, l, h);
    rues(g, vue, fond.routes, parMetre, l, h);
    if (o.noms) noms(g, vue, fond.routes, l, h, echelle);
    // Le bord se fond dans la fenêtre : ni cadre, ni coupure nette.
    var f = o.ecran ? .62 : .72, ombre = g.createRadialGradient(0, 0, .35, 0, 0, 1);
    ombre.addColorStop(0, "#000"); ombre.addColorStop(1, "transparent");
    g.globalCompositeOperation = "destination-in"; g.save(); g.translate(l / 2, h / 2); g.scale(l * f, h * f); g.fillStyle = ombre; g.fillRect(-2, -2, 4, 4); g.restore();
    g.globalCompositeOperation = "source-over";
    if (o.precision > 0) { g.beginPath(); g.arc(l / 2, h / 2, Math.min(o.precision * parMetre, l), 0, 2 * Math.PI); g.fillStyle = "rgba(226, 169, 74, .16)"; g.fill(); }
    return true;
  }
  // Ce qui arrive du pont, relu : la forme suffit, le service a déjà tout borné.
  function propre(f) { return f && typeof f === "object" && ["eau", "vert", "bati", "routes"].every(function (k) { return Array.isArray(f[k]); }) ? f : null; }
  return { peindre: peindre, propre: propre };
})();
