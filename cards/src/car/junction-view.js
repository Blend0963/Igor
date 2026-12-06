  // ----- the junction view: the road as the driver sees it at a junction -----
  // (window.igorJunction2(model, options) → an SVG string; models and themes inside.)
  // Igor — vue de jonction : la route vue depuis la voiture (caméra haute,
  // inclinée), dessinée à partir d'un modèle d'intersection et de ses
  // paramètres (angle, voies, sortie). Tout est vectoriel, rien à télécharger.
  (function (root) {
    var THEMES = {
      nuit:    { noChev: true, bg0: "#0d0f12", bg1: "#0d0f12", ground: "#0d0f12", road: "#1d2229", edge: "#3a414b", dash: "#59606a", island: "#11161b", route: "#59d0e0", glow: "rgba(89,208,224,.55)", head: "#e8f9fc", text: "#e8e4dc", dim: "#8a9099", grid: null },
      filaire: { bg0: "#0a0c10", bg1: "#050607", ground: "#07080a", road: "rgba(255,255,255,.015)", edge: "#4b525c", dash: "#3a414b", island: "#07080a", route: "#59d0e0", glow: "rgba(89,208,224,.5)", head: "#e8f9fc", text: "#e8e4dc", dim: "#6b717a", grid: "#14181d" },
      // As TomTom's own navigation: pale blue line, lighter heart, soft halo,
      // nothing left behind the arrow; the ground is the head unit's own black.
      orbis:   { bg0: "#0d0f12", bg1: "#0d0f12", ground: "#0d0f12", road: "#1b2027", edge: "#2a313a", dash: "#48525c", island: "#12161b", route: "#8fd6fa", routeEdge: "#3f9fe6", core: "#d4f4ff", glow: "rgba(95,185,255,.45)", head: "#e8f9fc", text: "#e8e4dc", dim: "#8a9099", grid: null, noChev: true, car: true },
      tel:     { bg0: "#11161c", bg1: "#11161c", ground: "#11161c", road: "#222a33", edge: "#323b46", dash: "#56616c", island: "#171d24", route: "#8fd6fa", routeEdge: "#3f9fe6", core: "#d4f4ff", glow: "rgba(95,185,255,.45)", head: "#e8f9fc", text: "#e8e4dc", dim: "#8a9099", grid: null, noChev: true },
      jour:    { bg0: "#c9ced3", bg1: "#dfe3e6", ground: "#d4d8d2", road: "#8d939b", edge: "#f4f5f6", dash: "#f4f5f6", island: "#b9c3ad", route: "#2f8fe0", glow: "rgba(47,143,224,.45)", head: "#ffffff", text: "#14171b", dim: "#5a6069", grid: null }
    };
    var LW = 3.5;
    // Tout texte posé dans le SVG (panneaux, distance, phrase) est échappé : il vient de la carte du téléphone.
    function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function rad(d) { return d * Math.PI / 180; }
    function dir(b) { return [Math.sin(rad(b)), Math.cos(rad(b))]; }      // bearing: 0 ahead, 90 right
    function add(a, b, k) { return [a[0] + b[0] * (k == null ? 1 : k), a[1] + b[1] * (k == null ? 1 : k)]; }
    function bez(p0, p1, p2, n) { var o = []; for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; o.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); } return o; }
    function dens(pts, step) { var o = [pts[0]]; for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / step)); for (var k = 1; k <= n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; }
    function offset(pts, d) {
      return pts.map(function (p, i) {
        var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
        return [p[0] + dz / L * d, p[1] - dx / L * d];
      });
    }
    function arcPts(c, r, a0, a1, n) { var o = []; for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; o.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); } return o; }

    // ---------- the catalogue: each model gives roads and the route ----------
    // road: { pts, n (lanes), kind: "mw" | "rd" }   route: { pts, w (m) }
    var J = 46;
    function arm(b, len, n, from) { var c = from || [0, J], d = dir(b); return { pts: dens([add(c, d, 0), add(c, d, len)], 4), n: n }; }
    var MODELS = {
      // ----- autoroute -----
      sortie_droite: function (o) {
        var n = o.lanes || 3, xr = (n / 2 - 0.5) * LW, br = dens([[xr, -10], [xr, J - 34]], 5).concat(bez([xr, J - 34], [xr + 2, J - 4], [xr + 34, J + 30], 24).slice(1)).concat(dens([[xr + 34, J + 30], [xr + 110, J + 110]], 6));
        return { kind: "mw", roads: [{ pts: dens([[0, -10], [0, 260]], 6), n: n }, { pts: br, n: o.exitLanes || 1 }],
          route: { pts: br, w: LW * (o.exitLanes || 1) }, gore: { at: [xr + 4, J + 8], side: 1 }, camX: 0 };
      },
      sortie_gauche: function (o) { var m = MODELS.sortie_droite(o); return mirror(m); },
      bifurcation: function (o) {
        var n = o.lanes || 4, br = function (sd) { return dens([[sd * LW, -10], [sd * LW, J - 20]], 5).concat(bez([sd * LW, J - 20], [sd * LW, J + 6], [sd * 20, J + 40], 20).slice(1)).concat(dens([[sd * 20, J + 40], [sd * 52, J + 160]], 6).slice(1)); }, L = br(-1), R = br(1);
        var go = o.side === "left" ? L : R;
        return { kind: "mw", roads: [{ pts: dens([[0, -10], [0, J - 20]], 6), n: n, ghost: true }, { pts: L, n: n / 2 }, { pts: R, n: n / 2 }],
          route: { pts: go, w: LW * n / 2 }, gore: { at: [0, J + 22], side: 0 }, camX: 0 };
      },
      echangeur: function (o) {
        var m = MODELS.sortie_droite({ lanes: o.lanes || 3, exitLanes: 2 }), b = m.roads[1].pts, cut = b.findIndex(function (q) { return q[1] > J + 30; }), end = b[cut], A = bez(end, [end[0] + 14, end[1] + 16], [end[0] + 22, end[1] + 60], 18).concat(dens([[end[0] + 22, end[1] + 60], [end[0] + 30, end[1] + 140]], 6).slice(1)), B = bez(end, [end[0] + 16, end[1] + 16], [end[0] + 60, end[1] + 40], 16);
        m.roads[1] = { pts: b.slice(0, cut + 1), n: 2 }; m.roads.push({ pts: A, n: 1 }, { pts: B, n: 1 });
        var go = o.side === "right" ? B : A;
        m.route = { pts: b.slice(0, cut + 1).concat(go.slice(1)), w: LW };
        return m;
      },
      insertion: function (o) {
        var n = o.lanes || 3, xr = (n / 2 - 0.5) * LW, xo = xr + LW + 3, ramp = dens([[xo, -10], [xo, J - 20]], 5).concat(bez([xo, J - 20], [xo, J + 4], [xr + LW, J + 18], 14));
        var join = bez([xr + LW, J + 18], [xr + LW * 0.6, J + 32], [xr, J + 44], 12);
        return { kind: "mw", roads: [{ pts: dens([[0, -10], [0, 260]], 6), n: n }, { pts: ramp.concat(dens([[xr + LW, J + 18], [xr + LW, J + 50]], 5)), n: 1 }],
          route: { pts: ramp.concat(join.slice(1)).concat(dens([[xr, J + 44], [xr, 220]], 6)), w: LW }, camX: xr };
      },
      fin_de_voie: function (o) {
        var n = o.lanes || 3, xr = (n / 2 - 0.5) * LW;
        return { kind: "mw", roads: [{ pts: dens([[-LW / 2, -10], [-LW / 2, 260]], 6), n: n - 1 }, { pts: dens([[xr, -10], [xr, J + 10]], 6), n: 1, taper: true }],
          route: { pts: dens([[xr, -10], [xr, J - 24]], 4).concat(bez([xr, J - 24], [xr, J - 6], [xr - LW, J + 14], 12)).concat(dens([[xr - LW, J + 14], [xr - LW, 220]], 6)), w: LW } };
      },
      peage: function (o) {
        var k = o.booths || 8, rs = [{ pts: dens([[0, -10], [0, J - 30]], 6), n: 3 }];
        var plaza = { pts: dens([[0, J - 30], [0, J + 20]], 4), n: k, plaza: true };
        rs.push(plaza, { pts: dens([[0, J + 20], [0, 260]], 6), n: 3 });
        var lane = (o.lane != null ? o.lane : 2) - (k - 1) / 2;
        return { kind: "mw", roads: rs, booths: { z: J, n: k, w: LW * k }, route: { pts: dens([[0, -10], [0, J - 34]], 4).concat(bez([0, J - 34], [0, J - 20], [lane * LW, J - 8], 10)).concat(dens([[lane * LW, J - 8], [lane * LW, J + 8]], 4)).concat(bez([lane * LW, J + 8], [lane * LW, J + 20], [0, J + 32], 10)).concat(dens([[0, J + 32], [0, 220]], 6)), w: LW } };
      },
      // ----- route / ville -----
      carrefour: function (o) {
        var arms0 = (o.arms && o.arms.length ? o.arms : [0, 90, -90]).filter(function (b) { return Math.abs(Math.abs(b) - 180) > 25; }), a = o.angle || 90;
        // The way out: the real arm nearest the turn's angle.
        if (o.arms && o.arms.length) arms0.forEach(function (b) { if (Math.abs(b - (o.angle || 90)) < Math.abs(a - (o.angle || 90)) || a === (o.angle || 90) && arms0.indexOf(a) < 0) a = b; });
        if (arms0.indexOf(a) < 0) arms0.push(a);
        var arms = arms0.concat([180]);
        var roads = arms.map(function (b) { return arm(b, b === 180 ? J + 10 : 160, 2); });
        var din = dir(a), out = add([0, J], din, 7), turn = bez([LW / 2, J - 9], [LW / 2 + (a > 0 ? 0 : 0), J + (Math.abs(a) > 100 ? 2 : -1)], add(out, [din[1] * LW / 2 * -1 * -1, -din[0] * LW / 2], 0), 16);
        var exitP = add(add([0, J], din, 10), [din[1] * LW / 2, -din[0] * LW / 2]);
        var route = dens([[LW / 2, -10], [LW / 2, J - 9]], 4).concat(bez([LW / 2, J - 9], [LW / 2 + (a < 0 ? 0 : 1), J + (a < 0 ? 2 : -LW / 2)], exitP, 18)).concat(dens([exitP, add(exitP, din, 140)], 6));
        return { kind: "rd", roads: roads, route: { pts: route, w: LW }, stop: o.stop };
      },
      t: function (o) { return MODELS.carrefour({ angle: o.angle || -90, arms: [90, -90] }); },
      patte_oie: function (o) {
        var a = o.angle || 30, s = a > 0 ? 1 : -1;
        return { kind: "rd", roads: [arm(180, J + 10, 2), arm(0, 160, 2), arm(a, 160, 2)], route: { pts: dens([[LW / 2, -10], [LW / 2, J - 6]], 4).concat(bez([LW / 2, J - 6], [LW / 2, J + 6], add(add([0, J], dir(a), 22), [dir(a)[1] * LW / 2, -dir(a)[0] * LW / 2]), 14)).concat(dens([add(add([0, J], dir(a), 22), [dir(a)[1] * LW / 2, -dir(a)[0] * LW / 2]), add(add([0, J], dir(a), 160), [dir(a)[1] * LW / 2, -dir(a)[0] * LW / 2])], 6)), w: LW } };
      },
      rond_point: function (o) {
        var nb = o.branches || 4, ex = Math.max(1, o.exit || 2), R = 14, C = [0, J + R], roads = [], ring = arcPts(C, R, 0, Math.PI * 2, 72);
        roads.push({ pts: ring, n: 2, ring: true });
        var bear = [180]; for (var i = 1; i < nb; i++) bear.push(180 - i * 360 / nb);
        // The real arms (read on the phone's map), in the order the car meets them going round.
        if (o.arms && o.arms.length) bear = [180].concat(o.arms.filter(function (b) { return Math.abs(Math.abs(b) - 180) > 20; }).sort(function (a, b) { return ((180 - a) % 360 + 360) % 360 - ((180 - b) % 360 + 360) % 360; }));
        if (ex >= bear.length) ex = bear.length - 1;
        bear.forEach(function (b) { roads.push(arm(b, b === 180 ? J + 10 : 140, 2, add(C, dir(b), R))); });
        // In France: round the island to the right (anticlockwise seen from above).
        var th0 = -Math.PI / 2, thx = th0 + rad(180 - bear[ex]) + 0.0001, rr = R + LW * 0.5;
        var b2 = bear[ex], ep = add(C, dir(b2), R + 4), side = [dir(b2)[1] * LW / 2, -dir(b2)[0] * LW / 2];
        // Smooth all along: into the ring and out of it on curves, no corner.
        var ta = th0 + 0.5, tb = thx - 0.5, S0 = [C[0] + rr * Math.cos(ta), C[1] + rr * Math.sin(ta)], E0 = [C[0] + rr * Math.cos(tb), C[1] + rr * Math.sin(tb)];
        var tE = [-Math.sin(tb), Math.cos(tb)], X0 = add(ep, side, 1), X1 = add(X0, dir(b2), 6);
        var route = dens([[LW / 2, -10], [LW / 2, J - 9]], 4).concat(bez([LW / 2, J - 9], [LW / 2, S0[1] - 2], S0, 14).slice(1)).concat(arcPts(C, rr, ta, tb, 48).slice(1))
          .concat(bez(E0, add(E0, tE, 5), X1, 14).slice(1)).concat(dens([X1, add(add(C, dir(b2), R + 140), side)], 6).slice(1));
        return { kind: "rd", roads: roads, island: { c: C, r: R - LW }, route: { pts: route, w: LW }, camZ: 24, camX: 0 };
      },
      demi_tour: function (o) {
        var g = 5;  // median
        return { kind: "rd", roads: [{ pts: dens([[g / 2 + LW, -10], [g / 2 + LW, 260]], 6), n: 2 }, { pts: dens([[-g / 2 - LW, -10], [-g / 2 - LW, 260]], 6), n: 2 }, { pts: dens([[-g / 2, J], [g / 2, J]], 1), n: 2, gap: true }],
          route: { pts: dens([[g / 2 + LW / 2, -10], [g / 2 + LW / 2, J - 4]], 4).concat(arcPts([0, J + 2], g / 2 + LW / 2, 0, Math.PI, 24)).concat(dens([[-g / 2 - LW / 2, J - 4], [-g / 2 - LW / 2, -10]], 4)), w: LW } };
      },
      preselection: function (o) {
        // 3 lanes before a crossroads: left-turn, straight, right-turn; the car takes `lane`.
        var a = o.angle != null ? o.angle : -90, m = MODELS.carrefour({ angle: a, arms: [0, 90, -90] });
        m.roads[3] = { pts: dens([[LW / 2, -10], [LW / 2, J - 9]], 4), n: 3, arrows: o.lanes || ["l", "s", "r"], go: o.go != null ? o.go : 0 };
        m.roads.push({ pts: dens([[-LW, -10], [-LW, J - 9]], 4), n: 1 });
        var lx = (o.go != null ? o.go : 0) - 1;
        var rest = m.route.pts.filter(function (p) { return p[1] >= J - 9 || p[0] < 0 && p[1] > J - 9; }); m.route.pts = dens([[lx * LW + LW / 2, -10], [lx * LW + LW / 2, J - 10]], 4).concat(bez([lx * LW + LW / 2, J - 10], [lx * LW + LW / 2, J + 4], rest[Math.min(rest.length - 1, 14)], 12)).concat(rest.slice(15));
        return m;
      }
    };
    function mirror(m) {
      var f = function (pts) { return pts.map(function (p) { return [-p[0], p[1]]; }); };
      m.roads.forEach(function (r) { r.pts = f(r.pts); }); m.route.pts = f(m.route.pts); if (m.gore) m.gore.at = [-m.gore.at[0], m.gore.at[1]];
      return m;
    }

    // ---------- the drawing ----------
    function render(model, opt) {
      var W = opt.W || 800, H = opt.H || 450, T = THEMES[opt.theme || "nuit"], m = MODELS[model](opt.p || {});
      var hc = m.cam || opt.camH || (m.kind === "mw" ? 34 : 40), pitch = rad(opt.pitch || (m.kind === "mw" ? 32 : 42)), f = W * 0.55, cx = W / 2, cy = H * (opt.cy || (m.kind === "mw" ? 0.3 : 0.22));
      var zn = 2, sp = Math.sin(pitch), cp = Math.cos(pitch), camX = opt.camX != null ? opt.camX : m.camX != null ? m.camX : (m.route.pts[0][0] * 0.6);
      var camZ = opt.camZ != null ? opt.camZ : m.camZ != null ? m.camZ : (m.kind === "mw" ? 0 : 8), P = function (q) { var x = q[0] - camX, z = q[1] - camZ, zc = hc * sp + z * cp, yc = -hc * cp + z * sp; return [cx + f * x / zc, cy - f * yc / zc]; };
      var zMin = (zn - hc * sp) / cp + camZ;
      var clip = function (poly) { var out = []; for (var i = 0; i < poly.length; i++) { var a = poly[i], b = poly[(i + 1) % poly.length], ia = a[1] >= zMin, ib = b[1] >= zMin; if (ia) out.push(a); if (ia !== ib) { var t = (zMin - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, zMin]); } } return out; };
      var path = function (poly, closed) { var c = clip(poly); if (c.length < 2) return ""; return "M" + c.map(function (q) { var p = P(q); return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" L") + (closed ? " Z" : ""); };
      var lineD = function (pts) { var o = [], cur = []; pts.forEach(function (q) { if (q[1] >= zMin) cur.push(q); else if (cur.length) { o.push(cur); cur = []; } }); if (cur.length) o.push(cur); return o.map(function (c) { return c.length > 1 ? "M" + c.map(function (q) { var p = P(q); return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" L") : ""; }).join(" "); };
      var capped = function (pts, w) { var a = offset(pts, -w / 2), b = offset(pts, w / 2), p0 = pts[0], p1 = pts[1], d = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, fx = (p1[0] - p0[0]) / d, fz = (p1[1] - p0[1]) / d, cap = []; for (var k = 1; k < 12; k++) { var t = Math.PI * k / 12, c = Math.cos(t), sn = Math.sin(t); cap.push([p0[0] + (fz * c - fx * sn) * -w / 2 * -1 * 1, p0[1] + (-fx * c - fz * sn) * w / 2]); } return path(a.concat(b.reverse()).concat(cap), true); };
      var ribbon = function (pts, w) { var a = offset(pts, -w / 2), b = offset(pts, w / 2); return path(a.concat(b.reverse()), true); };
      var id = "i" + Math.random().toString(36).slice(2, 7);
      var s = '<svg viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg" font-family="Barlow, Roboto, sans-serif"><defs>' +
        '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + T.bg1 + '"/><stop offset=".22" stop-color="' + T.bg1 + '" stop-opacity="0"/></linearGradient>' +
        '<filter id="' + id + 'g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="' + (W / 110).toFixed(1) + '"/></filter><filter id="' + id + 'c" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="' + (W / 600).toFixed(1) + '"/></filter>' +
        '<linearGradient id="' + id + 'al" x1="0" x2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dff3ff"/></linearGradient><linearGradient id="' + id + 'ar" x1="0" x2="1"><stop offset="0" stop-color="#a9dcfa"/><stop offset="1" stop-color="#6fbdf0"/></linearGradient>' +
        '<radialGradient id="' + id + 'ag"><stop offset="0" stop-color="#6fc4ff" stop-opacity=".55"/><stop offset="1" stop-color="#6fc4ff" stop-opacity="0"/></radialGradient></defs>' +
        '<rect width="' + W + '" height="' + H + '" fill="' + T.ground + '"/>';
      if (T.grid) for (var gz = 0; gz < 400; gz += 12) s += '<path d="' + lineD(dens([[-300, gz], [300, gz]], 20)) + '" stroke="' + T.grid + '" stroke-width="1" fill="none"/>';
      if (T.grid) for (var gx = -300; gx <= 300; gx += 12) s += '<path d="' + lineD(dens([[gx, zMin], [gx, 400]], 10)) + '" stroke="' + T.grid + '" stroke-width="1" fill="none"/>';
      // Asphalt with its edge, then the lane lines.
      m.roads.forEach(function (r) { if (r.ghost) return; var w = r.n * LW + (m.kind === "mw" && !r.plaza ? 1.2 : 0.4); s += '<path d="' + ribbon(r.pts, w + 0.5) + '" fill="' + T.edge + '"/>'; });
      m.roads.forEach(function (r) { if (r.ghost) return; var w = r.n * LW + (m.kind === "mw" && !r.plaza ? 1.2 : 0.4); s += '<path d="' + ribbon(r.pts, w) + '" fill="' + (T.road) + '"/>'; if (T.grid) s += '<path d="' + ribbon(r.pts, w) + '" fill="#07080a"/>'; });
      if (m.island) s += '<path d="' + path(arcPts(m.island.c, m.island.r, 0, Math.PI * 2, 60), true) + '" fill="' + T.island + '" stroke="' + T.edge + '" stroke-width="1.5"/>';
      m.roads.forEach(function (r) {
        if (r.ring || r.gap) return;
        for (var j = 1; j < r.n; j++) { var d = (j - r.n / 2) * LW; s += '<path d="' + lineD(offset(r.pts, d)) + '" stroke="' + T.dash + '" stroke-width="' + (W / 600).toFixed(1) + '" stroke-dasharray="' + (W / 90).toFixed(0) + " " + (W / 45).toFixed(0) + '" fill="none" opacity=".8"/>'; }
      });
      if (m.booths) for (var k = 0; k <= m.booths.n; k++) { var bx = (k - m.booths.n / 2) * LW; s += '<path d="' + ribbon(dens([[bx, m.booths.z - 2], [bx, m.booths.z + 2]], 1), 0.8) + '" fill="' + T.edge + '"/>'; }
      if (m.booths) s += '<path d="' + ribbon(dens([[-m.booths.w / 2 - 1, m.booths.z + 3], [m.booths.w / 2 + 1, m.booths.z + 3]], 2), 1.2) + '" fill="' + T.dim + '" opacity=".6"/>';
      // The route: halo, line, and its head — as on Igor's map.
      var R = m.route, rw = R.w * 0.86;
      // The car's place: the route is drawn from it on (nothing behind).
      // Just above the bar: the arrow is never hidden under it.
      var carZ = opt.carZ;
      if (carZ == null) { var yT = H - Math.max(46, Math.min(62, H * 0.15)) - 8 - H * 0.07, lo = zMin + 0.5, hi = 300; for (var it = 0; it < 40; it++) { var mid = (lo + hi) / 2; if (P([0, mid])[1] > yT) lo = mid; else hi = mid; } carZ = lo; }
      if (T.car) { var k0 = R.pts.findIndex(function (q) { return q[1] >= carZ; }); if (k0 > 0) { var a0 = R.pts[k0 - 1], b0 = R.pts[k0], t0 = (carZ - a0[1]) / ((b0[1] - a0[1]) || 1); var c0p = [a0[0] + (b0[0] - a0[0]) * t0, carZ], rest = R.pts.slice(k0).filter(function (q) { return Math.hypot(q[0] - c0p[0], q[1] - c0p[1]) > 1.5; }); R = { pts: [c0p].concat(rest), w: R.w }; } }
      if (T.routeEdge) {
        s += '<path d="' + capped(R.pts, rw * 2.6) + '" fill="' + T.glow + '" filter="url(#' + id + 'g)"/>';
        s += '<path d="' + capped(R.pts, rw * 0.95) + '" fill="' + T.routeEdge + '"/>';
        s += '<path d="' + capped(R.pts, rw * 0.74) + '" fill="' + T.route + '"/>';
        s += '<path d="' + capped(R.pts, rw * 0.3) + '" fill="' + T.core + '" opacity=".55" filter="url(#' + id + 'c)"/>';
      } else {
        s += '<path d="' + ribbon(R.pts, rw * 1.9) + '" fill="' + T.glow + '" filter="url(#' + id + 'g)"/>';
        s += '<path d="' + ribbon(R.pts, rw) + '" fill="' + T.route + '" opacity=".92"/>';
      }
      // Chevrons along it, near the junction only: which way, at a glance.
      var cum = [0]; for (var i = 1; i < R.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(R.pts[i][0] - R.pts[i - 1][0], R.pts[i][1] - R.pts[i - 1][1]));
      var at = function (d) { var i = 1; while (i < cum.length - 1 && cum[i] < d) i++; var t = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); var a = R.pts[i - 1], b = R.pts[i]; var dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return { p: [a[0] + dx * t, a[1] + dz * t], d: [dx / L, dz / L] }; };
      var startD = cum.findIndex ? cum[R.pts.findIndex(function (q) { return q[1] > J - 30; })] || 10 : 10;
      for (var dd = startD; !T.noChev && dd < Math.min(cum[cum.length - 1] - 10, startD + 90); dd += 11) {
        var A = at(dd), n2 = [A.d[1], -A.d[0]], tip = add(A.p, A.d, 2.2), l = add(add(A.p, A.d, -1.2), n2, rw * 0.32), r2 = add(add(A.p, A.d, -1.2), n2, -rw * 0.32), mid = add(A.p, A.d, 0.2);
        s += '<path d="' + path([l, tip, r2, mid], true) + '" fill="' + T.head + '" opacity=".9"/>';
      }
      // The car: TomTom's chevron, lying on the road (white facet lit, the
      // other pale blue), a soft light under it.
      if (T.car) {
        var c0 = R.pts[0], c1 = R.pts[Math.min(3, R.pts.length - 1)], dl = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) || 1, fw = [(c1[0] - c0[0]) / dl, (c1[1] - c0[1]) / dl], sd2 = [fw[1], -fw[0]], A0 = 2.1;
        var wp = function (f, l) { return P([c0[0] + fw[0] * f * A0 + sd2[0] * l * A0, c0[1] + fw[1] * f * A0 + sd2[1] * l * A0]); };
        var g0 = wp(0, 0), g1 = wp(0, 2.2), g2 = wp(2.2, 0), pt = function (q) { return q[0].toFixed(1) + " " + q[1].toFixed(1); };
        s += '<ellipse cx="' + g0[0].toFixed(1) + '" cy="' + g0[1].toFixed(1) + '" rx="' + Math.abs(g1[0] - g0[0]).toFixed(1) + '" ry="' + Math.abs(g2[1] - g0[1]).toFixed(1) + '" fill="url(#' + id + 'ag)"/>';
        var tip = wp(1.25, 0), lb = wp(-0.85, -0.9), rb = wp(-0.85, 0.9), nt = wp(-0.35, 0);
        s += '<path d="M' + pt(tip) + " L" + pt(nt) + " L" + pt(lb) + ' Z" fill="url(#' + id + 'al)"/><path d="M' + pt(tip) + " L" + pt(rb) + " L" + pt(nt) + ' Z" fill="url(#' + id + 'ar)"/>';
        s += '<path d="M' + pt(tip) + " L" + pt(rb) + " L" + pt(nt) + " L" + pt(lb) + ' Z" fill="none" stroke="#f2fbff" stroke-width="' + (W / 700).toFixed(1) + '" stroke-linejoin="round" opacity=".9"/>';
      }
      // Fade far away (no horizon line: Igor's dark ground just goes).
      s += '<rect width="' + W + '" height="' + H + '" fill="url(#' + id + 'f)"/>';
      // Signs: motorway models only, flat and small, as Igor's plates.
      var sg = opt.signs || [];
      if (sg.length) {
        var fs = Math.max(12, Math.min(17, H * 0.042)), sw = Math.min(W * 0.36, fs * 17), gap = 10, tot = sg.length * sw + (sg.length - 1) * gap, x0 = (W - tot) / 2, y0 = Math.min(H * 0.04, 22);
        sg.forEach(function (g, n) {
          var x = x0 + n * (sw + gap), hh = fs * 1.5 + fs * 1.25 * (g.text || []).length + 12, col = g.color || "#1d4b9b", on = g.on;
          s += '<rect x="' + x + '" y="' + y0 + '" width="' + sw + '" height="' + hh + '" rx="5" fill="' + col + '" stroke="' + (on ? T.route : "rgba(255,255,255,.85)") + '" stroke-width="' + (on ? 3 : 1.5) + '" opacity="' + (on ? 1 : 0.55) + '"/>';
          var rx = x + 10, ry = y0 + 8;
          if (g.num) { s += '<rect x="' + rx + '" y="' + ry + '" width="' + fs * 2.3 + '" height="' + fs * 1.15 + '" rx="2" fill="#fff"/><text x="' + (rx + fs * 1.15) + '" y="' + (ry + fs * 0.93) + '" text-anchor="middle" font-size="' + fs * 0.9 + '" font-weight="700" fill="#111" dx="' + fs * 0.3 + '">' + esc(g.num) + '</text><path d="M' + (rx + fs * 0.3) + " " + (ry + fs * 0.9) + " l" + fs * 0.5 + " " + -fs * 0.55 + " m" + -fs * 0.3 + " 0 h" + fs * 0.3 + " v" + fs * 0.3 + '" stroke="#111" stroke-width="2" fill="none"/>'; rx += fs * 2.5; }
          (g.refs || []).forEach(function (rf) { var c = /^E/.test(rf) ? "#0f6b3a" : /^D/.test(rf) ? "#f4c542" : "#c8102e", w = fs * (0.6 + 0.55 * rf.length); s += '<rect x="' + rx + '" y="' + ry + '" width="' + w + '" height="' + fs * 1.15 + '" rx="2" fill="' + c + '"/><text x="' + (rx + w / 2) + '" y="' + (ry + fs * 0.93) + '" text-anchor="middle" font-size="' + fs * 0.9 + '" font-weight="700" fill="' + (/^D/.test(rf) ? "#111" : "#fff") + '">' + esc(rf) + "</text>"; rx += w + 5; });
          (g.text || []).forEach(function (t, k) { s += '<text x="' + (x + 10) + '" y="' + (y0 + 8 + fs * 1.15 + fs * 1.2 * (k + 1)) + '" font-size="' + fs * 1.05 + '" fill="#fff" opacity="' + (on ? 1 : 0.8) + '">' + esc(t) + "</text>"; });
          var ax = x + sw - 18, ay = y0 + hh - 12, sd = g.arrow || 0;
          s += sd ? '<path d="M' + (ax - 5 * sd) + " " + ay + " l" + 10 * sd + " -12 m" + -6 * sd + " 0 h" + 6 * sd + ' v6" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>' : '<path d="M' + ax + " " + (ay - 13) + ' v12 m-5 -5 l5 5 l5 -5" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
        });
      }
      // The bar: lanes (when known), the distance, one line of words.
      if (opt.bar !== false) {
        var bh = Math.max(46, Math.min(62, H * 0.15)), by = H - bh - 8, bw = Math.min(W - 16, W * 0.74), bx0 = (W - bw) / 2, dark = opt.theme !== "jour";
        s += '<rect x="' + bx0 + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="6" fill="' + (dark ? "rgba(8,9,11,.9)" : "rgba(255,255,255,.92)") + '" stroke="' + (dark ? "#2c323a" : "#c9ced3") + '"/>';
        // Les voies d'Igor (croquis 78) : toutes, avec toutes leurs flèches, dans un peu moins de la moitié de la
        // barre, à sa hauteur ; la distance commence après.
        var lx = bx0 + 8, lanes = (opt.lanes || []).map(function (l) { return l && l.dirs ? l : { dirs: [l && l.d < 0 ? "l" : l && l.d > 0 ? "r" : "s"], go: l && l.go ? (l.d < 0 ? "l" : l.d > 0 ? "r" : "s") : "" }; }), tx = bx0 + 16;
        if (lanes.length) {
          var LB = laneBarre(lanes, bw * 0.46), lk = Math.min(1, (bh - 10) / LB.h), lsv = laneSvg(lanes, { place: bw * 0.46, couleur: T.route });
          if (lsv) { s += '<g transform="translate(' + lx.toFixed(1) + " " + (by + (bh - LB.h * lk) / 2).toFixed(1) + ") scale(" + lk.toFixed(3) + ')">' + lsv + "</g>"; tx = lx + LB.largeur * lk + 16; }
        }
        var dist = String(opt.dist || "").split(" ");
        s += '<text x="' + tx.toFixed(1) + '" y="' + (by + bh * 0.68) + '" font-size="' + bh * 0.55 + '" fill="' + T.text + '" font-family="Barlow, \'Igor Barlow\', sans-serif">' + esc(dist[0]) + '<tspan font-size="' + bh * 0.24 + '" fill="' + T.dim + '"> ' + esc(dist[1] || "") + "</tspan></text>";
        if (opt.say) s += '<text x="' + (bx0 + bw - 14) + '" y="' + (by + bh * 0.6) + '" text-anchor="end" font-size="' + bh * 0.22 + '" letter-spacing="2" fill="' + T.dim + '">' + esc(String(opt.say).toUpperCase()) + "</text>";
      }
      return s + "</svg>";
    }
    root.igorJunction2 = render; root.IGOR_JUNCTIONS = Object.keys(MODELS); root.IGOR_JTHEMES = Object.keys(THEMES);
  })(typeof window !== "undefined" ? window : globalThis);

  // The phone map's publish_junction, read: the junction ahead, its
  // distance carried on with the car's speed since it was written, or null
  // (too far, passed — in the junction, out of the roundabout —, or stale).
  function carJunction(hass, ent, v, t) {
    var st = ent && hass && hass.states[ent], raw = st ? String(st.state || "") : "", a = raw.split("|");
    if (a.length < 10 || !a[1]) return null;
    t = t || Date.now();
    var at = Number(a[0]) ? carSeen(st) : t; if (!isFinite(at) || t - at > 15000) return null;
    var gone = Math.max(0, (t - at) / 1000) * Math.max(0, v || 0) / 3.6, d = Number(a[2]) - gone, model = a[1];
    var reach = (v || 0) > 70 ? 1500 : 800, after = model === "rond_point" ? -100 : -70;
    if (d > reach || d < after) return null;
    // Les nombres lus dans l'état sont bornés (12 voies, 12 branches) : une valeur folle ne fige jamais le dessin.
    var borne = function (v, min, max, def) { v = Math.round(Number(v)); return isFinite(v) && v >= min ? Math.min(max, v) : def; };
    return { raw: raw, model: model, d: d, side: a[3], lanes: borne(a[4], 0, 12, 0), exitLanes: borne(a[5], 1, 12, 1), branches: borne(a[6], 0, 12, 0), exit: borne(a[7], 0, 12, 0),
      angle: a[8] === "" || !isFinite(Number(a[8])) ? null : Math.max(-360, Math.min(360, Number(a[8]))), arms: a[9] ? a[9].split(",").slice(0, 12).map(Number).filter(isFinite) : null, laneCode: a[10] || "", exitNo: a[11] || "", refs: a[12] || "", to: a[13] || "",
      road: a[14] || "", town: a[15] || "", nextIcon: a[16] || "", nextText: a[17] || "", nextM: a[18] === "" || a[18] == null ? null : Number(a[18]) };
  }
  // Its drawing options: the model's settings, the signs (the exit's, and
  // the road going on with its number and the next town), the lanes bar.
  function carJunctionOpts(J, W, H, theme) {
    var p = { lanes: J.lanes || undefined, exitLanes: J.exitLanes, side: J.side === "l" ? "left" : J.side === "r" ? "right" : J.side, angle: J.angle, arms: J.arms, exit: J.exit, branches: J.branches || undefined };
    if (/^sortie/.test(J.model)) p.side = undefined;
    var lanes = laneDecode(J.laneCode);
    if (J.model === "preselection") { p.go = lanes.findIndex((l) => l.go); p.lanes = undefined; }
    var signs = [], left = J.side === "l" || J.side === "left";
    var towns = String(J.to || "").split(/,\s*|\s*\/\s*/).filter(Boolean).slice(0, 2).join(" · ");
    if (/^(sortie|echangeur|bifurcation)/.test(J.model)) {
      var ex = { num: J.model === "bifurcation" ? "" : J.exitNo, refs: J.refs ? J.refs.split(" ").slice(0, 2) : [], text: [towns || "sortie"], arrow: left ? -1 : 1, on: 1 };
      var main = { refs: J.road ? J.road.split(" ").slice(0, 2) : [], text: [J.town || "toutes directions"], arrow: J.model === "bifurcation" ? (left ? 1 : -1) : 0 };
      signs = left ? [ex, main] : [main, ex];
    }
    var say = /^(sortie|echangeur)/.test(J.model) && J.exitNo ? "sortie " + J.exitNo + (towns ? " · " + towns.split(" · ")[0] : "") : J.model === "rond_point" && J.exit ? J.exit + (J.exit === 1 ? "re" : "e") + " sortie" : J.model === "bifurcation" ? (left ? "restez à gauche" : "restez à droite") : "";
    return { W: W, H: H, theme: theme, p: p, signs: signs, lanes: lanes, dist: gpsMetres(Math.max(0, J.d)), say: say };
  }

