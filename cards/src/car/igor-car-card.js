  // ----- igor-car-card: the car while it drives -----
  //   type: custom:igor-car-card
  //   speed: sensor.car_speed            # km/h, in large
  //   rpm: sensor.car_rpm                # a segmented bar: amber from rpm_warn, red from rpm_bad
  //   rpm_max: 5000
  //   rpm_warn: 3500
  //   rpm_bad: 4300
  //   coolant: sensor.car_coolant        # °C: blue under 60, amber from 100, red from 110
  //   battery: sensor.car_battery        # V: red under 11.8, amber under 12.4, red over 15
  //   limit: sensor.speed_limit          # the limit sign beside the speed, the speed green / amber / red by it
  //   online: binary_sensor.car_online   # off: « hors ligne », the figures greyed
  //   ahead: input_text.car_ahead        # the phone map's publish_ahead: the road's limit as its own sign shows it (fresher than `limit`)
  //   limit_from: device_tracker.car     # neither gives one: asked by position (TomTom, Igor's key), every 20 s or 200 m
  //   gear: sensor.car_gear              # the gear engaged (1…6, N), in a box beside the speed
  //   advice: sensor.car_shift_advice    # « Passez la 5e » / « Rétrogradez en 3e »: the box turns to ▲5 (green) / ▼3 (amber)
  //   trip: { entity: sensor.car_trip, attribute: trajet }   # its distance_km and eco_score
  //   active: binary_sensor.trip_running # the trip line only while driving (else the last trip)
  //   consumption: sensor.car_l_100km
  //   weather: weather.car_place          # outside, as in a car: the weather where the car is,
  //   outside: sensor.car_outside_temp    # its temperature (else the weather's), the next hours
  class IgorCarCard extends IgorCard {
    setConfig(config) {
      if (!config || !config.speed) throw new Error("igor-car-card: speed est requis");
      this.config = config;
    }
    getCardSize() { return 6; }
    build() {
      this.style([
        ".h { color: var(--dim); font-size: 10.5px; letter-spacing: 0.16em; text-transform: uppercase; display: flex; align-items: center; gap: 7px; flex: none; }",
        ".h::before { content: ''; width: 6px; height: 6px; background: var(--igor-signal, #e5323b); }",
        ".h .off { margin-left: auto; color: var(--faint); letter-spacing: 0.1em; }",
        ".sp { font-size: clamp(48px, 9vh, 92px); line-height: 1; font-weight: 300; letter-spacing: -0.02em; margin: 10px 0 0; font-variant-numeric: tabular-nums; flex: none; }",
        ".sp small { font-size: 15px; color: var(--dim); margin-left: 6px; letter-spacing: 0.06em; font-weight: 400; }",
        ".seg { display: flex; gap: 2px; margin: 14px 0 5px; height: 16px; flex: none; }",
        ".seg i { flex: 1; background: var(--track); }",
        ".seg i.on { background: var(--acc); } .seg i.y { background: var(--wait); } .seg i.r { background: var(--bad); }",
        ".seg i.ys { background: rgba(217, 164, 65, 0.22); } .seg i.rs { background: rgba(224, 103, 95, 0.22); }",
        ".row { display: flex; justify-content: space-between; color: var(--dim); font-size: 11.5px; flex: none; }",
        ".row b { color: var(--fg); font-weight: 400; font-variant-numeric: tabular-nums; }",
        ".mini { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; flex: none; }",
        ".mini div { border-top: 1px solid var(--line); padding-top: 6px; color: var(--dim); font-size: 11px; }",
        ".mini b { display: block; font-size: 22px; font-weight: 400; margin-top: 2px; font-variant-numeric: tabular-nums; color: var(--fg); }",
        ".mini b.cold, .trip b.cold { color: var(--acc); } .mini b.okc, .trip b.okc { color: var(--okc); } .mini b.warn, .trip b.warn { color: var(--wait); } .mini b.bad, .trip b.bad { color: var(--bad); }",
        ".wx { margin-top: 12px; border-top: 1px solid var(--line); padding-top: 8px; display: grid; grid-template-columns: auto 1fr auto; gap: 4px 12px; align-items: center; flex: none; --mdc-icon-size: 38px; cursor: pointer; }",
        ".wx[hidden] { display: none; }",
        ".wx > ha-icon { color: var(--wait); grid-column: 1; grid-row: 1 / 3; }",
        ".wx .t { grid-column: 2; grid-row: 1; font-size: 30px; font-weight: 300; line-height: 1; font-variant-numeric: tabular-nums; }",
        ".wx .c { grid-column: 2; grid-row: 2; color: var(--dim); font-size: 12px; }",
        ".wx .mm { grid-column: 3; grid-row: 1 / 3; display: grid; grid-template-columns: auto 3.2ch; column-gap: 8px; align-items: baseline; color: var(--dim); font-size: 12px; line-height: 1.5; font-variant-numeric: tabular-nums; }",
        ".wx .mm div { display: contents; } .wx .mm b { text-align: right; }",
        ".wx .mm b { color: var(--fg); font-weight: 400; }",
        ".wx .hrs { grid-column: 1 / -1; grid-row: 3; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; text-align: center; margin-top: 4px; color: var(--dim); font-size: 11px; --mdc-icon-size: 20px; }",
        ".wx .hrs ha-icon { display: block; margin: 3px auto; color: var(--wait); }",
        ".wx .hrs b { color: var(--fg); font-weight: 400; font-size: 13px; }",
        ".wx .hrs .rain { color: #6cc4f5; font-size: 10px; display: block; }",
        ".trip { margin-top: auto; border-top: 1px dashed var(--line); padding-top: 8px; display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; flex: none; }",
        ".trip b { display: block; font-size: 18px; font-weight: 400; font-variant-numeric: tabular-nums; }",
        ".trip span { color: var(--dim); font-size: 10px; }",
        ".trip .t { grid-column: 1 / -1; color: var(--faint); font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 4px; }",
        "ha-card.off .sp, ha-card.off .mini b, ha-card.off .row b { color: var(--faint); }",
        // The limit sign: as tall as the speed's figures, centred on them.
        ".lsign { margin-left: auto; width: clamp(56px, 10vh, 84px); height: clamp(56px, 10vh, 84px); border-radius: 50%; border: clamp(5px, 0.9vh, 8px) solid #e5323b; background: #fff; color: #111; display: grid; place-items: center; font-size: clamp(22px, 4vh, 34px); font-weight: 700; box-sizing: border-box; letter-spacing: 0; flex: none; align-self: center; }",
        ".lsign.over { color: #e5323b; } .lsign.far { color: #e5323b; animation: gbp 1s ease-in-out infinite; }",
        "@keyframes gbp { 50% { opacity: .5; } }",
        // The gear, a third cell beside the engine and the battery.
        ".mini.g3 { grid-template-columns: 1fr 1fr 1.15fr; gap: 8px; } .mini.g3 b { font-size: 20px; white-space: nowrap; } .mini.g3 > div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        // The gear: its figure on the right in its own box (never read as part of « 14,2 V »),
        // the advice on the left: green ▲ « passez la 4e », amber ▼ « rétrogradez en 3e ».
        // Two lines, as the cells beside it: the advice (or « rapport ») above, the figure below on the right.
        ".mini .gear { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto auto; align-items: end; column-gap: 4px; } .gear .gm { grid-column: 1 / 3; font-size: 11px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .gear .gm em { font-style: normal; }",
        ".gear .gn { grid-column: 2; flex: none; width: 30px; height: 28px; display: grid; place-items: center; border: 1px solid var(--line); font-size: 20px; color: var(--fg); margin: 2px 0 0; }",
        // A narrow column (the head unit's 1024 px): shorter words, smaller figures, nothing cut.
        "ha-card.narrow .mini.g3 { gap: 6px; grid-template-columns: auto auto minmax(0, 1fr); } ha-card.narrow .mini.g3 b { font-size: 15px; } ha-card.narrow .gear .gn { width: 24px; height: 22px; font-size: 15px; }",
        ".gear.up { background: linear-gradient(90deg, transparent, rgba(92,194,143,.16)); border-top-color: var(--okc); color: var(--okc); animation: gbp 1.4s ease-in-out infinite; } .gear.up .gn { border-color: var(--okc); color: var(--okc); }",
        ".gear.dn { background: linear-gradient(90deg, transparent, rgba(229,160,76,.16)); border-top-color: var(--wait); color: var(--wait); animation: gbp 1.4s ease-in-out infinite; } .gear.dn .gn { border-color: var(--wait); color: var(--wait); }",
        "@media (max-height: 660px) { .gear .gn { width: 28px; height: 28px; font-size: 18px; } }",
        "@media (max-height: 660px) { .gb { height: 50px; width: 46px; } .gb b { font-size: 22px; } }",
        // A small screen (a head unit of 600 px or so): the same, tighter, so the guidance below keeps its room.
        "@media (max-height: 660px) { .sp { font-size: 46px; margin-top: 4px; } .seg { margin: 8px 0 3px; height: 12px; } .mini { margin-top: 6px; gap: 8px; } .mini div { padding-top: 3px; } .mini b { font-size: 18px; } }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      this.card = card;
      var h = el("div", "h", card, "vitesse");
      this.offEl = el("span", "off", h, "");
      this.sp = el("div", "sp", card);
      this.seg = el("div", "seg", card);
      this.segs = [];
      for (var i = 0; i < 20; i++) this.segs.push(el("i", "", this.seg));
      var r = el("div", "row", card);
      el("span", "", r, "régime");
      this.rpmEl = el("b", "", r);
      var mini = el("div", "mini", card);
      var m1 = el("div", "", mini, "moteur"); this.coolEl = el("b", "", m1);
      var m2 = el("div", "", mini, "batterie"); this.battEl = el("b", "", m2);
      if (this.config.gear || this.config.advice) {
        mini.classList.add("g3"); this.gearLab = el("div", "gear", mini); this.gearMsg = el("span", "gm", this.gearLab, "rapport"); this.gearEl = el("b", "gn", this.gearLab, "—");
        if (window.ResizeObserver) { this.roW = new ResizeObserver((en) => { var r = en[0] && en[0].contentRect; if (r && r.width) { var nw = r.width < 300; if (nw !== this.narrow) { this.narrow = nw; card.classList.toggle("narrow", nw); this.gearKey = null; this.spText = null; if (this._hass) this.update(this._hass, null); } } }); this.roW.observe(card); }
      }
      // Outside: the weather where the car is.
      this.wx = el("div", "wx", card);
      this.wx.hidden = true;
      this.wxIcon = icon(this.wx, "mdi:weather-partly-cloudy");
      this.wxT = el("div", "t", this.wx);
      this.wxMM = el("div", "mm", this.wx);
      this.wxC = el("div", "c", this.wx);
      this.wxH = el("div", "hrs", this.wx);
      this.wx.addEventListener("click", () => { if (this.config.weather) moreInfo(this, this.config.weather); });
      this.tripEl = el("div", "trip", card);
    }
    subscribeWeather(hass) {
      if (!this.config.weather || this.wxSubs || !hass.connection) return;
      this.wxSubs = [];
      this.forecast = this.forecast || {};
      ["hourly", "daily"].forEach((type) => {
        hass.connection.subscribeMessage((msg) => { this.forecast[type] = (msg && msg.forecast) || []; this.drawWeather(); },
          { type: "weather/subscribe_forecast", forecast_type: type, entity_id: this.config.weather })
          .then((u) => { if (this.wxSubs) this.wxSubs.push(u); else u(); })
          .catch(() => { /* not offered */ });
      });
    }
    disconnectedCallback() { (this.wxSubs || []).forEach(function (u) { try { u(); } catch (e) { /* gone */ } }); this.wxSubs = null; }
    connectedCallback() { super.connectedCallback(); if (this._built && this._hass) this.subscribeWeather(this._hass); }
    drawWeather() {
      var hass = this._hass, c = this.config;
      if (!hass || !c.weather) return;
      var st = hass.states[c.weather], hourly = (this.forecast && this.forecast.hourly) || [], daily = (this.forecast && this.forecast.daily) || [];
      var ok = st && ["unavailable", "unknown"].indexOf(st.state) < 0;
      var first = hourly[0] || {};
      var cond = ok ? st.state : first.condition;
      if (!cond && !hourly.length) { this.wx.hidden = true; return; }
      this.wx.hidden = false;
      var w = WEATHER[cond] || ["mdi:weather-partly-cloudy", cond || "—"];
      this.wxIcon.setAttribute("icon", w[0]);
      var out = c.outside ? num(hass.states[c.outside]) : null;
      var temp = out != null ? out : ok && st.attributes.temperature != null ? st.attributes.temperature : first.temperature;
      this.wxT.textContent = temp == null ? "—" : fr(Number(temp), Math.abs(temp) < 10 && out != null ? 1 : 0) + "°";
      this.wxC.textContent = w[1];
      var today = daily[0];
      this.wxMM.innerHTML = "";
      if (today && today.temperature != null) {
        el("div", "", this.wxMM).append("max ", Object.assign(document.createElement("b"), { textContent: Math.round(today.temperature) + "°" }));
        if (today.templow != null) el("div", "", this.wxMM).append("min ", Object.assign(document.createElement("b"), { textContent: Math.round(today.templow) + "°" }));
      }
      var hrs = hourly.filter(function (h) { return Date.parse(h.datetime) > Date.now() - 1800000; }).slice(1, 5);
      this.wxH.innerHTML = "";
      this.wxH.hidden = !hrs.length;
      hrs.forEach((h) => {
        var cell = el("span", "", this.wxH, new Date(h.datetime).getHours() + " h");
        icon(cell, (WEATHER[h.condition] || ["mdi:weather-partly-cloudy"])[0]);
        el("b", "", cell, h.temperature == null ? "—" : Math.round(h.temperature) + "°");
        var p = Number(h.precipitation_probability);
        if (isFinite(p) && p >= 30) el("span", "rain", cell, p + " %");
      });
    }
    // The road's limit: the phone map's sign (fresh), the `limit` sensor, or
    // asked by position (nives.car_limit, TomTom) — the last answer kept.
    // The gear shown, guarded: while the clutch is down the revs fall (or
    // rise) faster than any engine pulls, and the speed/revs ratio reads a
    // gear too high — the figure holds then. A new gear shows once it has
    // stayed 1.2 s (2.5 s for a jump of two or more), the revs steady.
    gearGuard(g, rpm) {
      var t = Date.now(), h = this.rpmHist || (this.rpmHist = []);
      if (rpm != null) { h.push([t, rpm]); while (h.length > 2 && t - h[0][0] > 900) h.shift(); }
      var fast = h.length >= 2 && t - h[0][0] > 150 && Math.abs(h[h.length - 1][1] - h[0][1]) / ((t - h[0][0]) / 1000) > 400;
      if (!g) { this.gShown = ""; this.gCand = null; return ""; }
      if (this.gShown == null || this.gShown === "") { this.gShown = g; return g; }
      if (g === this.gShown) { this.gCand = null; return g; }
      if (fast) { this.gCand = null; this.gearRetry(); return this.gShown; }
      if (!this.gCand || this.gCand.g !== g) this.gCand = { g: g, at: t };
      var jump = this.gShown !== "N" && g !== "N" && Math.abs(Number(g) - Number(this.gShown)) >= 2;
      if (t - this.gCand.at >= (jump ? 2500 : 1200)) { this.gShown = g; this.gCand = null; return g; }
      this.gearRetry();
      return this.gShown;
    }
    gearRetry() { if (this.gearT) return; this.gearT = setTimeout(() => { this.gearT = null; if (this._hass) this.update(this._hass, null); }, 450); }
    limitNow(hass) {
      var c = this.config, a = c.ahead && hass.states[c.ahead], p = a ? String(a.state || "").split("|") : [];
      if (p.length >= 6 && Date.now() - carSeen(a) < 20000 && Number(p[5]) > 0) return Number(p[5]);
      var l = c.limit ? num(hass.states[c.limit]) : null;
      if (l != null && l > 0) return l;
      var tr = c.limit_from && hass.states[c.limit_from], at = tr && tr.attributes;
      if (!at || typeof at.latitude !== "number" || !hass.callWS) return this.askedLimit && Date.now() - this.askedLimit.t < 120000 ? this.askedLimit.v : null;
      var here = [at.longitude, at.latitude], t = Date.now(), q = this.limitAsk;
      if (!this.limitBusy && (!q || t - q.t > 20000 || gpsDist(q.p, here) > 200)) {
        this.limitBusy = true; this.limitAsk = { t: t, p: here };
        var head = Number(at.course != null ? at.course : at.bearing);
        hass.callWS({ type: "call_service", domain: "nives", service: "car_limit", return_response: true, service_data: Object.assign({ latitude: at.latitude, longitude: at.longitude }, isFinite(head) ? { heading: Math.round(head) % 360 } : {}) })
          .then((res) => { var v = Number(res && res.response && res.response.limit) || 0; this.askedLimit = v > 0 ? { v: v, t: Date.now() } : null; this.spText = null; })
          .catch(() => {}).then(() => { this.limitBusy = false; });
      }
      return this.askedLimit && t - this.askedLimit.t < 120000 ? this.askedLimit.v : null;
    }
    update(hass, prev) {
      var c = this.config, S = (id) => (id ? hass.states[id] : null);
      this.subscribeWeather(hass);
      // Each part only when its own entities changed: a car changes dozens of
      // values a second, and the weather's icons are not rebuilt for each.
      var tr0 = c.trip ? (typeof c.trip === "string" ? { entity: c.trip } : c.trip) : null;
      var now = Date.now();
      if (changed(prev, hass, [c.weather, c.outside].filter(Boolean)) || now - (this.wxAt || 0) > 300000) { this.wxAt = now; this.drawWeather(); }
      var gauges = changed(prev, hass, [c.online, c.speed, c.rpm, c.coolant, c.battery, c.limit, c.gear, c.advice, c.ahead, c.limit_from].filter(Boolean));
      var trip = changed(prev, hass, [c.online, tr0 && tr0.entity, c.active, c.consumption].filter(Boolean));
      if (!gauges && !trip) return;
      var on = !c.online || (S(c.online) && S(c.online).state === "on");
      this.card.classList.toggle("off", !on);
      this.offEl.textContent = on ? "" : "hors ligne";
      var v = on ? num(S(c.speed)) : null, vt = v == null ? "—" : String(Math.round(v));
      // limit: the road's limit beside the speed, and the speed coloured by it
      // (green at or under, amber up to 5 km/h over, red beyond).
      var lim = this.limitNow(hass);
      // The gear, and the advice: « Passez la 5e » → ▲5, « Rétrogradez en 3e » → ▼3.
      var gs = on && c.gear && S(c.gear) ? String(S(c.gear).state) : "", gear = this.gearGuard(/^[1-6N]$/.test(gs) ? gs : "", on && c.rpm ? num(S(c.rpm)) : null);
      var ad = on && c.advice && S(c.advice) ? String(S(c.advice).state) : "", am = /(\d)/.exec(ad);
      var dir = am && /passez|monte/i.test(ad) ? "up" : am && /r[ée]trograd/i.test(ad) ? "dn" : "";
      var vt2 = vt + "|" + lim;
      if (this.gearEl) {
        var gtxt = gear || "—";
        if (this.gearEl.textContent !== gtxt) this.gearEl.textContent = gtxt;
        this.gearLab.className = "gear" + (dir ? " " + dir : "");
        var gk = dir + (am ? am[1] : "");
        if (gk !== this.gearKey) {
          this.gearKey = gk; this.gearMsg.innerHTML = "";
          if (!dir) this.gearMsg.textContent = "rapport";
          else { el("em", "", this.gearMsg, dir === "up" ? "▲ " : "▼ "); this.gearMsg.appendChild(document.createTextNode(this.narrow ? (dir === "up" ? "la " : "en ") + am[1] + "e" : (dir === "up" ? "passez la " : "rétro. en ") + am[1] + "e")); }
        }
      }
      if (vt2 !== this.spText) {
        this.spText = vt2;
        this.sp.innerHTML = "";
        this.sp.style.display = "flex"; this.sp.style.alignItems = "center";
        var spn = el("span", "", this.sp, vt);
        el("small", "", this.sp, "km/h");
        spn.style.color = v == null || lim == null ? "" : v <= lim ? "" : v <= lim + 5 ? CAR_WARN : CAR_BAD;
        if (lim != null) {
          // The road sign: white, red ring. Over the limit, its figure turns
          // red; more than 5 km/h over, it also pulses (the speed is red too).
          var over = v != null ? v - lim : -1;
          el("span", "lsign" + (over > 5 ? " far" : over > 0 ? " over" : ""), this.sp, String(Math.round(lim)));
        }
      }
      var rpm = on ? num(S(c.rpm)) : null;
      var max = Number(c.rpm_max) || 5000, warn = Number(c.rpm_warn) || max * 0.7, bad = Number(c.rpm_bad) || max * 0.86;
      var lit = rpm == null ? 0 : Math.round((Math.min(rpm, max) / max) * this.segs.length);
      this.segs.forEach((sg, i) => {
        var at = ((i + 1) / this.segs.length) * max;
        var zone = at > bad ? "r" : at > warn ? "y" : "on";
        var cn = i < lit ? zone : zone === "on" ? "" : zone + "s";
        if (sg.className !== cn) sg.className = cn;
      });
      this.rpmEl.textContent = rpm == null ? "—" : fr(Math.round(rpm), 0) + " tr/min";
      var t = on ? num(S(c.coolant)) : null;
      this.coolEl.textContent = t == null ? "—" : Math.round(t) + "°";
      this.coolEl.className = t == null ? "" : t >= 110 ? "bad" : t >= 100 ? "warn" : t < 60 ? "cold" : "okc";
      var b = on ? num(S(c.battery)) : null;
      this.battEl.textContent = b == null ? "—" : fr(b, 1) + " V";
      this.battEl.className = b == null ? "" : b < 11.8 || b > 15 ? "bad" : b < 12.4 ? "warn" : "okc";
      // The trip: distance, consumption, eco score.
      if (!trip) return;
      var tr = tr0;
      var st = tr && S(tr.entity), data = st ? (tr.attribute ? st.attributes[tr.attribute] : st.attributes) : null;
      this.tripEl.innerHTML = "";
      if (!data || typeof data !== "object") { this.tripEl.hidden = true; return; }
      this.tripEl.hidden = false;
      var running = c.active && S(c.active) && S(c.active).state === "on";
      el("span", "t", this.tripEl, running ? "trajet en cours" : "dernier trajet");
      var cons = num(S(c.consumption));
      var eco = Number(data.eco_score);
      [[data.distance_km != null ? fr(Number(data.distance_km), 1) : "—", "km", ""],
       [cons != null ? fr(cons, 1) : "—", "L/100", cons == null ? "" : cons < 6 ? "okc" : cons < 9 ? "warn" : "bad"],
       [isFinite(eco) ? String(Math.round(eco)) : "—", "éco", !isFinite(eco) ? "" : eco >= 80 ? "okc" : eco >= 60 ? "warn" : "bad"]].forEach((x) => {
        var d = el("div", "", this.tripEl);
        el("b", x[2], d, x[0]);
        el("span", "", d, x[1]);
      });
    }
  }

