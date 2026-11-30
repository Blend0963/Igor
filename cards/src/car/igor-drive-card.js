  // ----- igor-drive-card: the middle of the head unit, as the road goes -----
  //   Above, what the moment asks: the radar, the engine on a hard pull, else
  //   the trip under way and its consumption (the parked car: the last trip).
  //   Below, whenever the phone map guides, the frieze of the next 30 km
  //   (radars, the cheapest stations, tolls, jams), « vous » fixed and the road
  //   running to it; no guidance, no frieze.
  //   type: custom:igor-drive-card
  //   ahead: input_text.car_ahead          # the phone map's publish_ahead (radar, what lies ahead, heartbeat)
  //   turn: input_text.car_turn            # its publish_turn (guided or not)
  //   junction: input_text.car_junction    # its publish_junction: the junction view, the middle whole while it lasts
  //   speed: sensor.car_speed              # km/h
  //   limit: sensor.speed_limit            # the road's limit, when the radar does not say it
  //   rpm, load, boost, coolant, intake, advice: sensor.…   # the engine (OBD)
  //   map: sensor.car_manifold_pressure    # kPa absolute: the turbo worked out from it when `boost` gives nothing
  //   rpm_max: 5000, rpm_warn: 3500, rpm_bad: 4300, boost_max: 2   # the dial and the turbo bar
  //   consumption: sensor.car_l100_now     # instant L/100
  //   trip: { entity: sensor.car_trip, attribute: trajet }   # distance_km, duration_min, fuel_l, l100, eco_score, harsh_accel, t0_100…
  //   price: input_number.fuel_price       # €/L for the trip's cost
  //   online: binary_sensor.car_online     # off and still: « voiture arrêtée »
  //   position: device_tracker.car         # no phone: the cameras from the official list, around the head unit
  //   next_service: sensor.car_oil_km      # shown when the car is stopped
  //   routes: input_text.car_routes        # the routes offered by the phone map (publish_routes): chosen here, in the middle
  //   route_choice: input_text.car_choice  # where the choice is written
  //   destination: input_text.car_dest     # its name over the routes
  //   tune.hold_peak_s: 5                  # how long a peak (red line) stays before sinking
  //   tabs: true                           # the radar / moteur / conso buttons under the view (default: none, the views change by themselves)
  //   resume: { entity: binary_sensor.car_resume_offered, button: input_button.car_resume }   # a big green « Reprendre le trajet » over the view while offered (attributes precedent_debut, precedent_km)
  //   tune: { load_on: 85, accel_on: 1.8, window_s: 3, min_kmh: 15, boost_on: 0.8, gain_s: 4, hold_s: 20, calm_s: 8, min_view_s: 8, cooldown_s: 30, override_s: 60 }
  // Which view, by priority: a radar within reach (green, amber, red as the
  // speed goes), a hard acceleration (the engine, held while the effort
  // lasts, gear changes included), the route ahead while guided, else the
  // trip's consumption; the car stopped and silent: the last trip.
  class IgorDriveCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 7; }
    tune(k, d) { var t = this.config.tune || {}; return t[k] != null ? Number(t[k]) : d; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        ".wrap { height: 100%; display: flex; flex-direction: column; gap: 10px; position: relative; }",
        // A point's vignette over the frieze: one at a time, gone after 6 s.
        ".fpop { position: absolute; z-index: 8; width: min(380px, calc(100% - 16px)); box-sizing: border-box; background: #0d0f12; border: 1px solid var(--pc, #59d0e0); box-shadow: 0 14px 36px rgba(0,0,0,.7); padding: 11px 14px 0; font-size: 14px; color: #e9e4da; --dim: #8a9099; }",
        ".fpop .pt { display: flex; gap: 10px; align-items: center; } .fpop .pt > i { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-weight: 700; color: #08090b; flex: none; }",
        ".fpop .pt > div:not(.r) { min-width: 0; flex: 1; } .fpop .pt b { display: block; font-weight: 400; font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .fpop .pt small { display: block; color: var(--dim); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .fpop .pt .r { margin-left: auto; text-align: right; white-space: nowrap; flex: none; }",
        ".fpop .kv { display: grid; grid-template-columns: minmax(22px, auto) auto minmax(0, 1fr); gap: 6px 10px; align-items: center; margin: 10px 0 9px; } .fpop .kv span { color: var(--dim); white-space: nowrap; } .fpop .kv .ki { --mdc-icon-size: 20px; color: var(--pc, #59d0e0); display: grid; place-items: center; } .fpop .kv b { font-weight: 400; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }",
        ".fpop .kv .fico { height: 22px; width: auto; } .fpop .tm { height: 3px; margin: 0 -14px; background: #22272e; } .fpop .tm i { display: block; height: 3px; background: var(--pc, #59d0e0); }",
        ".pin i { cursor: pointer; } .pin.sel i { outline: 3px solid #e8e4dc; outline-offset: 2px; }",
        // Weather on the way: a band under the road where it troubles the driving.
        ".wb { position: absolute; top: calc(28% + 8px); height: 5px; border-radius: 3px; transition: left 1s linear, width 1s linear; }",
        "ha-card.view { flex: 1; min-height: 0; display: flex; flex-direction: column; box-sizing: border-box; padding: 12px 18px; overflow: hidden; transition: background .3s, border-color .3s; border: 2px solid transparent; }",
        ".hr2 { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; flex: none; } .hr2 .h { margin-bottom: 4px; } .aside { font-size: 13px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; }",
        ".body { flex: 1; min-height: 0; position: relative; transition: opacity .25s ease-out; will-change: opacity; } .body.fade { opacity: 0; transition-duration: .2s; } .body.fade.fast { transition-duration: .12s; }",
        "ha-card.frz { transition: opacity .35s ease-out, transform .35s ease-out; } ha-card.frz.off { opacity: 0; transform: translateY(16px); }",
        ".tabs { display: flex; gap: 6px; justify-content: center; flex: none; margin-top: 6px; } .tabs span { font-size: 10px; letter-spacing: .16em; text-transform: uppercase; padding: 4px 9px; border: 1px solid var(--line); color: var(--faint); cursor: pointer; }",
        ".tabs span.on { border-color: #59d0e0; color: #59d0e0; } .tabs span.lock { border-color: var(--fg); color: var(--fg); }",
        // Radar
        ".rad { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }",
        ".sign { width: 108px; height: 108px; border-radius: 50%; border: 10px solid #e5323b; background: #fff; color: #111; display: grid; place-items: center; font-size: 46px; font-weight: 700; flex: none; } .sign.nos { font-size: 22px; }",
        ".tri { width: 124px; flex: none; } .tri svg { display: block; width: 100%; height: auto; } :host(.short) .tri { width: 96px; }",
        ".rk { font-size: 14px; letter-spacing: .3em; text-transform: uppercase; } .rd { font-size: 52px; line-height: 1; font-variant-numeric: tabular-nums; }",
        ".rb { width: 70%; height: 10px; border-radius: 5px; overflow: hidden; background: rgba(255,255,255,.08); } .rb i { display: block; height: 100%; }",
        ".rs { font-size: 19px; } .rn { font-size: 11px; color: var(--dim); } .none { height: 100%; display: grid; place-items: center; color: var(--dim); }",
        // Junction: the sign on the left, the lanes in perspective on the right.
        ".jn { height: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); grid-template-rows: minmax(0, 1fr) auto; gap: 10px 16px; } .jn.nol { grid-template-columns: minmax(0, 1fr); }",
        ".sgn { align-self: center; border-radius: 8px; padding: 10px 14px; display: flex; flex-direction: column; gap: 4px; min-width: 0; box-shadow: inset 0 0 0 3px currentColor, inset 0 0 0 6px var(--sb); --sb: #1d4b9b; background: var(--sb); color: #fff; }",
        ".sgn.nat { --sb: #0f6b3a; } .sgn.loc { --sb: #f4f4f0; color: #111; }",
        ".sgn .st { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; } .sgn .ex { display: inline-flex; align-items: center; gap: 4px; background: #fff; color: #111; border: 2px solid #111; border-radius: 4px; padding: 1px 7px; --mdc-icon-size: 20px; } .sgn .ex b { font-size: 22px; font-weight: 700; }",
        ".sgn .rf { font-size: 16px; font-weight: 700; padding: 1px 7px; border-radius: 3px; } .sgn .ra, .sgn .rn { background: #c8102e; color: #fff; } .sgn .rd { background: #f4c542; color: #111; } .sgn .re { background: #0f6b3a; color: #fff; border: 1px solid #fff; }",
        ".sgn .pl { font-size: 24px; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".lns { perspective: 260px; display: flex; align-items: flex-end; justify-content: center; min-height: 0; } .lns svg { height: 100%; max-height: 210px; width: auto; max-width: 100%; transform: rotateX(32deg); transform-origin: 50% 100%; }",
        ".jf { grid-column: 1 / -1; display: flex; flex-direction: column; gap: 6px; } .jf .jt { font-size: 15px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .jf .rb { width: 100%; }",
        ":host(.short) .sgn .pl { font-size: 18px; } :host(.short) .lns svg { max-height: 130px; } :host(.short) .jf .jt { display: none; }",
        // Engine
        ".eng { height: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); gap: 16px; align-items: center; }",
        ".dial { display: flex; flex-direction: column; align-items: center; min-height: 0; height: 100%; justify-content: center; } .dial svg { width: 100%; max-height: 230px; flex: 1; min-height: 0; } .adv { font-size: 19px; letter-spacing: .14em; text-transform: uppercase; color: " + CAR_WARN + "; margin-top: -4px; min-height: 1.2em; text-align: center; }",
        ".bars > div { padding: 5px 0; } .bars .l { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; } .bars .l span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .bars .l b { white-space: nowrap; } .bars span { font-size: 13px; color: var(--dim); } .bars b { font-weight: 400; font-size: 24px; font-variant-numeric: tabular-nums; }",
        ".bars .g { position: relative; height: 8px; border-radius: 3px; background: rgba(255,255,255,.08); margin-top: 5px; } .bars .g i { display: block; height: 100%; border-radius: 3px; transition: width .4s; }",
        // The peak: a red line that stays a few seconds, then sinks (a VU meter).
        ".bars .g u { position: absolute; top: -4px; bottom: -4px; width: 3px; margin-left: -1px; background: #e5323b; box-shadow: 0 0 6px #e5323b; transition: left .4s; } .bars b small.pkt { font-size: 11px; color: var(--dim); margin-left: 6px; }",
        ".t100 { display: flex; gap: 8px; align-items: baseline; white-space: nowrap; margin-top: -2px; padding: 3px 10px; border: 1px solid var(--line); border-radius: 12px; font-size: 12px; color: var(--dim); } .t100 b { font-weight: 400; font-size: 17px; color: var(--fg); font-variant-numeric: tabular-nums; } .t100.live { border-color: " + CAR_OK + "; } .t100.live b { color: " + CAR_OK + "; } .adv:empty { display: none; }",
        ".ef { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid var(--line); padding-top: 8px; margin-top: 4px; } .ef span { display: block; font-size: 12px; color: var(--dim); } .ef b { font-weight: 400; font-size: 20px; white-space: nowrap; }",
        // Trip and consumption
        ".trip { height: 100%; display: flex; flex-direction: column; } .kpi { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; flex: none; } .kpi > div { min-width: 0; overflow: hidden; } .kpi span { display: block; font-size: 12px; color: var(--dim); } .kpi b { font-weight: 400; font-size: 32px; font-variant-numeric: tabular-nums; white-space: nowrap; } .kpi small { font-size: 12px; color: var(--dim); }",
        ".gh { display: flex; justify-content: space-between; align-items: baseline; margin-top: 10px; flex: none; } .gh .h { margin: 0; } .gh .aside b { font-weight: 400; color: " + CAR_OK + "; }",
        ".spark { flex: 1; min-height: 50px; margin-top: 6px; } .spark svg { width: 100%; height: 100%; display: block; } .foot { display: flex; gap: 16px; font-size: 13px; color: var(--dim); flex-wrap: wrap; flex: none; margin-top: 4px; }",
        // The frieze: « vous » fixed on the left, the road coming towards it.
        "ha-card.frz { flex: none; height: 104px; box-sizing: border-box; padding: 6px 14px 4px; display: flex; flex-direction: column; overflow: hidden; }",
        // Short of room (a small head unit): everything a step smaller, the curve and its foot left out.
        ":host(.short) ha-card.view { padding: 8px 12px; } :host(.short) .kpi b { font-size: 24px; } :host(.short) .spark, :host(.short) .foot, :host(.short) .gh { display: none; }",
        ":host(.short) .sign { width: 84px; height: 84px; border-width: 8px; font-size: 36px; } :host(.short) .rd { font-size: 40px; } :host(.short) .rs { font-size: 16px; } :host(.short) .rad { gap: 4px; }",
        ":host(.short) .ef { grid-template-columns: 1fr; padding-top: 4px; margin-top: 0; } :host(.short) .ef > div:not(:last-child) { display: none; } :host(.short) .ef > div { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; } :host(.short) .ef span { display: inline; } " +
        ":host(.short) .adv { display: none; } :host(.short) .dial svg { max-height: 150px; } :host(.short) .bars b { font-size: 18px; } :host(.short) .ef b { font-size: 16px; } :host(.short) .tabs { display: none; }",
        ":host(.tight) ha-card.frz { height: 84px; } :host(.tight) .pin div { font-size: 13px; } :host(.tight) .pin div small { display: none; }",
        // The routes offered for the destination just chosen: chosen here.
        ".rts { height: 100%; display: flex; flex-direction: column; gap: 6px; min-height: 0; } .rts .opts { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 6px; overflow: hidden; }",
        ".rt { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 8px 12px; border: 1px solid var(--line); cursor: pointer; flex: 1 1 0; min-height: 0; max-height: 72px; }",
        ".rt.first { border-color: #59d0e0; box-shadow: inset 3px 0 #59d0e0; } .rt b { font-weight: 400; font-size: 26px; font-variant-numeric: tabular-nums; white-space: nowrap; } .rt .l { min-width: 0; } .rt .l div { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .rt .l small { display: block; font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .rt .j { font-size: 14px; white-space: nowrap; }",
        ".rts .note { font-size: 12px; color: var(--dim); flex: none; } :host(.short) .rt b { font-size: 20px; } :host(.short) .rt { padding: 4px 10px; }",
        ".trk { position: relative; flex: 1; }",
        // The road drawn as the map draws the route: its colour, a dark edge, a soft halo.
        // Igor's cyan, flat: the same colour as the guidance arrow, the phone and the messages.
        ".road { position: absolute; left: 2.5%; right: 3%; top: 28%; height: 8px; margin-top: -4px; border-radius: 4px; overflow: hidden; background: #59d0e0; }",
        ".flow { position: absolute; inset: 0; background: repeating-linear-gradient(90deg, rgba(255,255,255,0) 0 18px, rgba(255,255,255,.28) 18px 26px, rgba(255,255,255,0) 26px 44px); animation: igfl 1s linear infinite; }",
        "@keyframes igfl { from { background-position: 0 0; } to { background-position: -44px 0; } }",
        ".done { display: none; }",
        // The car: « vous êtes ici », a white dot ringed (it stands out from the cyan road).
        ".you { position: absolute; left: 2.5%; top: 28%; width: 18px; height: 18px; transform: translate(-50%, -50%); z-index: 2; pointer-events: none; border-radius: 50%; background: #fff; box-shadow: 0 0 0 2px #121418, 0 0 0 6px rgba(255,255,255,.22); }",
        ".pin { position: absolute; top: 0; bottom: 0; width: 0; transition: left 1s linear, opacity .4s; }",
        ".pin i { position: absolute; left: -14px; top: 28%; margin-top: -14px; width: 28px; height: 28px; border-radius: 50%; color: #08090b; display: grid; place-items: center; font-size: 13px; font-weight: 700; font-style: normal; box-shadow: 0 0 0 3px var(--card, #121418); }",
        ".pin.near i { animation: igpu 1s ease-in-out infinite; } @keyframes igpu { 50% { box-shadow: 0 0 0 3px var(--card, #121418), 0 0 0 9px rgba(229,160,76,.4); } }",
        ".pin div { position: absolute; left: -70px; width: 140px; top: calc(28% + 17px); text-align: center; font-size: 14px; line-height: 1.1; white-space: nowrap; }",
        ".pin div small { display: block; font-size: 12px; color: var(--faint, #6b717a); } .pin.end div { left: auto; right: -14px; text-align: right; } .pin.quiet div { visibility: hidden; }",
        ".resume { position: absolute; left: 12px; right: 12px; top: 12px; z-index: 6; display: flex; align-items: center; gap: 14px; padding: 14px 18px; background: #1f6b3a; border: 1px solid #5cc28f; color: #fff; font: inherit; cursor: pointer; box-shadow: 0 10px 30px rgba(0,0,0,.5); --mdc-icon-size: 34px; text-align: left; }",
        ".resume b { display: block; font-size: 20px; font-weight: 500; } .resume small { display: block; font-size: 13px; opacity: .85; margin-top: 3px; } .resume .rbar { position: absolute; left: 0; bottom: 0; height: 3px; background: #5cc28f; }",
        "[hidden] { display: none !important; }"
      ].join("\n"));
      var wrap = el("div", "wrap", this.shadowRoot);
      var card = this.cardEl = el("ha-card", "view", wrap);
      card.style.position = "relative";
      // « Reprendre le trajet »: offered a minute when the car leaves again soon after a stop.
      this.resumeEl = el("button", "resume", card); this.resumeEl.type = "button"; this.resumeEl.hidden = true;
      icon(this.resumeEl, "mdi:play-circle"); var rt = el("div", "", this.resumeEl); this.resumeB = el("b", "", rt, "Reprendre le trajet"); this.resumeS = el("small", "", rt, "");
      this.resumeBar = el("i", "rbar", this.resumeEl);
      this.resumeEl.addEventListener("click", () => {
        var r = this.config.resume || {};
        if (this._hass && r.button) this._hass.callService("input_button", "press", { entity_id: r.button }).catch(() => {});
        this.resumeEl.hidden = true; this.resumeDone = (this.st(r.entity) || {}).last_changed;
      });
      var hr = el("div", "hr2", card); this.head = el("div", "h", hr); this.aside = el("div", "aside", hr);
      this.body = el("div", "body", card);
      this.tabsEl = el("div", "tabs", card);
      this.tabBtns = {};
      ["radar", "moteur", "conso"].forEach((k) => {
        var b = el("span", "", this.tabsEl, k); this.tabBtns[k] = b;
        b.addEventListener("click", () => { this.manual = { view: k, until: Date.now() + this.tune("override_s", 60) * 1000 }; this.tick(true); });
      });
      var fz = this.frz = el("ha-card", "frz", wrap); fz.hidden = true;
      var fh = el("div", "hr2", fz); el("div", "h", fh, "devant vous"); this.fzAside = el("div", "aside", fh);
      var trk = this.trk = el("div", "trk", fz);
      this.road = el("div", "road", trk); this.flow = el("div", "flow", this.road);
      el("div", "done", trk); el("div", "you", trk);
      this.pins = {}; this.bands = {};
      this.pop = el("div", "fpop", wrap); this.pop.hidden = true;
      this.pop.addEventListener("click", (ev) => { ev.stopPropagation(); this.popTimer(6000); });
      wrap.addEventListener("click", () => this.closePop());
      // Room: under 250 px for the view above (a small head unit, the frieze
      // shown), everything a step smaller; a short card, the frieze too.
      if (window.ResizeObserver) {
        this.ro = new ResizeObserver(() => {
          var vh = this.cardEl.getBoundingClientRect().height, all = this.getBoundingClientRect().height;
          this.classList.toggle("short", vh > 0 && vh < 250);
          this.classList.toggle("tight", all > 0 && all < 420);
        });
        this.ro.observe(this.cardEl); this.ro.observe(this);
      }
      this.samples = []; this.cons = []; this.consN = 0; this.effort = 0; this.calmSince = 0;
      this.timer = setInterval(() => this.tick(), 1000);
    }
    disconnectedCallback() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
    connectedCallback() { super.connectedCallback(); if (this._built && !this.timer) this.timer = setInterval(() => this.tick(), 1000); }
    st(id) { return id && this._hass ? this._hass.states[id] : null; }
    n(id) { var s = this.st(id); if (!s) return null; var v = parseFloat(s.state); return isFinite(v) ? v : null; }
    update() { this.sample(); this.tick(); }
    // One reading of the car (each Home Assistant change, at most twice a second).
    sample() {
      var t = Date.now(), c = this.config, v = this.n(c.speed);
      if (this.lastSample && t - this.lastSample < 450) return;
      this.lastSample = t;
      var sp = { t: t, v: v, load: this.n(c.load), boost: this.boostNow(), rpm: this.n(c.rpm) };
      this.samples.push(sp);
      while (this.samples.length && t - this.samples[0].t > 20000) this.samples.shift();
      // The consumption curve: a point every 10 s, the last 15 minutes.
      var cn = this.n(c.consumption);
      if (cn != null && (!this.consAt || t - this.consAt >= 10000)) { this.consAt = t; this.cons.push(Math.max(0, Math.min(30, cn))); this.consN++; if (this.cons.length > 90) this.cons.shift(); }
      // The effort, smoothed over about six seconds: a gear change (a second
      // of no load) barely moves it; a real pull keeps it up.
      var past = this.samples.find((x) => t - x.t <= 2600 && x.v != null) || null;
      var accel = past && v != null && t > past.t ? ((v - past.v) / 3.6) / ((t - past.t) / 1000) : 0;
      var inst = Math.max(0, Math.min(1, (sp.load || 0) / 100)) * (accel > 0.2 ? 1 : 0.55) * 0.6 + Math.max(0, Math.min(1, accel / 2.5)) * 0.4;
      var dt = this.effortAt ? Math.min(3, (t - this.effortAt) / 1000) : 1;
      this.effortAt = t;
      this.effort += (inst - this.effort) * (1 - Math.exp(-dt / 6));
      this.accel = accel;
      // The highest values, held as on a VU meter: a peak stays hold_peak_s
      // (5 s), then sinks slowly to the value of the moment.
      var rmax = Number(c.rpm_max) || 5000, bmax = Number(c.boost_max) || 2, bnow = this.boostNow();
      this.peakStep("rpm", sp.rpm, rmax, t); this.peakStep("boost", bnow != null ? Math.max(0, bnow) : null, bmax, t);
      this.peakStep("load", sp.load, 100, t); this.peakStep("g", Math.max(0, accel / 9.81), 0.6, t);
      this.lanceStep(v, t);
    }
    peakStep(k, v, scale, t) {
      var P = this.peaks || (this.peaks = {}), p = P[k], hold = this.tune("hold_peak_s", 5) * 1000;
      if (v == null) return;
      if (!p || v >= p.v) { P[k] = { v: v, at: t, last: t }; return; }
      if (t - p.at > hold) p.v = Math.max(v, p.v - scale * 0.25 * (t - p.last) / 1000);
      p.last = t;
    }
    // The rolling start (« départ lancé »): timed from the slowest point before
    // the pull (a toll, a roundabout, a slip road) up to 100 km/h. Lifting off
    // (5 km/h lost) starts it again from there. From a standstill: the 0 → 100.
    lanceStep(v, t) {
      if (v == null) return;
      var L = this.lance || (this.lance = { low: null, top: 0, prev: null });
      if (!L.low || v < L.low.v) { L.low = { v: v, t: t }; L.top = v; }
      else { L.top = Math.max(L.top, v); if (v < L.top - 5) { L.low = { v: v, t: t }; L.top = v; } }
      if (L.low && L.low.v < 90 && L.prev && L.prev.v < 100 && v >= 100) {
        var tc = L.prev.t + (t - L.prev.t) * ((100 - L.prev.v) / Math.max(0.1, v - L.prev.v)), sec = (tc - L.low.t) / 1000;
        if (sec > 2 && sec < 60) {
          this.lanceLast = { from: L.low.v < 3 ? 0 : Math.round(L.low.v), s: sec, at: t };
          try { window.localStorage.setItem("igor-lance", JSON.stringify(this.lanceLast)); } catch (e) { /* no storage */ }
        }
        L.low = { v: v, t: t }; L.top = v;
      }
      L.prev = { v: v, t: t };
    }
    lanceNow(v) {
      var L = this.lance, run = L && L.low && L.low.v <= 85 && v != null && v > L.low.v + 3 && v < 100 && this.sport;
      if (run) return { label: "lancé " + Math.round(L.low.v) + " → " + Math.round(v), val: fr((Date.now() - L.low.t) / 1000, 1) + " s", live: true };
      var last = this.lanceLast;
      if (!last) { try { last = this.lanceLast = JSON.parse(window.localStorage.getItem("igor-lance") || "null"); } catch (e) { last = null; } }
      if (last) return { label: last.from === 0 ? "0 → 100 · dernier" : "lancé " + last.from + " → 100", val: fr(last.s, 1) + " s", live: false };
      return null;
    }
    // The turbo's pressure (bar over the air outside): the `boost` sensor, else
    // worked out here from the manifold's absolute pressure (`map:`, kPa).
    boostNow() {
      var c = this.config, b = this.n(c.boost);
      if (b != null) return b;
      var m = this.n(c.map);
      return m != null && m > 20 ? Math.round((m - 101.3) / 100 * 100) / 100 : null;
    }
    // Is the driver flooring it? Only a real full-throttle pull, as in a
    // sport mode: rolling (over min_kmh), the load near the floor most of the
    // last window_s seconds (a gear change may drop it a moment), and the car
    // gaining speed hard over that window (accel_on m/s², ~2: twice an
    // ordinary start). Revs at a standstill, a brisk start, a small push on
    // the pedal: none opens the engine view. Without a load sensor, only a
    // harder gain does.
    pulling(t) {
      var c = this.samples, win = this.tune("window_s", 3) * 1000, w = c.filter((x) => t - x.t <= win + 300);
      var no = { hit: false, strong: false };
      if (w.length < 4) return no;
      var first = w.find((x) => x.v != null), last = w[w.length - 1];
      if (!first || last.v == null || last.v < this.tune("min_kmh", 15) || last.t <= first.t) return no;
      // The gain measured over most of the window, never over two speed
      // readings a fraction of a second apart (a 2 km/h step there read as a
      // hard pull — the engine view at a roundabout's exit).
      if (last.t - first.t < win * 0.7) return no;
      var vs = w.filter((x) => x.v != null);
      if (vs.length < 3) return no;
      var acc = ((last.v - first.v) / 3.6) / ((last.t - first.t) / 1000), on = this.tune("accel_on", 1.8);
      var loads = w.filter((x) => x.load != null), boosts = w.filter((x) => x.boost != null);
      var floored = loads.length >= 3 ? loads.filter((x) => x.load >= this.tune("load_on", 85)).length / loads.length >= 0.6 : null;
      var boosted = boosts.length >= 3 ? boosts.filter((x) => x.boost >= this.tune("boost_on", 0.8)).length / boosts.length >= 0.6 : null;
      // Load or turbo, whichever the car gives; neither: a harder gain alone.
      var hit = floored === null && boosted === null ? acc >= on * 1.45 : (!!floored || !!boosted) && acc >= on;
      return { hit: hit, strong: hit && acc >= on * 1.5 };
    }
    // The radar: the phone map's (fresh), else the official list around the
    // head unit (rougher: the head unit's position comes a few seconds late).
    radar(t) {
      var c = this.config, a = this.st(c.ahead), parts = a ? String(a.state || "").split("|") : [];
      var seen = carSeen(a), fresh = parts.length >= 4 && t - seen < 15000;
      this.aheadSeen = seen;
      this.mapAlive = fresh;
      // The phone's map silent, the head unit guiding itself (mode dégradé):
      // its own account of the road, rougher.
      var rl = !fresh && window.__igorRelay ? String(window.__igorRelay).split("|") : null;
      this.relayed = !!(rl && rl.length >= 4 && t - Number(rl[0]) < 15000);
      if (this.relayed) { parts = rl; fresh = true; this.aheadSeen = Number(rl[0]); }
      this.aheadParts = fresh ? parts : null;
      if (fresh) {
        if (!parts[3]) return null;
        var r = parts[3].split("~");
        return { d: Number(r[0]), limit: r[1] ? Number(r[1]) : null, what: r[2] || "Radar", noSpeed: r[3] === "1", approx: this.relayed };
      }
      return this.serverRadar(t);
    }
    serverRadar(t) {
      var c = this.config, p = this.st(c.position);
      if (!p || p.attributes.latitude == null || !this._hass.callWS) return null;
      var lat = Number(p.attributes.latitude), lon = Number(p.attributes.longitude);
      if (!this.camAt || t - this.camAt > 60000 || (this.camFrom && gpsDist(this.camFrom, [lon, lat]) > 2000)) {
        this.camAt = t; this.camFrom = [lon, lat];
        this._hass.callWS({ type: "call_service", domain: "nives", service: "car_cameras", return_response: true, service_data: { latitude: lat, longitude: lon, radius_km: 4 } })
          .then((res) => { var r = res && res.response; this.cams = (r && r.cameras) || []; }).catch(() => {});
      }
      var head = Number(p.attributes.course != null ? p.attributes.course : p.attributes.bearing), v = this.n(c.speed) || 0;
      if (!isFinite(head) || v < 15 || !this.cams) return null;
      var reach = v > 90 ? 1200 : 700, best = null;
      this.cams.forEach((q) => {
        var d = gpsDist([lon, lat], [q.lon, q.lat]); if (d > reach) return;
        var b = gpsBearing([lon, lat], [q.lon, q.lat]), off = Math.abs(((b - head + 540) % 360) - 180);
        if (off > 30) return;
        if (!best || d < best.d) best = { d: d, limit: null, what: q.what || "Radar", noSpeed: /feu|passage/i.test(q.what || ""), approx: true };
      });
      return best;
    }
    tick(force) {
      if (!this._hass || !this.body) return;
      var t = Date.now(), c = this.config, v = this.n(c.speed), on = !c.online || (this.st(c.online) || {}).state === "on";
      var rad = this.radar(t);
      // The engine view: opened by a pull, held at least hold_s, closed after
      // calm_s of low effort; not reopened within cooldown_s unless strong.
      var p = this.pulling(t);
      if (!this.sport && p.hit && (!this.sportEnd || t - this.sportEnd > this.tune("cooldown_s", 30) * 1000 || p.strong)) { this.sport = t; this.calmSince = 0; this.why = this.pullWhy(t, v); }
      if (this.sport) {
        if (this.effort < 0.35 && !p.hit) { if (!this.calmSince) this.calmSince = t; } else this.calmSince = 0;
        if (t - this.sport > this.tune("hold_s", 20) * 1000 && this.calmSince && t - this.calmSince > this.tune("calm_s", 8) * 1000) { this.sport = 0; this.sportEnd = t; }
      }
      // Above, what the moment asks (radar > engine > the trip and its
      // consumption, or the parked car); below, the route, whenever guided.
      var offer = this.routesOffer(t);
      var junc = this.junction(t, v); this.junc = junc;
      // The junction first: the way to go is what matters most; then the
      // radar (still on the frieze below); the engine never over either.
      var want = offer ? "routes" : junc ? "voies" : rad && rad.d != null ? "radar" : this.sport && !this.guidedNow() ? "moteur" : !on && (v == null || v < 1) ? "arret" : "conso";
      if (this.manual && t < this.manual.until && want !== "radar") want = this.manual.view; else if (this.manual && t >= this.manual.until) this.manual = null;
      // A calm view stays at least min_view_s; the radar and the engine come at once.
      if (want !== this.view && this.view && want !== "radar" && want !== "moteur" && want !== "routes" && want !== "voies" && this.view !== "radar" && this.view !== "routes" && this.view !== "voies" && !force && t - this.viewAt < this.tune("min_view_s", 8) * 1000) want = this.view;
      if (want !== this.view) { this.view = want; this.viewAt = t; this.fadeTo(); }
      Object.keys(this.tabBtns).forEach((k) => { this.tabBtns[k].className = k === this.view ? (this.manual ? "lock" : "on") : ""; });
      // The views change by themselves (radar, a pull, the trip): no buttons unless `tabs: true`.
      this.tabsEl.hidden = this.config.tabs !== true || this.view === "arret" || this.view === "routes";
      this.lastRad = rad; this.lastV = v;
      // While the old view fades out, it is left as it is.
      if (!this.swapping) this.draw(rad, v);
      this.drawFrieze(t, v);
      this.drawResume(t);
    }
    drawResume(t) {
      var r = this.config.resume, e = this.resumeEl;
      if (!r || !e) return;
      var st = this.st(r.entity), on = !!(st && st.state === "on" && st.last_changed !== this.resumeDone);
      e.hidden = !on;
      if (!on) return;
      var a = st.attributes || {};
      this.resumeS.textContent = [a.precedent_debut ? "parti à " + a.precedent_debut : "", a.precedent_km != null ? a.precedent_km + " km" : "", "les deux trajets seront regroupés"].filter(Boolean).join(" · ");
      var left = Math.max(0, 1 - (t - (Date.parse(st.last_changed) || t)) / 60000);
      this.resumeBar.style.width = Math.round(left * 100) + "%";
    }
    // Why the car pulls, told once at the start: a toll booth just passed
    // (the phone map knows it), a start, an overtaking, a relaunch.
    pullWhy(t, v) {
      var p = this.aheadParts || (this.st(this.config.ahead) ? String(this.st(this.config.ahead).state || "").split("|") : null);
      var pAt = this.aheadParts ? this.aheadSeen : carSeen(this.st(this.config.ahead));
      if (p && p.length >= 5 && t - pAt < 15000) {
        var gone = Math.max(0, (t - pAt) / 1000) * Math.max(0, v || 0) / 3.6;
        if ((p[4] || "").split(";").some((e) => { var q = e.split("~"); return q[0] === "p" && Number(q[1]) - gone <= 80 && Number(q[1]) - gone >= -1500; })) return "sortie de péage";
      }
      var back = this.samples.find((x) => t - x.t <= this.tune("gain_s", 4) * 1000 + 1000 && x.v != null), from = back ? back.v : v;
      if (from == null) return "";
      return from < 15 ? "démarrage" : (v || 0) >= 70 && from >= 55 ? "dépassement" : "relance";
    }
    // A view changing: the old one fades out (0.2 s; the radar, urgent:
    // 0.12 s), then the new one is drawn and fades in (0.25 s).
    // routes: input_text (the phone map's publish_routes, « ms|min~dist~jam~label~toll~zfe;… »),
    // route_choice: input_text — the destination just chosen: its routes shown
    // here, in the middle, one touch to take one (the map takes the first by itself after 25 s).
    routesOffer(t) {
      var c = this.config, st = c.routes && this.st(c.routes), m = st && /^(\d+)\|(.+)$/.exec(String(st.state || ""));
      if (!m || t - Number(m[1]) > 40000) return null;
      var ch = c.route_choice && this.st(c.route_choice), at = ch ? Number(String(ch.state || "").split("|")[0]) : 0;
      if (at > Number(m[1])) return null;
      if (this.routesPicked === m[1]) return null;
      return { at: Number(m[1]), opts: m[2].split(";").filter(Boolean) };
    }
    drawRoutes() {
      var o = this.routesOffer(Date.now()), c = this.config;
      if (!o) return;
      var left = Math.max(0, 25 - Math.round((Date.now() - o.at) / 1000));
      var d = c.destination && this.st(c.destination), nm = d ? (String(d.state || "").split(";")[1] || "").split("|")[0] : "";
      this.head.textContent = "itinéraires" + (nm ? " vers " + nm : "");
      this.aside.textContent = "";
      this.cardEl.style.borderLeft = "3px solid #59d0e0";
      var key = "R" + o.at + "|" + left;
      if (key === this.drawn) return;
      var same = this.drawn && this.drawn.indexOf("R" + o.at + "|") === 0;
      this.drawn = key;
      if (same && this.rtNote) { this.rtNote.textContent = "sans choix, le premier est pris dans " + left + " s"; return; }
      var b = this.body; b.innerHTML = "";
      var w = el("div", "rts", b), list = el("div", "opts", w);
      o.opts.slice(0, 4).forEach((x, i) => {
        var p = x.split("~"), mins = Number(p[0]) || 0, jam = Number(p[2]) || 0;
        var it = el("div", "rt" + (i ? "" : " first"), list);
        el("b", "", it, mins >= 60 ? Math.floor(mins / 60) + " h " + String(mins % 60).padStart(2, "0") : mins + " min");
        var l = el("div", "l", it); el("div", "", l, p[3] || "itinéraire " + (i + 1)); el("small", "", l, [p[1], p[6] ? "péage " + (p[8] === "1" ? "≈ " : "") + Number(p[6]).toFixed(2).replace(".", ",") + " €" : p[4] === "1" ? "péage" : "", p[5] === "1" ? "ZFE" : "", p[7] ? "total " + (p[8] === "1" ? "≈ " : "") + Number(p[7]).toFixed(2).replace(".", ",") + " €" : "", p[9] || ""].filter(Boolean).join(" · "));
        var j = el("span", "j", it, jam ? "+" + jam + " min" : "fluide"); j.style.color = jam ? CAR_WARN : CAR_OK;
        it.addEventListener("click", () => {
          this.routesPicked = String(o.at);
          if (c.route_choice && this._hass) this._hass.callService("input_text", "set_value", { entity_id: c.route_choice, value: Date.now() + "|" + i });
          this.tick(true);
        });
      });
      this.rtNote = el("div", "note", w, "sans choix, le premier est pris dans " + left + " s");
    }
    fadeTo() {
      this.drawn = null;
      if (this.config.motion === false || !this.view) return;
      var fast = this.view === "radar", b = this.body;
      this.swapping = true; b.classList.toggle("fast", fast); b.classList.add("fade");
      clearTimeout(this.swapT);
      this.swapT = setTimeout(() => {
        this.swapping = false; this.drawn = null;
        this.draw(this.lastRad, this.lastV);
        b.classList.remove("fade"); b.classList.remove("fast");
      }, fast ? 120 : 200);
    }
    draw(rad, v) {
      var k = this.view, card = this.cardEl;
      card.style.background = ""; card.style.borderColor = "transparent"; card.style.borderLeft = "";
      if (k !== "voies") { this.head.parentNode.style.display = ""; card.style.padding = ""; if (this.frz) this.frz.style.display = ""; }
      this.aside.textContent = "";
      if (k === "routes") return this.drawRoutes();
      if (k === "radar") return this.drawRadar(rad, v);
      if (k === "voies") return this.drawJunction(this.junc, v);
      if (k === "moteur") return this.drawEngine();
      if (k === "arret") return this.drawStopped();
      return this.drawTrip();
    }
    // A junction ahead (the phone map's publish_turn, fields 10 to 15): the
    // lanes to take and the sign — exit number, road numbers, places — from
    // 1.5 km (800 m in town), as a car's GPS shows it; gone 50 m after.
    // A junction ahead: the phone map's publish_junction (`junction:`), read
    // with the distance carried on at the car's speed. Shown from 1.5 km
    // (800 m in town); gone once the car is in the junction — out of the
    // roundabout for a roundabout. Without `junction:`, the lanes view of
    // publish_turn as before.
    // Guided by the phone (its heartbeat says so): the engine view stays away.
    guidedNow() { var p = this.aheadParts; return !!(p && p[1] === "1"); }
    // The junction's entity: `junction:`, else the car's usual one when it
    // exists (input_text.voiture_jonction) — the view works without a line
    // of YAML to add.
    jxEntity() {
      var c = this.config, h = this._hass;
      if (c.junction) return c.junction;
      return h && h.states["input_text.voiture_jonction"] ? "input_text.voiture_jonction" : null;
    }
    // Held from the moment it shows until the car is through: a message that
    // comes late or not at all for a few seconds never makes it blink off;
    // the distance is then carried on with the car's own speed.
    junction(t, v) {
      var je = this.jxEntity(), J = carJunction(this._hass, je, v, t), H = this.jxHold;
      var jst = this.st(je), jseen = carSeen(jst);
      if (J) { this.jxHold = { J: J, t: t, seen: jseen }; }
      // Held only while the phone says nothing new: a new message from it (a
      // new route, no junction any more) drops the held one at once.
      else if (H && jseen !== H.seen) this.jxHold = null;
      else if (H && t - H.t < 600000) {  // no timer: held until the car is through (10 min at most, a guard)
        var d = H.J.d - Math.max(0, (t - H.t) / 1000) * Math.max(0, v || 0) / 3.6;
        if (d > (H.J.model === "rond_point" ? -100 : -70)) J = Object.assign({}, H.J, { d: d }); else this.jxHold = null;
      } else this.jxHold = null;
      // Shared with the guidance column of this screen: it shows what comes
      // after the junction only while the junction is on screen here.
      window.__igorJx = J ? { J: J, at: t } : null;
      return J;
    }
    drawJunction(J, v) {
      if (!J) return;
      var card = this.cardEl;
      // Mode B: the whole middle — no title, no frieze while it lasts.
      this.head.parentNode.style.display = "none"; card.style.padding = "0"; card.style.borderLeft = "3px solid #59d0e0";
      if (this.frz) this.frz.style.display = "none";
      var key = "jx" + J.raw.replace(/^\d+\|[^|]*\|\d+/, "") + "|" + Math.round(J.d / 10) + "|" + this.body.clientWidth + "x" + this.body.clientHeight;
      if (key === this.drawn) return; this.drawn = key;
      var r = this.body.getBoundingClientRect(), W = Math.max(200, Math.round(r.width)), H = Math.max(150, Math.round(r.height));
      try { this.body.innerHTML = window.igorJunction2(J.model, carJunctionOpts(J, W, H, "nuit")); var sv = this.body.querySelector("svg"); if (sv) sv.style.cssText = "display:block;width:100%;height:100%"; }
      catch (e) { this.body.innerHTML = ""; if (this.config.debug || window.__igorDebug) console.warn("junction view:", e); }
    }
    drawRadar(rad, v) {
      this.head.textContent = "radar";
      if (!rad) { if (this.drawn !== "r0") { this.drawn = "r0"; this.body.innerHTML = ""; el("div", "none", this.body, "aucun radar devant vous"); } return; }
      var lim = rad.limit || this.n(this.config.limit), over = v != null && lim ? v - lim : null;
      // Orange at or under the limit, red above it.
      var lvl = rad.noSpeed || over == null || over <= 0 ? "warn" : "bad";
      var col = { ok: CAR_OK, warn: CAR_WARN, bad: "#e5323b" }[lvl], bg = { ok: "#101a15", warn: "#1c1710", bad: "#200f10" }[lvl];
      this.cardEl.style.background = bg; this.cardEl.style.borderColor = col;
      var reach = (v || 0) > 90 ? 1000 : 500, d = Math.max(0, rad.d);
      var key = "r" + lvl + Math.round(d / 10) + (lim || "") + Math.round(v || 0);
      if (key === this.drawn) return; this.drawn = key;
      var b = this.body; b.innerHTML = "";
      var w = el("div", "rad", b);
      // A red light or a level crossing: the French danger sign itself (A17
      // « feux tricolores », A8 « passage à niveau »), not a speed sign with a word in it.
      if (rad.noSpeed) {
        var pn = /passage|niveau/i.test(rad.what || ""), tri = el("div", "tri", w);
        tri.innerHTML = '<svg viewBox="0 0 120 106"><path d="M60 6 L114 100 L6 100 Z" fill="#fff" stroke="#c8102e" stroke-width="10" stroke-linejoin="round"/>' + (pn
          ? '<g transform="translate(36 52)" fill="#111"><rect x="6" y="6" width="34" height="22" rx="3"/><rect x="0" y="12" width="10" height="16" rx="2"/><rect x="38" y="14" width="10" height="14"/><circle cx="12" cy="32" r="5"/><circle cx="34" cy="32" r="5"/><rect x="-2" y="36" width="52" height="3"/></g>'
          : '<g transform="translate(51 38)"><rect width="18" height="48" rx="5" fill="#111"/><circle cx="9" cy="10" r="5" fill="#e5323b"/><circle cx="9" cy="24" r="5" fill="#f4c542"/><circle cx="9" cy="38" r="5" fill="#2fbf71"/></g>') + "</svg>";
      } else el("div", "sign" + (!lim ? " nos" : ""), w, lim ? String(lim) : "?");
      el("div", "rk", w, (rad.what || "radar") + (rad.approx ? " · environ" : "")).style.color = col;
      el("div", "rd", w, (rad.approx ? "≈ " : "") + gpsMetres(d));
      var bar = el("div", "rb", w), fill = el("i", "", bar); fill.style.width = Math.round(Math.max(0, Math.min(1, 1 - d / reach)) * 100) + "%"; fill.style.background = col;
      var msg = rad.noSpeed ? (/passage|niveau/i.test(rad.what || "") ? "ne vous engagez pas si ça sonne" : "arrêtez-vous au rouge") : over == null ? (v != null ? Math.round(v) + " km/h" : "") : over <= 0 ? Math.round(v) + " km/h · vitesse conforme" : Math.round(v) + " km/h · ralentissez de " + Math.round(over) + " km/h";
      el("div", "rs", w, msg).style.color = col;
      if (rad.approx) el("div", "rn", w, "sans téléphone : position de l'autoradio, moins précise");
    }
    drawEngine() {
      var c = this.config, rpm = this.n(c.rpm), max = Number(c.rpm_max) || 5000, warn = Number(c.rpm_warn) || 3500, bad = Number(c.rpm_bad) || 4300;
      var card = this.cardEl; card.style.borderColor = "transparent"; card.style.borderLeft = "3px solid " + CAR_WARN; card.style.background = "linear-gradient(90deg, #1c1710, transparent 60%)";
      this.head.textContent = "accélération" + (this.why ? " · " + this.why : "");
      var secs = this.sport ? Math.round((Date.now() - this.sport) / 1000) : 0;
      this.aside.textContent = secs ? "depuis " + secs + " s" : "";
      var a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, f = (x) => a0 + Math.max(0, Math.min(1, x / max)) * (a1 - a0), pk = this.peaks || {};
      var col = rpm == null ? "#4b5159" : rpm >= bad ? "#e5323b" : rpm >= warn ? CAR_WARN : CAR_OK;
      var svg = '<svg viewBox="0 0 200 170"><path d="' + carArc(100, 100, 80, a0, a1) + '" stroke="rgba(255,255,255,.08)" stroke-width="16" fill="none"/>' +
        '<path d="' + carArc(100, 100, 80, f(warn), f(bad)) + '" stroke="' + CAR_WARN + '" stroke-opacity=".25" stroke-width="16" fill="none"/><path d="' + carArc(100, 100, 80, f(bad), a1) + '" stroke="#e5323b" stroke-opacity=".25" stroke-width="16" fill="none"/>' +
        (rpm ? '<path d="' + carArc(100, 100, 80, a0, f(rpm)) + '" stroke="' + col + '" stroke-width="16" fill="none"/>' : "") +
        (pk.rpm ? '<line x1="' + (100 + 68 * Math.cos(f(pk.rpm.v))).toFixed(1) + '" y1="' + (100 + 68 * Math.sin(f(pk.rpm.v))).toFixed(1) + '" x2="' + (100 + 93 * Math.cos(f(pk.rpm.v))).toFixed(1) + '" y2="' + (100 + 93 * Math.sin(f(pk.rpm.v))).toFixed(1) + '" stroke="#e5323b" stroke-width="4"/>' : "") +
        '<text x="100" y="104" text-anchor="middle" fill="#e8e4dc" font-size="40" font-family="inherit">' + (rpm == null ? "—" : Math.round(rpm)) + '</text><text x="100" y="128" text-anchor="middle" fill="#8a9099" font-size="13">tr/min</text></svg>';
      var adv = this.st(c.advice), advTxt = adv && !/^(aucun|unknown|unavailable)$/i.test(adv.state) ? "▲ " + adv.state : "";
      var g = Math.max(0, (this.accel || 0) / 9.81), boost = this.boostNow(), load = this.n(c.load), d = this.tripData() || {};
      if (boost != null) boost = Math.max(0, boost);
      var bm = Number(c.boost_max) || 2;
      // The peaks: the red marks on the bars only (their figures were noise).
      var bars = [["turbo", boost != null ? fr(boost, 1) + " bar" : "—", boost != null ? boost / bm : 0, pk.boost ? pk.boost.v / bm : null],
        ["charge", load != null ? Math.round(load) + " %" : "—", load != null ? load / 100 : 0, pk.load ? pk.load.v / 100 : null],
        ["accélération", g > 0.02 ? fr(g, 2) + " g" : "—", g / 0.6, pk.g ? pk.g.v / 0.6 : null]];
      // 0 → 100 (or the launch running): a chip under the dial, on one line.
      var ln = this.lanceNow(this.n(c.speed)), t100 = ln ? ln : d.t0_100 ? { label: "0 → 100", val: fr(Number(d.t0_100), 1) + " s", live: false } : null;
      if (t100) t100.label = t100.label.replace(" · dernier", "");
      var foot = [["moteur", this.n(c.coolant) != null ? Math.round(this.n(c.coolant)) + " °C" : "—", CAR_OK], ["admission", this.n(c.intake) != null ? Math.round(this.n(c.intake)) + " °C" : "—", CAR_BLUE]];
      var key = "e" + Math.round((rpm || 0) / 25) + advTxt + bars.map((r) => r[1] + Math.round((r[3] || 0) * 50)).join() + foot.map((r) => r[0] + r[1]).join() + (t100 ? t100.label + t100.val : "") + (pk.rpm ? Math.round(pk.rpm.v / 25) : "");
      if (key === this.drawn) return; this.drawn = key;
      var b = this.body; b.innerHTML = "";
      var w = el("div", "eng", b), dl = el("div", "dial", w); dl.innerHTML = svg; el("div", "adv", dl, advTxt);
      if (t100 && !advTxt) { var ch = el("div", "t100" + (t100.live ? " live" : ""), dl); el("span", "", ch, t100.label); el("b", "", ch, t100.val); }
      var right = el("div", "", w), bs = el("div", "bars", right);
      bars.forEach((r) => {
        var x = el("div", "", bs), l = el("div", "l", x); el("span", "", l, r[0]); var bb = el("b", "", l, r[1]); bb.style.color = CAR_WARN;
        var gg = el("div", "g", x), i = el("i", "", gg); i.style.width = Math.round(Math.max(0, Math.min(1, r[2])) * 100) + "%"; i.style.background = CAR_WARN;
        if (r[3] != null) { var pm = el("u", "", gg); pm.style.left = (Math.max(0, Math.min(1, r[3])) * 100).toFixed(1) + "%"; }
      });
      var ef = el("div", "ef", right);
      foot.forEach((r) => { var x = el("div", "", ef); el("span", "", x, r[0]); el("b", "", x, r[1]).style.color = r[2]; });
    }
    tripData() { var tr = this.config.trip, s = tr && this.st(tr.entity); return s ? (tr.attribute ? s.attributes[tr.attribute] : s.attributes) || null : null; }
    drawTrip() {
      var d = this.tripData() || {}, price = this.n(this.config.price), now = this.n(this.config.consumption);
      var cost = d.fuel_l != null && price != null ? d.fuel_l * price : null, eco = Number(d.eco_score);
      this.cardEl.style.borderLeft = "3px solid " + CAR_OK;
      var style = !isFinite(eco) ? "" : eco >= 80 ? " · conduite souple" : eco >= 60 ? " · conduite dynamique" : " · conduite sportive";
      this.head.textContent = (d.active ? "trajet en cours" : "dernier trajet") + style;
      this.aside.textContent = d.start ? "parti à " + hhmm(new Date(Number(d.start))) + (d.duration_min != null ? " · " + Math.round(d.duration_min) + " min" : "") : "";
      var key = "t" + JSON.stringify(d) + this.consN + "|" + (now != null ? Math.round(now * 10) : "");
      if (key === this.drawn) return; this.drawn = key;
      var b = this.body; b.innerHTML = "";
      var w = el("div", "trip", b), k = el("div", "kpi", w);
      // No average L/100 up there: the live consumption is right below, with its curve.
      [["distance", d.distance_km != null ? fr(Number(d.distance_km), 1) : "—", "km", ""],
       ["coût", cost != null ? fr(cost, 2) : "—", "€", ""], ["éco", isFinite(eco) ? String(Math.round(eco)) : "—", "/100", eco >= 80 ? "ok" : eco >= 60 ? "warn" : "bad"]].forEach((x) => {
        var cell = el("div", "", k); el("span", "", cell, x[0]); var bb = el("b", x[3], cell, x[1] + " "); el("small", "", bb, x[2]);
      });
      var gh = el("div", "gh", w), mins = Math.round(this.cons.length / 6);
      el("div", "h", gh, this.cons.length >= 90 ? "consommation · 15 dernières minutes" : mins >= 1 ? "consommation · depuis " + mins + " min" : "consommation");
      var ga = el("div", "aside", gh); if (now != null) { ga.appendChild(document.createTextNode("maintenant ")); el("b", "", ga, fr(Math.min(now, 30), 1) + " L/100"); }
      var sp = el("div", "spark", w), v = this.cons.slice();
      if (v.length > 2) {
        // A fixed scale (0 to 12 L/100 at least): a steady drive draws a calm
        // line, a pull stands out; the trip's average dashed across.
        var mx = Math.max(12, Math.ceil(Math.max.apply(null, v))), W = 900, H = 130, y = (q) => (H - 2 - q / mx * (H - 8)).toFixed(1);
        var pts = v.map((q, i) => (i / (v.length - 1) * W).toFixed(1) + "," + y(q)).join(" "), last = W;
        var avg = Number(d.l100), svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">';
        if (isFinite(avg) && avg > 0) svg += '<line x1="0" x2="' + W + '" y1="' + y(avg) + '" y2="' + y(avg) + '" stroke="' + CAR_OK + '" stroke-dasharray="4 6" opacity=".5" vector-effect="non-scaling-stroke"/>';
        svg += '<polygon points="0,' + H + " " + pts + " " + last + "," + H + '" fill="' + CAR_OK + '" opacity=".12"/><polyline points="' + pts + '" fill="none" stroke="' + CAR_OK + '" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
        sp.innerHTML = svg;
      } else el("div", "", sp, "la courbe se dessine en roulant").style.cssText = "color:var(--dim);font-size:13px;padding-top:20px";
      var ft = el("div", "foot", w);
      if (isFinite(Number(d.l100))) el("span", "ok", ft, "- - moyenne " + fr(Number(d.l100), 1) + " L/100");
      if (d.fuel_l != null) el("span", "", ft, fr(Number(d.fuel_l), 1) + " L consommés");
      if (d.harsh_accel) el("span", "", ft, d.harsh_accel + " accélération" + (d.harsh_accel > 1 ? "s" : "") + " forte" + (d.harsh_accel > 1 ? "s" : ""));
      if (d.harsh_brake) el("span", "", ft, d.harsh_brake + " freinage" + (d.harsh_brake > 1 ? "s" : "") + " fort" + (d.harsh_brake > 1 ? "s" : ""));
    }
    // The frieze under the view, whenever the phone map guides: the next
    // 30 km (or what is left), « vous » fixed on the left and the road
    // coming to it. Between two messages from the map (2 to 8 s), the
    // distances are carried on with the speed, so the points glide.
    drawFrieze(t, v) {
      var p = this.aheadParts, guided = !!(p && p[1] === "1");
      // In: it rises from below; out: it sinks and fades, then leaves its room.
      var fz = this.frz, anim = this.config.motion !== false;
      if (guided && fz.hidden) { fz.hidden = false; clearTimeout(this.frzT); if (anim) { fz.classList.add("off"); void fz.offsetWidth; fz.classList.remove("off"); } }
      else if (guided) { clearTimeout(this.frzT); this.frzT = null; fz.classList.remove("off"); }
      else if (!fz.hidden && !this.frzT) { if (anim) { fz.classList.add("off"); this.frzT = setTimeout(() => { fz.hidden = true; fz.classList.remove("off"); this.frzT = null; }, 350); } else fz.hidden = true; }
      if (!guided) { this.flowSpeed = null; return; }
      var at = this.aheadSeen || t, gone = Math.max(0, Math.min(12, (t - at) / 1000)) * Math.max(0, v || 0) / 3.6;
      var left = Math.max(0, (Number(p[2]) || 0) - gone), span = Math.max(500, Math.min(left, 30000));
      var YOU = 2.5, END = 97, X = (d) => YOU + Math.max(0, Math.min(1, d / span)) * (END - YOU), R = (d) => Math.max(0, Math.min(100, d / span * 100));
      // The header: what is left, when the end is in the frieze.
      var tn = this.st(this.config.turn), g = tn ? String(tn.state || "").split("|") : [];
      if (this.relayed) carSetText(this.fzAside, "radars : liste officielle · sans stations");
      else {
        var aw0 = p[7] ? p[7].split("~") : null, awt = aw0 && aw0[0] !== "" ? aw0[0] + " °C" + (aw0[1] ? " " + aw0[1].toLowerCase() : "") : "";
        // No junction entity in the house: said here, not left silent.
        if (!this.jxEntity()) { carSetText(this.fzAside, "vue des jonctions : entité input_text.voiture_jonction absente (voiture_telephone.yaml)", 6000); }
        else
        // Rounded so it changes rarely (the line scrolls when too long).
        carSetText(this.fzAside, left <= 30000 ? [gpsMetres(Math.round(left / 100) * 100), g[6] ? g[6] + " min" : "", g[4] ? "arrivée " + g[4] : "", awt].filter(Boolean).join(" · ") : ["les 30 prochains km", g[4] ? "arrivée " + g[4] : "", awt].filter(Boolean).join(" · "), 6000);
      }
      // The dashes run with the car (stopped: still).
      var kmh = Math.max(0, v || 0), sp = kmh < 3 ? 0 : Math.round(kmh / 10);
      if (sp !== this.flowSpeed) { this.flowSpeed = sp; this.flow.style.animationPlayState = sp ? "running" : "paused"; if (sp) this.flow.style.animationDuration = (44 / (20 + kmh * 0.9)).toFixed(2) + "s"; }
      var ev = (p[4] || "").split(";").filter(Boolean).map((e) => { var q = e.split("~"); return { t: q[0], d: Number(q[1]) - gone, l: q[2] || "", len: Number(q[3]) || 0, lvl: Number(q[4]) || 2, q3: q[3] || "", q4: q[4] || "" }; });
      this.arrWx = p[7] ? p[7].split("~") : null;
      // The road's colours: blue, orange where it slows, red where it jams.
      // Faded in and out as on the map (the route turns orange, red, and back).
      var stops = [], bg = "#59d0e0", B = "#59d0e0";
      ev.filter((e) => e.t === "j" && e.d + e.len > 0 && e.d < span).forEach((e) => { var a = R(e.d), z = R(e.d + Math.max(e.len, span / 60)), c = e.lvl === 2 ? "#e5323b" : "#f08c1a", f = Math.min(2, (z - a) / 3); stops.push(B + " " + Math.max(0, a - f).toFixed(1) + "%", c + " " + a.toFixed(1) + "%", c + " " + z.toFixed(1) + "%", B + " " + Math.min(100, z + f).toFixed(1) + "%"); });
      bg = stops.length ? "linear-gradient(90deg, " + B + " 0%, " + stops.join(", ") + ", " + B + " 100%)" : B;
      if (bg !== this.roadBg) { this.roadBg = bg; this.road.style.background = bg; }
      // The points: kept from one second to the next (by kind and label), so they glide.
      var LOOK = { c: ["📷", CAR_WARN], f: ["⛽", CAR_OK], j: ["!", "#e5823b"], p: ["€", "#c792ea"], w: ["☂", "#6cc4f5"] };
      // Weather bands under the road (rain dotted blue, snow white, ice cyan, fog grey, storm violet, wind orange).
      var seenB = {};
      ev.filter((e) => e.t === "w" && e.d + e.len > 0 && e.d < span).forEach((e) => {
        var id = e.q4 + "|" + e.l, k = GPS_WX[e.q4] || GPS_WX.rain, b = this.bands[id] || (this.bands[id] = el("div", "wb", this.trk));
        seenB[id] = 1;
        var x0 = X(Math.max(e.d, 0)), x1 = X(Math.min(span, e.d + Math.max(e.len, span / 60)));
        b.style.left = x0.toFixed(2) + "%"; b.style.width = Math.max(1, x1 - x0).toFixed(2) + "%"; b.style.background = k[2];
      });
      Object.keys(this.bands).forEach((id) => { if (!seenB[id]) { this.bands[id].remove(); delete this.bands[id]; } });
      var list = ev.filter((e) => e.d > -150 && e.d <= span && LOOK[e.t]).map((e) => {
        // Under the dots, only the stations' prices: names, distances, « ralenti »
        // made the frieze unreadable as soon as the points crowded.
        var pr = e.t === "f" ? (e.l.match(/\d+,\d+/) || [])[0] : null;
        var wk = e.t === "w" ? GPS_WX[e.q4] || GPS_WX.rain : null;
        return { id: e.t + "|" + e.l, t: e.t, d: e.d, ev: e, lab: pr ? pr + " €" : wk ? e.l.toLowerCase() : "", sub: "", look: wk ? [wk[0], wk[1]] : e.t === "j" && e.lvl === 2 ? ["!", "#e5323b"] : LOOK[e.t] };
      });
      if (left <= 30000) list.push({ id: "dest", t: "dest", d: left, lab: "", sub: "", look: ["⚑", "#e8e4dc"] });
      else list.push({ id: "more", t: "more", d: span, lab: "", sub: "", look: ["›", "#8a9099"] });
      var seen = {}, lastX = -100;
      list.sort((a, b) => a.d - b.d).forEach((q) => {
        var id = q.id; while (seen[id]) id += "'"; seen[id] = 1;
        var e = this.pins[id];
        if (!e) {
          e = this.pins[id] = el("div", "pin", this.trk); e.style.transition = "none"; e.style.left = X(Math.max(q.d, 0)) + "%";
          e._i = el("i", "", e); e._t = el("div", "", e); e._b = el("span", "", e._t); e._s = el("small", "", e._t);
          var pid = id;
          e._i.addEventListener("click", (ev) => { ev.stopPropagation(); this.openPop(pid); });
          void e.offsetWidth; e.style.transition = "";
        }
        var x = X(Math.max(q.d, 0));
        e._q = q; e._x = x;
        e.style.left = x.toFixed(2) + "%"; e.style.opacity = q.d < 0 ? "0" : "1";
        e._i.textContent = q.look[0]; e._i.style.background = q.look[1];
        e._b.textContent = q.lab; e._b.style.color = q.look[1]; e._s.textContent = q.sub;
        // Close to the next one: its label gives way (the dot stays).
        var near = (q.t === "c" && q.d < 1500) || (q.t !== "dest" && q.t !== "more" && q.d < 400);
        // Two prices too close: the farther one gives way (its dot stays).
        var quiet = !!q.lab && x - lastX < 11;
        e.className = "pin" + (near ? " near" : "") + (x > 90 ? " end" : "") + (quiet ? " quiet" : "");
        if (q.lab && !quiet) lastX = x;
      });
      Object.keys(this.pins).forEach((id) => { if (!seen[id]) { if (this.popId === id) this.closePop(); this.pins[id].remove(); delete this.pins[id]; } });
      if (this.popId && this.pins[this.popId]) this.pins[this.popId].classList.add("sel");
    }
    // A point's vignette: over it, one at a time (another point closes the
    // first), gone after 6 s (a touch on it keeps it 6 s more, a touch
    // elsewhere closes it).
    closePop() {
      clearTimeout(this.popT); this.popT = null;
      if (this.pop) this.pop.hidden = true;
      if (this.popId && this.pins[this.popId]) this.pins[this.popId].classList.remove("sel");
      this.popId = null;
    }
    popTimer(ms) {
      clearTimeout(this.popT);
      var bar = this.pop.querySelector(".tm i");
      if (bar) { bar.style.transition = "none"; bar.style.width = "100%"; void bar.offsetWidth; bar.style.transition = "width " + ms + "ms linear"; bar.style.width = "0%"; }
      this.popT = setTimeout(() => this.closePop(), ms);
    }
    openPop(id) {
      var pin = this.pins[id], q = pin && pin._q;
      if (!q) return;
      if (this.popId === id && !this.pop.hidden) { this.closePop(); return; }
      this.closePop();
      this.popId = id; pin.classList.add("sel");
      var P = this.pop, e = q.ev || {}, v = this.n(this.config.speed) || 0, color = q.look[1];
      P.innerHTML = ""; P.style.setProperty("--pc", color);
      var mins = (m) => { var s = m / Math.max(v / 3.6, 8); return s < 90 ? "dans " + Math.max(1, Math.round(s / 60)) + " min" : "vers " + hhmm(new Date(Date.now() + s * 1000)); };
      var head = (title, sub, right, rsub) => {
        var t = el("div", "pt", P), ic = el("i", "", t, q.look[0]); ic.style.background = color;
        var m = el("div", "", t); el("b", "", m, title); if (sub) el("small", "", m, sub);
        var r = el("div", "r", t, right || ""); if (rsub) el("small", "", r, rsub);
      };
      // Each line on one line: its pictogram, its name, its value (a long one scrolls).
      var long = [], kv = el("div", "kv"), row = (k, val, cls, ic) => { var a = el("span", "ki", kv); if (ic) icon(a, ic); el("span", "", kv, k); var b = el("b", "", kv, val); if (cls) b.style.color = cls; long.push(b); };
      var dist = q.d > 0 ? gpsMetres(q.d) : "ici";
      if (q.t === "f") {
        var nm = e.l.replace(/\s*\d+,\d+\s*$/, "") || "Station";
        head(nm, "", dist, q.d > 0 ? mins(q.d) : "");
        var wait = el("div", "kv", P); el("span", "", wait, ""); el("span", "", wait, "prix…");
        var ll = String(e.q3 || "").split(",").map(Number);
        if (ll.length === 2 && isFinite(ll[0]) && this._hass && this._hass.callWS) {
          this._hass.callWS({ type: "call_service", domain: "nives", service: "car_fuel", return_response: true, service_data: { latitude: ll[0], longitude: ll[1], radius_km: 1 } })
            .then((res) => {
              if (this.popId !== id) return;
              var st = null, bd = 400;
              ((res && res.response && res.response.stations) || []).forEach((s0) => { var dd = gpsDist([s0.lon, s0.lat], [ll[1], ll[0]]); if (dd < bd) { bd = dd; st = s0; } });
              wait.remove();
              var hd = P.querySelector(".pt > div");
              if (st && (st.address || st.city) && hd && !hd.querySelector("small")) el("small", "", hd, [st.address, st.city].filter(Boolean).join(" · "));
              var k2 = el("div", "kv"); P.insertBefore(k2, P.querySelector(".tm"));
              GPS_FUELS.forEach((fu) => {
                var pr = st && (st.prices || {})[fu[0]], ru = st && (st.rupture || {})[fu[0]];
                k2.appendChild(fuelIcon(fu[0], fu[1])); el("span", "", k2, fu[1]);
                var b = el("b", "", k2, pr != null ? Number(pr).toFixed(3).replace(".", ",") + " €" : ru ? "rupture" : "n/a");
                b.style.color = pr != null ? (fu[0] === "gazole" ? CAR_OK : "") : ru ? CAR_BAD : "var(--dim)";
              });
            }).catch(() => { wait.lastChild.textContent = "prix indisponibles"; });
        }
      } else if (q.t === "c") {
        head(e.l || "Radar", "", dist, q.d > 0 ? mins(q.d) : "");
        var lim = (e.l.match(/\d{2,3}/) || [])[0];
        if (lim) row("Limite", lim + " km/h", "", "mdi:speedometer");
        row("Vous", Math.round(v) + " km/h", lim && v > Number(lim) ? CAR_WARN : "", "mdi:car");
      } else if (q.t === "j") {
        head(e.lvl === 2 ? "Bouchon" : "Ralentissement", e.l, dist, q.d > 0 ? mins(q.d) : "");
        if (e.len) row("Longueur", gpsMetres(e.len), "", "mdi:arrow-expand-horizontal");
        if (/\+\d+/.test(e.l)) row("Retard", e.l, CAR_BAD, "mdi:clock-alert-outline");
      } else if (q.t === "p") {
        head("Péage", "gare de péage", dist, q.d > 0 ? mins(q.d) : "");
      } else if (q.t === "w") {
        var wk = GPS_WX[e.q4] || GPS_WX.rain;
        head(e.l, "à l'heure où vous y passerez", dist, q.d > 0 ? mins(q.d) : "");
        if (e.len) row("Sur", gpsMetres(e.len), "", "mdi:map-marker-distance");
        row("Conseil", wk[3], CAR_WARN, "mdi:lightbulb-on-outline");
      } else if (q.t === "dest") {
        var tn = this.st(this.config.turn), g = tn ? String(tn.state || "").split("|") : [];
        head("Arrivée", g[4] ? "à " + g[4] : "", dist, g[6] ? g[6] + " min" : "");
        var aw = this.arrWx;
        var WXI = { sunny: "mdi:weather-sunny", "clear-night": "mdi:weather-night", partlycloudy: "mdi:weather-partly-cloudy", cloudy: "mdi:weather-cloudy", rainy: "mdi:weather-rainy", pouring: "mdi:weather-pouring", snowy: "mdi:weather-snowy", "snowy-rainy": "mdi:weather-snowy-rainy", fog: "mdi:weather-fog", lightning: "mdi:weather-lightning", "lightning-rainy": "mdi:weather-lightning-rainy", windy: "mdi:weather-windy", hail: "mdi:weather-hail" };
        if (aw && (aw[0] || aw[1])) row("Météo", [aw[0] ? aw[0] + " °C" : "", aw[1] || ""].filter(Boolean).join(" · "), "", WXI[aw[2]] || "mdi:weather-partly-cloudy");
      } else { this.closePop(); return; }
      if (kv.children.length) P.appendChild(kv);
      var tm = el("div", "tm", P); el("i", "", tm);
      P.hidden = false;
      long.concat([].slice.call(P.querySelectorAll(".pt b, .pt small"))).forEach((n) => carMarquee(n, 4000));
      // Over its point, kept inside the card.
      var wr = P.parentNode.getBoundingClientRect(), pr0 = pin.getBoundingClientRect(), w = P.offsetWidth;
      var left = Math.max(8, Math.min(wr.width - w - 8, pr0.left - wr.left - w / 2));
      P.style.left = left + "px";
      P.style.bottom = (wr.bottom - this.frz.getBoundingClientRect().top + 6) + "px";
      this.popTimer(6000);
    }
    drawStopped() {
      var d = this.tripData() || {}, c = this.config, price = this.n(c.price);
      this.head.textContent = "dernier trajet";
      this.aside.textContent = d.end ? "arrivé à " + hhmm(new Date(Number(d.end))) : "";
      var key = "s" + JSON.stringify(d).length + (this.st(c.next_service) || {}).state;
      if (key === this.drawn) return; this.drawn = key;
      var b = this.body; b.innerHTML = "";
      var w = el("div", "trip", b), k = el("div", "kpi", w), cost = d.fuel_l != null && price != null ? d.fuel_l * price : null;
      [["distance", d.distance_km != null ? fr(Number(d.distance_km), 1) : "—", "km"], ["durée", d.duration_min != null ? String(Math.round(d.duration_min)) : "—", "min"],
       ["conso", d.l100 != null ? fr(Number(d.l100), 1) : "—", "L/100"], ["coût", cost != null ? fr(cost, 2) : "—", "€"]].forEach((x) => { var cell = el("div", "", k); el("span", "", cell, x[0]); var bb = el("b", "", cell, x[1] + " "); el("small", "", bb, x[2]); });
      var ns = this.st(c.next_service);
      if (ns) { var box = el("div", "", w); box.style.cssText = "margin-top:auto;border:1px solid var(--line);padding:12px"; el("div", "", box, "prochaine échéance").style.cssText = "font-size:12px;color:var(--dim)"; var nn = el("div", "", box, (c.next_service_name || "Vidange") + " · " + (isFinite(parseFloat(ns.state)) ? fr(parseFloat(ns.state), 0) + " km" : ns.state)); nn.style.cssText = "font-size:20px;color:" + CAR_OK; }
    }
  }

