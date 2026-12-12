  // ----- croquis 78 et 85 : les flèches de manœuvre et les voies d'Igor -----
  // Une seule famille, dessinée par Igor, la même sur l'autoradio, le téléphone et le site : la copie en SVG de
  // `commun/guidage/Fleches.kt` et `FormePleine.kt` (igor-android). Changer l'une, c'est changer l'autre.
  //
  //   - Une flèche = UNE seule forme fermée (trait + tête, calculée une fois : le contour du trait échantillonné,
  //     puis la tête), remplie d'une couleur opaque ; le liseré (couleur de la tuile) est le contour de la même forme.
  //   - Manœuvre : grille 48 × 48. Chemin : trait 6,5, tête 13 × 19, liseré de 3 ; route quittée : trait 3,5
  //     (#57524B). « À gauche » = miroir exact de « à droite ».
  //   - Sortie et insertion (croquis 125) : la version simple, deux bords gris de 3, sans pointillé.
  //   - Rond-point (croquis 125, Ra) : un petit anneau de rayon 7,5 poussé à l'opposé de la sortie, de petites
  //     branches grises ; entrée par le bas, sortie à son angle réel, entière, trait 6,5 et tête 13 × 19 comme les
  //     virages, raccourcie tant qu'elle sortirait de la tuile ou toucherait la pastille ; le numéro dans une pastille
  //     au coin haut opposé à la sortie (hors de la grille). Au demi-tour, et pour une sortie presque en face de
  //     l'entrée, l'entrée et la sortie s'écartent.
  //   - Péage (croquis 125, Pb) : la flèche tout droit et une pastille « € », la même que celle du rond-point.
  //   - Sous 28 px : le chemin seul, trait 8 (le rond-point garde son anneau et sa pastille).
  //   - Voie : grille 32 × 36, pied commun (16, 35), trait 4,4, tête 8 × 14, vrai bras horizontal pour les virages ;
  //     barre : case w = clamp(L / n, 20, 40), hauteur 1,2 w ; trop de voies, les conseillées ± 1 et des compteurs
  //     « ‹ n » / « n › ». Rien n'est coupé. Voie grisée : #77716A opaque ; conseillée : fond opaque (#2B3C3D pour le
  //     cyan) et filet de 3.
  //
  // Sûreté : rien de ce qui est dessiné ne vient d'un texte reçu. Un pictogramme est lu dans une liste fermée, un
  // rang et un angle sont des entiers bornés, une voie n'a que les lettres s a l c u b r d ; le seul texte écrit
  // dans un SVG est un nombre entier ou le « € » du péage (écrit par le code).
  var FLECHES_NOUVEAUX = ["tout-droit", "leger-gauche", "leger-droite", "tourner-gauche", "tourner-droite", "fort-gauche", "fort-droite", "demi-tour",
    "sortie-gauche", "sortie-droite", "insertion-gauche", "insertion-droite", "fourche-gauche", "fourche-droite", "fin-de-voie",
    "depart", "arrivee", "arrivee-gauche", "arrivee-droite", "etape", "peage", "ferry", "rond-point"];
  // Les noms d'avant (Material Design Icons), toujours lus, et leur dessin d'aujourd'hui.
  var FLECHES_ANCIENS = { "arrow-up": "tout-droit", "arrow-left-top": "tourner-gauche", "arrow-right-top": "tourner-droite",
    "arrow-top-left": "leger-gauche", "arrow-top-right": "leger-droite", "arrow-left-bottom": "fort-gauche", "arrow-right-bottom": "fort-droite",
    "arrow-u-left-top": "demi-tour", "rotate-left": "rond-point", "call-split": "fourche-droite", "call-merge": "insertion-droite",
    "navigation-variant": "depart", "flag-checkered": "arrivee", "ferry": "ferry", "bus-clock": "tout-droit", "flag-variant": "etape" };
  var FLECHE_ENCRE = { ctx: "#57524B", clair: "#8A847A", arrivee: "#5CC28F", etape: "#B48CE0", nuit: "#131211", eau: "#6CC4F5" };

  // Un pictogramme écrit « nom », « nom:rang » ou « nom:rang:angle » (« rond-point:3:45 »), avec ou sans « mdi: » /
  // « igor: » devant, ou un ancien nom → { nom, rang, angle } ; null pour tout le reste (pas une manœuvre).
  function flecheLire(code) {
    var m = /^(?:mdi:|igor:)?([a-z-]{2,24})(?::(\d{1,2}))?(?::(-?\d{1,3}))?$/.exec(String(code == null ? "" : code));
    if (!m) return null;
    var nom = FLECHES_NOUVEAUX.indexOf(m[1]) >= 0 ? m[1] : Object.prototype.hasOwnProperty.call(FLECHES_ANCIENS, m[1]) ? FLECHES_ANCIENS[m[1]] : null;
    if (!nom) return null;
    var rang = m[2] != null ? Number(m[2]) : null, angle = m[3] != null ? Number(m[3]) : null;
    return { nom: nom, rang: rang >= 1 && rang <= 12 ? rang : null, angle: angle != null && Math.abs(angle) <= 360 ? angle : null };
  }
  // Le code d'un pictogramme (le contraire de flecheLire) : « nom », ou « nom:rang:angle » (rang 0 : inconnu) ; un
  // nom inconnu donne « tout-droit ».
  function flecheCode(nom, rang, angle) {
    var l = flecheLire(nom), n = l ? l.nom : "tout-droit", r = Math.round(Number(rang)), a = Math.round(Number(angle));
    var okR = rang != null && r >= 1 && r <= 12, okA = angle != null && isFinite(a) && Math.abs(a) <= 360;
    return !okR && !okA ? n : n + ":" + (okR ? r : 0) + (okA ? ":" + a : "");
  }
  function flecheR(v) { var r = Math.round(v * 100) / 100; return String(r === 0 ? 0 : r); }
  // Un axe SVG absolu (M L H V Q C A) lu en une ligne brisée fine : { x: [], y: [], c: [longueurs cumulées] }.
  function flecheAxe(d) {
    var j = String(d).match(/[MLHVQCAZmlhvqcaz]|-?\d*\.?\d+(?:e-?\d+)?/g) || [], X = [], Y = [], x = 0, y = 0, i = 0, cmd = "M";
    var n = function () { return Number(j[i++]); };
    var add = function (px, py) { if (X.length && Math.abs(X[X.length - 1] - px) < 1e-9 && Math.abs(Y[Y.length - 1] - py) < 1e-9) return; X.push(px); Y.push(py); };
    while (i < j.length) {
      var t = j[i];
      if (/[A-Za-z]/.test(t)) { cmd = t.toUpperCase(); i++; if (cmd === "Z") continue; }
      if (cmd === "M" || cmd === "L") { x = n(); y = n(); add(x, y); }
      else if (cmd === "H") { x = n(); add(x, y); }
      else if (cmd === "V") { y = n(); add(x, y); }
      else if (cmd === "Q") {
        var q1 = n(), q2 = n(), q3 = n(), q4 = n();
        for (var k = 1; k <= 32; k++) { var u = k / 32, v = 1 - u; add(v * v * x + 2 * v * u * q1 + u * u * q3, v * v * y + 2 * v * u * q2 + u * u * q4); }
        x = q3; y = q4;
      } else if (cmd === "C") {
        var c1 = n(), c2 = n(), c3 = n(), c4 = n(), c5 = n(), c6 = n();
        for (var k2 = 1; k2 <= 48; k2++) { var u2 = k2 / 48, v2 = 1 - u2; add(v2 * v2 * v2 * x + 3 * v2 * v2 * u2 * c1 + 3 * v2 * u2 * u2 * c3 + u2 * u2 * u2 * c5, v2 * v2 * v2 * y + 3 * v2 * v2 * u2 * c2 + 3 * v2 * u2 * u2 * c4 + u2 * u2 * u2 * c6); }
        x = c5; y = c6;
      } else if (cmd === "A") {
        var rx = Math.abs(n()), ry = Math.abs(n()), rot = n(), grand = n() !== 0, sens = n() !== 0, x2 = n(), y2 = n();
        flecheArc(x, y, rx, ry, rot, grand, sens, x2, y2, add);
        x = x2; y = y2;
      } else break;
    }
    if (X.length === 1) { X.push(X[0]); Y.push(Y[0]); }
    var C = [0];
    for (var m = 1; m < X.length; m++) C.push(C[m - 1] + Math.hypot(X[m] - X[m - 1], Y[m] - Y[m - 1]));
    return { x: X, y: Y, c: C };
  }
  // Un arc elliptique SVG en petits segments (paramétrage par le centre, SVG F.6.5).
  function flecheArc(x1, y1, rx, ry, rotDeg, grand, sens, x2, y2, f) {
    if (rx < 1e-9 || ry < 1e-9) { f(x2, y2); return; }
    var phi = rotDeg * Math.PI / 180, cp = Math.cos(phi), sp = Math.sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    var x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy, lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry);
    if (lam > 1) { var sq = Math.sqrt(lam); rx *= sq; ry *= sq; }
    var num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    var co = Math.sqrt(Math.max(0, num / den)); if (grand === sens) co = -co;
    var cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx, cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
    var ang = function (ux, uy, vx, vy) { var a = Math.acos(Math.min(1, Math.max(-1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))))); return ux * vy - uy * vx < 0 ? -a : a; };
    var t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry), dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!sens && dt > 0) dt -= 2 * Math.PI; else if (sens && dt < 0) dt += 2 * Math.PI;
    var k = Math.max(4, Math.ceil(Math.abs(dt) / (Math.PI / 64)));
    for (var i = 1; i <= k; i++) {
      var t = t1 + dt * i / k, ex = rx * Math.cos(t), ey = ry * Math.sin(t);
      f(i === k ? x2 : cp * ex - sp * ey + cx, i === k ? y2 : sp * ex + cp * ey + cy);
    }
  }
  function flecheAxePoint(a, l) {
    var L = a.c[a.c.length - 1], v = Math.min(L, Math.max(0, l)), lo = 0, hi = a.c.length - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (a.c[m] <= v) lo = m; else hi = m; }
    var seg = a.c[hi] - a.c[lo], t = seg <= 0 ? 0 : (v - a.c[lo]) / seg;
    return [a.x[lo] + (a.x[hi] - a.x[lo]) * t, a.y[lo] + (a.y[hi] - a.y[lo]) * t];
  }
  // LA règle du croquis 85 : la forme fermée d'une flèche (axe d du pied à la pointe, trait s, tête hl de long et
  // lt de large ; pied plat). Les points : bord gauche, coin gauche de la tête, pointe, coin droit, bord droit.
  // Calculée une fois par dessin, puis gardée.
  var FLECHE_FORMES = {};
  function flecheForme(d, s, hl, lt) {
    var cle = d + "|" + s + "|" + hl + "|" + lt;
    if (Object.prototype.hasOwnProperty.call(FLECHE_FORMES, cle)) return FLECHE_FORMES[cle];
    var a = flecheAxe(d), L = a.c[a.c.length - 1], Lb = Math.max(0.01, L - hl), n = Math.max(6, Math.ceil(Lb / 0.4)), P = [];
    for (var i = 0; i <= n; i++) P.push(flecheAxePoint(a, Lb * i / n));
    var tip = flecheAxePoint(a, L), h = s / 2, hw = lt / 2, G = [], D = [];
    P.forEach(function (q, i) {
      var p0 = P[Math.max(0, i - 1)], p1 = P[Math.min(n, i + 1)], ux = p1[0] - p0[0], uy = p1[1] - p0[1], ul = Math.hypot(ux, uy) || 1;
      ux /= ul; uy /= ul;
      G.push([q[0] - uy * h, q[1] + ux * h]); D.push([q[0] + uy * h, q[1] - ux * h]);
    });
    var b = P[n], vx = tip[0] - b[0], vy = tip[1] - b[1], vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
    var out = G.concat([[b[0] - vy * hw, b[1] + vx * hw], tip, [b[0] + vy * hw, b[1] - vx * hw]], D.reverse());
    return (FLECHE_FORMES[cle] = "M" + out.map(function (q) { return flecheR(q[0]) + " " + flecheR(q[1]); }).join("L") + "Z");
  }
  // Une tortue : un axe de droites et d'arcs (y vers le bas, cap -90 = vers le haut, angle > 0 : à droite).
  function flecheTortue(x, y) {
    var cap = -90, d = "M" + flecheR(x) + " " + flecheR(y), o = {
      av: function (l) { var t = cap * Math.PI / 180; x += l * Math.cos(t); y += l * Math.sin(t); d += "L" + flecheR(x) + " " + flecheR(y); return o; },
      vire: function (r, a) {
        var s = a > 0 ? 1 : -1, t = cap * Math.PI / 180, cx = x + r * Math.cos(t + s * Math.PI / 2), cy = y + r * Math.sin(t + s * Math.PI / 2);
        var p1 = Math.atan2(y - cy, x - cx) + a * Math.PI / 180;
        x = cx + r * Math.cos(p1); y = cy + r * Math.sin(p1); cap += a;
        d += "A" + flecheR(r) + " " + flecheR(r) + " 0 " + (Math.abs(a) > 180 ? 1 : 0) + " " + (a > 0 ? 1 : 0) + " " + flecheR(x) + " " + flecheR(y); return o;
      },
      get d() { return d; }
    };
    return o;
  }
  var FLECHE_TRAIT = 6.5, FLECHE_TETE = 13, FLECHE_TETE_L = 19, FLECHE_LISERE = 3, FLECHE_TRAIT_SIMPLE = 8;
  // Une flèche pleine : { t: "fleche", d: sa forme fermée, axe, e, lis (liseré) }.
  function flecheFleche(axe, s, hl, lt, lis, e) { return { t: "fleche", d: flecheForme(axe, s, hl, lt), axe: axe, e: e || "chemin", lis: lis || 0, s: s, hl: hl, lt: lt }; }
  var FLECHE_CATALOGUE = {
    droit: { d: flecheTortue(24, 45).av(41).d },
    leger: { ctx: "M19 30V4", d: flecheTortue(19, 45).av(15).vire(10, 45).av(25.5).d },
    tourner: { ctx: "M17 4V28M4 19H17", d: flecheTortue(17, 45).av(17).vire(9, 90).av(18).d },
    fort: { ctx: "M15 4V22", d: flecheTortue(15, 45).av(23).vire(8, 135).av(15).d },
    demitour: { d: flecheTortue(32, 45).av(21).vire(8, -180).av(18).d, gauche: true },
    // La sortie et l'insertion simples (croquis 125) : deux bords gris fins, sans pointillé.
    sortie: { ctx: "M12 4V44M24 31V4", ctxL: 3, d: flecheTortue(22, 45).av(13).vire(14, 40).av(23).d },
    insertion: { ctx: "M16 4V44M30 4V28", ctxL: 3, d: "M40 44C40 34 26 34 26 24V4" },
    fourche: { branche: flecheTortue(24, 32).vire(12, -40).av(18).d, d: flecheTortue(24, 45).av(13).vire(12, 40).av(22).d },
    finvoie: { ctx: "M14 4V44M38 44V30L30 20V4", tir: "M26 44V26", d: "M32 44V33C32 26 22 27 22 20V4", gauche: true }
  };
  // Les formes d'un dessin : { t: "trait" | "plein" | "fleche" | "rond" | "lettre" | "pastille", … } ; encre :
  // "chemin", "fond" ou une de FLECHE_ENCRE.
  function flecheManoeuvre(nom, gauche, simple) {
    var k = FLECHE_CATALOGUE[nom], f = [];
    if (!simple) {
      if (k.ctx) f.push({ t: "trait", d: k.ctx, e: "ctx", w: k.ctxL || 3.5 });
      if (k.tir) f.push({ t: "trait", d: k.tir, e: "ctx", w: 2, tirets: true, carre: true });
      if (k.branche) f.push({ t: "trait", d: k.branche, e: "ctx", w: FLECHE_TRAIT });
    }
    f.push(simple ? flecheFleche(k.d, FLECHE_TRAIT_SIMPLE, FLECHE_TETE, FLECHE_TETE_L, 0) : flecheFleche(k.d, FLECHE_TRAIT, FLECHE_TETE, FLECHE_TETE_L, FLECHE_LISERE));
    return { formes: f, miroir: gauche && !k.gauche };
  }
  // Les branches régulières d'un rond-point de nb branches, l'entrée (180) mise à part, dans l'ordre où on les rencontre.
  function flecheBranches(nb) { var o = []; for (var i = 0; i < nb - 1; i++) o.push(180 - (i + 1) * 360 / nb); return o; }
  function flecheRondPoint(rang, angle, simple) {
    var nb = Math.max(4, (rang || 0) + 1), reg = flecheBranches(nb), k = rang >= 1 && rang <= reg.length ? rang : null;
    var bx = angle != null ? angle : k != null ? reg[k - 1] : 0;
    bx = ((bx + 180) % 360 + 360) % 360 - 180;
    var branches = reg.slice(), proche = -1;
    branches.forEach(function (b, i) { if (proche < 0 || Math.abs(b - bx) < Math.abs(branches[proche] - bx)) proche = i; });
    if (proche >= 0 && Math.abs(Math.abs(bx) - 180) > 1) branches[proche] = bx;
    branches.push(180);
    return flecheRond(bx, branches, rang >= 1 && rang <= 99 ? rang : null, simple);
  }
  // Le rond-point Ra (croquis 125) : le petit anneau de rayon 7,5, poussé de 6,5 à l'opposé de la sortie (son centre
  // part de (24, 26)), l'entrée gardant un pied d'au moins 6 ; la sortie la plus longue possible jusqu'à 30,
  // raccourcie de 0,5 en 0,5 tant que sa forme sortirait de la tuile (marge 1,5) ou toucherait la pastille.
  var FLECHE_RP_ECART = 80;
  // Les pastilles (numéro du rond-point, « € » du péage) : au coin haut-droit, ou haut-gauche quand la sortie va à droite.
  function flechePastille(gauche, n, simple) {
    return simple ? { t: "pastille", cx: gauche ? -2 : 50, cy: -2, r: 14, n: n, taille: 19 } : { t: "pastille", cx: gauche ? -2 : 50, cy: -1, r: 12, n: n, taille: 15 };
  }
  // Les sommets d'une forme pleine (« Mx yLx y…Z », voir flecheForme).
  function flechePoints(d) { var v = (d.match(/-?\d*\.?\d+/g) || []).map(Number), o = []; for (var i = 0; i + 1 < v.length; i += 2) o.push([v[i], v[i + 1]]); return o; }
  function flecheRond(bxDonne, branches, n, simple) {
    var r = 7.5, be = 180, bx = bxDonne;
    // Le demi-tour : l'entrée et la sortie bien écartées (140 et −140). Une sortie presque en face de l'entrée (à
    // moins de 80°) s'en écarte de même, l'entrée et la sortie chacune de la moitié de ce qui manque.
    var ecart = 180 - Math.abs(bx);
    if (ecart < 1) { be = 140; bx = -140; }
    else if (ecart < FLECHE_RP_ECART) { var sg = bx > 0 ? 1 : -1, manque = (FLECHE_RP_ECART - ecart) / 2; bx -= sg * manque; be += sg * manque; }
    var cx = 24 - 6.5 * Math.sin(bx * Math.PI / 180), cy = Math.min(26 + 6.5 * Math.cos(bx * Math.PI / 180), 45 - r - 6);
    var pt = function (b, d) { return [cx + d * Math.sin(b * Math.PI / 180), cy - d * Math.cos(b * Math.PI / 180)]; };
    var trait = simple ? FLECHE_TRAIT_SIMPLE : FLECHE_TRAIT, pas = n != null ? flechePastille(bx > 20, n, simple) : null;
    var axe = function (l) {
      var e1 = pt(be, r), x0 = pt(bx, r), x1 = pt(bx, r + l), span = ((be - bx) % 360 + 360) % 360;
      return "M" + flecheR(e1[0]) + " 45L" + flecheR(e1[0]) + " " + flecheR(e1[1]) + "A7.5 7.5 0 " + (span > 180 ? 1 : 0) + " 0 " +
        flecheR(x0[0]) + " " + flecheR(x0[1]) + "L" + flecheR(x1[0]) + " " + flecheR(x1[1]);
    };
    var l = 30;
    while (l > FLECHE_TETE + 3) {
      var p = flechePoints(flecheForme(axe(l), trait, FLECHE_TETE, FLECHE_TETE_L));
      var dans = p.every(function (q) { return q[0] >= 1.5 && q[0] <= 46.5 && q[1] >= 1.5 && q[1] <= 46.5; });
      var loin = !pas || p.every(function (q) { return Math.hypot(q[0] - pas.cx, q[1] - pas.cy) >= pas.r + 4; });
      if (dans && loin) break;
      l -= 0.5;
    }
    var f = [{ t: "rond", cx: Number(flecheR(cx)), cy: Number(flecheR(cy)), r: r, e: simple ? "clair" : "ctx", w: simple ? 4 : 3 }];
    // Les autres branches : de petits traits gris, détachés de l'anneau.
    if (!simple) branches.forEach(function (b) {
      if (Math.abs(b - bx) < 1 || Math.abs(b - bxDonne) < 1 || Math.abs(b - be) < 1) return;
      var a = pt(b, r + 1.5), z = pt(b, r + 6.5);
      f.push({ t: "trait", d: "M" + flecheR(a[0]) + " " + flecheR(a[1]) + "L" + flecheR(z[0]) + " " + flecheR(z[1]), e: "ctx", w: 3 });
    });
    f.push(simple ? flecheFleche(axe(l), FLECHE_TRAIT_SIMPLE, FLECHE_TETE, FLECHE_TETE_L, 0) : flecheFleche(axe(l), FLECHE_TRAIT, FLECHE_TETE, FLECHE_TETE_L, FLECHE_LISERE));
    // Le numéro : dans une pastille au coin libre de la tuile, par-dessus tout, jamais sous le trait.
    if (pas) f.push(pas);
    return { formes: f, miroir: false };
  }
  function flecheSpecial(nom, simple, rang) {
    var s = simple ? FLECHE_TRAIT_SIMPLE : FLECHE_TRAIT, f = [];
    var tige = function (d) { f.push({ t: "trait", d: d, e: "chemin", w: s }); };
    var pin = function (x, y, e, n) {
      f.push({ t: "plein", d: "M" + flecheR(x) + " " + flecheR(y + 13) + "C" + flecheR(x - 3) + " " + flecheR(y + 8) + " " + flecheR(x - 9) + " " + flecheR(y + 4) + " " + flecheR(x - 9) + " " + flecheR(y - 2) +
        "A9 9 0 0 1 " + flecheR(x + 9) + " " + flecheR(y - 2) + "C" + flecheR(x + 9) + " " + flecheR(y + 4) + " " + flecheR(x + 3) + " " + flecheR(y + 8) + " " + flecheR(x) + " " + flecheR(y + 13) + "Z", e: e, contour: 0 });
      if (n != null) f.push({ t: "lettre", x: x, y: y + 1.6, n: n, taille: 11, e: "nuit" }); else f.push({ t: "rond", cx: x, cy: y - 2, r: 3.4, e: "nuit" });
    };
    if (nom === "arrivee") { tige("M24 44V36"); pin(24, 18, "arrivee", null); }
    else if (nom === "arrivee-droite") { if (!simple) f.push({ t: "trait", d: "M18 4V44", e: "ctx", w: 3.5 }); tige("M18 44V30Q18 24 24 24H26"); pin(34, 17, "arrivee", null); }
    else if (nom === "arrivee-gauche") { if (!simple) f.push({ t: "trait", d: "M30 4V44", e: "ctx", w: 3.5 }); tige("M30 44V30Q30 24 24 24H22"); pin(14, 17, "arrivee", null); }
    else if (nom === "etape") { tige("M24 44V36"); pin(24, 18, "etape", rang >= 1 && rang <= 9 && !simple ? rang : null); }
    else if (nom === "depart") {
      f.push({ t: "rond", cx: 24, cy: 34, r: 6, e: "chemin", w: 4 }, { t: "rond", cx: 24, cy: 34, r: 1.8, e: "chemin" });
      f.push(flecheFleche("M24 26V4", s, FLECHE_TETE, FLECHE_TETE_L, 0));
    } else if (nom === "peage") {
      // Le péage (croquis 125, Pb) : la flèche tout droit et la pastille « € », comme celle du rond-point.
      f.push(flecheFleche("M24 44V4", s, FLECHE_TETE, FLECHE_TETE_L, simple ? 0 : FLECHE_LISERE));
      f.push(flechePastille(false, "€", simple));
    } else if (nom === "ferry") {
      f.push({ t: "trait", d: "M10 26H38L34 34H14Z", e: "chemin", w: 4 }, { t: "trait", d: "M18 26V19H30V26", e: "chemin", w: 4 }, { t: "trait", d: "M24 19V12", e: "chemin", w: 4 });
      f.push({ t: "trait", d: "M5 41Q9 37 13 41T21 41T29 41T37 41T45 41", e: simple ? "chemin" : "eau", w: 3 });
    } else return flecheManoeuvre("droit", false, simple);
    return { formes: f, miroir: false };
  }
  // Le dessin d'un pictogramme lu par flecheLire.
  function flecheDessin(l, simple) {
    var n = l.nom, g = /-gauche$/.test(n), base = n.replace(/-(gauche|droite)$/, "");
    var cat = { "tout-droit": "droit", leger: "leger", tourner: "tourner", fort: "fort", "demi-tour": "demitour", sortie: "sortie", insertion: "insertion", fourche: "fourche", "fin-de-voie": "finvoie" }[base];
    if (cat) return flecheManoeuvre(cat, g, simple);
    if (n === "rond-point") return flecheRondPoint(l.rang, l.angle, simple);
    return flecheSpecial(n, simple, l.rang);
  }
  // La couleur propre d'un pictogramme : vert l'arrivée, violet l'étape, sinon celle du chemin (null).
  function flecheTeinte(code) { var l = flecheLire(code); return !l ? null : /^arrivee/.test(l.nom) ? FLECHE_ENCRE.arrivee : l.nom === "etape" ? FLECHE_ENCRE.etape : null; }
  // Les formes en SVG (dans la grille du dessin). couleur : celle du chemin (« currentColor » : celle du texte) ;
  // fond : celle de la tuile (le liseré). Les couleurs viennent du code, jamais d'un texte reçu.
  // Le texte d'une pastille : un nombre entier, ou le « € » du péage ; rien d'autre.
  function flechePastilleTexte(n) { return typeof n === "number" && isFinite(n) ? String(Math.round(n)) : n === "€" ? "€" : ""; }
  function flecheFormesSvg(dessin, couleur, fond) {
    var coul = function (e) { return e === "chemin" ? couleur : e === "fond" ? fond : FLECHE_ENCRE[e]; };
    var s = dessin.miroir ? '<g transform="matrix(-1 0 0 1 ' + (dessin.largeur || 48) + ' 0)">' : "<g>";
    dessin.formes.forEach(function (f) {
      var c = coul(f.e);
      if (f.t === "trait") s += '<path d="' + f.d + '" fill="none" style="stroke:' + c + '" stroke-width="' + f.w + '" stroke-linecap="' + (f.carre ? "butt" : "round") + '" stroke-linejoin="round"' + (f.tirets ? ' stroke-dasharray="4 4"' : "") + "/>";
      else if (f.t === "plein") s += '<path d="' + f.d + '" style="fill:' + c + (f.contour ? ";stroke:" + c : "") + '"' + (f.contour ? ' stroke-width="' + f.contour + '" stroke-linejoin="round"' : "") + "/>";
      else if (f.t === "fleche") s += '<path d="' + f.d + '" style="fill:' + c + (f.lis && fond !== "none" ? ";stroke:" + fond : "") + '"' + (f.lis && fond !== "none" ? ' stroke-width="' + f.lis + '" stroke-linejoin="round" paint-order="stroke"' : "") + "/>";
      else if (f.t === "pastille") s += '<circle class="pastille" cx="' + f.cx + '" cy="' + f.cy + '" r="' + (f.r + 2) + '" fill="' + FLECHE_ENCRE.nuit + '"/><circle class="pastille" cx="' + f.cx + '" cy="' + f.cy + '" r="' + f.r + '" style="fill:' + couleur + '"/><text x="' + flecheR(f.cx) + '" y="' + flecheR(f.cy + f.taille * 0.36) + '" text-anchor="middle" font-size="' + f.taille + '" font-weight="500" font-family="Barlow, \'Igor Barlow\', sans-serif" fill="' + FLECHE_ENCRE.nuit + '">' + flechePastilleTexte(f.n) + "</text>";
      else if (f.t === "rond") s += '<circle cx="' + f.cx + '" cy="' + f.cy + '" r="' + f.r + '" style="' + (f.w ? "fill:none;stroke:" + c : "fill:" + c) + '"' + (f.w ? ' stroke-width="' + f.w + '"' : "") + "/>";
      else if (f.t === "lettre") s += '<text x="' + flecheR(f.x) + '" y="' + flecheR(f.y) + '" text-anchor="middle" font-size="' + f.taille + '" font-weight="500" font-family="Barlow, \'Igor Barlow\', sans-serif" style="fill:' + c + '">' + String(Math.round(Number(f.n)) || 0) + "</text>";
    });
    return s + "</g>";
  }
  // Une manœuvre en SVG, ou "" quand le code n'en est pas une. opt : { taille (px, 48), couleur ("currentColor"),
  // fond (« var(--fleche-fond, #1b1917) »), simple (sinon : taille < 28) }.
  function flecheSvg(code, opt) {
    opt = opt || {};
    var l = flecheLire(code);
    if (!l) return "";
    var t = Number(opt.taille) > 0 ? Number(opt.taille) : 48, simple = opt.simple != null ? !!opt.simple : t < 28;
    var c = flecheTeinte(code) || (/^#[0-9a-fA-F]{3,8}$/.test(opt.couleur || "") ? opt.couleur : "currentColor");
    var fond = /^#[0-9a-fA-F]{3,8}$/.test(opt.fond || "") ? opt.fond : "var(--fleche-fond, #1b1917)";
    // overflow visible : la pastille du rond-point ou du péage déborde à un coin haut (croquis 85 et 125).
    return '<svg class="fleche" viewBox="0 0 48 48" width="' + t + '" height="' + t + '" style="overflow:visible" aria-hidden="true">' + flecheFormesSvg(flecheDessin(l, simple), c, fond) + "</svg>";
  }
  // Pose dans `box` la manœuvre du code ; ce qui n'est pas une manœuvre (« mdi:map-search ») reste une icône de
  // Home Assistant. taille : celle du dessin en px (sinon --mdc-icon-size, par la feuille de style).
  function flechePose(box, code, taille) {
    if (!box) return;
    var k = String(code == null ? "" : code) + "|" + (taille || "");
    if (box.__fleche === k) return;
    box.__fleche = k;
    var svg = flecheSvg(code, { taille: taille || 48 });
    if (svg) { box.innerHTML = svg; return; }
    box.innerHTML = "";
    var ic = document.createElement("ha-icon"); ic.setAttribute("icon", String(code || "mdi:arrow-up")); box.appendChild(ic);
  }

  // ----- les voies -----
  // Le code des voies (publish_turn, champ 10 ; le même que celui de l'application) : une lettre par sens — s tout
  // droit, l/r gauche/droite, a/b léger, c/d fort, u demi-tour —, puis « * » et le sens à suivre sur une voie
  // conseillée ; les voies séparées par « , », de gauche à droite : « s,s,s*s,b*b ». 12 voies au plus.
  var LANE_CODE = { STRAIGHT: "s", LEFT: "l", RIGHT: "r", SLIGHT_LEFT: "a", SLIGHT_RIGHT: "b", SHARP_LEFT: "c", SHARP_RIGHT: "d", LEFT_U_TURN: "u", RIGHT_U_TURN: "u" };
  var LANE_MAX = 12, LANE_MIN = 20, LANE_LARGE = 40, LANE_COMPTEUR = 26;
  function laneEncode(lanes) {
    return (lanes || []).slice(0, LANE_MAX).map(function (x) {
      var d = (x.dirs || []).map(function (k) { return LANE_CODE[k] || ""; }).join("") || "s";
      return d + (x.follow ? "*" + (LANE_CODE[x.follow] || d[0]) : "");
    }).join(",");
  }
  // Le code lu : [{ dirs: ["s", "r"], go: "r" | "" }]. Toutes les lettres de chaque voie (les autres sont ignorées),
  // une voie sans sens connu va tout droit, le sens à suivre fait partie des sens de sa voie ; 12 voies au plus.
  function laneDecode(code) {
    return String(code == null ? "" : code).split(",").filter(function (q) { return q.trim(); }).slice(0, LANE_MAX).map(function (q) {
      var p = q.trim().split("*"), lettres = function (t) { return (t || "").split("").filter(function (c, i, a) { return "salcubrd".indexOf(c) >= 0 && a.indexOf(c) === i; }); };
      var go = lettres(p[1])[0] || "", dirs = lettres(p[0]);
      if (!dirs.length) dirs = [go || "s"];
      if (go && dirs.indexOf(go) < 0) dirs.push(go);
      return { dirs: dirs, go: go };
    });
  }
  // La barre des voies dans `place` px : les voies montrées (à partir de `premiere`), combien sont repliées de chaque
  // côté, la case et la hauteur, la largeur entière. caseMax : une case plus petite là où la hauteur manque.
  function laneBarre(lanes, place, caseMax) {
    var n = lanes.length, haut = Math.min(LANE_LARGE, Math.max(LANE_MIN, Number(caseMax) || LANE_LARGE));
    place = Number(place) > 0 ? Number(place) : 360;
    var fin = function (montrees, a, apres, w) { return { voies: montrees, premiere: a, avant: a, apres: apres, w: w, h: w * 1.2, largeur: (a > 0 ? LANE_COMPTEUR : 0) + montrees.length * w + (apres > 0 ? LANE_COMPTEUR : 0) }; };
    if (!n) return fin([], 0, 0, haut);
    if (n * LANE_MIN <= place) return fin(lanes, 0, 0, Math.min(haut, Math.max(LANE_MIN, place / n)));
    var i0 = -1, i1 = -1;
    lanes.forEach(function (l, i) { if (l.go) { if (i0 < 0) i0 = i; i1 = i; } });
    var a = i0 >= 0 ? Math.max(0, i0 - 1) : 0, b = i0 >= 0 ? Math.min(n - 1, i1 + 1) : n - 1;
    var tient = function (a, b) { return (b - a + 1) * LANE_MIN + (a > 0 ? LANE_COMPTEUR : 0) + (b < n - 1 ? LANE_COMPTEUR : 0) <= place; };
    if (!tient(a, b)) {
      // Même les conseillées ± 1 ne tiennent pas : une fenêtre aussi large que possible, centrée sur elles.
      var k = Math.max(1, Math.floor((place - 2 * LANE_COMPTEUR) / LANE_MIN)), centre = i0 >= 0 ? (i0 + i1) / 2 : (n - 1) / 2;
      a = Math.min(n - k, Math.max(0, Math.round(centre - (k - 1) / 2))); b = a + k - 1;
    }
    var montrees = lanes.slice(a, b + 1), reste = place - (a > 0 ? LANE_COMPTEUR : 0) - (b < n - 1 ? LANE_COMPTEUR : 0);
    return fin(montrees, a, n - 1 - b, Math.min(haut, Math.max(LANE_MIN, reste / montrees.length)));
  }
  var LANE_FLECHE = {
    s: flecheTortue(16, 35).av(31).d, b: flecheTortue(16, 35).av(13).vire(8, 45).av(15).d, r: flecheTortue(16, 35).av(12).vire(6, 90).av(8.5).d,
    d: flecheTortue(16, 35).av(17).vire(5.5, 135).av(9).d, u: flecheTortue(21, 35).av(17).vire(5.5, -180).av(12).d
  };
  // La flèche d'une voie dans le sens k (les « à gauche » en miroir de « à droite »), grille 32 × 36 : une forme pleine.
  function laneFleche(k) {
    var miroir = k === "a" || k === "l" || k === "c", A = LANE_FLECHE[{ a: "b", l: "r", c: "d" }[k] || k] || LANE_FLECHE.s;
    return { formes: [flecheFleche(A, 4.4, 8, 14, 0)], miroir: miroir, largeur: 32 };
  }
  // Le fond opaque d'une voie conseillée : 16 % de la couleur sur #22201E (#2B3C3D pour le cyan).
  function laneFondConseille(col) {
    var h = /^#([0-9a-fA-F]{6})/.exec(col), c = h ? h[1] : "59D0E0", f = [0x22, 0x20, 0x1e];
    return "#" + [0, 1, 2].map(function (i) { var v = Math.round(f[i] + (parseInt(c.substr(i * 2, 2), 16) - f[i]) * 0.16); return (v < 16 ? "0" : "") + v.toString(16).toUpperCase(); }).join("");
  }
  // La barre des voies en SVG (une case par voie, toutes leurs flèches du même pied, le sens à suivre en couleur
  // par-dessus ; chaque flèche une forme pleine opaque ; voie conseillée : fond opaque et filet de 3 en bas ; les
  // autres flèches en gris opaque #77716A). opt : { place (px),
  // caseMax, couleur ("#59D0E0") }. Jamais plus large que la place ; rien de coupé jusqu'à 12 voies.
  function laneSvg(lanes, opt) {
    opt = opt || {};
    var B = laneBarre(lanes || [], opt.place, opt.caseMax), col = /^#[0-9a-fA-F]{3,8}$/.test(opt.couleur || opt.color || "") ? (opt.couleur || opt.color) : "#59D0E0";
    if (!B.voies.length) return "";
    var W = flecheR(B.largeur), H = flecheR(B.h), w = B.w, h = B.h, e = Math.min(w / 32, h / 36) * 0.96, x = 0, fc = laneFondConseille(col);
    var s = '<svg class="voies" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" aria-hidden="true"><rect width="' + W + '" height="' + H + '" rx="8" fill="#22201E"/>';
    var compteur = function (n, avant) { s += '<text x="' + flecheR(x + LANE_COMPTEUR / 2) + '" y="' + flecheR(h / 2 + 4) + '" text-anchor="middle" font-size="12" font-family="Barlow, \'Igor Barlow\', sans-serif" fill="#9A948A">' + (avant ? "‹ " : "") + String(Math.round(n)) + (avant ? "" : " ›") + "</text>"; x += LANE_COMPTEUR; };
    if (B.avant > 0) compteur(B.avant, true);
    var x0 = x;
    B.voies.forEach(function (l, i) {
      if (l.go) s += '<rect x="' + flecheR(x) + '" width="' + flecheR(w) + '" height="' + H + '" fill="' + fc + '"/><rect x="' + flecheR(x) + '" y="' + flecheR(h - 3) + '" width="' + flecheR(w) + '" height="3" fill="' + col + '"/>';
      var ks = l.dirs.filter(function (k) { return k !== l.go; }).concat(l.go ? [l.go] : []);
      ks.forEach(function (k) {
        var lit = !!l.go && k === l.go;
        s += '<g transform="translate(' + flecheR(x + (w - 32 * e) / 2) + " " + flecheR((h - 36 * e) / 2 - 1) + ") scale(" + flecheR(e) + ')">' + flecheFormesSvg(laneFleche(k), lit ? col : "#77716A", "none") + "</g>";
      });
      if (i > 0) s += '<line x1="' + flecheR(x) + '" x2="' + flecheR(x) + '" y1="4" y2="' + flecheR(h - 4) + '" stroke="#6B665E" stroke-width="1.5" stroke-dasharray="4 4"/>';
      x += w;
    });
    s += '<line x1="' + flecheR(x0 + 1) + '" x2="' + flecheR(x0 + 1) + '" y1="0" y2="' + H + '" stroke="#6B665E" stroke-width="2"/><line x1="' + flecheR(x - 1) + '" x2="' + flecheR(x - 1) + '" y1="0" y2="' + H + '" stroke="#6B665E" stroke-width="2"/>';
    if (B.apres > 0) compteur(B.apres, false);
    return s + "</svg>";
  }
