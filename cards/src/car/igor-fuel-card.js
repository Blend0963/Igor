  // ----- igor-fuel-card: fuel by month and the last fill-ups -----
  //   type: custom:igor-fuel-card
  //   month: sensor.car_fuel_this_month         # litres this month (a monthly utility meter: its statistics give the months)
  //   price: input_number.fuel_price            # €/L, to turn litres into euros
  //   cost: sensor.car_cost_this_month          # this month in € (else month × price)
  //   consumption: input_number.car_real_l100
  //   fills: sensor.car_fills                   # attribute pleins: [ { date, km, litres, prix, total } ], newest last
  //   months: 6
  class IgorFuelCard extends IgorCard {
    setConfig(config) {
      if (!config || !config.month) throw new Error("igor-fuel-card: month est requis");
      this.config = config;
    }
    getCardSize() { return 5; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }",
        ".col { display: flex; flex-direction: column; min-height: 0; }",
        ".bars { flex: 1 1 0; min-height: 80px; display: flex; align-items: flex-end; gap: 8px; }",
        ".bars div { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 3px; font-size: 10.5px; color: var(--dim); }",
        ".bars i { width: 100%; background: " + CAR_BLUE + "; opacity: 0.7; border-radius: 2px 2px 0 0; min-height: 2px; } .bars .cur i { background: " + CAR_OK + "; opacity: 1; }",
        ".big { font-size: 26px; font-variant-numeric: tabular-nums; } .big small { font-size: 12px; color: var(--dim); margin-left: 6px; }",
        ".fill { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--line); font-size: 13px; font-variant-numeric: tabular-nums; }",
        ".fill span { color: var(--dim); } .fill em { font-style: normal; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".foot { font-size: 11.5px; color: var(--dim); margin-top: auto; padding-top: 6px; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var a = el("div", "col", card);
      el("div", "h", a, "carburant · " + (Number(this.config.months) || 6) + " mois");
      this.month = el("div", "big", a);
      this.bars = el("div", "bars", a);
      var b = el("div", "col", card);
      el("div", "h", b, "derniers pleins");
      this.fills = el("div", "", b);
      this.foot = el("div", "foot", b);
    }
    update(hass) {
      var c = this.config;
      var key = [c.month, c.price, c.cost, c.consumption, c.fills].map((id) => id && hass.states[id] ? hass.states[id].state + (id === c.fills ? JSON.stringify(hass.states[id].attributes.pleins || []) : "") : "").join("|");
      if (key === this.key) return;
      this.key = key;
      var price = numOf(hass, c.price), litres = numOf(hass, c.month), cost = numOf(hass, c.cost);
      if (cost == null && litres != null && price != null) cost = litres * price;
      this.month.innerHTML = "";
      this.month.appendChild(document.createTextNode(cost != null ? fr(cost, 2) + " €" : litres != null ? fr(litres, 1) + " L" : "—"));
      el("small", "", this.month, "ce mois" + (litres != null && cost != null ? " · " + fr(litres, 1) + " L" : ""));
      this.drawBars(price, litres);
      var fs = c.fills && hass.states[c.fills], list = fs && Array.isArray(fs.attributes.pleins) ? fs.attributes.pleins.slice(-4).reverse() : [];
      this.fills.innerHTML = "";
      if (!list.length) el("div", "foot", this.fills, "Aucun plein enregistré — « Plein fait » après chaque passage à la pompe.");
      list.forEach((f) => {
        var r = el("div", "fill", this.fills), d = f.date ? new Date(f.date) : null;
        el("span", "", r, d && !isNaN(d) ? pad(d.getDate()) + "/" + pad(d.getMonth() + 1) : "—");
        el("em", "", r, fr(Number(f.litres), 1) + " L · " + fr(Number(f.prix), 3) + " €" + (f.km ? " · " + fr(Number(f.km), 0) + " km" : ""));
        el("b", "", r, fr(Number(f.total != null ? f.total : f.litres * f.prix), 2) + " €").style.fontWeight = "400";
      });
      var l100 = numOf(hass, c.consumption);
      this.foot.textContent = [l100 ? "conso réelle " + fr(l100, 1) + " L/100" : "", l100 && price ? "coût au km " + fr(l100 / 100 * price, 3) + " €" : ""].filter(Boolean).join(" · ");
    }
    // The months from the meter's statistics (the recorder keeps them for
    // good), asked once an hour; the month under way from its state.
    drawBars(price, litres) {
      var c = this.config, n = Number(c.months) || 6, now = Date.now();
      var paint = () => {
        var months = [], d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0);
        for (var i = n - 1; i >= 0; i--) { var m = new Date(d.getFullYear(), d.getMonth() - i, 1); months.push(m); }
        var stat = this.stats || {};
        var vals = months.map((m, i) => {
          var v = i === n - 1 ? litres : stat[m.getFullYear() + "-" + m.getMonth()];
          return v == null ? null : price != null ? v * price : v;
        });
        var mx = Math.max.apply(null, vals.map((v) => v || 0).concat([1]));
        this.bars.innerHTML = "";
        var names = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"];
        months.forEach((m, i) => {
          var b = el("div", i === n - 1 ? "cur" : "", this.bars), v = vals[i];
          el("span", "", b, v == null ? "" : fr(v, 0) + (price != null ? " €" : " L"));
          el("i", "", b).style.height = (v == null ? 0 : Math.max(2, v / mx * 100)) + "%";
          el("span", "", b, names[m.getMonth()]);
        });
      };
      paint();
      if (this.statsAt && now - this.statsAt < 3600000) return;
      this.statsAt = now;
      var start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0); start.setMonth(start.getMonth() - n);
      this._hass.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), statistic_ids: [c.month], period: "month", types: ["max", "state"] })
        .then((r) => {
          var rows = (r && r[c.month]) || [], out = {};
          rows.forEach((x) => { var t = new Date(typeof x.start === "number" ? x.start : Date.parse(x.start)); var v = x.max != null ? x.max : x.state; if (v != null) out[t.getFullYear() + "-" + t.getMonth()] = Number(v); });
          this.stats = out;
          paint();
        }).catch(() => {});
    }
  }

