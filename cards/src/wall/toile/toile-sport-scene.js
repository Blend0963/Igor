  // ----- la page Sport (croquis 193) : le relief et le tracé, en maquette (toile-maquette.js) -----
  // Le site rend le terrain vrai autour du parcours et le tracé, déjà placés dans le cadre (site/montre-relief.ts) : ici, on
  // les dessine. Le relief est bâti une fois par séance ; rien n'est redessiné au repos, ni quand le doigt suit le parcours
  // (le point clair est un élément de la page, posé sur la dernière image). Sans relief, une plaque ; sans WebGL, le tracé à plat.
  var SPORT_CADRE = [198, 172, 1047, 1570], SPORT_NX = 40, SPORT_NY = 60;
  var TOILE_SPORT_SCENE_CSS = [
    ".sport-mur .trou { top: 250px; height: 830px; } .sport-mur .trou canvas { -webkit-mask: linear-gradient(#000 88%, transparent); mask: linear-gradient(#000 88%, transparent); }",
    // Sans tracé à montrer (séance sans GPS, parcours en panne), la place de la scène se réduit à son message.
    ".sport-mur.sans-scene .ob-haut { height: 480px !important; } .sport-mur.sans-scene .trou { height: 210px; }",
    ".sport-mur .trou.sp-vide > canvas, .sport-mur .trou.sp-vide > .sp-pas, .sport-mur .trou.sp-vide > .sp-plat { visibility: hidden; }",
    ".sp-pas { position: absolute; left: 0; top: 0; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; background: #ece7de; box-shadow: 0 0 30px rgba(236,231,222,.7); pointer-events: none; }",
    ".sp-plat { position: absolute; left: 50%; top: 60px; height: 770px; width: 468px; margin-left: -234px; }"
  ].join("\n");
  // Les hauteurs du dessin, en unités du plan : vraies proportions, grossies jusqu'à quatre fois pour qu'une plaine se lise
  // (`fois`, dit sur la page), jamais réduites sauf pour tenir dans le cadre.
  function toileSportHauteurs(d) {
    var r = d.relief, l = SPORT_CADRE[2] - SPORT_CADRE[0], h = SPORT_CADRE[3] - SPORT_CADRE[1];
    if (!r) return { nx: SPORT_NX, ny: SPORT_NY, fois: 0, z: function () { return 34; }, a: function () { return null; } };
    var min = Infinity, max = -Infinity;
    r.alt.forEach(function (v) { if (v < min) min = v; if (v > max) max = v; });
    var e = l / d.cadre.largeurM, haut = (max - min) * e, fois = haut > 0 ? Math.min(330 / haut, Math.max(1, Math.min(4, 190 / haut))) : 1;
    // L'altitude (m) en un point du plan, entre quatre points du relief.
    function a(x, y) {
      var u = Math.max(0, Math.min(r.nx, (x - SPORT_CADRE[0]) / l * r.nx)), v = Math.max(0, Math.min(r.ny, (y - SPORT_CADRE[1]) / h * r.ny));
      var i = Math.min(r.nx - 1, Math.floor(u)), j = Math.min(r.ny - 1, Math.floor(v)), k = j * (r.nx + 1) + i; u -= i; v -= j;
      return (r.alt[k] * (1 - u) + r.alt[k + 1] * u) * (1 - v) + (r.alt[k + r.nx + 1] * (1 - u) + r.alt[k + r.nx + 2] * u) * v;
    }
    return { nx: r.nx, ny: r.ny, fois: fois, a: a, z: function (x, y) { return 34 + (a(x, y) - min) * e * fois; } };
  }
  function toileSportPoint(p) { return [SPORT_CADRE[0] + p[0] * (SPORT_CADRE[2] - SPORT_CADRE[0]), SPORT_CADRE[1] + p[1] * (SPORT_CADRE[3] - SPORT_CADRE[1])]; }
  // Le terrain (une normale par sommet : il est lisse), ses quatre tranches, et le ruban du tracé posé dessus.
  function toileSportBatir(S, face, CX, CY, H, points) {
    var x0 = SPORT_CADRE[0], y0 = SPORT_CADRE[1], px = (SPORT_CADRE[2] - x0) / H.nx, py = (SPORT_CADRE[3] - y0) / H.ny, G = [], i, j;
    for (j = 0; j <= H.ny; j++) for (i = 0; i <= H.nx; i++) {
      var x = x0 + i * px, y = y0 + j * py, gx = Math.max(x0, x - px), dx = Math.min(SPORT_CADRE[2], x + px), gy = Math.max(y0, y - py), dy = Math.min(SPORT_CADRE[3], y + py);
      var a = (H.z(gx, y) - H.z(dx, y)) / (dx - gx), b = (H.z(x, gy) - H.z(x, dy)) / (dy - gy), l = Math.sqrt(a * a + b * b + 1);
      G.push([x - CX, y - CY, H.z(x, y), a / l, b / l, 1 / l]);
    }
    function sommet(k) { var g = G[k]; S.push(g[0], g[1], g[2], g[3], g[4], g[5], 1.25, 2, 0, 0); }
    for (j = 0; j < H.ny; j++) for (i = 0; i < H.nx; i++) { var k = j * (H.nx + 1) + i, q = k + H.nx + 1; [k, k + 1, q + 1, k, q + 1, q].forEach(sommet); }
    function tranche(k, m, n) { var a = G[k], b = G[m]; face([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], b[2]], [a[0], a[1], a[2]]], n, .8, 2); }
    var bas = H.ny * (H.nx + 1);
    for (i = 0; i < H.nx; i++) { tranche(i, i + 1, [0, -1, 0]); tranche(bas + i, bas + i + 1, [0, 1, 0]); }
    for (j = 0; j < H.ny; j++) { var g = j * (H.nx + 1); tranche(g, g + H.nx + 1, [-1, 0, 0]); tranche(g + H.nx, g + 2 * H.nx + 1, [1, 0, 0]); }
    // Le bord du ruban à chaque point : perpendiculaire à la direction moyenne (à un demi-tour, à celle du départ).
    var bords = points.map(function (p, n) {
      var u = points[Math.max(0, n - 1)], v = points[Math.min(points.length - 1, n + 1)], dx = v[0] - u[0], dy = v[1] - u[1], l = Math.sqrt(dx * dx + dy * dy);
      if (l < .5) { dx = v[0] - p[0]; dy = v[1] - p[1]; l = Math.sqrt(dx * dx + dy * dy) || 1; }
      return [-1, 1].map(function (c) { var x = p[0] - dy / l * 6 * c, y = p[1] + dx / l * 6 * c; return [x - CX, y - CY, Math.max(H.z(x, y), H.z(p[0], p[1])) + 9]; });
    });
    for (i = 0; i + 1 < bords.length; i++) face([bords[i][1], bords[i + 1][1], bords[i + 1][0], bords[i][0]], [0, 0, 1], 1, 6);
  }
  // La scène dans `boite`. montrer(d) : une autre séance ; placer(i) : le point clair ; `panne(oui)` : le dessin 3D manque.
  function toileSportScene(boite, panne) {
    var H = toileSportHauteurs({}), pts = [], rang = 0, ecran = null, q, plat = null;
    var pas = el("div", "sp-pas", boite); pas.hidden = true;
    q = maquette(boite, {
      plan: { cadre: SPORT_CADRE, hauteur: 118, murs: [], meubles: [] }, seul: true, repos: { a: -.55, i: .72, z: .93 }, baisse: 70, jour: .5, portee: 420, vif: [.33, .85, .8],
      extra: function (face, CX, CY, S) { if (pts.length) toileSportBatir(S, face, CX, CY, H, pts); },
      apres: function (e) { ecran = e; poser(); },
      panne: function (oui) { if (oui) aPlat(); else if (plat) { plat.remove(); plat = null; } poser(); panne(oui); }
    });
    if (q) q.lampes([{ id: "soleil", x: 330, y: 380, z: 420, on: true, force: .7, couleur: [255, 206, 160] }]);
    function aPlat() {
      if (plat) plat.remove();
      plat = toileObjetSvg(boite, "sp-plat", "0 0 849 1398", '<polyline fill="none" stroke="rgb(84,217,204)" stroke-width="12" stroke-linejoin="round" stroke-linecap="round" points="' + pts.map(function (p) { return (p[0] - SPORT_CADRE[0]).toFixed(1) + "," + (p[1] - SPORT_CADRE[1]).toFixed(1); }).join(" ") + '"/>');
      boite.appendChild(pas);
    }
    function poser() {
      var p = pts[rang]; pas.hidden = !p; if (!p) return;
      var e = plat ? [(boite.offsetWidth / 2 - 234 + (p[0] - SPORT_CADRE[0]) * 468 / 849) / boite.offsetWidth, (60 + (p[1] - SPORT_CADRE[1]) * 770 / 1398) / boite.offsetHeight] : ecran && ecran(p[0], p[1], H.z(p[0], p[1]) + 14);
      if (e) pas.style.transform = "translate(" + (e[0] * boite.offsetWidth).toFixed(1) + "px," + (e[1] * boite.offsetHeight).toFixed(1) + "px)";
    }
    return {
      moteur: q,
      montrer: function (d) {
        H = toileSportHauteurs(d); pts = d.trace.map(toileSportPoint); rang = 0;
        if (q) q.refaire(false);
        if (!q || plat) aPlat();
        poser();
        return H;
      },
      placer: function (i) { rang = i; poser(); },
      detruire: function () { if (q) q.detruire(); }
    };
  }
