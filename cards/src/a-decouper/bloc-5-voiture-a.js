  // ===== the car's dashboard (Route, Moteur, Diagnostic, Carnet) =====
  // Light cards for a weak head unit: plain DOM and small SVG strings, drawn
  // again only when what they show changed, no library.
  var CAR_OK = "#5cc28f", CAR_WARN = "#e5a04c", CAR_BAD = "#e0675f", CAR_BLUE = "#6cc4f5";
  var CAR_HEAD = [
    ":host { display: block; height: 100%; }",
    "ha-card { padding: 10px 12px; }",
    ".h { color: var(--dim); font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; display: flex; align-items: center; gap: 7px; flex: none; margin-bottom: 6px; }",
    ".h::before { content: ''; width: 6px; height: 6px; background: var(--igor-signal, #e5323b); flex: none; }",
    ".ok { color: " + CAR_OK + "; } .warn { color: " + CAR_WARN + "; } .bad { color: " + CAR_BAD + "; }",
    "button.b { background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--dim); font-family: inherit; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; --mdc-icon-size: 24px; min-height: 44px; padding: 6px; }",
    "button.b ha-icon { color: var(--fg); } button.b:active { transform: scale(0.98); }",
    "button.b small { text-transform: none; letter-spacing: 0.04em; color: var(--faint); font-size: 10px; }"
  ].join("\n");
  function carEsc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function carArc(cx, cy, r, a0, a1) {
    var x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    return "M" + x0.toFixed(1) + " " + y0.toFixed(1) + "A" + r + " " + r + " 0 " + (a1 - a0 > Math.PI ? 1 : 0) + " 1 " + x1.toFixed(1) + " " + y1.toFixed(1);
  }
  // An arc gauge as an SVG string: zones faint, the value bright, an optional needle.
  // o: { min, max, v, zones: [[from, color]], w, sweep, needle, ticks }
  function carGauge(o) {
    var S = 200, c = S / 2, w = o.w || 12, r = c - w, sw = o.sweep || 270;
    var a0 = (90 + (360 - sw) / 2) * Math.PI / 180, a1 = a0 + sw * Math.PI / 180;
    var f = function (x) { return a0 + (Math.max(o.min, Math.min(o.max, x)) - o.min) / (o.max - o.min) * (a1 - a0); };
    var z = o.zones && o.zones.length ? o.zones : [[o.min, CAR_OK]], out = "", col = z[0][1];
    z.forEach(function (q, i) {
      var e = i + 1 < z.length ? z[i + 1][0] : o.max;
      out += '<path d="' + carArc(c, c, r, f(q[0]), f(e)) + '" stroke="' + q[1] + '" stroke-opacity=".22" stroke-width="' + w + '" fill="none"/>';
      if (o.v != null && o.v >= q[0]) col = q[1];
    });
    if (o.v != null) out += '<path d="' + carArc(c, c, r, a0, Math.max(a0 + 0.001, f(o.v))) + '" stroke="' + col + '" stroke-width="' + w + '" fill="none"/>';
    (o.ticks || []).forEach(function (t) {
      var a = f(t), r0 = r - w / 2 - 3, r1 = r - w / 2 - 11;
      out += '<line x1="' + (c + r0 * Math.cos(a)).toFixed(1) + '" y1="' + (c + r0 * Math.sin(a)).toFixed(1) + '" x2="' + (c + r1 * Math.cos(a)).toFixed(1) + '" y2="' + (c + r1 * Math.sin(a)).toFixed(1) + '" stroke="#4b5159" stroke-width="2"/>';
    });
    if (o.needle && o.v != null) {
      var an = f(o.v);
      out += '<line x1="' + c + '" y1="' + c + '" x2="' + (c + (r - 4) * Math.cos(an)).toFixed(1) + '" y2="' + (c + (r - 4) * Math.sin(an)).toFixed(1) + '" stroke="var(--fg)" stroke-width="3"/><circle cx="' + c + '" cy="' + c + '" r="6" fill="var(--fg)"/>';
    }
    return { svg: '<svg viewBox="0 0 ' + S + ' ' + S + '" preserveAspectRatio="xMidYMid meet">' + out + "</svg>", color: col };
  }
  function carZones(cfg, min) {
    if (Array.isArray(cfg.zones)) return cfg.zones.map(function (z) { return [Number(z.from != null ? z.from : z[0]), z.color || z[1]]; });
    var z = [[min, cfg.color || CAR_OK]];
    if (cfg.warn != null) z.push([Number(cfg.warn), CAR_WARN]);
    if (cfg.bad != null) z.push([Number(cfg.bad), CAR_BAD]);
    return z;
  }

  // ----- igor-guide-card: the guidance column beside the GPS map -----
  //   type: custom:igor-guide-card
  //   favorites: [Maison, Travail]     # the names of the GPS card's favourites, in its order (two shown)
  // While guided: the next turn, how far, then the arrival (time, km, min).
  // Without a route: « Où allons-nous ? » — search and the favourites, small.
  // It talks to the igor-gps-card of the same page (events on window).
  // ----- igor-guide-card: the guidance, and the GPS's buttons -----
  // Beside the map (same screen): follows the GPS card's events, as before.
  // On a head unit whose map is on another screen (the phone, display_only):
  //   entity: input_text.car_turn          # the GPS card's publish_turn
  //   destination: input_text.car_dest     # where Chercher / Maison / Stop write
  //   position: device_tracker.car         # « near here » for the search
  //   favorites: [ { name: Maison, zone: zone.home }, { name: Travail, location: [48.9, 2.3] } ]
  //   voice: input_text.car_voice          # the GPS card's voice_to: said HERE
  //   announce: input_text.car_announce    # the house's announcements, said here too
  //   mute: input_boolean.car_voice_off    # on: nothing said (the Voix button)
  //   phone: binary_sensor.phone_in_car    # absent: no route offered (Chercher, Maison, Stations, Étape greyed); the block shows where the car is:
  //   address: sensor.headunit_geocoded_location   # the street and the town
  //   announcements: input_boolean.car_announcements # off: Igor says nothing of its own here (« le téléphone ne guide plus… », the house's announcements); the turns still follow `mute`
  //   ahead: input_text.car_ahead          # the map's heartbeat (its publish_ahead): silent 20 s while guided → « guidage interrompu », Waze offered
  //   relay: device_tracker.headunit       # … or the head unit takes the trip over itself (mode dégradé), on its own GPS
  //   relay_speed: sensor.car_speed        # km/h (OBD): the car carried on between two fixes
  //   weather: weather.home                # the weather, at the foot of the block in every state
  //   mode: buttons                        # the row of GPS buttons instead of the guidance
  // ----- the head unit's own guidance (mode dégradé) -----
  // The phone's map gone mid-trip (off its dock, closed, battery out): the
  // head unit takes the same destination and guides by itself — no map drawn,
  // the route asked from Igor (TomTom, as the phone), the car followed on
  // its own GPS (the companion app's device_tracker, a fix every few seconds)
  // and carried on between two fixes with the OBD speed. Distances rounded,
  // « ≈ », the announcements a little earlier. What lies ahead (the official
  // radars along the route, jams, tolls) goes to igor-drive-card's frieze on
  // window.__igorRelay, in publish_ahead's own words.
  // A short entrance for a block that changes (opacity and a few pixels:
  // the head unit's GPU does it alone, no layout). `motion: false` on a card:
  // none at all.
  // A line too long for its box: first a smaller font (down to `min` px),
  // then, still cut, it scrolls to its end and back every `every` ms (the
  // driver reads it whole at a glance). One line, never wrapped.
  function carFit(node, max, min) {
    if (!node) return;
    node.style.fontSize = max + "px";
    var sz = max;
    while (sz > min && node.scrollWidth > node.clientWidth + 1) { sz -= 1; node.style.fontSize = sz + "px"; }
  }
  // When this screen received an entity's current value (its own clock):
  // the phone's messages carry the phone's time, and a head unit's clock is
  // often minutes off — compared with it, a fresh message looked stale.
  function carSeen(st) {
    if (!st) return 0;
    var m = carSeen.m || (carSeen.m = {}), k = st.entity_id || "?", v = String(st.state);
    var e = m[k];
    if (!e || e.v !== v) e = m[k] = { v: v, at: Date.now() };
    return e.at;
  }
  // A text set on a line that scrolls when it does not fit (no smaller font).
  function carSetText(node, txt, every) {
    if (!node || node.__txt === txt) return;
    node.__txt = txt; node.textContent = txt; carMarquee(node, every || 5000);
  }
  function carMarquee(node, every) {
    if (!node) return;
    var span = node.__mq;
    if (!span || span.parentNode !== node || node.childNodes.length !== 1) {
      var txt = node.textContent; node.textContent = "";
      span = node.__mq = document.createElement("span"); span.textContent = txt; span.style.display = "inline-block"; node.appendChild(span);
    }
    if (node.__mqAnim) { node.__mqAnim.cancel(); node.__mqAnim = null; }
    clearTimeout(node.__mqT);
    node.style.textOverflow = "clip";
    if (!node.clientWidth) { node.__mqT = setTimeout(() => carMarquee(node, every), 1000); return; }
    var over = span.offsetWidth - node.clientWidth;
    if (over <= 2 || !span.animate) { node.style.textOverflow = ""; node.style.textAlign = ""; return; }
    // Its start shown first, then it slides to its end and back.
    node.style.textAlign = "left";
    var run = () => {
      if (!node.isConnected) return;
      var ms = Math.max(1600, over * 28);
      node.__mqAnim = span.animate([{ transform: "translateX(0)" }, { transform: "translateX(0)", offset: 0.15 }, { transform: "translateX(" + -over + "px)", offset: 0.55 }, { transform: "translateX(" + -over + "px)", offset: 0.8 }, { transform: "translateX(0)" }], { duration: ms * 2.2, easing: "ease-in-out" });
      node.__mqT = setTimeout(run, ms * 2.2 + (every || 5000));
    };
    node.__mqT = setTimeout(run, 1500);
  }
  function carIn(node, card, dy, ms) {
    if (!node || !node.animate || (card && card.config && card.config.motion === false)) return;
    try { node.animate([{ opacity: 0, transform: "translateY(" + (dy || 0) + "px)" }, { opacity: 1, transform: "none" }], { duration: ms || 250, easing: "ease-out" }); } catch (e) { /* no animation */ }
  }
  class CarRelay {
    constructor(card) { this.card = card; this.R = null; this.spoken = {}; }
    hass() { return this.card._hass; }
    fix() {
      var c = this.card.config, h = this.hass(), p = h && h.states[c.relay];
      if (!p || p.attributes.latitude == null || p.attributes.longitude == null) return null;
      var hd = Number(p.attributes.course != null ? p.attributes.course : p.attributes.bearing);
      return { p: [Number(p.attributes.longitude), Number(p.attributes.latitude)], t: String(p.last_updated || p.last_changed || ""), head: isFinite(hd) ? hd : null, acc: Number(p.attributes.gps_accuracy) || 0 };
    }
    // m/s: the OBD speed (`relay_speed`, km/h), else the tracker's own.
    speed() {
      var c = this.card.config, h = this.hass(), s = c.relay_speed && h && h.states[c.relay_speed], v = s ? parseFloat(s.state) : NaN;
      if (isFinite(v)) return Math.max(0, v / 3.6);
      var p = h && h.states[c.relay], a = p ? Number(p.attributes.speed) : NaN;
      return isFinite(a) ? Math.max(0, a) : 0;
    }
    route(dest) {
      var f = this.fix(), h = this.hass();
      if (!f || !h || !h.callWS) return Promise.resolve(false);
      this.dest = dest; this.busy = true; this.routeAt = Date.now();
      var v = this.speed(), from = f.p;
      if (v > 3 && f.head != null) from = gpsProject(from, f.head, Math.min(80, v * 2));
      return h.callWS({ type: "call_service", domain: "nives", service: "route", return_response: true,
        service_data: Object.assign({ from: [from[1], from[0]], to: [dest.lat, dest.lon], via: (dest.via || []).map((x) => [x.lat, x.lon]), avoid: [], avoid_types: [], route_type: "fastest" },
          v > 2 && f.head != null ? { heading: Math.round(f.head) % 360 } : {}) })
        .then((res) => res && res.response).catch(() => null).then((r) => {
          this.busy = false;
          if (!r || !r.ok || !r.route || !r.route.coords || r.route.coords.length < 2) return false;
          var R0 = r.route, co = R0.coords, cum = [0];
          for (var i = 1; i < co.length; i++) cum.push(cum[i - 1] + gpsDist(co[i - 1], co[i]));
          var at = (ix) => cum[Math.max(0, Math.min(ix, co.length - 1))];
          var steps = (R0.steps || []).map((x) => {
            var s = gpsTomTomStep(x), o = x.loc ? gpsOnLine(x.loc, co) : null;
            s.at = o ? cum[o.seg - 1] + gpsDist(co[o.seg - 1], o.point) : 0; s.m = String(x.maneuver || "");
            return s;
          }).filter((s) => s.m !== "DEPART");
          var tolls = [];
          (R0.tolls || []).forEach((sp) => { tolls.push(at(sp[0])); tolls.push(at(sp[1])); });
          this.R = { co: co, cum: cum, total: cum[cum.length - 1], steps: steps, duration: Number(R0.duration) || 0, delay: Number(R0.delay) || 0,
            jams: (R0.jams || []).map((j) => ({ a: at(j.start), b: at(j.end), level: j.level, delay: j.delay || 0 })), tolls: tolls };
          this.seg = 1; this.fixKey = null; this.fixAlong = 0; this.fixAt = Date.now(); this.off = 0; this.camAlong = null; this.camFrom = null;
          return true;
        });
    }
    // Where the car stands along the route, carried on with the speed
    // between two fixes (at most 10 s: an older fix is not trusted further).
    locate() {
      var R = this.R, f = this.fix();
      if (!R || !f) return null;
      if (f.t !== this.fixKey) {
        this.fixKey = f.t;
        var lo = Math.max(1, this.seg - 30), hi = Math.min(R.co.length, this.seg + 400);
        var o = gpsOnLine(f.p, R.co.slice(lo - 1, hi));
        if (o) o.seg += lo - 1;
        if (!o || o.dist > 150) { var o2 = gpsOnLine(f.p, R.co); if (o2 && (!o || o2.dist < o.dist)) o = o2; }
        if (o) { this.seg = o.seg; this.fixAlong = R.cum[o.seg - 1] + gpsDist(R.co[o.seg - 1], o.point); this.fixAt = Date.now(); }
        // Off the route: two fixes in a row further than 60 m (or the fix's own error).
        this.off = o && o.dist > Math.max(60, f.acc * 1.5) ? this.off + 1 : 0;
      }
      var dt = Math.min(10, (Date.now() - this.fixAt) / 1000);
      this.along = Math.min(R.total, this.fixAlong + this.speed() * dt);
      return this.along;
    }
    guide() {
      var R = this.R, along = this.locate();
      if (!R || along == null) return null;
      var left = Math.max(0, R.total - along), i = -1;
      for (var k = 0; k < R.steps.length; k++) if (R.steps[k].at > along + 8 && !/^ARRIVE/.test(R.steps[k].m)) { i = k; break; }
      var next = i >= 0 ? R.steps[i] : null, nx2 = i >= 0 ? R.steps[i + 1] : null;
      var secs = R.total ? R.duration * left / R.total : 0, dn = next ? next.at - along : left;
      // The same rule as the phone's: the turn shown about 12 s before it, « Continuez » until then.
      if (next && dn <= gpsReveal(this.speed(), 1)) next.huShown = true;
      var hush = !!(next && !next.huShown && this.card.config.turn_reveal !== "avant");
      return { icon: hush ? "mdi:arrow-up" : next ? next.icon : "mdi:flag-checkered", dist: "≈ " + gpsMetres(dn), text: hush ? "Continuez" : next ? (next.short || next.text) : (this.dest.name !== "destination" ? this.dest.name : "Arrivée"),
        then: hush ? "" : nx2 && !/^ARRIVE/.test(nx2.m) && nx2.at - next.at <= 200 ? "puis " + (nx2.short || nx2.text).replace(/^./, (x) => x.toLowerCase()) : next && next.road ? next.road : "",
        eta: hhmm(new Date(Date.now() + secs * 1000)), left: gpsMetres(left), min: Math.max(1, Math.round(secs / 60)), jam: R.delay >= 60 ? Math.round(R.delay / 60) : 0,
        dest: this.dest.name !== "destination" ? this.dest.name : "", relay: true, _i: i, _dn: dn, _next: next, _left: left };
    }
    // The words, a little earlier than the phone's (the fix comes late):
    // « Dans 800 mètres, tournez à droite », then « Tournez à droite ».
    announce(g, say) {
      var v = this.speed();
      if (!g._next) { if (g._left < 60 && !this.spoken.arr) { this.spoken.arr = 1; say("Vous êtes arrivé" + (g.dest ? ", " + g.dest : "")); } return; }
      var far = v > 22 ? 1500 : v > 12 ? 800 : 500, near = Math.max(150, v * 9), dn = g._dn, ph = g._next.short || g._next.text;
      var spoken = (m) => m >= 1000 ? String(Math.round(m / 100) / 10).replace(".", ",") + (m >= 2000 ? " kilomètres" : " kilomètre") : Math.round(m / 100) * 100 + " mètres";
      if (dn <= near) { if (!this.spoken[g._i + "n"]) { this.spoken[g._i + "n"] = 1; this.spoken[g._i + "f"] = 1; say(ph); } }
      else if (dn <= far && !this.spoken[g._i + "f"]) { this.spoken[g._i + "f"] = 1; say("Dans " + spoken(dn) + ", " + ph.replace(/^./, (x) => x.toLowerCase())); }
    }
    // What lies ahead, for the frieze: the official radars along the route
    // (fetched around the car every 8 km), the jams, the tolls.
    ahead() {
      var R = this.R, h = this.hass(), f = this.fix(), along = this.along || 0, left = Math.max(0, R.total - along), v = this.speed();
      if (f && h && h.callWS && (!this.camFrom || gpsDist(this.camFrom, f.p) > 8000) && !this.camBusy) {
        this.camBusy = true; this.camFrom = f.p;
        h.callWS({ type: "call_service", domain: "nives", service: "car_cameras", return_response: true, service_data: { latitude: f.p[1], longitude: f.p[0], radius_km: 20 } })
          .then((res) => {
            var list = (res && res.response && res.response.cameras) || [], out = [];
            list.forEach((q) => { var o = gpsOnLine([q.lon, q.lat], R.co); if (o && o.dist < 40) out.push({ a: R.cum[o.seg - 1] + gpsDist(R.co[o.seg - 1], o.point), what: q.what || "Radar" }); });
            this.camAlong = out.sort((a, b) => a.a - b.a);
          }).catch(() => {}).then(() => { this.camBusy = false; });
      }
      var ev = [], cam = "";
      (this.camAlong || []).forEach((q) => {
        var d = q.a - along; if (d < -20 || d > Math.min(left, 30000)) return;
        ev.push(["c", d, q.what]);
        if (!cam && d >= 0 && d <= (v > 25 ? 1000 : 500)) cam = [Math.round(d), "", String(q.what).replace(/[~;|]/g, " ").slice(0, 24), /feu|passage/i.test(q.what) ? 1 : 0].join("~");
      });
      R.jams.forEach((j) => { if (j.b > along + 30) ev.push(["j", Math.max(0, j.a - along), j.level === 2 ? (j.delay >= 60 ? "+" + Math.round(j.delay / 60) + " min" : "bouchon") : "ralenti", Math.round(j.b - Math.max(j.a, along)), j.level === 2 ? 2 : 1]); });
      R.tolls.forEach((a) => { if (a > along - 1500) ev.push(["p", a - along, "péage"]); });
      ev.sort((a, b) => a[1] - b[1]);
      var evs = ev.slice(0, 6).map((x) => [x[0], Math.round(x[1]), String(x[2]).replace(/[~;|]/g, " ").slice(0, 18)].concat(x.length > 3 ? [x[3], x[4]] : []).join("~")).join(";");
      window.__igorRelay = [Date.now(), 1, Math.round(left), cam, evs].join("|");
    }
    stop() { this.R = null; window.__igorRelay = ""; }
  }

  class IgorGuideCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 2; }
    remote() { return !!this.config.entity; }
    send(detail) {
      if (!this.remote()) { window.dispatchEvent(new CustomEvent("igor-gps-cmd", { detail: detail })); return; }
      var c = this.config, h = this._hass;
      if (!h) return;
      var dest = c.destination;
      if (this.phoneAbsent() && /^(fav|search|fuel|stopover)$/.test(detail.cmd)) return;
      if (detail.cmd === "stop") { if (dest) h.callService("input_text", "set_value", { entity_id: dest, value: "" }); return; }
      if (detail.cmd === "fav") {
        var f = this.favs()[Number(detail.index) || 0], at = this.favAt(f);
        if (at && dest) h.callService("input_text", "set_value", { entity_id: dest, value: at.lat.toFixed(5) + "," + at.lon.toFixed(5) + ";" + String(f.name || "destination").replace(/[;|]/g, " ").slice(0, 60) });
        return;
      }
      if (detail.cmd === "search") { this.openFind("search"); return; }
      if (detail.cmd === "fuel") { this.openFind("fuel"); return; }
      if (detail.cmd === "stopover") { this.openFind("stopover"); return; }
      if (detail.cmd === "voice" && c.mute) h.callService("input_boolean", "toggle", { entity_id: c.mute });
    }
    favs() { var f = this.config.favorites || [{ name: "Maison", zone: "zone.home" }]; return f.map((x) => typeof x === "string" ? { name: x, zone: x === "Maison" ? "zone.home" : null } : x); }
    favAt(f) {
      if (!f) return null;
      var ent = f.zone || f.entity, st = ent && this._hass && this._hass.states[ent];
      if (st && st.attributes.latitude != null) return { lat: Number(st.attributes.latitude), lon: Number(st.attributes.longitude) };
      if (Array.isArray(f.location)) return { lat: Number(f.location[0]), lon: Number(f.location[1]) };
      return null;
    }
    // `phone` says the phone (its map computes the routes) is not there.
    phoneAbsent() { var c = this.config, ph = c.phone && this._hass && this._hass.states[c.phone]; return !!(ph && ph.state !== "on"); }
    // The weather (`weather`), at the foot of the block, whatever it shows.
    drawWx() {
      var c = this.config, h = this._hass, box = this.wxEl, w = c.weather && h && h.states[c.weather];
      if (!box) return;
      box.hidden = !w;
      if (!w) return;
      var key = w.state + "|" + w.attributes.temperature + "|" + w.attributes.wind_speed + "|" + w.attributes.humidity;
      if (key === this.wxKey) return;
      this.wxKey = key;
      box.innerHTML = "";
      var FR = { "clear-night": ["mdi:weather-night", "nuit claire"], cloudy: ["mdi:weather-cloudy", "couvert"], fog: ["mdi:weather-fog", "brouillard"], hail: ["mdi:weather-hail", "grêle"],
        lightning: ["mdi:weather-lightning", "orage"], "lightning-rainy": ["mdi:weather-lightning-rainy", "orage"], partlycloudy: ["mdi:weather-partly-cloudy", "éclaircies"],
        pouring: ["mdi:weather-pouring", "forte pluie"], rainy: ["mdi:weather-rainy", "pluie"], snowy: ["mdi:weather-snowy", "neige"], "snowy-rainy": ["mdi:weather-snowy-rainy", "neige et pluie"],
        sunny: ["mdi:weather-sunny", "soleil"], windy: ["mdi:weather-windy", "vent"], "windy-variant": ["mdi:weather-windy-variant", "vent"], exceptional: ["mdi:alert", "exceptionnel"] };
      var k = FR[w.state] || ["mdi:weather-partly-cloudy", w.state];
      var ic = icon(box, k[0]); ic.style.setProperty("--mdc-icon-size", "30px"); ic.style.color = "var(--fg)";
      var tp = el("div", "", box, w.attributes.temperature != null ? Math.round(w.attributes.temperature) + " °C" : ""); tp.style.cssText = "font-size:24px;white-space:nowrap";
      el("div", "", box, k[1]).style.cssText = "font-size:13px;color:var(--dim);white-space:nowrap";
      var extra = [w.attributes.wind_speed != null ? "vent " + Math.round(w.attributes.wind_speed) + " km/h" : "", w.attributes.humidity != null ? Math.round(w.attributes.humidity) + " %" : ""].filter(Boolean).join(" · ");
      if (extra) { var ex = el("div", "", box, extra); ex.style.cssText = "margin-left:auto;min-width:0;font-size:12px;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis"; }
    }
    // Where the car is: `address` (the head unit's geocoded location sensor:
    // thoroughfare, locality) and `weather` (a weather entity).
    drawPlace() {
      var c = this.config, h = this._hass;
      var ad = c.address && h.states[c.address], a = (ad && ad.attributes) || {};
      var full = ad ? String(ad.state || "") : "", parts = full.split(",").map((x) => x.trim()).filter(Boolean);
      var street = a.thoroughfare || a.Thoroughfare || parts[0] || "";
      var num = a.sub_thoroughfare || a["Sub Thoroughfare"] || "";
      var town = [a.postal_code || a["Postal Code"], a.locality || a.Locality || parts[1]].filter(Boolean).join(" ");
      if (/^(unknown|unavailable)$/.test(full)) { street = ""; town = ""; }
      this.npStreet.textContent = street ? (num && !/^\d/.test(street) ? num + " " : "") + street : "Position inconnue";
      this.npTown.textContent = town;
      this.drawWx();
    }
    // The plate under the guidance: the street from the phone map (fresh),
    // else from the head unit's geocoded location; the town from the latter.
    drawPlate() {
      var pl = this.gPlate, c = this.config, h = this._hass;
      if (!pl || !h) return;
      var a = c.ahead && h.states[c.ahead], p = a ? String(a.state || "").split("|") : [];
      var street = p.length >= 7 && Date.now() - carSeen(a) < 20000 ? p[6] : "";
      var ad = c.address && h.states[c.address], at = (ad && ad.attributes) || {}, full = ad && !/^(unknown|unavailable)$/.test(ad.state) ? String(ad.state) : "";
      if (!street) street = at.thoroughfare || at.Thoroughfare || (full ? full.split(",")[0].trim() : "");
      var town = at.locality || at.Locality || (full ? (full.split(",")[1] || "").trim().replace(/^\d{5}\s*/, "") : "");
      var key = street + "|" + town + "|" + (this.guide && this.guide.clientHeight);
      if (key === this.plateKey) return;
      this.plateKey = key;
      this.gPlateN.textContent = street; this.gPlateT.textContent = town;
      this.gPlateT.parentNode.hidden = !town;
      pl.hidden = !street;
      if (street) requestAnimationFrame(() => { carMarquee(this.gPlateN, 6000); carMarquee(this.gPlateT, 6000); });
      // No room (the block already full): it goes.
      if (street) requestAnimationFrame(() => { if (this.guide && this.guide.scrollHeight > this.guide.clientHeight + 1) pl.hidden = true; });
    }
    guided() { var st = this.config.entity && this._hass && this._hass.states[this.config.entity]; return !!(st && st.state && st.state !== "unknown" && st.state !== "unavailable"); }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { gap: 6px; }",
        ".turn { display: grid; grid-template-columns: 54px minmax(0, 1fr); gap: 10px; align-items: center; --mdc-icon-size: 50px; }",
        ".turn ha-icon { color: #59d0e0; }",
        ".dist { font-size: 30px; line-height: 1; font-variant-numeric: tabular-nums; }",
        ".tx { font-size: 13px; color: var(--fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 3px; }",
        ".then { font-size: 11px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".eta { display: flex; align-items: baseline; gap: 10px; border-top: 1px solid var(--line); padding-top: 7px; margin-top: 2px; }",
        ".eta b { font-weight: 400; font-size: 24px; font-variant-numeric: tabular-nums; } .eta span { font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".row { display: flex; gap: 6px; } .row button.b { flex: 1; min-height: 38px; flex-direction: row; gap: 8px; --mdc-icon-size: 18px; }",
        "button.go { border-color: var(--acc); color: var(--acc); } button.go ha-icon { color: var(--acc); }",
        "button.stop { flex: none !important; padding: 6px 12px; }",
        // The street plate: French blue, a thin white border inside.
        ".plate { display: flex; align-items: center; gap: 10px; margin-top: 10px; min-width: 0; flex: none; } .plate[hidden] { display: none; }",
        ".plate { flex-wrap: wrap; row-gap: 6px; } .plate .pn { background: #1d4b9b; color: #fff; padding: 5px 12px; border-radius: 4px; box-shadow: inset 0 0 0 2px #1d4b9b, inset 0 0 0 3px #fff; font-size: 16px; letter-spacing: .02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 auto; max-width: 100%; box-sizing: border-box; }",
        // The town as its own entry sign: white, a red edge, across the width left.
        ".plate .pt { font-size: 14px; color: #111; background: #fff; padding: 4px 10px; border-radius: 4px; box-shadow: inset 0 0 0 2px #fff, inset 0 0 0 4px #c8102e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1 1 auto; max-width: 100%; box-sizing: border-box; text-align: center; } .plate .pt:empty { display: none; }",
        ".plate .in { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }",
        // big: the head unit's guidance column (remote), the turn in large
        ":host([big]) ha-card { overflow: hidden; } :host([big]) .turn { grid-template-columns: 70px minmax(0, 1fr); gap: 8px; --mdc-icon-size: 66px; } :host([big]) .dist { font-size: 40px; } :host([big]) .tx { font-size: 17px; } :host([big]) .then { font-size: 12px; margin-top: 3px; }",
        ":host([big].short) .turn { grid-template-columns: 52px minmax(0, 1fr); --mdc-icon-size: 48px; } :host([big].short) .dist { font-size: 32px; } :host([big].short) .then { display: none; } :host([big].short) .grid > div:nth-child(n+3) { display: none; } :host([big].short) .grid b { font-size: 20px; }",
        ":host([big]) .grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 4px 10px; border-top: 1px solid var(--line); padding-top: 8px; margin-top: auto; flex: none; }",
        ".grid span { display: block; font-size: 11px; color: var(--dim); } .grid > div { min-width: 0; } .grid b { font-weight: 400; font-size: 24px; font-variant-numeric: tabular-nums; white-space: nowrap; } .grid b.s { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; } .grid .ok { color: " + CAR_OK + "; } .grid .warn { color: " + CAR_WARN + "; }",
        // the buttons row
        ".bar { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; height: 100%; min-height: 64px; background: transparent; }",
        ".bar button.b { flex-direction: column; gap: 4px; font-size: 10px; letter-spacing: .1em; text-transform: uppercase; --mdc-icon-size: 24px; min-height: 0; min-width: 0; height: 100%; padding: 4px 2px; overflow: hidden; } .bar button.b span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
        ":host(.narrow) .bar button.b span { display: none; } :host(.narrow) .bar button.b { --mdc-icon-size: 26px; }",
        ".bar button.b, .bar button.b:disabled { background: #111418; } .bar button.b:disabled { opacity: 1; cursor: default; border-color: var(--line); color: var(--faint); } .bar button.b:disabled ha-icon { color: var(--faint); opacity: .55; } .bar button.b:disabled span { opacity: .55; }",
        ".bar button.waze { border-color: #59d0e0; color: #59d0e0; } .bar button.waze ha-icon { color: #59d0e0; }",
        ".bar button.red { border-color: " + CAR_BAD + "; color: " + CAR_BAD + "; } .bar button.red ha-icon { color: " + CAR_BAD + "; }",
        ".bar button.on { border-color: var(--acc); color: var(--acc); }",
        // the finder (search, stations): over the whole screen
        ".find { position: fixed; inset: 6% 10%; z-index: 2147482000; background: #0d0f12; color: var(--fg); font-family: inherit; border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); display: flex; flex-direction: column; padding: 14px 16px; gap: 10px; box-shadow: 0 0 0 100vmax rgba(0,0,0,.6); }",
        ".find .fh { display: flex; align-items: center; justify-content: space-between; font-size: 12px; letter-spacing: .2em; text-transform: uppercase; color: var(--dim); }",
        ".find form { display: flex; gap: 8px; } .find input { flex: 1; min-width: 0; font: inherit; font-size: 20px; padding: 12px; background: #14171b; color: var(--fg); border: 1px solid var(--acc); border-radius: 3px; }",
        ".find .list { flex: 1; overflow-y: auto; } .find .it { display: flex; gap: 12px; align-items: center; padding: 12px 6px; border-bottom: 1px solid var(--line); cursor: pointer; font-size: 17px; }",
        ".find .it small { display: block; font-size: 13px; color: var(--dim); margin-top: 2px; } .find .it .r { margin-left: auto; color: var(--acc); white-space: nowrap; font-size: 15px; }",
        ".find .note { color: var(--dim); font-size: 14px; padding: 10px 6px; }",
        "[hidden] { display: none !important; }"
      ].join("\n"));
      if (this.config.big) this.setAttribute("big", "");
      var card = el("ha-card", "", this.shadowRoot);
      this.card = card;
      // The row of buttons stands on the page itself, like the dock below it:
      // no card behind it (a grey block around grey buttons).
      if (this.config.mode === "buttons") {
        // No card behind the buttons: the theme's card colour showed grey between them.
        ["--ha-card-background", "--card-background-color", "--ha-card-box-shadow", "--ha-card-border-width"].forEach((v) => card.style.setProperty(v, v.indexOf("width") > 0 ? "0" : v.indexOf("shadow") > 0 ? "none" : "transparent"));
        [["background", "transparent"], ["border", "none"], ["box-shadow", "none"], ["padding", "0"]].forEach((p) => card.style.setProperty(p[0], p[1], "important"));
        this.setAttribute("style", (this.getAttribute("style") || "") + ";background:transparent !important");
        this.buildBar(card); this.buildFind(); return;
      }
      this.idle = el("div", "", card);
      el("div", "h", this.idle, this.config.title || "où allons-nous ?");
      var go = el("button", "b go", this.idle); go.type = "button"; go.style.width = "100%"; go.style.flexDirection = "row"; go.style.minHeight = "40px";
      icon(go, "mdi:magnify"); el("span", "", go, "Chercher une adresse");
      go.addEventListener("click", () => this.send({ cmd: "search" }));
      var favs = el("div", "row", this.idle); favs.style.marginTop = "6px";
      this.favs().slice(0, 2).forEach((f, i) => {
        var b = el("button", "b", favs); b.type = "button";
        icon(b, i === 0 ? "mdi:home" : "mdi:star-outline"); el("span", "", b, f.name);
        b.addEventListener("click", () => this.send({ cmd: "fav", index: i }));
      });
      // big (the head unit): the search in large, the favourites, then the
      // last places chosen here (this screen keeps them).
      if (this.config.big) {
        go.style.minHeight = "56px"; go.style.fontSize = "13px"; go.style.letterSpacing = ".14em";
        favs.style.display = "grid"; favs.style.gridTemplateColumns = "1fr 1fr";
        Array.prototype.forEach.call(favs.children, (b) => { b.style.minHeight = "52px"; });
        this.recentEl = el("div", "", this.idle); this.recentEl.style.marginTop = "8px";
        this.idle.style.display = "flex"; this.idle.style.flexDirection = "column"; this.idle.style.height = "100%";
        this.drawRecent();
      }
      // Guidance cut short (the phone left its dock mid-trip): where it was
      // going, Waze for the rest of the way, or the phone back on the dock.
      this.cut = el("div", "", card); this.cut.hidden = true;
      this.cut.style.cssText = "display:flex;flex-direction:column;height:100%;border-left:3px solid " + CAR_WARN + ";padding-left:10px";
      el("div", "h", this.cut, "guidage interrompu");
      this.cutTo = el("div", "", this.cut); this.cutTo.style.cssText = "font-size:20px;line-height:1.35;margin-top:2px";
      this.cutWhy = el("div", "", this.cut, "Le téléphone a quitté le socle : sa carte ne guide plus."); this.cutWhy.style.cssText = "font-size:13px;color:var(--dim);margin:10px 0";
      var cw = el("button", "b go", this.cut); cw.type = "button"; cw.style.cssText = "width:100%;min-height:56px;flex-direction:row;gap:10px;font-size:13px;letter-spacing:.14em";
      icon(cw, "mdi:waze"); el("span", "", cw, "Continuer avec Waze");
      cw.addEventListener("click", () => this.openWaze());
      el("div", "", this.cut, "⇣ reposez le téléphone : le guidage reprend").style.cssText = "font-size:12px;color:var(--dim);margin-top:8px";
      // No phone, no route: the block says where the car is instead — the
      // street, the town, the weather there (the right column already says
      // the phone is missing, and offers Waze).
      this.noPhone = el("div", "", card); this.noPhone.hidden = true;
      this.noPhone.style.cssText = "display:flex;flex-direction:column;height:100%";
      el("div", "h", this.noPhone, "sur la route");
      this.npStreet = el("div", "", this.noPhone); this.npStreet.style.cssText = "font-size:26px;line-height:1.15;margin-top:4px";
      this.npTown = el("div", "", this.noPhone); this.npTown.style.cssText = "font-size:16px;color:var(--dim);margin-top:6px";
      this.guide = el("div", "", card);
      // Short of room (under 300 px): the guidance block a step smaller.
      if (this.config.big && window.ResizeObserver && !this.roBig) { this.roBig = new ResizeObserver((en) => { var r = en[0] && en[0].contentRect; if (r && r.height) this.classList.toggle("short", r.height < 300); }); this.roBig.observe(this); }
      if (this.remote()) {
        this.guide.style.display = "flex"; this.guide.style.flexDirection = "column"; this.guide.style.flex = "1"; this.guide.style.minHeight = "0";
        var gh = el("div", "", this.guide); gh.style.cssText = "display:flex;justify-content:space-between;align-items:baseline";
        el("div", "h", gh, "guidage");
        this.relayTag = el("span", "", gh, "mode dégradé"); this.relayTag.hidden = true;
        this.relayTag.style.cssText = "font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:" + CAR_WARN + ";border:1px solid " + CAR_WARN + ";padding:2px 6px";
      }
      var t = el("div", "turn", this.guide);
      this.gIcon = icon(t, "mdi:arrow-up");
      var tt = el("div", "", t);
      this.gDist = el("div", "dist", tt); this.gText = el("div", "tx", tt); this.gThen = el("div", "then", tt);
      // Mode dégradé: what the driver should know, and Waze a touch away.
      if (this.remote()) {
        this.relayBox = el("div", "", this.guide); this.relayBox.hidden = true;
        var rn = el("div", "", this.relayBox); rn.style.cssText = "margin-top:10px;font-size:12px;line-height:1.45;color:var(--dim);border:1px dashed #4a3a22;padding:8px 10px";
        el("span", "", rn, "GPS de l'autoradio").style.color = CAR_WARN; rn.appendChild(document.createTextNode(" · annonces un peu plus tôt, distances arrondies"));
        var rw = el("button", "b go", this.relayBox); rw.type = "button"; rw.style.cssText = "width:100%;min-height:46px;flex-direction:row;gap:10px;font-size:12px;letter-spacing:.14em;margin-top:8px";
        icon(rw, "mdi:waze"); el("span", "", rw, "Continuer avec Waze"); rw.addEventListener("click", () => this.openWaze());
        this.toastEl = el("div", "", card); this.toastEl.hidden = true;
        this.toastEl.style.cssText = "position:absolute;left:10px;right:10px;top:10px;z-index:5;background:#101a15;border:1px solid " + CAR_OK + ";color:" + CAR_OK + ";padding:10px 12px;font-size:13px;letter-spacing:.06em;box-shadow:0 8px 30px rgba(0,0,0,.6)";
        card.style.position = "relative";
      }
      if (this.config.big) {
        var gr = el("div", "grid", this.guide);
        var cell = (lab, cls) => { var d = el("div", "", gr); el("span", "", d, lab); return el("b", cls || "", d); };
        this.gEta = cell("arrivée"); this.gLeft = cell("reste", "s"); this.gJam = cell("trafic", "s"); this.gDest = cell("destination", "s");
        // The street the car is on, as its plate (and the town), when the
        // block has room for it; none, it simply is not shown.
        this.gPlate = el("div", "plate", this.guide); this.gPlate.hidden = true;
        // The text inside its own box: it scrolls within the plate's margins, never over its edge.
        this.gPlateN = el("span", "in", el("span", "pn", this.gPlate)); this.gPlateT = el("span", "in", el("span", "pt", this.gPlate));
      } else {
        var e = el("div", "eta", this.guide);
        this.gEta = el("b", "", e); this.gLeft = el("span", "", e);
        var st = el("button", "b stop", e); st.type = "button"; st.style.marginLeft = "auto"; icon(st, "mdi:stop"); st.title = "Arrêter le guidage";
        st.addEventListener("click", () => this.send({ cmd: "stop" }));
      }
      // The weather at the foot, in every state (route, no route, no phone).
      this.wxEl = el("div", "", card);
      this.wxEl.style.cssText = "margin-top:10px;border-top:1px solid var(--line);padding-top:10px;display:flex;align-items:center;gap:12px;flex:none;overflow:hidden";
      this.wxEl.hidden = true;
      card.style.display = "flex"; card.style.flexDirection = "column";
      [this.idle, this.noPhone, this.guide].forEach((x) => { if (x) { x.style.flex = "1"; x.style.minHeight = "0"; } });
      this.buildFind();
      if (!this.remote()) {
        this.onGuide = (ev) => this.show(ev.detail);
        window.addEventListener("igor-gps-guide", this.onGuide);
        this.show(window.__igorGuide || null);
      }
    }
    buildBar(card) {
      if (window.ResizeObserver) { this.ro = new ResizeObserver((en) => { var r = en[0] && en[0].contentRect; if (r && r.width) this.classList.toggle("narrow", r.width < 600); if (r && r.height) this.classList.toggle("short", r.height < 300); }); this.ro.observe(this); }
      var bar = el("div", "bar", card);
      var list = this.config.buttons || ["search", "home", "fuel", "stopover", "voice", "stop"];
      var defs = { search: ["mdi:magnify", "chercher"], home: ["mdi:home", "maison"], work: ["mdi:briefcase", "travail"], fuel: ["mdi:gas-station", "stations"], stopover: ["mdi:flag-checkered", "étape"], voice: ["mdi:volume-high", "voix"], stop: ["mdi:stop", "stop"], waze: ["mdi:waze", "waze"] };
      this.barBtns = {};
      list.forEach((k) => {
        var d = defs[k]; if (!d) return;
        var b = el("button", "b" + (k === "stop" ? " red" : k === "waze" ? " waze" : ""), bar); b.type = "button";
        this.barBtns[k] = b; this.barIcon = this.barIcon || {};
        this.barIcon[k] = icon(b, d[0]); el("span", "", b, d[1]);
        b.addEventListener("click", () => {
          if (k === "home") this.send({ cmd: "fav", index: 0 });
          else if (k === "work") this.send({ cmd: "fav", index: 1 });
          else if (k === "waze") this.openWaze();
          else this.send({ cmd: k });
        });
      });
    }
    // Waze, with the destination under way when there is one (the head
    // unit's companion app opens it: `waze_notify: notify.mobile_app_x`).
    openWaze() {
      var c = this.config, h = this._hass, st = c.destination && h && h.states[c.destination];
      var d = st && /^\s*(-?\d+(\.\d+)?)\s*,\s*(-?\d+(\.\d+)?)/.exec(st.state || "");
      var uri = d ? "https://waze.com/ul?ll=" + d[1] + "," + d[3] + "&navigate=yes" : "https://waze.com/ul";
      if (c.waze_notify && h && !window.__igorLost && h.connected !== false) {
        var svc = String(c.waze_notify).split(".");
        h.callService(svc[0], svc[1], { message: "command_activity", data: { intent_action: "android.intent.action.VIEW", intent_uri: uri, intent_package_name: "com.waze" } });
      } else window.open(uri, "_blank");
    }
    buildFind() {
      var f = this.findEl = el("div", "find", this.shadowRoot); f.hidden = true;
      var h = el("div", "fh", f); this.findTitle = el("span", "", h, "destination");
      var x = el("button", "b", h); x.type = "button"; icon(x, "mdi:close"); x.addEventListener("click", () => { f.hidden = true; });
      this.findForm = el("form", "", f);
      this.findIn = el("input", "", this.findForm); this.findIn.type = "text"; this.findIn.placeholder = "Adresse, ville, lieu…"; this.findIn.setAttribute("enterkeyhint", "search");
      var g = el("button", "b go", this.findForm); g.type = "submit"; icon(g, "mdi:magnify");
      this.findForm.addEventListener("submit", (ev) => { ev.preventDefault(); this.runSearch(this.findIn.value); });
      this.findList = el("div", "list", f);
    }
    near() {
      var p = this.config.position && this._hass && this._hass.states[this.config.position];
      return p && p.attributes.latitude != null ? { latitude: Number(p.attributes.latitude), longitude: Number(p.attributes.longitude) } : {};
    }
    openFind(kind) {
      this.findKind = kind;
      this.findEl.hidden = false;
      this.findList.innerHTML = "";
      this.findForm.hidden = kind === "fuel";
      this.findTitle.textContent = kind === "fuel" ? "stations-service" : kind === "stopover" ? "ajouter une étape" : "où allons-nous ?";
      if (kind === "fuel") this.runFuel();
      else { this.findIn.value = ""; setTimeout(() => this.findIn.focus(), 50); }
    }
    note(t) { this.findList.innerHTML = ""; el("div", "note", this.findList, t); }
    pick(p) {
      var c = this.config, h = this._hass;
      this.findEl.hidden = true;
      if (!h || !p) return;
      var name = String(p.name || "destination").replace(/[;|]/g, " ").slice(0, 60);
      // Guided: a stop on the way (Igor's own service keeps the destination).
      if ((this.findKind === "stopover" || this.findKind === "fuel") && this.guided()) {
        h.callWS({ type: "call_service", domain: "nives", service: "car_stop", return_response: true, service_data: { latitude: p.lat, longitude: p.lon, name: name } }).catch(() => {});
        return;
      }
      if (c.destination) h.callService("input_text", "set_value", { entity_id: c.destination, value: Number(p.lat).toFixed(5) + "," + Number(p.lon).toFixed(5) + ";" + name });
      this.remember({ name: name, sub: p.address || p.city || "", lat: Number(p.lat), lon: Number(p.lon) });
    }
    recents() { try { var v = JSON.parse(window.localStorage.getItem("igor-guide-recent") || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
    remember(p) {
      var l = this.recents().filter((x) => x.name !== p.name).slice(0, 5);
      l.unshift(p);
      try { window.localStorage.setItem("igor-guide-recent", JSON.stringify(l.slice(0, 5))); } catch (e) { /* private mode */ }
      this.drawRecent();
    }
    drawRecent() {
      if (!this.recentEl) return;
      this.recentEl.innerHTML = "";
      this.recents().slice(0, 3).forEach((p) => {
        var r = el("div", "", this.recentEl); r.style.cssText = "display:flex;align-items:center;gap:12px;padding:9px 2px;border-bottom:1px solid var(--line);cursor:pointer";
        var ic = icon(r, "mdi:history"); ic.style.color = "var(--dim)"; ic.style.setProperty("--mdc-icon-size", "18px");
        var t = el("div", "", r); t.style.minWidth = "0"; t.style.flex = "1";
        var n = el("div", "", t, p.name); n.style.cssText = "font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
        if (p.sub) { var sb = el("div", "", t, p.sub); sb.style.cssText = "font-size:12px;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis"; }
        var ar = el("span", "", r, "▸"); ar.style.color = "var(--acc)";
        r.addEventListener("click", () => { this.findKind = "search"; this.pick(p); });
      });
      if (!this.recentEl.children.length) { var hint = el("div", "", this.recentEl, "ou dites « Igor, emmène-moi à la maison »"); hint.style.cssText = "font-size:12px;color:var(--dim);padding:8px 2px"; }
    }
    row(name, sub, right, onClick) {
      var it = el("div", "it", this.findList), l = el("div", "", it);
      el("div", "", l, name); if (sub) el("small", "", l, sub);
      if (right) el("span", "r", it, right);
      it.addEventListener("click", onClick);
    }
    runSearch(q) {
      q = String(q || "").trim(); if (!q || !this._hass) return;
      this.note("recherche…");
      this._hass.callWS({ type: "call_service", domain: "nives", service: "car_search", return_response: true, service_data: Object.assign({ query: q, limit: 8 }, this.near()) })
        .then((res) => {
          var r = (res && res.response) || {}, rows = r.results || [];
          if (!rows.length) { this.note(r.error || "aucun résultat"); return; }
          this.findList.innerHTML = "";
          rows.forEach((p) => this.row(p.name, p.address || "", "▸", () => this.pick(p)));
        }).catch(() => this.note("recherche impossible"));
    }
    // The stations: Igor's list (the detour, the minutes, along the route
    // when guided) with the State's prices beside each, the cheapest first
    // (`fuel_type`: gazole by default). « Plus proche » sorts by the detour.
    runFuel(sort) {
      if (!this._hass) return;
      var c = this.config, ft = this.fuelKind || c.fuel_type || "gazole", here = this.near();
      this.fuelSort = sort || this.fuelSort || (this.guided() ? "trajet" : "prix");
      if (!sort) this.note("stations autour…");
      var ws = (service, data) => this._hass.callWS({ type: "call_service", domain: "nives", service: service, return_response: true, service_data: data })
        .then((r) => (r && r.response) || {}).catch(() => ({}));
      var asks = this.fuelRows && sort ? Promise.resolve(this.fuelRows) : Promise.all([
        ws("car_nearby", Object.assign({ kind: "fuel", count: 12 }, here)),
        here.latitude != null ? ws("car_fuel", { latitude: here.latitude, longitude: here.longitude, radius_km: 15 }) : Promise.resolve({})
      ]).then((both) => {
        var near = both[0].places || [], flux = both[1].stations || [];
        var at = (p, q) => gpsDist([p.lon, p.lat], [q.lon, q.lat]);
        var rows = near.map((p) => {
          var best = null, bd = 150;
          flux.forEach((s) => { var d = at(p, s); if (d < bd) { bd = d; best = s; } });
          return Object.assign({}, p, { prices: best && best.prices || {}, rupture: best && best.rupture || {}, brand: p.brand || (best && best.brand) || "" });
        });
        // Not guided and Igor's list empty (OpenStreetMap asleep): the flux alone.
        if (!rows.length && flux.length && here.latitude != null) rows = flux.map((s) => ({ name: s.brand || s.city || "station", brand: s.brand || "", lat: s.lat, lon: s.lon, city: s.city || "",
          distance_km: Math.round(gpsDist([here.longitude, here.latitude], [s.lon, s.lat]) / 100) / 10, prices: s.prices || {}, rupture: s.rupture || {} }));
        this.fuelRows = rows; this.fuelNote = both[0].error || both[0].note || "";
        return rows;
      });
      asks.then((rows) => {
        if (!rows.length) { this.note(this.fuelNote || "aucune station"); return; }
        rows = rows.map((p) => Object.assign({}, p, { price: (p.prices || {})[ft] != null ? (p.prices || {})[ft] : null, dry: (p.rupture || {})[ft] || null }));
        var cost = (p) => p.detour_min != null ? p.detour_min : p.minutes != null ? p.minutes : (p.distance_km || 99) * 1.5;
        rows = this.fuelSort === "trajet" ? rows.slice() : rows.slice().sort(this.fuelSort === "prix"
          ? (a, b) => (a.price == null) - (b.price == null) || (a.price || 0) - (b.price || 0) || cost(a) - cost(b)
          : (a, b) => cost(a) - cost(b));
        this.findList.innerHTML = "";
        var chips = el("div", "", this.findList); chips.style.cssText = "display:flex;gap:8px;padding:4px 0 8px;flex-wrap:wrap";
        [["trajet", "sur le trajet"], ["proche", "plus proches"], ["prix", "moins chères"]].forEach((x) => {
          if (x[0] === "trajet" && !this.guided()) return;
          var b = el("button", "b" + (this.fuelSort === x[0] ? " go" : ""), chips, x[1]); b.type = "button"; b.style.cssText = "flex:1;min-height:40px;font-size:12px;letter-spacing:.12em;text-transform:uppercase";
          b.addEventListener("click", (ev) => { ev.stopPropagation(); this.runFuel(x[0]); });
        });
        // The fuel: a touch changes it (gazole, SP95-E10, SP95, SP98, E85, GPLc), its pump label beside.
        var fname = (GPS_FUELS.find((x) => x[0] === ft) || GPS_FUELS[0])[1];
        var fb = el("button", "b", chips); fb.type = "button"; fb.style.cssText = "flex:none;min-height:40px;font-size:13px;display:flex;align-items:center;gap:8px;padding:0 12px";
        fb.appendChild(fuelIcon(ft, fname)); fb.appendChild(document.createTextNode(fname + " ▾"));
        fb.addEventListener("click", (ev) => { ev.stopPropagation(); var i = GPS_FUELS.findIndex((x) => x[0] === ft); this.fuelKind = GPS_FUELS[(i + 1) % GPS_FUELS.length][0]; this.runFuel(this.fuelSort); });
        var cheapest = rows.reduce((m, p) => p.price != null && (m == null || p.price < m) ? p.price : m, null);
        rows.forEach((p) => {
          var it = el("div", "it", this.findList), lg = brandLogo(p.brand || p.name || "");
          if (lg) { var im = el("img", "", it); im.src = lg; im.alt = ""; im.style.cssText = "height:22px;max-width:62px;object-fit:contain;background:#f4f1ea;border-radius:3px;padding:3px 5px;flex:none;margin-right:10px"; }
          var l = el("div", "", it); l.style.flex = "1"; l.style.minWidth = "0";
          el("div", "", l, [p.brand, p.name].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · "));
          el("small", "", l, [p.detour_min != null ? "+" + Math.round(p.detour_min) + " min" : p.minutes != null ? p.minutes + " min" : "", p.distance_km != null ? p.distance_km + " km" : "", p.service_area || "", p.city || ""].filter(Boolean).join(" · "));
          var r = el("span", "r", it);
          if (p.price != null) { r.textContent = p.price.toFixed(3).replace(".", ",") + " €"; r.style.fontSize = "20px"; r.style.color = p.price === cheapest ? CAR_OK : "var(--fg)"; }
          else if (p.dry) { r.textContent = "rupture"; r.style.color = CAR_WARN; }
          else { r.textContent = "prix non communiqué"; r.style.color = "var(--dim)"; r.style.fontSize = "13px"; }
          it.addEventListener("click", () => this.pick(p));
        });
      });
    }
    update() {
      var c = this.config, h = this._hass;
      if (!h || !this.card) return;
      if (this.barBtns && this.barBtns.voice && c.mute) {
        var off = h.states[c.mute] && h.states[c.mute].state === "on";
        this.barIcon.voice.setAttribute("icon", off ? "mdi:volume-off" : "mdi:volume-high");
      }
      if (this.barBtns && this.barBtns.stop) this.barBtns.stop.disabled = !this.guided();
      var away = this.phoneAbsent();
      if (this.barBtns) ["search", "home", "work", "fuel", "stopover"].forEach((k) => {
        var b = this.barBtns[k]; if (!b) return;
        b.disabled = away;
      });
      var dKey = away + "|" + (c.destination && h.states[c.destination] ? h.states[c.destination].state : "");
      if (this.remote() && this.noPhone && dKey !== this.wasAway) { this.wasAway = dKey; this.show(this.lastTurn ? this.turnObj : null); }
      if (this.noPhone && !this.noPhone.hidden) this.drawPlace();
      this.drawPlate();
      // A destination chosen here, and no guidance back: the map that
      // computes the route (the phone's) is not running. Said, not silent.
      if (this.remote() && this.idle && c.destination) {
        if (!this.waitEl) { this.waitEl = el("div", "", this.idle); this.waitEl.style.cssText = "margin-top:8px;padding:10px 12px;border:1px dashed " + CAR_WARN + ";color:" + CAR_WARN + ";font-size:13px;line-height:1.4"; }
        var ds = h.states[c.destination], dv = ds ? String(ds.state || "") : "", hasDest = /^-?\d/.test(dv);
        var waiting = hasDest && !this.guided() && Date.now() - (Date.parse(ds.last_changed) || 0) > 6000;
        var ph = c.phone && h.states[c.phone], absent = ph && ph.state !== "on";
        this.waitEl.hidden = !waiting;
        if (waiting) this.waitEl.textContent = "Destination : " + (dv.split(";")[1] || "").split("|")[0] + " — " + (absent
          ? "posez le téléphone sur le socle : c'est sa carte qui calcule l'itinéraire."
          : "la carte du téléphone ne répond pas : ouvrez Igor sur le téléphone (page « tel-carte »).");
        clearTimeout(this.waitTimer);
        if (hasDest && !this.guided()) this.waitTimer = setTimeout(() => this.update(), 7000);
      }
      if (this.remote() && this.guide) {
        var st = h.states[c.entity], v = st ? String(st.state || "") : "";
        if (v === "unknown" || v === "unavailable") v = "";
        if (v !== this.lastTurn) {
          this.lastTurn = v;
          var a = v.split("|");
          this.turnObj = v ? { icon: a[0], dist: a[1], text: a[2], then: a[3], eta: a[4], left: a[5], min: a[6], jam: Number(a[7]) || 0, dest: a[8] } : null;
          this.show(this.turnObj);
        }
      }
      this.drawWx();
      this.hear(c.voice, "voiceSeen");
      this.hear(c.announce, "announceSeen");
      this.offerRoutes();
    }
    // routes: the map's offer of routes (its publish_routes) — chosen here,
    // the answer written to route_choice. Only the guidance card shows it.
    offerRoutes() {
      var c = this.config, st = c.routes && this.config.mode !== "buttons" && this._hass.states[c.routes];
      if (!st || st.state === this.routesSeen) return;
      this.routesSeen = st.state;
      var m = /^(\d+)\|(.+)$/.exec(st.state || "");
      if (!m || Date.now() - Number(m[1]) > 60000) { if (this.findKind === "routes") this.findEl.hidden = true; return; }
      this.findKind = "routes";
      this.findEl.hidden = false; this.findForm.hidden = true;
      var dst = c.destination && this._hass.states[c.destination], nm = dst ? String(dst.state || "").split(";")[1] || "" : "";
      this.findTitle.textContent = "itinéraires" + (nm ? " vers " + nm.split("|")[0] : "");
      this.findList.innerHTML = "";
      m[2].split(";").forEach((o, i) => {
        var p = o.split("~"), mins = Number(p[0]) || 0, jam = Number(p[2]) || 0;
        var t = mins >= 60 ? Math.floor(mins / 60) + " h " + String(mins % 60).padStart(2, "0") : mins + " min";
        var it = el("div", "it", this.findList), l = el("div", "", it);
        var big = el("div", "", l, t); big.style.fontSize = "24px";
        el("small", "", l, [p[3], p[1], p[6] ? "péage " + (p[8] === "1" ? "≈ " : "") + Number(p[6]).toFixed(2).replace(".", ",") + " €" : p[4] === "1" ? "péage" : "", p[5] === "1" ? "ZFE" : "", p[7] ? "total " + (p[8] === "1" ? "≈ " : "") + Number(p[7]).toFixed(2).replace(".", ",") + " €" : "", p[9] || ""].filter(Boolean).join(" · "));
        var r = el("span", "r", it, jam ? "+" + jam + " min de bouchons" : "fluide"); r.style.color = jam ? CAR_WARN : CAR_OK;
        if (!i) it.style.boxShadow = "inset 3px 0 var(--acc)";
        it.addEventListener("click", () => {
          this.findEl.hidden = true;
          if (c.route_choice) this._hass.callService("input_text", "set_value", { entity_id: c.route_choice, value: Date.now() + "|" + i });
        });
      });
      el("div", "note", this.findList, "sans choix, le premier est pris au bout de 25 s");
    }
    // A sentence written into an input_text (« ms|kind|text » or
    // « time|text »): said once, here, if fresh and the voice is not off.
    hear(ent, key) {
      var st = ent && this._hass.states[ent];
      if (!st || st.state === this[key]) return;
      var first = this[key] === undefined;
      this[key] = st.state;
      if (first || st.state === "unknown" || st.state === "unavailable") return;
      if (Date.now() - (Date.parse(st.last_changed) || 0) > 30000) return;
      var parts = String(st.state).split("|"), text = parts.length >= 3 ? parts.slice(2).join("|") : parts.slice(1).join("|") || parts[0];
      var off = this.config.mute && this._hass.states[this.config.mute] && this._hass.states[this.config.mute].state === "on";
      if (key === "announceSeen" && !this.announcing()) return;
      if (off || !text.trim()) return;
      this.speak(text.trim());
    }
    // Igor's own announcements allowed (Réglages → Notifications → Annonces vocales).
    announcing() { var a = this.config.announcements, st = a && this._hass && this._hass.states[a]; return !st || st.state !== "off"; }
    speak(text) {
      var h = this._hass, engine = this.config.tts_entity || Object.keys(h.states).filter((id) => id.indexOf("tts.") === 0).find((id) => /igor|nives/.test(id));
      var browser = () => { try { var u = new SpeechSynthesisUtterance(text); u.lang = "fr-FR"; window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); } catch (e) { /* no voice */ } };
      if (!engine || !h.callApi) { browser(); return; }
      var seq = this.speakSeq = (this.speakSeq || 0) + 1;
      h.callApi("POST", "tts_get_url", { engine_id: engine, message: text, language: "fr" }).then((r) => {
        var url = r && (r.path || r.url); if (!url || seq !== this.speakSeq) return;
        // Web Audio: the voice over the music, without Android's audio focus.
        var ctx = gpsAudioCtx();
        var element = () => { try { var au = this.au || (this.au = new Audio()); au.src = url; au.play().catch(browser); } catch (e) { browser(); } };
        if (!ctx) { element(); return; }
        var run = () => fetch(url).then((x) => x.arrayBuffer()).then((ab) => new Promise((ok, ko) => ctx.decodeAudioData(ab, ok, ko)))
          .then((buf) => { if (seq !== this.speakSeq) return; try { if (this.node) this.node.stop(); } catch (e) { /* ended */ } var s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); this.node = s; })
          .catch(element);
        if (ctx.state === "suspended") ctx.resume().then(run, element); else run();
      }).catch(browser);
    }
    connectedCallback() {
      super.connectedCallback();
      if (this.onGuide) { window.addEventListener("igor-gps-guide", this.onGuide); this.show(window.__igorGuide || null); }
      // Remote: the heartbeat is judged every 2 s (no news is the news), and
      // again when the connection to Home Assistant goes or comes back.
      if (this.config && this.config.entity && !this.beat) {
        this.beat = setInterval(() => { if (this.guide && this._hass) this.show(this.turnObj || null); }, 2000);
        this.onConn = () => { if (this.guide && this._hass) this.show(this.turnObj || null); };
        window.addEventListener("igor-connection", this.onConn);
      }
    }
    disconnectedCallback() {
      if (this.onGuide) window.removeEventListener("igor-gps-guide", this.onGuide);
      if (this.beat) { clearInterval(this.beat); this.beat = null; window.removeEventListener("igor-connection", this.onConn); }
      if (this.relayTick) { clearInterval(this.relayTick); this.relayTick = null; }
    }
    // The phone map alive? Its heartbeat (publish_ahead, every 2 to 8 s).
    // Unknown without `ahead`; not judged while Home Assistant is out of
    // reach (then nothing comes, from anyone: the bar says so).
    // The phone is the guide: its position, its route, its turns. The head
    // unit takes over only when the phone has said nothing at all for 45 s —
    // neither its heartbeat nor its guidance — or has left the car.
    mapSilent() {
      var c = this.config, h = this._hass, a = c.ahead && h && h.states[c.ahead];
      if (!a || window.__igorLost || (h && h.connected === false)) return false;
      var tn = c.entity && h.states[c.entity], now = Date.now();
      if (tn && tn.state && !/^(unknown|unavailable)$/.test(tn.state) && now - carSeen(tn) < 45000) return false;
      var t = Number(String(a.state || "").split("|")[0]);
      return !(t > 0) || now - carSeen(a) > 45000;
    }
    // Mode dégradé: the trip under way taken over by the head unit (`relay`),
    // only when there was one (the phone's map guided) and the map fell
    // silent. Started once per destination; its route failing, the block
    // says « guidage interrompu » as before (Waze offered).
    relayGuide() {
      var c = this.config, h = this._hass, ds = c.destination && h && h.states[c.destination], dv = ds ? String(ds.state || "") : "";
      var d = c.relay && gpsParsePoint(dv);
      if (!d) { if (this.relay && this.relay.R) this.endRelay(false); return null; }
      var r = this.relay || (this.relay = new CarRelay(this));
      if (r.destKey !== dv) {
        r.destKey = dv; r.failed = false; r.spoken = {}; r.R = null;
        r.route(d).then((ok) => { if (r.destKey !== dv) return; r.failed = !ok; if (ok) { r.relayStart = Date.now(); if (this.announcing()) this.speak("Le téléphone ne guide plus. Je reprends le guidage vers " + (d.name !== "destination" ? d.name : "votre destination") + "."); } this.show(this.turnObj || null); });
        this.startRelayTick();
        return null;
      }
      if (!r.R) return null;
      // Off the route: asked again, at most once a minute.
      if (r.off >= 2 && !r.busy && Date.now() - r.routeAt > 60000) { r.off = 0; r.route(d).then(() => {}); }
      var g = r.guide();
      if (!g) return null;
      if (g._left < 40 && !g._next) {
        r.announce(g, (x) => this.speak(x));
        this.endRelay(false); this.send({ cmd: "stop" });
        return null;
      }
      var off = c.mute && h.states[c.mute] && h.states[c.mute].state === "on";
      r.announce(g, (x) => { if (!off) this.speak(x); });
      r.ahead();
      return g;
    }
    startRelayTick() { if (!this.relayTick) this.relayTick = setInterval(() => { if (this._hass && this.guide) this.show(this.turnObj || null); }, 1000); }
    // The phone's map back (back: true): it takes over again, said briefly.
    endRelay(back) {
      var r = this.relay; if (!r) return;
      var to = r.dest && r.dest.name !== "destination" ? r.dest.name : "";
      if (back && r.R && this.toastEl) {
        this.toastEl.textContent = "✓ téléphone sur le socle · sa carte reprend le guidage" + (to ? " vers " + to : "");
        this.toastEl.hidden = false; carIn(this.toastEl, this, -10, 250); clearTimeout(this.toastT);
        this.toastT = setTimeout(() => {
          var te = this.toastEl, a = te.animate && this.config.motion !== false ? te.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }) : null;
          if (a) a.onfinish = () => { te.hidden = true; }; else te.hidden = true;
        }, 6000);
      }
      r.stop(); r.destKey = null;
      clearInterval(this.relayTick); this.relayTick = null;
    }
    show(g) {
      if (!this.guide) return;
      // No destination set: no guidance, whatever arrow the map left behind.
      if (this.remote() && g && this.config.destination) {
        var dsx = this._hass && this._hass.states[this.config.destination];
        if (!dsx || !/^-?\d/.test(String(dsx.state || ""))) g = null;
      }
      // The map alive and saying it does not guide (its heartbeat): an old arrow, not a guidance.
      if (this.remote() && g && this.config.ahead && this._hass) {
        var ah = this._hass.states[this.config.ahead], pp = ah ? String(ah.state || "").split("|") : [];
        if (pp.length >= 2 && Date.now() - carSeen(ah) < 20000 && pp[1] === "0") g = null;
      }
      // The map gone quiet while guiding (phone off its dock, app closed,
      // battery out): its last arrow would lie — the trip is cut.
      // Home Assistant out of reach while the head unit guides: it goes on
      // (its route is here; the fix comes back with the network).
      var relaying = !!(this.relay && this.relay.R);
      var silent = !!(this.remote() && (g || relaying) && this.config.ahead && (this.mapSilent() || relaying && window.__igorLost));
      if (silent) g = this.relayGuide();
      else if (relaying) this.endRelay(true);
      var away = this.remote() && (this.phoneAbsent() || silent) && !g;
      // A destination still set while the map is away: the trip was cut.
      var ds = away && this.config.destination && this._hass && this._hass.states[this.config.destination], dv = ds ? String(ds.state || "") : "";
      var cut = away && /^-?\d/.test(dv);
      if (this.cut) {
        this.cut.hidden = !cut;
        if (cut) { this.cutTo.textContent = "Vers " + ((dv.split(";")[1] || "votre destination").split("|")[0]); this.cutWhy.textContent = this.relay && this.relay.destKey && !this.relay.failed && this.config.relay ? "L'autoradio calcule l'itinéraire pour reprendre le guidage…" : this.phoneAbsent() ? "Le téléphone a quitté le socle : sa carte ne guide plus." : "La carte du téléphone ne répond plus (appli fermée, écran éteint, batterie…)."; }
      }
      // Home Assistant out of reach: the last arrow stays, dimmed (the phone
      // still guides on its own screen).
      this.guide.style.opacity = window.__igorLost && !(g && g.relay) ? "0.45" : "";
      if (this.relayTag) { var rl = !!(g && g.relay); this.relayTag.hidden = !rl; this.relayBox.hidden = !rl; this.guide.style.borderLeft = rl ? "3px solid " + CAR_WARN : ""; this.guide.style.paddingLeft = rl ? "10px" : ""; this.gIcon.style.color = rl ? CAR_WARN : ""; }
      if (this.noPhone) { this.noPhone.hidden = !away || cut; if (away && !cut) this.drawPlace(); }
      this.idle.hidden = !!g || away; this.guide.hidden = !g;
      // The block's state changing (guidance, cut, mode dégradé, no phone,
      // idle): the new one fades in. A new arrow, though, comes at once.
      var sk = g ? (g.relay ? "relay" : "guide") : cut ? "cut" : away ? "away" : "idle";
      if (this.stateKey && sk !== this.stateKey) carIn(sk === "relay" || sk === "guide" ? this.guide : sk === "cut" ? this.cut : sk === "away" ? this.noPhone : this.idle, this, 0, 280);
      this.stateKey = sk;
      if (!g) return;
      // The junction view on (the middle of the head unit shows this turn):
      // the column tells what comes after it, until the car is through.
      var sh = window.__igorJx, Jx = sh && Date.now() - sh.at < 3000 ? sh.J : null;
      if (Jx && Jx.nextText) {
        var after = Jx.model === "rond_point" ? "après le rond-point" : /^(sortie|echangeur)/.test(Jx.model) ? "après la sortie" : Jx.model === "bifurcation" ? "après la bifurcation" : "ensuite";
        g = Object.assign({}, g, { icon: Jx.nextIcon || g.icon, dist: Jx.nextM != null ? gpsMetres(Math.max(0, Jx.d) + Jx.nextM) : "", text: after + " · " + Jx.nextText, then: "" });
      }
      this.gIcon.setAttribute("icon", g.icon || "mdi:arrow-up");
      // « ≈ » (mode dégradé) small before the figure: the distance stays on one line.
      var gd = String(g.dist || ""), approx = gd.indexOf("≈ ") === 0;
      this.gDist.textContent = approx ? gd.slice(2) : gd;
      if (approx) { var ap = document.createElement("span"); ap.textContent = "≈"; ap.style.cssText = "font-size:.5em;color:" + CAR_WARN + ";margin-right:6px;vertical-align:.35em"; this.gDist.insertBefore(ap, this.gDist.firstChild); }
      this.gDist.style.whiteSpace = "nowrap";
      // The instruction whole: a smaller font first, then it scrolls.
      if (this.gText.__txt !== (g.text || "")) {
        this.gText.__txt = g.text || ""; this.gText.textContent = g.text || "";
        carMarquee(this.gText, 4000);
      }
      if (this.gThen.__txt !== (g.then || "")) { this.gThen.__txt = g.then || ""; this.gThen.textContent = g.then || ""; carMarquee(this.gThen, 7000); }
      this.gEta.textContent = g.eta || "";
      if (this.config.big) {
        // Two lines, nothing cut: the distance, the minutes under it.
        this.gLeft.textContent = g.left || "—";
        if (g.min) { var mn = document.createElement("small"); mn.textContent = g.min + " min"; mn.style.cssText = "display:block;font-size:.6em;color:var(--dim);margin-top:2px"; this.gLeft.appendChild(mn); }
        this.gJam.textContent = g.jam ? "+" + g.jam + " min" : "fluide";
        this.gJam.className = "s " + (g.jam ? "warn" : "ok");
        this.gDest.textContent = g.dest || "—";
      } else this.gLeft.textContent = [g.left, g.min ? g.min + " min" : "", g.jam ? "dont " + g.jam + " min de bouchons" : (g.dest || "")].filter(Boolean).join(" · ");
    }
  }

  // ----- the junction view: the road as the driver sees it at a junction -----
  // (window.igorJunction2(model, options) → an SVG string; models and themes inside.)
  // Igor — vue de jonction : la route vue depuis la voiture (caméra haute,
  // inclinée), dessinée à partir d'un modèle d'intersection et de ses
  // paramètres (angle, voies, sortie). Tout est vectoriel, rien à télécharger.
  (function (root) {
    var THEMES = {
      nuit:    { noChev: true, bg0: "#0d0f12", bg1: "#0d0f12", ground: "#0d0f12", road: "#1d2229", edge: "#3a414b", dash: "#59606a", island: "#11161b", route: "#59d0e0", glow: "rgba(89,208,224,.55)", head: "#e8f9fc", text: "#e8e4dc", dim: "#8a9099", grid: null },
      filaire: { bg0: "#0a0c10", bg1: "#050607", ground: "#07080a", road: "rgba(255,255,255,.015)", edge: "#4b525c", dash: "#3a414b", island: "#07080a", route: "#59d0e0", glow: "rgba(89,208,224,.5)", head: "#e8f9fc", text: "#e8e4dc", dim: "#6b717a", grid: "#14181d" },
      // As TomTom's own navigation: pale blue line, lighter heart, soft halo,
      // nothing left behind the arrow; the ground is the head unit's own black.
      orbis:   { bg0: "#0d0f12", bg1: "#0d0f12", ground: "#0d0f12", road: "#1b2027", edge: "#2a313a", dash: "#48525c", island: "#12161b", route: "#8fd6fa", routeEdge: "#3f9fe6", core: "#d4f4ff", glow: "rgba(95,185,255,.45)", head: "#e8f9fc", text: "#e8e4dc", dim: "#8a9099", grid: null, noChev: true, car: true },
      tel:     { bg0: "#11161c", bg1: "#11161c", ground: "#11161c", road: "#222a33", edge: "#323b46", dash: "#56616c", island: "#171d24", route: "#8fd6fa", routeEdge: "#3f9fe6", core: "#d4f4ff", glow: "rgba(95,185,255,.45)", head: "#e8f9fc", text: "#e8e4dc", dim: "#8a9099", grid: null, noChev: true },
      jour:    { bg0: "#c9ced3", bg1: "#dfe3e6", ground: "#d4d8d2", road: "#8d939b", edge: "#f4f5f6", dash: "#f4f5f6", island: "#b9c3ad", route: "#2f8fe0", glow: "rgba(47,143,224,.45)", head: "#ffffff", text: "#14171b", dim: "#5a6069", grid: null }
    };
    var LW = 3.5;
    function rad(d) { return d * Math.PI / 180; }
    function dir(b) { return [Math.sin(rad(b)), Math.cos(rad(b))]; }      // bearing: 0 ahead, 90 right
    function add(a, b, k) { return [a[0] + b[0] * (k == null ? 1 : k), a[1] + b[1] * (k == null ? 1 : k)]; }
    function bez(p0, p1, p2, n) { var o = []; for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; o.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); } return o; }
    function dens(pts, step) { var o = [pts[0]]; for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / step)); for (var k = 1; k <= n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; }
    function offset(pts, d) {
      return pts.map(function (p, i) {
        var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
        return [p[0] + dz / L * d, p[1] - dx / L * d];
      });
    }
    function arcPts(c, r, a0, a1, n) { var o = []; for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; o.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); } return o; }

    // ---------- the catalogue: each model gives roads and the route ----------
    // road: { pts, n (lanes), kind: "mw" | "rd" }   route: { pts, w (m) }
    var J = 46;
    function arm(b, len, n, from) { var c = from || [0, J], d = dir(b); return { pts: dens([add(c, d, 0), add(c, d, len)], 4), n: n }; }
    var MODELS = {
      // ----- autoroute -----
      sortie_droite: function (o) {
        var n = o.lanes || 3, xr = (n / 2 - 0.5) * LW, br = dens([[xr, -10], [xr, J - 34]], 5).concat(bez([xr, J - 34], [xr + 2, J - 4], [xr + 34, J + 30], 24).slice(1)).concat(dens([[xr + 34, J + 30], [xr + 110, J + 110]], 6));
        return { kind: "mw", roads: [{ pts: dens([[0, -10], [0, 260]], 6), n: n }, { pts: br, n: o.exitLanes || 1 }],
          route: { pts: br, w: LW * (o.exitLanes || 1) }, gore: { at: [xr + 4, J + 8], side: 1 }, camX: 0 };
      },
      sortie_gauche: function (o) { var m = MODELS.sortie_droite(o); return mirror(m); },
      bifurcation: function (o) {
        var n = o.lanes || 4, br = function (sd) { return dens([[sd * LW, -10], [sd * LW, J - 20]], 5).concat(bez([sd * LW, J - 20], [sd * LW, J + 6], [sd * 20, J + 40], 20).slice(1)).concat(dens([[sd * 20, J + 40], [sd * 52, J + 160]], 6).slice(1)); }, L = br(-1), R = br(1);
        var go = o.side === "left" ? L : R;
        return { kind: "mw", roads: [{ pts: dens([[0, -10], [0, J - 20]], 6), n: n, ghost: true }, { pts: L, n: n / 2 }, { pts: R, n: n / 2 }],
          route: { pts: go, w: LW * n / 2 }, gore: { at: [0, J + 22], side: 0 }, camX: 0 };
      },
      echangeur: function (o) {
        var m = MODELS.sortie_droite({ lanes: o.lanes || 3, exitLanes: 2 }), b = m.roads[1].pts, cut = b.findIndex(function (q) { return q[1] > J + 30; }), end = b[cut], A = bez(end, [end[0] + 14, end[1] + 16], [end[0] + 22, end[1] + 60], 18).concat(dens([[end[0] + 22, end[1] + 60], [end[0] + 30, end[1] + 140]], 6).slice(1)), B = bez(end, [end[0] + 16, end[1] + 16], [end[0] + 60, end[1] + 40], 16);
        m.roads[1] = { pts: b.slice(0, cut + 1), n: 2 }; m.roads.push({ pts: A, n: 1 }, { pts: B, n: 1 });
        var go = o.side === "right" ? B : A;
        m.route = { pts: b.slice(0, cut + 1).concat(go.slice(1)), w: LW };
        return m;
      },
      insertion: function (o) {
        var n = o.lanes || 3, xr = (n / 2 - 0.5) * LW, xo = xr + LW + 3, ramp = dens([[xo, -10], [xo, J - 20]], 5).concat(bez([xo, J - 20], [xo, J + 4], [xr + LW, J + 18], 14));
        var join = bez([xr + LW, J + 18], [xr + LW * 0.6, J + 32], [xr, J + 44], 12);
        return { kind: "mw", roads: [{ pts: dens([[0, -10], [0, 260]], 6), n: n }, { pts: ramp.concat(dens([[xr + LW, J + 18], [xr + LW, J + 50]], 5)), n: 1 }],
          route: { pts: ramp.concat(join.slice(1)).concat(dens([[xr, J + 44], [xr, 220]], 6)), w: LW }, camX: xr };
      },
      fin_de_voie: function (o) {
        var n = o.lanes || 3, xr = (n / 2 - 0.5) * LW;
        return { kind: "mw", roads: [{ pts: dens([[-LW / 2, -10], [-LW / 2, 260]], 6), n: n - 1 }, { pts: dens([[xr, -10], [xr, J + 10]], 6), n: 1, taper: true }],
          route: { pts: dens([[xr, -10], [xr, J - 24]], 4).concat(bez([xr, J - 24], [xr, J - 6], [xr - LW, J + 14], 12)).concat(dens([[xr - LW, J + 14], [xr - LW, 220]], 6)), w: LW } };
      },
      peage: function (o) {
        var k = o.booths || 8, rs = [{ pts: dens([[0, -10], [0, J - 30]], 6), n: 3 }];
        var plaza = { pts: dens([[0, J - 30], [0, J + 20]], 4), n: k, plaza: true };
        rs.push(plaza, { pts: dens([[0, J + 20], [0, 260]], 6), n: 3 });
        var lane = (o.lane != null ? o.lane : 2) - (k - 1) / 2;
        return { kind: "mw", roads: rs, booths: { z: J, n: k, w: LW * k }, route: { pts: dens([[0, -10], [0, J - 34]], 4).concat(bez([0, J - 34], [0, J - 20], [lane * LW, J - 8], 10)).concat(dens([[lane * LW, J - 8], [lane * LW, J + 8]], 4)).concat(bez([lane * LW, J + 8], [lane * LW, J + 20], [0, J + 32], 10)).concat(dens([[0, J + 32], [0, 220]], 6)), w: LW } };
      },
      // ----- route / ville -----
      carrefour: function (o) {
        var arms0 = (o.arms && o.arms.length ? o.arms : [0, 90, -90]).filter(function (b) { return Math.abs(Math.abs(b) - 180) > 25; }), a = o.angle || 90;
        // The way out: the real arm nearest the turn's angle.
        if (o.arms && o.arms.length) arms0.forEach(function (b) { if (Math.abs(b - (o.angle || 90)) < Math.abs(a - (o.angle || 90)) || a === (o.angle || 90) && arms0.indexOf(a) < 0) a = b; });
        if (arms0.indexOf(a) < 0) arms0.push(a);
        var arms = arms0.concat([180]);
        var roads = arms.map(function (b) { return arm(b, b === 180 ? J + 10 : 160, 2); });
        var din = dir(a), out = add([0, J], din, 7), turn = bez([LW / 2, J - 9], [LW / 2 + (a > 0 ? 0 : 0), J + (Math.abs(a) > 100 ? 2 : -1)], add(out, [din[1] * LW / 2 * -1 * -1, -din[0] * LW / 2], 0), 16);
        var exitP = add(add([0, J], din, 10), [din[1] * LW / 2, -din[0] * LW / 2]);
        var route = dens([[LW / 2, -10], [LW / 2, J - 9]], 4).concat(bez([LW / 2, J - 9], [LW / 2 + (a < 0 ? 0 : 1), J + (a < 0 ? 2 : -LW / 2)], exitP, 18)).concat(dens([exitP, add(exitP, din, 140)], 6));
        return { kind: "rd", roads: roads, route: { pts: route, w: LW }, stop: o.stop };
      },
      t: function (o) { return MODELS.carrefour({ angle: o.angle || -90, arms: [90, -90] }); },
      patte_oie: function (o) {
        var a = o.angle || 30, s = a > 0 ? 1 : -1;
        return { kind: "rd", roads: [arm(180, J + 10, 2), arm(0, 160, 2), arm(a, 160, 2)], route: { pts: dens([[LW / 2, -10], [LW / 2, J - 6]], 4).concat(bez([LW / 2, J - 6], [LW / 2, J + 6], add(add([0, J], dir(a), 22), [dir(a)[1] * LW / 2, -dir(a)[0] * LW / 2]), 14)).concat(dens([add(add([0, J], dir(a), 22), [dir(a)[1] * LW / 2, -dir(a)[0] * LW / 2]), add(add([0, J], dir(a), 160), [dir(a)[1] * LW / 2, -dir(a)[0] * LW / 2])], 6)), w: LW } };
      },
      rond_point: function (o) {
        var nb = o.branches || 4, ex = Math.max(1, o.exit || 2), R = 14, C = [0, J + R], roads = [], ring = arcPts(C, R, 0, Math.PI * 2, 72);
        roads.push({ pts: ring, n: 2, ring: true });
        var bear = [180]; for (var i = 1; i < nb; i++) bear.push(180 - i * 360 / nb);
        // The real arms (read on the phone's map), in the order the car meets them going round.
        if (o.arms && o.arms.length) bear = [180].concat(o.arms.filter(function (b) { return Math.abs(Math.abs(b) - 180) > 20; }).sort(function (a, b) { return ((180 - a) % 360 + 360) % 360 - ((180 - b) % 360 + 360) % 360; }));
        if (ex >= bear.length) ex = bear.length - 1;
        bear.forEach(function (b) { roads.push(arm(b, b === 180 ? J + 10 : 140, 2, add(C, dir(b), R))); });
        // In France: round the island to the right (anticlockwise seen from above).
        var th0 = -Math.PI / 2, thx = th0 + rad(180 - bear[ex]) + 0.0001, rr = R + LW * 0.5;
        var b2 = bear[ex], ep = add(C, dir(b2), R + 4), side = [dir(b2)[1] * LW / 2, -dir(b2)[0] * LW / 2];
        // Smooth all along: into the ring and out of it on curves, no corner.
        var ta = th0 + 0.5, tb = thx - 0.5, S0 = [C[0] + rr * Math.cos(ta), C[1] + rr * Math.sin(ta)], E0 = [C[0] + rr * Math.cos(tb), C[1] + rr * Math.sin(tb)];
        var tE = [-Math.sin(tb), Math.cos(tb)], X0 = add(ep, side, 1), X1 = add(X0, dir(b2), 6);
        var route = dens([[LW / 2, -10], [LW / 2, J - 9]], 4).concat(bez([LW / 2, J - 9], [LW / 2, S0[1] - 2], S0, 14).slice(1)).concat(arcPts(C, rr, ta, tb, 48).slice(1))
          .concat(bez(E0, add(E0, tE, 5), X1, 14).slice(1)).concat(dens([X1, add(add(C, dir(b2), R + 140), side)], 6).slice(1));
        return { kind: "rd", roads: roads, island: { c: C, r: R - LW }, route: { pts: route, w: LW }, camZ: 24, camX: 0 };
      },
      demi_tour: function (o) {
        var g = 5;  // median
        return { kind: "rd", roads: [{ pts: dens([[g / 2 + LW, -10], [g / 2 + LW, 260]], 6), n: 2 }, { pts: dens([[-g / 2 - LW, -10], [-g / 2 - LW, 260]], 6), n: 2 }, { pts: dens([[-g / 2, J], [g / 2, J]], 1), n: 2, gap: true }],
          route: { pts: dens([[g / 2 + LW / 2, -10], [g / 2 + LW / 2, J - 4]], 4).concat(arcPts([0, J + 2], g / 2 + LW / 2, 0, Math.PI, 24)).concat(dens([[-g / 2 - LW / 2, J - 4], [-g / 2 - LW / 2, -10]], 4)), w: LW } };
      },
      preselection: function (o) {
        // 3 lanes before a crossroads: left-turn, straight, right-turn; the car takes `lane`.
        var a = o.angle != null ? o.angle : -90, m = MODELS.carrefour({ angle: a, arms: [0, 90, -90] });
        m.roads[3] = { pts: dens([[LW / 2, -10], [LW / 2, J - 9]], 4), n: 3, arrows: o.lanes || ["l", "s", "r"], go: o.go != null ? o.go : 0 };
        m.roads.push({ pts: dens([[-LW, -10], [-LW, J - 9]], 4), n: 1 });
        var lx = (o.go != null ? o.go : 0) - 1;
        var rest = m.route.pts.filter(function (p) { return p[1] >= J - 9 || p[0] < 0 && p[1] > J - 9; }); m.route.pts = dens([[lx * LW + LW / 2, -10], [lx * LW + LW / 2, J - 10]], 4).concat(bez([lx * LW + LW / 2, J - 10], [lx * LW + LW / 2, J + 4], rest[Math.min(rest.length - 1, 14)], 12)).concat(rest.slice(15));
        return m;
      }
    };
    function mirror(m) {
      var f = function (pts) { return pts.map(function (p) { return [-p[0], p[1]]; }); };
      m.roads.forEach(function (r) { r.pts = f(r.pts); }); m.route.pts = f(m.route.pts); if (m.gore) m.gore.at = [-m.gore.at[0], m.gore.at[1]];
      return m;
    }

    // ---------- the drawing ----------
    function render(model, opt) {
      var W = opt.W || 800, H = opt.H || 450, T = THEMES[opt.theme || "nuit"], m = MODELS[model](opt.p || {});
      var hc = m.cam || opt.camH || (m.kind === "mw" ? 34 : 40), pitch = rad(opt.pitch || (m.kind === "mw" ? 32 : 42)), f = W * 0.55, cx = W / 2, cy = H * (opt.cy || (m.kind === "mw" ? 0.3 : 0.22));
      var zn = 2, sp = Math.sin(pitch), cp = Math.cos(pitch), camX = opt.camX != null ? opt.camX : m.camX != null ? m.camX : (m.route.pts[0][0] * 0.6);
      var camZ = opt.camZ != null ? opt.camZ : m.camZ != null ? m.camZ : (m.kind === "mw" ? 0 : 8), P = function (q) { var x = q[0] - camX, z = q[1] - camZ, zc = hc * sp + z * cp, yc = -hc * cp + z * sp; return [cx + f * x / zc, cy - f * yc / zc]; };
      var zMin = (zn - hc * sp) / cp + camZ;
      var clip = function (poly) { var out = []; for (var i = 0; i < poly.length; i++) { var a = poly[i], b = poly[(i + 1) % poly.length], ia = a[1] >= zMin, ib = b[1] >= zMin; if (ia) out.push(a); if (ia !== ib) { var t = (zMin - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, zMin]); } } return out; };
      var path = function (poly, closed) { var c = clip(poly); if (c.length < 2) return ""; return "M" + c.map(function (q) { var p = P(q); return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" L") + (closed ? " Z" : ""); };
      var lineD = function (pts) { var o = [], cur = []; pts.forEach(function (q) { if (q[1] >= zMin) cur.push(q); else if (cur.length) { o.push(cur); cur = []; } }); if (cur.length) o.push(cur); return o.map(function (c) { return c.length > 1 ? "M" + c.map(function (q) { var p = P(q); return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" L") : ""; }).join(" "); };
      var capped = function (pts, w) { var a = offset(pts, -w / 2), b = offset(pts, w / 2), p0 = pts[0], p1 = pts[1], d = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, fx = (p1[0] - p0[0]) / d, fz = (p1[1] - p0[1]) / d, cap = []; for (var k = 1; k < 12; k++) { var t = Math.PI * k / 12, c = Math.cos(t), sn = Math.sin(t); cap.push([p0[0] + (fz * c - fx * sn) * -w / 2 * -1 * 1, p0[1] + (-fx * c - fz * sn) * w / 2]); } return path(a.concat(b.reverse()).concat(cap), true); };
      var ribbon = function (pts, w) { var a = offset(pts, -w / 2), b = offset(pts, w / 2); return path(a.concat(b.reverse()), true); };
      var id = "i" + Math.random().toString(36).slice(2, 7);
      var s = '<svg viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg" font-family="Barlow, Roboto, sans-serif"><defs>' +
        '<linearGradient id="' + id + 'f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + T.bg1 + '"/><stop offset=".22" stop-color="' + T.bg1 + '" stop-opacity="0"/></linearGradient>' +
        '<filter id="' + id + 'g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="' + (W / 110).toFixed(1) + '"/></filter><filter id="' + id + 'c" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="' + (W / 600).toFixed(1) + '"/></filter>' +
        '<linearGradient id="' + id + 'al" x1="0" x2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dff3ff"/></linearGradient><linearGradient id="' + id + 'ar" x1="0" x2="1"><stop offset="0" stop-color="#a9dcfa"/><stop offset="1" stop-color="#6fbdf0"/></linearGradient>' +
        '<radialGradient id="' + id + 'ag"><stop offset="0" stop-color="#6fc4ff" stop-opacity=".55"/><stop offset="1" stop-color="#6fc4ff" stop-opacity="0"/></radialGradient></defs>' +
        '<rect width="' + W + '" height="' + H + '" fill="' + T.ground + '"/>';
      if (T.grid) for (var gz = 0; gz < 400; gz += 12) s += '<path d="' + lineD(dens([[-300, gz], [300, gz]], 20)) + '" stroke="' + T.grid + '" stroke-width="1" fill="none"/>';
      if (T.grid) for (var gx = -300; gx <= 300; gx += 12) s += '<path d="' + lineD(dens([[gx, zMin], [gx, 400]], 10)) + '" stroke="' + T.grid + '" stroke-width="1" fill="none"/>';
      // Asphalt with its edge, then the lane lines.
      m.roads.forEach(function (r) { if (r.ghost) return; var w = r.n * LW + (m.kind === "mw" && !r.plaza ? 1.2 : 0.4); s += '<path d="' + ribbon(r.pts, w + 0.5) + '" fill="' + T.edge + '"/>'; });
      m.roads.forEach(function (r) { if (r.ghost) return; var w = r.n * LW + (m.kind === "mw" && !r.plaza ? 1.2 : 0.4); s += '<path d="' + ribbon(r.pts, w) + '" fill="' + (T.road) + '"/>'; if (T.grid) s += '<path d="' + ribbon(r.pts, w) + '" fill="#07080a"/>'; });
      if (m.island) s += '<path d="' + path(arcPts(m.island.c, m.island.r, 0, Math.PI * 2, 60), true) + '" fill="' + T.island + '" stroke="' + T.edge + '" stroke-width="1.5"/>';
      m.roads.forEach(function (r) {
        if (r.ring || r.gap) return;
        for (var j = 1; j < r.n; j++) { var d = (j - r.n / 2) * LW; s += '<path d="' + lineD(offset(r.pts, d)) + '" stroke="' + T.dash + '" stroke-width="' + (W / 600).toFixed(1) + '" stroke-dasharray="' + (W / 90).toFixed(0) + " " + (W / 45).toFixed(0) + '" fill="none" opacity=".8"/>'; }
      });
      if (m.booths) for (var k = 0; k <= m.booths.n; k++) { var bx = (k - m.booths.n / 2) * LW; s += '<path d="' + ribbon(dens([[bx, m.booths.z - 2], [bx, m.booths.z + 2]], 1), 0.8) + '" fill="' + T.edge + '"/>'; }
      if (m.booths) s += '<path d="' + ribbon(dens([[-m.booths.w / 2 - 1, m.booths.z + 3], [m.booths.w / 2 + 1, m.booths.z + 3]], 2), 1.2) + '" fill="' + T.dim + '" opacity=".6"/>';
      // The route: halo, line, and its head — as on Igor's map.
      var R = m.route, rw = R.w * 0.86;
      // The car's place: the route is drawn from it on (nothing behind).
      // Just above the bar: the arrow is never hidden under it.
      var carZ = opt.carZ;
      if (carZ == null) { var yT = H - Math.max(46, Math.min(62, H * 0.15)) - 8 - H * 0.07, lo = zMin + 0.5, hi = 300; for (var it = 0; it < 40; it++) { var mid = (lo + hi) / 2; if (P([0, mid])[1] > yT) lo = mid; else hi = mid; } carZ = lo; }
      if (T.car) { var k0 = R.pts.findIndex(function (q) { return q[1] >= carZ; }); if (k0 > 0) { var a0 = R.pts[k0 - 1], b0 = R.pts[k0], t0 = (carZ - a0[1]) / ((b0[1] - a0[1]) || 1); var c0p = [a0[0] + (b0[0] - a0[0]) * t0, carZ], rest = R.pts.slice(k0).filter(function (q) { return Math.hypot(q[0] - c0p[0], q[1] - c0p[1]) > 1.5; }); R = { pts: [c0p].concat(rest), w: R.w }; } }
      if (T.routeEdge) {
        s += '<path d="' + capped(R.pts, rw * 2.6) + '" fill="' + T.glow + '" filter="url(#' + id + 'g)"/>';
        s += '<path d="' + capped(R.pts, rw * 0.95) + '" fill="' + T.routeEdge + '"/>';
        s += '<path d="' + capped(R.pts, rw * 0.74) + '" fill="' + T.route + '"/>';
        s += '<path d="' + capped(R.pts, rw * 0.3) + '" fill="' + T.core + '" opacity=".55" filter="url(#' + id + 'c)"/>';
      } else {
        s += '<path d="' + ribbon(R.pts, rw * 1.9) + '" fill="' + T.glow + '" filter="url(#' + id + 'g)"/>';
        s += '<path d="' + ribbon(R.pts, rw) + '" fill="' + T.route + '" opacity=".92"/>';
      }
      // Chevrons along it, near the junction only: which way, at a glance.
      var cum = [0]; for (var i = 1; i < R.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(R.pts[i][0] - R.pts[i - 1][0], R.pts[i][1] - R.pts[i - 1][1]));
      var at = function (d) { var i = 1; while (i < cum.length - 1 && cum[i] < d) i++; var t = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); var a = R.pts[i - 1], b = R.pts[i]; var dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return { p: [a[0] + dx * t, a[1] + dz * t], d: [dx / L, dz / L] }; };
      var startD = cum.findIndex ? cum[R.pts.findIndex(function (q) { return q[1] > J - 30; })] || 10 : 10;
      for (var dd = startD; !T.noChev && dd < Math.min(cum[cum.length - 1] - 10, startD + 90); dd += 11) {
        var A = at(dd), n2 = [A.d[1], -A.d[0]], tip = add(A.p, A.d, 2.2), l = add(add(A.p, A.d, -1.2), n2, rw * 0.32), r2 = add(add(A.p, A.d, -1.2), n2, -rw * 0.32), mid = add(A.p, A.d, 0.2);
        s += '<path d="' + path([l, tip, r2, mid], true) + '" fill="' + T.head + '" opacity=".9"/>';
      }
      // The car: TomTom's chevron, lying on the road (white facet lit, the
      // other pale blue), a soft light under it.
      if (T.car) {
        var c0 = R.pts[0], c1 = R.pts[Math.min(3, R.pts.length - 1)], dl = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) || 1, fw = [(c1[0] - c0[0]) / dl, (c1[1] - c0[1]) / dl], sd2 = [fw[1], -fw[0]], A0 = 2.1;
        var wp = function (f, l) { return P([c0[0] + fw[0] * f * A0 + sd2[0] * l * A0, c0[1] + fw[1] * f * A0 + sd2[1] * l * A0]); };
        var g0 = wp(0, 0), g1 = wp(0, 2.2), g2 = wp(2.2, 0), pt = function (q) { return q[0].toFixed(1) + " " + q[1].toFixed(1); };
        s += '<ellipse cx="' + g0[0].toFixed(1) + '" cy="' + g0[1].toFixed(1) + '" rx="' + Math.abs(g1[0] - g0[0]).toFixed(1) + '" ry="' + Math.abs(g2[1] - g0[1]).toFixed(1) + '" fill="url(#' + id + 'ag)"/>';
        var tip = wp(1.25, 0), lb = wp(-0.85, -0.9), rb = wp(-0.85, 0.9), nt = wp(-0.35, 0);
        s += '<path d="M' + pt(tip) + " L" + pt(nt) + " L" + pt(lb) + ' Z" fill="url(#' + id + 'al)"/><path d="M' + pt(tip) + " L" + pt(rb) + " L" + pt(nt) + ' Z" fill="url(#' + id + 'ar)"/>';
        s += '<path d="M' + pt(tip) + " L" + pt(rb) + " L" + pt(nt) + " L" + pt(lb) + ' Z" fill="none" stroke="#f2fbff" stroke-width="' + (W / 700).toFixed(1) + '" stroke-linejoin="round" opacity=".9"/>';
      }
      // Fade far away (no horizon line: Igor's dark ground just goes).
      s += '<rect width="' + W + '" height="' + H + '" fill="url(#' + id + 'f)"/>';
      // Signs: motorway models only, flat and small, as Igor's plates.
      var sg = opt.signs || [];
      if (sg.length) {
        var fs = Math.max(12, Math.min(17, H * 0.042)), sw = Math.min(W * 0.36, fs * 17), gap = 10, tot = sg.length * sw + (sg.length - 1) * gap, x0 = (W - tot) / 2, y0 = Math.min(H * 0.04, 22);
        sg.forEach(function (g, n) {
          var x = x0 + n * (sw + gap), hh = fs * 1.5 + fs * 1.25 * (g.text || []).length + 12, col = g.color || "#1d4b9b", on = g.on;
          s += '<rect x="' + x + '" y="' + y0 + '" width="' + sw + '" height="' + hh + '" rx="5" fill="' + col + '" stroke="' + (on ? T.route : "rgba(255,255,255,.85)") + '" stroke-width="' + (on ? 3 : 1.5) + '" opacity="' + (on ? 1 : 0.55) + '"/>';
          var rx = x + 10, ry = y0 + 8;
          if (g.num) { s += '<rect x="' + rx + '" y="' + ry + '" width="' + fs * 2.3 + '" height="' + fs * 1.15 + '" rx="2" fill="#fff"/><text x="' + (rx + fs * 1.15) + '" y="' + (ry + fs * 0.93) + '" text-anchor="middle" font-size="' + fs * 0.9 + '" font-weight="700" fill="#111" dx="' + fs * 0.3 + '">' + g.num + '</text><path d="M' + (rx + fs * 0.3) + " " + (ry + fs * 0.9) + " l" + fs * 0.5 + " " + -fs * 0.55 + " m" + -fs * 0.3 + " 0 h" + fs * 0.3 + " v" + fs * 0.3 + '" stroke="#111" stroke-width="2" fill="none"/>'; rx += fs * 2.5; }
          (g.refs || []).forEach(function (rf) { var c = /^E/.test(rf) ? "#0f6b3a" : /^D/.test(rf) ? "#f4c542" : "#c8102e", w = fs * (0.6 + 0.55 * rf.length); s += '<rect x="' + rx + '" y="' + ry + '" width="' + w + '" height="' + fs * 1.15 + '" rx="2" fill="' + c + '"/><text x="' + (rx + w / 2) + '" y="' + (ry + fs * 0.93) + '" text-anchor="middle" font-size="' + fs * 0.9 + '" font-weight="700" fill="' + (/^D/.test(rf) ? "#111" : "#fff") + '">' + rf + "</text>"; rx += w + 5; });
          (g.text || []).forEach(function (t, k) { s += '<text x="' + (x + 10) + '" y="' + (y0 + 8 + fs * 1.15 + fs * 1.2 * (k + 1)) + '" font-size="' + fs * 1.05 + '" fill="#fff" opacity="' + (on ? 1 : 0.8) + '">' + t + "</text>"; });
          var ax = x + sw - 18, ay = y0 + hh - 12, sd = g.arrow || 0;
          s += sd ? '<path d="M' + (ax - 5 * sd) + " " + ay + " l" + 10 * sd + " -12 m" + -6 * sd + " 0 h" + 6 * sd + ' v6" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>' : '<path d="M' + ax + " " + (ay - 13) + ' v12 m-5 -5 l5 5 l5 -5" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
        });
      }
      // The bar: lanes (when known), the distance, one line of words.
      if (opt.bar !== false) {
        var bh = Math.max(46, Math.min(62, H * 0.15)), by = H - bh - 8, bw = Math.min(W - 16, W * 0.74), bx0 = (W - bw) / 2, dark = opt.theme !== "jour";
        s += '<rect x="' + bx0 + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="6" fill="' + (dark ? "rgba(8,9,11,.9)" : "rgba(255,255,255,.92)") + '" stroke="' + (dark ? "#2c323a" : "#c9ced3") + '"/>';
        var lx = bx0 + 14, lanes = opt.lanes || [], ah = bh * 0.56, ay2 = by + (bh - ah) / 2;
        lanes.forEach(function (ln, i) {
          var c = ln.go ? T.route : T.dim, x = lx + i * ah * 0.55 + ah * 0.2, bend = (ln.d || 0) * ah * 0.24;
          s += '<path d="M' + x + " " + (ay2 + ah) + " V" + (ay2 + ah * 0.45) + " Q" + x + " " + (ay2 + ah * 0.18) + " " + (x + bend) + " " + (ay2 + ah * 0.14) + '" stroke="' + c + '" stroke-width="' + (ah * 0.11).toFixed(1) + '" fill="none" stroke-linecap="round"/><path d="M' + (x + bend - ah * 0.14) + " " + (ay2 + ah * 0.2) + " L" + (x + bend) + " " + ay2 + " L" + (x + bend + ah * 0.14) + " " + (ay2 + ah * 0.2) + 'Z" fill="' + c + '"/>';
        });
        var tx = lanes.length ? lx + lanes.length * ah * 0.55 + 22 : bx0 + 16, dist = String(opt.dist || "").split(" ");
        s += '<text x="' + tx + '" y="' + (by + bh * 0.68) + '" font-size="' + bh * 0.55 + '" fill="' + T.text + '" font-family="JetBrains Mono, ui-monospace, monospace">' + dist[0] + '<tspan font-size="' + bh * 0.24 + '" fill="' + T.dim + '"> ' + (dist[1] || "") + "</tspan></text>";
        if (opt.say) s += '<text x="' + (bx0 + bw - 14) + '" y="' + (by + bh * 0.6) + '" text-anchor="end" font-size="' + bh * 0.22 + '" letter-spacing="2" fill="' + T.dim + '">' + String(opt.say).toUpperCase() + "</text>";
      }
      return s + "</svg>";
    }
    root.igorJunction2 = render; root.IGOR_JUNCTIONS = Object.keys(MODELS); root.IGOR_JTHEMES = Object.keys(THEMES);
  })(typeof window !== "undefined" ? window : globalThis);

  // The phone map's publish_junction, read: the junction ahead, its
  // distance carried on with the car's speed since it was written, or null
  // (too far, passed — in the junction, out of the roundabout —, or stale).
  function carJunction(hass, ent, v, t) {
    var st = ent && hass && hass.states[ent], raw = st ? String(st.state || "") : "", a = raw.split("|");
    if (a.length < 10 || !a[1]) return null;
    t = t || Date.now();
    var at = Number(a[0]) ? carSeen(st) : t; if (!isFinite(at) || t - at > 15000) return null;
    var gone = Math.max(0, (t - at) / 1000) * Math.max(0, v || 0) / 3.6, d = Number(a[2]) - gone, model = a[1];
    var reach = (v || 0) > 70 ? 1500 : 800, after = model === "rond_point" ? -100 : -70;
    if (d > reach || d < after) return null;
    return { raw: raw, model: model, d: d, side: a[3], lanes: Number(a[4]) || 0, exitLanes: Number(a[5]) || 1, branches: Number(a[6]) || 0, exit: Number(a[7]) || 0,
      angle: a[8] === "" ? null : Number(a[8]), arms: a[9] ? a[9].split(",").map(Number) : null, laneCode: a[10] || "", exitNo: a[11] || "", refs: a[12] || "", to: a[13] || "",
      road: a[14] || "", town: a[15] || "", nextIcon: a[16] || "", nextText: a[17] || "", nextM: a[18] === "" || a[18] == null ? null : Number(a[18]) };
  }
  // Its drawing options: the model's settings, the signs (the exit's, and
  // the road going on with its number and the next town), the lanes bar.
  function carJunctionOpts(J, W, H, theme) {
    var p = { lanes: J.lanes || undefined, exitLanes: J.exitLanes, side: J.side === "l" ? "left" : J.side === "r" ? "right" : J.side, angle: J.angle, arms: J.arms, exit: J.exit, branches: J.branches || undefined };
    if (/^sortie/.test(J.model)) p.side = undefined;
    var lanes = String(J.laneCode || "").split(",").filter(Boolean).map((q) => { var p2 = q.split("*"); return { dirs: p2[0].split(""), go: p2[1] || "" }; }).map((l) => ({ go: !!l.go, d: /[rbd]/.test(l.go || l.dirs[0]) ? 1 : /[lac]/.test(l.go || l.dirs[0]) ? -1 : 0 }));
    if (J.model === "preselection") { p.go = lanes.findIndex((l) => l.go); p.lanes = undefined; }
    var signs = [], left = J.side === "l" || J.side === "left";
    var towns = String(J.to || "").split(/,\s*|\s*\/\s*/).filter(Boolean).slice(0, 2).join(" · ");
    if (/^(sortie|echangeur|bifurcation)/.test(J.model)) {
      var ex = { num: J.model === "bifurcation" ? "" : J.exitNo, refs: J.refs ? J.refs.split(" ").slice(0, 2) : [], text: [towns || "sortie"], arrow: left ? -1 : 1, on: 1 };
      var main = { refs: J.road ? J.road.split(" ").slice(0, 2) : [], text: [J.town || "toutes directions"], arrow: J.model === "bifurcation" ? (left ? 1 : -1) : 0 };
      signs = left ? [ex, main] : [main, ex];
    }
    var say = /^(sortie|echangeur)/.test(J.model) && J.exitNo ? "sortie " + J.exitNo + (towns ? " · " + towns.split(" · ")[0] : "") : J.model === "rond_point" && J.exit ? J.exit + (J.exit === 1 ? "re" : "e") + " sortie" : J.model === "bifurcation" ? (left ? "restez à gauche" : "restez à droite") : "";
    return { W: W, H: H, theme: theme, p: p, signs: signs, lanes: lanes, dist: gpsMetres(Math.max(0, J.d)), say: say };
  }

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


  // The « Carte 3D » window, over the whole screen, from any card (the phone's
  // map: its « Couches » button): the same window and the same settings as
  // Réglages → Carte 3D on the head unit — one look for both screens.
  // `host`: where the window lives. Inside the map's own card: a card in
  // full screen (requestFullscreen) shows nothing but itself, and a window
  // hung on the page's body stayed invisible behind it — opened « once in
  // two », only after a back gesture had left the full screen.
  // `from`: the phone's Mapbox map (Igor Explorer) — its window then keeps
  // only what Mapbox leaves to choose, in the map's colours of the hour.
  function openMap3dWindow(hass, id, host, from) {
    var w = document.createElement("igor-settings-card");
    w.setConfig({ map3d: id, window_only: true, map3d_mapbox: !!(from && from.mapboxCfg) });
    if (from && from.mapboxCfg) { w.classList.add("mbx"); map3dTint(w, from); }
    w.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147482000";
    (host || document.fullscreenElement || document.body).appendChild(w);
    w.hass = hass;
    w.mapFrom = from || null;
    w.openMap3d();
    return w;
  }

  // The phone's colours of the hour (dawn, day, dusk, night) given to the window.
  // The same four palettes as the card (ha-card.mbx.lp-*), solid for a window.
  var MAP3D_PAL = {
    night: { ui: "#111a2e", ui2: "#1f2c4b", bd: "#33466d", tx: "#e3eaff", dim: "#93a3c9", acc: "#62b6ff", accTx: "#061a30" },
    dusk: { ui: "#2e1f38", ui2: "#4a3258", bd: "#6d4c72", tx: "#fbeae2", dim: "#cfaab4", acc: "#ffa35a", accTx: "#2b1404" },
    dawn: { ui: "#fff7f5", ui2: "#f7e8e6", bd: "#e2c8c6", tx: "#3b2a35", dim: "#8b6f7b", acc: "#e0697d", accTx: "#ffffff" },
    day: { ui: "#ffffff", ui2: "#eef2f7", bd: "#c8d0dc", tx: "#1d2733", dim: "#637087", acc: "#2f80ed", accTx: "#ffffff" }
  };
  function map3dTint(w, from) {
    var P = MAP3D_PAL[(from && from.mbPreset) || "night"] || MAP3D_PAL.night;
    // Through the attribute: the settings card has a `style` of its own (its CSS).
    var keep = String(w.getAttribute("style") || "").replace(/--m-[^;]+;?/g, "");
    w.setAttribute("style", keep + (keep && !/;\s*$/.test(keep) ? ";" : "") + Object.keys(P).map((k) => "--m-" + k + ":" + P[k]).join(";"));
  }
  // On Mapbox: the light follows the hour by itself, the buildings, ground,
  // colours and names are Mapbox's — none of TomTom's settings apply.
  var MAP3D_MBX = ["mb", "mf", "rn", "mv", "ro", "rw", "rc", "md", "ms", "rc2", "gl", "tr", "tf", "jm", "pi", "zm", "zp", "az", "cy", "fl", "px", "aa", "ips", "cpt"];

  // ----- The 3D map's look, set from the head unit's settings -----
  // One input_text holds it, short: « p=epure;bo=80;fw=none » — the preset,
  // then only what differs from it. The phone's map (igor-gps-card
  // `settings:`) applies it live; igor-settings-card `map3d:` edits it.
  var MAP3D_PRESETS = {
    epure: { name: "Épuré", sub: "comme la navigation TomTom", v: { b3: 1, bo: 85, fw: "none", lw: 0, wc: "style", sh: 0, rf: 0, tf: "aucun", aa: "auto", bz: 15, rw: "normale", rc: "tomtom", rc2: "cyan", md: "balise", ms: "epingle", gl: 35, tr: "pale", rl: 0, ns: "normale", poi: "igor", jm: "degrade", sf: 1, ts: 0, wd: 0, fl: 1, px: "max", ips: 45, cpt: 0 } },
    realiste: { name: "Réaliste", sub: "fenêtres, ombres, arbres", v: { tf: "tout", aa: "auto", b3: 1, bo: 100, fw: "mixed", lw: 60, wc: "variee", sh: 70, rf: 40, bz: 15, rw: "normale", rc: "tomtom", rc2: "cyan", md: "balise", ms: "epingle", gl: 35, tr: "pale", rl: 1, ns: "normale", poi: "igor", jm: "degrade", sf: 1, ts: 1, wd: 0.5, fl: 1, px: "max", ips: 60, cpt: 0 } },
    lisible: { name: "Lisible", sub: "route et noms avant tout", v: { tf: "aucun", aa: "auto", b3: 1, bo: 60, fw: "none", lw: 0, wc: "unie", sh: 0, rf: 0, bz: 15, rw: "large", rc: "tomtom", rc2: "cyan", md: "balise", ms: "epingle", gl: 50, tr: "pale", rl: 0, ns: "grande", poi: "igor", jm: "degrade", sf: 1, ts: 0, wd: 0, fl: 1, px: "max", ips: 45, cpt: 0 } },
    economie: { name: "Économie", sub: "téléphone chaud ou lent", v: { tf: "aucun", aa: "non", b3: 1, bo: 100, fw: "none", lw: 0, wc: "style", sh: 0, rf: 0, bz: 16, rw: "normale", rc: "tomtom", rc2: "cyan", md: "balise", ms: "epingle", gl: 20, tr: "cache", rl: 0, ns: "normale", poi: "igor", jm: "degrade", sf: 0, ts: 0, wd: 0, fl: 1, px: "eco", ips: 30, cpt: 0 } }
  };
  // Each setting: key, tab, label, hint, kind (seg | sw | sl), choices or range.
  var MAP3D_ROWS = [
    ["b3", "Bâtiments", "Bâtiments en 3D", "", "sw"],
    ["bo", "Bâtiments", "Opacité", "plus bas : la route se voit au travers", "sl", 30, 100, 5, "%"],
    ["fw", "Bâtiments", "Fenêtres", "", "seg", [["none", "aucune"], ["mixed", "mixtes"], ["residential", "logements"], ["office", "bureaux"], ["glass", "verre"]]],
    ["lw", "Bâtiments", "Fenêtres allumées la nuit", "", "sl", 0, 100, 10, "%"],
    ["eb", "Bâtiments", "Éclairage des bâtiments la nuit", "fenêtres et façades éclairées, comme la navigation TomTom", "seg", [[0, "non"], [1, "oui"]]],
    ["wc", "Bâtiments", "Couleur des murs", "", "seg", [["style", "du style"], ["unie", "unie"], ["variee", "variée"]]],
    ["sh", "Bâtiments", "Ombres portées", "0 : aucune", "sl", 0, 100, 10, "%"],
    ["rf", "Bâtiments", "Reflets du ciel", "", "sl", 0, 100, 10, "%"],
    ["bz", "Bâtiments", "Bâtiments dès le zoom", "plus haut : moins de calcul", "seg", [[14, "14"], [15, "15"], [16, "16"], [17, "17"]]],
    ["rw", "Route & noms", "Épaisseur", "", "seg", [["fine", "petite"], ["normale", "moyenne"], ["large", "large"]]],
    ["rc", "Route & noms", "Couleur", "", "seg", [["tomtom", "TomTom"], ["bleu", "bleu"], ["cyan", "cyan"], ["violet", "violet"], ["jaune", "jaune"]]],
    ["md", "Route & noms", "Repère d'arrivée", "nom et heure d'arrivée au-dessus", "seg", [["epingle", "épingle"], ["balise", "balise"], ["anneau", "anneau au sol"], ["damier", "damier"], ["drapeau", "drapeau"]]],
    ["ms", "Route & noms", "Repère des étapes", "numérotées, couleur « après l'étape »", "seg", [["epingle", "épingle"], ["balise", "balise"], ["anneau", "anneau au sol"], ["damier", "damier"], ["drapeau", "drapeau"]]],
    ["rc2", "Route & noms", "Couleur après l'étape", "la suite du trajet, comme Waze", "seg", [["cyan", "cyan"], ["bleu", "bleu"], ["violet", "violet"], ["gris", "gris"]]],
    ["gl", "Route & noms", "Halo lumineux", "", "sl", 0, 100, 5, "%"],
    ["mv", "Route & noms", "Apparition des manœuvres sur l'autoradio", "au dernier moment : environ 12 s avant (150-200 m en ville, 250-300 m sur route, 400-600 m sur autoroute) · plus tôt : une fois et demie · dès connue : comme avant", "seg", [["tard", "au dernier moment"], ["tot", "un peu plus tôt"], ["avant", "dès connue"]]],
    ["ro", "Route & noms", "Trajet à travers les bâtiments", "sur Mapbox · 100 : trajet et flèches par-dessus les bâtiments, jamais dans leur ombre · moins : entre les bâtiments, vus au travers à ce point · 0 : cachés derrière", "sl", 0, 100, 10, "%"],
    ["tr", "Route & noms", "Trajet déjà parcouru", "effacé sous la flèche, pâle (sa couleur estompée) ou laissé tel quel", "seg", [["cache", "effacé"], ["pale", "pâle"], ["visible", "laissé"]]],
    ["tf", "Route & noms", "Trafic sur toute la carte", "« aucun » : seulement sur votre itinéraire", "seg", [["aucun", "aucun"], ["tout", "traits TomTom"]]],
    ["jm", "Route & noms", "Bouchons", "", "seg", [["degrade", "en dégradé"], ["traits", "en traits"], ["aucun", "aucun"]]],
    ["rl", "Route & noms", "Noms cachés par les bâtiments", "comme dans la réalité", "sw"],
    ["ns", "Route & noms", "Taille des noms de rues", "", "seg", [["petite", "petite"], ["normale", "normale"], ["grande", "grande"]]],
    ["sf", "Sol & nature", "Sol texturé", "eau, herbe, champs", "sw"],
    ["ts", "Sol & nature", "Arbres des bois", "ceux du SDK de TomTom · très lourd, déconseillé sur téléphone", "sw"],
    ["te", "Sol & nature", "Relief", "collines, vallées et leur ombrage · coupé pendant le guidage (sinon les bâtiments cachent la route)", "sw"],
    ["wd", "Sol & nature", "Vent", "feuilles et eau", "seg", [[0, "calme"], [0.5, "léger"], [1, "fort"]]],
    ["mf", "Lumière", "Police de la carte", "DIN Pro : celle de Mapbox · Barlow : celle de la carte d'Igor, étroite et nette · Rubik : ronde", "seg", [["din", "Mapbox (DIN Pro)"], ["barlow", "Igor (Barlow)"], ["rubik", "Rubik"]]],
    ["rn", "Lumière", "Noms des rues", "de près : ils apparaissent en zoomant, disparaissent de loin", "seg", [["pres", "de près"], ["toujours", "toujours"]]],
    ["mb", "Lumière", "Style de la carte", "Mapbox : ses lieux, ses noms de rues, sa police · Igor Signature : les épingles d'Igor, la police Rubik · la vignette d'Igor au toucher d'un lieu, dans les deux", "seg", [["mapbox", "Mapbox"], ["igor", "Igor Signature"]]],
    ["dn", "Lumière", "Jour et nuit", "", "seg", [["auto", "selon le soleil"], ["day", "toujours jour"], ["night", "toujours nuit"]]],
    ["tn", "Lumière", "Couleurs de la carte la nuit", "toute la carte (sol, eau, parcs, routes, noms) : indigo d'Igor, bleu nuit, TomTom ou celles du style", "seg", [["indigo", "indigo"], ["bleu", "bleu nuit"], ["tomtom", "TomTom"], ["gris", "du style"]]],
    ["tj", "Lumière", "Couleurs de la carte le jour", "vives : verts francs, eau turquoise, bâtiments gris-bleu · ou celles de TomTom", "seg", [["vive", "vives"], ["tomtom", "TomTom"]]],
    ["ne", "Lumière", "Nuit quand le soleil passe sous", "en degrés au-dessus de l'horizon", "seg", [[0, "0°"], [3, "3°"], [6, "6°"], [10, "10°"]]],
    ["pi", "Caméra", "Inclinaison", "", "sl", 0, 75, 5, "°"],
    ["zm", "Caméra", "Zoom", "", "sl", 15, 18.5, 0.5, ""],
    ["zp", "Caméra", "Inclinaison selon le zoom", "en 3D de près, à plat en dézoomant, comme la carte d'un jeu", "sw"],
    ["az", "Caméra", "Zoom selon la vitesse", "dézoome sur route rapide", "sw"],
    ["cy", "Caméra", "Voiture à l'écran", "plus bas : plus de route devant", "seg", [["haut", "plus haut"], ["milieu", "au milieu"], ["bas", "plus bas"]]],
    ["fl", "Performance", "Mode fluide", "allège tout seul quand ça rame", "sw"],
    ["px", "Performance", "Netteté", "", "seg", [["eco", "économe"], ["normale", "normale"], ["max", "maximale"]]],
    ["aa", "Performance", "Lissage des bords", "coûteux sur téléphone ; inutile sur un écran très fin · au prochain affichage de la carte", "seg", [["auto", "auto"], ["oui", "oui"], ["non", "non"]]],
    ["ips", "Performance", "Images par seconde", "30 : fluide et frais ; 60 : le plus doux, chauffe plus", "seg", [[30, "30"], [45, "45"], [60, "60"]]],
    ["cpt", "Performance", "Compteur d'images", "affiche les images par seconde en coin de carte", "sw"]
  ];
  // Not in the presets (left to the dashboard until changed here).
  var MAP3D_FREE = { mv: "tard", ro: 100, mb: "mapbox", dn: "auto", ne: 3, pi: 60, zm: 17, az: 1, cy: "milieu", tn: "indigo", tj: "vive", zp: 1 };
  function map3dParse(str) {
    var out = { p: "epure", o: {} };
    String(str || "").split(";").forEach((kv) => {
      var i = kv.indexOf("="); if (i < 1) return;
      var k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim();
      if (k === "p") { if (MAP3D_PRESETS[v]) out.p = v; return; }
      out.o[k] = v !== "" && isFinite(Number(v)) ? Number(v) : v;
    });
    // Settings saved by an older version, brought to today's choices: the
    // thickness is small, medium or large; the map's traffic, TomTom's lines
    // or none; the route's place, the street trees, the hills' shading alone are no longer chosen.
    var o = out.o;
    if (o.rw != null && ["fine", "normale", "large"].indexOf(o.rw) < 0) o.rw = "normale";
    if (o.tf === "chaussee") o.tf = "tout";
    delete o.rp; delete o.xo; delete o.to; delete o.hs;
    return out;
  }
  function map3dResolve(str) { var x = map3dParse(str); return Object.assign({ p: x.p }, MAP3D_PRESETS[x.p].v, x.o); }
  function map3dEncode(p, o) {
    var base = MAP3D_PRESETS[p] ? MAP3D_PRESETS[p].v : {};
    var parts = ["p=" + p];
    Object.keys(o).forEach((k) => { if (o[k] !== undefined && o[k] !== base[k]) parts.push(k + "=" + o[k]); });
    return parts.join(";").slice(0, 255);
  }

  // ----- igor-settings-card: settings as tiles, each opening its window -----
  // A head unit's page does not scroll: lists piled one under the other push
  // the rest out of reach. Here, one tile per subject; a touch opens its
  // window over the page, its fields (texts, numbers, switches), « Fermer ».
  //   type: custom:igor-settings-card
  //   groups:
  //     - name: Favoris du téléphone
  //       icon: mdi:account-star
  //       entities: [ { entity: input_text.contact_1_nom, name: Favori 1 · nom }, … ]
  //   map3d: input_text.igor_carte   # a « Carte 3D » tile: the phone's map, its look (presets, buildings, route, names, ground, light, camera)
  //   screen_lock: true   # a « Cet écran » tile: this device is the car's (locked
  //                       # without the phone, see phone_lock) or a free screen
  class IgorSettingsCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 3; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 0 0 4px; background: transparent; border: none; box-shadow: none; }",
        // The tiles share the whole width (one row, wrapped by two on a narrow screen).
        ".tiles { display: grid; grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); gap: 10px; }",
        "@media (max-width: 700px) { .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }",
        ".tile { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px 14px; border: 1px solid var(--line); background: var(--card); cursor: pointer; min-height: 72px; box-sizing: border-box; min-width: 0; --mdc-icon-size: 26px; }",
        ".tile ha-icon { flex: none; } .tile > div { min-width: 0; max-width: 100%; } .tile b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
        ".tile b { display: block; font-weight: 400; font-size: 15px; line-height: 1.25; } .tile small { display: block; font-size: 12px; color: var(--dim); margin-top: 4px; line-height: 1.3; }",
        ".tile.car { border-color: #e5a04c; } .tile.car small { color: #e5a04c; }",
        ".ch { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px 16px; } .ch p { margin: 0 0 4px; color: var(--dim); font-size: 14px; line-height: 1.5; }",
        ".ch button { display: flex; align-items: center; gap: 14px; text-align: left; min-height: 64px; padding: 10px 16px; border: 1px solid var(--line); background: var(--card); color: var(--fg); font: inherit; font-size: 16px; cursor: pointer; --mdc-icon-size: 26px; }",
        ".ch button small { display: block; color: var(--dim); font-size: 12px; margin-top: 3px; } .ch button.on { border-color: " + CAR_OK + "; }",
        // The 3D map's window: wide, the presets, the tabs, two columns of settings.
        ":host(.mbx) { --line: var(--m-bd, #1d242c); --card: var(--m-ui2, #12171c); --fg: var(--m-tx, #e8e4dc); --dim: var(--m-dim, #878c95); --acc: var(--m-acc, #59d0e0); font-family: 'Igor Rubik', Rubik, sans-serif; }" +
        ":host(.mbx) .dl { background: var(--m-ui, #0d0f12); border-radius: 14px; box-shadow: 0 10px 30px rgba(0,0,0,.45); overflow: hidden; } :host(.mbx) .dl, :host(.mbx) .dl button { font-family: 'Igor Rubik', Rubik, sans-serif; }" +
        ":host(.mbx) .m3r { border-bottom-color: var(--m-bd, #1a1e24); } :host(.mbx) .m3l i::before { background: var(--m-bd, #22272e); }" +
        ":host(.mbx) .m3g button { border-color: var(--m-bd, #22272e); background: var(--m-ui2, transparent); color: var(--m-tx, #878c95); border-radius: 8px; }" +
        ":host(.mbx) .m3g button.on, :host(.mbx) .sw.on { background: var(--m-acc, #123c44); color: var(--m-accTx, #59d0e0); border-color: var(--m-acc, #59d0e0); }" +
        ":host(.mbx) .m3tt { border-radius: 8px 8px 0 0; } :host(.mbx) .m3tt.on { color: var(--m-acc, #59d0e0); background: var(--m-ui2, transparent); }" +
        ":host(.mbx) .m3l button, :host(.mbx) .sw, :host(.mbx) .b { border-radius: 8px; }",
        ".dl.m3 { width: min(1200px, 97vw); height: 90vh; max-height: 90vh; } .m3s { font-size: 12px; color: var(--dim); margin-right: auto; margin-left: 14px; }",
        ".m3w { padding: 16px; color: " + CAR_WARN + "; font-size: 15px; line-height: 1.5; }",
        ".m3p { display: flex; gap: 8px; padding: 10px 14px; flex: none; } .m3pp { flex: 1; min-width: 0; text-align: left; padding: 8px 12px; border: 1px solid var(--line); background: var(--card); color: var(--fg); font: inherit; cursor: pointer; }",
        ".m3pp b { display: block; font-weight: 400; font-size: 15px; } .m3pp small { display: block; font-size: 11px; color: var(--dim); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .m3pp.on { border-color: var(--acc, #59d0e0); } .m3pp.on b { color: var(--acc, #59d0e0); }",
        ".m3t { display: flex; gap: 6px; padding: 0 14px; flex: none; border-bottom: 1px solid var(--acc, #59d0e0); overflow-x: auto; } .m3tt { padding: 10px 14px; border: 1px solid var(--line); border-bottom: none; background: none; color: var(--dim); font: inherit; font-size: 14px; cursor: pointer; white-space: nowrap; } .m3tt.on { color: var(--acc, #59d0e0); border-color: var(--acc, #59d0e0); background: #111418; }",
        ".m3b { flex: 1; min-height: 0; overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain; display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: max-content; gap: 0 28px; align-content: start; padding: 4px 16px 10px; }",
        "@media (max-width: 900px) { .m3b { grid-template-columns: 1fr; } }",
        ".m3r { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid #1a1e24; font-size: 15px; min-height: 52px; } .m3r small { display: block; color: var(--dim); font-size: 11px; margin-top: 3px; }",
        ".m3r > div:first-child { min-width: 0; flex: 1 1 auto; } .m3r.wide { flex-direction: column; align-items: stretch; gap: 8px; } .m3r.wide .m3g { justify-content: flex-start; flex-wrap: wrap; } .m3r.wide .m3g button { flex: 1 1 auto; }",
        ".m3g { display: flex; flex-wrap: nowrap; flex: none; justify-content: flex-end; gap: 4px; } .m3g button { min-height: 40px; padding: 0 11px; border: 1px solid var(--line); background: none; color: var(--dim); font: inherit; font-size: 13px; cursor: pointer; } .m3g button.on { background: #123c44; color: var(--acc, #59d0e0); border-color: var(--acc, #59d0e0); }",
        ".m3l { display: grid; grid-template-columns: 40px 62px 40px; grid-template-rows: auto 18px; align-items: center; gap: 2px 6px; width: 170px; flex: none; } .m3l button { height: 40px; border: 1px solid var(--line); background: var(--card); color: var(--fg); font: inherit; font-size: 20px; cursor: pointer; } .m3l span { text-align: center; font-size: 14px; }",
        ".m3l i { grid-column: 1 / 4; height: 18px; position: relative; cursor: pointer; } .m3l i::before { content: ''; position: absolute; left: 0; right: 0; top: 7px; height: 4px; background: #22272e; } .m3l i b { position: absolute; left: 0; top: 7px; height: 4px; background: var(--acc, #59d0e0); }",
        ".m3f { display: flex; align-items: center; gap: 12px; padding: 8px 14px; border-top: 1px solid var(--line); flex: none; font-size: 13px; } .m3f .ok { color: " + CAR_OK + "; } .m3f .ko { color: " + CAR_BAD + "; } .m3f button { margin-left: auto; min-height: 42px; padding: 0 14px; flex-direction: row; }",
        ".ov { position: fixed; inset: 0; z-index: 2147482000; background: rgba(0,0,0,.65); display: flex; align-items: flex-start; justify-content: center; padding-top: 4vh; }",
        ".dl { width: min(720px, 94vw); max-height: 88vh; display: flex; flex-direction: column; background: #0d0f12; border: 1px solid var(--line); color: var(--fg); }",
        ".dh { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--line); flex: none; }",
        ".rows { overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; padding: 4px 16px 12px; }",
        ".r { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--line); }",
        ".r label { font-size: 15px; } .r input { font: inherit; font-size: 17px; background: #15181c; color: var(--fg); border: 1px solid var(--line); padding: 10px; width: 100%; box-sizing: border-box; }",
        ".r input:focus { outline: none; border-color: var(--acc, #59d0e0); } .r .ok { font-size: 12px; color: " + CAR_OK + "; }",
        ".sw { justify-self: start; min-width: 92px; min-height: 44px; border: 1px solid var(--line); background: var(--card); color: var(--dim); font: inherit; font-size: 14px; letter-spacing: .1em; text-transform: uppercase; cursor: pointer; }",
        ".sw.on { border-color: " + CAR_OK + "; color: " + CAR_OK + "; }",
        "button.b.close { min-height: 44px; padding: 0 18px; flex-direction: row; }",
        // A phone held upright: the window fills the screen, the presets wrap, each
        // setting has its choices under its name, across the whole width. After
        // the rules above (written before them, they were overridden: the rows
        // stayed side by side and their choices ran over the next rows).
        "@media (max-width: 600px) { .ov { padding-top: 0; } .dl.m3 { width: 100vw; height: 100vh; max-height: 100vh; border: 0; } .m3s { display: none; }" +
        " .m3p { flex-wrap: wrap; } .m3pp { flex: 1 1 30%; } .m3pp small { display: none; }" +
        // One column: the rows one under the other, each as tall as its choices
        // (as a grid, every row got the same height and the choices ran over).
        " .m3b { display: block; }" +
        " .m3r { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; align-items: start; } .m3r .sw { justify-self: start; }" +
        " .m3g { justify-content: flex-start; } .m3g button { flex: 1 1 auto; } .m3l { width: 100%; grid-template-columns: 48px minmax(0, 1fr) 48px; } }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      if (this.config.window_only) { card.style.display = "none"; this.tiles = []; return; }
      if (this.config.title) el("div", "h", card, this.config.title);
      var tiles = el("div", "tiles", card);
      this.tiles = (this.config.groups || []).map((g) => {
        var t = el("div", "tile", tiles); icon(t, g.icon || "mdi:cog");
        var tx = el("div", "", t); el("b", "", tx, g.name || "réglages"); var sm = el("small", "", tx, "");
        t.addEventListener("click", () => this.open(g));
        return { g: g, sm: sm };
      });
      if (this.config.map3d) {
        var tm = el("div", "tile", tiles); icon(tm, "mdi:map-legend");
        var tmx = el("div", "", tm); el("b", "", tmx, "Carte 3D"); this.mapSm = el("small", "", tmx, "");
        tm.addEventListener("click", () => this.openMap3d());
      }
      if (this.config.screen_lock) {
        var t = this.screenTile = el("div", "tile", tiles); icon(t, "mdi:car-key");
        var tx = el("div", "", t); el("b", "", tx, "Cet écran"); this.screenSm = el("small", "", tx, "");
        t.addEventListener("click", () => this.openScreen());
      }
      tiles.style.setProperty("--n", String(Math.max(1, tiles.children.length)));
    }
    isCar() { if (window.__igorIsCarScreen) return window.__igorIsCarScreen(); try { return window.localStorage.getItem("igor-autoradio") === "1"; } catch (e) { return false; } }
    drawScreen() {
      if (!this.screenTile) return;
      var car = this.isCar();
      this.screenTile.classList.toggle("car", car);
      this.screenSm.textContent = car ? "autoradio · verrouillé" : "écran libre";
    }
    // Only the device it is chosen on: the others (tablet, computer, phone) stay free.
    openScreen() {
      this.close();
      var ov = this.ov = el("div", "ov", this.shadowRoot), dl = el("div", "dl", ov);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) this.close(); });
      var dh = el("div", "dh", dl); el("div", "h", dh, "cet écran");
      var x = el("button", "b close", dh); x.type = "button"; el("span", "", x, "fermer"); x.addEventListener("click", () => this.close());
      var ch = el("div", "ch", dl);
      var sv = window.__igorScreenServer;
      if (sv && sv.configured) {
        el("p", "", ch, sv.car ? "Cet écran est l'autoradio : il est connecté avec le compte « écran de la voiture » des options d'Igor. Il se verrouille sans votre téléphone, quoi qu'on fasse dans le navigateur." : "Cet écran est libre : il n'est pas connecté avec le compte « écran de la voiture » des options d'Igor.");
        el("p", "", ch, "Pour changer : Paramètres → Appareils et services → Igor → Configurer → écran de la voiture (administrateur).");
        return;
      }
      el("p", "", ch, "Ce choix ne vaut que pour l'appareil que vous tenez : les autres écrans gardent le leur.");
      var car = this.isCar();
      [[true, "mdi:car-key", "C'est l'autoradio", "verrouillé tant que votre téléphone n'est pas connecté"],
       [false, "mdi:monitor", "Écran libre", "tablette, ordinateur, téléphone : jamais verrouillé"]].forEach((o) => {
        var b = el("button", o[0] === car ? "on" : "", ch); b.type = "button"; icon(b, o[1]);
        var tx = el("div", "", b); el("div", "", tx, o[2]); el("small", "", tx, o[3]);
        b.addEventListener("click", () => {
          if (window.__igorScreenIsCar) window.__igorScreenIsCar(o[0]);
          else try { if (o[0]) window.localStorage.setItem("igor-autoradio", "1"); else window.localStorage.removeItem("igor-autoradio"); } catch (e) { /* no storage */ }
          this.close(); this.drawScreen();
        });
      });
    }
    val(id) { var s = id && this._hass && this._hass.states[id]; return s ? String(s.state) : ""; }
    update() {
      // Each tile says how much of it is filled (or what its switches say).
      (this.tiles || []).forEach((x) => {
        var es = (x.g.entities || []).map((e) => typeof e === "string" ? { entity: e } : e);
        var texts = es.filter((e) => /^input_text\./.test(e.entity)), filled = texts.filter((e) => this.val(e.entity) && !/^(unknown|unavailable)$/.test(this.val(e.entity))).length;
        var sw = es.filter((e) => /^input_boolean\./.test(e.entity)), on = sw.filter((e) => this.val(e.entity) === "on").length;
        x.sm.textContent = texts.length ? filled + " / " + texts.length + " renseignés" : sw.length ? on + " activé" + (on > 1 ? "s" : "") + " sur " + sw.length : es.length + " réglage" + (es.length > 1 ? "s" : "");
      });
      if (this.ovRows) this.ovRows.forEach((r) => r.refresh());
      this.drawScreen();
      if (this.mapSm) {
        var mp = map3dParse(this.val(this.config.map3d));
        this.mapSm.textContent = (MAP3D_PRESETS[mp.p].name) + (Object.keys(mp.o).length ? " · personnalisé" : "");
      }
      if (this.m3 && !this.m3.dirty) this.m3.load();
    }
    // The 3D map's look: a preset in a touch, then tab by tab. Each change is
    // written at once (the phone follows within a second).
    openMap3d() {
      this.close(true);
      var id = this.config.map3d, h = this._hass;
      var ov = this.ov = el("div", "ov", this.shadowRoot), dl = el("div", "dl m3", ov);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) this.close(); });
      var dh = el("div", "dh", dl); el("div", "h", dh, "carte 3D · réglages");
      el("span", "m3s", dh, "appliqués en direct sur le téléphone");
      var x = el("button", "b close", dh); x.type = "button"; el("span", "", x, "fermer"); x.addEventListener("click", () => this.close());
      if (!h.states[id]) { el("p", "m3w", dl, "L'entité " + id + " n'existe pas : recollez le paquet du carnet (voiture_carnet.yaml), puis rechargez les entrées."); return; }
      var pre = el("div", "m3p", dl), tabs = el("div", "m3t", dl), body = el("div", "m3b", dl), ft = el("div", "m3f", dl);
      if (this.mapFrom && this.mapFrom.mbDiagToggle) {
        var dg = el("button", "b", ft); dg.type = "button"; el("span", "", dg, "diagnostic de la carte");
        dg.addEventListener("click", () => { var f = this.mapFrom; this.close(); if (f.m3win) f.m3win = null; if (!f.diagEl) f.mbDiagToggle(); });
      }
      var okT = el("span", "", ft, ""), reset = el("button", "b", ft); reset.type = "button"; el("span", "", reset, "rétablir le préréglage");
      var st = { p: "epure", o: {} }, tab = "Bâtiments", timer = null;
      var m3 = this.m3 = { dirty: false };
      var val = (k) => k in st.o ? st.o[k] : k in MAP3D_PRESETS[st.p].v ? MAP3D_PRESETS[st.p].v[k] : MAP3D_FREE[k];
      var save = () => {
        m3.dirty = true; clearTimeout(timer);
        timer = setTimeout(() => {
          var v = map3dEncode(st.p, st.o);
          h.callService("input_text", "set_value", { entity_id: id, value: v })
            .then(() => { okT.textContent = "✓ appliqué"; okT.className = "ok"; m3.dirty = false; }, () => { okT.textContent = "refusé par Home Assistant"; okT.className = "ko"; m3.dirty = false; });
        }, 350);
        draw();
      };
      var ROWS = this.config.map3d_mapbox ? MAP3D_ROWS.filter((r) => MAP3D_MBX.indexOf(r[0]) >= 0) : MAP3D_ROWS;
      if (this.config.map3d_mapbox) { pre.hidden = true; tab = ROWS[0][1]; }
      var draw = () => {
        pre.innerHTML = ""; tabs.innerHTML = ""; body.innerHTML = "";
        if (!this.config.map3d_mapbox) Object.keys(MAP3D_PRESETS).forEach((k) => {
          var P = MAP3D_PRESETS[k], b = el("button", "m3pp" + (st.p === k && !Object.keys(st.o).some((q) => q in P.v) ? " on" : ""), pre); b.type = "button";
          el("b", "", b, P.name); el("small", "", b, P.sub);
          b.addEventListener("click", () => { st.p = k; Object.keys(st.o).forEach((q) => { if (q in P.v) delete st.o[q]; }); save(); });
        });
        var mine = Object.keys(st.o).some((q) => q in MAP3D_PRESETS[st.p].v);
        if (!this.config.map3d_mapbox) { var pb = el("div", "m3pp" + (mine ? " on" : ""), pre); el("b", "", pb, "Personnalisé"); el("small", "", pb, mine ? "d'après « " + MAP3D_PRESETS[st.p].name + " »" : "vos réglages"); }
        var names = []; ROWS.forEach((r) => { if (names.indexOf(r[1]) < 0) names.push(r[1]); });
        names.forEach((n) => { var t = el("button", "m3tt" + (n === tab ? " on" : ""), tabs, n); t.type = "button"; t.addEventListener("click", () => { tab = n; draw(); }); });
        ROWS.filter((r) => r[1] === tab).forEach((r) => {
          var k = r[0], v = val(k), row = el("div", "m3r", body), lab = el("div", "", row);
          el("div", "", lab, r[2]); if (r[3]) el("small", "", lab, r[3]);
          if (r[4] === "sw") {
            var b = el("button", "sw" + (Number(v) ? " on" : ""), row, Number(v) ? "oui" : "non"); b.type = "button";
            b.addEventListener("click", () => { st.o[k] = Number(v) ? 0 : 1; save(); });
          } else if (r[4] === "seg") {
            // Many choices (or long ones): under the name, across the row —
            // never folded into a column that runs over the next settings.
            var chars = r[5].reduce((n, o) => n + String(o[1]).length + 3, 0);
            if (r[5].length > 3 || chars > 22) row.classList.add("wide");
            var sg = el("div", "m3g", row);
            r[5].forEach((o) => { var b2 = el("button", String(o[0]) === String(v) ? "on" : "", sg, o[1]); b2.type = "button"; b2.addEventListener("click", () => { st.o[k] = o[0]; save(); }); });
          } else {
            var wrap = el("div", "m3l", row), minus = el("button", "", wrap, "−"), out = el("span", "", wrap, ""), plus = el("button", "", wrap, "+");
            var bar = el("i", "", wrap), fill = el("b", "", bar);
            var show = (n) => { out.textContent = String(n).replace(".", ",") + (r[8] ? " " + r[8] : ""); fill.style.width = Math.round((n - r[5]) / (r[6] - r[5]) * 100) + "%"; };
            show(Number(v));
            var step = (d) => { var n = Math.round((Number(val(k)) + d * r[7]) / r[7]) * r[7]; n = Math.max(r[5], Math.min(r[6], Math.round(n * 100) / 100)); st.o[k] = n; save(); };
            minus.type = plus.type = "button";
            minus.addEventListener("click", () => step(-1)); plus.addEventListener("click", () => step(1));
            bar.addEventListener("click", (ev) => { var rc = bar.getBoundingClientRect(), f = Math.max(0, Math.min(1, (ev.clientX - rc.left) / rc.width)); var n = Math.round((r[5] + f * (r[6] - r[5])) / r[7]) * r[7]; st.o[k] = Math.round(n * 100) / 100; save(); });
          }
        });
      };
      reset.addEventListener("click", () => { st.o = {}; save(); });
      m3.load = () => { var x = map3dParse(this.val(id)); st.p = x.p; st.o = x.o; draw(); };
      m3.load();
    }
    open(g) {
      this.close();
      var h = this._hass, ov = this.ov = el("div", "ov", this.shadowRoot), dl = el("div", "dl", ov);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) this.close(); });
      var dh = el("div", "dh", dl); el("div", "h", dh, g.name || "réglages");
      var x = el("button", "b close", dh); x.type = "button"; el("span", "", x, "fermer"); x.addEventListener("click", () => this.close());
      var rows = el("div", "rows", dl);
      this.ovRows = (g.entities || []).map((e) => {
        e = typeof e === "string" ? { entity: e } : e;
        var id = e.entity, dom = id.split(".")[0], st = h.states[id];
        var r = el("div", "r", rows); el("label", "", r, e.name || (st && st.attributes.friendly_name) || id);
        if (dom === "input_boolean") {
          var b = el("button", "sw", r); b.type = "button";
          b.addEventListener("click", () => h.callService("input_boolean", "toggle", { entity_id: id }));
          return { refresh: () => { var on = this.val(id) === "on"; b.className = "sw" + (on ? " on" : ""); b.textContent = on ? "oui" : "non"; } };
        }
        var wrap = el("div", "", r), inp = el("input", "", wrap), ok = el("div", "ok", wrap, "");
        inp.type = dom === "input_number" ? "number" : /_tel$|telephone|numero/.test(id) ? "tel" : "text";
        if (dom === "input_number" && st) { if (st.attributes.step != null) inp.step = st.attributes.step; }
        var save = () => {
          var v = inp.value.trim();
          if (v === this.val(id)) return;
          h.callService(dom, "set_value", { entity_id: id, value: dom === "input_number" ? Number(v.replace(",", ".")) : v })
            .then(() => { ok.textContent = "✓ enregistré"; setTimeout(() => { ok.textContent = ""; }, 2000); }, () => { ok.textContent = "refusé"; });
        };
        inp.addEventListener("change", save);
        inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") inp.blur(); });
        var refresh = () => { if (this.shadowRoot.activeElement !== inp) { var v = this.val(id); inp.value = /^(unknown|unavailable)$/.test(v) ? "" : v; } };
        return { refresh: refresh };
      });
      this.ovRows.forEach((r) => r.refresh());
    }
    close(keep) {
      if (this.ov) { this.ov.remove(); this.ov = null; this.ovRows = null; this.m3 = null; }
      if (this.config.window_only && !keep) this.remove();
    }
  }

  // ----- igor-messages-card: the phone's messages (and the call, above them) -----
  //   type: custom:igor-messages-card
  //   entity: sensor.historique_notifications_ia   # attribute `liste`: [{date, app, titre, message}]
  //   count: 5
  //   read: input_boolean.telephone_lire_messages   # the header's « Igor lit les nouveaux » switch
  //   call: { state: sensor.phone_state, caller: sensor.caller, answer: script.x, hangup: script.y, sms: script.y, sms_text: "…" }
  //   max_age_h: 12                                # only the messages of the last 12 hours (0: all)
  //   say: script.voiture_dire                     # « Lire »: Igor says it aloud
  //   reply: script.telephone_repondre             # « Répondre »: fields paquet, titre, texte
  //   callback: script.telephone_rappeler          # a missed call: « Rappeler »
  //   sms_callback: script.telephone_sms_rappel    # … « SMS » (field texte)
  //   eta: input_text.car_guide                    # « J'arrive à 18:27 » from the guidance
  //   replies: [ "Je conduis, je te rappelle", "OK 👍" ]
  //   dictate_target: input_text.reply_to          # « Dicter à Igor »: the message answered, kept there
  var MSG_APPS = { whatsapp: ["#5cc28f", "W"], sms: ["#6cc4f5", "S"], messaging: ["#6cc4f5", "S"], gmail: ["#e5a04c", "@"], gm: ["#e5a04c", "@"], telegram: ["#4fa3e0", "T"],
    teams: ["#c792ea", "T"], agenda: ["#f4d35e", "A"], calendar: ["#f4d35e", "A"], téléphone: ["#e5323b", "✆"], dialer: ["#e5323b", "✆"], messenger: ["#4f7df3", "M"], instagram: ["#e1306c", "I"], signal: ["#3a76f0", "S"] };
  // One message, whatever wrote it: Igor's own list, the old Node-RED one, or
  // Tasker's relay « HA_NOTIF · %anapp|package|title|text ».
  function msgOf(n) {
    n = n || {};
    var app = String(n.app || n.appli || ""), titre = String(n.titre || ""), txt = String(n.message || n.texte || ""), date = String(n.date || n.heure || "");
    var pkg = String(n.paquet || "");
    if (/^HA_NOTIF$/i.test(titre) && txt.indexOf("|") >= 0) {
      var p = txt.split("|");
      pkg = String(p[1] || ""); app = pkg.split(".").pop() || app; titre = p[2] || ""; txt = p.slice(3).join("|");
    }
    // The application named from its package first (« Android » or « App »
    // said nothing), then from the name given.
    var PKG = { "com.whatsapp": "whatsapp", "com.whatsapp.w4b": "whatsapp", "com.google.android.apps.messaging": "sms", "com.samsung.android.messaging": "sms",
      "org.telegram.messenger": "telegram", "org.forkclient.messenger.beta": "telegram", "org.thoughtcrime.securesms": "signal", "com.facebook.orca": "messenger",
      "com.microsoft.teams": "teams", "com.google.android.gm": "gmail", "com.google.android.dialer": "téléphone", "com.instagram.android": "instagram" };
    var low = (PKG[pkg] || app).toLowerCase(), key = Object.keys(MSG_APPS).find((k) => low.indexOf(k) >= 0);
    var look = key ? MSG_APPS[key] : ["#8a9099", (app[0] || "•").toUpperCase()];
    var NAMES = { whatsapp: "WhatsApp", gmail: "Gmail", gm: "Gmail", sms: "SMS", messaging: "SMS", telegram: "Telegram", signal: "Signal", messenger: "Messenger", teams: "Teams", instagram: "Instagram", "téléphone": "Téléphone" };
    var name = key && NAMES[key] ? NAMES[key] : app ? app[0].toUpperCase() + app.slice(1) : "";
    var call = /appel|dialer|téléphone/i.test(app) && /manqu|missed/i.test(titre + " " + txt);
    // A conversation (one can answer it) or a notification (franceinfo, a
    // parcel, an app): only a conversation gets « Répondre ».
    var chat = /whatsapp|messaging|\.mms|sms|telegram|securesms|signal|facebook\.orca|messenger|teams|instagram|discord|slack|viber|skype/i.test(pkg + " " + app) && !/fork/i.test(pkg + app);
    return { app: name, pkg: pkg, titre: titre, txt: txt, time: (date.match(/\d{1,2}:\d{2}/) || [""])[0], color: call ? "#e5323b" : look[0], letter: call ? "✆" : look[1], call: call, chat: chat };
  }
  // « 24/11/2026 18:03 », « 24/11/2026 18:03:12 », ISO… → milliseconds, or NaN.
  function msgWhen(n) {
    var d = String((n && (n.date || n.heure)) || "");
    var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})[ T,]+(\d{1,2}):(\d{2})/.exec(d);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime();
    var t = Date.parse(d);
    return isNaN(t) ? NaN : t;
  }
  class IgorMessagesCard extends IgorCard {
    setConfig(config) { if (!config || !config.entity) throw new Error("igor-messages-card: entity est requis"); this.config = config; }
    getCardSize() { return 6; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { display: flex; flex-direction: column; height: 100%; box-sizing: border-box; padding: 12px 16px; overflow: hidden; }",
        ".top { display: flex; align-items: center; justify-content: space-between; } .rd { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--dim); cursor: pointer; } .rd.on { color: " + "#59d0e0" + "; }",
        // All the messages, scrolled inside the box only (the page does not move).
        ".list { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; }",
        ".m { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 12px; padding: 10px 6px; border-bottom: 1px solid var(--line); align-items: start; }",
        ".m.new { background: rgba(89,208,224,.07); box-shadow: inset 3px 0 " + "#59d0e0" + "; }",
        ".a { width: 32px; height: 32px; border-radius: 7px; display: grid; place-items: center; color: #08090b; font-weight: 700; font-size: 15px; }",
        ".w { font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .w span { font-size: 12px; color: var(--dim); }",
        ".t { font-size: 14px; color: #c2c6cc; margin-top: 3px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }",
        ".hr { font-size: 12px; color: var(--dim); white-space: nowrap; } .empty { color: var(--dim); padding: 14px 4px; }",
        // CarPlay: who and which app, Lire / Répondre — never the text.
        ".cp { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto auto; gap: 12px; align-items: center; padding: 9px 6px; border-bottom: 1px solid var(--line); }",
        ".cp.new { background: rgba(89,208,224,.07); box-shadow: inset 3px 0 " + "#59d0e0" + "; }",
        ".cp .a { width: 42px; height: 42px; border-radius: 10px; font-size: 19px; }",
        ".cp .w { font-size: 19px; } .cp .w small { display: block; font-size: 12px; color: var(--dim); letter-spacing: .06em; margin-top: 2px; }",
        ".cnt { display: inline-block; min-width: 20px; padding: 0 5px; border-radius: 10px; background: #e5323b; color: #fff !important; font-weight: 700; line-height: 20px; font-size: 12px; text-align: center; margin-left: 8px; vertical-align: 3px; }",
        ".cp button.b { flex-direction: row; gap: 6px; min-height: 46px; padding: 0 14px; --mdc-icon-size: 18px; }",
        ".cp .l { border-color: " + "#59d0e0" + "; color: " + "#59d0e0" + "; } .cp .l ha-icon { color: " + "#59d0e0" + "; } .cp .r { border-color: " + CAR_OK + "; color: " + CAR_OK + "; } .cp .r ha-icon { color: " + CAR_OK + "; }",
        // Narrow (a folded phone, big text): the buttons keep their icon only, the name gets the room.
        ":host(.narrow) .cp { grid-template-columns: 38px minmax(0, 1fr) auto auto; gap: 8px; } :host(.narrow) .cp .a { width: 36px; height: 36px; font-size: 16px; }",
        ":host(.narrow) .cp button.b { padding: 0 12px; min-width: 52px; justify-content: center; } :host(.narrow) .cp button.b span { display: none; } :host(.narrow) .cp button.b { --mdc-icon-size: 22px; }",
        ":host(.narrow) .top { flex-wrap: wrap; } :host(.narrow) .rd { font-size: 10px; }",
        ".rep { position: fixed; inset: 0; z-index: 2147482000; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; }",
        ".rep .dl { width: min(760px, 90vw); background: #0d0f12; border: 1px solid var(--line); padding: 16px 18px; color: var(--fg); }",
        ".rep .q { display: flex; align-items: center; gap: 12px; padding: 15px 14px; border: 1px solid var(--line); margin-top: 10px; font-size: 19px; cursor: pointer; } .rep .q small { margin-left: auto; font-size: 12px; color: var(--dim); letter-spacing: .08em; }",
        ".rep .q.v { border-color: " + "#59d0e0" + "; color: " + "#59d0e0" + "; } .rep .x { cursor: pointer; color: var(--dim); }",
        ".call { display: grid; grid-template-columns: minmax(0, 1fr) 46%; gap: 14px; border: 1px solid var(--line); border-left: 3px solid " + CAR_OK + "; padding: 12px 14px; margin-bottom: 10px; }",
        ".call .who { display: flex; align-items: center; gap: 14px; } .av { width: 62px; height: 62px; border-radius: 50%; border: 3px solid " + CAR_OK + "; color: " + CAR_OK + "; display: grid; place-items: center; font-size: 28px; flex: none; }",
        ".call .n { font-size: 30px; line-height: 1.1; } .call .st { font-size: 11px; letter-spacing: .2em; text-transform: uppercase; color: " + CAR_OK + "; margin-bottom: 6px; }",
        ".cb { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr auto; gap: 8px; } .cb button.b { min-height: 64px; --mdc-icon-size: 28px; flex-direction: column; gap: 4px; }",
        ".cb .y { border-color: " + CAR_OK + "; color: " + CAR_OK + "; } .cb .y ha-icon { color: " + CAR_OK + "; } .cb .x { border-color: #e5323b; color: #e5323b; } .cb .x ha-icon { color: #e5323b; }",
        ".cb .s { grid-column: 1 / 3; min-height: 42px !important; flex-direction: row !important; gap: 8px; }",
        "[hidden] { display: none !important; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var c = this.config, cl = c.call || {};
      // Narrow below 620 px of card: icon-only buttons (the Fold folded, big text).
      if (window.ResizeObserver) { this.ro = new ResizeObserver((en) => { var w = en[0] && en[0].contentRect.width; if (w) this.classList.toggle("narrow", w < 620); }); this.ro.observe(this); }
      this.callEl = el("div", "call", card); this.callEl.hidden = true;
      var who = el("div", "", this.callEl); this.callSt = el("div", "st", who);
      var w = el("div", "who", who); this.av = el("div", "av", w); this.callN = el("div", "n", w);
      var cb = el("div", "cb", this.callEl);
      var btn = (cls, ic, label, fn) => { var b = el("button", "b " + cls, cb); b.type = "button"; icon(b, ic); el("span", "", b, label); b.addEventListener("click", fn); return b; };
      var run = (svc, data) => { if (!svc || !this._hass) return; var p = String(svc).split("."); this._hass.callService(p[0], p[1], data || {}); };
      btn("y", "mdi:phone", "décrocher", () => run(cl.answer));
      btn("x", "mdi:phone-hangup", "refuser", () => run(cl.hangup));
      btn("s", "mdi:message-text-outline", "refuser + « je conduis »", () => run(cl.sms || cl.hangup, { sms: cl.sms_text || "Je conduis, je vous rappelle dès que possible." }));
      var top = el("div", "top", card);
      this.head = el("div", "h", top, "messages");
      this.rd = el("div", "rd", top, "● lecture auto");
      this.rd.hidden = !c.read;
      this.rd.addEventListener("click", () => { if (c.read && this._hass) this._hass.callService("input_boolean", "toggle", { entity_id: c.read }); });
      this.list = el("div", "list", card);
    }
    run(svc, data) { if (!svc || !this._hass) return; var p = String(svc).split("."); this._hass.callService(p[0], p[1], data || {}); }
    readOut(m) {
      // Igor says it (the head unit's voice): who, which app, the message.
      this.run(this.config.say || "script.voiture_dire", { message: (m.titre ? "Message de " + m.titre : "Message") + (m.app ? " sur " + m.app : "") + " : " + (m.txt || "sans texte") });
    }
    reply(m, sms) {
      var c = this.config, h = this._hass;
      if (this.repEl) this.repEl.remove();
      var ov = this.repEl = el("div", "rep", this.shadowRoot), dl = el("div", "dl", ov);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) ov.remove(); });
      var top = el("div", "top", dl); el("div", "h", top, "répondre à " + (m.titre || "") + (m.app ? " · " + m.app : ""));
      var x = el("div", "x", top, "✕"); x.addEventListener("click", () => ov.remove());
      var g = c.eta && h && h.states[c.eta], eta = g ? String(g.state || "").split("|")[0] : "";
      var send = (text) => {
        ov.remove();
        if (sms) this.run(c.sms_callback, { texte: text });
        else this.run(c.reply || "script.telephone_repondre", { paquet: m.pkg || "", titre: m.titre || "", texte: text });
      };
      var opts = (c.replies || ["Je conduis, je te rappelle", "OK 👍"]).slice();
      if (/^\d{1,2}:\d{2}$/.test(eta)) opts.unshift("J'arrive à " + eta);
      opts.forEach((t, i) => { var q = el("div", "q", dl, "« " + t + " »"); if (!i && /^J'arrive/.test(t)) el("small", "", q, "heure du GPS"); q.addEventListener("click", () => send(t)); });
      // Dictated: the target is kept, Igor's voice asked; « réponds-lui que… »
      // reaches script.telephone_repondre, which answers the kept one.
      if (!sms && c.dictate_target) {
        var v = el("div", "q v", dl); icon(v, "mdi:microphone"); el("span", "", v, "Dicter à Igor"); el("small", "", v, "appuyer, puis parler");
        v.addEventListener("click", () => {
          ov.remove();
          h.callService("input_text", "set_value", { entity_id: c.dictate_target, value: ((m.pkg || "") + "|" + (m.titre || "")).slice(0, 250) });
          haAction(this, { action: "assist", pipeline_id: "preferred", start_listening: true });
        });
      }
    }
    update() {
      var h = this._hass, c = this.config, cl = c.call || {};
      if (!h || !this.list) return;
      var ps = cl.state && h.states[cl.state], ph = ps ? ps.state : "idle";
      var inCall = ph === "ringing" || ph === "offhook";
      this.callEl.hidden = !inCall;
      if (inCall) {
        var cs = cl.caller && h.states[cl.caller], n = cs ? String(cs.state) : "";
        if (!n || ["—", "unknown", "unavailable"].indexOf(n) >= 0) n = "Numéro inconnu";
        this.callN.textContent = n; this.av.textContent = n === "Numéro inconnu" ? "?" : n[0].toUpperCase();
        this.callSt.textContent = ph === "ringing" ? "appel entrant" : "en communication";
      }
      if (this.rd && c.read) { var on = h.states[c.read] && h.states[c.read].state === "on"; this.rd.classList.toggle("on", on); this.rd.textContent = on ? "● lecture auto" : "lecture auto coupée"; }
      // The phone away (`present`: in the car, by Bluetooth): its messages are not news here.
      var pr = c.present && h.states[c.present];
      if (pr && pr.state !== "on") {
        if (this.sig !== "away") { this.sig = "away"; this.list.innerHTML = ""; this.head.textContent = "messages";
          var w = el("div", "", this.list); w.style.cssText = "height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:20px 0";
          el("div", "", w, "✉").style.cssText = "font-size:28px;color:var(--faint)"; el("div", "", w, "Téléphone hors de la voiture").style.fontSize = "16px";
          el("div", "", w, "les messages reviennent dès qu'il se connecte").style.cssText = "font-size:13px;color:var(--dim)"; }
        return;
      }
      var st = h.states[c.entity], l = (st && st.attributes && st.attributes.liste) || [];
      // Only what is recent (`max_age_h`, 12 h by default): a message of
      // last month is not news on the road. Undated ones are dropped too.
      var maxAge = (c.max_age_h != null ? Number(c.max_age_h) : 12) * 3600000, all = l;
      if (maxAge > 0) { var nowMs = Date.now(); l = l.filter((n) => { var t = msgWhen(n); return !isNaN(t) && nowMs - t <= maxAge; }); }
      // Empty: why — nothing ever came (the relay from the phone is not
      // running), or only old ones (the last one's date).
      var lastAt = all.length ? msgWhen(all[0]) : NaN;
      this.emptyWhy = !st ? "l'entité " + c.entity + " n'existe pas" : !all.length ? "rien reçu du téléphone : vérifiez le relais des notifications (Tasker)" : "le dernier date du " + (isNaN(lastAt) ? String(all[0].date || all[0].heure || "?") : new Date(lastAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }));
      var sig = JSON.stringify(l).length + "|" + (l[0] && JSON.stringify(l[0])) + "|" + inCall;
      if (sig === this.sig) return;
      this.sig = sig;
      this.head.textContent = "messages · " + l.length;
      this.list.innerHTML = "";
      if (!l.length) { el("div", "empty", this.list, "Aucun message récent"); if (this.emptyWhy) { var ew = el("div", "", this.list, this.emptyWhy); ew.style.cssText = "font-size:12px;color:var(--dim);margin-top:4px;line-height:1.4"; } return; }
      // One row a sender (and app): the newest first, the count of its messages.
      var groups = [], byKey = {};
      l.forEach((raw) => {
        var m = msgOf(raw), k = m.app + "|" + m.titre;
        if (byKey[k]) { byKey[k].n++; return; }
        m.n = 1; byKey[k] = m; groups.push(m);
      });
      var others = groups.filter((m) => !m.chat && !m.call);
      groups = groups.filter((m) => m.chat || m.call);
      this.head.textContent = "messages · " + groups.reduce((t, m) => t + m.n, 0);
      var max = (inCall ? Math.min(3, c.count || 5) : (c.count || 5)) - (others.length ? 1 : 0);
      if (!groups.length) el("div", "empty", this.list, "Aucun message");
      groups.slice(0, c.scroll === false ? Math.max(1, max) : 20).forEach((m, i) => {
        var row = el("div", "cp" + (i ? "" : " new"), this.list);
        var a = el("div", "a", row, m.letter); a.style.background = m.color;
        var w = el("div", "w", row); w.appendChild(document.createTextNode(m.titre || m.app));
        if (m.n > 1) el("span", "cnt", w, String(m.n));
        el("small", "", w, [m.call ? "appel manqué" : m.app, m.time].filter(Boolean).join(" · "));
        var b1 = el("button", "b l", row); b1.type = "button";
        var b2 = el("button", "b r", row); b2.type = "button";
        if (m.call) {
          icon(b1, "mdi:phone"); el("span", "", b1, "rappeler"); b1.addEventListener("click", () => this.run(c.callback));
          icon(b2, "mdi:message-text-outline"); el("span", "", b2, "sms"); b2.addEventListener("click", () => this.reply(m, true));
        } else {
          icon(b1, "mdi:play"); el("span", "", b1, "lire"); b1.addEventListener("click", () => this.readOut(m));
          icon(b2, "mdi:reply"); el("span", "", b2, "répondre"); b2.addEventListener("click", () => this.reply(m));
        }
      });
      // Everything else in one quiet line: no answer to give, Igor reads it if asked.
      if (others.length) {
        var row = el("div", "cp", this.list); row.style.opacity = "0.85";
        var ic = el("div", "a", row, "🔔"); ic.style.background = "#2a2f36"; ic.style.color = "var(--fg)";
        var w = el("div", "w", row), n = others.reduce((t, m) => t + m.n, 0);
        w.appendChild(document.createTextNode(n + (n > 1 ? " autres notifications" : " autre notification")));
        el("small", "", w, others.slice(0, 4).map((m) => m.app || m.titre).filter((v, i, a) => v && a.indexOf(v) === i).join(" · "));
        var b1 = el("button", "b l", row); b1.type = "button"; icon(b1, "mdi:play"); el("span", "", b1, "lire");
        b1.addEventListener("click", () => this.run(this.config.say || "script.voiture_dire", { message: others.slice(0, 3).map((m) => (m.app ? m.app + " : " : "") + (m.titre || "") + (m.txt ? ". " + m.txt : "")).join(". ") }));
        el("div", "", row);
      }
    }
  }

  // ----- igor-phone-card: the phone on its dock (favourites), or absent (Waze) -----
  //   type: custom:igor-phone-card
  //   present: binary_sensor.phone_in_car
  //   battery: sensor.phone_battery_level
  //   favorites: [ { name: Maman, color: "#5cc28f", service: script.x, data: {…} }, … ]
  //     name_entity: input_text.x        # its name from Home Assistant (Réglages); number: input_text.y — not shown while empty
  //   keypad: app://com.autochips.bluetooth      # the head unit's phone app
  //   destination: input_text.car_dest            # « Vers Waze » takes the trip under way there
  //   waze_notify: notify.mobile_app_headunit
  class IgorPhoneCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 4; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 12px 14px; }",
        ".top { display: flex; align-items: center; justify-content: space-between; } .tel { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #59d0e0; display: flex; align-items: center; gap: 6px; } .tel::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 6px currentColor; }",
        ".fav { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .fav button.b { flex-direction: row; justify-content: flex-start; gap: 10px; padding: 10px; min-height: 54px; text-transform: none; letter-spacing: .02em; font-size: 15px; color: var(--fg); }",
        ".av { width: 32px; height: 32px; border-radius: 50%; border: 2px solid currentColor; display: grid; place-items: center; font-size: 15px; flex: none; }",
        ".row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; } .row2 button.b { min-height: 44px; flex-direction: row; gap: 8px; --mdc-icon-size: 18px; }",
        ".abs { border: 1px dashed " + CAR_WARN + "; margin: -12px -14px; padding: 12px 14px; } .abs .tel { color: " + CAR_WARN + "; }",
        ".ph { display: flex; gap: 14px; align-items: center; margin: 6px 0 10px; } .pi { width: 40px; height: 66px; border: 2px solid " + CAR_WARN + "; border-radius: 8px; display: grid; place-items: center; color: " + CAR_WARN + "; --mdc-icon-size: 22px; flex: none; }",
        ".ph b { font-weight: 400; font-size: 17px; display: block; } .ph small { color: var(--dim); font-size: 13px; }",
        ":host(.narrow) .ph b { font-size: 14px; } :host(.narrow) .ph small { display: none; } :host(.narrow) .pi { width: 30px; height: 50px; } :host(.narrow) .top { flex-wrap: wrap; gap: 4px; }",
        ":host(.narrow) .fav button.b { font-size: 13px; padding: 8px; gap: 6px; } :host(.narrow) .av { width: 26px; height: 26px; font-size: 13px; }",
        ".wz button.b { min-height: 56px; flex-direction: row; gap: 10px; --mdc-icon-size: 22px; } .wz .go { border-color: #59d0e0; color: #59d0e0; } .wz .go ha-icon { color: #59d0e0; }",
        "[hidden] { display: none !important; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot), c = this.config;
      if (window.ResizeObserver) { this.ro = new ResizeObserver((en) => { var w = en[0] && en[0].contentRect.width; if (w) this.classList.toggle("narrow", w < 360); }); this.ro.observe(this); }
      // On the dock
      this.on = el("div", "", card);
      var t = el("div", "top", this.on); el("div", "h", t, "téléphone"); this.bat = el("div", "tel", t, "sur le socle");
      var fav = el("div", "fav", this.on);
      // A favourite's name and number may live in Home Assistant (`name_entity`,
      // `number`: input_text), set from the Réglages page; one without a number is not shown.
      this.favBtns = [];
      (c.favorites || []).slice(0, 4).forEach((f) => {
        var b = el("button", "b", fav); b.type = "button";
        var av = el("span", "av", b, f.letter || String(f.name || "?")[0].toUpperCase()); av.style.color = f.color || CAR_BLUE;
        var nm = el("span", "", b, f.name || "");
        this.favBtns.push({ f: f, b: b, av: av, nm: nm });
        b.addEventListener("click", () => { if (f.service && this._hass) { var p = String(f.service).split("."); this._hass.callService(p[0], p[1], f.data || {}); } });
      });
      this.favHint = el("div", "", this.on, "Ajoutez vos favoris dans Réglages (nom et numéro)"); this.favHint.hidden = true;
      this.favHint.style.cssText = "font-size:12px;color:var(--dim);padding:8px 2px";
      var r2 = el("div", "row2", this.on);
      var kb = el("button", "b", r2); kb.type = "button"; icon(kb, "mdi:dialpad"); el("span", "", kb, "clavier");
      kb.addEventListener("click", () => haAction(this, { action: "url", url_path: c.keypad || "app://com.autochips.bluetooth" }));
      var rc = el("button", "b", r2); rc.type = "button"; icon(rc, "mdi:history"); el("span", "", rc, "derniers appels");
      rc.addEventListener("click", () => haAction(this, { action: "url", url_path: c.recents || c.keypad || "app://com.autochips.bluetooth" }));
      // Absent
      this.off = el("div", "abs", card);
      var t2 = el("div", "top", this.off); el("div", "h", t2, "téléphone"); el("div", "tel", t2, "absent");
      var ph = el("div", "ph", this.off); icon(el("div", "pi", ph), "mdi:cellphone-arrow-down");
      var tx = el("div", "", ph); el("b", "", tx, "Posez le téléphone sur le socle"); el("small", "", tx, "pour la carte et le guidage · sinon, Waze");
      // No phone, no destination chosen here: Waze is simply opened.
      var wz = el("div", "wz", this.off);
      var ow = el("button", "b go", wz); ow.type = "button"; ow.style.width = "100%"; icon(ow, "mdi:waze"); el("span", "", ow, "ouvrir waze");
      ow.addEventListener("click", () => haAction(this, { action: "url", url_path: "app://com.waze" }));
    }
    update() {
      var h = this._hass, c = this.config;
      if (!h || !this.on) return;
      (this.favBtns || []).forEach((x) => {
        var val = (id) => { var e = id && h.states[id], v = e ? String(e.state || "").trim() : ""; return /^(unknown|unavailable)$/.test(v) ? "" : v; };
        var name = x.f.name_entity ? val(x.f.name_entity) || x.f.name || "" : x.f.name || "";
        x.b.hidden = !!x.f.number && !val(x.f.number);
        if (x.nm.textContent !== name) { x.nm.textContent = name; x.av.textContent = x.f.letter || (name[0] || "?").toUpperCase(); }
      });
      if (this.favHint) this.favHint.hidden = (this.favBtns || []).some((x) => !x.b.hidden);
      // Three states: on the dock (map and guidance), in the car (Bluetooth,
      // `nearby`: calls and messages, no map), away.
      var p = c.present && h.states[c.present], here = !p || p.state === "on";
      var nb = c.nearby && h.states[c.nearby], near = !here && !!nb && nb.state === "on";
      this.on.hidden = !(here || near); this.off.hidden = here || near;
      this.on.style.cssText = near ? "border:1px dashed " + CAR_BLUE + ";margin:-12px -14px;padding:12px 14px" : "";
      if (!this.hint) { this.hint = el("div", "", this.on); this.hint.style.cssText = "font-size:12px;color:var(--dim);margin-top:8px"; }
      this.hint.hidden = !near; this.hint.textContent = "⇣ posez-le sur le socle pour la carte et le guidage";
      var b = c.battery && h.states[c.battery], pct = b ? parseFloat(b.state) : NaN;
      this.bat.textContent = (near ? "dans la voiture" : "sur le socle") + (isFinite(pct) ? " · " + Math.round(pct) + " %" : "");
      this.bat.style.color = isFinite(pct) && pct < 15 ? CAR_WARN : near ? CAR_BLUE : "";
    }
  }

  // ----- igor-arrival-card: the next appointment, on time or late -----
  //   type: custom:igor-arrival-card
  //   entity: sensor.phone_at_arrival   # state « à l'heure » / « en retard » ; titre, heure, arrivee, anniversaire
  class IgorArrivalCard extends IgorCard {
    setConfig(config) { if (!config || !config.entity) throw new Error("igor-arrival-card: entity est requis"); this.config = config; }
    getCardSize() { return 2; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 10px 14px; } .ti { font-size: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .st { font-size: 13px; margin-top: 2px; } .bd { font-size: 13px; color: " + CAR_WARN + "; margin-top: 2px; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      el("div", "h", card, this.config.title || "à l'arrivée");
      this.ti = el("div", "ti", card); this.st = el("div", "st", card); this.bd = el("div", "bd", card);
    }
    update() {
      var st = this._hass && this._hass.states[this.config.entity];
      if (!st || !this.ti) return;
      var a = st.attributes || {};
      if (!a.titre) { this.ti.textContent = "Pas de rendez-vous"; this.ti.style.color = "var(--dim)"; this.st.textContent = ""; }
      else {
        this.ti.style.color = "";
        this.ti.textContent = a.titre + (a.heure ? " · " + a.heure : "");
        var late = /retard/i.test(st.state);
        this.st.textContent = [st.state, a.arrivee ? "arrivée " + a.arrivee : ""].filter((x) => x && x !== "unknown").join(" · ");
        this.st.style.color = late ? CAR_WARN : CAR_OK;
      }
      this.bd.textContent = a.anniversaire ? "🎂 " + a.anniversaire : "";
    }
  }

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

  // ----- igor-diag-card: the engine's health on one page -----
  //   type: custom:igor-diag-card
  //   lamp: binary_sensor.car_check_engine
  //   codes: sensor.car_dtc_count              # attribute codes: [ { code, description } ]
  //   pending: sensor.car_dtc_pending          # same, the codes not confirmed yet
  //   distance: sensor.car_distance_mil        # km driven with the lamp on
  //   monitors: sensor.car_readiness           # attribute tests: [ { name, complete } ]
  //   battery: sensor.car_battery
  //   coolant: sensor.car_coolant
  //   turbo: sensor.car_boost
  //   online: binary_sensor.car_online
  //   running: binary_sensor.car_engine_running
  //   clear: input_button.car_clear_codes      # « Effacer »
  //   agent: conversation.igor                 # who explains the code (« Demander à Igor », and once by itself per new code)
  //   ignored: input_text.car_dtc_ignored      # codes known and ignored (« P1351;P0123 »): small, apart, never the engine in red
  class IgorDiagCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 8; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 0; background: none; border: 0; display: grid; gap: 10px; grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.25fr) minmax(150px, 0.42fr); grid-template-rows: auto minmax(0, 1fr) auto; }",
        ".box { background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 10px 12px; min-height: 0; overflow: hidden; }",
        ".hero { grid-column: 1 / 3; display: flex; align-items: center; gap: 16px; }",
        ".hero .bil { font-size: 40px; line-height: 1; font-variant-numeric: tabular-nums; } .hero b { display: block; font-weight: 400; font-size: 18px; } .hero span { font-size: 12px; color: var(--dim); }",
        ".sys { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--line); }",
        ".sys:last-child { border: 0; } .sys i { width: 11px; height: 11px; border-radius: 50%; }",
        ".sys b { display: block; font-weight: 400; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .sys small { display: block; font-size: 11px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".sys em { font-style: normal; font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; }",
        // The codes scroll inside their own box (the page does not move).
        ".code { overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; } .k { font-size: 52px; line-height: 1; font-variant-numeric: tabular-nums; } .sev { display: inline-block; border: 1px solid currentColor; padding: 2px 8px; font-size: 10.5px; letter-spacing: 0.16em; margin-left: 10px; vertical-align: middle; text-transform: uppercase; }",
        ".desc { font-size: 17px; margin-top: 6px; } .when { font-size: 11.5px; color: var(--dim); margin-top: 3px; }",
        ".igor { border-left: 3px solid var(--igor-signal, #e5323b); padding: 8px 12px; background: rgba(0,0,0,0.18); font-size: 13.5px; line-height: 1.5; margin-top: 10px; white-space: pre-wrap; }",
        ".igor b { display: block; font-weight: 400; font-size: 10.5px; letter-spacing: 0.2em; color: var(--dim); margin-bottom: 3px; }",
        ".none { color: " + CAR_OK + "; font-size: 20px; margin-top: 8px; }",
        ".pills { grid-column: 1 / 3; display: grid; grid-template-columns: repeat(auto-fit, minmax(80px, 1fr)); gap: 6px; }",
        ".pills div { border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 6px 2px; text-align: center; font-size: 11px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: var(--card); }",
        ".acts { grid-column: 3; grid-row: 1 / 4; display: flex; flex-direction: column; gap: 8px; } .acts button.b { flex: 1; }",
        "button.clr { border-color: var(--bad); color: var(--bad); } button.clr ha-icon { color: var(--bad); }",
        ".cbtn { min-height: 38px; padding: 0 12px; border: 1px solid var(--line); background: none; color: var(--dim); font: inherit; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; cursor: pointer; }",
        ".other { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line); cursor: pointer; } .other b { font-weight: 400; font-size: 20px; } .other span { font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".arch { margin-top: 12px; border: 1px dashed var(--line); padding: 8px 10px; } .arch .h::before { background: var(--dim); }",
        ".arch .r { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 0; border-top: 1px solid var(--line); } .arch .r b { font-weight: 400; font-size: 15px; color: var(--dim); } .arch .r span { font-size: 11.5px; color: var(--dim); line-height: 1.35; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      this.hero = el("div", "box hero", card);
      this.sysBox = el("div", "box", card);
      this.codeBox = el("div", "box code", card);
      this.pills = el("div", "pills", card);
      var acts = el("div", "acts", card);
      var mk = (cls, ic, label, sub, fn) => { var b = el("button", "b " + cls, acts); b.type = "button"; icon(b, ic); el("span", "", b, label); if (sub) el("small", "", b, sub); b.addEventListener("click", fn); return b; };
      if (this.config.clear) mk("clr", "mdi:broom", "Effacer", "contact mis, moteur arrêté", () => {
        if (!window.confirm("Effacer les codes défaut ? Le voyant se rallumera si le défaut persiste.")) return;
        this._hass.callService("input_button", "press", {}, { entity_id: this.config.clear });
      });
      mk("", "mdi:refresh", "Relire", "", () => {
        var ids = [this.config.codes, this.config.pending, this.config.monitors, this.config.lamp].filter(Boolean);
        if (ids.length) this._hass.callService("homeassistant", "update_entity", {}, { entity_id: ids }).catch(() => {});
      });
      mk("", "mdi:robot-outline", "Demander à Igor", "", () => this.ask(true));
    }
    codeList(hass, id) {
      var st = id && hass.states[id], l = st && st.attributes && st.attributes.codes;
      return Array.isArray(l) ? l.filter((c) => c && c.code) : [];
    }
    systems(hass) {
      var c = this.config, out = [];
      var on = (id) => id && hass.states[id] && hass.states[id].state === "on";
      var lamp = c.lamp && hass.states[c.lamp];
      if (lamp) {
        var km = numOf(hass, c.distance);
        out.push(on(c.lamp) ? ["bad", "Voyant moteur", "ALLUMÉ" + (km ? " · " + fr(km, 1) + " km" : ""), "allumé"] : ["ok", "Voyant moteur", "éteint" + (km != null ? " · " + fr(km, 1) + " km voyant allumé" : ""), "ok"]);
      }
      var ign = this.ignoredSet(hass), conf0 = this.codeList(hass, c.codes), pend0 = this.codeList(hass, c.pending);
      var conf = conf0.filter((x) => !ign[x.code]), pend = pend0.filter((x) => !ign[x.code]);
      var nIgn = conf0.concat(pend0).filter((x) => ign[x.code]).map((x) => x.code).filter((v, i, a) => a.indexOf(v) === i).length;
      var igTxt = nIgn ? " · " + nIgn + " ignoré" + (nIgn > 1 ? "s" : "") : "";
      if (c.codes || c.pending) {
        out.push(conf.length ? ["bad", "Codes défaut", conf.map((x) => x.code).join(", ") + " confirmé" + (conf.length > 1 ? "s" : "") + igTxt, "défaut"]
          : pend.length ? ["warn", "Codes défaut", pend.map((x) => x.code).join(", ") + " en attente" + igTxt, "surveiller"] : ["ok", "Codes défaut", (nIgn ? "aucun nouveau" : "aucun") + igTxt, "ok"]);
      }
      var bat = numOf(hass, c.battery);
      if (bat != null) {
        var run = c.running ? on(c.running) : bat > 13;
        var lvl = run ? (bat < 13.2 ? "warn" : bat > 15 ? "bad" : "ok") : (bat < 11.8 ? "bad" : bat < 12.4 ? "warn" : "ok");
        out.push([lvl, "Batterie / charge", fr(bat, 1) + " V " + (run ? "moteur tournant" : "au repos"), lvl === "ok" ? "ok" : lvl === "bad" ? "faible" : "surveiller"]);
      }
      var cool = numOf(hass, c.coolant);
      if (cool != null) { var cl = cool > 110 ? "bad" : cool > 100 ? "warn" : "ok"; out.push([cl, "Refroidissement", fr(cool, 0) + " °C" + (cool < 60 ? " · moteur froid" : ""), cl === "ok" ? "ok" : "chaud"]); }
      var mon = c.monitors && hass.states[c.monitors], tests = mon && Array.isArray(mon.attributes.tests) ? mon.attributes.tests : null;
      if (tests && tests.length) {
        var done = tests.filter((t) => t.complete).length, left = tests.filter((t) => !t.complete).map((t) => t.name);
        out.push([done === tests.length ? "ok" : "warn", "Antipollution", done + "/" + tests.length + " prêts" + (left.length ? " · " + left.join(", ") : ""), done === tests.length ? "ok" : "en cours"]);
      }
      var tb = numOf(hass, c.turbo);
      if (tb != null) { var tl = tb > 1.7 ? "bad" : "ok"; out.push([tl, "Turbo / admission", fr(tb, 2) + " bar", tl === "ok" ? "ok" : "élevé"]); }
      if (c.online) out.push(on(c.online) ? ["ok", "Liaison OBD", "en ligne", "ok"] : ["warn", "Liaison OBD", "hors ligne · dernières valeurs", "hors ligne"]);
      return out;
    }
    // The codes known and ignored: « P1351;P0123 » (each with the day, « P1351@25/11 »).
    ignoredSet(hass) {
      var st = this.config.ignored && hass.states[this.config.ignored], out = {};
      String(st && !/^(unknown|unavailable)$/.test(st.state) ? st.state : "").split(/[;,\s]+/).filter(Boolean).forEach((x) => { var p = x.split("@"); out[p[0].toUpperCase()] = p[1] || ""; });
      return out;
    }
    setIgnored(code, on) {
      var h = this._hass, id = this.config.ignored;
      if (!h || !id) return;
      var cur = this.ignoredSet(h), d = new Date();
      if (on) cur[code] = pad(d.getDate()) + "/" + pad(d.getMonth() + 1); else delete cur[code];
      var v = Object.keys(cur).map((k) => k + (cur[k] ? "@" + cur[k] : "")).join(";").slice(0, 250);
      h.callService("input_text", "set_value", { entity_id: id, value: v }).catch(() => {});
    }
    update(hass) {
      var c = this.config;
      var ids = [c.lamp, c.codes, c.pending, c.distance, c.monitors, c.battery, c.coolant, c.turbo, c.online, c.running, c.ignored];
      var key = ids.map((id) => id && hass.states[id] ? hass.states[id].state + (hass.states[id].attributes.codes || hass.states[id].attributes.tests ? JSON.stringify(hass.states[id].attributes.codes || hass.states[id].attributes.tests) : "") : "").join("|");
      key += "|" + (this.pick || "");
      if (key === this.key) return;
      this.key = key;
      var sys = this.systems(hass), col = { ok: CAR_OK, warn: CAR_WARN, bad: CAR_BAD };
      var okN = sys.filter((s) => s[0] === "ok").length, worst = sys.some((s) => s[0] === "bad") ? "bad" : sys.some((s) => s[0] === "warn") ? "warn" : "ok";
      this.hero.innerHTML = "";
      this.hero.style.borderColor = worst === "ok" ? "" : col[worst];
      var bil = el("div", "bil", this.hero, sys.length ? okN + "/" + sys.length : "—"); bil.style.color = col[worst];
      var ht = el("div", "", this.hero);
      var bad = sys.filter((s) => s[0] !== "ok").length;
      el("b", "", ht, worst === "bad" ? "Défaut moteur · à faire contrôler" : bad ? "Moteur sain · " + bad + " point" + (bad > 1 ? "s" : "") + " à surveiller" : "Moteur sain");
      var ign = this.ignoredSet(hass);
      var ignNames = Object.keys(ign).filter((k) => this.codeList(hass, c.codes).concat(this.codeList(hass, c.pending)).some((x) => x.code === k));
      el("span", "", ht, sys.filter((s) => s[0] !== "ok").map((s) => s[1].toLowerCase() + " : " + s[2]).join(" · ") || (ignNames.length ? ignNames.length + " défaut" + (ignNames.length > 1 ? "s" : "") + " connu" + (ignNames.length > 1 ? "s" : "") + " ignoré" + (ignNames.length > 1 ? "s" : "") + " (" + ignNames.join(", ") + ") · rien de nouveau" : "tout est au vert"));
      this.sysBox.innerHTML = "";
      el("div", "h", this.sysBox, "systèmes");
      sys.forEach((s) => {
        var r = el("div", "sys", this.sysBox), d = el("i", "", r); d.style.background = col[s[0]]; d.style.boxShadow = "0 0 8px " + col[s[0]];
        var t = el("div", "", r); el("b", "", t, s[1]); el("small", "", t, s[2]);
        var em = el("em", "", r, s[3]); em.style.color = col[s[0]];
      });
      // The codes: the ones not ignored, in large — the one chosen (else the
      // first confirmed) with Igor's word, the others below, a touch to choose
      // one; each can be ignored. Then, small, the ones known and ignored.
      var conf = this.codeList(hass, c.codes), pend = this.codeList(hass, c.pending);
      var every = conf.map((x) => Object.assign({ st: "confirmé" }, x)).concat(pend.filter((p) => !conf.some((x) => x.code === p.code)).map((x) => Object.assign({ st: "en attente" }, x)));
      // Codes the OBD app only calls « constructeur »: what they usually mean on a PSA diesel (HDi).
      var PSA = { P1351: "Préchauffage : commande du boîtier de pré-postchauffage (bougies) — code PSA, à confirmer au garage" };
      every = every.map((x) => PSA[x.code] && (!x.description || /constructeur|inconnu/i.test(x.description)) ? Object.assign({}, x, { description: PSA[x.code] }) : x);
      var all = every.filter((x) => !(x.code in ign)), known = every.filter((x) => x.code in ign);
      var cur = all.find((x) => x.code === this.pick) || all[0] || null;
      this.current = cur;
      this.codeBox.innerHTML = "";
      el("div", "h", this.codeBox, all.length ? "défaut" + (all.length > 1 ? "s" : "") + " en cours · " + all.length : "défauts");
      if (!cur) { el("div", "none", this.codeBox, known.length ? "Aucun nouveau défaut ✓" : "Aucun défaut ✓"); this.igorText = null; }
      else {
        var cc = cur.st === "confirmé" ? CAR_BAD : CAR_WARN;
        var top = el("div", "", this.codeBox);
        var k = el("span", "k", top, cur.code); k.style.color = cc;
        var sv = el("span", "sev", top, cur.st); sv.style.color = cc;
        el("div", "desc", this.codeBox, cur.description || "");
        var src = hass.states[cur.st === "confirmé" ? c.codes : c.pending];
        if (src && src.last_changed) { var dt = new Date(src.last_changed); el("div", "when", this.codeBox, "relevé le " + pad(dt.getDate()) + "/" + pad(dt.getMonth() + 1) + " à " + hhmm(dt)); }
        if (c.ignored) {
          var ib = el("button", "cbtn", this.codeBox, "ignorer ce code"); ib.type = "button"; ib.style.marginTop = "8px";
          ib.addEventListener("click", () => { if (window.confirm(cur.code + " : l'ignorer ? Il restera visible en petit, dans « connus · ignorés », et ne mettra plus le moteur en rouge.")) this.setIgnored(cur.code, true); });
        }
        this.igorBox = el("div", "igor", this.codeBox);
        el("b", "", this.igorBox, "◉ IGOR");
        this.igorText = el("span", "", this.igorBox, "");
        this.ask(false);
        all.filter((x) => x !== cur).forEach((x) => {
          var r = el("div", "other", this.codeBox); var b = el("b", "", r, x.code); b.style.color = x.st === "confirmé" ? CAR_BAD : CAR_WARN;
          el("span", "", r, (x.description || "") + " · " + x.st); el("span", "", r, "voir ›");
          r.addEventListener("click", () => { this.pick = x.code; this.key = null; this.update(this._hass); });
        });
      }
      if (known.length) {
        var ar = el("div", "arch", this.codeBox); el("div", "h", ar, "connus · ignorés");
        known.forEach((x) => {
          var r = el("div", "r", ar); el("b", "", r, x.code);
          el("span", "", r, (x.description || "") + (ign[x.code] ? " · ignoré depuis le " + ign[x.code] : "") + " · toujours présent");
          var nb = el("button", "cbtn", r, "ne plus ignorer"); nb.type = "button"; nb.addEventListener("click", () => this.setIgnored(x.code, false));
        });
      }
      this.pills.innerHTML = "";
      var mon = c.monitors && hass.states[c.monitors], tests = mon && Array.isArray(mon.attributes.tests) ? mon.attributes.tests : [];
      this.pills.hidden = !tests.length;
      tests.forEach((t) => {
        var p = el("div", "", this.pills); var mk = el("span", "", p, t.complete ? "✓ " : "… "); mk.style.color = t.complete ? CAR_OK : CAR_WARN;
        p.appendChild(document.createTextNode(t.name)); if (!t.complete) p.style.color = CAR_WARN;
      });
    }
    // Igor's word on the code: kept by this screen per code (asked once, not at every redraw).
    ask(force) {
      var cur = this.current;
      if (!cur || !this.igorText || !this._hass) return;
      var memKey = "igor-diag:" + cur.code, kept = null, NO = /pas compris|didn.t understand|sorry, i|je ne peux pas|n'ai pas trouvé/i;
      try { kept = window.localStorage.getItem(memKey); } catch (e) { kept = null; }
      if (kept && NO.test(kept)) { try { window.localStorage.removeItem(memKey); } catch (e) { /* no storage */ } kept = null; }
      if (kept && !force) { this.igorText.textContent = kept; return; }
      if (!force && this.config.auto_explain === false) { this.igorText.textContent = "Touchez « Demander à Igor » pour une explication."; return; }
      if (this.asking === cur.code) return;
      this.asking = cur.code;
      this.igorText.textContent = "Igor regarde ce code…";
      var text = "En trois phrases simples, explique le code défaut " + cur.code + (cur.description ? " (" + cur.description + ")" : "") +
        " sur ma voiture, dis si c'est urgent et ce que je dois faire. Code " + cur.st + ".";
      // Igor's own agent (an LLM), not Home Assistant's built-in one, which
      // only knows commands (« Désolé, je n'ai pas compris »): `agent`, else
      // the conversation entity named Igor.
      var hs = this._hass.states, agent = this.config.agent || Object.keys(hs).find((id) => id.indexOf("conversation.") === 0 && /igor|nives/i.test(id + " " + ((hs[id].attributes || {}).friendly_name || "")));
      var msg = Object.assign({ type: "conversation/process", text: text, language: "fr" }, agent ? { agent_id: agent } : {});
      this._hass.callWS(msg).then((r) => {
        var said = r && r.response && r.response.speech && r.response.speech.plain && r.response.speech.plain.speech;
        if (!said || (r.response.response_type === "error") || NO.test(said)) throw new Error("vide");
        try { window.localStorage.setItem(memKey, said); } catch (e) { /* no storage */ }
        if (this.current && this.current.code === cur.code && this.igorText) this.igorText.textContent = said;
      }).catch(() => { if (this.igorText) this.igorText.textContent = "Igor n'a pas répondu — réessayez avec « Demander à Igor »."; })
        .then(() => { this.asking = null; });
    }
  }

  // ----- igor-schedule-card: the servicing ahead, on the kilometres to come -----
  //   type: custom:igor-schedule-card
  //   odometer: sensor.car_odometer
  //   horizon: 15000                            # km shown ahead
  //   km_per_day: 40                            # to place the dated ones (else from km_month)
  //   km_month: sensor.car_km_this_month
  //   items:
  //     - { name: Vidange, entity: sensor.car_oil, set: input_number.car_oil_km }    # km left; set at 0 = « à renseigner »
  //     - { name: CT, entity: sensor.car_inspection, unit: j }                       # days left
  class IgorScheduleCard extends IgorCard {
    setConfig(config) {
      if (!config || !Array.isArray(config.items) || !config.items.length) throw new Error("igor-schedule-card: items est requis");
      this.config = config;
    }
    getCardSize() { return 5; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        ".top { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex: none; }",
        ".odo { font-size: 30px; line-height: 1; font-variant-numeric: tabular-nums; } .odo small { font-size: 12px; color: var(--dim); }",
        ".nx { text-align: right; } .nx span { display: block; font-size: 11px; color: var(--dim); } .nx b { font-weight: 400; font-size: 17px; }",
        // The road ahead as one thick bar (numbered pins on it), and under it
        // one tidy cell per item, by due date: no label written over another.
        "ha-card { display: flex; flex-direction: column; }",
        ".ax { flex: 1 1 0; min-height: 140px; display: flex; flex-direction: column; justify-content: center; gap: 10px; margin-top: 6px; }",
        ".trk { position: relative; height: 54px; margin: 0 18px; flex: none; }",
        ".ln { position: absolute; left: 0; right: 0; top: 22px; height: 10px; border-radius: 5px; background: linear-gradient(90deg, rgba(92,194,143,.35), var(--track) 35%); }",
        ".tk { position: absolute; top: 38px; font-size: 11px; color: var(--dim); transform: translateX(-50%); white-space: nowrap; } .tk.l { transform: none; } .tk.r { transform: translateX(-100%); }",
        ".pin { position: absolute; top: 27px; width: 0; } .pin i { position: absolute; left: -13px; top: -13px; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: 13px; font-weight: 700; color: #0b0d10; box-shadow: 0 0 0 3px var(--card, #121418); }",
        ".pin.lift i { top: -33px; } .pin.lift::after { content: ''; position: absolute; left: -1px; top: -8px; height: 8px; border-left: 2px solid var(--line); }",
        ".its { display: grid; grid-template-columns: repeat(var(--n, 5), minmax(0, 1fr)); gap: 8px; flex: none; }",
        ".it { border: 1px solid var(--line); border-top-width: 3px; padding: 7px 9px; min-width: 0; display: flex; flex-direction: column; gap: 3px; }",
        ".it i { font-style: normal; font-size: 11px; font-weight: 700; letter-spacing: .08em; }",
        ".it b { font-weight: 400; font-size: 13px; line-height: 1.2; overflow-wrap: normal; word-break: normal; hyphens: none; } .it span { font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      el("div", "h", card, this.config.title || "échéancier");
      var top = el("div", "top", card);
      this.odo = el("div", "odo", top);
      this.next = el("div", "nx", top);
      this.ax = el("div", "ax", card);
    }
    update(hass) {
      var c = this.config;
      var ids = [c.odometer, c.km_month].concat(c.items.map((i) => i.entity), c.items.map((i) => i.set));
      var key = ids.map((id) => id && hass.states[id] ? hass.states[id].state : "").join("|");
      if (key === this.key) return;
      this.key = key;
      var odo = numOf(hass, c.odometer), H = Number(c.horizon) || 15000;
      var kpd = Number(c.km_per_day) || 0;
      if (!kpd) { var m = numOf(hass, c.km_month), day = new Date().getDate(); kpd = m && day ? Math.max(5, m / day) : 40; }
      this.odo.innerHTML = "";
      this.odo.appendChild(document.createTextNode(odo == null ? "—" : fr(odo, 0) + " "));
      el("small", "", this.odo, "km");
      var evs = c.items.map((it) => {
        var left = numOf(hass, it.entity), unset = it.set && (numOf(hass, it.set) || 0) <= 0;
        var days = it.unit === "j", km = left == null || unset ? null : days ? left * kpd : left;
        var lvl = unset || left == null ? "none" : left < 0 ? "bad" : left < (days ? 30 : (it.warn != null ? Number(it.warn) : 1000)) ? "warn" : "ok";
        var label = unset || left == null ? "à renseigner" : left < 0 ? "dépassé de " + fr(-left, 0) + (days ? " j" : " km") : days ? "dans " + fr(left, 0) + " j" : (odo != null ? fr(odo + left, 0) + " km" : fr(left, 0) + " km");
        return { it: it, km: km, lvl: lvl, label: label, left: left, days: days };
      });
      var col = { ok: CAR_OK, warn: CAR_WARN, bad: CAR_BAD, none: "#8a9099" };
      var soon = evs.filter((e) => e.lvl !== "none" && e.km != null).sort((a, b) => a.km - b.km)[0];
      this.next.innerHTML = "";
      el("span", "", this.next, "prochaine échéance");
      var nb = el("b", "", this.next, soon ? soon.it.name + " · " + (soon.days ? fr(soon.left, 0) + " j" : fr(soon.left, 0) + " km") : "—");
      if (soon) nb.style.color = col[soon.lvl];
      this.ax.innerHTML = "";
      var trk = el("div", "trk", this.ax); el("div", "ln", trk);
      // The scale follows what is ahead: the farthest known item (with room),
      // never less than `horizon` — nothing piled up at the right edge.
      var far = evs.reduce((m, e) => e.km != null && e.km > m ? e.km : m, 0);
      H = Math.max(H, far * 1.08);
      // Placed along the next H km (a square-root scale: what comes soon gets
      // more room); numbered by due order; two pins too close: the later one
      // stands up on a stalk. Below, the same order, one cell each.
      var order = evs.slice().sort((a, b) => (a.km == null ? Infinity : a.km) - (b.km == null ? Infinity : b.km));
      var X = (km) => km == null ? 100 : Math.max(0, Math.min(100, Math.sqrt(Math.max(0, km) / H) * 100));
      // Only « aujourd'hui »: the scale is not even (what comes soon gets more
      // room), so a figure in the middle would mislead; the cells give the km.
      el("div", "tk l", trk, "aujourd'hui").style.left = "0%";
      // All the pins on the bar: two too close are spread apart a little
      // (never on top of each other), kept in order and inside the bar.
      var xs = order.map((e) => X(e.km)), gap = Math.min(6, 100 / Math.max(1, order.length));
      for (var k = 1; k < xs.length; k++) if (xs[k] - xs[k - 1] < gap) xs[k] = xs[k - 1] + gap;
      for (var k2 = xs.length - 1; k2 >= 0; k2--) { var cap = k2 === xs.length - 1 ? 100 : xs[k2 + 1] - gap; if (xs[k2] > cap) xs[k2] = cap; }
      var its = el("div", "its", this.ax);
      its.style.setProperty("--n", String(Math.max(1, order.length)));
      order.forEach((e, n) => {
        var x = Math.max(0, xs[n]);
        var p = el("div", "pin", trk); p.style.left = x + "%";
        var pi = el("i", "", p, String(n + 1)); pi.style.background = col[e.lvl];
        var it = el("div", "it", its); it.style.borderTopColor = col[e.lvl];
        var ii = el("i", "", it, String(n + 1)); ii.style.color = col[e.lvl];
        var b = el("b", "", it, e.it.name); if (e.lvl !== "ok") b.style.color = col[e.lvl];
        el("span", "", it, e.label + (e.km != null && e.km > H ? " ›" : ""));
      });
    }
  }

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

