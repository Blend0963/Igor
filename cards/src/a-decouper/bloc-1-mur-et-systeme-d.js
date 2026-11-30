  // ----- igor-dns-card: AdGuard Home's DNS queries, live -----
  //   type: custom:igor-dns-card
  //   title: dns · en direct
  //   interval: 2          # seconds between two reads (2 to 30)
  //   rows: 60             # lines kept on screen
  //   names: { 192.168.1.20: nas }   # names for addresses AdGuard does not know
  //   hide: [local, in-addr.arpa]      # domains not shown (and their subdomains)
  //   more: /igor-wall/dns             # a « tout le journal » button to that page
  //   blocked: true                    # start on the blocked queries only
  // Read by Home Assistant (nives.dns_log, through the AdGuard integration),
  // for administrators only: it is the house's browsing history. Nothing is
  // kept; reading stops while the page is hidden or paused.
  class IgorDnsCard extends IgorCard {
    setConfig(config) {
      this.config = config || {};
      this.names = this.config.names && typeof this.config.names === "object" ? this.config.names : {};
      this.hide = (Array.isArray(this.config.hide) ? this.config.hide : []).map((d) => String(d).toLowerCase().replace(/^\.+/, ""));
    }
    getCardSize() { return 8; }
    build() {
      this.style([
        ".ctl { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 2px 0 6px; flex: none; }",
        "button.b { background: none; border: 1px solid var(--line); color: var(--fg); font: inherit; border-radius: var(--igor-radius, 3px); padding: 3px 8px; cursor: pointer; }",
        "button.b.on { border-color: var(--acc); color: var(--acc); }",
        "input.q { flex: 1; min-width: 90px; background: var(--bg); border: 1px solid var(--line); color: var(--fg); font: inherit; padding: 3px 7px; border-radius: var(--igor-radius, 3px); }",
        ".who { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 6px; flex: none; }",
        ".who button { background: none; border: 1px solid var(--line); color: var(--dim); font: inherit; font-size: 11px; border-radius: var(--igor-radius, 3px); padding: 1px 8px; cursor: pointer; }",
        ".who button.on { color: var(--acc); border-color: var(--acc); }",
        ".list { flex: 1; min-height: 0; overflow-y: auto; }",
        ".r { display: grid; grid-template-columns: 8ch minmax(6ch, 13ch) minmax(0, 1fr) auto; gap: 8px; padding: 3px 0; border-bottom: 1px dashed var(--line); align-items: baseline; }",
        ".r .h, .r .ms { color: var(--faint); font-variant-numeric: tabular-nums; }",
        ".r .c { color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".r .d { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".r.blocked .d { color: var(--bad); text-decoration: line-through; }",
        ".r.rewritten .d { color: var(--acc); }",
        ".r .w { grid-column: 2 / -1; color: var(--dim); font-size: 10.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".empty { color: var(--dim); padding: 8px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t sub", top, (this.config.title || "dns · en direct").toUpperCase()).style.letterSpacing = "0.12em";
      this.sum = el("span", "sub num", top);
      var ctl = el("div", "ctl", card);
      var btn = (text, fn) => { var x = el("button", "b", ctl, text); x.type = "button"; x.addEventListener("click", fn); return x; };
      this.blockedOnly = !!this.config.blocked; this.paused = false; this.client = "";
      this.bBlocked = btn("bloquées", () => { this.blockedOnly = !this.blockedOnly; this.bBlocked.classList.toggle("on", this.blockedOnly); this.lines = []; this.load(); });
      this.bBlocked.classList.toggle("on", this.blockedOnly);
      this.bPause = btn("pause", () => { this.paused = !this.paused; this.bPause.classList.toggle("on", this.paused); this.bPause.textContent = this.paused ? "reprendre" : "pause"; if (!this.paused) this.load(); });
      this.q = el("input", "q", ctl); this.q.placeholder = "domaine ou appareil…";
      // `more: /a-page`: a button to the full log (a page of its own).
      if (this.config.more) btn("tout le journal ›", () => navigate(String(this.config.more)));
      this.q.addEventListener("input", () => this.draw());
      this.who = el("div", "who", card);
      this.list = el("div", "list", card);
      this.lines = [];
      var every = Math.max(2, Math.min(30, Number(this.config.interval) || 2));
      this.timer = setInterval(() => this.load(), every * 1000);
      this.load();
    }
    load() {
      var hass = this._hass;
      if (!hass || this.loading || this.paused || document.hidden) return;
      this.loading = true;
      hass.callWS({ type: "call_service", domain: "nives", service: "dns_log", service_data: { limit: 200, blocked_only: this.blockedOnly }, return_response: true })
        .then((r) => {
          var resp = (r && r.response) || {};
          this.error = resp.error || "";
          this.merge(resp.entries || []);
        })
        .catch((err) => {
          var code = err && (err.code || "");
          this.error = code === "unauthorized" ? "réservé aux administrateurs" : "service indisponible (Igor 0.27 ou plus)";
        })
        .then(() => { this.loading = false; this.draw(); });
    }
    merge(entries) {
      var seen = {};
      this.lines.forEach((l) => { seen[l.key] = true; });
      var fresh = [];
      entries.forEach((e) => {
        e.key = e.time + "|" + e.client + "|" + e.domain + "|" + e.type;
        if (!seen[e.key]) { seen[e.key] = true; fresh.push(e); }
      });
      var keep = Math.max(5, Math.min(300, Number(this.config.rows) || 60)) * 3;
      this.lines = fresh.concat(this.lines).sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0)).slice(0, keep);
    }
    label(e) { return this.names[e.client] || e.name || e.client; }
    isHidden(domain) {
      var d = domain.toLowerCase();
      return this.hide.some((h) => d === h || d.endsWith("." + h));
    }
    draw() {
      var q = (this.q.value || "").trim().toLowerCase();
      var all = this.lines.filter((e) => !this.isHidden(e.domain));
      // The last minute: how many queries, how many blocked.
      var now = Date.now(), minute = all.filter((e) => now - Date.parse(e.time) < 60000);
      var blocked = minute.filter((e) => e.status === "blocked").length;
      this.sum.textContent = minute.length ? minute.length + " req/min · " + Math.round((100 * blocked) / minute.length) + " % bloquées" : "";
      // The chattiest devices, a tap filters on one.
      var count = {};
      all.forEach((e) => { var k = this.label(e); count[k] = (count[k] || 0) + 1; });
      var top = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 8);
      if (this.client && top.indexOf(this.client) < 0) top.push(this.client);
      this.who.innerHTML = "";
      top.forEach((k) => {
        var x = el("button", k === this.client ? "on" : "", this.who, k + " " + count[k]);
        x.type = "button";
        x.addEventListener("click", () => { this.client = this.client === k ? "" : k; this.draw(); });
      });
      var rows = all.filter((e) => (!this.client || this.label(e) === this.client) &&
        (!q || e.domain.toLowerCase().indexOf(q) >= 0 || this.label(e).toLowerCase().indexOf(q) >= 0));
      rows = rows.slice(0, Math.max(5, Math.min(300, Number(this.config.rows) || 60)));
      this.list.innerHTML = "";
      if (!rows.length) {
        el("div", "empty", this.list, this.error ? "AdGuard : " + this.error : this.paused ? "En pause." : "Aucune requête.");
        return;
      }
      rows.forEach((e) => {
        var r = el("div", "r " + e.status, this.list);
        var d = new Date(e.time);
        el("span", "h", r, isNaN(d) ? "" : hhmm(d) + ":" + pad(d.getSeconds()));
        el("span", "c", r, this.label(e)).title = e.client;
        var dom = el("span", "d", r, e.domain);
        dom.title = e.type + (e.answer && e.answer.length ? " → " + e.answer.join(", ") : "") + (e.upstream ? " · " + e.upstream : "");
        el("span", "ms", r, e.cached ? "cache" : e.ms != null ? fr(e.ms, e.ms < 10 ? 1 : 0) + " ms" : "");
        if (e.status === "blocked" || e.status === "rewritten" || e.status === "allowed") {
          el("span", "w", r, (e.why || e.status) + (e.rule ? " · " + e.rule : ""));
        }
      });
    }
    disconnectedCallback() { if (this.timer) { clearInterval(this.timer); this.timer = null; this._built = false; this.shadowRoot.innerHTML = ""; } }
  }

  // ----- igor-map-card: where the house's connections go -----
  //   type: custom:igor-map-card
  //   title: le monde · 15 min
  //   minutes: 15          # how far back (1 to 120)
  //   interval: 30         # seconds between two reads
  //   names: { 192.168.1.20: nas }
  //   animate: true        # the arcs' flowing dashes (false on an old tablet)
  // Each DNS answer of the window placed by country (nives.dns_map, DB-IP's
  // free databases, administrators only): an arc from home per country, its
  // width by the number of answers; a tap on a country or its line shows its
  // devices, domains and operators. Big networks answer from nearby servers:
  // much stays in France even for a foreign service.
  var FRONTEND_BASE = "/nives_static";
  var WORLD = null;
  function world() {
    if (!WORLD) {
      WORLD = fetch(FRONTEND_BASE + "/igor-world.json")
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    return WORLD;
  }
  var SVGNS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs, parent) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  var REGION = null;
  function countryName(cc) {
    try { REGION = REGION || new Intl.DisplayNames(["fr"], { type: "region" }); return REGION.of(cc) || cc; } catch (e) { return cc; }
  }
  class IgorMapCard extends IgorCard {
    setConfig(config) {
      this.config = config || {};
      this.names = this.config.names && typeof this.config.names === "object" ? this.config.names : {};
    }
    getCardSize() { return 8; }
    build() {
      this.style([
        ".wrap { position: relative; flex: none; }",
        ".wrap.bigw { flex: 1; min-height: 160px; }",
        ".wrap.bigw svg.map { position: absolute; inset: 0; height: 100%; }",
        ".grid.over { position: absolute; left: 6px; right: 6px; bottom: 6px; margin: 0; display: flex; justify-content: space-between; align-items: flex-end; gap: 10px; pointer-events: none; }",
        ".grid.over > div { pointer-events: auto; width: 270px; max-height: 60%; overflow-y: auto; background: rgba(7, 8, 10, 0.86); border: 1px solid var(--line); padding: 6px 9px; }",
        ".grid.over > div:empty { display: none; }",
        "svg.map { width: 100%; display: block; }",
        ".land { fill: var(--track); stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }",
        "svg.map { touch-action: none; cursor: grab; }",
        ".zoom { position: absolute; top: 6px; right: 6px; display: flex; gap: 4px; z-index: 1; }",
        ".zoom button { background: rgba(7, 8, 10, 0.86); border: 1px solid var(--line); color: var(--fg); font: inherit; font-size: 11px; border-radius: var(--igor-radius, 3px); padding: 2px 8px; cursor: pointer; }",
        ".zoom button.on { border-color: var(--acc); color: var(--acc); }",
        ".arc { fill: none; stroke: var(--acc); stroke-linecap: round; opacity: 0.75; vector-effect: non-scaling-stroke; }",
        ".arc.flow { stroke-dasharray: 4 7; vector-effect: non-scaling-stroke; animation: igor-flow 1.6s linear infinite; }",
        "@keyframes igor-flow { to { stroke-dashoffset: -11; } }",
        ".dot { fill: var(--acc); cursor: pointer; }",
        ".dot.sel { fill: var(--wait); }",
        ".arc.sel { stroke: var(--wait); opacity: 1; }",
        ".dot.sel { stroke: none; }",
        ".home { fill: var(--fg); }",
        ".home-ring { fill: none; stroke: var(--fg); stroke-width: 0.3; opacity: 0.5; }",
        ".grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; flex: 1; min-height: 0; margin-top: 6px; }",
        ".list { overflow-y: auto; min-height: 0; }",
        ".c { display: grid; grid-template-columns: minmax(0, 1fr) 5ch; gap: 6px; padding: 3px 0; border-bottom: 1px dashed var(--line); cursor: pointer; }",
        ".c.sel { color: var(--wait); }",
        ".c .n { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".c .k { text-align: right; color: var(--dim); font-variant-numeric: tabular-nums; }",
        ".c .bar { grid-column: 1 / -1; height: 2px; }",
        ".det { overflow-y: auto; min-height: 0; color: var(--fg); }",
        ".det .h { color: var(--dim); font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; margin-top: 6px; }",
        ".det .v { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".foot { color: var(--faint); font-size: 10px; margin-top: 4px; flex: none; display: flex; justify-content: space-between; gap: 8px; }",
        ".empty { color: var(--dim); padding: 8px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      this.minutes = Math.max(1, Math.min(120, Number(this.config.minutes) || 15));
      el("span", "t sub", top, (this.config.title || ("le monde · " + this.minutes + " min")).toUpperCase()).style.letterSpacing = "0.12em";
      this.sum = el("span", "sub num", top);
      this.big = !!this.config.big;
      var wrap = el("div", "wrap" + (this.big ? " bigw" : ""), card);
      this.svg = svgEl("svg", { class: "map", viewBox: "0 0 360 150", preserveAspectRatio: "xMidYMid meet" }, wrap);
      // Zoom: the wheel, a drag to move, « − + », Europe and the world.
      this.vb = { x: 0, y: 0, w: 360, h: 150 };
      var zc = el("div", "zoom", wrap);
      var zb = (t, fn) => { var b = el("button", "", zc, t); b.type = "button"; b.addEventListener("click", (ev) => { ev.stopPropagation(); fn(); }); return b; };
      zb("−", () => this.zoomBy(1.5));
      zb("+", () => this.zoomBy(1 / 1.5));
      zb("Europe", () => this.setVB({ x: 166, y: 16, w: 58, h: 42 }));
      zb("monde", () => this.setVB({ x: 0, y: 0, w: 360, h: 150 }));
      this.svg.addEventListener("wheel", (ev) => {
        ev.preventDefault();
        var p = this.toMap(ev.clientX, ev.clientY);
        this.zoomBy(Math.exp(ev.deltaY * 0.0015), p);
      }, { passive: false });
      this.svg.addEventListener("pointerdown", (ev) => {
        this.pan = { x: ev.clientX, y: ev.clientY, vb: Object.assign({}, this.vb), moved: false };
      });
      this.svg.addEventListener("pointermove", (ev) => {
        var g = this.pan;
        if (!g) return;
        var dx = ev.clientX - g.x, dy = ev.clientY - g.y;
        if (!g.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
        if (!g.moved) { g.moved = true; try { this.svg.setPointerCapture(ev.pointerId); } catch (e) { /* fine */ } }
        var r = this.svg.getBoundingClientRect();
        var scale = Math.max(g.vb.w / r.width, g.vb.h / r.height);
        this.setVB({ x: g.vb.x - dx * scale, y: g.vb.y - dy * scale, w: g.vb.w, h: g.vb.h }, true);
      });
      var endPan = (ev) => {
        var g = this.pan; this.pan = null;
        // A drag must not count as a tap on a country.
        if (g && g.moved) { this.justPanned = true; setTimeout(() => { this.justPanned = false; }, 50); }
      };
      this.svg.addEventListener("pointerup", endPan);
      this.svg.addEventListener("pointercancel", endPan);
      this.landG = svgEl("g", {}, this.svg);
      this.arcG = svgEl("g", {}, this.svg);
      this.dotG = svgEl("g", {}, this.svg);
      // Big (the middle of a page): the list and the detail float on the map.
      var grid = el("div", "grid" + (this.big ? " over" : ""), this.big ? wrap : card);
      this.list = el("div", "list", grid);
      this.det = el("div", "det", grid);
      var foot = el("div", "foot", card);
      this.note = el("span", "", foot);
      el("span", "", foot, "IP Geolocation by DB-IP · Natural Earth");
      this.sel = "";
      world().then((w) => { this.w = w; if (w) svgEl("path", { class: "land", d: w.land }, this.landG); this.draw(); });
      var every = Math.max(10, Math.min(600, Number(this.config.interval) || 30));
      this.timer = setInterval(() => this.load(), every * 1000);
      this.load();
    }
    toMap(cx, cy) {
      var r = this.svg.getBoundingClientRect(), v = this.vb;
      var scale = Math.max(v.w / r.width, v.h / r.height);
      var ox = (r.width * scale - v.w) / 2, oy = (r.height * scale - v.h) / 2;
      return { x: v.x - ox + (cx - r.left) * scale, y: v.y - oy + (cy - r.top) * scale };
    }
    zoomBy(f, at) {
      var v = this.vb, c = at || { x: v.x + v.w / 2, y: v.y + v.h / 2 };
      var w = Math.max(12, Math.min(360, v.w * f)), k = w / v.w;
      this.setVB({ x: c.x - (c.x - v.x) * k, y: c.y - (c.y - v.y) * k, w: w, h: v.h * k });
    }
    setVB(v, quick) {
      v.w = Math.min(360, v.w); v.h = Math.min(150, v.h);
      v.x = Math.max(-v.w * 0.3, Math.min(360 - v.w * 0.7, v.x));
      v.y = Math.max(-v.h * 0.3, Math.min(150 - v.h * 0.7, v.y));
      this.vb = v;
      this.svg.setAttribute("viewBox", [v.x, v.y, v.w, v.h].map((n) => n.toFixed(2)).join(" "));
      if (!quick || !this.rafZoom) this.rafZoom = requestAnimationFrame(() => { this.rafZoom = 0; this.draw(); });
    }
    load() {
      var hass = this._hass;
      if (!hass || this.loading || document.hidden) return;
      this.loading = true;
      hass.callWS({ type: "call_service", domain: "nives", service: "dns_map", service_data: { minutes: this.minutes }, return_response: true })
        .then((r) => { this.data = (r && r.response) || {}; })
        .catch((err) => { this.data = { status: "error", error: err && err.code === "unauthorized" ? "réservé aux administrateurs" : "service indisponible (Igor 0.28 ou plus)" }; })
        .then(() => { this.loading = false; this.draw(); });
    }
    home() {
      // Home: Home Assistant's location, else its country, else Paris.
      var cfg = (this._hass && this._hass.config) || {};
      if (typeof cfg.latitude === "number" && typeof cfg.longitude === "number" && (cfg.latitude || cfg.longitude)) {
        return [cfg.longitude + 180, 90 - Math.max(-60, cfg.latitude)];
      }
      var c = this.w && this.w.c && this.w.c[(this.data && this.data.home) || ""];
      return c || [182.35, 41.15];
    }
    who(name) { return this.names[name] || name; }
    draw() {
      var d = this.data || {};
      var rows = (d.countries || []).filter((c) => this.w && this.w.c && this.w.c[c.cc]);
      this.arcG.innerHTML = ""; this.dotG.innerHTML = "";
      var h = this.home();
      var max = rows.reduce((m, c) => Math.max(m, c.count), 1);
      var flow = this.config.animate !== false;
      rows.slice().reverse().forEach((c) => {
        var p = this.w.c[c.cc];
        var dx = p[0] - h[0], dy = p[1] - h[1], dist = Math.sqrt(dx * dx + dy * dy);
        var zs = this.vb ? this.vb.w / 360 : 1;
        // Arcs in screen pixels (non-scaling strokes): as wide at any zoom.
        var wgt = 1 + 3.2 * Math.sqrt(c.count / max);
        var sel = c.cc === this.sel ? " sel" : "";
        if (dist > 1.5) {
          // A curve bowed upwards, more for the far ones.
          var mx = (h[0] + p[0]) / 2, my = (h[1] + p[1]) / 2 - Math.min(30, dist * 0.35);
          if (dist < 1.5 * zs) { mx = (h[0] + p[0]) / 2; }
          svgEl("path", { class: "arc" + (flow ? " flow" : "") + sel, d: "M" + h[0] + " " + h[1] + " Q" + mx + " " + my + " " + p[0] + " " + p[1], "stroke-width": wgt.toFixed(2) }, this.arcG);
        }
        var dot = svgEl("circle", { class: "dot" + sel, cx: p[0], cy: p[1], r: ((0.8 + 2.2 * Math.sqrt(c.count / max)) * Math.max(zs, 0.15)).toFixed(3) }, this.dotG);
        svgEl("title", {}, dot).textContent = countryName(c.cc) + " · " + c.count;
        dot.addEventListener("click", () => { if (this.justPanned) return; this.sel = this.sel === c.cc ? "" : c.cc; this.draw(); });
      });
      var hz = this.vb ? Math.max(this.vb.w / 360, 0.15) : 1;
      var ring = svgEl("circle", { class: "home-ring", cx: h[0], cy: h[1], r: (2.4 * hz).toFixed(3) }, this.dotG);
      ring.style.strokeWidth = (0.3 * hz).toFixed(3);
      svgEl("circle", { class: "home", cx: h[0], cy: h[1], r: (0.9 * hz).toFixed(3) }, this.dotG);
      // The summary and the list.
      var tot = d.located || 0;
      this.sum.textContent = d.status === "ok" ? rows.length + " pays · " + tot + " réponses" + (d.blocked ? " · " + d.blocked + " bloquées" : "") : "";
      this.note.textContent = d.status === "ok" ? (d.total ? Math.round((100 * tot) / d.total) + " % des requêtes situées" : "") : "";
      this.list.innerHTML = "";
      if (d.status !== "ok" || !rows.length) {
        var msg = !d.status ? "Lecture…" : d.status === "downloading" ? "Téléchargement des bases d'adresses (une fois par mois)…"
          : d.status === "ok" ? "Aucune réponse située sur la période." : "Indisponible : " + (d.error || d.status);
        el("div", "empty", this.list, msg);
        this.det.innerHTML = "";
        return;
      }
      rows.slice(0, this.big ? 8 : rows.length).forEach((c) => {
        var r = el("div", "c" + (c.cc === this.sel ? " sel" : ""), this.list);
        el("span", "n", r, countryName(c.cc) + (c.orgs && c.orgs.length ? " · " + c.orgs[0] : ""));
        el("span", "k", r, String(c.count));
        var b = el("div", "bar", r); el("i", "", b).style.width = Math.round((100 * c.count) / max) + "%";
        r.addEventListener("click", () => { this.sel = this.sel === c.cc ? "" : c.cc; this.draw(); });
      });
      // The detail of the chosen country (else the first).
      var cur = rows.find((c) => c.cc === this.sel) || rows[0];
      this.det.innerHTML = "";
      if (this.big && !this.sel) return;
      el("div", "", this.det, countryName(cur.cc) + " · " + cur.count + " réponses");
      var part = (title, items) => {
        if (!items.length) return;
        el("div", "h", this.det, title);
        items.forEach((t) => { el("div", "v", this.det, t); });
      };
      part("appareils", Object.keys(cur.devices || {}).map((k) => this.who(k) + " · " + cur.devices[k]));
      part("opérateurs", cur.orgs || []);
      part("domaines", cur.domains || []);
      var bb = d.blocked_by || {};
      if (!this.sel && Object.keys(bb).length) part("bloquées par appareil", Object.keys(bb).map((k) => this.who(k) + " · " + bb[k]));
    }
    disconnectedCallback() { if (this.timer) { clearInterval(this.timer); this.timer = null; this._built = false; this.shadowRoot.innerHTML = ""; } }
  }

  // ----- igor-wifi-card: who is on which Wi-Fi -----
  //   type: custom:igor-wifi-card
  //   title: wi-fi
  //   interval: 15                       # seconds between two reads
  //   names: { "AA:BB:CC:DD:EE:FF": tablette }
  //   ssids: [Maison, Objets]            # only these networks (else all)
  //   more: /igor-wall/wifi              # a « voisins › » link to that page
  // Read from the OpenWrt access points of the `nives:` block (nives.wifi_clients,
  // administrators only): per network its band, channel and devices, each
  // with its signal, its link rates and how long it has been connected.
  function duration(s) {
    if (s == null) return "";
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min";
    if (s < 86400) return Math.round(s / 3600) + " h";
    return Math.round(s / 86400) + " j";
  }
  class IgorWifiCard extends IgorCard {
    setConfig(config) {
      this.config = config || {};
      this.names = {};
      var n = this.config.names && typeof this.config.names === "object" ? this.config.names : {};
      Object.keys(n).forEach((k) => { this.names[String(k).toUpperCase()] = n[k]; });
      this.ssids = Array.isArray(this.config.ssids) ? this.config.ssids.map(String) : null;
    }
    getCardSize() { return 6; }
    build() {
      this.style([
        ".list { flex: 1; min-height: 0; overflow-y: auto; }",
        ".net { display: flex; justify-content: space-between; gap: 8px; margin-top: 8px; padding-bottom: 3px; border-bottom: 1px solid var(--line); }",
        ".net:first-child { margin-top: 0; }",
        ".net .s { color: var(--fg); letter-spacing: 0.06em; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
        ".net .i { color: var(--dim); font-size: 11px; white-space: nowrap; }",
        // Room for « ↓1201 ↑1201 Mb/s » and « 23 h 59 » at 11px, apart.
        ".d { display: grid; grid-template-columns: minmax(0, 1fr) 26px 11em 5.5em; column-gap: 12px; align-items: center; padding: 3px 0; border-bottom: 1px dashed var(--line); }",
        ".d .n { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".d .n small { color: var(--faint); margin-left: 6px; }",
        ".d .r, .d .t { color: var(--dim); font-size: 11px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        "@media (max-width: 600px) { .d { grid-template-columns: minmax(0, 1fr) 26px auto; } .d .r { display: none; } }",
        ".sig { display: flex; gap: 2px; align-items: flex-end; height: 12px; }",
        ".sig i { width: 4px; background: var(--track); }",
        ".sig.ok i.on { background: var(--okc); } .sig.warn i.on { background: var(--wait); } .sig.bad i.on { background: var(--bad); }",
        ".ap { color: var(--dim); font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; margin: 10px 0 2px; }",
        ".empty { color: var(--dim); padding: 6px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t sub", top, (this.config.title || "wi-fi").toUpperCase()).style.letterSpacing = "0.12em";
      this.sum = el("span", "sub num", top);
      // `more: /a-page`: a link to another page (the neighbours' networks).
      if (this.config.more) {
        var mo = el("button", "link", top, this.config.more_label || "voisins ›");
        mo.type = "button";
        mo.addEventListener("click", () => navigate(String(this.config.more)));
      }
      this.list = el("div", "list", card);
      var every = Math.max(5, Math.min(300, Number(this.config.interval) || 15));
      this.timer = setInterval(() => this.load(), every * 1000);
      this.load();
    }
    load() {
      var hass = this._hass;
      if (!hass || this.loading || document.hidden) return;
      this.loading = true;
      hass.callWS({ type: "call_service", domain: "nives", service: "wifi_clients", service_data: {}, return_response: true })
        .then((r) => { this.data = (r && r.response) || {}; })
        .catch((err) => { this.data = { error: err && err.code === "unauthorized" ? "réservé aux administrateurs" : "service indisponible (Igor 0.29 ou plus)" }; })
        .then(() => { this.loading = false; this.draw(); });
    }
    draw() {
      var d = this.data || {};
      var aps = d.aps || [];
      this.list.innerHTML = "";
      var total = 0;
      if (!aps.length) {
        el("div", "empty", this.list, d.error ? "Indisponible : " + d.error : "Lecture…");
        this.sum.textContent = "";
        return;
      }
      aps.forEach((ap) => {
        if (aps.length > 1) el("div", "ap", this.list, ap.name);
        if (ap.error) { el("div", "empty", this.list, "Injoignable : " + ap.error); return; }
        (ap.radios || []).filter((x) => !this.ssids || this.ssids.indexOf(x.ssid) >= 0).forEach((x) => {
          var head = el("div", "net", this.list);
          el("span", "s", head, x.ssid);
          el("span", "i", head, [x.band, x.channel ? "canal " + x.channel : "", x.clients.length + " appareil" + (x.clients.length > 1 ? "s" : "")].filter(Boolean).join(" · "));
          total += x.clients.length;
          if (!x.clients.length) { el("div", "empty", this.list, "Personne."); return; }
          x.clients.forEach((c) => {
            var row = el("div", "d", this.list);
            var n = el("span", "n", row, this.names[c.mac] || c.name || c.mac);
            if (c.ip) el("small", "", n, c.ip);
            n.title = c.mac + (c.ip ? " · " + c.ip : "");
            var lvl = c.signal == null ? 0 : c.signal >= -55 ? 4 : c.signal >= -65 ? 3 : c.signal >= -72 ? 2 : 1;
            var sig = el("span", "sig " + (lvl >= 3 ? "ok" : lvl === 2 ? "warn" : "bad"), row);
            sig.title = c.signal == null ? "" : c.signal + " dBm";
            for (var i = 1; i <= 4; i++) { var b = el("i", i <= lvl ? "on" : "", sig); b.style.height = 3 * i + "px"; }
            el("span", "r", row, c.rx != null || c.tx != null ? "↓" + fr(c.rx, 0) + " ↑" + fr(c.tx, 0) + " Mb/s" : "");
            el("span", "t", row, duration(c.connected));
          });
        });
      });
      this.sum.textContent = total + " appareil" + (total > 1 ? "s" : "");
    }
    disconnectedCallback() { if (this.timer) { clearInterval(this.timer); this.timer = null; this._built = false; this.shadowRoot.innerHTML = ""; } }
  }

  // ----- igor-netmap-card: the network by VLAN, to look after it -----
  //   type: custom:igor-netmap-card
  //   title: schéma · en direct
  //   interval: 10          # seconds between two reads
  //   names: { 192.168.1.20: nas }
  //   animate: true         # dots running along the flows (false: still)
  //   key: mur              # where the layout is remembered (else the page)
  // Read from OPNsense (nives.net_map, administrators only). OPNsense on top,
  // each network (VLAN) a block linked to it with its gateway and devices,
  // the internet's operators on the right. Flows go from one network to the
  // other through OPNsense, their width by traffic.
  // Toolbar: layout (Par VLAN, Arbre, Libre), zoom, the networks shown, the
  // internet and the traffic on or off, a search, « réinitialiser ».
  // A device or a whole block moves with the finger or the mouse (the layout
  // becomes « Libre » and is remembered on this screen); the wheel zooms, a
  // drag on the background pans. A tap on OPNsense gives the traffic network
  // by network and what to check; on a block, its gateway, devices and
  // flows; on a device, its address, Wi-Fi and connections.
  // Only what crosses the router is seen: two devices of the same network
  // talk out of its sight.
  var NET_COLORS = ["#59d0e0", "#5cc28f", "#e0a33a", "#b48ce0", "#e08aa8", "#8fb8f0", "#d0d070", "#f0906a"];
  function human(b) {
    if (!b) return "0 o";
    var u = ["o", "ko", "Mo", "Go", "To"], i = 0;
    while (b >= 1000 && i < u.length - 1) { b /= 1000; i++; }
    return fr(b, b < 10 && i ? 1 : 0) + " " + u[i];
  }
  function prefs(key, val) {
    try {
      if (val === undefined) return JSON.parse(window.localStorage.getItem(key) || "null");
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
    return null;
  }
  class IgorNetmapCard extends IgorCard {
    setConfig(config) {
      this.config = config || {};
      this.names = this.config.names && typeof this.config.names === "object" ? this.config.names : {};
    }
    getCardSize() { return 12; }
    build() {
      this.key = "igor-netmap:" + (this.config.key || window.location.pathname);
      var saved = prefs(this.key) || {};
      this.mode = saved.mode || "vlan";
      this.pos = saved.pos || {};
      this.off = saved.hidden || {};
      // On a phone the internet starts hidden (the world map shows it).
      this.showNet = saved.net === undefined ? window.innerWidth >= 600 : saved.net !== false;
      this.showFlow = saved.flow !== false;
      this.showBlocked = saved.blocked !== false;
      this.matrix = false;
      this.view = { k: 1, x: 0, y: 0 };
      this.sel = "";
      this.q = "";
      this.W = 900; this.H = 560;
      this.style([
        ".tool { display: flex; gap: 5px; flex-wrap: wrap; align-items: center; margin: 2px 0 6px; flex: none; }",
        ".tool .sp { width: 10px; }",
        ".tool button { background: none; border: 1px solid var(--line); color: var(--fg); font: inherit; font-size: 11px; border-radius: var(--igor-radius, 3px); padding: 2px 8px; cursor: pointer; }",
        ".tool button.on { border-color: var(--acc); color: var(--acc); }",
        ".tool button.chip { border-radius: var(--igor-radius, 3px); }",
        ".tool button.chip.off { opacity: 0.35; }",
        ".tool input { width: 120px; background: var(--bg); border: 1px solid var(--line); color: var(--fg); font: inherit; font-size: 11px; padding: 2px 7px; border-radius: var(--igor-radius, 3px); }",
        ".body { flex: 1; min-height: 0; display: flex; gap: 10px; }",
        ".stage { flex: 1; min-width: 0; min-height: max(300px, 55vh); position: relative; border: 1px solid var(--line); background: var(--bg); touch-action: none; }",
        "svg.net { position: absolute; inset: 0; width: 100%; height: 100%; display: block; cursor: grab; user-select: none; }",
        ".side { width: 270px; flex: none; overflow-y: auto; min-height: 0; }",
        "@media (max-width: 900px) { .body { flex-direction: column; } .side { width: auto; max-height: 40vh; } }",
        // A phone: one toolbar row that scrolls, the map at most of the
        // screen, the detail under it, the card scrolling.
        "@media (max-width: 600px) { ha-card { overflow-y: auto; } .tool { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; } .tool > * { flex: none; }"
        + " .body { flex: none; } .stage { flex: none; height: 64vh; min-height: 320px; } .side { max-height: none; overflow: visible; } }",
        "text { font-family: " + MONO + "; font-size: 10.5px; fill: var(--dim); pointer-events: none; }",
        "text.hl { fill: var(--fg); }",
        ".blk rect.b { stroke-width: 1; }",
        ".blk .bh { cursor: move; }",
        ".topo { stroke: var(--line); fill: none; stroke-width: 1.2; }",
        ".topo.wan { stroke: var(--faint); stroke-dasharray: 3 3; }",
        ".flow { fill: none; stroke-linecap: round; stroke-linejoin: round; opacity: 0.45; }",
        ".flow.dim, .pkt.dim, .nd.dim { opacity: 0.12; }",
        ".refused { fill: none; stroke: #e5323b; stroke-dasharray: 5 5; stroke-linecap: round; opacity: 0.85; }",
        ".refused.dim { opacity: 0.12; }",
        ".badge { fill: #e5323b; font-size: 10px; }",
        ".mat { position: absolute; inset: 0; overflow: auto; background: var(--bg); padding: 10px; box-sizing: border-box; }",
        ".mat table { border-collapse: collapse; font-size: 11px; }",
        ".mat th { color: var(--dim); font-weight: 400; padding: 4px 6px; white-space: nowrap; text-align: left; }",
        ".mat th.v { writing-mode: vertical-rl; transform: rotate(180deg); text-align: left; height: 90px; }",
        ".mat td { border: 1px solid var(--line); padding: 4px 6px; min-width: 64px; vertical-align: top; cursor: pointer; }",
        ".mat td.self { background: #0e1013; cursor: default; }",
        ".mat td.sel { outline: 2px solid var(--igor-signal, #e5323b); }",
        ".mat .ok { color: #5cc28f; display: block; } .mat .ko { color: #e5323b; display: block; } .mat .sv { color: var(--dim); display: block; font-size: 10px; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
        ".mat .hint { color: var(--dim); margin-top: 8px; }",
        ".rule { display: grid; grid-template-columns: 6ch minmax(0, 1fr); gap: 6px; padding: 2px 0; border-bottom: 1px dashed var(--line); }",
        ".rule .act { color: #5cc28f; } .rule .act.block, .rule .act.reject { color: #e5323b; } .rule.off { opacity: 0.45; }",
        ".flow.sel { opacity: 1; }",
        ".nd { cursor: pointer; }",
        ".nd circle.r { fill: var(--bg); stroke: var(--fg); stroke-width: 2; }",
        ".nd circle.n { fill: var(--bg); stroke: var(--dim); stroke-width: 1.2; stroke-dasharray: 2 2; }",
        ".nd.sel circle { stroke: var(--igor-signal, #e5323b); stroke-width: 2.5; }",
        ".nd.hit circle { stroke: var(--wait); stroke-width: 2.5; }",
        ".h { color: var(--dim); font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; margin: 8px 0 3px; }",
        ".h:first-child { margin-top: 0; }",
        ".v { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".big { color: var(--fg); font-size: 13px; margin-bottom: 2px; }",
        ".p { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; padding: 2px 0; border-bottom: 1px dashed var(--line); cursor: default; }",
        ".p.link { cursor: pointer; }",
        ".p span:last-child { color: var(--dim); font-variant-numeric: tabular-nums; white-space: nowrap; }",
        ".dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: 0; }",
        ".warn { color: var(--wait); }",
        ".empty { color: var(--dim); padding: 8px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t sub", top, (this.config.title || "schéma · en direct").toUpperCase()).style.letterSpacing = "0.12em";
      this.sum = el("span", "sub num", top);
      var tool = el("div", "tool no-swipe", card);
      var btn = (text, fn, cls) => { var b = el("button", cls || "", tool, text); b.type = "button"; b.addEventListener("click", fn); return b; };
      this.modeBtns = {};
      [["vlan", "Par VLAN"], ["tree", "Arbre"], ["free", "Libre"]].forEach((m) => {
        this.modeBtns[m[0]] = btn(m[1], () => this.setMode(m[0]));
      });
      el("span", "sp", tool);
      btn("−", () => this.zoom(1 / 1.25));
      btn("+", () => this.zoom(1.25));
      btn("ajuster", () => this.fit());
      el("span", "sp", tool);
      this.chips = el("span", "", tool);
      this.chips.style.display = "contents";
      el("span", "sp", tool);
      this.netBtn = btn("internet", () => { this.showNet = !this.showNet; this.save(); this.relayout(); });
      this.flowBtn = btn("trafic", () => { this.showFlow = !this.showFlow; this.save(); this.draw(); });
      this.blockBtn = btn("refusé", () => { this.showBlocked = !this.showBlocked; this.save(); this.draw(); });
      this.matBtn = btn("matrice", () => { this.matrix = !this.matrix; this.draw(); });
      this.search = el("input", "", tool);
      this.search.placeholder = "⌕ appareil…";
      this.search.addEventListener("input", () => { this.q = this.search.value.trim().toLowerCase(); this.draw(); });
      this.search.addEventListener("keydown", (ev) => { if (ev.key === "Enter") this.findFirst(); });
      btn("réinitialiser", () => { this.pos = {}; this.off = {}; this.mode = "vlan"; this.save(); this.relayout(true); });
      var body = el("div", "body", card);
      this.stage = el("div", "stage no-swipe", body);
      this.svg = svgEl("svg", { class: "net" }, this.stage);
      this.vp = svgEl("g", {}, this.svg);
      this.side = el("div", "side", body);
      this.bindPointer();
      if (window.ResizeObserver) {
        this.ro = new ResizeObserver(() => {
          var r = this.stage.getBoundingClientRect();
          if (r.width < 50 || r.height < 50) return;
          if (Math.abs(r.width - this.W) < 2 && Math.abs(r.height - this.H) < 2) return;
          this.W = r.width; this.H = r.height;
          this.svg.setAttribute("viewBox", "0 0 " + this.W + " " + this.H);
          this.relayout(true);
        });
        this.ro.observe(this.stage);
      }
      this.pkts = [];
      var every = Math.max(5, Math.min(300, Number(this.config.interval) || 10));
      this.timer = setInterval(() => this.load(), every * 1000);
      this.load();
      if (this.config.animate !== false) {
        var step = (t) => { this.frame = requestAnimationFrame(step); this.move(t); };
        this.frame = requestAnimationFrame(step);
      }
    }
    save() { prefs(this.key, { mode: this.mode, pos: this.pos, hidden: this.off, net: this.showNet, flow: this.showFlow, blocked: this.showBlocked }); }
    load() {
      var hass = this._hass;
      if (!hass || this.loading || document.hidden || this.dragging) return;
      this.loading = true;
      hass.callWS({ type: "call_service", domain: "nives", service: "net_map", service_data: {}, return_response: true })
        .then((r) => { this.data = (r && r.response) || {}; })
        .catch((err) => { this.data = { error: err && err.code === "unauthorized" ? "réservé aux administrateurs" : "service indisponible (Igor 0.31 ou plus)" }; })
        .then(() => { this.loading = false; var first = !this.laid; this.relayout(first); });
    }
    label(n) {
      if (!n) return "";
      return this.names[n.ip] || this.names[n.mac] || n.name || n.id;
    }
    // ----- the model: networks, devices, operators -----
    model() {
      var d = this.data || {};
      var nodes = d.nodes || [];
      var byId = {};
      nodes.forEach((n) => { byId[n.id] = n; });
      var gw = {};
      (d.vlans || []).forEach((v) => { gw[v.name] = v.gateway; });
      var vlans = [];
      var add = (v) => { if (vlans.indexOf(v) < 0) vlans.push(v); };
      (d.vlans || []).forEach((v) => add(v.name));
      nodes.forEach((n) => { if (n.kind === "device") add(n.vlan || "autre"); });
      vlans.sort();
      var color = {};
      vlans.forEach((v, i) => { color[v] = NET_COLORS[i % NET_COLORS.length]; });
      var devs = {};
      vlans.forEach((v) => { devs[v] = []; });
      nodes.forEach((n) => { if (n.kind === "device") devs[n.vlan || "autre"].push(n); });
      vlans.forEach((v) => devs[v].sort((a, b) => this.label(a).localeCompare(this.label(b))));
      var remotes = nodes.filter((n) => n.kind === "remote");
      return { d: d, byId: byId, gw: gw, vlans: vlans, color: color, devs: devs, remotes: remotes, edges: d.edges || [] };
    }
    vlanOf(id) {
      var n = this.M.byId[id];
      if (!n) return "";
      if (n.kind === "device") return n.vlan || "autre";
      if (n.kind === "remote") return "internet";
      return "router";
    }
    shown(id) {
      var n = this.M.byId[id];
      if (!n) return false;
      if (n.kind === "device") return !this.off[n.vlan || "autre"];
      if (n.kind === "remote") return this.showNet;
      return true;
    }
    // ----- layouts -----
    relayout(fit) {
      if (!this.data) return;
      this.M = this.model();
      this.renderChips();
      if (this.data.error) { this.draw(); return; }
      this.layout();
      this.laid = true;
      if (fit) this.fit(true);
      this.draw();
    }
    layout() {
      var M = this.M, H = this.H, m = 16;
      var P = {}, B = {}, hubs = {};
      var net = this.showNet && M.remotes.length;
      // A narrow screen with the internet: laid out wider, then fitted, so
      // the blocks keep room for their names.
      var W = net && this.W < 640 ? 640 : this.W;
      var rw = net ? 190 : 0;
      var AW = W - 2 * m - (net ? rw + 14 : 0);
      var vis = M.vlans.filter((v) => !this.off[v]);
      if (net) {
        // The internet on the right: a trunk going down, operators beside it.
        var tx = W - m - rw + 12;
        P["net:hub"] = { x: tx, y: 44 };
        M.remotes.forEach((r, i) => { P[r.id] = { x: tx + 24, y: 92 + i * 26 }; });
      }
      if (this.mode === "tree") {
        // A tree read left to right: OPNsense, its networks, their devices.
        // The network's name above its hub, its gateway under it; a bus at
        // `treeBus` takes each device's flow between the rows, never across
        // a name.
        P.router = { x: m + 26, y: 44 };
        var colw = 175, x0 = m + 270, per = Math.max(1, Math.floor((m + AW - x0) / colw)), y = 112;
        this.treeBus = m + 250;
        vis.forEach((v) => {
          var list = M.devs[v];
          hubs[v] = { x: m + 70, y: y };
          list.forEach((dv, j) => { P[dv.id] = { x: x0 + (j % per) * colw, y: y + Math.floor(j / per) * 26 }; });
          y += Math.max(1, Math.ceil(list.length / per)) * 26 + 34;
        });
      } else {
        P.router = { x: m + AW / 2, y: 44 };
        var gap = 14, minw = 230;
        var cols = Math.max(1, Math.min(vis.length || 1, Math.floor((AW + gap) / (minw + gap))));
        var bw = (AW - (cols - 1) * gap) / cols;
        var yy = 96, rowH = 0;
        vis.forEach((v, i) => {
          var c = i % cols;
          if (c === 0 && i) { yy += rowH + gap; rowH = 0; }
          var list = M.devs[v];
          var inner = list.length > 8 && bw >= 400 ? 2 : 1;
          var rows = Math.max(1, Math.ceil(list.length / inner));
          var bh = 34 + rows * 24 + 6;
          var bx = m + c * (bw + gap);
          B[v] = { x: bx, y: yy, w: bw, h: bh };
          rowH = Math.max(rowH, bh);
          list.forEach((dv, j) => {
            P[dv.id] = { x: bx + 24 + (j % inner) * (bw / inner), y: yy + 34 + Math.floor(j / inner) * 24 + 10 };
          });
        });
      }
      if (this.mode === "free") {
        // Saved positions win; blocks follow their devices.
        Object.keys(P).forEach((id) => { if (this.pos[id]) P[id] = { x: this.pos[id][0], y: this.pos[id][1] }; });
        vis.forEach((v) => {
          var list = M.devs[v].filter((dv) => P[dv.id]);
          if (!list.length) { if (B[v] && this.pos["vlan:" + v]) { B[v].x = this.pos["vlan:" + v][0]; B[v].y = this.pos["vlan:" + v][1]; } return; }
          var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          list.forEach((dv) => { var p = P[dv.id]; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
          B[v] = { x: x0 - 24, y: y0 - 44, w: Math.max(230, x1 - x0 + 190), h: y1 - y0 + 60 };
        });
      }
      this.busY = 74;
      this.P = P; this.B = B; this.hubs = hubs;
    }
    // Where a network meets OPNsense: its block's top left corner, or its hub.
    vlanAnchor(v) {
      if (this.mode === "tree") return this.hubs[v] || null;
      var b = this.B[v];
      return b ? { x: b.x - 6, y: b.y + 13 } : null;
    }
    setMode(m) {
      if (m === "free" && this.mode !== "free") this.freeze();
      this.mode = m;
      this.save();
      this.relayout(true);
    }
    // Into « Libre » keeping what is on screen.
    freeze() {
      var P = this.P || {};
      Object.keys(P).forEach((id) => { this.pos[id] = [Math.round(P[id].x), Math.round(P[id].y)]; });
      this.mode = "free";
    }
    // ----- view: zoom and pan -----
    apply() { this.vp.setAttribute("transform", "translate(" + this.view.x.toFixed(1) + " " + this.view.y.toFixed(1) + ") scale(" + this.view.k.toFixed(3) + ")"); }
    zoom(f, cx, cy) {
      var v = this.view;
      cx = cx == null ? this.W / 2 : cx; cy = cy == null ? this.H / 2 : cy;
      var k = Math.max(0.25, Math.min(4, v.k * f));
      f = k / v.k;
      v.x = cx - (cx - v.x) * f; v.y = cy - (cy - v.y) * f; v.k = k;
      this.apply();
    }
    fit(onlyIfNeeded) {
      var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      var grow = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
      Object.keys(this.P || {}).forEach((id) => { var p = this.P[id]; grow(p.x - 20, p.y - 20); grow(p.x + 160, p.y + 20); });
      Object.keys(this.B || {}).forEach((v) => { var b = this.B[v]; grow(b.x, b.y); grow(b.x + b.w, b.y + b.h); });
      if (!isFinite(x0)) { this.view = { k: 1, x: 0, y: 0 }; this.apply(); return; }
      var k = Math.min(1.6, (this.W - 16) / (x1 - x0), (this.H - 16) / (y1 - y0));
      if (onlyIfNeeded && k >= 1 && x0 >= 0 && y0 >= 0 && x1 <= this.W && y1 <= this.H) { this.view = { k: 1, x: 0, y: 0 }; this.apply(); return; }
      this.view = { k: k, x: (this.W - (x1 - x0) * k) / 2 - x0 * k, y: 8 - y0 * k };
      this.apply();
    }
    // ----- the pointer: select, move, pan, zoom -----
    bindPointer() {
      var svg = this.svg;
      svg.addEventListener("wheel", (ev) => {
        ev.preventDefault();
        var r = svg.getBoundingClientRect();
        this.zoom(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
      }, { passive: false });
      // Two fingers zoom around their middle; one finger moves or pans.
      var fingers = {};
      var pinch = () => {
        var ids = Object.keys(fingers);
        if (ids.length < 2) return null;
        var a = fingers[ids[0]], b = fingers[ids[1]];
        return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      };
      svg.addEventListener("pointerdown", (ev) => {
        fingers[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
        if (Object.keys(fingers).length >= 2) {
          this.drag = null;
          this.pinch = pinch();
          this.dragging = true;
          svg.setPointerCapture(ev.pointerId);
          return;
        }
        var t = ev.target.closest ? ev.target.closest("[data-id],[data-vlan]") : null;
        this.drag = { x: ev.clientX, y: ev.clientY, id: t && t.getAttribute("data-id"), vlan: t && t.getAttribute("data-vlan"), moved: false };
        svg.setPointerCapture(ev.pointerId);
      });
      svg.addEventListener("pointermove", (ev) => {
        if (fingers[ev.pointerId]) fingers[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
        if (this.pinch) {
          var now = pinch();
          if (!now) return;
          var r = svg.getBoundingClientRect();
          this.view.x += now.x - this.pinch.x; this.view.y += now.y - this.pinch.y;
          this.zoom(now.d / this.pinch.d, now.x - r.left, now.y - r.top);
          this.pinch = now;
          return;
        }
        var g = this.drag;
        if (!g) return;
        var dx = ev.clientX - g.x, dy = ev.clientY - g.y;
        if (!g.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
        g.moved = true;
        this.dragging = true;
        g.x = ev.clientX; g.y = ev.clientY;
        if (!g.id && !g.vlan) { this.view.x += dx; this.view.y += dy; this.apply(); return; }
        if (this.mode !== "free") { this.freeze(); this.layout(); this.renderModes(); }
        var wx = dx / this.view.k, wy = dy / this.view.k;
        var movePos = (id) => {
          var p = this.pos[id] || (this.P[id] ? [this.P[id].x, this.P[id].y] : null);
          if (p) this.pos[id] = [p[0] + wx, p[1] + wy];
        };
        if (g.vlan) {
          (this.M.devs[g.vlan] || []).forEach((dv) => movePos(dv.id));
          var b = this.B[g.vlan];
          if (b) this.pos["vlan:" + g.vlan] = [b.x + wx, b.y + wy];
        } else movePos(g.id === "net:hub" ? "net:hub" : g.id);
        if (!this.rafDraw) this.rafDraw = requestAnimationFrame(() => { this.rafDraw = 0; this.layout(); this.draw(); });
      });
      var end = (ev) => {
        delete fingers[ev.pointerId];
        if (this.pinch) {
          if (Object.keys(fingers).length < 2) { this.pinch = null; this.dragging = false; this.drag = null; }
          return;
        }
        var g = this.drag;
        this.drag = null;
        this.dragging = false;
        if (!g) return;
        if (g.moved) { this.save(); return; }
        var target = g.vlan ? "vlan:" + g.vlan : g.id || "";
        this.sel = this.sel === target ? "" : target;
        this.draw();
        // On a phone the detail is under the map: bring it into sight.
        if (this.sel && this.W < 600 && this.side.scrollIntoView) this.side.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      svg.addEventListener("pointerup", end);
      svg.addEventListener("pointercancel", end);
    }
    findFirst() {
      if (!this.q || !this.M) return;
      var hit = Object.values(this.M.byId).find((n) => n.kind !== "router" && this.label(n).toLowerCase().indexOf(this.q) >= 0 || (n.ip || "").indexOf(this.q) >= 0);
      if (!hit || !this.P[hit.id]) return;
      this.sel = hit.id;
      var p = this.P[hit.id];
      this.view.x = this.W / 2 - p.x * this.view.k; this.view.y = this.H / 2 - p.y * this.view.k;
      this.apply();
      this.draw();
    }
    // ----- toolbar -----
    renderModes() {
      Object.keys(this.modeBtns).forEach((k) => this.modeBtns[k].classList.toggle("on", this.mode === k));
      this.netBtn.classList.toggle("on", this.showNet);
      this.flowBtn.classList.toggle("on", this.showFlow);
      this.blockBtn.classList.toggle("on", this.showBlocked);
      this.matBtn.classList.toggle("on", this.matrix);
    }
    renderChips() {
      this.chips.innerHTML = "";
      (this.M.vlans || []).forEach((v) => {
        var b = el("button", "chip" + (this.off[v] ? " off" : ""), this.chips, v || "?");
        b.type = "button";
        b.style.color = this.M.color[v]; b.style.borderColor = this.M.color[v];
        b.addEventListener("click", () => { if (this.off[v]) delete this.off[v]; else this.off[v] = 1; this.save(); this.relayout(); });
      });
      this.renderModes();
    }
    // ----- drawing -----
    flowPath(e) {
      var P = this.P, a = P[e.a], b = P[e.b];
      if (!a || !b) return "";
      var va = this.vlanOf(e.a), vb = this.vlanOf(e.b);
      var f = (p) => p.x.toFixed(1) + " " + p.y.toFixed(1);
      if (va === vb && va !== "internet" && va !== "router") {
        var mx = (a.x + b.x) / 2 + 30, my = (a.y + b.y) / 2;
        return "M" + f(a) + " Q" + mx.toFixed(1) + " " + my.toFixed(1) + " " + f(b);
      }
      var R = P.router, hub = P["net:hub"];
      var leg = (p, v) => {
        // From a device to its network's edge, along it to OPNsense.
        if (v === "router") return [p];
        if (v === "internet") return hub ? [p, { x: hub.x, y: p.y }, hub] : [p];
        var an = this.vlanAnchor(v);
        if (!an) return [p];
        // In a tree, between the rows (not through the names), then down the trunk.
        if (this.mode === "tree") {
          var bus = this.treeBus;
          return [p, { x: p.x - 13, y: p.y }, { x: p.x - 13, y: p.y - 13 }, { x: bus, y: p.y - 13 }, { x: bus, y: an.y }, { x: an.x + 12, y: an.y }];
        }
        // Up into the gap above the row, along it to the block's edge (never
        // across a name), then up to the bus under OPNsense.
        return [p, { x: p.x - 13, y: p.y }, { x: p.x - 13, y: p.y - 12 }, { x: an.x, y: p.y - 12 }, { x: an.x, y: this.busY }];
      };
      var A = leg(a, va), Bp = leg(b, vb).reverse();
      // OPNsense: reached straight down from it in a tree, by the top otherwise.
      var mid = this.mode === "tree" ? [{ x: R.x, y: A[A.length - 1].y }, R, { x: R.x, y: Bp[0].y }]
        : [{ x: R.x, y: A[A.length - 1].y }, R, { x: R.x, y: Bp[0].y }];
      var pts = A.concat(mid).concat(Bp);
      var d = "M" + f(pts[0]);
      for (var i = 1; i < pts.length; i++) d += " L" + f(pts[i]);
      return d;
    }
    draw() {
      this.renderModes();
      var M = this.M;
      this.vp.innerHTML = "";
      this.side.innerHTML = "";
      this.pkts = [];
      var d = (M && M.d) || this.data || {};
      if (!M || d.error || !(d.nodes || []).length) {
        this.sum.textContent = "";
        el("div", "empty", this.side, d.error ? "Indisponible : " + d.error : "Lecture…");
        return;
      }
      var gBlk = svgEl("g", {}, this.vp), gTopo = svgEl("g", {}, this.vp), gFlow = svgEl("g", {}, this.vp),
        gPkt = svgEl("g", {}, this.vp), gNode = svgEl("g", {}, this.vp);
      var P = this.P, sel = this.sel, selV = sel.indexOf("vlan:") === 0 ? sel.slice(5) : "";
      var pair = sel.indexOf("pair:") === 0 ? sel.slice(5).split("→") : null;
      var involved = (e) => !sel || e.a === sel || e.b === sel || (selV && (this.vlanOf(e.a) === selV || this.vlanOf(e.b) === selV)) ||
        (pair && this.vlanOf(e.a) === pair[0] && this.vlanOf(e.b) === pair[1]) ||
        (sel === "router") || (sel === "net:hub" && (this.vlanOf(e.a) === "internet" || this.vlanOf(e.b) === "internet"));
      var vis = M.vlans.filter((v) => !this.off[v]);
      // Blocks (or hubs) and their links to OPNsense.
      vis.forEach((v) => {
        var c = M.color[v];
        var an = this.vlanAnchor(v);
        if (an) svgEl("path", { class: "topo", d: this.mode === "tree"
          ? "M" + P.router.x + " " + P.router.y + " L" + P.router.x + " " + an.y.toFixed(1) + " L" + (an.x - 11).toFixed(1) + " " + an.y.toFixed(1)
          : "M" + P.router.x + " " + P.router.y + " L" + P.router.x + " " + this.busY + " L" + an.x.toFixed(1) + " " + this.busY + " L" + an.x.toFixed(1) + " " + an.y.toFixed(1) + " L" + (an.x + 6).toFixed(1) + " " + an.y.toFixed(1) }, gTopo);
        if (this.mode === "tree") {
          var h = this.hubs[v];
          if (!h) return;
          var g = svgEl("g", { class: "nd blk" + (selV === v ? " sel" : ""), "data-vlan": v, transform: "translate(" + h.x.toFixed(1) + " " + h.y.toFixed(1) + ")" }, gNode);
          svgEl("circle", { r: 11, fill: c + "33", stroke: c, "stroke-width": 2 }, g);
          var t = svgEl("text", { x: 16, y: -9, class: "hl" }, g); t.textContent = v; t.style.fill = c;
          var t2 = svgEl("text", { x: 16, y: 19 }, g); t2.textContent = (M.gw[v] || "") + " · " + M.devs[v].length;
          var bus = this.treeBus;
          M.devs[v].forEach((dv) => {
            var p = P[dv.id];
            if (p) svgEl("path", { class: "topo", d: "M" + (h.x + 12).toFixed(1) + " " + h.y.toFixed(1) + " L" + bus + " " + h.y.toFixed(1) +
              " L" + bus + " " + (p.y - 13).toFixed(1) + " L" + (p.x - 13).toFixed(1) + " " + (p.y - 13).toFixed(1) + " L" + (p.x - 13).toFixed(1) + " " + p.y.toFixed(1) + " L" + (p.x - 7).toFixed(1) + " " + p.y.toFixed(1) }, gTopo);
          });
          return;
        }
        var b = this.B[v];
        if (!b) return;
        var bg = svgEl("g", { class: "blk" }, gBlk);
        svgEl("rect", { class: "b", x: b.x, y: b.y, width: b.w, height: b.h, fill: c + "14", stroke: selV === v ? "var(--igor-signal, #e5323b)" : c }, bg);
        var hr = svgEl("rect", { class: "bh", "data-vlan": v, x: b.x, y: b.y, width: b.w, height: 26, fill: c + "22" }, bg);
        hr.style.cursor = "move";
        var ht = svgEl("text", { x: b.x + 18, y: b.y + 17 }, bg); ht.textContent = v.toUpperCase(); ht.style.fill = c; ht.style.letterSpacing = "0.08em";
        // The gateway only where it fits beside the name (else in the detail).
        var right = (M.gw[v] ? M.gw[v] + " · " : "") + M.devs[v].length;
        if (18 + v.length * 7.2 + 14 + right.length * 6.4 + 8 > b.w) right = String(M.devs[v].length);
        var hr2 = svgEl("text", { x: b.x + b.w - 8, y: b.y + 17, "text-anchor": "end" }, bg); hr2.textContent = right;
      });
      if (this.showNet && P["net:hub"]) {
        svgEl("path", { class: "topo wan", d: "M" + P.router.x + " " + P.router.y + " L" + P["net:hub"].x + " " + P["net:hub"].y }, gTopo);
        M.remotes.forEach((r) => { var p = P[r.id]; if (p) svgEl("path", { class: "topo", d: "M" + P["net:hub"].x + " " + (P["net:hub"].y + 12) + " L" + P["net:hub"].x + " " + p.y + " L" + (p.x - 6) + " " + p.y }, gTopo); });
      }
      // Flows, through OPNsense.
      var edges = M.edges.filter((e) => this.shown(e.a) && this.shown(e.b) && P[e.a] && P[e.b]);
      var maxB = edges.reduce((mx, e) => Math.max(mx, e.bytes), 1);
      var flow = this.config.animate !== false;
      if (this.showFlow) {
        edges.forEach((e) => {
          var dp = this.flowPath(e);
          if (!dp) return;
          var on = involved(e);
          var va = this.vlanOf(e.a);
          var col = M.color[va] || "var(--acc)";
          var w = 0.8 + 2.4 * Math.sqrt(Math.log(1 + e.bytes) / Math.log(1 + maxB));
          var path = svgEl("path", { class: "flow" + (on ? (sel ? " sel" : "") : " dim"), d: dp, stroke: col, "stroke-width": w.toFixed(2) }, gFlow);
          if (flow && this.pkts.length < 140 && on) {
            var n = e.bytes > maxB / 4 ? 3 : e.bytes > maxB / 50 ? 2 : 1;
            var len = path.getTotalLength ? path.getTotalLength() : 0;
            for (var i = 0; i < n && len; i++) {
              var dot = svgEl("circle", { class: "pkt", r: (1.4 + w / 3).toFixed(1), fill: col }, gPkt);
              this.pkts.push({ el: dot, path: path, len: len, off: i / n, speed: 60 + 50 * Math.random() });
            }
          }
        });
      }
      // What the firewall refused: red dashes, the same way through OPNsense.
      var refused = (d.blocked || []).filter((e) => this.shown(e.a) && this.shown(e.b) && P[e.a] && P[e.b]);
      if (this.showBlocked) {
        refused.forEach((e) => {
          var dp = this.flowPath(e);
          if (!dp) return;
          var on = involved(e);
          svgEl("path", { class: "refused" + (on ? "" : " dim"), d: dp, "stroke-width": (1 + Math.min(2.5, Math.log10(1 + e.count))).toFixed(2) }, gFlow);
        });
      }
      // Each block's refused count, in its header.
      if (this.mode !== "tree") {
        var nb = {};
        refused.forEach((e) => { [e.a, e.b].forEach((id) => { var v = this.vlanOf(id); if (this.B[v]) nb[v] = (nb[v] || 0) + e.count; }); });
        Object.keys(nb).forEach((v) => {
          var b = this.B[v];
          var t = svgEl("text", { class: "badge", x: b.x + b.w - 8, y: b.y + b.h - 6, "text-anchor": "end" }, gBlk);
          t.textContent = "refusé ×" + nb[v];
        });
      }
      // Nodes.
      var q = this.q;
      var node = (id, cls, draw) => {
        var p = P[id];
        if (!p) return;
        var n = M.byId[id] || {};
        var hit = q && id !== "router" && (this.label(n).toLowerCase().indexOf(q) >= 0 || (n.ip || "").indexOf(q) >= 0);
        var dim = sel && sel !== id && !(selV && this.vlanOf(id) === selV) && sel !== "router" && !(pair && pair.indexOf(this.vlanOf(id)) >= 0) &&
          !M.edges.some((e) => (e.a === sel && e.b === id) || (e.b === sel && e.a === id));
        var g = svgEl("g", { class: "nd " + cls + (sel === id ? " sel" : "") + (hit ? " hit" : "") + (dim ? " dim" : ""), "data-id": id, transform: "translate(" + p.x.toFixed(1) + " " + p.y.toFixed(1) + ")" }, gNode);
        draw(g, n);
      };
      node("router", "router", (g) => {
        svgEl("circle", { class: "r", r: 17 }, g);
        g.insertAdjacentHTML("beforeend", '<g transform="translate(-6 -9) scale(0.047)"><rect x="107" y="20" width="44" height="216" fill="#e9e4da"/><circle cx="128" cy="96" r="48" fill="#07080a" stroke="#e5323b" stroke-width="16"/><circle cx="128" cy="96" r="16" fill="#e5323b"/></g>');
        var t = svgEl("text", { x: 22, y: -8, class: "hl" }, g); t.textContent = "OPNsense";
      });
      if (this.showNet && P["net:hub"]) {
        node("net:hub", "hub", (g) => { svgEl("circle", { class: "n", r: 12 }, g); var t = svgEl("text", { x: 18, y: 4, class: "hl" }, g); t.textContent = "internet"; });
        M.remotes.forEach((r) => node(r.id, "remote", (g, n) => {
          svgEl("circle", { class: "n", r: 5 }, g);
          var t = svgEl("text", { x: 10, y: 4 }, g); t.textContent = (n.name || "").slice(0, 20) + (n.cc ? " · " + n.cc : "");
        }));
      }
      vis.forEach((v) => M.devs[v].forEach((dv) => node(dv.id, "device", (g, n) => {
        svgEl("circle", { r: 6, fill: M.color[v], stroke: "var(--bg)", "stroke-width": 1.5 }, g);
        // A VPN peer: a ring, dashed and lit while it is connected, and where it is outside.
        if (n.vpn) svgEl("circle", { r: 10, fill: "none", stroke: n.vpn.online ? "var(--okc)" : "var(--faint)", "stroke-width": 1.5, "stroke-dasharray": "3 2" }, g);
        var t = svgEl("text", { x: n.vpn ? 14 : 11, y: 4 }, g);
        var name = this.label(n);
        t.textContent = (name.length > 24 ? name.slice(0, 23) + "…" : name) + (n.vpn ? (n.vpn.online ? " ↗ " + (n.vpn.cc || "dehors") : " · hors ligne") : "");
        if (name === n.ip || (n.vpn && !n.vpn.online)) t.style.fill = "var(--faint)";
      })));
      // The networks against each other: what passes, what is refused.
      if (this.matEl) { this.matEl.remove(); this.matEl = null; }
      if (this.matrix) this.drawMatrix(edges, d.blocked || []);
      // The summary and the side.
      var nd = vis.reduce((s, v) => s + M.devs[v].length, 0);
      this.sum.textContent = nd + " appareils · " + vis.length + " réseaux · " + (d.states || 0) + " connexions";
      this.detail(edges);
    }
    pairs(edges, refused) {
      var P = {};
      var get = (a, b) => { var k = a + "→" + b; return P[k] || (P[k] = { a: a, b: b, bytes: 0, ports: {}, refused: 0, rules: {}, flows: [], ko: [] }); };
      edges.forEach((e) => {
        var va = this.vlanOf(e.a), vb = this.vlanOf(e.b);
        if (va === vb) return;
        var x = get(va, vb); x.bytes += e.bytes; (e.ports || []).forEach((p) => { x.ports[p] = 1; }); x.flows.push(e);
      });
      refused.forEach((e) => {
        var va = this.vlanOf(e.a), vb = this.vlanOf(e.b);
        var x = get(va || "?", vb || "?"); x.refused += e.count; (e.rules || []).forEach((r) => { x.rules[r] = 1; }); x.ko.push(e);
      });
      return P;
    }
    drawMatrix(edges, refused) {
      var M = this.M, P = this.pairs(edges, refused);
      var names = M.vlans.filter((v) => !this.off[v]).concat(["router", "internet"]);
      var label = (v) => (v === "router" ? "OPNsense" : v);
      var box = el("div", "mat", this.stage);
      this.matEl = box;
      var t = el("table", "", box), hr = el("tr", "", t);
      el("th", "", hr, "de ↓ · vers →");
      names.forEach((v) => { var th = el("th", "v", hr, label(v)); th.style.color = M.color[v] || ""; });
      names.forEach((a) => {
        var tr = el("tr", "", t);
        var th = el("th", "", tr, label(a)); th.style.color = M.color[a] || "";
        names.forEach((b) => {
          var td = el("td", a === b ? "self" : "", tr);
          if (a === b) return;
          var x = P[a + "→" + b];
          if (this.sel === "pair:" + a + "→" + b) td.classList.add("sel");
          if (x && x.bytes) { el("span", "ok", td, human(x.bytes)); el("span", "sv", td, Object.keys(x.ports).slice(0, 3).join(", ")); }
          if (x && x.refused) el("span", "ko", td, "refusé ×" + x.refused);
          td.addEventListener("click", () => { this.sel = "pair:" + a + "→" + b; this.draw(); });
        });
      });
      el("div", "hint", box, "vert : ce qui passe (volume, services) · rouge : ce que le pare-feu a refusé · un appui : le détail");
    }
    rulesFor(v) {
      var key = String(v || "").toLowerCase();
      return (this.M.d.rules || []).filter((r) => [r.iface, r.src, r.dst, r.descr].some((x) => String(x || "").toLowerCase().indexOf(key) >= 0));
    }
    ruleRows(parent, list) {
      list.slice(0, 20).forEach((r) => {
        var row = el("div", "rule" + (r.enabled ? "" : " off"), parent);
        el("span", "act " + r.action, row, r.action === "pass" ? "passe" : r.action === "block" ? "bloque" : r.action);
        el("span", "v", row, (r.descr ? r.descr + " · " : "") + r.src + " → " + r.dst + (r.port ? ":" + r.port : "") + (r.proto && r.proto !== "any" ? " " + r.proto : ""));
      });
    }
    // Traffic per network: what leaves it and what comes in, to anywhere else.
    perVlan(edges) {
      var t = {};
      var get = (v) => t[v] || (t[v] = { out: 0, inn: 0, n: 0 });
      edges.forEach((e) => {
        var va = this.vlanOf(e.a), vb = this.vlanOf(e.b);
        if (va === vb) return;
        get(va).out += e.bytes; get(vb).inn += e.bytes;
      });
      return t;
    }
    row(parent, left, right, onClick) {
      var r = el("div", "p" + (onClick ? " link" : ""), parent);
      var l = el("span", "v", r);
      if (left instanceof Node) l.appendChild(left); else l.textContent = left;
      el("span", "", r, right);
      if (onClick) r.addEventListener("click", onClick);
      return r;
    }
    detail(edges) {
      var M = this.M, s = this.side, sel = this.sel;
      var go = (id) => () => { this.sel = id; this.draw(); };
      var dotted = (v, text) => { var f = document.createDocumentFragment(); var dt = el("span", "dot", f); dt.style.background = M.color[v] || "var(--faint)"; f.appendChild(document.createTextNode(text)); return f; };
      var refused = M.d.blocked || [];
      var koRow = (e) => this.row(s, this.label(M.byId[e.a] || { id: e.a }) + " → " + this.label(M.byId[e.b] || { id: e.b }) + (e.ports.length ? " · " + e.ports.join(", ") : "") + (e.rules && e.rules.length ? " · " + e.rules[0] : ""), "×" + e.count);
      if (sel.indexOf("pair:") === 0) {
        var ab = sel.slice(5).split("→"), lab = (v) => (v === "router" ? "OPNsense" : v);
        el("div", "big", s, lab(ab[0]) + " → " + lab(ab[1]));
        var x = this.pairs(edges, refused)[ab[0] + "→" + ab[1]];
        el("div", "h", s, "ce qui passe");
        if (!x || !x.flows.length) el("div", "sub", s, "rien vu passer");
        (x ? x.flows : []).sort((p, q) => q.bytes - p.bytes).slice(0, 15).forEach((e) => this.row(s, this.label(M.byId[e.a]) + " → " + this.label(M.byId[e.b]) + (e.ports.length ? " · " + e.ports.join(", ") : ""), human(e.bytes)));
        el("div", "h", s, "refusé par le pare-feu");
        if (!x || !x.ko.length) el("div", "sub", s, "rien de refusé");
        (x ? x.ko : []).forEach(koRow);
        var rl = this.rulesFor(ab[0]).concat(this.rulesFor(ab[1]).filter((r) => this.rulesFor(ab[0]).indexOf(r) < 0));
        if (rl.length) { el("div", "h", s, "règles concernées"); this.ruleRows(s, rl); }
        return;
      }
      if (!sel || sel === "router") {
        el("div", "big", s, "OPNsense");
        el("div", "h", s, "par réseau · trafic vers les autres");
        var t = this.perVlan(edges);
        M.vlans.forEach((v) => {
          var x = t[v] || { out: 0, inn: 0 };
          this.row(s, dotted(v, v + (M.gw[v] ? "  " + M.gw[v] : "") + " · " + M.devs[v].length), "↑" + human(x.out) + " ↓" + human(x.inn), go("vlan:" + v));
        });
        if (t.internet) this.row(s, "internet", "↑" + human(t.internet.out) + " ↓" + human(t.internet.inn), go("net:hub"));
        // Network to network, with their services.
        var pairs = {};
        edges.forEach((e) => {
          var va = this.vlanOf(e.a), vb = this.vlanOf(e.b);
          if (va === vb) return;
          var k = va + " → " + vb;
          var p = pairs[k] || (pairs[k] = { bytes: 0, ports: {} });
          p.bytes += e.bytes;
          (e.ports || []).forEach((x) => { p.ports[x] = 1; });
        });
        var keys = Object.keys(pairs).sort((a, b) => pairs[b].bytes - pairs[a].bytes).slice(0, 14);
        if (keys.length) el("div", "h", s, "entre réseaux");
        keys.forEach((k) => this.row(s, k.replace("router", "OPNsense") + " · " + Object.keys(pairs[k].ports).slice(0, 3).join(", "), human(pairs[k].bytes)));
        if (refused.length) {
          el("div", "h", s, "refusé par le pare-feu (journal)");
          refused.slice(0, 12).forEach(koRow);
        }
        if ((M.d.rules || []).length) el("div", "sub", s, (M.d.rules || []).length + " règles lues · « matrice » pour les croiser");
        var unnamed = Object.values(M.byId).filter((n) => n.kind === "device" && this.label(n) === n.ip);
        var notes = (M.d.notes || []).slice();
        if (unnamed.length) notes.push(unnamed.length + " appareil" + (unnamed.length > 1 ? "s" : "") + " sans nom (names: dans le bloc nives:)");
        if (notes.length) { el("div", "h", s, "à vérifier"); notes.forEach((n) => el("div", "warn", s, n)); }
        return;
      }
      if (sel.indexOf("vlan:") === 0) {
        var v = sel.slice(5);
        el("div", "big", s, v);
        el("div", "v sub", s, (M.gw[v] ? "passerelle " + M.gw[v] + " · " : "") + M.devs[v].length + " appareils");
        var per = {};
        edges.forEach((e) => { [e.a, e.b].forEach((id) => { if (this.vlanOf(id) === v) per[id] = (per[id] || 0) + e.bytes; }); });
        el("div", "h", s, "appareils");
        M.devs[v].slice().sort((a, b) => (per[b.id] || 0) - (per[a.id] || 0)).forEach((dv) => this.row(s, this.label(dv) + (dv.ip && this.label(dv) !== dv.ip ? "  " + dv.ip : ""), human(per[dv.id] || 0), go(dv.id)));
        var out = edges.filter((e) => this.vlanOf(e.a) === v && this.vlanOf(e.b) !== v).sort((a, b) => b.bytes - a.bytes).slice(0, 12);
        if (out.length) el("div", "h", s, "vers les autres réseaux");
        out.forEach((e) => this.row(s, this.label(M.byId[e.a]) + " → " + this.label(M.byId[e.b]) + (e.ports.length ? " · " + e.ports.join(", ") : ""), human(e.bytes)));
        var ko = refused.filter((e) => this.vlanOf(e.a) === v || this.vlanOf(e.b) === v);
        if (ko.length) { el("div", "h", s, "refusé par le pare-feu"); ko.slice(0, 12).forEach(koRow); }
        var rl2 = this.rulesFor(v);
        if (rl2.length) { el("div", "h", s, "règles"); this.ruleRows(s, rl2); }
        return;
      }
      var n = M.byId[sel];
      if (sel === "net:hub") {
        el("div", "big", s, "internet");
        var tot = {};
        edges.forEach((e) => { [e.a, e.b].forEach((id) => { if (this.vlanOf(id) === "internet") tot[id] = (tot[id] || 0) + e.bytes; }); });
        el("div", "h", s, "opérateurs");
        Object.keys(tot).sort((a, b) => tot[b] - tot[a]).forEach((id) => this.row(s, this.label(M.byId[id]), human(tot[id]), go(id)));
        return;
      }
      if (!n) { this.sel = ""; return this.detail(edges); }
      el("div", "big", s, this.label(n));
      var info = [];
      if (n.ip) info.push(n.ip);
      if (n.mac) info.push(n.mac);
      if (n.kind === "device") info.push("réseau " + (n.vlan || "?"));
      if (n.net && n.net !== n.vlan) info.push("wi-fi " + n.net + (n.signal != null ? " · " + n.signal + " dBm" : ""));
      if (n.vendor) info.push(n.vendor);
      if (n.cc) info.push(countryName(n.cc));
      if (n.vpn) {
        var vp = n.vpn, ago = vp.handshake_s;
        info.push(vp.online ? "connecté au VPN, hors de la maison" : "VPN : pas connecté" + (ago != null ? " (dernier contact il y a " + (ago < 3600 ? Math.round(ago / 60) + " min" : ago < 86400 ? Math.round(ago / 3600) + " h" : Math.round(ago / 86400) + " j") + ")" : ""));
        if (vp.endpoint) info.push("depuis " + vp.endpoint + (vp.cc ? " · " + countryName(vp.cc) : "") + (vp.org ? " · " + vp.org : "") + (vp.where === "local" ? " (adresse privée : le réseau local ou un partage de connexion)" : ""));
        if (vp.rx || vp.tx) info.push("reçu " + human(vp.rx) + " · envoyé " + human(vp.tx));
      }
      info.forEach((x) => el("div", "v sub", s, x));
      var mine = edges.filter((e) => e.a === n.id || e.b === n.id).sort((a, b) => b.bytes - a.bytes);
      el("div", "h", s, "connexions");
      if (!mine.length) el("div", "sub", s, "aucune à travers le routeur");
      var myko = refused.filter((e) => e.a === n.id || e.b === n.id);
      if (myko.length) { el("div", "h", s, "refusé par le pare-feu"); myko.forEach(koRow); el("div", "h", s, "connexions"); }
      mine.forEach((e) => {
        var other = e.a === n.id ? e.b : e.a;
        this.row(s, (e.a === n.id ? "→ " : "← ") + this.label(M.byId[other]) + (e.ports.length ? " · " + e.ports.join(", ") : ""), human(e.bytes), go(other));
      });
    }
    move(t) {
      if (!this.pkts.length) return;
      var s = t / 1000;
      this.pkts.forEach((p) => {
        var f = ((p.off * p.len + s * p.speed) % p.len);
        var pt = p.path.getPointAtLength(f);
        p.el.setAttribute("cx", pt.x.toFixed(1)); p.el.setAttribute("cy", pt.y.toFixed(1));
      });
    }
    disconnectedCallback() {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.frame = null;
      if (this.ro) { this.ro.disconnect(); this.ro = null; }
      if (this.timer) { clearInterval(this.timer); this.timer = null; this._built = false; this.shadowRoot.innerHTML = ""; }
    }
  }

  // ----- igor-talkers-card: the busiest devices, from the network map -----
  //   type: custom:igor-talkers-card
  //   title: les plus actifs
  //   limit: 8
  //   more: /igor-wall/schema     # a « schéma › » link
  //   by: vlan                    # per network instead: ↑ out, ↓ in, devices
  // The same reading as the network map (nives.net_map, administrators
  // only): each device's traffic through the router, its network's colour.
  class IgorTalkersCard extends IgorCard {
    setConfig(config) {
      this.config = config || {};
      this.names = this.config.names && typeof this.config.names === "object" ? this.config.names : {};
    }
    build() {
      this.style([
        ".list { flex: 1; min-height: 0; overflow-y: auto; }",
        ".r { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; padding: 3px 0; border-bottom: 1px dashed var(--line); }",
        ".r .n { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".r .b { color: var(--dim); font-variant-numeric: tabular-nums; }",
        ".r .bar { grid-column: 1 / -1; height: 2px; }",
        ".dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; }",
        ".empty { color: var(--dim); padding: 6px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t sub", top, (this.config.title || "les plus actifs").toUpperCase()).style.letterSpacing = "0.12em";
      if (this.config.more) {
        var mo = el("button", "link", top, "schéma ›"); mo.type = "button";
        mo.addEventListener("click", () => navigate(String(this.config.more)));
      }
      this.list = el("div", "list", card);
      this.timer = setInterval(() => this.load(), 20000);
      this.load();
    }
    load() {
      var hass = this._hass;
      if (!hass || this.loading || document.hidden) return;
      this.loading = true;
      hass.callWS({ type: "call_service", domain: "nives", service: "net_map", service_data: {}, return_response: true })
        .then((r) => this.draw((r && r.response) || {}))
        .catch((err) => this.draw({ error: err && err.code === "unauthorized" ? "réservé aux administrateurs" : "service indisponible" }))
        .then(() => { this.loading = false; });
    }
    draw(d) {
      this.list.innerHTML = "";
      if (d.error || !(d.nodes || []).length) { el("div", "empty", this.list, d.error ? "Indisponible : " + d.error : "Lecture…"); return; }
      var byId = {}, vl = [];
      d.nodes.forEach((n) => { byId[n.id] = n; if (n.kind === "device" && vl.indexOf(n.vlan || "autre") < 0) vl.push(n.vlan || "autre"); });
      (d.vlans || []).forEach((v) => { if (vl.indexOf(v.name) < 0) vl.push(v.name); });
      vl.sort();
      if (this.config.by === "vlan") {
        // Per network: what leaves it and what comes in, from anywhere else.
        var vOf = (id) => { var n = byId[id]; return !n ? "" : n.kind === "device" ? n.vlan || "autre" : n.kind === "remote" ? "internet" : "OPNsense"; };
        var t = {}, cnt = {};
        d.nodes.forEach((n) => { if (n.kind === "device") cnt[n.vlan || "autre"] = (cnt[n.vlan || "autre"] || 0) + 1; });
        (d.edges || []).forEach((e) => {
          var va = vOf(e.a), vb = vOf(e.b);
          if (va === vb) return;
          (t[va] = t[va] || { o: 0, i: 0 }).o += e.bytes;
          (t[vb] = t[vb] || { o: 0, i: 0 }).i += e.bytes;
        });
        var gw = {};
        (d.vlans || []).forEach((v) => { gw[v.name] = v.gateway; });
        var maxv = Math.max.apply(null, vl.map((v) => (t[v] ? t[v].o + t[v].i : 0)).concat([1]));
        vl.forEach((v, i) => {
          var x = t[v] || { o: 0, i: 0 }, r = el("div", "r", this.list);
          var nm = el("span", "n", r);
          var dot = el("span", "dot", nm); dot.style.background = NET_COLORS[i % NET_COLORS.length];
          nm.appendChild(document.createTextNode(v + (gw[v] ? "  " + gw[v] : "") + " · " + (cnt[v] || 0)));
          el("span", "b", r, "↑" + human(x.o) + " ↓" + human(x.i));
          var bar = el("div", "bar", r); el("i", "", bar).style.width = Math.round((100 * (x.o + x.i)) / maxv) + "%";
        });
        return;
      }
      var tot = {};
      (d.edges || []).forEach((e) => { [e.a, e.b].forEach((id) => { if (byId[id] && byId[id].kind === "device") tot[id] = (tot[id] || 0) + e.bytes; }); });
      var ids = Object.keys(tot).sort((a, b) => tot[b] - tot[a]).slice(0, Math.max(3, Number(this.config.limit) || 8));
      var max = ids.length ? tot[ids[0]] : 1;
      ids.forEach((id) => {
        var n = byId[id], r = el("div", "r", this.list);
        var nm = el("span", "n", r);
        var dot = el("span", "dot", nm); dot.style.background = NET_COLORS[vl.indexOf(n.vlan || "autre") % NET_COLORS.length];
        nm.appendChild(document.createTextNode(this.names[n.ip] || n.name || n.ip));
        el("span", "b", r, human(tot[id]));
        var bar = el("div", "bar", r); el("i", "", bar).style.width = Math.round((100 * tot[id]) / max) + "%";
      });
    }
    disconnectedCallback() { if (this.timer) { clearInterval(this.timer); this.timer = null; this._built = false; this.shadowRoot.innerHTML = ""; } }
  }

  // ----- igor-wifi-scan-card: the Wi-Fi networks around -----
  //   type: custom:igor-wifi-scan-card
  //   title: wi-fi voisins
  // Heard by the OpenWrt access points when « scanner » is pressed
  // (nives.wifi_scan, administrators only; a radio may pause a second or
  // two). The channels in use per band, to choose a quiet one, then each
  // network: name, band and channel, signal, security.
  class IgorWifiScanCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 8; }
    build() {
      this.style([
        ".ctl { display: flex; gap: 8px; align-items: center; margin: 2px 0 8px; flex: none; color: var(--dim); font-size: 11px; }",
        "button.b { background: none; border: 1px solid var(--acc); color: var(--acc); font: inherit; border-radius: var(--igor-radius, 3px); padding: 3px 10px; cursor: pointer; }",
        "button.b[disabled] { opacity: 0.5; cursor: wait; }",
        ".chan { display: flex; gap: 14px; flex-wrap: wrap; flex: none; margin-bottom: 8px; }",
        ".band { flex: 1; min-width: 240px; }",
        ".band .h, .h { color: var(--dim); font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 3px; }",
        ".cols { display: flex; align-items: flex-end; gap: 3px; height: 46px; border-bottom: 1px solid var(--line); }",
        ".cols div { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; font-size: 9px; color: var(--faint); }",
        ".cols span { line-height: 1.5; margin-top: 2px; }",
        ".cols i { display: block; width: 100%; background: var(--acc); opacity: 0.7; min-height: 1px; }",
        ".cols div.mine i { background: var(--wait); opacity: 1; }",
        ".list { flex: 1; min-height: 0; overflow-y: auto; }",
        // Widths in em of the row's own size: « 5 GHz · canal 149 » and
        // « WPA2 entreprise » fit, with room between the columns.
        ".r { display: grid; grid-template-columns: minmax(0, 1fr) 11em 26px 9em; column-gap: 14px; align-items: center; padding: 4px 0; border-bottom: 1px dashed var(--line); }",
        ".r .n { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".r .n small { color: var(--faint); margin-left: 6px; }",
        ".r .c, .r .s { color: var(--dim); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        // A phone: the name on its own line, the rest under it.
        "@media (max-width: 600px) { .r { grid-template-columns: 11em 26px minmax(0, 1fr); row-gap: 2px; } .r .n { grid-column: 1 / -1; } .r .n small { display: block; margin-left: 0; } .r .s { text-align: right; } }",
        ".r .s.open { color: var(--bad); }",
        ".sig { display: flex; gap: 2px; align-items: flex-end; height: 12px; }",
        ".sig i { width: 4px; background: var(--track); }",
        ".sig.ok i.on { background: var(--okc); } .sig.warn i.on { background: var(--wait); } .sig.bad i.on { background: var(--bad); }",
        ".empty { color: var(--dim); padding: 6px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t sub", top, (this.config.title || "wi-fi voisins").toUpperCase()).style.letterSpacing = "0.12em";
      this.sum = el("span", "sub num", top);
      var ctl = el("div", "ctl", card);
      this.go = el("button", "b", ctl, "scanner"); this.go.type = "button";
      this.go.addEventListener("click", () => this.scan());
      this.when = el("span", "", ctl, "le Wi-Fi de la maison peut se couper une ou deux secondes");
      this.chan = el("div", "chan", card);
      this.list = el("div", "list", card);
      el("div", "empty", this.list, "Appuyez sur « scanner ».");
    }
    scan() {
      var hass = this._hass;
      if (!hass || this.busy) return;
      this.busy = true; this.go.disabled = true; this.go.textContent = "écoute…";
      hass.callWS({ type: "call_service", domain: "nives", service: "wifi_scan", service_data: {}, return_response: true })
        .then((r) => this.draw((r && r.response) || {}))
        .catch((err) => this.draw({ error: err && err.code === "unauthorized" ? "réservé aux administrateurs" : "service indisponible (Igor 0.31 ou plus)" }))
        .then(() => { this.busy = false; this.go.disabled = false; this.go.textContent = "scanner"; this.when.textContent = "dernier scan " + hhmm(new Date()); });
    }
    draw(d) {
      this.list.innerHTML = ""; this.chan.innerHTML = "";
      var nets = [], errs = [];
      (d.aps || []).forEach((ap) => { (ap.networks || []).forEach((n) => nets.push(n)); if (ap.error) errs.push(ap.name + " : " + ap.error); });
      if (d.error) errs.push(d.error);
      this.sum.textContent = nets.length ? nets.length + " réseaux" : "";
      errs.forEach((e) => el("div", "empty", this.list, "Indisponible : " + e));
      if (!nets.length) { if (!errs.length) el("div", "empty", this.list, "Aucun réseau entendu."); return; }
      // Channels in use, per band.
      [["2,4 GHz", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]], ["5 GHz", null]].forEach((b) => {
        var here = nets.filter((n) => n.band === b[0] && n.channel);
        if (!here.length) return;
        var chans = b[1] || Array.from(new Set(here.map((n) => n.channel))).sort((x, y) => x - y);
        var count = {}; here.forEach((n) => { count[n.channel] = (count[n.channel] || 0) + 1; });
        var max = Math.max.apply(null, chans.map((c) => count[c] || 0).concat([1]));
        var box = el("div", "band", this.chan);
        el("div", "h", box, b[0] + " · réseaux par canal");
        var cols = el("div", "cols", box);
        chans.forEach((c) => {
          var col = el("div", "", cols);
          var bar = el("i", "", col); bar.style.height = Math.round((100 * (count[c] || 0)) / max) + "%";
          el("span", "", col, String(c));
          col.title = "canal " + c + " · " + (count[c] || 0);
        });
      });
      nets.forEach((n) => {
        var r = el("div", "r", this.list);
        var nm = el("span", "n", r, n.ssid || "‹ caché ›");
        el("small", "", nm, n.bssid);
        el("span", "c", r, [n.band, n.channel ? "canal " + n.channel : ""].filter(Boolean).join(" · "));
        var lvl = n.signal == null ? 0 : n.signal >= -55 ? 4 : n.signal >= -65 ? 3 : n.signal >= -75 ? 2 : 1;
        var sig = el("span", "sig " + (lvl >= 3 ? "ok" : lvl === 2 ? "warn" : "bad"), r);
        sig.title = n.signal == null ? "" : n.signal + " dBm";
        for (var i = 1; i <= 4; i++) { var b2 = el("i", i <= lvl ? "on" : "", sig); b2.style.height = 3 * i + "px"; }
        el("span", "s" + (n.security === "ouvert" ? " open" : ""), r, n.security);
      });
    }
  }

  // Home Assistant's own actions from a card (an app to open with url:
  // app://…, the voice assistant with assist, any perform-action).
  function haAction(node, action) {
    node.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: { tap_action: action }, action: "tap" } }));
  }
  var EYE = '<svg viewBox="0 0 256 256" aria-hidden="true" style="width:100%;height:100%;display:block"><rect x="107" y="20" width="44" height="216" fill="#e9e4da"/><circle cx="128" cy="96" r="48" fill="#07080a" stroke="#e5323b" stroke-width="16"/><circle cx="128" cy="96" r="16" fill="#e5323b"/></svg>';

