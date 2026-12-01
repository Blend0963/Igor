  // ----- igor-facts-card: a few states, one line each -----
  //   type: custom:igor-facts-card
  //   title: maison
  //   rows:
  //     - { entity: binary_sensor.portes, name: portes et fenêtres, ok: ["off"], text: { "off": fermées, "on": ouvertes } }
  //     - { entity: sensor.ping_latence, name: latence, warn: 50, bad: 150 }
  //     - { entity: sensor.x, name: …, attribute: last_backup }
  //     - { name: lumières allumées, count: [light.a, light.b] }   # « 1 / 2 »
  //     - { entity: sensor.vidange_km, name: vidange, remaining: km, below_warn: 1000, below_bad: 0, zero: à renseigner, more: input_number.vidange }
  //       # remaining: « dans 800 km » or « dépassé de 200 km »; below_*: amber or red under;
  //       # zero: the text for 0 (not set yet); more: the entity a tap opens
  // A row whose entity does not exist is left out: the card shows only what
  // this house has (nothing at all: the card says so).
  class IgorFactsCard extends IgorCard {
    setConfig(config) {
      if (!config || !Array.isArray(config.rows) || !config.rows.length) throw new Error("igor-facts-card: rows est requis");
      this.config = config;
    }
    getCardSize() { return 3; }
    build() {
      this.style([
        ".rows { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 14px; font-variant-numeric: tabular-nums; }",
        ".rows .l { color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".rows .v { text-align: right; white-space: nowrap; }",
        ".rows .v.warn { color: var(--wait); } .rows .v.bad { color: var(--bad); } .rows .v.ok { color: var(--okc); }",
        ".rows .l.tap, .rows .v.tap { cursor: pointer; }",
        // size: big: read from further away (a car's screen).
        ".big .rows { font-size: calc(15px * var(--igor-zoom, 1)); gap: 10px 14px; } .big .top { font-size: calc(13px * var(--igor-zoom, 1)); }",
        ".empty { color: var(--dim); }"
      ].join("\n"));
      var card = el("ha-card", this.config.size === "big" ? "big" : "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t", top, this.config.title || "");
      this.rows = el("div", "rows", card);
      this.sig = "";
    }
    update(hass) {
      // A row may count instead: { name, count: [ids] } → « 2 / 5 » lit.
      var shown = this.config.rows.filter(function (r) {
        if (r && Array.isArray(r.count)) return r.count.some(function (id) { return hass.states[id]; });
        return r && r.entity && hass.states[r.entity];
      });
      var vals = shown.map(function (r) {
        if (Array.isArray(r.count)) {
          var there = r.count.filter(function (id) { return hass.states[id]; });
          var on = there.filter(function (id) { return isOn(hass, id); }).length;
          return [Object.assign({ entity: there[0] }, r), on + " / " + there.length, on ? "warn" : ""];
        }
        var st = hass.states[r.entity];
        var raw = r.attribute ? st.attributes[r.attribute] : st.state;
        var text = r.text && r.text[String(raw)] != null ? String(r.text[String(raw)]) : r.attribute ? (raw == null ? "—" : /^\d{4}-\d\d-\d\d[T ]\d/.test(String(raw)) ? hhmm(new Date(raw)) : String(raw)) : stateText(hass, r.entity);
        var n = parseFloat(raw), level = "";
        if (r.remaining && !isNaN(n)) text = n < 0 ? "dépassé de " + fr(-n, 0) + " " + r.remaining : "dans " + fr(n, 0) + " " + r.remaining;
        if (r.zero != null && !isNaN(n) && n === 0) return [r, String(r.zero), ""];
        if (r.ok) level = r.ok.map(String).indexOf(String(raw)) >= 0 ? "ok" : "warn";
        if (!isNaN(n) && r.bad != null && n >= r.bad) level = "bad";
        else if (!isNaN(n) && r.warn != null && n >= r.warn) level = "warn";
        if (!isNaN(n) && r.below_bad != null && n < r.below_bad) level = "bad";
        else if (!isNaN(n) && r.below_warn != null && n < r.below_warn) level = "warn";
        return [r, text, level];
      });
      var sig = JSON.stringify(vals.map(function (v) { return [v[0].name || v[0].entity, v[1], v[2]]; }));
      if (sig === this.sig) return;
      this.sig = sig;
      this.rows.innerHTML = "";
      if (!vals.length) { el("span", "empty", this.rows, "Aucune de ces entités ici."); return; }
      vals.forEach((v) => {
        var l = el("span", "l tap", this.rows, v[0].name || (hass.states[v[0].entity].attributes.friendly_name || v[0].entity));
        l.addEventListener("click", () => moreInfo(this, v[0].more || v[0].entity));
        var vv = el("span", "v" + (v[2] ? " " + v[2] : "") + (v[0].more ? " tap" : ""), this.rows, v[1]);
        if (v[0].more) vv.addEventListener("click", () => moreInfo(this, v[0].more));
      });
    }
  }

