  // ----- igor-telemetry-card: the engine as a race engineer reads it -----
  //   type: custom:igor-telemetry-card
  //   rpm, speed, gear, load, boost, map, maf, rail, coolant, intake, battery, lambda: sensor.…
  //   trip: { entity: sensor.car_trip, attribute: trajet }   # its t0_100, t80_120
  //   power_max: 170, power_rpm: 4000, torque_max: 370, torque_rpm: 1500   # the maker's figures (2.2 HDi 170)
  //   torque_flat_to: 2750, rpm_max: 5000, boost_max: 2, window_s: 60
  // Above, eight figures live; in the middle every curve over the last minute
  // on one time axis (gear changes dashed); on the right the engine's own
  // power and torque curve, built from each full-throttle pull (air flow →
  // fuel → power, an estimate) over the maker's (dashed); below, the timers,
  // the temperatures, the turbo, the battery and the mixture. Filled from
  // Home Assistant's history when it opens, then live.
  class IgorTelemetryCard extends IgorCard {
    // The last minute is kept on the page (window), not on the card: back on
    // its tab, the curves are all there, sampled meanwhile.
    setConfig(config) {
      this.config = config || {};
      var all = window.__igorTele || (window.__igorTele = {}), key = [this.config.rpm, this.config.speed, this.config.load].join("|");
      this.T = all[key] || (all[key] = { series: {}, gears: [], lastGear: null, filled: false, owner: null });
    }
    getCardSize() { return 10; }
    keys() { return ["rpm", "speed", "load", "boost", "map", "maf", "lambda"]; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 0; background: none; border: 0; height: 100%; display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(0, 0.42fr); grid-template-rows: auto minmax(0, 1fr) auto; }",
        ".box { background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 8px 12px; min-height: 0; min-width: 0; overflow: hidden; position: relative; }",
        ".live { grid-column: 1 / 3; display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 6px; }",
        ".live .box { padding: 6px 9px; } .live span { display: block; font-size: 10px; color: var(--dim); letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".live b { font-weight: 400; font-size: clamp(16px, 3.2vh, 26px); white-space: nowrap; font-variant-numeric: tabular-nums; } .live small { font-size: 10px; color: var(--dim); margin-left: 3px; }",
        ".chart, .dyno { display: flex; flex-direction: column; } .chart svg, .dyno svg { flex: 1; min-height: 0; width: 100%; display: block; }",
        ".leg { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; margin: 4px 0; color: var(--dim); } .leg i { display: inline-block; width: 14px; height: 3px; vertical-align: middle; margin-right: 4px; }",
        ".dsub { font-size: 11px; color: var(--dim); line-height: 1.4; }",
        ".bot { grid-column: 1 / 3; display: grid; grid-template-columns: 1.25fr 1fr 1fr 1fr; gap: 8px; }",
        ".kv { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; font-size: 12px; margin-top: 4px; } .kv span { color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .kv b { font-weight: 400; text-align: right; font-variant-numeric: tabular-nums; }",
        ".tb { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 5px 8px; align-items: center; font-size: 11px; margin-top: 5px; } .tb span { color: var(--dim); } .tb i { height: 6px; background: var(--track); position: relative; border-radius: 3px; } .tb i b { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; } .tb em { font-style: normal; font-variant-numeric: tabular-nums; }",
        // A short screen (1024 × 600): the curves take the room of the bottom row.
        ":host(.short) .bot { display: none; } :host(.short) ha-card { grid-template-rows: auto minmax(0, 1fr); }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      this.liveEl = el("div", "live", card);
      var ch = el("div", "box chart", card); el("div", "h", ch, "télémétrie · " + (this.cfg("window_s", 60)) + " dernières secondes");
      var lg = el("div", "leg", ch);
      this.LINES().forEach((L) => { var s = el("span", "", lg); el("i", "", s).style.background = L.c; s.appendChild(document.createTextNode(L.n)); });
      el("span", "", lg, "┊ rapport");
      this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); this.svg.setAttribute("viewBox", "0 0 900 300"); this.svg.setAttribute("preserveAspectRatio", "none"); ch.appendChild(this.svg);
      var dy = el("div", "box dyno", card); el("div", "h", dy, "courbe moteur");
      var lg2 = el("div", "leg", dy);
      [["#5cc28f", "ch"], ["#c792ea", "N·m"], ["#8a9099", "usine ┄"]].forEach((x) => { var s = el("span", "", lg2); el("i", "", s).style.background = x[0]; s.appendChild(document.createTextNode(x[1])); });
      this.dsvg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); this.dsvg.setAttribute("viewBox", "0 0 400 300"); this.dsvg.setAttribute("preserveAspectRatio", "none"); dy.appendChild(this.dsvg);
      this.dsub = el("div", "dsub", dy, "");
      var bot = el("div", "bot", card);
      this.chrEl = el("div", "box", bot); this.tmpEl = el("div", "box", bot); this.turEl = el("div", "box", bot); this.eleEl = el("div", "box", bot);
      if (window.ResizeObserver && !this.ro) { this.ro = new ResizeObserver((en) => { var r = en[0] && en[0].contentRect; if (r && r.height) this.classList.toggle("short", r.height < 600); }); this.ro.observe(this); }
      try { this.dyno = JSON.parse(window.localStorage.getItem("igor-dyno") || "null") || {}; } catch (e) { this.dyno = {}; }
      this.timer = setInterval(() => this.tick(), 500);
      this.backfill();
    }
    cfg(k, d) { var v = this.config[k]; return v != null && isFinite(Number(v)) ? Number(v) : d; }
    LINES() {
      return [{ k: "rpm", n: "régime", c: "#e5323b", max: this.cfg("rpm_max", 5000), w: 3 }, { k: "speed", n: "vitesse", c: "#e8e4dc", max: 200, w: 2 },
        { k: "load", n: "charge", c: "#e5a04c", max: 100, w: 2, o: 0.85 }, { k: "boost", n: "turbo", c: "#59d0e0", max: this.cfg("boost_max", 2), w: 2.5 },
        { k: "power", n: "puissance", c: "#5cc28f", max: this.cfg("power_max", 170) * 1.15, w: 2.5 }];
    }
    // Off screen (another tab): it goes on sampling, not drawing; a newer
    // card for the same car takes the sampling over.
    disconnectedCallback() { }
    connectedCallback() { super.connectedCallback(); if (this.T) this.T.owner = this; if (this._built && !this.timer) { this.timer = setInterval(() => this.tick(), 500); } }
    num(id) { var s = id && this._hass && this._hass.states[id]; var v = s ? parseFloat(s.state) : NaN; return isFinite(v) ? v : null; }
    // Turbo: the boost sensor, else the manifold's absolute pressure (kPa) less the air outside.
    boostOf(b, m) { return b != null ? b : m != null && m > 20 ? (m - 101.3) / 100 : null; }
    // Power from the air flow: fuel = air / ratio (lambda, else a diesel's
    // ~17.5 at full load, leaner below), ~17 kW per g/s of diesel (bsfc ≈ 210 g/kWh).
    powerOf(maf, lambda, load) {
      if (maf == null) return null;
      var afr = lambda != null && lambda > 0.7 && lambda < 1.95 ? 14.5 * lambda : load != null && load >= 70 ? 17.5 : 30;
      return Math.max(0, maf / afr * 17.1 * 1.36);
    }
    // The last minute from Home Assistant's history, so the curves are there at once.
    backfill() {
      var h = this._hass, c = this.config;
      if (!h || !h.callWS || this.T.filled) return;
      this.T.filled = true;
      var ids = this.keys().map((k) => c[k]).filter(Boolean), W = this.cfg("window_s", 60) * 1000;
      if (c.gear) ids.push(c.gear);
      h.callWS({ type: "history/history_during_period", start_time: new Date(Date.now() - W).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false })
        .then((res) => {
          this.keys().forEach((k) => {
            var rows = res && c[k] && res[c[k]]; if (!rows) return;
            var pts = rows.map((r) => ({ t: (r.lu || r.lc || 0) * 1000, v: parseFloat(r.s) })).filter((p) => isFinite(p.v));
            this.T.series[k] = pts.concat(this.T.series[k] || []).sort((a, b) => a.t - b.t);
          });
          var gr = res && c.gear && res[c.gear];
          if (gr) { var last = null; gr.forEach((r) => { if (r.s !== last && /^[1-6]$/.test(r.s)) this.T.gears.push({ t: (r.lu || r.lc || 0) * 1000, g: r.s }); last = r.s; }); }
          this.draw();
        }).catch(() => {});
    }
    update(hass) { if (!this.T.filled) this.backfill(); }
    tick() {
      if (this.T.owner && this.T.owner !== this) { clearInterval(this.timer); this.timer = null; return; }
      this.T.owner = this;
      if (!this._hass) return;
      var c = this.config, t = Date.now(), W = this.cfg("window_s", 60) * 1000;
      var v = {}; this.keys().forEach((k) => { v[k] = this.num(c[k]); });
      v.boost = this.boostOf(v.boost, v.map);
      v.power = this.powerOf(v.maf, v.lambda, v.load);
      ["rpm", "speed", "load", "boost", "power"].forEach((k) => {
        if (v[k] == null) return;
        var s = this.T.series[k] || (this.T.series[k] = []); s.push({ t: t, v: v[k] });
        while (s.length && t - s[0].t > W + 2000) s.shift();
      });
      var gs = c.gear && this._hass.states[c.gear], g = gs ? String(gs.state) : "";
      if (/^[1-6]$/.test(g) && g !== this.T.lastGear) { if (this.T.lastGear) this.T.gears.push({ t: t, g: g }); this.T.lastGear = g; }
      this.T.gears = this.T.gears.filter((x) => t - x.t <= W);
      // The engine's curve: full load (≥ 85 %), steady revs, fresh air flow — best power per 100 tr/min.
      if (v.rpm != null && v.rpm > 1100 && v.load != null && v.load >= 85 && v.power != null) {
        var bin = Math.round(v.rpm / 100) * 100;
        if (!this.dyno[bin] || v.power > this.dyno[bin]) { this.dyno[bin] = Math.round(v.power * 10) / 10; this.dynoDirty = true; }
      }
      if (this.dynoDirty && (!this.dynoSaved || t - this.dynoSaved > 10000)) { this.dynoSaved = t; this.dynoDirty = false; try { window.localStorage.setItem("igor-dyno", JSON.stringify(this.dyno)); } catch (e) { /* no storage */ } }
      this.now = v;
      if (this.isConnected) this.draw();
    }
    // The maker's curve: torque rising to its plateau, flat, then falling to
    // the power peak (170 ch at 4 000 tr/min, 370 N·m from 1 500).
    factory(rpm) {
      var Tm = this.cfg("torque_max", 370), Tr = this.cfg("torque_rpm", 1500), Tf = this.cfg("torque_flat_to", 2750), Pm = this.cfg("power_max", 170), Pr = this.cfg("power_rpm", 4000);
      var Tp = Pm / 1.36 * 1000 * 60 / (2 * Math.PI * Pr);
      var T = rpm <= Tr ? Tm * (0.62 + 0.38 * Math.max(0, (rpm - 1000) / (Tr - 1000))) : rpm <= Tf ? Tm : rpm <= Pr ? Tm + (Tp - Tm) * (rpm - Tf) / (Pr - Tf) : Tp * (1 - (rpm - Pr) / 2500);
      return { T: Math.max(0, T), P: Math.max(0, T * 2 * Math.PI * rpm / 60 / 1000 * 1.36) };
    }
    draw() {
      var c = this.config, v = this.now || {}, t = Date.now(), W = this.cfg("window_s", 60) * 1000;
      var N = (x, d) => x == null ? "—" : fr(x, d || 0);
      var torque = v.power != null && v.rpm > 600 ? v.power / 1.36 * 1000 * 60 / (2 * Math.PI * v.rpm) : null;
      var gs = c.gear && this._hass.states[c.gear];
      var cells = [["régime", N(v.rpm), "tr/min", v.rpm >= this.cfg("rpm_bad", 4300) ? CAR_BAD : v.rpm >= this.cfg("rpm_warn", 3500) ? CAR_WARN : ""],
        ["vitesse", N(v.speed), "km/h" + (gs && /^[1-6]$/.test(gs.state) ? " · " + gs.state + "e" : ""), ""], ["charge", N(v.load), "%", v.load >= 85 ? CAR_WARN : ""],
        ["turbo", v.boost == null ? "—" : fr(Math.max(0, v.boost), 2), "bar", CAR_BLUE], ["débit d'air", N(v.maf), "g/s", ""],
        ["puissance ≈", N(v.power), "ch", CAR_OK], ["couple ≈", N(torque), "N·m", CAR_OK], ["rampe", N(this.num(c.rail)), "bar", ""]];
      var lk = cells.map((x) => x[1]).join("|");
      if (lk !== this.liveKey) {
        this.liveKey = lk; this.liveEl.innerHTML = "";
        cells.forEach((x) => { var b = el("div", "box", this.liveEl); el("span", "", b, x[0]); var bb = el("b", "", b, x[1]); if (x[3]) bb.style.color = x[3]; el("small", "", b, x[2]); });
      }
      // The curves, the newest on the right.
      var X = (tt) => ((tt - (t - W)) / W * 900).toFixed(1), Y = (val, max) => (296 - Math.max(0, Math.min(1, val / max)) * 284).toFixed(1);
      var h = "";
      for (var k = 1; k < 4; k++) h += '<line x1="0" x2="900" y1="' + k * 75 + '" y2="' + k * 75 + '" stroke="#1d2127"/>';
      this.T.gears.forEach((x) => { var xx = X(x.t); h += '<line x1="' + xx + '" x2="' + xx + '" y1="0" y2="300" stroke="#4b5159" stroke-dasharray="4,4"/><text x="' + (Number(xx) + 4) + '" y="14" fill="#8a9099" font-size="12">' + x.g + 'e</text>'; });
      this.LINES().slice().reverse().forEach((L) => {
        var pts = (this.T.series[L.k] || []).filter((p) => p.t >= t - W - 1000);
        if (pts.length < 2) return;
        h += '<path d="' + pts.map((p, i) => (i ? "L" : "M") + X(Math.max(p.t, t - W)) + "," + Y(L.k === "boost" ? Math.max(0, p.v) : p.v, L.max)).join("") + '" stroke="' + L.c + '" stroke-width="' + L.w + '" fill="none" stroke-linejoin="round"' + (L.o ? ' opacity="' + L.o + '"' : "") + '/>';
      });
      h += '<text x="4" y="294" fill="#8a9099" font-size="12">−' + Math.round(W / 1000) + ' s</text><text x="896" y="294" fill="#8a9099" font-size="12" text-anchor="end">maintenant</text>';
      this.svg.innerHTML = h;
      // The engine's curve over the maker's.
      var R0 = 1000, R1 = this.cfg("rpm_max", 5000) - 200, PX = (r) => ((r - R0) / (R1 - R0) * 400).toFixed(1), Pmax = this.cfg("power_max", 170) * 1.15, Tmax = this.cfg("torque_max", 370) * 1.15;
      var PY = (p) => (296 - p / Pmax * 280).toFixed(1), TY = (q) => (296 - q / Tmax * 280).toFixed(1), d = "";
      for (var k2 = 1; k2 < 4; k2++) d += '<line x1="0" x2="400" y1="' + k2 * 75 + '" y2="' + k2 * 75 + '" stroke="#1d2127"/>';
      var fp = [], ft = [];
      for (var r = R0; r <= R1; r += 100) { var F = this.factory(r); fp.push(PX(r) + "," + PY(F.P)); ft.push(PX(r) + "," + TY(F.T)); }
      d += '<polyline points="' + fp.join(" ") + '" stroke="#5cc28f" stroke-width="1.5" stroke-dasharray="5,5" fill="none" opacity=".55"/><polyline points="' + ft.join(" ") + '" stroke="#c792ea" stroke-width="1.5" stroke-dasharray="5,5" fill="none" opacity=".55"/>';
      var bins = Object.keys(this.dyno).map(Number).filter((b) => b >= R0 && b <= R1).sort((a, b) => a - b);
      if (bins.length >= 2) {
        d += '<polyline points="' + bins.map((b) => PX(b) + "," + PY(this.dyno[b])).join(" ") + '" stroke="#5cc28f" stroke-width="3" fill="none"/>';
        d += '<polyline points="' + bins.map((b) => PX(b) + "," + TY(this.dyno[b] / 1.36 * 1000 * 60 / (2 * Math.PI * b))).join(" ") + '" stroke="#c792ea" stroke-width="3" fill="none"/>';
      }
      if (v.rpm != null && v.rpm >= R0) d += '<line x1="' + PX(Math.min(R1, v.rpm)) + '" x2="' + PX(Math.min(R1, v.rpm)) + '" y1="0" y2="300" stroke="#e5323b" stroke-width="2"/>';
      [1000, 2000, 3000, 4000].forEach((x) => { if (x <= R1) d += '<text x="' + (Number(PX(x)) + 3) + '" y="294" fill="#8a9099" font-size="12">' + x / 1000 + 'k</text>'; });
      this.dsvg.innerHTML = d;
      var best = bins.reduce((m, b) => !m || this.dyno[b] > this.dyno[m] ? b : m, null);
      var dk = bins.length + "|" + best;
      if (dk !== this.dKey) {
        this.dKey = dk; this.dsub.innerHTML = "";
        this.dsub.appendChild(document.createTextNode(best ? "vous " : "pied au plancher : elle se construit · "));
        if (best) { var bb2 = el("b", "", this.dsub, fr(this.dyno[best], 0) + " ch"); bb2.style.cssText = "font-weight:400;color:" + CAR_OK; this.dsub.appendChild(document.createTextNode(" à " + fr(best, 0) + " · ")); }
        this.dsub.appendChild(document.createTextNode("usine " + this.cfg("power_max", 170) + " ch à " + fr(this.cfg("power_rpm", 4000), 0) + ", " + this.cfg("torque_max", 370) + " N·m dès " + fr(this.cfg("torque_rpm", 1500), 0)));
        this.dsub.title = "Estimation d'après le débit d'air (carburant brûlé), pas une mesure au banc.";
      }
      this.drawBottom(v);
    }
    drawBottom(v) {
      var c = this.config, tr = c.trip, s = tr && this._hass.states[tr.entity || tr], d = s ? (tr.attribute ? s.attributes[tr.attribute] : s.attributes) || {} : {};
      var lance = null; try { lance = JSON.parse(window.localStorage.getItem("igor-lance") || "null"); } catch (e) { lance = null; }
      var cool = this.num(c.coolant), inta = this.num(c.intake), bat = this.num(c.battery), lam = this.num(c.lambda), rail = this.num(c.rail);
      var key = [d.t0_100, d.t80_120, lance && lance.s, cool, inta, bat, lam, v.boost != null ? Math.round(v.boost * 20) : "", this.boostPeak].join("|");
      if (key === this.bKey) return; this.bKey = key;
      var kv = (box, title, rows) => { box.innerHTML = ""; el("div", "h", box, title); var g = el("div", "kv", box); rows.forEach((r) => { el("span", "", g, r[0]); var b = el("b", "", g, r[1]); if (r[2]) b.style.color = r[2]; }); };
      kv(this.chrEl, "chronos", [["0 → 100 (arrêt)", d.t0_100 ? fr(Number(d.t0_100), 1) + " s" : "—"],
        [lance ? (lance.from === 0 ? "dernier 0 → 100" : "départ lancé " + lance.from + " → 100") : "départ lancé", lance ? fr(lance.s, 1) + " s" : "—", lance ? CAR_OK : ""],
        ["80 → 120", d.t80_120 ? fr(Number(d.t80_120), 1) + " s" : "—"]]);
      var bar = (box, title, rows) => { box.innerHTML = ""; el("div", "h", box, title); var g = el("div", "tb", box); rows.forEach((r) => { el("span", "", g, r[0]); var i = el("i", "", g), b = el("b", "", i); b.style.width = Math.round(Math.max(0, Math.min(1, r[2])) * 100) + "%"; b.style.background = r[3]; el("em", "", g, r[1]); }); };
      bar(this.tmpEl, "températures", [["eau", cool != null ? fr(cool, 0) + " °C" : "—", (cool || 0) / 120, cool > 105 ? CAR_BAD : cool < 60 ? CAR_BLUE : CAR_OK], ["admission", inta != null ? fr(inta, 0) + " °C" : "—", (inta || 0) / 80, CAR_BLUE]]);
      var bnow = v.boost != null ? Math.max(0, v.boost) : null; if (bnow != null) this.boostPeak = Math.max(this.boostPeak || 0, bnow);
      bar(this.turEl, "turbo · deux étages", [["maintenant", bnow != null ? fr(bnow, 2) + " bar" : "—", (bnow || 0) / this.cfg("boost_max", 2), "#59d0e0"], ["max vu", this.boostPeak ? fr(this.boostPeak, 2) + " bar" : "—", (this.boostPeak || 0) / this.cfg("boost_max", 2), "#2f7f8a"]]);
      bar(this.eleEl, "électricité · mélange", [["batterie", bat != null ? fr(bat, 1) + " V" : "—", ((bat || 11) - 11) / 4, bat != null && (bat < 12.2 || bat > 15) ? CAR_WARN : CAR_OK], ["lambda", lam != null ? fr(lam, 2) : "—", (lam || 0) / 2, CAR_WARN], ["rampe", rail != null ? fr(rail, 0) + " bar" : "—", (rail || 0) / 1800, "#8a9099"]]);
    }
  }
  define("igor-telemetry-card", IgorTelemetryCard, "Igor · télémétrie", "Le moteur en courbes : régime, vitesse, charge, turbo, puissance, courbe moteur.");


