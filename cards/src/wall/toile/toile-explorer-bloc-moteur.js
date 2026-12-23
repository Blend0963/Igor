  // ----- l'Explorer du mur : le bloc de ville (croquis 196) -----
  // Une couche à nous, dessinée par-dessus le sol de Mapbox. La carte donne le sol ; ici on efface tout ce qui dépasse
  // du carré, on ajoute les deux tranches tournées vers nous, l'ombre, les bâtiments (coupés net au bord) et la lumière
  // des lieux. Quand la vue se redresse, le bloc s'ouvre : son carré grandit jusqu'à couvrir la fenêtre, sa tranche et
  // ses bâtiments s'aplatissent. À plat, ce n'est plus qu'une carte ; c'est du dessin, jamais un fondu.
  // Les bâtiments : un maillage par tuile, fabriqué UNE fois (toile-explorer-bloc-atelier.js, dans un ouvrier), gardé en
  // mémoire avec une limite, dessiné tuile par tuile. Glisser ne recalcule rien. Une couronne de tuiles autour de ce
  // qu'on voit est préparée en avance, d'abord du côté où l'on va. L'envoi à la carte graphique est compté (256 Ko par
  // image, rien pendant un geste déjà lent). Une tuile pas prête laisse voir le sol, puis ses bâtiments en sortent.
  // Rien n'est redessiné au repos : une image n'est demandée qu'à l'arrivée d'une tuile ou quand les lumières changent.
  // Dessine en mercator seulement : la caméra (toile-explorer-bloc-camera.js) ouvre toujours le bloc avant le zoom 6.
  var EXB_COTE = 700, EXB_OUVERT = 1950, EXB_EP = 150;
  // En mémoire : 72 Mo ou 48 tuiles au plus. Une couronne de 600 px, 12 tuiles d'avance au plus, deux demandes à la fois.
  var EXB_MO = 72, EXB_TUILES_MAX = 48, EXB_COURONNE = 600, EXB_AVANCE = 12, EXB_ENVOI = 262144, EXB_POUSSE_MS = 700, EXB_LENT_MS = 26;
  function exbMerc(lon, lat) { return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2]; }
  var EXB_SOMMETS = ["#version 300 es",
    "in vec4 p; in vec3 n; uniform mat4 M; uniform float pousse, un; uniform vec2 dec, sc; out vec3 vp; out vec3 vn; out float vt; out float vz;",
    "void main() { vec4 a = p * un; vec3 q = vec3(a.xy * sc.x + dec, a.z > 0. ? a.z * pousse : a.z * sc.y); vp = q; vn = n; vt = a.w; vz = a.z * (a.z > 0. ? pousse : 1.); gl_Position = M * vec4(q, 1.); }"].join("\n");
  // `mode` : 0 efface hors du carré, 1 l'ombre au sol, 2 les tranches, 3 la lumière au sol, 4 les bâtiments.
  var EXB_POINTS = ["#version 300 es",
    "precision highp float; in vec3 vp; in vec3 vn; in float vt; in float vz; uniform int mode; uniform float c, ep, m; uniform vec3 lum; uniform int nl; uniform vec2 L[8]; uniform float al; out vec4 o;",
    "float lampe(vec3 q) { float s = 0.; for (int i = 0; i < 8; i++) { if (i >= nl) break; float d = length(q - vec3(L[i], 14. * m)) / m; s += 1. / (1. + d * d / 1500.) * smoothstep(230., 40., d); } return min(s, 1.4); }",
    "void main() { vec2 a = abs(vp.xy);",
    "if (mode == 0) { if (max(a.x, a.y) < c) discard; o = vec4(0.); return; }",
    "if (mode == 1) { float d = length(max(a - c, 0.)) / c; o = vec4(0, 0, 0, .62 * pow(max(0., 1. - d / .42), 2.)); return; }",
    "if (mode == 2) { float h = -vp.z / ep; float f = vn.x < -.5 ? .9 : vn.x > .5 ? .62 : vn.y > .5 ? .76 : .5; vec3 b = mix(vec3(.235, .23, .222), vec3(.105, .103, .1), pow(h, .7)) * (f + .35); b += vec3(.2, .19, .175) * smoothstep(.035, 0., h); b *= 1. - .12 * step(.5, fract(h * 3.2 + .1)); b += lum * lampe(vec3(vp.xy, 0.)) * .22 * exp(-h * 5.); o = vec4(b, 1.); return; }",
    "if (max(a.x, a.y) > c) discard;",
    "if (mode == 3) { o = vec4(lum * lampe(vec3(vp.xy, 2. * m)) * .5, 0.); return; }",
    "if (!gl_FrontFacing) { o = vec4(.125, .122, .118, 1.) * al; return; }",
    "vec3 N = normalize(vn); vec3 base = mix(vec3(.33, .32, .305), vec3(.62, .6, .57), smoothstep(0., 48., vt));",
    "float s = .5 + .42 * max(0., dot(N, normalize(vec3(-.55, .42, .72)))) + .16 * N.z; float ao = N.z > .5 ? 1. : mix(.5, 1., smoothstep(0., 16., vz));",
    "vec3 q = base * s * ao; float e = lampe(vp); o = vec4(q * (1. - .35 * min(e, 1.)) + lum * e * (N.z > .5 ? .62 : .85), 1.) * al; }"].join("\n");
  // `images` : la mesure des images (exbImages) ; dit si un geste est lent, et s'il faut alléger.
  function exbBloc(images) {
    var gl, prog, U, map = null, fixe = {}, tuiles = new Map(), octets = 0, atelier = null, recus = [], envoi = 0, appels = new Set(), rates = new Map(), attendus = new Set(), faits = {}, compte = { faits: 0, refaits: 0, avance: 0, envoi: 0 }, avant = null, cap = [0, 0], lieux = [], teinte = [0.9, 0.66, 0.3], ouvert = 0, montre = 0, dernier = 0, vuA = 0;
    var doux = function (t) { return t * t * (3 - 2 * t); };
    var cote = function () { return EXB_COTE + (EXB_OUVERT - EXB_COTE) * doux(ouvert); };
    function sommets(tampon) {
      var a = gl.createVertexArray(), p = gl.getAttribLocation(prog, "p"), n = gl.getAttribLocation(prog, "n");
      gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
      gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 4, gl.SHORT, false, 12, 0);
      gl.enableVertexAttribArray(n); gl.vertexAttribPointer(n, 3, gl.BYTE, true, 12, 8);
      gl.bindVertexArray(null);
      return a;
    }
    function face(t, a, b, c, d, k) { [a, b, c, a, c, d].forEach(function (q) { t.push(q[0], q[1], q[2], 0, (k[0] * 127 & 255) | ((k[1] * 127 & 255) << 8), k[2] * 127 & 255); }); }
    function plaquer(t) { var v = { b: gl.createBuffer(), n: t.length / 6 }; gl.bindBuffer(gl.ARRAY_BUFFER, v.b); gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(t), gl.STATIC_DRAW); v.a = sommets(v.b); gl.bindBuffer(gl.ARRAY_BUFFER, null); return v; }
    function jeter(v) { if (v && v.b) { gl.deleteVertexArray(v.a); gl.deleteBuffer(v.b); } }
    // Le zoom des tuiles que la carte montre, et celles que touche ce qu'on voit (le carré tourné, ou toute la fenêtre).
    function cache() { return map && map.style && map.style.getOwnSourceCache(EXB_SOURCE); }
    function zoomTuiles(z) { var c = cache(), s = c && c.getSource(); return Math.max(13, Math.min(16, (s && s.maxzoom) || 16, Math.floor(z))); }
    function rayon() { return ouvert > 0.5 ? 850 : 500; }
    function voulues(z, plus) {
      if (map.getZoom() < 13) return []; // de haut, aucun bâtiment (et bien trop de tuiles)
      var c = map.getCenter(), o = exbMerc(c.lng, c.lat), T = Math.pow(2, z), r = (rayon() + (plus || 0)) / (512 * Math.pow(2, map.getZoom())), l = [];
      for (var x = Math.floor((o[0] - r) * T); x <= Math.floor((o[0] + r) * T); x++) for (var y = Math.floor((o[1] - r) * T); y <= Math.floor((o[1] + r) * T); y++) {
        var dx = Math.max(x / T - o[0], 0, o[0] - (x + 1) / T), dy = Math.max(y / T - o[1], 0, o[1] - (y + 1) / T);
        if (Math.hypot(dx, dy) < r) l.push([z + "/" + x + "/" + y, Math.hypot((x + 0.5) / T - o[0] - cap[0] * r, (y + 0.5) / T - o[1] - cap[1] * r)]);
      }
      // Les plus proches d'abord, du côté où l'on va.
      return l.sort(function (a, b) { return a[1] - b[1]; }).map(function (q) { return q[0]; });
    }
    function connue(k) { return tuiles.has(k) || appels.has(k) || !!faits[k]; }
    // `faits[k]` : chez l'ouvrier ou en route vers la carte graphique.
    function fabriquer(k, brut) {
      var q = k.split("/");
      faits[k] = 1; compte.faits++;
      if (rates.get(k) === "parti") compte.refaits++;
      atelier.demander(k, brut, Number(q[0]), Number(q[2]));
    }
    function brutDe(t) { var i = t && t.latestFeatureIndex; return i && i.rawTileData ? i.rawTileData : null; }
    // Ce qui manque : d'abord dans les tuiles que la carte a déjà (aucune requête de plus), puis, pour la couronne, demandé
    // par la carte elle-même (`_preloadTiles`, ce que fait son option publique `preloadOnly`, qui ne rend pas les tuiles) :
    // son jeton et sa session restent chez elle, et la tuile vient ensuite de la mémoire du navigateur quand on y arrive.
    // Ces deux noms internes (`_tiles`, `_preloadTiles`) valent pour la version fixée ; l'essai les garde.
    function preparer(calme) {
      var c = cache();
      if (!c || !gl || map.getZoom() <= 13.4 || document.hidden) return;
      dernier = Date.now();
      var o = map.getCenter(), m = exbMerc(o.lng, o.lat);
      if (avant) { var dx = m[0] - avant[0], dy = m[1] - avant[1], l = Math.hypot(dx, dy); cap = l * 512 * Math.pow(2, map.getZoom()) > 12 ? [dx / l, dy / l] : calme ? [0, 0] : cap; }
      avant = m;
      var z = zoomTuiles(map.getZoom()), pres = voulues(z), tout = voulues(z, EXB_COURONNE), la = {};
      c._tiles.forEach(function (t) { var i = t.tileID.canonical; la[i.z + "/" + i.x + "/" + i.y] = t; });
      tout.forEach(function (k) {
        var t = tuiles.get(k);
        if (t && t.revoir < Date.now()) tuiles.delete(k); // elle avait échoué : le réseau est peut-être revenu
        if (connue(k) || !la[k]) return;
        var b = la[k].hasData() && brutDe(la[k]);
        if (b) fabriquer(k, b); else if (la[k].state === "errored" && calme) tuiles.set(k, { n: 0, o: 0, revoir: Date.now() + 30000 });
      });
      // La couronne : seulement quand ce qu'on voit est servi, et jamais pendant un geste déjà lent.
      if (pres.some(function (k) { return !tuiles.has(k) && !faits[k]; }) || images.lent()) return;
      tout.filter(function (k) { return !connue(k) && !la[k] && !(rates.get(k) > Date.now()); }).slice(0, EXB_AVANCE).slice(0, Math.max(0, 2 - appels.size)).forEach(function (k) { avancer(c, k); });
    }
    function avancer(c, k) {
      var q = k.split("/").map(Number), modele = c._tiles.values().next().value;
      if (!modele || typeof c._preloadTiles !== "function") return;
      var Id = modele.tileID.constructor, ici = map;
      appels.add(k); compte.avance++;
      c._preloadTiles({ coveringTiles: function () { return [new Id(q[0], 0, q[0], q[1], q[2])]; } }, function (err, l) {
        appels.delete(k);
        if (map !== ici || !map) return;
        var t = l && l[0], b = brutDe(t);
        if (b && !connue(k)) fabriquer(k, b.slice(0));
        else if (!b) { if (err && err.status === 404) tuiles.set(k, { n: 0, o: 0 }); else rates.set(k, Date.now() + 15000); }
        if (t) { try { c._unloadTile(t); } catch (e) { /* déjà rendue */ } }
        // La suivante, au tour d'après.
        setTimeout(function () { if (map === ici) preparer(false); }, 30);
      });
    }
    function repere(k) {
      var q = k.split("/").map(Number), T = Math.pow(2, q[0]), a = [(q[1] + 0.5) / T, (q[2] + 0.5) / T], lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * a[1])));
      return { ancre: a, m: 1 / (EXB_TERRE * Math.cos(lat)) };
    }
    function recevoir(k, r) {
      if (!map) return;
      if (!r || !r.t.length) { delete faits[k]; tuiles.set(k, { n: 0, o: 0 }); return; }
      recus.push({ k: k, r: r, fait: 0, b: null });
      if (!envoi) envoi = requestAnimationFrame(envoyer);
    }
    // Vers la carte graphique, un morceau par image. La liaison en cours est remise : Mapbox croit la connaître.
    function envoyer() {
      envoi = 0;
      if (!map || !recus.length || gl.isContextLost()) return;
      if (!images.lent()) {
        var t0 = performance.now(), l = voulues(zoomTuiles(map.getZoom())), i = recus.findIndex(function (q) { return q.b || l.indexOf(q.k) >= 0; }), q = recus[Math.max(0, i)], r = q.r, avantB = gl.getParameter(gl.ARRAY_BUFFER_BINDING), avantA = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
        gl.bindVertexArray(null);
        if (!q.b) { q.b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q.b); gl.bufferData(gl.ARRAY_BUFFER, r.t.byteLength, gl.STATIC_DRAW); } else gl.bindBuffer(gl.ARRAY_BUFFER, q.b);
        var n = Math.min(EXB_ENVOI / 2, r.t.length - q.fait);
        gl.bufferSubData(gl.ARRAY_BUFFER, q.fait * 2, r.t, q.fait, n); q.fait += n;
        if (q.fait >= r.t.length) {
          recus.splice(recus.indexOf(q), 1); delete faits[q.k]; rates.delete(q.k);
          octets += r.t.byteLength;
          // Attendue à l'écran : ses bâtiments sortent du sol. Préparée d'avance : ils sont déjà debout.
          tuiles.set(q.k, Object.assign({ a: sommets(q.b), b: q.b, n: r.t.length / 6, grands: r.grands, o: r.t.byteLength, ne: attendus.delete(q.k) && !mouvementReduit() ? performance.now() : -1e9 }, repere(q.k)));
          ranger(); if (l.indexOf(q.k) >= 0) map.triggerRepaint();
        }
        gl.bindVertexArray(avantA); gl.bindBuffer(gl.ARRAY_BUFFER, avantB);
        compte.envoi = Math.max(compte.envoi, performance.now() - t0);
      }
      if (recus.length) envoi = requestAnimationFrame(envoyer);
    }
    // Trop de mémoire : les plus anciennes partent, jamais celles d'autour de nous.
    function ranger() {
      if (octets < EXB_MO * 1048576 && tuiles.size <= EXB_TUILES_MAX) return;
      var garde = voulues(zoomTuiles(map.getZoom()), EXB_COURONNE);
      for (var k of Array.from(tuiles.keys())) {
        if (octets < EXB_MO * 1048576 && tuiles.size <= EXB_TUILES_MAX) break;
        if (garde.indexOf(k) >= 0) continue;
        var t = tuiles.get(k); jeter(t); octets -= t.o; tuiles.delete(k); rates.set(k, "parti");
      }
      while (rates.size > 400) rates.delete(rates.keys().next().value);
    }
    function toucher() { voulues(montre).forEach(function (k) { var t = tuiles.get(k); if (t) { tuiles.delete(k); tuiles.set(k, t); } }); }
    var surIdle = function () { preparer(true); }, surMove = function () { if (Date.now() - dernier > 300) { preparer(false); if (montre) toucher(); } };
    // Une tuile arrive dans la carte : préparée aussitôt, sans attendre le repos.
    var surData = function (e) { if (e.tile && e.sourceId === EXB_SOURCE && Date.now() - dernier > 60) preparer(false); };
    return {
      id: "exb-bloc", type: "custom", renderingMode: "3d",
      onAdd: function (m, g) {
        map = m; gl = g;
        var s = function (t, x) { var o = gl.createShader(t); gl.shaderSource(o, x); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, s(gl.VERTEX_SHADER, EXB_SOMMETS)); gl.attachShader(prog, s(gl.FRAGMENT_SHADER, EXB_POINTS)); gl.linkProgram(prog);
        U = {}; ["M", "pousse", "un", "mode", "c", "ep", "m", "lum", "nl", "L", "dec", "sc", "al"].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
        var plaque = function (r, h) { var t = []; face(t, [-r, -r, h], [r, -r, h], [r, r, h], [-r, r, h], [0, 0, 1]); return plaquer(t); };
        fixe = { loin: plaque(6000, 0), ombre: plaque(EXB_COTE, -EXB_EP), dessus: plaque(EXB_COTE / 2, 0) };
        var t = [], q = EXB_COTE / 2;
        [[[-q, -q], [q, -q], [0, -1]], [[q, -q], [q, q], [1, 0]], [[q, q], [-q, q], [0, 1]], [[-q, q], [-q, -q], [-1, 0]]].forEach(function (x) {
          face(t, [x[0][0], x[0][1], 0], [x[1][0], x[1][1], 0], [x[1][0], x[1][1], -EXB_EP], [x[0][0], x[0][1], -EXB_EP], [x[2][0], x[2][1], 0]);
        });
        fixe.cotes = plaquer(t);
        atelier = exbAtelier(recevoir, function () { return images.lent(); });
        map.on("idle", surIdle); map.on("move", surMove); map.on("data", surData);
      },
      onRemove: function () {
        if (envoi) cancelAnimationFrame(envoi);
        if (atelier) atelier.arreter();
        envoi = 0; recus = []; faits = {}; octets = 0; appels = new Set(); attendus = new Set();
        try { map.off("idle", surIdle); map.off("move", surMove); map.off("data", surData); tuiles.forEach(jeter); Object.keys(fixe).forEach(function (k) { jeter(fixe[k]); }); gl.deleteProgram(prog); } catch (e) { /* le contexte est perdu */ }
        tuiles = new Map(); fixe = {}; map = null;
      },
      render: function (g, mat) {
        var z = map.getZoom();
        ouvert = Math.max(0, Math.min(1, 1 - map.getPitch() / 38));
        if (z < 6) return;
        var plein = ouvert > 0.995, demi = cote() / 2, ep = EXB_EP * (1 - ouvert), c = map.getCenter(), o = exbMerc(c.lng, c.lat), px = 1 / (512 * Math.pow(2, z));
        if (plein && !lieux.length && z <= 13.4) return;
        // Tout est compté autour du centre de l'écran, en doubles : précis de près.
        var M = function (s) { var r = new Float32Array(16); for (var i = 0; i < 4; i++) { r[i] = mat[i] * s; r[4 + i] = mat[4 + i] * s; r[8 + i] = mat[8 + i] * s; r[12 + i] = mat[i] * o[0] + mat[4 + i] * o[1] + mat[12 + i]; } return r; };
        gl.useProgram(prog); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.depthRange(0, 1); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
        var mpx = 1 / (EXB_TERRE * Math.cos(c.lat * Math.PI / 180)) / px;
        var uni = function (mode, unite, m) {
          var t = new Float32Array(16);
          lieux.forEach(function (q, i) { t[2 * i] = (q[0] - o[0]) / px / unite; t[2 * i + 1] = (q[1] - o[1]) / px / unite; });
          gl.uniform1i(U.mode, mode); gl.uniform1f(U.c, plein ? 1e6 : demi / unite); gl.uniform1f(U.ep, ep); gl.uniform2f(U.sc, 1, 1); gl.uniform2f(U.dec, 0, 0); gl.uniform1f(U.un, 1); gl.uniform1f(U.pousse, 1); gl.uniform1f(U.m, m); gl.uniform1f(U.al, 1);
          gl.uniform1i(U.nl, lieux.length); gl.uniform2fv(U.L, t); gl.uniform3fv(U.lum, teinte);
        };
        var dessine = function (v, n) { gl.bindVertexArray(v.a); gl.drawArrays(gl.TRIANGLES, 0, n || v.n); };
        var ecran = M(px), mm = Math.min(Math.max(mpx, 0.5), 1.6), grand = cote() / EXB_COTE, prof = 1 - ouvert;
        var carre = function (mode, v, s, h) { uni(mode, 1, mm); gl.uniform2f(U.sc, s, h); gl.uniformMatrix4fv(U.M, false, ecran); dessine(v); };
        if (!plein) {
          gl.blendFunc(gl.ZERO, gl.SRC_ALPHA); carre(0, fixe.loin, 1, 1);
          gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); carre(1, fixe.ombre, grand, prof);
        }
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.frontFace(gl.CCW);
        // Seules les deux tranches tournées vers nous se dessinent ; le dessus de la carte reste intact.
        if (!plein) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); carre(2, fixe.cotes, grand, prof); gl.disable(gl.CULL_FACE); }
        if (lieux.length) { gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE); carre(3, fixe.dessus, grand, 1); gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
        if (z > 13.4) {
          // Les tuiles du zoom courant dès qu'elles sont toutes prêtes ; en attendant, celles d'avant restent.
          var zt = zoomTuiles(z), la = voulues(zt), t0 = performance.now(), encore = false;
          if (t0 - vuA > 400) montre = 0; // de retour de plus haut : on repart de ce zoom-ci
          vuA = t0;
          if (zt !== montre && (!montre || la.every(function (k) { return tuiles.has(k); }))) montre = zt;
          la.forEach(function (k) { if (!tuiles.has(k) && zt === montre) attendus.add(k); });
          // En approchant, les bâtiments montent avec le zoom.
          var pousse = Math.max(0, Math.min(1, (z - 13.4) / 1.1)) * (1 - ouvert), voile = Math.min(1, (z - 13.4) / 0.25);
          voulues(montre).forEach(function (k) {
            var t = tuiles.get(k);
            if (!t || !t.n) return;
            var ne = Math.min(1, (t0 - t.ne) / EXB_POUSSE_MS), sort = ne * ne * (3 - 2 * ne);
            if (ne < 1) encore = true;
            uni(4, t.m / px, 1); gl.uniform1f(U.un, 0.1); gl.uniform1f(U.al, voile * Math.min(1, ne * 3)); gl.uniform1f(U.pousse, pousse * sort); gl.uniform2f(U.dec, (t.ancre[0] - o[0]) / t.m, (t.ancre[1] - o[1]) / t.m); gl.uniformMatrix4fv(U.M, false, M(t.m)); dessine(t, images.allege() ? t.grands || 0 : t.n);
          });
          if (encore) map.triggerRepaint();
        }
        gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      },
      cote: cote,
      ouvert: function () { return ouvert; },
      // Les lieux qui s'allument (huit au plus) : [longitude, latitude], et leur couleur [r, v, b] sur 255.
      lieux: function (l, c) { lieux = l.slice(0, 8).map(function (q) { return exbMerc(q[0], q[1]); }); teinte = c.map(function (x) { return x / 255; }); if (map) map.triggerRepaint(); },
      etat: function () {
        var n = 0, monte = 0, a = atelier ? atelier.etat() : {}; tuiles.forEach(function (t) { n += t.n / 3; if (performance.now() - t.ne < EXB_POUSSE_MS) monte++; });
        return Object.assign({ triangles: n, tuiles: tuiles.size, montent: monte, mo: Math.round(octets / 104857.6) / 10, attente: (atelier ? atelier.attente() : 0) + recus.length + appels.size, lieux: lieux.length, ouvrier: a.ouvrier, pire: Math.max(a.pire || 0, Math.round(compte.envoi * 10) / 10), pretes: map && map.getZoom() > 13.4 ? voulues(zoomTuiles(map.getZoom())).every(function (k) { return tuiles.has(k); }) : true }, { faits: compte.faits, refaits: compte.refaits, avance: compte.avance });
      }
    };
  }
