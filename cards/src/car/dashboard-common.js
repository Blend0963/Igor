  // ===== the car's dashboard (Route, Moteur, Diagnostic, Carnet) =====
  // Light cards for a weak head unit: plain DOM and small SVG strings, drawn
  // again only when what they show changed, no library.
  var CAR_OK = "#5cc28f", CAR_WARN = "#e5a04c", CAR_BAD = "#e0675f", CAR_BLUE = "#6cc4f5";
  var CAR_HEAD = [
    ":host { display: block; height: 100%; }",
    "ha-card { padding: 10px 12px; }",
    ".h { color: var(--dim); font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; display: flex; align-items: center; gap: 7px; flex: none; margin-bottom: 6px; }",
    ".h::before { content: ''; width: 6px; height: 6px; background: var(--igor-signal, #e5323b); flex: none; }",
    ".ok { color: " + CAR_OK + "; } .warn { color: " + CAR_WARN + "; } .bad { color: " + CAR_BAD + "; }",
    "button.b { background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--dim); font-family: inherit; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; --mdc-icon-size: 24px; min-height: 44px; padding: 6px; }",
    "button.b ha-icon { color: var(--fg); } button.b:active { transform: scale(0.98); }",
    "button.b small { text-transform: none; letter-spacing: 0.04em; color: var(--faint); font-size: 10px; }"
  ].join("\n");
  function carEsc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function carArc(cx, cy, r, a0, a1) {
    var x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    return "M" + x0.toFixed(1) + " " + y0.toFixed(1) + "A" + r + " " + r + " 0 " + (a1 - a0 > Math.PI ? 1 : 0) + " 1 " + x1.toFixed(1) + " " + y1.toFixed(1);
  }
  // An arc gauge as an SVG string: zones faint, the value bright, an optional needle.
  // o: { min, max, v, zones: [[from, color]], w, sweep, needle, ticks }
  function carGauge(o) {
    var S = 200, c = S / 2, w = o.w || 12, r = c - w, sw = o.sweep || 270;
    var a0 = (90 + (360 - sw) / 2) * Math.PI / 180, a1 = a0 + sw * Math.PI / 180;
    var f = function (x) { return a0 + (Math.max(o.min, Math.min(o.max, x)) - o.min) / (o.max - o.min) * (a1 - a0); };
    var z = o.zones && o.zones.length ? o.zones : [[o.min, CAR_OK]], out = "", col = z[0][1];
    z.forEach(function (q, i) {
      var e = i + 1 < z.length ? z[i + 1][0] : o.max;
      out += '<path d="' + carArc(c, c, r, f(q[0]), f(e)) + '" stroke="' + q[1] + '" stroke-opacity=".22" stroke-width="' + w + '" fill="none"/>';
      if (o.v != null && o.v >= q[0]) col = q[1];
    });
    if (o.v != null) out += '<path d="' + carArc(c, c, r, a0, Math.max(a0 + 0.001, f(o.v))) + '" stroke="' + col + '" stroke-width="' + w + '" fill="none"/>';
    (o.ticks || []).forEach(function (t) {
      var a = f(t), r0 = r - w / 2 - 3, r1 = r - w / 2 - 11;
      out += '<line x1="' + (c + r0 * Math.cos(a)).toFixed(1) + '" y1="' + (c + r0 * Math.sin(a)).toFixed(1) + '" x2="' + (c + r1 * Math.cos(a)).toFixed(1) + '" y2="' + (c + r1 * Math.sin(a)).toFixed(1) + '" stroke="#4b5159" stroke-width="2"/>';
    });
    if (o.needle && o.v != null) {
      var an = f(o.v);
      out += '<line x1="' + c + '" y1="' + c + '" x2="' + (c + (r - 4) * Math.cos(an)).toFixed(1) + '" y2="' + (c + (r - 4) * Math.sin(an)).toFixed(1) + '" stroke="var(--fg)" stroke-width="3"/><circle cx="' + c + '" cy="' + c + '" r="6" fill="var(--fg)"/>';
    }
    return { svg: '<svg viewBox="0 0 ' + S + ' ' + S + '" preserveAspectRatio="xMidYMid meet">' + out + "</svg>", color: col };
  }
  function carZones(cfg, min) {
    if (Array.isArray(cfg.zones)) return cfg.zones.map(function (z) { return [Number(z.from != null ? z.from : z[0]), z.color || z[1]]; });
    var z = [[min, cfg.color || CAR_OK]];
    if (cfg.warn != null) z.push([Number(cfg.warn), CAR_WARN]);
    if (cfg.bad != null) z.push([Number(cfg.bad), CAR_BAD]);
    return z;
  }

