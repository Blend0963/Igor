  // ----- igor-history-card: a few sensors over the last hours -----
  //   type: custom:igor-history-card
  //   title: pve · 24 h
  //   hours: 24
  //   entities: [ { entity: sensor.cpu, name: cpu, color: "#6cc4f5" }, … ]
  //   scale: own                 # own (default): each line on its own scale, from its low to its high,
  //                              # written under the title; shared: one scale for all (always for percentages)
  class IgorHistoryCard extends IgorCard {
    setConfig(config) {
      if (!config || !Array.isArray(config.entities) || !config.entities.length) throw new Error("igor-history-card: entities est requis");
      this.config = config;
    }
    build() {
      this.style(".leg { display: flex; gap: 10px; font-size: calc(11px * var(--igor-zoom, 1)); flex: none; }\nsvg.chart { min-height: 50px; }\n" +
        ".rng { display: flex; gap: 12px; flex-wrap: wrap; font-size: calc(10.5px * var(--igor-zoom, 1)); color: var(--dim); margin: -2px 0 4px; flex: none; } .rng:empty { display: none; } .rng b { font-weight: 500; }");
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t", top, this.config.title || "");
      this.leg = el("span", "leg", top);
      this.rng = el("div", "rng", card);
      this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      this.svg.setAttribute("class", "chart");
      this.svg.setAttribute("viewBox", "0 0 100 100");
      this.svg.setAttribute("preserveAspectRatio", "none");
      card.appendChild(this.svg);
      var h = Number(this.config.hours) || 24, axis = el("div", "axis", card);
      el("span", "", axis, "-" + h + " h");
      el("span", "", axis, "-" + fr(h / 2, h % 2 ? 1 : 0) + " h");
      el("span", "", axis, "maintenant");
      var COLORS = ["#6cc4f5", "#d9a441", "#5cc28f", "#e0675f"];
      this.series = this.config.entities.map(function (e, i) { return Object.assign({ color: COLORS[i % COLORS.length] }, typeof e === "string" ? { entity: e } : e); });
    }
    connectedCallback() { if (this._built && !this.timer && this._hass) this.update(this._hass, null); }
    disconnectedCallback() { clearInterval(this.timer); this.timer = null; }
    update(hass, prev) {
      // A fixed height, unless it is the card that takes the height left.
      var grow = !!(this.parentElement && this.parentElement.classList.contains("grow"));
      this.svg.style.flex = grow ? "" : "none";
      this.svg.style.height = grow ? "" : (Number(this.config.chart_height) || 110) + "px";
      if (changed(prev, hass, this.series.map(function (s) { return s.entity; }))) {
        this.leg.innerHTML = "";
        this.series.forEach((s) => {
          var st = hass.states[s.entity], v = num(st), u = st ? st.attributes.unit_of_measurement || "" : "";
          var span = el("span", "", this.leg, (s.name || "") + " " + (v == null ? "—" : fr(v, v < 10 ? 1 : 0) + (u === "%" ? " %" : u ? " " + u : "")));
          span.style.color = s.color;
        });
      }
      // A short period is drawn again every half minute (it moves), a day every 5 minutes.
      if (!this.timer) { this.fetch(); this.timer = setInterval(() => this.fetch(), (Number(this.config.hours) || 24) <= 3 ? 30000 : 300000); }
    }
    fetch() {
      var hass = this._hass, hours = Number(this.config.hours) || 24;
      if (!hass) return;
      loadHistory(hass, this.series.map(function (s) { return s.entity; }), hours).then((data) => {
        var unit = function (s) { var st = hass.states[s.entity]; return (st && st.attributes.unit_of_measurement) || ""; };
        var allPct = this.series.every(function (s) { return unit(s) === "%"; });
        var lines = this.series.map(function (s) { return resample(data[s.entity] || [], hours, 120); });
        // Each line on its own scale (a speed and an engine speed, a turbo and
        // a rail pressure do not share one), unless asked; percentages: 0 to 100.
        var shared = allPct || this.config.scale === "shared";
        var span = function (vals) {
          if (!vals.length) return [0, 1];
          var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
          // From zero when the line goes down near it (a speed), else around its own values (a voltage).
          if (lo >= 0 && lo <= hi * 0.35) lo = 0;
          var pad = (hi - lo) * 0.08 || Math.max(Math.abs(hi) * 0.02, 0.5);
          return [lo === 0 ? 0 : lo - pad, hi + pad];
        };
        var all = [].concat.apply([], lines);
        var common = allPct ? [0, 100] : span(all);
        var ranges = lines.map(function (pts) { return shared ? common : span(pts); });
        var html = "";
        this.rng.innerHTML = "";
        lines.forEach((pts, i) => {
          if (!pts.length) return;
          var c = this.series[i].color, lo = ranges[i][0], hi = ranges[i][1], d = "";
          pts.forEach(function (v, k) {
            var x = pts.length === 1 ? 100 : (k / (pts.length - 1)) * 100, y = 98 - ((v - lo) / ((hi - lo) || 1)) * 94;
            d += (k ? " L" : "M") + x.toFixed(2) + " " + Math.max(0, Math.min(100, y)).toFixed(2);
          });
          html += '<path d="' + d + ' L100 100 L0 100 Z" fill="' + c + '" fill-opacity="0.10"/><path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="2" vector-effect="non-scaling-stroke"/>';
          // The scale of each line, in its colour: its low and high over the period.
          if (!shared || i === 0) {
            var u = unit(this.series[i]), mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts);
            var f = function (v) { return fr(v, mx - mn < 20 && Math.abs(v) < 100 ? 1 : 0); };
            var b = el("span", "", this.rng);
            b.style.color = c;
            el("b", "", b, (shared ? "" : (this.series[i].name || "") + " ") + f(mn) + " → " + f(mx) + (u ? " " + u : ""));
          }
        });
        this.svg.innerHTML = html;
      }).catch(function () { /* the legend still shows */ });
    }
  }

