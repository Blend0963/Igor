  // ----- l'Explorer du mur : l'atelier des bâtiments (croquis 196) -----
  // D'une tuile brute (le format des tuiles vectorielles, couche « building » de mapbox-streets-v8) au maillage prêt pour
  // la carte graphique : 12 octets par sommet (x, y, z et hauteur en décimètres autour du milieu de la tuile, la normale).
  // Cela se fait dans un ouvrier, hors du fil qui dessine ; si le navigateur le refuse, ici même par tranches de quelques
  // millisecondes. Les grands bâtiments d'abord, les petits à la fin : le niveau allégé s'arrête avant eux.
  var EXB_HAUTEUR = 1.25, EXB_TERRE = 40075016.7, EXB_TRANCHE_MS = 4; // les hauteurs un peu forcées, comme la maquette
  // Se suffit à elle-même : son texte part dans l'ouvrier. `fabriquer(brut, z, y)` → { suite(ms) → fini ?, rendre() }.
  function exbFabrique(decouper, forcer, terre) {
    var texte = new TextDecoder();
    function lecteur(u, i, fin) {
      var l = {
        i: i, fin: fin,
        entier: function () { var r = 0, m = 1, b; do { b = u[l.i++]; r += (b & 127) * m; m *= 128; } while (b > 127); return r; },
        // Les champs d'un message : f(numéro, type) lit le sien, ou rend false et il est passé.
        champs: function (f) {
          while (l.i < l.fin) {
            var c = l.entier(), t = c & 7;
            if (f(c >> 3, t) !== false) continue;
            if (t === 0) l.entier(); else if (t === 1) l.i += 8; else if (t === 2) { var n = l.entier(); l.i += n; } else if (t === 5) l.i += 4; else throw new Error("tuile illisible");
          }
        },
        sous: function () { var n = l.entier(), s = lecteur(u, l.i, l.i + n); l.i += n; return s; },
        mot: function () { var n = l.entier(), s = texte.decode(u.subarray(l.i, l.i + n)); l.i += n; return s; }
      };
      return l;
    }
    function tas() {
      var t = new Int16Array(6 * 4096), n = 0;
      return {
        sommet: function (x, y, z, h, nx, ny, nz) {
          if (n + 6 > t.length) { var g = new Int16Array(t.length * 2); g.set(t); t = g; }
          t[n] = x; t[n + 1] = y; t[n + 2] = z; t[n + 3] = h; t[n + 4] = (nx & 255) | ((ny & 255) << 8); t[n + 5] = nz & 255; n += 6;
        },
        face: function (a, b, c, d, k, h) { var s = this; [a, b, c, a, c, d].forEach(function (q) { s.sommet(q[0], q[1], q[2], h, k[0] * 127, k[1] * 127, k[2] * 127); }); },
        vue: function () { return t.subarray(0, n); }
      };
    }
    // Les anneaux d'une forme, sans leur point de fermeture.
    function anneaux(g) {
      var l = [], c = null, x = 0, y = 0;
      while (g.i < g.fin) {
        var k = g.entier(), n = k >> 3; k &= 7;
        if (k === 7) { c = null; continue; }
        while (n--) { var a = g.entier(), b = g.entier(); x += a % 2 ? -(a + 1) / 2 : a / 2; y += b % 2 ? -(b + 1) / 2 : b / 2; if (k === 1) l.push(c = []); if (c) c.push([x, y]); }
      }
      return l;
    }
    function batiment(dans, an, B, H, k, demi) {
      var plat = [], trous = [], faits = [];
      an.forEach(function (q0, i) {
        var q = q0.map(function (p) { return [Math.round((p[0] - demi) * k), Math.round((p[1] - demi) * k)]; }), aire = 0;
        q.forEach(function (a, j) { var b = q[(j + 1) % q.length]; aire += a[0] * b[1] - b[0] * a[1]; });
        if (q.length < 3 || !aire) return;
        if ((aire < 0) === !i) q.reverse();
        if (i) trous.push(plat.length / 2);
        q.forEach(function (a) { plat.push(a[0], a[1]); });
        faits.push(q);
      });
      if (!plat.length || plat.some(function (v) { return Math.abs(v) > 32000; })) return;
      faits.forEach(function (q) {
        q.forEach(function (a, j) {
          var b = q[(j + 1) % q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l > 2) dans.face([a[0], a[1], B], [a[0], a[1], H], [b[0], b[1], H], [b[0], b[1], B], [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0], H);
        });
      });
      var ix = decouper(plat, trous);
      for (var i = 0; i < ix.length; i += 3) {
        var s = [ix[i], ix[i + 1], ix[i + 2]].map(function (j) { return [plat[2 * j], plat[2 * j + 1]]; });
        if ((s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[2][0] - s[0][0]) * (s[1][1] - s[0][1]) > 0) s.reverse();
        s.forEach(function (q) { dans.sommet(q[0], q[1], H, H, 0, 0, 127); });
      }
    }
    function aire(q) { var s = 0; q.forEach(function (a, j) { var b = q[(j + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; }); return s / 2; }
    function valeur(l) {
      var v = null;
      l.champs(function (n, t) {
        if (n === 1) v = l.mot();
        else if (n === 2 || n === 3) { var d = new DataView(u8(l).buffer, u8(l).byteOffset + l.i, n === 2 ? 4 : 8); v = n === 2 ? d.getFloat32(0, true) : d.getFloat64(0, true); l.i += n === 2 ? 4 : 8; }
        else if (n === 4 || n === 5) v = l.entier();
        else if (n === 6) { var e = l.entier(); v = e % 2 ? -(e + 1) / 2 : e / 2; }
        else if (n === 7) v = !!l.entier();
        else return false;
      });
      return v;
    }
    var octets = null;
    function u8() { return octets; }
    return function (brut, z, y) {
      var u = octets = new Uint8Array(brut), formes = [], cles = [], vals = [], etendue = 4096, grands = tas(), petits = tas(), i = 0;
      var tuile = lecteur(u, 0, u.length);
      tuile.champs(function (n) {
        if (n !== 3) return false;
        var c = tuile.sous(), nom = "", f = [], ks = [], vs = [], e = 4096;
        c.champs(function (m) {
          if (m === 1) nom = c.mot(); else if (m === 2) f.push(c.sous()); else if (m === 3) ks.push(c.mot()); else if (m === 4) vs.push(c.sous()); else if (m === 5) e = c.entier(); else return false;
        });
        if (nom === "building") { formes = f; cles = ks; vals = vs.map(valeur); etendue = e; }
      });
      // Un décimètre du sol, en unités de la tuile, à la latitude de son milieu.
      var lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / Math.pow(2, z)))), k = 10 * terre * Math.cos(lat) / Math.pow(2, z) / etendue;
      function un(l) {
        var p = {}, type = 0, g = null;
        l.champs(function (n) {
          if (n === 2) { var t = l.sous(); while (t.i < t.fin) { var c = t.entier(), v = t.entier(); p[cles[c]] = vals[v]; } } else if (n === 3) type = l.entier(); else if (n === 4) g = l.sous(); else return false;
        });
        if (type !== 3 || !g || p.extrude === "false" || p.underground === "true") return;
        var H = Math.min(32000, Math.round(Number(p.height) * 10 * forcer)), B = Math.round((Number(p.min_height) || 0) * 10 * forcer);
        if (!(H > B)) return;
        // Les contours et leurs trous : un anneau tourné comme le premier ouvre un nouveau contour.
        var polys = [], sens = 0;
        anneaux(g).forEach(function (q) { var a = aire(q); if (!a) return; if (!sens) sens = a; if (a * sens > 0) polys.push([q]); else polys[polys.length - 1].push(q); });
        polys.forEach(function (an) {
          // Hors de la tuile (dans sa marge) : la voisine le dessine.
          if (!an[0].some(function (q) { return q[0] >= 0 && q[0] <= etendue && q[1] >= 0 && q[1] <= etendue; })) return;
          batiment(Math.abs(aire(an[0])) * k * k < 9000 || H < 50 ? petits : grands, an, B, H, k, etendue / 2);
        });
      }
      return {
        suite: function (ms) {
          var t0 = performance.now();
          octets = u;
          while (i < formes.length) { try { un(formes[i++]); } catch (e) { /* un contour mal formé : ce bâtiment-là manque */ } if (performance.now() - t0 > ms) break; }
          return i >= formes.length;
        },
        rendre: function () { var a = grands.vue(), b = petits.vue(), t = new Int16Array(a.length + b.length); t.set(a); t.set(b, a.length); return { t: t, grands: a.length / 6 }; }
      };
    };
  }
  // `prete(cle, { t, grands } | null)`. Une demande à la fois dans le repli, dans l'ordre reçu.
  function exbAtelier(prete, freiner) {
    var ouvrier = null, fabriquer = null, file = [], tour = 0, enCours = {}, pire = 0, fini = false;
    function ici() {
      tour = 0;
      if (fini || !file.length) return;
      if (!freiner()) {
        var t0 = performance.now(), d = file[0];
        try {
          if (!fabriquer) fabriquer = exbFabrique(exbDecoupe(), EXB_HAUTEUR, EXB_TERRE);
          if (!d.job) d.job = fabriquer(d.brut, d.z, d.y); else if (d.job.suite(EXB_TRANCHE_MS)) { file.shift(); rendre(d.cle, d.job.rendre()); }
        } catch (e) { file.shift(); rendre(d.cle, null); }
        pire = Math.max(pire, performance.now() - t0);
      }
      if (file.length && !tour) tour = requestAnimationFrame(ici);
    }
    function rendre(cle, r) { delete enCours[cle]; if (!fini) prete(cle, r); }
    function repli() {
      if (ouvrier) { try { ouvrier.terminate(); } catch (e) { /* déjà parti */ } ouvrier = null; }
      Object.keys(enCours).forEach(function (c) { file.push(enCours[c]); });
      if (file.length && !tour) tour = requestAnimationFrame(ici);
    }
    try {
      var texte = "var f=(" + exbFabrique + ")((" + exbDecoupe + ")()," + EXB_HAUTEUR + "," + EXB_TERRE + ");onmessage=function(e){var d=e.data,r=null;try{var j=f(d.brut,d.z,d.y);while(!j.suite(1e9));r=j.rendre();}catch(x){r=null;}postMessage({cle:d.cle,r:r},r?[r.t.buffer]:[]);};";
      var url = URL.createObjectURL(new Blob([texte], { type: "text/javascript" }));
      ouvrier = new Worker(url);
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      ouvrier.onmessage = function (e) { rendre(e.data.cle, e.data.r); };
      ouvrier.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); repli(); };
    } catch (e) { ouvrier = null; }
    return {
      // `brut` est recopié : la carte garde le sien.
      demander: function (cle, brut, z, y) {
        if (enCours[cle]) return;
        var d = enCours[cle] = { cle: cle, brut: brut, z: z, y: y };
        if (ouvrier) { try { ouvrier.postMessage({ cle: cle, brut: brut, z: z, y: y }); return; } catch (e) { repli(); return; } }
        file.push(d); if (!tour) tour = requestAnimationFrame(ici);
      },
      attente: function () { return Object.keys(enCours).length; },
      etat: function () { return { ouvrier: !!ouvrier, pire: Math.round(pire * 10) / 10 }; },
      arreter: function () { fini = true; file = []; enCours = {}; if (tour) cancelAnimationFrame(tour); if (ouvrier) ouvrier.terminate(); ouvrier = null; }
    };
  }
