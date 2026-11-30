  // ----- igor-live-card: the last seconds of a few sensors, one band each -----
  //   type: custom:igor-live-card
  //   seconds: 90
  //   entities:
  //     - { entity: sensor.turbo, name: turbo, color: '#e5a04c', digits: 2 }
  //     - { entity: sensor.load, name: charge, color: '#5cc28f' }
  // Kept on this screen only (one point a second, nothing asked of Home
  // Assistant): the band starts empty and fills as the car drives.
  class IgorLiveCard extends IgorCard {
    setConfig(config) {
      if (!config || !Array.isArray(config.entities) || !config.entities.length) throw new Error("igor-live-card: entities est requis");
      this.config = config;
    }
    getCardSize() { return 6; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 0; background: none; border: 0; gap: 8px; }",
        ".band { flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: 92px minmax(0, 1fr) auto; gap: 10px; align-items: center; background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 6px 12px; cursor: pointer; }",
        ".n { font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--dim); } .n small { display: block; letter-spacing: 0.02em; text-transform: none; color: var(--faint); font-size: 10.5px; margin-top: 3px; }",
        ".band svg { width: 100%; height: 100%; display: block; }",
        ".v { text-align: right; font-size: 26px; font-variant-numeric: tabular-nums; white-space: nowrap; } .v span { font-size: 11px; color: var(--dim); margin-left: 4px; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      this.n = Math.max(20, Math.min(600, Number(this.config.seconds) || 90));
      this.rows = this.config.entities.map((e) => {
        var b = el("div", "band", card);
        b.addEventListener("click", () => moreInfo(this, e.entity));
        var n = el("div", "n", b, e.name || e.entity);
        var sub = el("small", "", n, "");
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 " + this.n + " 100"); svg.setAttribute("preserveAspectRatio", "none");
        var area = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        area.setAttribute("fill", e.color || CAR_BLUE); area.setAttribute("fill-opacity", "0.13");
        var line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        line.setAttribute("fill", "none"); line.setAttribute("stroke", e.color || CAR_BLUE); line.setAttribute("stroke-width", "2"); line.setAttribute("vector-effect", "non-scaling-stroke");
        svg.appendChild(area); svg.appendChild(line); b.appendChild(svg);
        var v = el("div", "v", b); v.style.color = e.color || CAR_BLUE;
        var vb = el("span", "", v); vb.style.cssText = "font-size:inherit;color:inherit;margin:0";
        el("span", "", v, e.unit || "");
        return { e: e, sub: sub, area: area, line: line, vb: vb, unitDone: !!e.unit, unitEl: v.lastChild, pts: [] };
      });
      this.startTimer();
    }
    connectedCallback() { super.connectedCallback(); this.startTimer(); }
    disconnectedCallback() { clearInterval(this.timer); this.timer = null; }
    startTimer() {
      if (this.timer || !this.rows) return;
      // One point a second, whatever the sensors' own pace: the band slides evenly.
      this.timer = setInterval(() => this.sample(), 1000);
    }
    sample() {
      var hass = this._hass;
      if (!hass || !this.isConnected) return;
      this.rows.forEach((r) => {
        var v = numOf(hass, r.e.entity);
        r.pts.push(v);
        if (r.pts.length > this.n) r.pts.shift();
        if (!r.unitDone) { var st = hass.states[r.e.entity]; if (st && st.attributes.unit_of_measurement) { r.unitEl.textContent = st.attributes.unit_of_measurement; r.unitDone = true; } }
        var vals = r.pts.filter((x) => x != null);
        r.vb.textContent = v == null ? "—" : fr(v, r.e.digits != null ? Number(r.e.digits) : undefined);
        if (!vals.length) { r.line.setAttribute("points", ""); r.area.setAttribute("points", ""); r.sub.textContent = ""; return; }
        var mn = r.e.min != null ? Number(r.e.min) : Math.min.apply(null, vals), mx = r.e.max != null ? Number(r.e.max) : Math.max.apply(null, vals);
        if (mx - mn < 1e-6) { mx = mn + 1; }
        var off = this.n - r.pts.length, out = [];
        r.pts.forEach((x, i) => { if (x != null) out.push((off + i) + "," + (96 - (x - mn) / (mx - mn) * 92).toFixed(1)); });
        r.line.setAttribute("points", out.join(" "));
        r.area.setAttribute("points", out.length ? out[0].split(",")[0] + ",100 " + out.join(" ") + " " + out[out.length - 1].split(",")[0] + ",100" : "");
        var peak = Math.max.apply(null, vals);
        r.sub.textContent = "pic " + fr(peak, r.e.digits != null ? Number(r.e.digits) : undefined) + " · " + Math.round(r.pts.length) + " s";
      });
    }
  }

