  // ----- croquis 78 : les flèches de manœuvre et les voies d'Igor -----
  // Une seule famille, dessinée par Igor, la même sur l'autoradio, le téléphone et le site : la copie en SVG de
  // `commun/guidage/Fleches.kt` (igor-android). Changer l'une, c'est changer l'autre.
  //
  //   - Manœuvre : grille 48 × 48, marge 4. Chemin : trait 6 (liseré du fond de 1,5 de chaque côté) ; route quittée :
  //     trait 3,5 (#57524B) ; pointe pleine 11 × 17. « À gauche » = miroir exact de « à droite ».
  //   - Rond-point : anneau de rayon 9 en (24, 25), entrée par le bas, sortie à son angle réel, numéro dans l'îlot.
  //   - Sous 28 px : le chemin seul, trait 7.
  //   - Voie : grille 24 × 30, pied commun (12, 28), trait 3,6, pointe 7 × 10 ; barre : case w = clamp(L / n, 20, 36),
  //     hauteur 1,2 w ; trop de voies, les conseillées ± 1 et des compteurs « ‹ n » / « n › ». Rien n'est coupé.
  //
  // Sûreté : rien de ce qui est dessiné ne vient d'un texte reçu. Un pictogramme est lu dans une liste fermée, un
  // rang et un angle sont des entiers bornés, une voie n'a que les lettres s a l c u b r d ; le seul texte écrit
  // dans un SVG est un nombre entier.
  var FLECHES_NOUVEAUX = ["tout-droit", "leger-gauche", "leger-droite", "tourner-gauche", "tourner-droite", "fort-gauche", "fort-droite", "demi-tour",
    "sortie-gauche", "sortie-droite", "insertion-gauche", "insertion-droite", "fourche-gauche", "fourche-droite", "fin-de-voie",
    "depart", "arrivee", "arrivee-gauche", "arrivee-droite", "etape", "peage", "ferry", "rond-point"];
  // Les noms d'avant (Material Design Icons), toujours lus, et leur dessin d'aujourd'hui.
  var FLECHES_ANCIENS = { "arrow-up": "tout-droit", "arrow-left-top": "tourner-gauche", "arrow-right-top": "tourner-droite",
    "arrow-top-left": "leger-gauche", "arrow-top-right": "leger-droite", "arrow-left-bottom": "fort-gauche", "arrow-right-bottom": "fort-droite",
    "arrow-u-left-top": "demi-tour", "rotate-left": "rond-point", "call-split": "fourche-droite", "call-merge": "insertion-droite",
    "navigation-variant": "depart", "flag-checkered": "arrivee", "ferry": "ferry", "bus-clock": "tout-droit", "flag-variant": "etape" };
  var FLECHE_ENCRE = { ctx: "#57524B", clair: "#8A847A", arrivee: "#5CC28F", etape: "#B48CE0", texte: "#ECE7DE", nuit: "#131211", pale: "#9A948A", rouge: "#E0372F", eau: "#6CC4F5" };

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
  // Une pointe : (x, y) sa base, a son angle (degrés, 0 = droite, -90 = haut), l sa longueur, w sa demi-largeur.
  function flechePointe(x, y, a, l, w) {
    l = l == null ? 11 : l; w = w == null ? 8.5 : w;
    var t = a * Math.PI / 180, dx = Math.cos(t), dy = Math.sin(t), px = -dy, py = dx;
    return "M" + flecheR(x + dx * l) + " " + flecheR(y + dy * l) + "L" + flecheR(x + px * w) + " " + flecheR(y + py * w) + "L" + flecheR(x - px * w) + " " + flecheR(y - py * w) + "Z";
  }
  var FLECHE_CATALOGUE = {
    droit: { d: "M24 44V15", h: [24, 15, -90] },
    leger: { ctx: "M24 30V4", d: "M24 44V31Q24 24 29 19L31 17", h: [31, 17, -45] },
    tourner: { ctx: "M24 4V44M4 18H24", d: "M24 44V26Q24 18 32 18H33", h: [33, 18, 0] },
    fort: { ctx: "M17 4V44", d: "M17 44V15Q17 8 23 11.5L29 17.5", h: [29, 17.5, 45] },
    demitour: { d: "M33 44V20A8 8 0 0 0 17 20V26", h: [17, 26, 90], gauche: true },
    sortie: { ctx: "M12 4V44M30 44V30Q30 24 24 4", tir: "M18 4V44", d: "M21 44V31Q21 22 28 16L30 14", h: [30, 14, -45] },
    insertion: { ctx: "M14 4V44M30 4V30", tir: "M22 4V44", d: "M40 44C40 34 26 34 26 24V15", h: [26, 15, -90] },
    fourche: { branche: "M24 30Q24 22 16 15L8 8", d: "M24 44V30Q24 22 32 15L33.5 13.5", h: [33.5, 13.5, -45] },
    finvoie: { ctx: "M14 4V44M38 44V30L30 20V4", tir: "M26 44V26", d: "M32 44V33C32 26 22 27 22 20V15", h: [22, 15, -90], gauche: true }
  };
  // Les formes d'un dessin : { t: "trait" | "plein" | "rond" | "lettre", … } ; encre : "chemin", "fond" ou une de FLECHE_ENCRE.
  function flecheManoeuvre(nom, gauche, simple) {
    var k = FLECHE_CATALOGUE[nom], s = simple ? 7 : 6, f = [];
    if (!simple) {
      if (k.ctx) f.push({ t: "trait", d: k.ctx, e: "ctx", w: 3.5 });
      if (k.tir) f.push({ t: "trait", d: k.tir, e: "ctx", w: 2, tirets: true, carre: true });
      if (k.branche) f.push({ t: "trait", d: k.branche, e: "ctx", w: 6 });
      f.push({ t: "trait", d: k.d, e: "fond", w: s + 3 });
    }
    f.push({ t: "trait", d: k.d, e: "chemin", w: s });
    f.push({ t: "plein", d: flechePointe(k.h[0], k.h[1], k.h[2]), e: "chemin", contour: 1 });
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
    var cx = 24, cy = 25, r = 9, f = [];
    var pt = function (b, d) { return [cx + d * Math.sin(b * Math.PI / 180), cy - d * Math.cos(b * Math.PI / 180)]; };
    var dmax = function (b) {
      var sx = Math.sin(b * Math.PI / 180), sy = -Math.cos(b * Math.PI / 180), d = 99;
      if (sx > 1e-6) d = Math.min(d, (44 - cx) / sx); if (sx < -1e-6) d = Math.min(d, (4 - cx) / sx);
      if (sy > 1e-6) d = Math.min(d, (44 - cy) / sy); if (sy < -1e-6) d = Math.min(d, (4 - cy) / sy);
      return d;
    };
    var be = 180;
    if (Math.abs(((bx % 360) + 360) % 360 - 180) < 1) { be = 162; bx = -162; }
    f.push({ t: "rond", cx: cx, cy: cy, r: r, e: simple ? "clair" : "ctx", w: simple ? 4 : 3.5 });
    if (!simple) branches.forEach(function (b) { var a = pt(b, r), z = pt(b, dmax(b) - 1); f.push({ t: "trait", d: "M" + flecheR(a[0]) + " " + flecheR(a[1]) + "L" + flecheR(z[0]) + " " + flecheR(z[1]), e: "ctx", w: 3.5 }); });
    var e0 = pt(be, dmax(be)), e1 = pt(be, r), x0 = pt(bx, r), x1 = pt(bx, Math.max(r + 2, dmax(bx) - 9)), span = ((be - bx) % 360 + 360) % 360;
    var d = "M" + flecheR(e0[0]) + " " + flecheR(e0[1]) + "L" + flecheR(e1[0]) + " " + flecheR(e1[1]) + "A9 9 0 " + (span > 180 ? 1 : 0) + " 0 " + flecheR(x0[0]) + " " + flecheR(x0[1]) + "L" + flecheR(x1[0]) + " " + flecheR(x1[1]);
    var ang = Math.atan2(-Math.cos(bx * Math.PI / 180), Math.sin(bx * Math.PI / 180)) * 180 / Math.PI;
    if (!simple) f.push({ t: "trait", d: d, e: "fond", w: 8 });
    f.push({ t: "trait", d: d, e: "chemin", w: simple ? 7 : 5 });
    f.push({ t: "plein", d: flechePointe(x1[0], x1[1], ang, 9, 7.5), e: "chemin", contour: 1 });
    if (rang >= 1 && rang <= 99 && !simple) f.push({ t: "lettre", x: cx, y: cy + 3.6, n: rang, taille: 10.5, e: "texte" });
    return { formes: f, miroir: false };
  }
  function flecheSpecial(nom, simple, rang) {
    var s = simple ? 7 : 6, f = [];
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
      tige("M24 26V16"); f.push({ t: "plein", d: flechePointe(24, 16, -90), e: "chemin", contour: 0 });
    } else if (nom === "peage") {
      tige("M24 44V15"); f.push({ t: "plein", d: flechePointe(24, 15, -90), e: "chemin", contour: 0 });
      f.push({ t: "trait", d: "M7 22H12A2 2 0 0 1 14 24V32A2 2 0 0 1 12 34H7A2 2 0 0 1 5 32V24A2 2 0 0 1 7 22Z", e: simple ? "chemin" : "pale", w: 3 });
      f.push({ t: "trait", d: "M14 26H43", e: "texte", w: 4 }, { t: "trait", d: "M22 26H27M33 26H38", e: "rouge", w: 4, carre: true });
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
  function flecheFormesSvg(dessin, couleur, fond) {
    var coul = function (e) { return e === "chemin" ? couleur : e === "fond" ? fond : FLECHE_ENCRE[e]; };
    var s = dessin.miroir ? '<g transform="matrix(-1 0 0 1 ' + (dessin.largeur || 48) + ' 0)">' : "<g>";
    dessin.formes.forEach(function (f) {
      var c = coul(f.e);
      if (f.t === "trait") s += '<path d="' + f.d + '" fill="none" style="stroke:' + c + '" stroke-width="' + f.w + '" stroke-linecap="' + (f.carre ? "butt" : "round") + '" stroke-linejoin="round"' + (f.tirets ? ' stroke-dasharray="4 4"' : "") + "/>";
      else if (f.t === "plein") s += '<path d="' + f.d + '" style="fill:' + c + (f.contour ? ";stroke:" + c : "") + '"' + (f.contour ? ' stroke-width="' + f.contour + '" stroke-linejoin="round"' : "") + "/>";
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
    return '<svg class="fleche" viewBox="0 0 48 48" width="' + t + '" height="' + t + '" aria-hidden="true">' + flecheFormesSvg(flecheDessin(l, simple), c, fond) + "</svg>";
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
  var LANE_MAX = 12, LANE_MIN = 20, LANE_LARGE = 36, LANE_COMPTEUR = 26;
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
  var LANE_FLECHE = { s: ["M12 28V11", 12, 11, -90], b: ["M12 28V18Q12 14 14.5 11.5L15 11", 15, 11, -45], r: ["M12 28V16Q12 11 14 11", 14, 11, 0],
    d: ["M12 28V14Q12 10 14.5 12.5", 14.5, 12.5, 45], u: ["M15 28V12A4 4 0 0 0 7 12V15", 7, 15, 90] };
  // La flèche d'une voie dans le sens k (les « à gauche » en miroir de « à droite »), grille 24 × 30.
  function laneFleche(k) {
    var miroir = k === "a" || k === "l" || k === "c", A = LANE_FLECHE[{ a: "b", l: "r", c: "d" }[k] || k] || LANE_FLECHE.s;
    return { formes: [{ t: "trait", d: A[0], e: "chemin", w: 3.6 }, { t: "plein", d: flechePointe(A[1], A[2], A[3], 7, 5), e: "chemin", contour: 0 }], miroir: miroir, largeur: 24 };
  }
  // La barre des voies en SVG (une case par voie, toutes leurs flèches du même pied, le sens à suivre en couleur
  // par-dessus ; voie conseillée : fond à 16 % et filet de 3 en bas ; les autres en gris à 55 %). opt : { place (px),
  // caseMax, couleur ("#59D0E0") }. Jamais plus large que la place ; rien de coupé jusqu'à 12 voies.
  function laneSvg(lanes, opt) {
    opt = opt || {};
    var B = laneBarre(lanes || [], opt.place, opt.caseMax), col = /^#[0-9a-fA-F]{3,8}$/.test(opt.couleur || opt.color || "") ? (opt.couleur || opt.color) : "#59D0E0";
    if (!B.voies.length) return "";
    var W = flecheR(B.largeur), H = flecheR(B.h), w = B.w, h = B.h, e = Math.min(w / 24, h / 30), x = 0;
    var s = '<svg class="voies" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" aria-hidden="true"><rect width="' + W + '" height="' + H + '" rx="8" fill="#22201E"/>';
    var compteur = function (n, avant) { s += '<text x="' + flecheR(x + LANE_COMPTEUR / 2) + '" y="' + flecheR(h / 2 + 4) + '" text-anchor="middle" font-size="12" font-family="Barlow, \'Igor Barlow\', sans-serif" fill="#9A948A">' + (avant ? "‹ " : "") + String(Math.round(n)) + (avant ? "" : " ›") + "</text>"; x += LANE_COMPTEUR; };
    if (B.avant > 0) compteur(B.avant, true);
    var x0 = x;
    B.voies.forEach(function (l, i) {
      if (l.go) s += '<rect x="' + flecheR(x) + '" width="' + flecheR(w) + '" height="' + H + '" fill="' + col + '" fill-opacity=".16"/><rect x="' + flecheR(x) + '" y="' + flecheR(h - 3) + '" width="' + flecheR(w) + '" height="3" fill="' + col + '"/>';
      var ks = l.dirs.filter(function (k) { return k !== l.go; }).concat(l.go ? [l.go] : []);
      ks.forEach(function (k) {
        var lit = !!l.go && k === l.go;
        s += '<g transform="translate(' + flecheR(x + (w - 24 * e) / 2) + " " + flecheR((h - 30 * e) / 2) + ") scale(" + flecheR(e) + ')"' + (l.go ? "" : ' opacity=".55"') + ">" + flecheFormesSvg(laneFleche(k), lit ? col : "#8A847A", "none") + "</g>";
      });
      if (i > 0) s += '<line x1="' + flecheR(x) + '" x2="' + flecheR(x) + '" y1="3" y2="' + flecheR(h - 3) + '" stroke="#6B665E" stroke-width="1.5" stroke-dasharray="4 4"/>';
      x += w;
    });
    s += '<line x1="' + flecheR(x0 + 1) + '" x2="' + flecheR(x0 + 1) + '" y1="0" y2="' + H + '" stroke="#6B665E" stroke-width="2"/><line x1="' + flecheR(x - 1) + '" x2="' + flecheR(x - 1) + '" y1="0" y2="' + H + '" stroke="#6B665E" stroke-width="2"/>';
    if (B.apres > 0) compteur(B.apres, false);
    return s + "</svg>";
  }
