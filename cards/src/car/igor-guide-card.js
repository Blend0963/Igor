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
      return { icon: hush ? "tout-droit" : next ? next.picto || next.icon : "arrivee", dist: "≈ " + gpsMetres(dn), text: hush ? "Continuez" : next ? (next.short || next.text) : (this.dest.name !== "destination" ? this.dest.name : "Arrivée"),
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
        ".turn ha-icon, .turn .fl { color: #59d0e0; } .turn .fl { display: block; width: var(--mdc-icon-size); height: var(--mdc-icon-size); --fleche-fond: #111418; } .turn .fl > svg, .turn .fl > ha-icon { display: block; width: 100%; height: 100%; }",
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
      // La flèche d'Igor (croquis 78), la même que sur le téléphone et l'application.
      this.gIcon = el("span", "fl", t); flechePose(this.gIcon, "tout-droit");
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
      flechePose(this.gIcon, g.icon || "tout-droit");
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

