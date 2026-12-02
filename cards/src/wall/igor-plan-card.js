  // ----- igor-plan-card: the home as volumes -----
  // The plan of the home seen from three quarters: one low, translucent volume
  // per room, numbered. A room fills with light while its light is on; a touch
  // toggles that light, a long press opens its settings. Drawn once and still
  // (a few dozen shapes): only a room's colour changes afterwards.
  //   type: custom:igor-plan-card
  //   rooms:                         # points are the room's outline on the flat plan (any unit)
  //     - { name: Séjour, light: light.sejour, points: [[47,47],[803,47],[803,673],[47,673]] }
  //     - { name: Placard, height: 150, points: [...] }      # nothing connected: shown, not touched
  //   cover: { entity: cover.volet, from: [203,0], to: [683,0] }   # the shutter, on its window
  //   height: 70                     # the rooms' height, in the plan's unit
  class IgorPlanCard extends IgorCard {
    setConfig(config) {
      var rooms = (config && config.rooms) || [];
      if (!rooms.length) throw new Error("Le plan demande au moins une pièce (rooms).");
      rooms.forEach(function (r, i) {
        var ok = Array.isArray(r.points) && r.points.length >= 3 && r.points.every(function (p) { return Array.isArray(p) && p.length === 2 && isFinite(p[0]) && isFinite(p[1]); });
        if (!ok) throw new Error("La pièce « " + (r.name || i + 1) + " » demande au moins trois points [x, y].");
      });
      this.config = config;
    }
    getCardSize() { return 8; }
    build() {
      this.style([
        ":host { display: block; height: 100%; }",
        "ha-card { background: none; border: 0; box-sizing: border-box; height: var(--igor-plan-height, 100%); min-height: 240px; padding: 1vh 1vw; display: grid; grid-template-rows: minmax(0, 1fr); }",
        "svg { width: 100%; height: 100%; min-height: 0; display: block; overflow: visible; touch-action: manipulation; -webkit-user-select: none; user-select: none; }",
        ".base { fill: var(--fg); fill-opacity: 0.04; stroke: var(--line); }",
        ".room polygon { fill: var(--dim); stroke: var(--dim); stroke-width: 1.5; stroke-linejoin: round; vector-effect: non-scaling-stroke; transition: fill 0.8s ease, fill-opacity 0.8s ease, stroke 0.8s ease; }",
        ".room .top { fill-opacity: 0.14; } .room .side { fill-opacity: 0.26; } .room .side.dark { fill-opacity: 0.2; }",
        ".room.can .top { cursor: pointer; }",
        ".room.on polygon { fill: var(--wait); stroke: var(--wait); } .room.on .top { fill-opacity: 0.5; } .room.on .side { fill-opacity: 0.44; } .room.on .side.dark { fill-opacity: 0.34; }",
        ".room.none polygon { fill-opacity: 0.07; stroke-opacity: 0.5; }",
        ".room text { pointer-events: none; text-anchor: middle; font-family: inherit; }",
        ".num { fill: var(--fg); font-weight: 300; } .name { fill: var(--dim); letter-spacing: 0.06em; } .room.none .num, .room.none .name { fill-opacity: 0.45; }",
        ".cover { fill: var(--igor-cool, #8fb4c9); fill-opacity: 0.5; stroke: var(--igor-cool, #8fb4c9); stroke-width: 1.5; vector-effect: non-scaling-stroke; transition: all 1.2s ease; }",
        "@media (prefers-reduced-motion: reduce) { .room polygon, .cover { transition: none; } }"
      ].join("\n"));
      var c = this.config, card = el("ha-card", "", this.shadowRoot), NS = "http://www.w3.org/2000/svg";
      var svg = document.createElementNS(NS, "svg");
      card.appendChild(svg);
      // Three quarters: x goes down to the right, y down to the left, z up.
      var cos = Math.cos(Math.PI / 6), sin = Math.sin(Math.PI / 6);
      var P = function (x, y, z) { return [(x - y) * cos, (x + y) * sin - (z || 0)]; };
      var shape = function (parent, cls, pts) {
        var p = document.createElementNS(NS, "polygon");
        p.setAttribute("class", cls);
        p.setAttribute("points", pts.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" "));
        parent.appendChild(p);
        return p;
      };
      var all = [], H = Number(c.height) || 70;
      c.rooms.forEach(function (r) { r.points.forEach(function (p) { all.push(p); }); });
      var xs = all.map(function (p) { return p[0]; }), ys = all.map(function (p) { return p[1]; });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      var unit = Math.max(x1 - x0, y1 - y0) / 30;
      shape(svg, "base", [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]);
      // The shutter stands on its window, behind the rooms: drawn first.
      this.coverAt = null;
      if (c.cover && c.cover.from && c.cover.to) {
        this.cover = shape(svg, "cover", []);
        this.coverAt = (h) => {
          var a = c.cover.from, b = c.cover.to, top = H * 1.3;
          this.cover.setAttribute("points", [P(a[0], a[1], top), P(b[0], b[1], top), P(b[0], b[1], top - h), P(a[0], a[1], top - h)].map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" "));
        };
      }
      // The rooms, the farthest first, so the nearer ones are drawn over them.
      var order = c.rooms.map(function (r, i) { return { r: r, i: i, d: Math.min.apply(null, r.points.map(function (p) { return p[0] + p[1]; })) }; })
        .sort(function (a, b) { return a.d - b.d; });
      this.rooms = [];
      order.forEach((o) => {
        var r = o.r, h = Number(r.height) || H, n = r.points.length, g = document.createElementNS(NS, "g");
        g.setAttribute("class", "room" + (r.light ? " can" : " none"));
        svg.appendChild(g);
        // Winding, to know which walls face the viewer whatever the order of the points.
        var area = 0;
        for (var i = 0; i < n; i++) { var a = r.points[i], b = r.points[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
        for (var k = 0; k < n; k++) {
          var p = r.points[k], q = r.points[(k + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1];
          // The outward normal of this wall; it faces the viewer when it points down the screen.
          var nx = area > 0 ? dy : -dy, ny = area > 0 ? -dx : dx;
          if (nx + ny > 0) shape(g, "side" + (Math.abs(nx) > Math.abs(ny) ? " dark" : ""), [P(p[0], p[1], 0), P(q[0], q[1], 0), P(q[0], q[1], h), P(p[0], p[1], h)]);
        }
        var top = shape(g, "top", r.points.map(function (p) { return P(p[0], p[1], h); }));
        var cx = r.label ? r.label[0] : r.points.reduce(function (s, p) { return s + p[0]; }, 0) / n;
        var cy = r.label ? r.label[1] : r.points.reduce(function (s, p) { return s + p[1]; }, 0) / n, at = P(cx, cy, h);
        var num = document.createElementNS(NS, "text");
        num.setAttribute("class", "num"); num.setAttribute("x", at[0]); num.setAttribute("y", at[1] + unit * 0.5); num.setAttribute("font-size", unit * 1.7);
        num.textContent = String(o.i + 1);
        g.appendChild(num);
        if (r.name) {
          var name = document.createElementNS(NS, "text");
          name.setAttribute("class", "name"); name.setAttribute("x", at[0]); name.setAttribute("y", at[1] + unit * 1.7); name.setAttribute("font-size", unit * 0.85);
          name.textContent = String(r.name).toUpperCase();
          g.appendChild(name);
        }
        if (r.light) this.press(top, r.light);
        this.rooms[o.i] = { g: g, light: r.light };
      });
      this.rooms.forEach(function (room, i) { room.g.setAttribute("data-room", i + 1); });
      var box = svg.getBBox ? svg.getBBox() : null;
      if (box && box.width) { var m = unit; svg.setAttribute("viewBox", [box.x - m, box.y - m * 2, box.width + 2 * m, box.height + 3 * m].join(" ")); }
    }
    // A touch toggles; a long press opens the settings instead.
    press(node, entity) {
      var timer = null, long = false;
      node.addEventListener("pointerdown", () => { long = false; clearTimeout(timer); timer = setTimeout(() => { long = true; moreInfo(this, entity); }, 550); });
      node.addEventListener("pointerup", () => {
        clearTimeout(timer);
        if (long || !this._hass || !this._hass.callService) return;
        this._hass.callService("light", "toggle", { entity_id: entity });
      });
      node.addEventListener("pointerleave", function () { clearTimeout(timer); });
      node.addEventListener("pointercancel", function () { clearTimeout(timer); });
      node.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }
    update(hass) {
      this.rooms.forEach(function (room) {
        if (!room.light) return;
        var s = hass.states[room.light];
        room.g.classList.toggle("on", !!s && s.state === "on");
      });
      if (this.coverAt) {
        var c = this.config, s = hass.states[c.cover.entity], H = Number(c.height) || 70, shut = 0;
        if (s) {
          var pos = s.attributes && s.attributes.current_position;
          shut = pos != null && isFinite(pos) ? 1 - Number(pos) / 100 : (s.state === "closed" ? 1 : 0);
        }
        // Open: a thin band at the top of the window; closed: down to the floor.
        this.coverAt(H * 1.3 * (0.08 + 0.92 * Math.max(0, Math.min(1, shut))));
      }
    }
  }
