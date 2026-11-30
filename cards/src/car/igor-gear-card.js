  // ----- igor-gear-card: the rev counter, the gear and its advice -----
  //   type: custom:igor-gear-card
  //   rpm: sensor.car_rpm
  //   gear: sensor.car_gear                 # « 1 »…« 6 », « N »
  //   advice: sensor.car_gear_advice        # « Passez la 5e », « Rétrogradez en 3e », « Aucun »
  //   gears: 6
  //   rpm_max: 5000
  //   rpm_warn: 3500
  //   rpm_bad: 4300
  //   stats: [ { entity: sensor.car_speed, unit: km/h }, { entity: sensor.car_l100, unit: L/100, color: ok }, … ]
  class IgorGearCard extends IgorCard {
    setConfig(config) {
      if (!config || !config.rpm) throw new Error("igor-gear-card: rpm est requis");
      this.config = config;
    }
    getCardSize() { return 6; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { align-items: center; }",
        ".dial { position: relative; width: 100%; flex: 1 1 0; min-height: 120px; display: flex; justify-content: center; }",
        ".dial svg { height: 100%; max-width: 100%; }",
        ".mid { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; pointer-events: none; padding-bottom: 2%; }",
        ".gear { font-size: 56px; line-height: 1; } .rpm { font-size: 15px; color: var(--dim); font-variant-numeric: tabular-nums; margin-top: 4px; }",
        ".sel { display: flex; gap: 5px; margin-top: 6px; flex: none; } .sel span { width: 34px; height: 34px; border: 1px solid var(--line); display: grid; place-items: center; font-size: 16px; color: var(--faint); border-radius: var(--igor-radius, 3px); }",
        ".sel .cur { border-color: " + CAR_OK + "; color: " + CAR_OK + "; background: rgba(92,194,143,0.08); } .sel .nx { border-color: " + CAR_WARN + "; color: " + CAR_WARN + "; } .sel .dn { border-color: " + CAR_BAD + "; color: " + CAR_BAD + "; }",
        ".adv { font-size: 16px; letter-spacing: 0.12em; text-transform: uppercase; margin-top: 8px; min-height: 1.3em; flex: none; text-align: center; }",
        ".stats { display: flex; gap: 22px; justify-content: center; margin-top: 8px; flex: none; } .stats div { text-align: center; } .stats b { display: block; font-weight: 400; font-size: 24px; font-variant-numeric: tabular-nums; } .stats span { font-size: 11px; color: var(--dim); }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      card.addEventListener("click", () => moreInfo(this, this.config.rpm));
      el("div", "h", card, this.config.title || "régime · rapport").style.alignSelf = "flex-start";
      var d = el("div", "dial", card);
      this.dialSvg = el("div", "", d); this.dialSvg.style.height = "100%"; this.dialSvg.style.display = "flex";
      var mid = el("div", "mid", d);
      this.gearEl = el("div", "gear", mid); this.rpmEl = el("div", "rpm", mid);
      this.sel = el("div", "sel", card);
      this.boxes = [];
      for (var g = 1; g <= (Number(this.config.gears) || 6); g++) this.boxes.push(el("span", "", this.sel, String(g)));
      this.advEl = el("div", "adv", card);
      this.statsEl = el("div", "stats", card);
      this.statEls = (this.config.stats || []).map((s) => { var d2 = el("div", "", this.statsEl); var b = el("b", "", d2); el("span", "", d2, s.unit || ""); return { s: s, b: b }; });
    }
    update(hass) {
      var c = this.config, rpm = numOf(hass, c.rpm), max = Number(c.rpm_max) || 5000;
      var gearSt = c.gear && hass.states[c.gear], gear = gearSt ? gearSt.state : "";
      var adv = c.advice && hass.states[c.advice] ? hass.states[c.advice].state : "";
      if (!/Passez|Rétrogradez/.test(adv)) adv = "";
      var key = [rpm == null ? "" : Math.round(rpm / 25), gear, adv].concat(this.statEls.map((x) => hass.states[x.s.entity] && hass.states[x.s.entity].state)).join("|");
      if (key === this.key) return;
      this.key = key;
      var zones = [[0, CAR_OK], [Number(c.rpm_warn) || 3500, CAR_WARN], [Number(c.rpm_bad) || 4300, CAR_BAD]];
      var ticks = []; for (var t = 1000; t < max; t += 1000) ticks.push(t);
      var gg = carGauge({ min: 0, max: max, v: rpm == null ? 0 : rpm, zones: zones, w: 10, sweep: 250, needle: true, ticks: ticks });
      this.dialSvg.innerHTML = gg.svg;
      var known = /^[1-9]$/.test(gear);
      this.gearEl.textContent = known ? gear : gear === "N" ? "N" : "—";
      this.gearEl.style.color = known ? (adv ? (/Rétro/.test(adv) ? CAR_BAD : CAR_WARN) : CAR_OK) : "var(--dim)";
      this.rpmEl.textContent = rpm == null ? "— tr/min" : fr(rpm, 0) + " tr/min";
      var to = adv ? Number((adv.match(/(\d)/) || [])[1]) : 0;
      this.boxes.forEach((b, i) => { b.className = String(i + 1) === gear ? "cur" : i + 1 === to ? (/Rétro/.test(adv) ? "dn" : "nx") : ""; });
      this.advEl.textContent = adv ? (/Rétro/.test(adv) ? "▼ " : "▲ ") + adv : "";
      this.advEl.style.color = /Rétro/.test(adv) ? CAR_BAD : CAR_WARN;
      this.statEls.forEach((x) => {
        var v = numOf(hass, x.s.entity);
        x.b.textContent = v == null ? "—" : fr(v, x.s.digits != null ? Number(x.s.digits) : (Math.abs(v) < 100 ? 1 : 0));
        x.b.style.color = x.s.color === "ok" ? CAR_OK : x.s.color || "";
      });
    }
  }

