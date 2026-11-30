  // ----- igor-gauge-card: one value on an arc -----
  //   type: custom:igor-gauge-card
  //   entity: sensor.turbo
  //   name: turbo
  //   min: -0.2
  //   max: 1.8
  //   warn: 1.3                             # or zones: [ { from: -0.2, color: '#6cc4f5' }, { from: 0.2, color: '#5cc28f' }, … ]
  //   bad: 1.6
  //   digits: 2
  class IgorGaugeCard extends IgorCard {
    setConfig(config) {
      if (!config || !config.entity) throw new Error("igor-gauge-card: entity est requis");
      this.config = config;
    }
    getCardSize() { return 3; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { align-items: center; cursor: pointer; }",
        ".g { position: relative; flex: 1 1 0; min-height: 70px; width: 100%; display: flex; justify-content: center; }",
        ".g > div { height: 100%; display: flex; } .g svg { height: 100%; max-width: 100%; }",
        ".v { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }",
        ".v b { font-weight: 400; font-size: 26px; font-variant-numeric: tabular-nums; line-height: 1; } .v span { font-size: 11px; color: var(--dim); margin-top: 3px; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      card.addEventListener("click", () => moreInfo(this, this.config.entity));
      el("div", "h", card, this.config.name || "");
      var g = el("div", "g", card);
      this.svgEl = el("div", "", g);
      var v = el("div", "v", g);
      this.vEl = el("b", "", v); this.uEl = el("span", "", v);
    }
    update(hass) {
      var c = this.config, st = hass.states[c.entity], v = numOf(hass, c.entity);
      var key = st ? st.state : "";
      if (key === this.key) return;
      this.key = key;
      var min = c.min != null ? Number(c.min) : 0, max = c.max != null ? Number(c.max) : 100;
      var g = carGauge({ min: min, max: max, v: v, zones: carZones(c, min), w: 13 });
      this.svgEl.innerHTML = g.svg;
      this.vEl.textContent = v == null ? "—" : fr(v, c.digits != null ? Number(c.digits) : undefined);
      this.uEl.textContent = c.unit != null ? c.unit : (st && st.attributes.unit_of_measurement) || "";
    }
  }

